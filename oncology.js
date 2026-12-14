/* Enclave's public news index. All filters operate on the same deduplicated records. */
(()=>{
'use strict';
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
function link(text,href,cls=''){
  const a=make('a',text,cls);
  if(/^https:\/\//.test(href)){a.href=href;a.target='_blank';a.rel='noopener noreferrer'}
  else if(/^feeds\/[\w-]+\.xml$/.test(href))a.href=href;
  return a;
}
const button=(name,act,cls)=>{const b=make('button',name,cls);b.type='button';b.onclick=act;return b};
const asDate=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
const fold=s=>(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9\u0080-\uffff]+/g,' ').trim();
const load=async name=>{const r=await fetch('data/oncology/'+name+'.json',{cache:'no-cache'});if(!r.ok)throw Error(name);return r.json()};
const channelNames={all:'All updates',trials:'Trial news',recruiting:'Recruiting',results:'Results posted',news:'News briefs',advances:'Research advances',industry:'Industry',teams:'Doctors & care teams',caregivers:'Caregivers',guidance:'Guidelines & reviews',papers:'Journal articles',preprints:'Preprints',funding:'Funding',regulatory:'Regulatory updates'};
const getState=()=>new URLSearchParams(location.search);
let topic='all',view='all',limit=18,kind='',q='',period=365,topics=[],labels={},news=[],sites=[],directorySize=12;
const narrow=matchMedia('(max-width: 1040px)');
const sidebar=()=>{for(const id of ['cancerMenu','facilityMenu'])$(id).open=!narrow.matches};
sidebar();narrow.addEventListener('change',sidebar);
function restore(){
  const state=getState();
  topic=Object.hasOwn(labels,state.get('topic'))?state.get('topic'):'all';
  view=Object.hasOwn(channelNames,state.get('view'))?state.get('view'):'all';
  q=$('oQuery').value='';period=365;$('oDays').value='365';limit=18;
}
function change(t,v){
  topic=t;view=v;limit=18;q=$('oQuery').value='';
  if(t==='all'&&v==='all'){period=365;$('oDays').value='365'}
  const u=new URL(location.href);
  for(const [name,value] of [['topic',topic],['view',view]])value==='all'?u.searchParams.delete(name):u.searchParams.set(name,value);
  u.hash='';history.pushState({},'',u);
  if(narrow.matches){$('cancerMenu').open=false;$('facilityMenu').open=false}
  render();
  if($('oNews').getBoundingClientRect().top<52||narrow.matches)$('oHome').scrollIntoView({block:'start'});
}
const topicMatch=(n,key)=>key==='all'||n.topics.includes(key);
function topicButton(t,child=false){
  const n=news.filter(r=>topicMatch(r,t.id)).length.toLocaleString('en-US');
  const b=button(t.label,()=>change(t.id,view),child?'o-sub':'o-choice');
  b.append(make('span',String(n),'o-num'));
  b.dataset.subject=t.id;return b
}
function menu(){
  const m=$('oTree');m.replaceChildren(topicButton({id:'all',label:labels.all}));
  for(const t of topics){
    if(!t.children.length){m.append(topicButton(t));continue}
    const row=make('div',null,'o-group'),line=make('div',null,'o-line'),kids=make('div',null,'o-subs');
    const btn=topicButton(t),toggle=button('',()=>expand(kids.hidden),'o-toggle');
    toggle.setAttribute('aria-label',t.label+' subcategories');
    toggle.setAttribute('aria-controls','children-'+t.id);
    kids.id='children-'+t.id;
    function expand(open){kids.hidden=!open;toggle.setAttribute('aria-expanded',String(open))}
    btn.onclick=()=>{expand(true);change(t.id,view)};
    line.append(btn,toggle);kids.append(...t.children.map(c=>topicButton(c,true)));
    expand(t.id===topic||t.children.some(c=>c.id===topic));
    row.append(line,kids);m.append(row)
  }
}
function card(n){
  const a=make('article',null,'o-entry '+(n.trial?'o-registry':n.kind));
  const meta=make('div',null,'o-meta'),time=make('time',asDate(n.date));time.dateTime=n.date;
  meta.append(make('strong',n.label),time);
  const tag=n.topics.find(k=>k!=='general'&&k!==topic&&labels[k]&&k!=='care'&&!topics.some(row=>row.id===k))||n.topics.find(k=>k!=='general'&&k!==topic&&labels[k]);
  if(tag)meta.append(button(labels[tag],()=>change(tag,'all'),'o-cat'));
  const h=make('h3');h.append(link(n.title,n.url));
  a.append(meta,h);
  if(n.summary)a.append(make('p',n.summary,n.trial?'o-trial':''));
  const s=make('div',null,'o-source');
  s.append(link(n.trial?'ClinicalTrials.gov · '+n.source:n.source,n.url));
  if(n.trial&&n.results)s.append(link('View posted results',n.url+'?tab=results'));
  if(n.trial&&n.first&&n.first!==n.date)s.append(make('span','First posted '+asDate(n.first)));
  a.append(s);return a
}
function draw(){
  const tokens=fold(q).split(' ').filter(Boolean);
  const cutoff=new Date(Date.now()-(period-1)*864e5).toISOString().slice(0,10);
  const list=news.filter(n=>topicMatch(n,topic)&&(view==='all'||n.channels.includes(view))&&n.date>=cutoff&&tokens.every(t=>n.search.includes(t)));
  $('oTotal').textContent=list.length.toLocaleString()+' update'+(list.length===1?'':'s')+' · '+(period===365?'Past year':'Past '+period+' days');
  $('oEntries').replaceChildren(...list.slice(0,limit).map(card));
  $('oMore').hidden=list.length<=limit;
  if(!list.length){
    const empty=make('div',null,'o-empty');
    empty.append(make('p','No matching updates in this period.'));
    if(view!=='all'||q||period!==365)empty.append(button('All updates for this topic',()=>{period=365;$('oDays').value='365';change(topic,'all')},'o-clear'));
    if(topic!=='all'){
      const term=labels[topic].replaceAll(' / ',' OR ').replaceAll(' & ',' OR ');
      const pubmed='https://pubmed.ncbi.nlm.nih.gov/?sort=date&term='+encodeURIComponent('('+term+') AND (pediatric OR paediatric OR childhood OR children)');
      const ct='https://clinicaltrials.gov/search?aggFilters=ages:child&cond='+encodeURIComponent(term);
      const refs=make('p','Search the original databases for this topic. Age criteria may vary. ');
      refs.append(link('PubMed',pubmed),' · ',link('ClinicalTrials.gov',ct));empty.append(refs)
    }
    empty.append(button('Show all pediatric oncology',()=>change('all','all'),'o-clear'));
    $('oEntries').append(empty)
  }
}
function render(){
  $('oHeading').textContent=labels[topic];
  $('oFilter').value=view;
  for(const b of $('oTree').querySelectorAll('button[data-subject]')){
    const active=b.dataset.subject===topic;
    b.setAttribute('aria-pressed',String(active));
    if(active&&b.classList.contains('o-sub')){
      const group=b.closest('.o-group');group.querySelector('.o-subs').hidden=false;group.querySelector('.o-toggle').setAttribute('aria-expanded','true')
    }
  }
  for(const b of $('oModes').children)b.setAttribute('aria-pressed',String(b.dataset.mode===view));
  const rss=view==='trials'&&['all','brain'].includes(topic)?(topic==='brain'?'brain-trials':'trials'):topic;
  $('oRSS').href='feeds/'+rss+'.xml';
  $('oRSS').title=(rss==='trials'||rss==='brain-trials'?'Trial news':labels[topic])+' RSS';
  $('oRSS').textContent=rss==='trials'||rss==='brain-trials'?'Trial RSS':'Topic RSS';
  draw()
}
function directory(){
  const tokens=fold($('dQuery').value).split(' ').filter(Boolean);
  const co=$('dCountry').value;
  const allowed={treatment:['Treatment','Care & research'],program:['Pediatric program','Shared care'],research:['Trial site','Research lab','Trial network','Care & research','Grant recipient']};
  const filtered=sites.filter(s=>(!co||s.country===co)&&(!kind||(kind==='neuro'?s.topics.includes('brain'):allowed[kind].some(v=>s.types.has(v))))&&tokens.every(t=>s.search.includes(t)));
  $('dTotal').textContent=filtered.length.toLocaleString()+' listing'+(filtered.length===1?'':'s')+' · '+new Set(filtered.map(s=>s.country)).size+' '+(new Set(filtered.map(s=>s.country)).size===1?'country':'countries');
  const list=$('dList');
  list.replaceChildren(...filtered.slice(0,directorySize).map(s=>{
    const row=make('li'),url=s.url||'https://clinicaltrials.gov/study/'+s.trial;
    row.append(link(s.name,url),make('span',[s.city,s.region,s.country].filter(Boolean).join(', ')),make('small',s.kind+' · '+(s.source||s.trial)));
    const sources=new Set([url]);
    for(const x of s.extra){
      const href=x.url||'https://clinicaltrials.gov/study/'+x.trial;
      if(sources.has(href))continue;
      sources.add(href);
      const info=make('small');info.append(link(x.kind+' · '+(x.source||x.trial),href));row.append(info)
    }
    return row
  }));
  $('dMore').hidden=directorySize>=filtered.length;
  if(!filtered.length)list.append(make('li','No listings match. Try a country or another spelling.'))
}
async function setupDirectory(){
  const feeds=await Promise.allSettled(['centers','sites','grants'].map(load));
  const [curated,trial,grants]=feeds.map(r=>r.value?.items||[]);
  const seen=new Map();
  for(const s of [...curated,...trial,...grants.filter(g=>g.org&&g.country).map(g=>({name:g.org,city:g.city,country:g.country==='Usa'||g.country==='United States Of America'?'United States':g.country,kind:'Grant recipient',source:'NIH RePORTER',url:g.url,topics:g.topics}))]){
    const place=fold(s.city).replace(/^muenster$/,'munster').replace(/^zurich$/,'zuerich');
    const alias=fold(s.name).replace(/^(?:the )?(?:childrens hospital boston|boston childrens hospital)$/, 'boston childrens hospital').replace(/\bchildren s\b/g,'childrens').replace(/^the /,'').replace(/\bsaint\b/g,'st').replace(/(^|\s)hospital of philadelphia$/,' hospital of philadelphia').replace(/.*\bgarrahan\b.*/,'garrahan').replace(/.*\b57357\b.*/,'cairo 57357');
    const key=alias+' '+place+' '+s.country;
    if(seen.has(key)){
      const old=seen.get(key);
      old.topics=[...new Set([...old.topics,...s.topics])];
      if(!old.region&&s.region)old.region=s.region;
      old.search+=' '+fold([s.region,s.source,s.trial,...s.topics.map(t=>labels[t])].join(' '));
      old.types.add(s.kind);old.extra.push(s);
      continue;
    }
    seen.set(key,s);s.types=new Set([s.kind]);s.extra=[];s.search=fold([s.name,s.city,s.region,s.country,s.trial,s.source,...s.topics.map(t=>labels[t])].join(' '));sites.push(s)
  }
  sites.sort((a,b)=>fold(a.name).localeCompare(fold(b.name),'en',{ignorePunctuation:true}));
  $('dCountry').append(...[...new Set(sites.map(s=>s.country))].sort().map(c=>new Option(c,c)));
  for(const id of ['dCountry','dKind','dQuery'])$(id).addEventListener('input',()=>{directorySize=12;kind=$('dKind').value;directory()});
  $('dMore').onclick=()=>{directorySize+=30;directory()};
  $('dReset').onclick=()=>{kind=$('dQuery').value=$('dCountry').value=$('dKind').value='';directorySize=12;directory()};
  $('dNote').hidden=feeds.every(r=>r.status==='fulfilled');
  directory()
}
async function start(){
  const [tree,data]=await Promise.all([load('topics'),load('latest')]);
  topics=tree;labels={all:'All pediatric oncology'};
  for(const t of topics)for(const x of [t,...t.children])labels[x.id]=x.label;
  news=data.items.filter(n=>n.date>=new Date(Date.now()-364*864e5).toISOString().slice(0,10)).map(n=>({...n,search:fold([n.title,n.summary,n.source,n.terms,n.label,...n.topics.map(t=>labels[t])].join(' '))}));
  restore();menu();
  $('oFilter').append(...Object.entries(channelNames).map(([k,v])=>new Option(v,k)));
  $('oFilter').onchange=e=>change(topic,e.target.value);
  for(const [k,v] of Object.entries(channelNames).filter(([k])=>['all','trials','advances','industry','teams','caregivers'].includes(k))){
    const b=button(v,()=>change(topic,k));b.dataset.mode=k;$('oModes').append(b)
  }
  $('oQuery').oninput=e=>{q=e.target.value;limit=18;draw()};
  $('oDays').onchange=e=>{period=Number(e.target.value);limit=18;draw()};
  $('oMore').onclick=()=>{limit+=24;draw()};
  $('oBrainTrials').onclick=()=>change('brain','trials');
  $('oStamp').dataset.refreshed=data.updated;
  $('oStamp').textContent='Feed updated '+new Date(data.updated).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
  $('oSources').textContent=Object.entries(data.sources).map(([k,t])=>({pubs:'PubMed',trials:'ClinicalTrials.gov',grants:'NIH RePORTER',preprints:'Europe PMC'})[k]+' · '+(t?new Date(t).toLocaleString():'unavailable')).join('\n');
  addEventListener('popstate',()=>{restore();menu();render();document.querySelector('.fbtab[data-view="home"]').click()});
  render();setupDirectory().catch(()=>{$('dNote').hidden=false})
}
start().catch(()=>{$('oTotal').textContent='The feed could not load. Refresh the page or use the RSS link.';$('dNote').hidden=false});
})();
