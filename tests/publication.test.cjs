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
