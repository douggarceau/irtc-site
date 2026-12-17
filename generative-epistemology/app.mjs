import {withReferences, reviewedOn} from './references.mjs';
import {evidenceRecords,queryRecords,makeBrief,briefText,compareBrief,publicTerm,words} from './core.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
let index, records=[], matches=[], choices=new Set(), criteria, visible=24;
const brief=()=>({...makeBrief(criteria,matches,matches.filter(r=>choices.has(r.url)),index.updated),referencesReviewed:reviewedOn});
const fill=(id,items,render)=>$(id).replaceChildren(...items.map(render));
function renderRecords(){
  $('record-count').textContent=choices.size+' selected · showing '+Math.min(visible,matches.length)+' of '+matches.length+' matches';
  fill('records',matches.slice(0,visible),r=>{
    const li=el('li'), input=el('input'), body=el('div'), link=el('a',r.title);
    input.type='checkbox';input.checked=choices.has(r.url);input.setAttribute('aria-label','Include '+r.title);
    input.addEventListener('change',()=>{if(input.checked)choices.add(r.url);else choices.delete(r.url);$('record-count').textContent=choices.size+' selected · showing '+Math.min(visible,matches.length)+' of '+matches.length+' matches';renderAnalysis()});
    link.href=r.url;link.target='_blank';link.rel='noopener noreferrer';
    body.append(link,el('p',r.type+' · '+r.source+' · '+r.date+' · '+r.match,'meta'));
    if(r.summary)body.append(el('p',r.summary,'meta'));
    li.append(input,body);return li;
  });
  $('more').hidden=visible>=matches.length;
}
function renderAnalysis(){
  const b=brief();
  $('counts').textContent=b.matchCount+' matching indexed records'+(Object.keys(b.counts).length?' · '+Object.entries(b.counts).map(([k,v])=>k+': '+v).join(' · '):'');
  fill('types',Object.entries(b.types),([k,v])=>{const box=el('div');box.append(el('strong',v),el('span',k));return box});
  fill('limitations',b.gaps,s=>el('p',s,'hint'));
  fill('hypotheses',b.hypotheses,h=>{const box=el('article',undefined,'hypothesis');box.append(el('h3',h.label),el('p',h.statement),el('p','Evidence review: '+h.test,'hint'));return box});
  fill('plan',b.plan,s=>el('li',s));
}
function download(name,content,type){
  const url=URL.createObjectURL(new Blob([content],{type}));const a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('query-form').addEventListener('submit',e=>{
  e.preventDefault();const a=publicTerm($('a').value),b=publicTerm($('b').value);
  if(!words(a).length){$('index-status').textContent='Enter at least one public research term.';return}
  criteria={a,b,topic:$('topic').value,scope:$('topic').selectedOptions[0].textContent.trim()};
  matches=queryRecords(records,criteria);choices=new Set(matches.slice(0,8).map(r=>r.url));visible=24;
  $('revision').textContent='';$('prior').value='';$('result').hidden=false;renderRecords();renderAnalysis();
});
$('more').addEventListener('click',()=>{visible+=24;renderRecords()});
$('download').addEventListener('click',()=>download('enclave-research-brief.txt',briefText(brief()),'text/plain;charset=utf-8'));
$('save').addEventListener('click',()=>download('enclave-evidence-snapshot.json',JSON.stringify(brief(),null,2),'application/json'));
$('prior').addEventListener('change',async()=>{
  const f=$('prior').files[0];if(!f)return;
  try{if(f.size>4*1024*1024)throw new Error('Snapshot exceeds 4 MB.');const c=compareBrief(JSON.parse(await f.text()),brief());$('revision').textContent='Prior index: '+c.priorDate+' · '+c.newSources+' newly matching records · '+c.notInCurrent+' prior records no longer matching. A change in index coverage is not a change in scientific evidence.'}
  catch(e){$('revision').textContent='Could not compare: '+e.message}
});
async function load(){
  const get=async url=>{const r=await fetch(url,{cache:'no-cache'});if(!r.ok)throw new Error('Could not retrieve '+url);return r.json()};
  try{
    const [data,topics]=await Promise.all([get('../data/oncology/latest.json'),get('../data/oncology/topics.json')]);
    if(!Array.isArray(data.items)||!Array.isArray(topics))throw new Error('Unexpected source format.');
    index=data;records=evidenceRecords(withReferences(data));
    if(!records.length)throw new Error('No valid records in index.');
    for(const t of topics){const group=el('optgroup');group.label=t.label;for(const row of [t,...(t.children||[])]){const opt=el('option',row.label);opt.value=row.id;group.append(opt)}$('topic').append(group)}
    if(topics.some(t=>t.id==='brain'))$('topic').value='brain';
    $('index-status').textContent=records.length+' searchable records, including '+records.filter(r=>r.reference).length+' supplemental references (reviewed '+reviewedOn+') · Source index updated '+(data.updated||'unknown')+' · Pediatric oncology coverage is incomplete.';
    $('run').disabled=false;
  }catch(e){$('index-status').textContent='Research index unavailable. No evidence map can be generated until the source loads. '+e.message}
}
load();
