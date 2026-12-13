const test=require('node:test'),assert=require('node:assert/strict');
const screen=require('../research/screen.js');
const cases=[
  ['allegation','fraud'],['personal criticism','terrible'],['allegation','negligent'],
  ['privacy','patient name'],['medical','guaranteed cure'],['affiliation','endorsed by'],
  ['rights','without permission'],['confidential','unpublished'],['threat','pay us or'],
  ['sensitive','password='],['allegation','f\u200braud']
];
for(const [category,token] of cases)test('suspend '+category,()=>{
 const input='Example — '+token+'.';
 for(const channel of ['website','rss','email','social','report','pdf','notification','txt','csv','ris','print']){
  const result=screen.review(channel,input);
  assert.equal(result.disposition,'BLOCKED_COUNSEL_REQUIRED');
  const hit=result.findings[0];
  assert.equal(hit.category,category);
  assert.equal(hit.language,token);
  assert.equal(input.slice(hit.start,hit.end),token);
  assert.ok(hit.reason && hit.replacement);
 }
});
test('never auto-clear or accept an owner override',()=>{
 assert.equal(screen.review('website','Two methods differ.',{owner:true}).disposition,'HOLD_UNREVIEWED');
 assert.equal(screen.review('social','fraud',{owner:true}).disposition,'BLOCKED_COUNSEL_REQUIRED');
 assert.throws(()=>screen.review('unknown','text'));
 for(const input of ['',null,{},'  '])assert.throws(()=>screen.review('email',input));
});
