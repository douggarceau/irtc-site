// Local, deterministic research-question generator. Never infer clinical outcomes from metadata.
import {withTopics, concepts} from '../search.mjs';
export const VERSION = 1;
export const words = text => [...new Set(String(text ?? '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]+/gu) || [])];
export const publicTerm = text => String(text ?? '').trim().replace(/\s+/g,' ').slice(0,120);
export function safeLink(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; }
  catch { return null; }
}
export function category(r) {
  if (r.kind === 'conference') return 'Conference abstract';
  if (r.kind === 'reference-trial') return 'Trial reference (check current registry)';
  if (r.kind === 'paper') {
    if (r.channels?.includes('guidance')) return 'Review / guidance';
    if (r.channels?.includes('clinical')) return 'Clinical research publication';
    return 'Other journal publication';
  }
  if (r.kind === 'preprint') return 'Preprint (not peer-reviewed)';
  if (r.trial || ['posted','update','results','status'].includes(r.kind)) return r.results ? 'Registry record with posted results' : 'Registry record without posted results';
  if (r.kind === 'grant') return 'Research funding record';
  return 'Other news / announcement';
}
const conceptTerms = (s,indexing = false) => concepts(s,indexing).flatMap(x => x.startsWith('#') ? [x] : words(x));
export function evidenceRecords(index) {
  const seen = new Set();
  return (index?.items || []).flatMap(r => {
    const url = safeLink(r.url);
    if (!url || !r.title || !r.date || seen.has(url) || /\b(?:retraction notice|retracted publication|retraction of|withdrawn preprint)\b/i.test(r.title+' '+r.summary)) return [];
    seen.add(url);
    const tagged = withTopics(r);
    const fields = [tagged.title,tagged.terms,tagged.summary,tagged.trial].flat().filter(Boolean);
    const tokens = new Set(fields.flatMap(words));
    for (const field of fields) for (const token of conceptTerms(field,true)) tokens.add(token);
    return [{...tagged,url,type:category(tagged),tokens}];
  });
}
export function queryRecords(records, criteria) {
  const A=conceptTerms(criteria.a), B=conceptTerms(criteria.b);
  if (!A.length || !words(criteria.a).length) return [];
  const hasB=words(criteria.b).length>0, found=[];
  for (const r of records) {
    if (criteria.topic !== 'all' && !r.topics?.includes(criteria.topic)) continue;
    const a=A.every(w=>r.tokens.has(w)), b=B.length>0 && hasB && B.every(w=>r.tokens.has(w));
    if (!a && !b) continue;
    found.push({...r,match:a&&b?'Both concepts':a?'Concept A only':'Concept B only',rank:(a&&b?3:a?2:1)});
  }
  return found.sort((a,b)=>b.rank-a.rank||b.date.localeCompare(a.date)||a.title.localeCompare(b.title));
}
export function makeBrief(criteria, matches, selected, indexUpdated) {
  const a=publicTerm(criteria.a), b=publicTerm(criteria.b), scope=criteria.scope||'Selected topic';
  if (!words(a).length) throw new Error('Enter at least one research concept.');
  const rows=selected.map((r,i)=>({number:i+1,title:r.title,date:r.date,source:r.source,url:r.url,type:r.type,match:r.match,summary:r.summary||'',supplemental:Boolean(r.reference)}));
  const counts=matches.reduce((map,r)=>(map[r.match]=(map[r.match]||0)+1,map),{});
  const types=matches.reduce((map,r)=>(map[r.type]=(map[r.type]||0)+1,map),{});
  const two=Boolean(words(b).length);
  const hypotheses = two ? [
    {label:'H1 — Possible relationship',statement:'Published research may support a relationship between '+a+' and '+b+' within '+scope+'.',test:'Look for studies that explicitly measure both concepts in comparable populations, with a reported direction, magnitude and uncertainty.'},
    {label:'H0 — No consistent relationship',statement:'Published findings may show no reproducible relationship between these concepts.',test:'Seek null findings, conflicting results and independent replications; distinguish missing data from negative results.'},
    {label:'H2 — Context-dependent relationship',statement:'Any apparent relationship may depend on differences in populations, study design, definitions or measurement.',test:'Compare eligibility, methods, endpoints, effect estimates and limitations across relevant studies; assess plausible confounding.'}
  ] : [
    {label:'H1 — Consistent evidence',statement:'Published studies on '+a+' within '+scope+' may report a consistent pattern.',test:'Review original results from independent studies with comparable populations, designs and endpoints.'},
    {label:'H0 — Inconsistent or insufficient evidence',statement:'Findings may conflict, be inconclusive or be too sparse to establish a pattern.',test:'Search explicitly for contradictory and null results; document uncertainty and unavailable results.'},
    {label:'H2 — Context dependence',statement:'Differences in study populations, methods or outcomes may explain any observed variation.',test:'Stratify the literature by population, methods and outcomes before comparing results.'}
  ];
  const gaps=[];
  if (!matches.length) gaps.push('No records matched the selected terms and topic in this bounded index. Broaden the search or consult additional indexes; this is not evidence of an absence of research.');
  if (two && !(counts['Both concepts'])) gaps.push('No indexed metadata matched both concepts. Look for synonyms and original articles before treating this as a substantive knowledge gap.');
  if (!Object.keys(types).some(t=>t==='Clinical research publication'||t==='Registry record with posted results')) gaps.push('No matching record is labelled a clinical research publication or registry entry with posted results. Check study designs and outcomes in the original sources.');
  if (!rows.length) gaps.push('No source is selected. The hypotheses are general research questions, not evidence-supported findings.');
  gaps.push('Titles and indexed descriptions do not establish study quality, causality, findings, novelty or clinical applicability. Read original full text and results before evaluating a hypothesis.');
  const plan=[
    'Retrieve original papers and registry results for the selected sources; check versions, corrections and retractions.',
    'Define the research population, concepts, outcomes and inclusion/exclusion criteria using public literature only.',
    'Extract design, sample, endpoint definition, effect estimates, uncertainty, limitations and funding; use separate verified source citations for each claim.',
    'Compare supporting, null and contradictory evidence; record what would disconfirm each hypothesis.',
    'Repeat the search with synonyms and other literature indexes. Review conclusions with qualified investigators before any application.'
  ];
  return {version:VERSION,indexUpdated:indexUpdated||'Unavailable',criteria:{topic:criteria.topic,scope,a,b},matchCount:matches.length,counts,types,sourceUrls:matches.map(r=>r.url),rows,hypotheses,gaps,plan};
}
export function compareBrief(previous,current) {
  if (previous?.version!==VERSION||!Array.isArray(previous.sourceUrls)||!previous.criteria) throw new Error('Unrecognized Enclave snapshot.');
  const p=previous.criteria,c=current.criteria;
  if (p.topic!==c.topic||p.a!==c.a||p.b!==c.b) throw new Error('Use the same topic and concepts as the saved snapshot.');
  const before=new Set(previous.sourceUrls.filter(v=>typeof v==='string'&&safeLink(v))), after=new Set(current.sourceUrls);
  return {newSources:[...after].filter(s=>!before.has(s)).length,notInCurrent:[...before].filter(s=>!after.has(s)).length,priorDate:previous.indexUpdated||'Unavailable'};
}
export function briefText(b) {
  return ['Enclave — Generative Epistemology','RESEARCH QUESTIONS ONLY — not established findings or treatment recommendations.',
    'Index refreshed: '+b.indexUpdated,...(b.referencesReviewed?['Supplemental references reviewed: '+b.referencesReviewed]:[]),'Topic: '+b.criteria.scope,'Concept A: '+b.criteria.a,'Concept B: '+(b.criteria.b||'Not supplied'),
    'Matching indexed records: '+b.matchCount, ...Object.entries(b.counts).map(([k,v])=>k+': '+v),...Object.entries(b.types).map(([k,v])=>k+': '+v),
    '', 'Competing hypotheses — UNTESTED', ...b.hypotheses.flatMap(h=>[h.label,h.statement,'Evidence review: '+h.test,'']),
    'Index coverage and limitations',...b.gaps.map(s=>'- '+s),'','Literature review plan',...b.plan.map((s,i)=>(i+1)+'. '+s),
    '','Selected records (metadata only, not evidence of a hypothesis):',...b.rows.flatMap(r=>['['+r.number+'] '+r.title,(r.supplemental?'Supplemental reference | ':'')+r.type+' | '+r.source+' | '+r.date+' | '+r.match,r.url,''])
  ].join('\n');
}
