'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {build}=require('../scripts/publication.cjs');
const {snapshots}=require('../scripts/review.cjs');
const {release,csv,ris}=require('../research/core.js');
const obs=require('../data/oncology/observed.json');
const latest=require('../data/oncology/latest.json');
const data=snapshots();
const sample=latest.items.find(r=>r.nct);
const run=(input=data,source=obs)=>build(input,source,latest.benchmark);
test('stored projection matches the shared gate and excludes stale decisions',()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(run())),latest);
  assert.throws(()=>run(data,{...obs,checked:'2000-01-01T00:00:00Z'}));
  assert.throws(()=>release({latest,history:[{}],topics:data.topics}));
});
test('hold follows a record into the directory, every export and saved record selection',()=>{
  const history=[...data.history,{version:1,action:'hold',date:sample.date,url:sample.url,reason:'Pending review'}];
  const gated=run({...data,history});
  const rows=release({latest:gated,history,topics:data.topics}).rows;
  assert.ok(!rows.some(r=>r.url===sample.url));
  assert.ok(!gated.locations.some(s=>s.trial===sample.nct));
  for(const output of [csv(rows),ris(rows)])assert.ok(!output.includes(sample.url));
});
test('conflicts, notices, missing evidence and changed registry fields cannot pass',()=>{
  for(const patch of [{alerts:['ErratumIn:20']},{status:'CHANGED'},{enrollment:-12},{maximum:'500 Years'},null]){
    const observed=structuredClone(obs);
    const rows=observed.sources.trials.rows;
    if(patch)Object.assign(rows[sample.nct],patch);else delete rows[sample.nct];
    const publicData=run(data,observed);
    assert.ok(!publicData.items.some(r=>r.nct===sample.nct));
  }
});
test('site refuses unversioned, missing or unfiltered data',()=>{
  for(const index of [{...latest,schema:1},{...latest,items:[{}]},null]){
    assert.throws(()=>release({latest:index,history:[],topics:data.topics}));
  }
});
test('directory cannot substitute a site or recipient from another source',()=>{
  const observed=structuredClone(obs);
  const r=latest.items.find(r=>r.nct && observed.sources.trials.rows[r.nct].facilities.length);
  const source=observed.sources.trials.rows[r.nct];
  assert.ok(latest.locations.some(s=>s.trial===r.nct && s.name===source.facilities[0][0]));
  source.facilities[0][0]='Altered hospital';
  assert.throws(()=>run(data,observed),/directory mismatch/);
  const awards=structuredClone(obs);
  const url=latest.grants[0].url;
  awards.sources.grants.rows[url.split('/').at(-1)].recipient[0]='Altered recipient';
  const changed=run(data,awards);
  assert.ok(!changed.grants.some(r=>r.url===url));
  assert.ok(!changed.items.some(r=>r.url===url));
});
test('title check skips changed content and cannot authorize a release',()=>{
  const {titleAudit}=require('../scripts/publication.cjs');
  const empty=titleAudit({});
  assert.equal(empty.changed,empty.size);
  assert.equal(empty.tp+empty.tn+empty.fp+empty.fn,0);
  const s=latest.sample;
  assert.equal(s.tp+s.tn+s.fp+s.fn+s.uncertain+s.changed,s.size);
  const src=structuredClone(obs);
  const row=src.sources.pubs.rows['43108447'];
  if(row?.assertion){
    row.assertion.denominator=0;
    assert.equal(run(data,src).fractions,0);
  }
});
test('browser rejects unbound directory links and missing population labels',()=>{
  for(const change of [
    {locations:[{...latest.locations[0],trial:'NCT00000000'}]},
    {locations:[{...latest.locations[0],url:'https://example.org/'}]},
    {grants:[{...latest.grants[0],url:'https://example.org/'}]},
    {items:[{...latest.items[0],population:''},...latest.items.slice(1)]}
  ]){
    assert.throws(()=>release({latest:{...latest,...change},history:data.history,topics:data.topics}));
  }
});
test('2026 NLM references resolve a limited set and never invent unknown descriptors',()=>{
  const {terminology}=require('../research/core.js');
  const result=terminology(['D008527','D008527','D999999999']);
  assert.equal(result.unmapped,1);
  assert.deepEqual(result.known,[{id:'D008527',label:'Medulloblastoma',url:'https://meshb.nlm.nih.gov/record/ui?ui=D008527'}]);
  assert.throws(()=>terminology(['D001932&injected=yes']));
  assert.ok(latest.mapped>0 && latest.mapped<=latest.descriptors);
});
