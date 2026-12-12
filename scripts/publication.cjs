/* Only this builder issues public rows. Untrusted prose and model output never enter a release. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const core=require('../research/core.js');
const root=path.resolve(__dirname,'..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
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
  if(r.key==='grants' && (r.award!==v.number || r.date!==v.notice))return 'Award fields changed';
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
  let headings=0, registry=0;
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
      if(row.mesh.length)headings++;
    }
    diagnostics.find(s=>s.key===r.key).count++;
    items.push(row);
  }
  if(items.length+Object.values(held).reduce((a,b)=>a+b,0)!==checked.checked)throw Error('Unaccounted records');
  const byTrial=new Map(items.filter(r=>r.nct).map(r=>[r.nct,r]));
  const awards=new Set(items.filter(r=>r.key==='grants').map(r=>r.url));
  const locations=read('data/oncology/sites.json').items.filter(v=>byTrial.has(v.trial) &&
    v.date===byTrial.get(v.trial).registryUpdated).map(v=>({...v,topics:byTrial.get(v.trial).topics}));
  const grants=data.grants.items.filter(v=>awards.has(v.url)).map(({org,city,country,url,topics})=>({org,city,country,url,topics}));
  return {schema:2,updated:obs.checked,items,locations,grants,checked:checked.checked,held,diagnostics,
          corrections,benchmark,headings,registry,history:data.history};
}
if(require.main===module){
  const latest=JSON.parse(fs.readFileSync(0,'utf8'));
  const bench=JSON.parse(execFileSync('python3',[path.join(root,'scripts/benchmark.py')]));
  process.stdout.write(JSON.stringify(build(inputs(latest),read('data/oncology/observed.json'),bench)));
}
module.exports={build,check,inputs};
