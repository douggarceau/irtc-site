'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {audit}=require('../research/core.js');
const {version,inventory,evaluate,journal,snapshots}=require('../scripts/review.cjs');
const data=snapshots(process.env.SNAPSHOT);
const now=Date.parse(data.latest.updated);
const current=audit(data,now);
const trial=current.rows.find(r=>r.nct && r.enroll>0);
const claim={url:trial.url,version:version(trial),field:'enroll',value:trial.enroll};

test('replay detects edits, source drops and review holds without claiming retractions',()=>{
  const first=inventory(data,null,now);
  const replay=inventory(data,first,now);
  assert.equal(first.added.length,current.rows.length);
  assert.deepEqual(replay.reviewQueue,[]);
  assert.deepEqual(replay.invalidate,[]);
  const changed=structuredClone(data);
  changed.trials.items.find(s=>s.nct===trial.nct).enroll++;
  assert.deepEqual(inventory(changed,first,now).invalidate,[trial.url]);
  changed.history.push({url:trial.url,action:'hold',version:1,date:trial.date,reason:'Testing hold'});
  const event=inventory(changed,first,now);
  assert.deepEqual(event.unavailable,[trial.url]);
  assert.deepEqual(event.invalidate,[trial.url]);
  assert.throws(()=>inventory({...data,grants:null},first,now));
  assert.throws(()=>inventory(data,{...first,updated:'2999-01-01T00:00Z'},now));
});
test('journal links audits, rejects concurrent writes and detects broken history',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'enclave-test-'));
  try {
    const a=journal(dir,data,now),b=journal(dir,data,now+1000);
    assert.equal(b.parent,a.hash);
    assert.equal(b.inventory.changed.length,0);
    const lock=path.join(dir,'.review-lock');
    fs.writeFileSync(lock,'');
    assert.throws(()=>journal(dir,data,now),/EEXIST/);
    fs.unlinkSync(lock);
    fs.appendFileSync(path.join(dir,'metadata-audits.jsonl'),'{}\n');
    assert.throws(()=>journal(dir,data,now),/chain mismatch/);
    assert.throws(()=>journal(__dirname,data,now),/outside/);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
function fixtures() {
  return Object.fromEntries(['source','independent','adversarial'].map(role=>[role,{
    model:'fixture-'+role,revision:'1',run:async r=>({assertion:r.assertion,verdict:'agree'})
  }]));
}
test('a withheld, unsupported, changed or misquoted assertion consumes no model calls',async()=>{
  for (const modified of [{url:'https://example.org/'},{field:'therapy'},{value:String(trial.enroll)},{version:'stale'}]) {
    const res=await evaluate(current,{...claim,...modified},fixtures());
    assert.equal(res.state,'withheld');assert.equal(res.calls,0);
  }
});
test('reject absent reviewers, repeated models and out-of-policy budgets',async()=>{
  const team=fixtures(); team.independent.model=team.source.model;
  for (const [who,maxCalls] of [[null,3],[team,3],[fixtures(),2],[fixtures(),4]]) {
    const res=await evaluate(current,claim,who,{maxCalls});
    assert.equal(res.calls,0);assert.equal(res.state,'withheld');
  }
});
test('timeouts, conflicting evidence, malformed outputs and errors all block advancement',async()=>{
  for (const run of [async r=>({assertion:r.assertion,verdict:'dispute'}),
      async()=>({assertion:'wrong',verdict:'agree'}),async()=>{throw Error('offline');},()=>new Promise(()=>{})]) {
    const team=fixtures();team.adversarial.run=run;
    const res=await evaluate(current,claim,team,{timeoutMs:20});
    assert.equal(res.state,'withheld');
    assert.equal(res.calls,3);
  }
});
test('agreement cannot publish and reviewers receive only the assertion',async()=>{
  const team=fixtures();
  team.independent.run=async r=>{
    assert.ok(Object.isFrozen(r));
    assert.deepEqual(Object.keys(r).sort(),['assertion','field','url','value','version']);
    return {assertion:r.assertion,verdict:'agree'};
  };
  const res=await evaluate(current,claim,team);
  assert.equal(res.state,'pending-human-review');
  assert.equal(res.calls,3);
});
