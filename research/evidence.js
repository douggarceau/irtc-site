/* Source-linked study notes, bibliographic filtering and local release comparisons. */
'use strict';
const Evidence=(()=>{
  const groups={
    synthesis:'Systematic reviews & meta-analyses',randomized:'Randomized trials',trial:'Other trial reports',
    followup:'Trial follow-up',observational:'Observational studies',protocol:'Protocols',guideline:'Guidelines',
    review:'Other reviews',mimic:'Diagnostic mimics',case:'Case reports',laboratory:'Laboratory studies',
    article:'Other journal articles',registry:'Registry records',preprint:'Preprints',grant:'Research awards',news:'Announcements'
  };
  const aliases={
    atrt:'ATRT AT RT atypical teratoid rhabdoid tumor',
    dmg:'diffuse midline glioma DIPG diffuse intrinsic pontine glioma',lgg:'low grade glioma pLGG',
    hgg:'high grade glioma pHGG',aml:'acute myeloid leukemia', 'all-leukemia':'acute lymphoblastic leukemia',
    'infant-glioma':'infant type hemispheric glioma',nhl:'non Hodgkin lymphoma',hrnb:'high risk neuroblastoma',
    brain:'neuro oncology central nervous system brain CNS'
  };
  function note(row,data,corrections){
    if(row.key!=='pubs' || !/^\d+$/.test(row.pmid) ||
      row.url!=='https://pubmed.ncbi.nlm.nih.gov/'+row.pmid+'/' ||
      corrections.some(c=>c.affected===row.pmid))return null;
    const x=data?.[row.pmid];
    return x && x.evidence===row.evidence && x.doi===row.doi && Object.hasOwn(groups,x.kind) &&
      ['design','cohort','endpoint','observation','limit','checked','terms'].every(k=>typeof x[k]==='string') ? x:null;
  }
  function classify(row,note){
    if(note)return note.kind;
    if(row.key!=='pubs')return {trials:'registry',grants:'grant',preprints:'preprint',news:'news'}[row.key];
    const t=row.types||[];
    if(t.includes('Clinical Trial Protocol'))return 'protocol';
    if(t.includes('Practice Guideline')||t.includes('Guideline'))return 'guideline';
    if(t.includes('Systematic Review')||t.includes('Meta-Analysis'))return 'synthesis';
    if(t.includes('Randomized Controlled Trial'))return 'randomized';
    if(t.includes('Review'))return 'review';
    if(t.some(v=>/^Clinical trial/i.test(v)))return 'trial';
    if(t.includes('Observational Study'))return 'observational';
    if(t.includes('Case Reports') || /\b(?:a case report|illustrative case)\b/i.test(row.title))return 'case';
    if(row.population==='preclinical')return 'laboratory';
    return 'article';
  }
  function aliasesFor(row){
    return row.topics.map(t=>aliases[t]||'').join(' ');
  }
  // Query input stays in memory. Spaces intersect terms. OR separates alternatives.
  function query(input,fold){
    const groups=[[]];
    for(const part of input.match(/-?"[^"]+"|-?[^\s"]+/g)||[]){
      if(part==='OR'){groups.push([]);continue;}
      if(part==='AND')continue;
      const negative=part.startsWith('-');
      const word=part.slice(negative?1:0);
      const phrase=word.startsWith('"');
      const exact=word==='ALL'?'acute lymphoblastic leukemia':
        /^(AT[ /-]?RT)$/i.test(word)?'atrt':null;
      const value=exact||fold(word);
      if(value)groups.at(-1).push({value,negative,whole:phrase||!!exact||/^(?:[a-z]{1,3}|nct\d{8}|\d{6,})$/.test(value)});
    }
    const clauses=groups.filter(g=>g.length);
    return text=>!clauses.length || clauses.some(group=>group.every(({value,negative,whole})=>
      (whole?(' '+text+' ').includes(' '+value+' '):text.includes(value))!==negative));
  }
  function markerSet(row,note){
    // Literal mentions only. No patient subtype or biomarker positivity is inferred.
    const found=[...new Set(([row.title,...(row.conditions||[]),note?.terms||''].join(' ')
      .match(/\b(?:BRAF|V600E|H3K27M|H3 K27M|SMARCB1|SMARCA4|INI1|MYCN|EGFR|EZH2|NTRK[123]?|ALK|TP53|CD19|CD22|GD2|CD1a|RUNX1|KIT|RB1|NF1|SHH|TYR|MYC|WNT|Group 3|Group 4|PFA|PFB|IDH[12]|PDGFRA|PIK3CA|FLT3|KRAS|NRAS|KMT2A|PTEN|B7-H3|GPC2|MALAT1)\b/gi)||[])
      .map(s=>s.toUpperCase().replace('H3 K27M','H3K27M')))];
    return found.sort();
  }
  function indexKey(r){return r.nct||r.pmid||r.url;}
  function baseline(report){
    return {updated:report.updated,rows:Object.fromEntries(report.rows.map(r=>[indexKey(r),
      [r.evidence,r.status,r.enroll,r.enrollmentType,r.sites,r.results,r.age,r.registryUpdated]]))};
  }
  function changes(r,old,updated){
    if(!old || !old.rows || typeof old.rows!=='object' || !(Date.parse(old.updated)<Date.parse(updated)))return [];
    const before=old.rows[indexKey(r)];
    if(!Array.isArray(before))return ['Added to index'];
    if(!/^[0-9a-f]{64}$/.test(before[0]))return [];
    const diff=[];
    if(r.nct) for(const [i,label,k] of [[1,'Status','status'],[2,'Enrollment','enroll'],[3,'Basis','enrollmentType'],
      [4,'Sites','sites'],[5,'Results date','results'],[6,'Age','age'],[7,'Registry date','registryUpdated']]){
      const shown=v=>String(v==null||v===''?'unlisted':v).slice(0,64).replaceAll('_',' ');
      if(shown(before[i])!==shown(r[k]))diff.push(label+' '+shown(before[i])+' → '+shown(r[k]));
    }
    if(!diff.length && before[0]!==r.evidence)diff.push('Source record changed');
    return diff;
  }
  function sources(topic,label){
    // Only controlled category names go into external links. The search box remains local.
    const dx={atrt:'"atypical teratoid" OR ATRT OR "AT/RT"',dmg:'"diffuse midline glioma" OR DIPG',
      brain:'"brain tumor" OR "brain tumour" OR "CNS neoplasms"',all:'cancer OR neoplasm',
      general:'cancer OR neoplasm'}[topic]||'"'+label+'"';
    const q='('+dx+') AND (child* OR pediatric* OR paediatric* OR infant* OR adolescen*)';
    return ['https://pubmed.ncbi.nlm.nih.gov/?term='+encodeURIComponent(q)+'&sort=date',
      'https://clinicaltrials.gov/search?cond='+encodeURIComponent(
        ({atrt:'Atypical Teratoid Rhabdoid Tumor',all:'Cancer',general:'Cancer',brain:'Brain Tumor',dmg:'Diffuse Midline Glioma'})[topic]||label)];
  }
  function readingQuestion(rows){
    const contains=id=>rows.some(r=>r.pmid===id && r.note);
    if(contains('43058536')&&contains('42453193'))
      return 'How would the cohorts compare at the same follow-up time, after separating patients by age and metastatic status at diagnosis? The abstracts alone cannot resolve this.';
    if(contains('42942484')&&contains('41530397'))
      return 'How often did children with postoperative hydrocephalus receive a shunt, and did the criteria differ between centers?';
    if(contains('41518103')&&contains('41734861'))
      return 'Do the studies use the same starting point for survival, and how does the timing of imaging change the recorded progression date?';
    if(contains('42923178')&&contains('41834439'))
      return 'Which reports measure time from initial diagnosis and which measure time after relapse? Check the original risk groups before comparing survival.';
    if(rows.some(r=>r.studyGroup==='protocol'))return 'Has a separate results report appeared, and does it retain the prespecified primary outcome?';
    if(rows.some(r=>r.studyGroup==='mimic'))return 'How were diagnoses confirmed, and which patients entered the outcome analysis?';
    if(rows.some(r=>r.population==='mixed'))return 'Are results reported separately for children, or only for the combined age groups?';
    if(rows.some(r=>r.studyGroup==='synthesis'))return 'Does either review include the other paper or include patients also counted in the other study?';
    return 'Do the studies address the same population and outcome, and were those outcomes measured at the same time?';
  }
  function comparisonIds(hash){
    const match=/^#compare=(\d{1,10}),(\d{1,10})$/.exec(hash);
    return match && match[1]!==match[2] ? match.slice(1) : null;
  }
  function compareCaution(rows){
    const includes=id=>rows.some(r=>r.pmid===id && r.note);
    if(includes('43058536')&&includes('42453193'))
      return 'The AT/RT cohorts use different time horizons (2 and 4 years), disease distributions and endpoints. Progression-free and event-free survival can count different events. These percentages cannot rank treatments or establish a contradiction.';
    if(includes('42942484')&&includes('41530397'))
      return 'One review counts shunt procedures. The other counts postoperative hydrocephalus. A diagnosis and a procedure have different denominators and cannot be pooled here.';
    if(rows.some(r=>r.studyGroup==='mimic'))return 'A diagnostic mimic is included. Keep it separate from confirmed tumor cases.';
    if(rows.some(r=>r.studyGroup==='protocol'))return 'A protocol describes planned outcomes. Do not treat it as a results report.';
    return 'Check populations, denominators, endpoint definitions and follow-up before comparing estimates. Studies may include overlapping participants.';
  }
  return {readingQuestion,comparisonIds,query,note,groups,classify,markerSet,aliasesFor,baseline,changes,sources,compareCaution};
})();
if(typeof module!=='undefined')module.exports=Evidence;
