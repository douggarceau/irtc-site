/* Server-side/offline review queue. No publishing, network calls or provider credentials. */
'use strict';
const {createHash,randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../research/core.js');
const ROOT = path.resolve(__dirname,'..');
const RULES = 'metadata-v1';
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

function snapshots(dir=path.join(ROOT,'data/oncology')) {
  const inputs = {history:JSON.parse(fs.readFileSync(path.join(ROOT,'research/history.json'),'utf8'))};
  for (const key of ['latest','topics',...Object.keys(core.sources)]) {
    inputs[key] = JSON.parse(fs.readFileSync(path.join(dir,key+'.json'),'utf8'));
  }
  return inputs;
}

// A refresh timestamp alone does not change evidence. A content edit or rule change does.
function version(row) {
  const {updated,search,...record} = row;
  return digest([RULES,record]);
}
function inventory(inputs,previous=null,now=Date.now()) {
  const audit = core.audit(inputs,now);
  if (!audit.rows.length || audit.diagnostics.some(s=>!s.valid)) {
    throw Error('Incomplete sources. Keep the last complete inventory.');
  }
  if (previous && Date.parse(previous.updated)>Date.parse(audit.updated)) throw Error('Older snapshot');
  const records = Object.fromEntries(audit.rows.map(r=>[r.url,version(r)]));
  const before = previous?.records || {};
  const added = [], changed = [], unavailable = [];
  for (const [url,hash] of Object.entries(records)) {
    if (!Object.hasOwn(before,url)) added.push(url);
    else if (before[url]!==hash) changed.push(url);
  }
  for (const url of Object.keys(before)) if (!Object.hasOwn(records,url)) unavailable.push(url);
  return {
    rules:RULES,updated:audit.updated,checked:audit.checked,held:audit.held,
    sources:audit.diagnostics,records,added,changed,unavailable,
    // Disappearance can mean a search window changed. It does not establish retraction.
    invalidate:[...changed,...unavailable],reviewQueue:[...changed,...added]
  };
}

// Store outside any served checkout. A create-only lock prevents overlapping writers.
function journal(dir,inputs,now=Date.now()) {
  const folder = fs.realpathSync(dir);
  const relative = path.relative(ROOT,folder);
  if (relative!=='..' && !relative.startsWith('..'+path.sep)) throw Error('Choose a journal outside the checkout');
  const lock = path.join(folder,'.review-lock');
  const handle = fs.openSync(lock,'wx',0o600);
  try {
    const file = path.join(folder,'metadata-audits.jsonl');
    const lines = fs.existsSync(file) ? fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean) : [];
    let previous=null;
    for (const line of lines) {
      const {hash,...event} = JSON.parse(line);
      if (hash!==digest(event) || event.parent!==(previous?.hash || null)) throw Error('Audit chain mismatch');
      previous={...event,hash};
    }
    const result = inventory(inputs,previous?.inventory,now);
    const event = {parent:previous?.hash||null,at:new Date(now).toISOString(),inventory:result};
    const entry = {...event,hash:digest(event)};
    fs.appendFileSync(file,JSON.stringify(entry)+'\n',{encoding:'utf8',mode:0o600,flush:true});
    return entry;
  } finally {
    fs.closeSync(handle);
    fs.unlinkSync(lock);
  }
}

const roles = ['source','independent','adversarial'];
// Only typed, source-bound metadata assertions can enter this evaluation harness.
// Never pass a user prompt, an article body, or another reviewer's output to a reviewer.
const fields = new Set(['date','nct','status','sites','enroll','pmid','doi','award']);
async function evaluate(audit,claim,reviewers,{maxCalls=3,timeoutMs=3000}={}) {
  const result = {id:randomUUID(),state:'withheld',reason:'Invalid reference',calls:0,reviews:[]};
  const row = audit.rows.find(r=>r.url===claim?.url);
  if (!row || version(row)!==claim.version || !fields.has(claim.field) ||
      !Object.hasOwn(row,claim.field) || row[claim.field]==null || row[claim.field]==='') return result;
  const evidence = row[claim.field];
  result.assertion = digest([claim.version,claim.field,claim.value]);
  if (claim.value !== evidence) return {...result,reason:'Field mismatch'};
  if (!Number.isSafeInteger(maxCalls) || maxCalls<roles.length || maxCalls>3 ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs<1 || timeoutMs>30000) {
    return {...result,reason:'Review budget unavailable'};
  }
  const team=roles.map(role=>reviewers?.[role]);
  if (team.some(agent=>!agent || typeof agent.run!=='function' ||
      typeof agent.model!=='string' || !agent.model.trim() || typeof agent.revision!=='string' || !agent.revision.trim()) ||
      new Set(team.map(a=>a.model.trim().toLowerCase())).size!==roles.length) {
    return {...result,reason:'Missing or overlapping reviewers'};
  }
  const request = Object.freeze({url:row.url,version:claim.version,field:claim.field,
    value:evidence,assertion:result.assertion});
  result.reviews = await Promise.all(team.map(async (agent,i)=>{
    const role=roles[i], control=new AbortController();
    const info={role,model:agent.model,revision:agent.revision};
    let timer;
    try {
      const deadline=new Promise((_,reject)=>{
        timer=setTimeout(()=>{control.abort();reject(Error('timeout'));},timeoutMs);
      });
      result.calls++;
      const answer=await Promise.race([agent.run(request,control.signal),deadline]);
      if (answer?.assertion!==request.assertion || !['agree','dispute','uncertain'].includes(answer.verdict)) {
        return {...info,verdict:'invalid'};
      }
      return {...info,verdict:answer.verdict};
    } catch { return {...info,verdict:'unavailable'}; }
    finally { clearTimeout(timer); }
  }));
  if (result.reviews.some(r=>r.verdict!=='agree')) return {...result,reason:'Review incomplete or disputed'};
  return {...result,state:'pending-human-review',reason:'Metadata evaluation only'};
}

module.exports={inventory,journal,version,evaluate,snapshots};
if (require.main===module) {
  const dir=process.argv[2];
  if (!dir) throw Error('Supply an existing output directory outside the served checkout');
  const {inventory:a,hash}=journal(dir,snapshots());
  console.log(JSON.stringify({hash,updated:a.updated,checked:a.checked,held:a.held,
    visible:Object.keys(a.records).length,added:a.added.length,changed:a.changed.length,
    unavailable:a.unavailable.length,invalidated:a.invalidate.length}));
}
