'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const core = require('../research/core.js');
const snapshot = process.env.SNAPSHOT || path.join(__dirname,'../data/oncology');
const base = {history:require('../research/history.json')};
for (const name of ['latest','topics',...Object.keys(core.sources)]) {
  base[name] = JSON.parse(fs.readFileSync(path.join(snapshot,name+'.json'),'utf8'));
}
const now = Date.parse(base.latest.updated);
const run = d=>core.audit(d,now);
const paper = base.latest.items.find(n=>n.kind==='paper' && !core.ambiguous(n.title));
const trial = base.latest.items.find(n=>n.trial && n.channels.includes('recruiting'));
function sample(n=paper) {
  return structuredClone({...base,history:[],latest:{...base.latest,items:[n]}});
}

test('every candidate is counted once, no unreviewed summaries escape',()=>{
  const a=run(base);
  assert.equal(a.rows.length+Object.values(a.held).reduce((x,y)=>x+y,0),a.checked);
  assert.equal(new Set(a.rows.map(r=>r.url)).size,a.rows.length);
  assert.ok(a.diagnostics.every(s=>s.valid));
  assert.ok(a.rows.every(r=>!('summary' in r) && a.topics.has(r.topics[0])));
  assert.ok(a.rows.some(r=>r.nct && r.topics.includes('brain')));
  assert.equal(base.topics[0].id,'brain');
  assert.deepEqual(run(base),a);
});
test('quarantine ambiguous age signals without losing explicit pediatric wording',()=>{
  for (const scale of ['Child-Pugh','Child–Pugh','Child Turcotte Pugh']) {
    assert.ok(core.ambiguous(scale+' classification'));
    assert.ok(!core.ambiguous('Pediatric cancer and '+scale));
  }
  assert.ok(!core.ambiguous('Cancer in a child'));
});
test('missing or inconsistent source suppresses its own records',()=>{
  const a=run({...base,pubs:null});
  assert.ok(!a.rows.some(r=>r.key==='pubs'));
  assert.ok(a.rows.some(r=>r.key==='trials'));
  const b=sample(); b.pubs.updated='2000-01-02T10:00Z';
  assert.equal(run(b).rows.length,0);
});
test('title, source, date, age and topic integrity',()=>{
  for (const edit of [{title:'Unmatched'}, {source:'Another source'}, {date:'2026-02-30'},
                       {date:'2999-01-01'}, {topics:['missing']}, {kind:'generated'},
                       {channels:['papers','recruiting']}, {channels:['news']}]) {
    assert.equal(run(sample({...paper,...edit})).rows.length,0);
  }
  for (const edit of [{maxAge:'18 Years'},{status:'COMPLETED'},{enroll:-2},{events:[]}]) {
    const d=sample(trial);
    Object.assign(d.trials.items.find(t=>t.nct===trial.trial),edit);
    assert.equal(run(d).rows.length,0);
  }
  assert.ok(core.childLimit('215 Months'));
  assert.ok(!core.childLimit('216 Months'));
  assert.ok(!core.childLimit('not supplied'));
});
test('duplicate URLs, conflicting source IDs, withdrawal titles and future snapshots',()=>{
  let d=sample();d.latest.items.push(paper);
  assert.equal(run(d).rows.length,1);
  const pub=d.pubs.items.find(p=>p.title===paper.title);
  d.pubs.items.push(pub);d.pubs.total++;
  assert.equal(run(d).rows.length,0);
  d=sample();
  d.pubs.items.find(p=>p.title===paper.title).title=d.latest.items[0].title='RETRACTED: '+paper.title;
  assert.equal(run(d).rows.length,0);
  assert.throws(()=>core.audit(d,now-3600000));
  assert.ok(core.audit(d,now+90000000).diagnostics.some(s=>s.state==='Over 24 hours old'));
});
test('review hold cannot be lifted by a broken history or unreferenced decision',()=>{
  const d=sample(),event={version:1,date:paper.date,url:paper.url,action:'hold',reason:'Review pending'};
  d.history=[event];
  assert.equal(run(d).rows.length,0);
  d.history.push({...event,version:2,action:'reinstated'});
  assert.throws(()=>run(d));
  d.history[1].evidence=paper.url;
  assert.equal(run(d).rows.length,1);
  d.history[1].version=4;
  assert.throws(()=>run(d));
  assert.throws(()=>run({...d,history:null}));
});
test('reject malformed links and spreadsheet formulas',()=>{
  for (const v of ['http://example.org/','https://name@example.org/','https://example.org/ a','file:///tmp/a','javascript:void(0)']) {
    assert.equal(core.safeURL(v),false);
  }
  assert.equal(core.safeURL(paper.url),true);
  const rows = [{...paper,title:' =1+2,"test"',key:'pubs',source:'A\nB'}];
  assert.ok(core.csv(rows).includes('"\u0027 =1+2,""test"""'));
  assert.ok(core.ris(rows).includes('JO  - A B\r\n'));
  assert.ok(core.ris(rows).includes('UR  - '+paper.url));
});
