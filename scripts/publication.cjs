/* Only this builder issues public rows. Untrusted prose and model output never enter a release. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const core=require('../research/core.js');
const root=path.resolve(__dirname,'..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const directoryHash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const inputs = latest=>{
  const extension=read('data/oncology/extension.json');
  const raw={latest,history:read('research/history.json'),topics:read('data/oncology/topics.json')};
  for(const k of Object.keys(core.sources)) {
    raw[k]=read('data/oncology/'+k+'.json');
    if(extension[k]) {
      raw[k].items.push(...extension[k]);
      raw[k].total+=extension[k].length;
    }
  }
  return raw;
};
const definitions={
  pubs:['Indexed publication','Publication metadata only. Study outcomes require separate review.'],
  trials:['Registry fields','Listed eligibility and status can change. Check the registry before use.'],
  preprints:['Preprint','Peer review unconfirmed. Findings can change.'],
  grants:['Award notice','Funding does not establish results or efficacy.'],
  news:['Source headline','Announcement from the issuing organization. No independent interpretation.']
};
function id(r) {return r.pmid||r.nct||r.preprint||(r.key==='grants'?r.url.split('/').at(-1):r.url);}
function phase(x){return x.replace('PHASE','Phase ').replace('EARLY_Phase 1','Early Phase 1').replace('NA','N/A');}
function check(r,v,record){
  if(!v || !/^[a-f0-9]{64}$/.test(v.hash) || !Array.isArray(v.alerts) ||
      typeof v.title!=='string' || !v.title.trim() || /[\u0000-\u001f]/.test(v.title)) return 'No usable primary record';
  if(v.alerts.length) return 'Correction, withdrawal or other source notice';
  if(r.key!=='news' && r.title!==v.title)return 'Source title changed';
  if(r.key==='news')return null;
  if(!['pediatric','mixed','aya','survivorship','preclinical'].includes(v.group))return 'Population unresolved';
  if(['pubs','preprints'].includes(r.key) && r.doi!==(v.doi||'').toLowerCase())return 'Identifier disagreement';
  if(r.key==='pubs' && r.source!==v.journal)return 'Journal mismatch';
  if(r.key==='grants' && (r.award!==v.number || r.date!==v.notice ||
     !Array.isArray(v.recipient) || v.recipient[0]!==r.source ||
     directoryHash(v.recipient)!==v.directoryHash))return 'Award fields changed';
  if(r.key==='trials') {
    if(v.status!==r.status)return 'Registry status changed';
    if(v.first!==r.first || v.last!==record.lastUpdate || v.results!==r.results ||
       v.minimum!==record.minAge || v.maximum!==record.maxAge || v.enrollment!==r.enroll ||
       v.locations!==r.sites || v.sponsor!==r.source || !Array.isArray(v.phase) ||
       JSON.stringify(v.phase.map(phase))!==JSON.stringify(r.phase) ||
       (v.group!=='pediatric' && v.group!==record.cohort))return 'Registry fields changed';
  }
  return null;
}
// Fixed review set drawn before inspecting the cohort output. Never use its
// labels to admit records. If the source changes its content, drop that score.
function titleAudit(pubs) {
  const labels=read('tests/title-sample.json');
  const result={size:Object.keys(labels).length,uncertain:0,changed:0,tp:0,tn:0,fp:0,fn:0};
  for(const [pmid,{hash,label}] of Object.entries(labels)){
    if(!['in','out','uncertain'].includes(label))throw Error('Invalid audit label');
    if(pubs[pmid]?.hash!==hash){result.changed++;continue;}
    if(label==='uncertain'){result.uncertain++;continue;}
    const included=['pediatric','preclinical','mixed','aya','survivorship'].includes(pubs[pmid].group);
    result[included?(label==='in'?'tp':'fp'):(label==='out'?'tn':'fn')]++;
  }
  return result;
}
function build(data,obs,benchmark,now=Date.now()){
  if(obs?.schema!==1 || !Number.isFinite(Date.parse(obs.checked)) || Date.parse(obs.checked)>now+300000 ||
      obs.checked!==data.latest.updated || !obs.sources)throw Error('Unbound evidence snapshot');
  const checked=core.audit(data,now), items=[], held={...checked.held}, corrections=[];
  const trials=new Map(data.trials.items.map(t=>[t.nct,t]));
  const diagnostics=checked.diagnostics.map(s=>{
    const observed=obs.sources[s.key];
    if(!observed || !Number.isSafeInteger(observed.requested) || !observed.rows)throw Error('Source audit missing');
    const returned=Object.keys(observed.rows).length;
    if(returned>observed.requested)throw Error('Invalid source totals');
    return {...s,updated:obs.checked,requested:observed.requested,returned,count:0,
      state:returned===observed.requested?'Retrieved':'Partial coverage'};
  });
  let headings=0, registry=0,descriptors=0,mapped=0;
  for (const r of checked.rows){
    const v=obs.sources[r.key].rows[id(r)];
    const reason=check(r,v,trials.get(r.nct));
    if(reason){
      held[reason]=(held[reason]||0)+1;
      if(v?.alerts?.length && r.pmid)for(const notice of v.alerts){
        const match=/^([A-Za-z]+):(\d+)$/.exec(notice);
        if(match)corrections.push({type:match[1],notice:match[2],affected:r.pmid});
      }
      continue;
    }
    const [level,limit]=definitions[r.key];
    const row={...r,level,limit,updated:obs.checked,evidence:v.hash,population:v.group};
    if(r.key==='news'){
      // Only link the publisher's own headline, never an unchecked paraphrase.
      row.title=v.title;
      row.population='announcement';
    }
    if(r.key==='trials'){
      row.enrollmentType=['ACTUAL','ESTIMATED'].includes(v.basis)?v.basis:'UNSPECIFIED';
      row.registryUpdated=v.last;
      registry++;
    }
    if(r.key==='pubs'){
      row.mesh=(v.mesh||[]).filter(code=>/^D\d+$/.test(code));
      const terms=core.terminology(row.mesh);
      descriptors+=terms.known.length+terms.unmapped;
      mapped+=terms.known.length;
      if(row.mesh.length)headings++;
    }
    diagnostics.find(s=>s.key===r.key).count++;
    items.push(row);
  }
  if(items.length+Object.values(held).reduce((a,b)=>a+b,0)!==checked.checked)throw Error('Unaccounted records');
  const locations=[],grants=[];
  for(const r of items){
    if(r.key==='grants'){
      const [org,city,country]=obs.sources.grants.rows[id(r)].recipient;
      if(org && country)grants.push({org,city,country,url:r.url,topics:r.topics});
    }
    if(r.key!=='trials')continue;
    const source=obs.sources.trials.rows[r.nct];
    if(!Array.isArray(source.facilities)||source.facilities.length>source.locations||
       directoryHash(source.facilities)!==source.directoryHash)throw Error('Registry directory mismatch');
    for(const place of source.facilities){
      if(!Array.isArray(place)||place.length!==4||place.some(x=>typeof x!=='string' ||
          x.length>240 || /@|https?:|[\u0000-\u001f]/i.test(x)))throw Error('Invalid institution');
      const [name,city,region,country]=place;
      if(name && country)locations.push({name,city,region,country,trial:r.nct,date:r.registryUpdated,topics:r.topics,kind:'Trial site'});
    }
  }
  const sample=titleAudit(obs.sources.pubs.rows);
  const fraction=obs.sources.pubs.rows['43108447']?.assertion;
  const fractions=Number(Boolean(items.some(r=>r.pmid==='43108447') && fraction?.field==='objective response rate' &&
    fraction.anchor==='Abstract/Results' && /^[a-f0-9]{64}$/.test(fraction.spanHash) &&
    Number.isSafeInteger(fraction.denominator) && fraction.denominator>0 && Number.isSafeInteger(fraction.numerator) &&
    fraction.numerator>=0 && fraction.numerator<=fraction.denominator &&
    Math.round(fraction.numerator*1000/fraction.denominator)===Number(fraction.percent)*10));
  return {schema:2,updated:obs.checked,items,locations,grants,checked:checked.checked,held,diagnostics,
          corrections,benchmark,sample,headings,registry,fractions,descriptors,mapped,history:data.history};
}
if(require.main===module){
  const latest=JSON.parse(fs.readFileSync(0,'utf8'));
  const bench=JSON.parse(execFileSync('python3',[path.join(root,'scripts/benchmark.py')]));
  process.stdout.write(JSON.stringify(build(inputs(latest),read('data/oncology/observed.json'),bench)));
}
module.exports={build,check,inputs,titleAudit};
