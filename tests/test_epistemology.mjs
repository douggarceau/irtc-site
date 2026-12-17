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
