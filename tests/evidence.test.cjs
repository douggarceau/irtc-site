'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const core=require('../research/core.js');
const study=require('../research/evidence.js');
const release=require('../data/oncology/latest.json');
const notes=require('../research/abstracts.json');
const row=release.items.find(r=>r.pmid==='43058536');
const trial=release.items.find(r=>r.nct);
test('abstract notes require source identity, fingerprint, DOI and no notice',()=>{
  assert.equal(Object.keys(notes).length,24);
  for(const id of Object.keys(notes)){
    const r=release.items.find(i=>i.pmid===id);
    if(r && r.evidence===notes[id].evidence)assert(study.note(r,notes,release.corrections));
  }
  assert(study.note(row,notes,[]));
  for(const edits of [{key:'grants'},{url:'https://example.org/'},{evidence:'b'.repeat(64)},{doi:'10.0000/other'}])
    assert.equal(study.note({...row,...edits},notes,[]),null);
  assert.equal(study.note(row,notes,[{affected:row.pmid}]),null);
  assert.equal(study.note(row,null,[]),null);
});
test('contrasts preserve incompatible endpoints, uncertain estimates and diagnostic mimics',()=>{
  const pair=['42453193','43058536'].map(id=>({pmid:id,note:notes[id]}));
  assert.match(study.compareCaution(pair),/2 and 4 years/);
  assert.match(study.compareCaution([{studyGroup:'mimic'}]),/separate/);
  assert.equal(study.classify(row,notes['42819555']),'mimic');
  assert.equal(study.classify(row,notes['42971611']),'protocol');
  assert.equal(study.classify({key:'pubs',types:['Systematic Review','Review']},null),'synthesis');
  assert.equal(study.classify({key:'pubs',types:['Journal article'],title:'A study'},null),'article');
  assert.equal(study.classify(trial,null),'registry');
  assert.equal(Number((68/304*100).toFixed(1)),22.4);
  assert.equal(Number((1987/23429*100).toFixed(1)),8.5);
  assert.match(notes['41530397'].observation,/68 of 304.*22.4%/);
  assert.match(notes['43097953'].observation,/1,987.*8.5%/);
});
test('local search handles alternatives, phrases, exclusion, abbreviations and literal markers',()=>{
  const search=(q,s)=>study.query(q,core.fold)(core.fold(s));
  assert(search('"posterior fossa" OR ATRT','a posterior fossa study'));
  assert(search('AT/RT','ATRT MRI'));
  assert(!search('AT/RT','at risk'));
  assert(search('ATRT -MRI','ATRT study'));
  assert(!search('ATRT -MRI','ATRT MRI study'));
  assert(!search('"posterior fossa"','posterior brain fossa'));
  assert(!search('ALL','all subjects with glioma'));
  assert(search('ALL','Acute lymphoblastic leukemia'));
  assert.deepEqual(study.markerSet({title:'MYCN differs from MYC and BRAF',conditions:['MYCN']}),['BRAF','MYC','MYCN']);
  assert.deepEqual(study.markerSet({title:'WALK MYCNOT',conditions:[]}),[]);
  assert(study.sources('atrt','AT/RT').every(s=>s.startsWith('https://')));
});
test('comparison uses only public record fields and shows no fabricated earlier status',()=>{
  const r={...trial,query:'never store',status:'RECRUITING',sites:2,enroll:31};
  const past=JSON.parse(JSON.stringify(study.baseline({updated:'2026-11-02',rows:[r]})));
  assert(!JSON.stringify(past).includes('never store'));
  assert.deepEqual(study.changes(r,null,'2026-11-04'),[]);
  assert.deepEqual(study.changes(r,past,'2026-11-02'),[]);
  assert.deepEqual(study.changes(r,past,'2026-11-04'),[]);
  assert.deepEqual(study.changes({...r,status:'COMPLETED',sites:1},past,'2026-11-04'),['Status RECRUITING → COMPLETED','Sites 2 → 1']);
  assert.deepEqual(study.changes(row,past,'2026-11-04'),['Added to index']);
});

test('comparison links accept only distinct public identifiers',()=>{
  assert.deepEqual(study.comparisonIds('#compare=43058536,42453193'),['43058536','42453193']);
  for(const x of ['#compare=1,1','#compare=user,3','#compare=1,2&topic=x','#compare=1,2,3','#compare=,2'])
    assert.equal(study.comparisonIds(x),null);
  assert(!study.compareCaution([{pmid:'43058536'},{pmid:'42453193'}]).includes('2 and 4'));
});
