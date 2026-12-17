/* Publication furniture shared by the news titles. No copy of a story feed lives here. */
(() => {
 'use strict';
 const edition=document.currentScript.dataset.edition;
 const city=['scream','rambler','hurricane','jamestown','guitardoug','ghost'].includes(edition);
 const root=document.documentElement, $=s=>document.querySelector(s), by=id=>document.getElementById(id);
 const base='https://douggarceau.com', newsroom=base+'/enclave/', pediatric='https://douggarceau.github.io/irtc-site/';
 const asset=edition==='enclave'?'':base;
 const homes=[
  ['amadeus','Amadeus School of Drums','https://amadeusschoolofdrums.com/','Amadeus School of Drums'],
  ['enclave','Enclave · Global Cancer Resource Center',edition==='enclave'?pediatric:newsroom,edition==='enclave'?'Pediatric news':'Cancer news',asset+'/og/enclave-grc-v2.png'],
  ['jamestown','Jamestown Island News','https://jamestownislandnews.com/','Jamestown'],
  ['hurricane','Rhode Island Hurricane','https://rhodeislandhurricane.com/','Rhode Island'],
  ['scream','New York City Scream','https://newyorkcityscream.com/','New York'],
  ['rambler','The Boston Rambler','https://thebostonrambler.com/','Boston'],
  ['guitardoug','The Guitar Doug Report','https://theguitardougreport.com/','Seattle'],
  ['genclave','Global Enclave','https://newspace.douggarceau.workers.dev/','Cancer community'],
  ['quartzsite','Quartzsite, Arizona',base+'/quartzsite/','Arizona'],
  ['future','Future Watch',base+'/future-watch/','Technology'],
  ['ghost','Ghost Wealth Systems',base+'/ghost/','Markets'],
  ['dg','Doug Garceau',base+'/','Books and projects']
 ];
 const element=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text)el.textContent=text;return el};
 root.dataset.edition=edition;
 function tile([id,title,url,label],compact=false){
  const a=element('a','news-promo');a.dataset.pub=id;a.href=(id===edition&&id!=='enclave')?url+(city?'?go=stories':id==='future'?'#fw-news':'#news'):url;a.target='_blank';a.rel='noopener noreferrer';a.setAttribute('aria-label',title+' — '+label+' (opens in a new tab)');
  const frame=element('span','np-art');
  const art=new Image();
  art.alt=title;art.decoding='async';art.referrerPolicy='no-referrer';
  if(compact||!['amadeus','enclave'].includes(id))art.loading='lazy';
  const mark=['enclave','genclave','ghost','future','dg'].includes(id);
  art.src=id==='amadeus'?asset+'/showcase/img/drums-white-kit.webp':asset+'/showcase/img/mast/'+id+(mark?'-title.png':'-2027.webp?v=3');
  frame.appendChild(art);a.appendChild(frame);return a;
 }
 function group(rows,kind){
  const g=element('div','np-set '+kind);g.setAttribute('role','group');g.setAttribute('aria-label','Other publications');
  rows.forEach(p=>g.append(tile(p,kind==='np-more')));return g;
 }
 function revenue(side){
  const a=element('a','np-revenue',side?'Advertise':'Support local media');if(side)a.title='Advertise your business here';
  const local=city&&edition!=='ghost';
  const support=local?'/independent-media/':edition==='quartzsite'?'/quartzsite/independent-media/':base+'/independent-media/';
  const ads=city?'support.html#advertise':edition==='quartzsite'?'/quartzsite/#advertise':'https://islandnewsmedia.com/#advertise';
  a.href=side?ads:support;
  a.target='_blank';a.rel='noopener noreferrer';return a;
 }
 const holidayBase=new URL('./',document.currentScript.src);
 const holidayEnd=Date.parse(document.currentScript.dataset.end||'2027-01-02T00:00:00-05:00');
 function decorate(group,side){
  const remaining=holidayEnd-Date.now();
  if(!(remaining>0))return;
  const img=element('img','np-christmas');
  img.alt='';img.setAttribute('aria-hidden','true');
  img.decoding='async';img.draggable=false;
  img.style.cssText='display:block;width:100%!important;height:clamp(120px,15vw,192px)!important;max-width:210px!important;object-fit:contain!important;margin:0 auto!important;pointer-events:none;flex:none';
  img.onerror=()=>img.remove();
  img.src=new URL(side?'holiday-rudolph.webp':'holiday-santa.webp',holidayBase).href;
  if(group.classList.contains('np-phone'))group.append(img);
  else (group.querySelector('.np-revenue')||group.firstElementChild).after(img);
  setTimeout(()=>img.remove(),remaining);
 }
 function phone(){
  const g=group(homes.slice(0,2),'np-phone');g.append(revenue(0),revenue(1));
  decorate(g,0);decorate(g,1);
  const more=element('details','np-details');more.append(element('summary','','Other publications'),group(homes.slice(2),'np-more'));g.append(more);
  return g;
 }
 function stack(side){
  const g=group(homes.filter((_,i)=>i%2===side),'np-rail');g.firstElementChild.after(revenue(side));return g;
 }
 function cleanTime(s,zone){
  if(!s||typeof s!=='string'||!/^\d{4}-\d\d-\d\d/.test(s))return null;
  const full=s.length>10&&/(Z|[+-]\d\d:?\d\d)$/i.test(s);
  const d=new Date(full?s:s.slice(0,10)+'T12:00:00Z');
  if(!Number.isFinite(+d)||full&&+d>Date.now()+300000)return null;
  const day=x=>x.toLocaleDateString('sv-SE',{timeZone:zone});
  if(day(d)>day(new Date()))return null;
  const cfg={month:'short',day:'numeric',timeZone:zone};
  if(day(d).slice(0,4)!==day(new Date()).slice(0,4))cfg.year='numeric';
  return {date:day(d),sort:full?+d:0,text:'Updated '+d.toLocaleDateString('en-US',cfg)+(full?', '+d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',timeZone:zone}):''),raw:full?s:s.slice(0,10)};
 }
 function stamp(host,dates,zone='America/New_York'){
  if(!host)return;
  const v=dates.map(d=>cleanTime(d,zone)).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date)||b.sort-a.sort)[0];
  if(!v)return;
  let s=host.querySelector('.nd-stamp');if(!s){s=element('time','nd-stamp');host.append(s)}
  if(s.dateTime!==v.raw){s.dateTime=v.raw;s.textContent=v.text;s.title='Latest published update · '+zone.replaceAll('_',' ')}
 }
 function cityStamp(){
  const zone=window.T27?.tz||'America/New_York';
  let dates=[];try{dates=[...new Set(STORIES.filter(s=>s.title&&s.slug).map(s=>s.date))]}catch{}
  const update=()=>{
   stamp($('.clsbar.top'),dates,zone);
   const p=$('.sup27'),d=$('.clsbar.top .nd-stamp');
   if(p&&d){const mobile=p.querySelector('time')||element('time','nd-phone-stamp');mobile.textContent=d.textContent;mobile.dateTime=d.dateTime;if(!mobile.isConnected)p.append(mobile)}
  };
  update();
  const files=edition==='jamestown'?['cal']:['headlines','cal'];
  files.forEach(file=>fetch('data/'+file+'.json',{cache:'no-cache'}).then(res=>res.ok?res.json():null).then(d=>{
    if(d&&Array.isArray(d.items||d.events)&&(d.items||d.events).length){dates.push(d.asof);update()}
  }).catch(()=>{}));
 }
 function newHeadline(href,title,dek,label='Read the story →'){
  const a=element('a','nd-hero');a.href=href;
  a.append(element('span','ht',title));if(dek)a.append(element('span','hd',dek));
  a.append(element('span','hg',label));return a;
 }
 function publicationMenu(){
  const n=by('nav');if(!n||!n.querySelector('.more27')||by('pubs27'))return;
  const list=group(homes,'np-more');list.id='pubs27';list.hidden=true;
  const b=element('button','nb27 pubs27b','Our Other Publications');b.type='button';b.dataset.k='pubs';b.setAttribute('aria-controls','pubs27');
  function show(yes){list.hidden=!yes;b.setAttribute('aria-expanded',String(yes))}
  b.onclick=()=>show(list.hidden);show(false);n.append(b);n.after(list);
  document.addEventListener('click',e=>{if(!list.hidden&&!e.target.closest('#pubs27,.pubs27b'))show(false)});
  document.addEventListener('keydown',e=>{if(!list.hidden&&e.key==='Escape'){show(false);b.focus()}});
 }
 function installCity(){
  const mobile=phone(),panels=[stack(0),stack(1)];
  panels.forEach(decorate);
  const book=element('a','np-book');book.href=base+'/blizzard1978/';book.target='_blank';book.rel='noopener noreferrer';
  const cover=new Image();cover.src=base+'/blizzard-anniversary-cover.webp';cover.alt='';cover.loading='lazy';cover.onerror=()=>cover.remove();
  book.append(cover,element('span','','The Blizzard of ’78'));
  let scheduled=0;
  function arrange(){
   scheduled=0;publicationMenu();
   const m=by('main27'),h=by('hero27'),box=by('rails27');
   if(!m)return;
   const front=!!h&&h.parentNode===m;
   if(front){
    if(edition==='ghost'){
     const stock=by('notd27'),slot=by('coverSlot');if(stock&&slot&&stock.previousElementSibling!==slot)slot.after(stock);
    }
    if(edition==='guitardoug'){
     const wk=by('thisWknd'),slot=by('coverSlot');if(slot&&wk&&wk.previousElementSibling!==slot)slot.after(wk);
    }
    if(mobile.previousElementSibling!==h)h.after(mobile);
   }else if(mobile.isConnected)mobile.remove();
   if(!box)return;
   const sides=[box.querySelector('.c.l'),box.querySelector('.c.r')];
   if(sides.some(x=>!x))return;
   box.setAttribute('aria-label','Other publications and local information');
   if(!box.offsetWidth){m.style.removeProperty('--rail-min');return}
   let required=0;
   for(const [i,c] of sides.entries()){
    const group=panels[i];
    const decoration=group.querySelector('.np-christmas');
    if(decoration)decoration.style.display=front?'block':'none';
    if(c.firstElementChild!==group)c.prepend(group);
    if(i===1&&book.previousElementSibling!==group)group.after(book);
    const cards=[...c.querySelectorAll(':scope > a.t27ev')];
    const end=m.getBoundingClientRect().bottom;
    const first=group.getBoundingClientRect();
    const other=[...c.children].filter(x=>x!==group&&!x.classList.contains('t27ev')&&x.offsetHeight);
    const used=first.bottom+other.reduce((n,x)=>n+x.offsetHeight+12,0);
    const num=Math.max(0,Math.floor((end-used-34)/162));
    c.classList.toggle('np-events',num>0&&cards.length>0);
    cards.forEach((x,k)=>x.classList.toggle('np-extra',k>=num));
    required=Math.max(required,Math.ceil(used-m.getBoundingClientRect().top)+8);
   }
   if(required>0&&m.style.getPropertyValue('--rail-min')!==required+'px')m.style.setProperty('--rail-min',required+'px');
  }
  function queue(){if(!scheduled)scheduled=requestAnimationFrame(arrange)}
  cityStamp();arrange();
  const wrap=$('.wrap');if(!wrap)return;
  new MutationObserver(queue).observe(wrap,{childList:true,subtree:true});
  const ro=new ResizeObserver(queue);ro.observe(wrap);if(by('main27'))ro.observe(by('main27'));
  window.addEventListener('resize',queue);window.addEventListener('pageshow',queue);
 }
 // Local search uses the same published material as this edition. Never send queries to a server.
 function sectionSearch(nav,source){
  if(!nav||nav.querySelector('.nd-search'))return;
  const form=element('form','nd-search'),q=element('input',''),list=element('div','nd-results');
  form.setAttribute('role','search');q.type='search';q.placeholder='Search';q.autocomplete='off';
  q.setAttribute('aria-label','Search stories');list.id='nd-results';list.hidden=true;
  q.setAttribute('aria-controls',list.id);form.append(q,list);nav.append(form);
  const close=()=>{list.hidden=true;q.setAttribute('aria-expanded','false')};
  const find=()=>{
   const term=q.value.trim().toLowerCase();if(term.length<2){close();return}
   const words=term.split(/\s+/);
   const hits=source().filter(row=>words.every(w=>row[2].toLowerCase().includes(w))).slice(0,10);
   list.replaceChildren();
   hits.forEach(([text,href])=>{const a=element('a','',text);a.href=href;a.onclick=close;list.append(a)});
   if(!hits.length)list.append(element('span','','No matching stories'));
   list.hidden=false;q.setAttribute('aria-expanded','true');
  };
  q.oninput=find;q.onfocus=find;form.onfocusout=e=>{if(!form.contains(e.relatedTarget))close()};
  form.onsubmit=e=>{e.preventDefault();list.querySelector('a')?.click()};
  form.onkeydown=e=>{
   if(e.key==='Escape'){q.value='';q.blur();close()}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();const links=[...list.querySelectorAll('a')],i=links.indexOf(document.activeElement);
    if(e.key==='ArrowDown')links[i+1]?.focus();else (links[i-1]||q).focus();
   }
  };
 }
 function special(){
  const qz=edition==='quartzsite',fw=edition==='future',research=edition==='enclave',kids=edition==='pediatric';
  const wrap=qz?$('.wrap'):fw?$('#future-watch'):research?by('workspace'):by('oHome');
  if(!wrap)return;
  const small=phone(),left=stack(0),right=stack(1);
  if(qz||fw){decorate(left,0);decorate(right,1)}
  const bar=qz?$('.clsbar.top'):element('div','nd-strip');
  if(!qz){
   const home=element('a','','← Home');home.href=fw?'./':research?'/enclave/':'./';
   const link=element('a','','Island News Media');link.href='https://islandnewsmedia.com/';
   const contact=element('a','','Contact the Publisher');contact.href='mailto:publisher@islandnewsmedia.com';
   bar.append(home,link,contact);
   document.body.prepend(bar);
  }
  if(qz){
   const navBar=bar.querySelector('.nav27x');
   const home=element('a','nx','← Home'),network=element('a','nx','Island News Media');
   home.href='/quartzsite/';network.href='https://islandnewsmedia.com/';navBar?.prepend(home,network);
   const grid=$('.qzlay'),side=by('side'),story=by('view');
   const col=element('aside','nd-right');col.setAttribute('aria-label','Other publications');col.append(right);grid.append(col);
   const apply=()=>{
    if(!side.contains(left))side.prepend(left);
    const first=story.querySelector('.nd-hero');
    if(first&&first.nextElementSibling!==small)first.after(small);
    else if(!first&&small.isConnected)small.remove();
    const n=by('nav');if(!n.querySelector('.nd-toggle')){
     const b=element('button','nd-toggle','More');b.type='button';b.setAttribute('aria-expanded','false');
     b.onclick=()=>{b.setAttribute('aria-expanded',String(n.classList.toggle('nd-open')))};n.classList.remove('nd-open');n.append(b);
     sectionSearch(n,()=> (window.QZ?.D?.stories||[]).filter(t=>t.title&&t.slug).map(t=>[t.title,'#story/'+t.slug,[t.title,t.dek,...(t.body||[])].join(' ')]));
    }
   };
   const showDates=dates=>{stamp(bar,dates,'America/Phoenix');const s=bar.querySelector('.nd-stamp');if(s&&$('.sup27')&&!$('.sup27 .nd-stamp'))$('.sup27').append(s.cloneNode(true))};
   document.addEventListener('quartzsite-edition',e=>{showDates(e.detail);apply()});
   if(window.QZ){const d=window.QZ.D;showDates((d.stories||[]).map(s=>s.date).concat([d.hl?.items?.length&&d.hl.asof,d.cal?.events?.length&&d.cal.asof]))}
   if(!bar.querySelector('.nd-stamp')&&story.querySelector('[data-edition-date]'))showDates([story.querySelector('[data-edition-date]').dataset.editionDate]);
   new MutationObserver(apply).observe(story,{childList:true});apply();
   return;
  }
  if(fw){
   const news=by('fw-news'),main=$('.fw-mainc'),grid=$('.fw-body');
   if(!news||!main||!grid)return;
   const articles=[...news.querySelectorAll('article[id]')];
   const lead=articles.find(a=>a.querySelector('h4')&&a.querySelector('p'));
   stamp(bar,[news.querySelector('h3 time')?.dateTime]);
   $('.fw-dir')?.prepend(left);
   const col=element('aside','nd-right');col.setAttribute('aria-label','Other publications');col.append(right);grid.append(col);
   if(lead){
    const desc=lead.querySelector('p').textContent.trim().split(/(?<=[.!?])\s+(?=[A-Z])/)[0];
    const hero=newHeadline('#'+lead.id,lead.querySelector('h4').textContent,desc);
    main.prepend(hero,small);
    const archives=main.querySelector('.fw-archives');if(archives)main.append(archives);
    const ribbon=element('section','nd-news');ribbon.append(element('h2','','News'));
    const headlines=element('div','nd-headlines');for(const a of [...main.querySelectorAll('article[id]')].filter(a=>a!==lead&&a.querySelector('h4')).slice(0,6)){
     const title=a.querySelector('h4');if(!title)continue;
     const link=element('a','',title.textContent);link.href='#'+a.id;headlines.append(link);
    }
    ribbon.append(headlines);small.after(ribbon);
   }
   const banner=$('.fw-console'),n=$('.fw-nav');if(n&&banner){
    const other=element('a','','Now');other.href='#fw-title';n.prepend(other);
    const b=element('button','nd-toggle','More');b.type='button';b.setAttribute('aria-expanded','false');
    b.onclick=()=>b.setAttribute('aria-expanded',String(n.classList.toggle('nd-open')));n.append(b);
    sectionSearch(n,()=>[...main.querySelectorAll('article[id]')].filter(x=>x.querySelector('h4')).map(x=>[x.querySelector('h4').textContent,'#'+x.id,x.textContent]));
   }
   return;
  }
  if(!research&&!kids)return;
  const center=research?wrap.querySelector('.center'):by('oNews');
  const record=by(research?'entries':'oEntries'),date=by(research?'snapshot':'oStamp');
  const l=by(research?'navigation':'cancerMenu'),r=by(research?'locations':'facilityMenu');
  if(!center||!l||!r||!record||!date)return;
  // Keep research filters and local directories immediately below the first pair.
  const a=group([homes[0]],'np-rail'),b=group([homes[1]],'np-rail');
  function rail(panel,first,rest){
   const col=element('div','nd-medside');
   rest.firstElementChild.remove();first.append(rest.firstElementChild);panel.before(col);col.append(first,panel,rest);
  }
  rail(l,a,left);rail(r,b,right);
  decorate(a,0);decorate(b,1);
  const top=element('div','nd-report');center.prepend(top);
  if(kids){const ge=$('.ge-home-link');if(ge)center.prepend(ge);}
  const draw=()=>{
   stamp(bar,[date.dateTime||date.dataset.refreshed]);
   const row=record.querySelector('article'),link=row?.querySelector('h3 a');
   if(!link||!link.href.startsWith('https://')){top.replaceChildren();return}
   const meta=row.querySelector('.meta strong,.o-meta strong')?.textContent;
   const day=row.querySelector('time')?.textContent;
   const hero=newHeadline(link.href,link.textContent,[meta,day].filter(Boolean).join(' · '),'Read original source →');
   hero.rel='noopener noreferrer';hero.target='_blank';top.replaceChildren(hero,small);
  };
  new MutationObserver(draw).observe(record,{childList:true});
  new MutationObserver(draw).observe(date,{attributes:true,childList:true});draw();
 }

 // All editions use the same front-page positions. Keep native event handlers and source checks intact.
 function uniform(){
  function normalize(){
   for(const sec of document.querySelectorAll('.nd-news:not([data-news-ready])')){
    const head=sec.querySelector('h2');if(!head)continue;
    const more=element('a','','All stories →'),row=element('div','nd-hdr');
    more.href=edition==='quartzsite'?'#news':edition==='future'?'#fw-news':edition==='pediatric'?'#oEntries':'#entries';
    head.before(row);row.append(head,more);
    const ul=sec.querySelector('ul.rows');
    if(ul){
     const grid=element('div','nd-headlines');
     grid.append(...ul.querySelectorAll('li .t a'));ul.replaceWith(grid);sec.querySelector('p')?.remove();
    }
    for(const a of sec.querySelectorAll('.nd-headlines>a')){
     a.title=a.textContent;a.replaceChildren(element('span','',a.title));
    }
    sec.dataset.newsReady='1';
   }
   document.querySelectorAll('#coverSlot .sea-g [data-story]:not([title]),#hero27:not([title]),.nd-hero:not([title])').forEach(a=>{
    a.title=(a.querySelector('.ht,b')||a).textContent;
   });
  }
  const desk=city?by('main27'):edition==='quartzsite'?by('view'):edition==='future'?$('.fw-mainc'):$('.nd-report');
  if(desk){new MutationObserver(normalize).observe(desk,{childList:true,subtree:true});normalize()}

  const qz=edition==='quartzsite',fw=edition==='future',medical=edition==='enclave'||edition==='pediatric',kids=edition==='pediatric';
  const strip=city||qz?$('.clsbar.top'):$('.nd-strip');
  const box=element('div','nd-cap');
  if(!strip||!box)return;
  strip.classList.add('nd-top');
  const local=city||qz;
  strip.after(box);
  let mark=local?$('.mast'):fw?$('.fw-mast'):kids?$('.enclave-box'):$('header .identity');
  if(!mark)return;
  const sup=local?$('.sup27'):element('p','sup27');
  if(!local){
   const support=element('a','','Support local media');support.href=base+'/independent-media/';support.target='_blank';support.rel='noopener noreferrer';
   sup.append(support);box.append(sup,mark);
  }
  box.classList.add('nd-cap');sup?.classList.add('nd-sup');mark.classList.add('nd-mark');
  // The current edition and its update date remain visible in the same place on phones.
  function copyStamp(){
   if(city||qz||!sup)return;
   const time=strip.querySelector('.nd-stamp');if(!time)return;
   const out=sup.querySelector('time')||element('time','nd-phone-stamp');
   out.dateTime=time.dateTime;out.textContent=time.textContent;if(!out.isConnected)sup.append(out);
  }
  copyStamp();if(!local)new MutationObserver(copyStamp).observe(strip,{subtree:true,childList:true});
  const nav=local?by('nav'):fw?$('.fw-nav'):element('nav','nd-med-nav');
  if(!nav||!sup)return;
  box.append(sup,mark,nav);nav.classList.add('nd-nav');
  if(city&&by('pubs27'))nav.after(by('pubs27'));
  if(qz){mark.querySelector('a.wm27').href='/quartzsite/#front'}
  if(city){
   // Opening a drawer must not retain a previously expanded directory item.
   by('dirQ')?.addEventListener('input',()=>{const open=$('#dirList .drow.open .dn');if(open)open.click()});
  }
  function action(t,fn){const a=element('button','nd-action',t);a.type='button';a.onclick=fn;return a}
  function expose(n){
   if(!n)return;
   n.scrollIntoView({block:'start',behavior:'auto'});if(n.matches('input'))n.focus({preventScroll:true});
  }
  if(fw){
   const brief=['Now','News','Research','Hardware','Health','Interviews','Directory'];
   [...nav.querySelectorAll('a')].forEach((a,i)=>{if(brief[i]){a.title=a.textContent;a.textContent=brief[i]}});
   const link=$('.daily>.back');if(link){link.className='nd-portfolio';strip.append(link)}
   const other=$('.fw-console');if(other&&!other.children.length)other.remove();
   const f=nav.querySelector('a[href="#fw-title"]');if(f)f.setAttribute('aria-current','page');
  }
  if(medical){
   nav.setAttribute('aria-label','Sections');
   const project=kids?by('oHome'):by('workspace'),area=kids?by('oNews'):project?.querySelector('.center');
   if(!area||!project)return;
   const old=kids?$('.fbbar'):$('body>header');
   const home=()=>{(kids?$('.fbtabs [data-view="home"]'):by('feedTab'))?.click()};
   const goTo=q=>{if(project.hidden)home();requestAnimationFrame(()=>expose($(q)))};
   const more=element('div','nd-native-tools');
   const anchor=element('div','nd-native-spot');
   const reference=kids?$('main.wrap'):by('content');reference.before(anchor);
   if(kids){more.append(old);const ticker=$('body>.ticker');if(ticker)more.append(ticker);const note=mark.querySelector('.enclave-title p');if(note)more.append(note)}
   else{more.append(by('message'),old);for(const s of ['body>.founder','body>.notice']){const n=$(s);if(n)more.append(n)}}
   const attach=()=>{
    if(project.hidden){if(more.parentNode!==anchor)anchor.append(more)}
    else if(more.parentNode!==area)area.querySelector('.nd-report').after(more);
   };
   new MutationObserver(attach).observe(project,{attributes:true,attributeFilter:['hidden']});attach();
   const now=action('Now',()=>{home();window.scrollTo(0,0)});
   now.setAttribute('aria-current','page');
   nav.append(now,action('News',()=>goTo(kids?'#oEntries':'#entries')));
   if(kids){
    for(const [name,key] of [['Research','research'],['Trials','trials'],['Groups','groups'],['Meetings','meetings']]){
     nav.append(action(name,()=>$('.fbtabs [data-view="'+key+'"]')?.click()));
    }
   }else{
    nav.append(action('Topics',()=>{by('topics').open=true;goTo('#topics')}),
     action('Briefing',()=>by('briefTab').click()),action('Sources',()=>by('quality').click()),
     action('Explore',()=>by('methodTab').click()));
   }
   const find=action('Search',()=>goTo(kids?'#oQuery':'#query'));find.classList.add('nd-find');nav.append(find);
   const expand=action('More',()=>{expand.setAttribute('aria-expanded',String(nav.classList.toggle('nd-open')))});
   expand.classList.add('nd-toggle');expand.setAttribute('aria-expanded','false');nav.append(expand);
   const rec=by(kids?'oEntries':'entries'),lead=area.querySelector('.nd-report');
   const addNews=()=>{
    const rows=[...rec.querySelectorAll('article h3 a')].filter(a=>a.href.startsWith('https://'));
    if(!lead.querySelector('.nd-hero')||!rows.length)return;
    const source=lead.querySelector('.nd-hero .hd')||element('span','hd');
    if(!kids&&!source.dataset.notice){source.dataset.notice='true';source.append(document.createTextNode(' · For research use only. No clinical validation.'))}
    if(!source.parentNode)lead.querySelector('.hg').before(source);
    if(rows.length<2)return;
    const section=element('section','nd-news'),grid=element('div','nd-headlines');
    section.append(element('h2','','News'),grid);
    for(const r of rows.slice(1,7)){const a=element('a','',r.textContent);a.href=r.href;a.rel='noopener noreferrer';a.target='_blank';grid.append(a)}
    lead.append(section);
   };
   const update=()=>{if(!lead.querySelector('.nd-news'))addNews()};
   new MutationObserver(update).observe(lead,{childList:true});update();
  }
  // Fit each local feed to the New York center column, including wide desktop monitors.
  const measure=()=>{
   const page=document.documentElement, w=Math.min(1760,page.clientWidth-32);
   if(innerWidth<900)return;
   const rail=Math.round(Math.max(150,Math.min(250,w*.17)));
   const standard=w-2*(rail+30);
   const center=Math.min(standard,Math.max(838,w-560));
   page.style.setProperty('--edition-center',center+'px');
   page.style.setProperty('--edition-side',Math.min(250,(w-center)/2-16)+'px');
  };
  measure();window.addEventListener('resize',measure);
  if(!local){
   const row=element('div','nd-secondary'),directory=element('a','',fw?'Company directory':'Facility directory');
   if(fw)directory.href='/future-watch/directory/';
   else{
    const panel=by(kids?'facilityMenu':'locations');
    directory.href=kids?'#facilityMenu':'#locations';
    directory.onclick=e=>{
     e.preventDefault();
     (kids?$('.fbtabs [data-view="home"]'):by('feedTab'))?.click();
     requestAnimationFrame(()=>{if(panel?.tagName==='DETAILS')panel.open=true;expose(by(kids?'dQuery':'facility')||panel)});
    };
   }
   row.append(directory);strip.append(row);
  }
  // Preserve the local publication menu, search, calendar and donation destinations.
  function links(){
   if(qz){
    const camping=nav.querySelector('a[href="#camping"]');if(camping&&!camping.title){camping.title=camping.textContent;camping.textContent='Camping'}
   }
   if(city||nav.querySelector('.nd-access')||(qz&&!nav.querySelector('a[href="#front"]')))return;
   const more=action('Our Other Publications',()=>{const t=by('nd-pub-list');t.hidden=!t.hidden;more.setAttribute('aria-expanded',String(!t.hidden))});
   more.classList.add('nd-access');more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls','nd-pub-list');
   const pub=by('nd-pub-list')||group(homes,'np-more');pub.id='nd-pub-list';pub.hidden=true;
   const pay=revenue(0),adv=revenue(1);pay.className='nd-help';adv.className='nd-ad';pay.textContent='Help cover the costs';
   nav.append(more,pay,adv);nav.after(pub);
  }
  links();if(qz)new MutationObserver(links).observe(nav,{childList:true});
  if(!city)document.addEventListener('keydown',e=>{if(e.key==='Escape'){by('nd-pub-list').hidden=true;nav.querySelector('.nd-access')?.setAttribute('aria-expanded','false')}});
 }

 function start(){if(city)installCity();else special();uniform()}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();

/* Christmas decorations: evergreen garland with gold bows and colored lights around the masthead,
   a strand of lights over the lead story and a few fir sprigs with ornaments. Decorative only:
   aria-hidden, no clicks, no layout change. Everything stops showing on its own at the end date
   (data-end on the script tag, default Jan 2, 2027, 12:00 a.m. Eastern). data-nored drops red bulbs. */
(function(){
var me=document.currentScript;
var END=(me&&me.dataset.end)||'2027-01-02T00:00:00-05:00';
if(!(Date.now()<Date.parse(END)))return;
var NORED=!!(me&&me.hasAttribute('data-nored'));
var BULBS=NORED?['#FFC34D','#3FD98A','#5AB0FF','#FFF0C8','#E8B4FF']:['#FF4D4D','#FFC34D','#3FD98A','#5AB0FF','#FFF0C8'];
var STILL=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
var NS='http://www.w3.org/2000/svg';

if(document.querySelector('script[src*="xmas.js"]')||['scream','rambler','jamestown','hurricane','guitardoug'].includes(me.dataset.edition))return;
function rnd(seed){return function(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function el(n,a){var e=document.createElementNS(NS,n);for(var k in a)e.setAttribute(k,a[k]);return e}
function f1(n){return Math.round(n*10)/10}

/* points along a curve given by fn(t), t in [0,1], about every `step` px */
function sample(fn,step){var pts=[],p=fn(0),len=0,last=p,i;for(i=1;i<=200;i++){var q=fn(i/200);len+=Math.hypot(q[0]-last[0],q[1]-last[1]);last=q}
 var n=Math.max(2,Math.ceil(len/step));for(i=0;i<=n;i++)pts.push(fn(i/n));return pts}
function normals(pts){return pts.map(function(p,i){var a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy)||1;return[-dy/l,dx/l,dx/l,dy/l]})}

/* evergreen garland: layered fir needles, a few pine cones and gold glints along a curve */
function garland(g,pts,r,R){
 var greens=['#0B3320','#124A2C','#1B5E37','#2A7445','#3C8A55'],d=greens.map(function(){return''});
 pts.forEach(function(p){for(var k=0;k<7;k++){var ang=R()*Math.PI*2,len=r*(.55+R()*.6),ox=(R()-.5)*r*.5,oy=(R()-.5)*r*.5,
  x=p[0]+ox,y=p[1]+oy,ci=Math.min(4,Math.floor(R()*5));d[ci]+='M'+f1(x)+' '+f1(y)+'l'+f1(Math.cos(ang)*len)+' '+f1(Math.sin(ang)*len)}});
 d.forEach(function(s,i){g.appendChild(el('path',{d:s,stroke:greens[i],'stroke-width':i<2?2.1:1.5,'stroke-linecap':'round',fill:'none'}))});
 var gl='';pts.forEach(function(p,i){if(R()<.18)gl+='M'+f1(p[0]+(R()-.5)*r)+' '+f1(p[1]+(R()-.5)*r)+'h.1'});
 g.appendChild(el('path',{d:gl,stroke:'#E9C873','stroke-width':2.2,'stroke-linecap':'round',opacity:.85}));
 pts.forEach(function(p,i){if(i%23===11){var c=el('ellipse',{cx:f1(p[0]),cy:f1(p[1]+r*.25),rx:2.6,ry:4,fill:'#6B4423',stroke:'#3E2614','stroke-width':.8,transform:'rotate('+Math.round(R()*80-40)+' '+f1(p[0])+' '+f1(p[1]+r*.25)+')'});g.appendChild(c)}});
}
/* a wire with hanging glass bulbs; returns nothing */
function lights(g,pts,every,R,uid){
 var d='M'+pts.map(function(p){return f1(p[0])+' '+f1(p[1])}).join('L');
 g.appendChild(el('path',{d:d,stroke:'#16291C',fill:'none','stroke-width':1.3,opacity:.9}));
 var acc=0,ci=Math.floor(R()*BULBS.length);
 for(var i=1;i<pts.length;i++){acc+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);if(acc<every)continue;acc=0;
  var p=pts[i],col=BULBS[ci++%BULBS.length],rot=Math.round((R()-.5)*40);
  var b=el('g',{transform:'translate('+f1(p[0])+' '+f1(p[1])+') rotate('+rot+')'});
  b.appendChild(el('rect',{x:-1.9,y:0,width:3.8,height:3.6,rx:.8,fill:'#1C3324'}));
  var bulb=el('g',{'class':'xm-b',style:'--d:'+(2.2+R()*2.6).toFixed(2)+'s;--dl:-'+(R()*4).toFixed(2)+'s;filter:drop-shadow(0 0 3px '+col+') drop-shadow(0 0 7px '+col+'aa)'});
  bulb.appendChild(el('path',{d:'M-2.9 3.4C-3.6 7.4-2.2 11.6 0 12.6 2.2 11.6 3.6 7.4 2.9 3.4Z',fill:col}));
  bulb.appendChild(el('path',{d:'M-1.3 5C-1.6 7.2-1 9.3 0 10',stroke:'#fff',opacity:.55,'stroke-width':.8,fill:'none','stroke-linecap':'round'}));
  b.appendChild(bulb);g.appendChild(b)}
}
function bow(g,x,y,s){var b=el('g',{transform:'translate('+f1(x)+' '+f1(y)+') scale('+s+')'});
 var gold='url(#xmgold)';
 b.appendChild(el('path',{d:'M-1 2C-4 9-6 16-9 23L-5 21-3 25C-1 17 0 9 1 3Z',fill:gold,stroke:'#8A6420','stroke-width':.5}));
 b.appendChild(el('path',{d:'M1 2C4 9 6 16 9 23L5 21 3 25C1 17 0 9-1 3Z',fill:gold,stroke:'#8A6420','stroke-width':.5}));
 b.appendChild(el('path',{d:'M-2 0C-8-9-17-8-16-1-15 5-7 4-2 1Z',fill:gold,stroke:'#8A6420','stroke-width':.6}));
 b.appendChild(el('path',{d:'M2 0C8-9 17-8 16-1 15 5 7 4 2 1Z',fill:gold,stroke:'#8A6420','stroke-width':.6}));
 b.appendChild(el('path',{d:'M-13-2C-10-5-6-4-3 0M13-2C10-5 6-4 3 0',stroke:'#FFF3C4','stroke-width':.8,fill:'none',opacity:.7}));
 b.appendChild(el('ellipse',{cx:0,cy:.5,rx:3.4,ry:3,fill:gold,stroke:'#8A6420','stroke-width':.6}));
 g.appendChild(b)}
function bauble(g,x,y,len,col,s){s=s||1;
 g.appendChild(el('path',{d:'M'+f1(x)+' '+f1(y)+'v'+f1(len),stroke:'#D9B45A','stroke-width':.9}));
 var b=el('g',{transform:'translate('+f1(x)+' '+f1(y+len)+') scale('+s+')'});
 b.appendChild(el('rect',{x:-2.6,y:-1,width:5.2,height:4,rx:1,fill:'url(#xmgold)'}));
 b.appendChild(el('circle',{cx:0,cy:10,r:8,fill:col}));
 b.appendChild(el('circle',{cx:0,cy:10,r:8,fill:'url(#xmshine)'}));
 b.appendChild(el('path',{d:'M-7.6 8.6Q0 12.4 7.6 8.6',stroke:'#E9C873','stroke-width':1.1,fill:'none',opacity:.9}));
 g.appendChild(b)}
function defs(svg){var d=el('defs',{});
 var lg=el('linearGradient',{id:'xmgold',x1:0,y1:0,x2:0,y2:1});[['0','#FFE9A8'],['.45','#D9A93F'],['1','#8A6420']].forEach(function(s){lg.appendChild(el('stop',{offset:s[0],'stop-color':s[1]}))});d.appendChild(lg);
 var rg=el('radialGradient',{id:'xmshine',cx:.35,cy:.3,r:.75});[['0','#fff','.75'],['.35','#fff','.08'],['1','#000','.35']].forEach(function(s){rg.appendChild(el('stop',{offset:s[0],'stop-color':s[1],'stop-opacity':s[2]}))});d.appendChild(rg);
 svg.appendChild(d)}

function overlay(host,key,pad,w,h){
 if(getComputedStyle(host).position==='static')host.style.position='relative';
 var o=host.querySelector(':scope>.xm-o[data-k="'+key+'"]');if(o)o.remove();
 o=document.createElement('div');o.className='xm-o';o.dataset.k=key;o.setAttribute('aria-hidden','true');
 o.style.cssText='display:block!important;position:absolute!important;visibility:visible!important;opacity:1!important;margin:0!important;padding:0!important;border:0!important;background:none!important;left:'+(-pad)+'px!important;top:'+(-pad)+'px!important;width:'+(w+2*pad)+'px!important;height:'+(h+2*pad)+'px!important';
 var svg=el('svg',{width:w+2*pad,height:h+2*pad,viewBox:'0 0 '+(w+2*pad)+' '+(h+2*pad),focusable:'false',style:'display:block!important;visibility:visible!important;opacity:1!important;width:'+(w+2*pad)+'px!important;height:'+(h+2*pad)+'px!important;max-width:none!important;position:static!important;fill:initial'});defs(svg);
 o.appendChild(svg);host.appendChild(o);return svg}

/* masthead: garland across the top and down both sides, gold bows, colored lights all the way round */
function mast(m){var W=m.offsetWidth,H=m.offsetHeight;if(W<200||H<60)return;
 var P=22,R=rnd(1225+W),svg=overlay(m,'mast',P,W,H),g=el('g',{});svg.appendChild(g);
 var x0=P,x1=P+W,y0=P,small=W<560,r=small?7:9,sag=small?5:8,nS=W>700?4:2;
 var top=function(t){var x=x0+t*(x1-x0),u=(t*nS)%1;return[x,y0+2+sag*Math.sin(Math.PI*u)]};
 var drop=Math.min(H*.62,small?70:130);
 var left=function(t){return[x0+2+Math.sin(t*Math.PI)*3,y0+t*drop]},right=function(t){return[x1-2-Math.sin(t*Math.PI)*3,y0+t*drop]};
 /* lights first so the garland sits over the wire */
 var wv=function(base,amp,per){return function(t){var p=base(t);return p}};
 var tl=sample(top,3),nl=normals(tl),k=0;
 var wire=tl.map(function(p,i){var n=nl[i],o=Math.sin(i*3/26)*r*.55;return[p[0]+n[0]*o,p[1]+n[1]*o+1]});
 lights(g,wire,small?22:28,R);
 var bottom=function(t){var x=x0+t*(x1-x0),u=(t*(nS*2))%1;return[x,y0+H+1+(small?4:6)*Math.sin(Math.PI*u)]};
 lights(g,sample(bottom,3),small?22:27,R);
 var sideL=sample(function(t){return[x0-1,y0+drop+t*(H-drop)]},3),sideR=sample(function(t){return[x1+1,y0+drop+t*(H-drop)]},3);
 lights(g,sideL,small?20:24,R);lights(g,sideR,small?20:24,R);
 [left,right].forEach(function(fn){var s=sample(fn,3),n=normals(s);lights(g,s.map(function(p,i){var o=Math.sin(i*3/22)*r*.55;return[p[0]+n[i][0]*o,p[1]+n[i][1]*o]}),small?20:24,R)});
 garland(g,tl,r,R);garland(g,sample(left,3),r*.9,R);garland(g,sample(right,3),r*.9,R);
 /* baubles hang from the ends of the side drops, bows at the corners, swag points and center */
 bauble(g,x0+3,y0+drop-2,small?8:14,NORED?'#1E6B45':'#7E1426',small?.8:1);
 bauble(g,x1-3,y0+drop-2,small?8:14,'#1E6B45',small?.8:1);
 var bs=small?.62:.85;bow(g,x0+4,y0+1,bs);bow(g,x1-4,y0+1,bs);
 for(var i=1;i<nS;i++)bow(g,x0+(x1-x0)*i/nS,y0+2,bs*(i===nS/2?1.08:.8));
}
/* lead story: a draped strand of lights and a fir sprig in the corner */
function lead(h){var W=h.offsetWidth,H=h.offsetHeight;if(W<200)return;
 var P=20,R=rnd(77+W),svg=overlay(h,'lead',P,W,H),g=el('g',{});svg.appendChild(g);
 var n=W>700?3:2,x0=P+14,x1=P+W-14,y=P+1;
 var fn=function(t){var u=(t*n)%1;return[x0+t*(x1-x0),y+(W>700?16:11)*Math.sin(Math.PI*u)]};
 lights(g,sample(fn,3),W>700?30:24,R);
 for(var i=0;i<=n;i++){var x=x0+(x1-x0)*i/n;g.appendChild(el('circle',{cx:f1(x),cy:y,r:2.4,fill:'url(#xmgold)'}))}
 sprig(g,P+W-10,P+8,R,W>700?1:.8,false);
}
function flatSprig(g,x,y,R,s,flip){var sg=el('g',{transform:'translate('+f1(x)+' '+f1(y)+') scale('+(flip?-s:s)+' '+s+')'});
 garland(sg,sample(function(t){return[-t*64,Math.sin(t*Math.PI)*-2]},3),7,R);
 garland(sg,sample(function(t){return[-8-t*26,-t*7]},3),5.5,R);
 [[-2,-1,2.6],[2,1,2.3],[-1,2.8,2.1]].forEach(function(c,i){sg.appendChild(el('circle',{cx:c[0],cy:c[1],r:c[2],fill:NORED?['#E9C873','#D9A93F','#F3D98B'][i]:['#9E1B2E','#B2223A','#8C1526'][i]}))});
 g.appendChild(sg)}
function sprig(g,x,y,R,s,flip){var sg=el('g',{transform:'translate('+f1(x)+' '+f1(y)+') scale('+(flip?-s:s)+' '+s+')'});
 var pts=sample(function(t){return[-t*46,t*8-Math.sin(t*Math.PI)*6]},3);garland(sg,pts,7,R);
 var pts2=sample(function(t){return[-t*10,t*30]},3);garland(sg,pts2,6,R);
 sg.appendChild(el('circle',{cx:-3,cy:3,r:2.6,fill:NORED?'#E9C873':'#9E1B2E'}));sg.appendChild(el('circle',{cx:1,cy:5,r:2.3,fill:NORED?'#E9C873':'#B2223A'}));sg.appendChild(el('circle',{cx:-1,cy:7.4,r:2.1,fill:NORED?'#D9A93F':'#8C1526'}));
 g.appendChild(sg);bauble(g,x-(flip?-1:1)*12*s,y+2,10*s,NORED?'#1E5AA8':'#7E1426',.75*s)}
/* a sprig on the corner of a few section boxes */
function corner(box,i){var W=box.offsetWidth,H=box.offsetHeight;if(W<160)return;
 var P=16,R=rnd(31+i*7),svg=overlay(box,'sprig',P,W,H),g=el('g',{});svg.appendChild(g);
 if(i%2)flatSprig(g,P+W-16,P+10,R,.9,false);else flatSprig(g,P+16,P+10,R,.9,true)}

function run(){
 var m=document.querySelector('.nd-mark');if(m)mast(m);
 var h=document.querySelector('#hero27,.nd-hero');if(h)lead(h);
 var main=document.getElementById('main27')||document.querySelector('main');
 [].forEach.call(document.querySelectorAll('.xm-o[data-k=sprig]'),function(o){o.remove()});
 if(main){var boxes=[].slice.call(main.querySelectorAll('.nd-news,.box')).filter(function(b){return b.id!=='hero27'&&b.offsetWidth>400&&!b.parentElement.closest('.box')});
  [boxes[0],boxes[2]].forEach(function(b,i){if(b)corner(b,i)})}
}
var t,lastSig='';
function sig(){var a=[],q=['.nd-mark','#hero27,.nd-hero'];q.forEach(function(s){var e=document.querySelector(s);a.push(e?e.offsetWidth+'x'+e.offsetHeight+(e.querySelector(':scope>.xm-o')?'y':'n'):'-')});return a.join('|')}
function soon(){clearTimeout(t);t=setTimeout(function(){if(Date.now()>=Date.parse(END)){[].forEach.call(document.querySelectorAll('.xm-o'),function(o){o.remove()});return}var s=sig();if(s!==lastSig){run();lastSig=sig()}},250)}
function go(){run();lastSig=sig();try{new MutationObserver(soon).observe(document.body,{childList:true,subtree:true})}catch(_){}addEventListener('resize',soon);setTimeout(soon,1500);setTimeout(soon,4000)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();
})();