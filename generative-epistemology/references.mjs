// Stable public citations missing from the rolling news index. No enrollment status,
// participant data, unpublished work or treatment claims. Audited 2026-12-17.
// Trial dates are record updates from data/trials.json, not the date of a result.
export const reviewedOn = '2026-12-17';
const anchor = (kind,date,source,title,url,terms,summary,trial) =>
  ({kind,date,source,title,url,terms,summary,topics:['brain','atrt'],reference:true,
    ...(trial ? {trial} : {}),channels:kind==='paper'?['papers','clinical']:[]});
const anchors=[
  anchor('paper','2026-11-30','Neuro-Oncology',
    'Relapsed and refractory atypical teratoid rhabdoid tumors in 304 patients',
    'https://pubmed.ncbi.nlm.nih.gov/43108467/',
    'ATRT relapse progression salvage SMARCB1 methylation MYC RTPS 43108467 10.1093/neuonc/noag296',
    'International retrospective cohort · PMID 43108467 · Public abstract'),
  anchor('conference','2026-06-23','Neuro-Oncology Pediatrics',
    'LBSeq4Kids and sequential cerebrospinal fluid monitoring in pediatric brain tumors',
    'https://academic.oup.com/neuro-onc-peds/article/2/Supplement_1/wuag026.304/8714529',
    'ATRT CSF cfDNA liquid biopsy 10.1093/neuped/wuag026.304',
    'Conference abstract 729 · Mixed tumor cohort including ATRT'),
  anchor('conference','2026-06-23','Neuro-Oncology Pediatrics',
    'SJATRT stratum B1 and longitudinal cerebrospinal fluid liquid biopsies',
    'https://academic.oup.com/neuro-onc-peds/article/2/Supplement_1/wuag026.513/8714627',
    'ATRT CSF cfDNA liquid biopsy MRD 10.1093/neuped/wuag026.513',
    'Conference abstract 1131 · Newly diagnosed, nonmetastatic ATRT'),
  anchor('reference-trial','2026-11-24','ClinicalTrials.gov',
    'PNOC035 for recurrent or progressive ATRT',
    'https://clinicaltrials.gov/study/NCT07447076',
    'rhabdoid relapse gemcitabine paxalisib',
    'NCT07447076 · Registry reference only. Check the current record for eligibility.','NCT07447076'),
  anchor('reference-trial','2026-12-03','ClinicalTrials.gov',
    'B7-H3 CAR T cells for recurrent or progressive CNS tumors',
    'https://clinicaltrials.gov/study/NCT07390539',
    'ATRT atypical teratoid rhabdoid tumor B7H3 CD276 CAR-T',
    'NCT07390539 · Multiple diagnoses including ATRT. Check the current record for eligibility.','NCT07390539')
];
// Don't restore a citation already carried by the feed, even if excluded later
// by evidenceRecords as a withdrawal or retraction.
function identifiers(item) {
  const normalized=String(item.url||'').split(/[?#]/)[0].replace(/\/$/,'');
  const keys=[normalized,item.trial,item.doi,item.pmid].filter(Boolean).map(x=>String(x).toLowerCase());
  const pmid=normalized.match(/^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)$/i);
  if(pmid) keys.push(pmid[1]);
  const mentions=[normalized, item.reference ? item.terms : item.doi].join(' ').toLowerCase();
  for (const id of mentions.match(/\bnct\d{8}\b|\b10\.\d{4,9}\/[a-z0-9._/-]+/g)||[]) keys.push(id.replace(/\.$/,''));
  return keys;
}
export function withReferences(data) {
  const seen=new Set(data.items.flatMap(identifiers));
  const more=anchors.filter(item=>!identifiers(item).some(id=>seen.has(id)));
  return {...data,items:[...data.items,...more]};
}
