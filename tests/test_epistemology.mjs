import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evidenceRecords,queryRecords,makeBrief,compareBrief,safeLink,briefText} from '../generative-epistemology/core.mjs';
const fake={updated:'2026-12-01',items:[
 {title:'Molecular subtype and prognosis',date:'2026-12-01',url:'https://pubmed.ncbi.nlm.nih.gov/1/',source:'Test fixture',kind:'paper',channels:['clinical'],topics:['brain']},
 {title:'Molecular subtype in a registry',date:'2026-11-02',url:'https://clinicaltrials.gov/study/NCT00000001',source:'Test fixture',kind:'posted',trial:'NCT00000001',topics:['brain'],results:''},
 {title:'Prognosis alone',date:'2026-11-01',url:'https://example.org/preprint',source:'Test fixture',kind:'preprint',topics:['brain']},
 {title:'Molecular subtype prognosis',date:'2026-11-02',url:'https://example.org/other',source:'Test fixture',kind:'paper',topics:['leukemia']},
 {title:'Retraction notice: molecular subtype',date:'2026-11-01',url:'https://example.org/retracted',kind:'paper',topics:['brain']},
 {title:'Unsafe source',date:'2026-11-02',url:'javascript:alert(1)',kind:'paper',topics:['brain']}
]};
const criteria={topic:'brain',scope:'Brain and CNS',a:'molecular subtype',b:'prognosis'};
test('safe canonical records, topic and concept matching',()=>{const records=evidenceRecords(fake);assert.equal(records.length,4);assert.equal(safeLink('http://example.com'),null);const m=queryRecords(records,criteria);assert.deepEqual(m.map(r=>r.match),['Both concepts','Concept A only','Concept B only']);assert.equal(m[0].type,'Clinical research publication')});
test('brief does not claim clinical findings; reports source gaps',()=>{const m=queryRecords(evidenceRecords(fake),criteria);const b=makeBrief(criteria,m,m.slice(0,1),fake.updated);assert.equal(b.hypotheses.length,3);assert.equal(b.rows.length,1);assert.equal(b.counts['Both concepts'],1);assert.match(briefText(b),/UNTESTED/);assert.match(briefText(b),/not established findings/);assert.equal(b.rows[0].url,m[0].url);const empty=makeBrief(criteria,[],[],fake.updated);assert.match(empty.gaps[0],/not evidence of an absence/);assert.match(empty.gaps[1],/No indexed metadata/)});
test('snapshot comparison respects topic and terms',()=>{const m=queryRecords(evidenceRecords(fake),criteria);const a=makeBrief(criteria,m,m,fake.updated);const b=makeBrief(criteria,m.slice(1),m.slice(1),fake.updated);assert.equal(compareBrief(a,b).notInCurrent,1);assert.throws(()=>compareBrief({...a,criteria:{...criteria,a:'other'}},b))});
test('real research index loads and homepage priority is first',()=>{const index=JSON.parse(readFileSync(new URL('../data/oncology/latest.json',import.meta.url)));const m=queryRecords(evidenceRecords(index),{topic:'brain',a:'glioma',b:''});assert.ok(m.length>0);assert.ok(m.every(r=>r.topics.includes('brain')));const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');assert.ok(html.includes('href="generative-epistemology/"'));assert.ok(html.indexOf('href="generative-epistemology/"')<html.indexOf('href="https://douggarceau.com/archive-search/"'));});

import {withReferences} from '../generative-epistemology/references.mjs';

const trialRecord = (title, n, topics=['brain','atrt']) => ({
  title, date:'2026-01-01', url:'https://example.org/' + n, topics
});
test('ATRT aliases work in both concept fields without matching incidental words',()=>{
  const aliases=['ATRT','AT/RT','AT-RT','atypical teratoid/rhabdoid tumor',
    'Atypical Teratoid Rhabdoid Tumours','atypical teratoid-rhabdoid tumour'];
  const items=aliases.map((name,i)=>trialRecord(name+' and XPO1',i));
  const unrelated=['at diagnosis before RT','ATRTX','preAT/RT','AT-RT9','rhabdoid kidney tumor'];
  const records=evidenceRecords({items:[...items,...unrelated.map((t,i)=>trialRecord(t,100+i))]});
  for(const alias of aliases){
    const hits=queryRecords(records,{topic:'all',a:alias});
    assert.equal(hits.length,aliases.length);
    const paired=queryRecords(records,{topic:'brain',a:'XPO1',b:alias});
    assert.equal(paired.length,aliases.length);
    assert.ok(paired.every(r=>r.match==='Both concepts'));
  }
  assert.equal(queryRecords(records,{topic:'all',a:'rhabdoid'}).length,4);
});
test('workshop is searchable across topics without adding unrelated rhabdoid tumors',()=>{
  const url='https://pubmed.ncbi.nlm.nih.gov/41680284/';
  const workshop={...trialRecord('Paediatric Therapeutic Development Workshop on rhabdoid tumours.',1,['general']),url};
  const kidney=trialRecord('Workshop on rhabdoid tumours of the kidney',2,['kidney']);
  const records=evidenceRecords({items:[workshop,kidney]});
  for(const topic of ['brain','atrt','general','all']){
    const m=queryRecords(records,{topic,a:'AT/RT',b:'workshop'});
    assert.deepEqual(m.filter(r=>r.rank===3).map(r=>r.url),[url]);
    if(topic!=='all') assert.equal(m.length,1);
  }
  assert.deepEqual(workshop.topics,['general']);
  assert.deepEqual(records[1].topics,['kidney']);
  assert.equal(queryRecords(records,{topic:'kidney',a:'ATRT'}).length,0);
});
test('gene and protein aliases retrieve equivalent records without changing disease or drug scope',()=>{
  const b1=['SMARCB1','INI1','INI-1','INI‑1','BAF47','hSNF5','SNF5'];
  const a4=['SMARCA4','BRG1'];
  const distractors=['SMARCA2','BRG10','SMARCB10','INI-10','INI 2','BAF470','SNF5A','hSNF50','BAF','SWI/SNF','DCAF5','EZH2'];
  const items=[...b1,...a4,...distractors].map((term,i)=>trialRecord(term,i,['kidney']));
  const records=evidenceRecords({items});
  for (const group of [b1,a4]) for (const a of group){
    assert.deepEqual(queryRecords(records,{topic:'all',a}).map(r=>r.title).sort(),[...group].sort());
    assert.equal(queryRecords(records,{topic:'atrt',a}).length,0);
  }
  const dual=evidenceRecords({items:[
    {...trialRecord('Analysis',1),terms:['INI-1 loss'],summary:'Retained BRG1 expression'},
    trialRecord('SMARCB1 only',2),trialRecord('SMARCA4 only',3)
  ]});
  const hits=queryRecords(dual,{topic:'all',a:'SMARCB1',b:'SMARCA4'});
  assert.deepEqual(hits.map(r=>r.match),['Both concepts','Concept A only','Concept B only']);
  assert.equal(hits[0].summary,'Retained BRG1 expression');
  assert.equal(queryRecords(dual,{topic:'all',a:'ATRT'}).length,0);
});
test('target, therapeutic class and agent stay distinct',()=>{
  const items=['EZH2','epigenetic inhibitor','tazemetostat','BRD9','FHD-609','DCAF5'].map((t,i)=>trialRecord(t,i));
  const records=evidenceRecords({items});
  for(const {title:a} of items) assert.deepEqual(queryRecords(records,{topic:'all',a}).map(r=>r.title),[a]);
});

test('reviewed references are separate from results and do not revive removed sources',()=>{
  const withRefs=withReferences({items:[]});
  const rows=evidenceRecords(withRefs);
  assert.equal(rows.filter(r=>r.type==='Conference abstract').length,2);
  assert.ok(rows.filter(r=>r.trial).every(r=>r.type.startsWith('Trial reference')));
  assert.equal(queryRecords(rows,{topic:'atrt',a:'AT/RT',b:'CSF'}).filter(r=>r.rank===3).length,2);
  assert.equal(queryRecords(rows,{topic:'brain',a:'43108467'}).length,1);
  const withdrawn={url:'https://pubmed.ncbi.nlm.nih.gov/43108467/',title:'Retraction notice',date:'2026-01-01'};
  assert.ok(!evidenceRecords(withReferences({items:[withdrawn]})).some(r=>r.url===withdrawn.url));
  assert.equal(withReferences(withRefs).items.length,withRefs.items.length);
  const duplicate={url:'https://doi.org/10.1093/neuonc/noag296',title:'A copy',date:'2026-11-30'};
  assert.equal(withReferences({items:[duplicate]}).items.length,5);
  const trial={url:'https://clinicaltrials.gov/study/NCT07447076?viewType=Table'};
  assert.equal(withReferences({items:[trial]}).items.length,5);
});
test('maps use exact tokens, distinguish RTPS subtypes and preserve Unicode',()=>{
  const rows=evidenceRecords({items:['RTPS1 glioma','RTPS2 gliomas','神経膠腫','tazemetostat'].map((v,i)=>trialRecord(v,i))});
  const n=a=>queryRecords(rows,{topic:'all',a}).length;
  assert.equal(n('RTPS1'),1);assert.equal(n('RTPS'),2);assert.equal(n('glioma'),1);
  assert.equal(n('神経膠腫'),1);assert.equal(n('Tazverik'),1);assert.equal(n('EZH2'),0);
});
