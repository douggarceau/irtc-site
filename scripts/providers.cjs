/* Optional server-side HTTP clients. No browser imports, discovery, tools or publishing. */
'use strict';
const intent={
  source:'Check the proposed field against the corresponding registry field. Require an exact match.',
  independent:'Independently select the relevant field from the registry object. Check identity, date, units and enrollment basis.',
  adversarial:'Look for mistaken identity, stale dates, incorrect status, confusion of sites and people or estimated and actual counts. Dispute any mismatch.'
};
const providers=['openai','anthropic','gemini'];
const roles=Object.keys(intent);
const keys=['OPENAI_API_KEY','ANTHROPIC_API_KEY','GEMINI_API_KEY'];

function config(env){
  if(env.ENCLAVE_ENABLE_PAID_REVIEW!=='yes')throw Error('Model calls disabled');
  const models=providers.map(p=>env['ENCLAVE_'+p.toUpperCase()+'_MODEL']);
  if(models.some(m=>typeof m!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(m)) ||
     keys.some(k=>!env[k]?.trim()) || new Set(models.map(m=>m.toLowerCase())).size!==3)
    throw Error('Missing credentials or separate model versions');
  return models;
}

function prepare(provider,model,key,role,payload,task=null){
  const headers={'content-type':'application/json'};
  const system=task || intent[role]+' Compare only the supplied structured fields. Enrollment is a registry count with a separate basis, sites is a count of listed locations. Never infer treatment effect or clinical eligibility. If insufficient, use uncertain. Return only JSON with exactly two keys: assertion (copy the digest) and verdict (agree, dispute or uncertain).';
  const input=JSON.stringify(payload);
  if(provider==='openai')return {
    url:'https://api.openai.com/v1/responses',headers:{...headers,authorization:'Bearer '+key},
    body:{model,instructions:system,input,store:false,max_output_tokens:384},
    extract:r=>{
      const parts=r.output?.filter(x=>x.type==='message');
      if(r.status!=='completed'||parts?.length!==1||parts[0].content?.length!==1||
         parts[0].content[0].type!=='output_text')throw Error('Incomplete response');
      return parts[0].content[0].text;
    }};
  if(provider==='anthropic')return {
    url:'https://api.anthropic.com/v1/messages',headers:{...headers,'x-api-key':key,'anthropic-version':'2023-06-01'},
    body:{model,system,messages:[{role:'user',content:input}],max_tokens:384},
    extract:r=>{
      const parts=r.content?.filter(p=>p.type==='text');
      if(r.stop_reason!=='end_turn'||parts?.length!==1||r.content.some(p=>!['text','thinking','redacted_thinking'].includes(p.type)))throw Error('Incomplete response');
      return parts[0].text;
    }};
  if(provider==='gemini')return {
    url:'https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',
    headers:{...headers,'x-goog-api-key':key},
    body:{systemInstruction:{parts:[{text:system}]},contents:[{role:'user',parts:[{text:input}]}],
          generationConfig:{maxOutputTokens:384,responseMimeType:'application/json'}},
    extract:r=>{
      const c=r.candidates?.[0];
      if(r.candidates?.length!==1||c?.finishReason!=='STOP'||c.content?.parts?.length!==1)throw Error('Incomplete response');
      return c.content.parts[0].text;
    }};
  throw Error('Unknown provider');
}

async function decode(response){
  if(!response.ok||!response.body)throw Error('Unavailable');
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.length;
    if(size>65536)throw Error('Oversize response');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const statuses=new Set(['NOT_YET_RECRUITING','RECRUITING','ENROLLING_BY_INVITATION','ACTIVE_NOT_RECRUITING',
  'COMPLETED','SUSPENDED','TERMINATED','WITHDRAWN','UNKNOWN']);
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000;
function bind(row,obs){
  const src=obs.sources.trials.rows[row.nct];
  if(row.key!=='trials'||obs.checked!==row.updated||!/^NCT\d{8}$/.test(row.nct)||
     row.url!=='https://clinicaltrials.gov/study/'+row.nct||!src||!Array.isArray(src.alerts)||src.alerts.length||
     !/^[0-9a-f]{64}$/.test(src.hash)||src.hash!==row.evidence||!statuses.has(src.status)||
     !count(src.enrollment)||!count(src.locations)||!['ESTIMATED','ACTUAL'].includes(src.basis)||
     !/^\d{4}-\d{2}-\d{2}$/.test(src.last)||src.last!==row.registryUpdated||src.last>obs.checked.slice(0,10)||
     src.status!==row.status||src.basis!==row.enrollmentType||src.enrollment!==row.enroll||src.locations!==row.sites)
    throw Error('Unusable evidence');
  return Object.freeze({nct:row.nct,lastUpdate:src.last,overallStatus:src.status,
    enrollmentCount:src.enrollment,enrollmentType:src.basis,listedLocations:src.locations,sourceHash:src.hash});
}
function team(env,row,obs,http=fetch){
  const models=config(env),registry=bind(row,obs);
  return Object.fromEntries(roles.map((role,i)=>[role,{
    model:models[i],revision:'registry-v1/'+providers[i],
    async run(request,signal){
      if(!['status','sites','enroll'].includes(request.field)||request.value!==row[request.field]||
         request.url!==row.url||!/^[a-f0-9]{64}$/.test(request.assertion))throw Error('Invalid claim');
      const payload={assertion:request.assertion,claim:{nct:row.nct,field:request.field,value:request.value,
        asOf:row.registryUpdated,basis:request.field==='enroll'?row.enrollmentType:null},registry};
      const req=prepare(providers[i],models[i],env[keys[i]],role,payload);
      const response=await http(req.url,{method:'POST',headers:req.headers,body:JSON.stringify(req.body),
        redirect:'error',credentials:'omit',signal});
      const output=req.extract(await decode(response));
      if(typeof output!=='string'||output.length>250)throw Error('Invalid output');
      const result=JSON.parse(output);
      if(!result||Object.keys(result).sort().join(',')!=='assertion,verdict')throw Error('Malformed response');
      return result;
    }
  }]));
}
async function structured(env,i,task,payload,signal,http){
  const models=config(env);
  const req=prepare(providers[i],models[i],env[keys[i]],null,payload,task);
  if(i===0)req.body.max_output_tokens=1024;
  if(i===1)req.body.max_tokens=1024;
  if(i===2)req.body.generationConfig.maxOutputTokens=1024;
  const body=JSON.stringify(req.body);
  if(Buffer.byteLength(body)>8000)throw Error('Oversized task');
  const response=await http(req.url,{method:'POST',headers:req.headers,body,signal,redirect:'error',credentials:'omit'});
  const reply=await decode(response);
  const text=req.extract(reply);
  if(typeof text!=='string'||text.length>2500)throw Error('Invalid reply');
  const usage=reply.usage||reply.usageMetadata||{};
  const input=usage.input_tokens??usage.promptTokenCount;
  const output=usage.output_tokens??(usage.totalTokenCount-input);
  const measured=Number.isSafeInteger(input)&&input>=0&&Number.isSafeInteger(output)&&output>=0;
  return {answer:JSON.parse(text),usage:measured?{input,output}:null};
}
module.exports={team,config,bind,roles,providers,structured};
