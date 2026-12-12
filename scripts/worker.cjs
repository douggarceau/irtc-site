/* One bounded, restartable registry review per invocation. No release or write-back capability. */
'use strict';
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {evaluate,version}=require('./review.cjs');
const {team,config,bind}=require('./providers.cjs');
const {release}=require('../research/core.js');
const root=path.resolve(__dirname,'..');
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const revision='registry-v1';

function jobs(data,obs,models,now){
  const current=release(data,now);
  if(!Number.isFinite(Date.parse(obs.checked))||obs.checked!==current.updated||
      now-Date.parse(obs.checked)>86400000)throw Error('New evidence required');
  const queue=[];
  let skipped=0;
  for(const row of current.rows.filter(r=>r.key==='trials')){
    try{bind(row,obs);}catch{skipped++;continue;}
    for(const field of ['status','enroll','sites']){
      const claim={url:row.url,version:version(row),field,value:row[field]};
      const id=digest([revision,models,claim]);
      queue.push({row,claim,id});
    }
  }
  return {queue,skipped};
}
function positive(n){
  if(!/^[1-9]\d{0,8}$/.test(n))throw Error('Missing budget');
  return Number(n);
}

function openState(folder){
  const dir=fs.realpathSync(folder);
  if(!path.relative(root,dir).startsWith('..'+path.sep)||(fs.statSync(dir).mode&0o077))
    throw Error('Use a restricted directory outside the checkout');
  const file=path.join(dir,'reviews.sqlite');
  if(fs.existsSync(file)&&!fs.lstatSync(file).isFile())throw Error('Invalid state file');
  const {DatabaseSync}=require('node:sqlite');
  const db=new DatabaseSync(file);
  db.exec("PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS jobs (seq INTEGER PRIMARY KEY, day TEXT, started INTEGER, id TEXT, source TEXT, field TEXT, versions TEXT, cost INTEGER, state TEXT, result TEXT, duration INTEGER)");
  return db;
}

function reserve(db,tasks,models,now,env){
  const day=new Date(now).toISOString().slice(0,10);
  const ceiling=positive(env.ENCLAVE_DAILY_MICROUSD),cost=3*positive(env.ENCLAVE_PER_CALL_MICROUSD);
  const calls=positive(env.ENCLAVE_DAILY_CALLS);
  db.exec('BEGIN IMMEDIATE');
  try{
    if(db.prepare('SELECT MAX(started) AS latest FROM jobs').get().latest>now)throw Error('Clock moved backwards');
    const used=db.prepare('SELECT COUNT(*) AS batches,COALESCE(SUM(cost),0) AS amount FROM jobs WHERE day=?').get(day);
    if(3*(used.batches+1)>calls||used.amount+cost>ceiling)throw Error('Daily reservation limit');
    const history=db.prepare('SELECT id,state,started FROM jobs ORDER BY seq').all();
    const last=new Map(),attempts=new Map();
    for(const r of history){
      last.set(r.id,r);
      attempts.set(r.id,(attempts.get(r.id)||0)+1);
    }
    const next=tasks.find(t=>{
      const prior=last.get(t.id);
      return !prior || (['interrupted','unavailable','reserved'].includes(prior.state) &&
        attempts.get(t.id)<2 && now-prior.started>=3600000);
    });
    if(!next){db.exec('COMMIT');return null;}
    db.prepare("UPDATE jobs SET state='interrupted' WHERE state='reserved' AND started<=?").run(now-3600000);
    const seq=db.prepare("INSERT INTO jobs(day,started,id,source,field,versions,cost,state) VALUES(?,?,?,?,?,?,?,'reserved')")
      .run(day,now,next.id,next.row.nct,next.claim.field,JSON.stringify([revision,models,next.row.evidence,next.claim.version]),cost).lastInsertRowid;
    db.exec('COMMIT');
    return {...next,seq};
  }catch(e){db.exec('ROLLBACK');throw e;}
}

async function run({data,obs,folder,env=process.env,now=Date.now(),http=fetch}){
  const models=config(env);
  const {queue,skipped}=jobs(data,obs,models,now);
  const db=openState(folder);
  try{
    const stop=()=>fs.existsSync(path.join(folder,'STOP'));
    if(stop())throw Error('Suspended');
    const next=reserve(db,queue,models,now,env);
    if(!next)return {state:'idle',calls:0,skipped};
    if(stop())throw Error('Suspended');
    const start=performance.now();
    const result=await evaluate({rows:[next.row]},next.claim,team(env,next.row,obs,http),{timeoutMs:20000});
    const failed=result.reviews.some(r=>r.verdict==='unavailable') &&
      result.reviews.every(r=>['agree','unavailable'].includes(r.verdict));
    const state=failed?'unavailable':result.state;
    const elapsed=Math.round(performance.now()-start);
    db.prepare("UPDATE jobs SET result=?,state=?,duration=? WHERE seq=? AND state='reserved'")
      .run(JSON.stringify(result),state,elapsed,next.seq);
    return {id:next.id,state,calls:result.calls,durationMs:elapsed,skipped};
  }finally{db.close();}
}

function metrics(folder){
  const db=openState(folder);
  try{return db.prepare('SELECT day,state,COUNT(*) AS batches,SUM(cost) AS reservedMicroUSD,ROUND(AVG(duration)) AS meanMs FROM jobs GROUP BY day,state ORDER BY day DESC').all();}
  finally{db.close();}
}

module.exports={run,jobs,metrics};
if(require.main===module){
  (async()=>{
    const [command,folder]=process.argv.slice(2);
    if(command==='metrics')return metrics(folder);
    if(!['run','plan'].includes(command))throw Error('Unknown command');
    const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
    const data={latest:read('data/oncology/latest.json'),topics:read('data/oncology/topics.json'),history:read('research/history.json')};
    const obs=read('data/oncology/observed.json');
    if(command==='plan'){
      const {queue,skipped}=jobs(data,obs,[],Date.now());
      return {eligibleAssertions:queue.length,skippedTrials:skipped,calls:0};
    }
    return run({data,obs,folder});
  })().then(x=>console.log(JSON.stringify(x))).catch(()=>{
    console.error('Review blocked. Check source age, authorization, configuration, suspension and local limits.');
    process.exitCode=1;
  });
}
