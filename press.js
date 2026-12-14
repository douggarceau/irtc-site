/* Publication furniture shared by the news titles. No copy of a story feed lives here. */
(() => {
 'use strict';
 const edition=document.currentScript.dataset.edition;
 const city=['scream','rambler','hurricane','jamestown','guitardoug','ghost'].includes(edition);
 const root=document.documentElement, $=s=>document.querySelector(s), by=id=>document.getElementById(id);
 const base='https://douggarceau.com', newsroom=base+'/enclave/', pediatric='https://douggarceau.github.io/irtc-site/';
 const asset=edition==='enclave'?'':base;
 const homes=[
  ['amadeus','Amadeus School of Drums','https://amadeusschoolofdrums.com/','Drum lessons',asset+'/news-layout/amadeus.png'],
  ['enclave','Enclave · Global Cancer Resource Center',edition==='enclave'?pediatric:newsroom,edition==='enclave'?'Pediatric news':'Cancer news',asset+'/og/enclave-grc-v2.png'],
  ['scream','New York City Scream','https://newyorkcityscream.com/','New York'],
  ['rambler','The Boston Rambler','https://thebostonrambler.com/','Boston'],
  ['hurricane','Rhode Island Hurricane','https://rhodeislandhurricane.com/','Rhode Island'],
  ['jamestown','Jamestown Island News','https://jamestownislandnews.com/','Jamestown'],
  ['guitardoug','The Guitar Doug Report','https://theguitardougreport.com/','Seattle'],
  ['dg','Doug Garceau',base+'/','Books and projects','type'],
  ['quartzsite','Quartzsite, Arizona',base+'/quartzsite/','Arizona',asset+'/og/quartzsite.png'],
  ['future','Future Watch',base+'/future-watch/','Technology','type'],
  ['ghost','Ghost Wealth Systems',base+'/ghost/','Markets','type']
 ].filter(p=>(p[0]!==edition||edition==='enclave')&&!(p[0]==='dg'&&edition==='guitardoug'));
 const element=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text)el.textContent=text;return el};
 root.dataset.edition=edition;
 function tile([id,title,url,label,img],compact=false){
  const a=element('a','news-promo');a.dataset.pub=id;a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.setAttribute('aria-label',title+' — '+label+' (opens in a new tab)');
  const frame=element('span','np-art'),name=element('span','np-type',title);
  if(img==='type'){
   if(id==='ghost'){name.textContent='';name.append(element('small','','Wealth Systems'),element('b','','Ghost'))}
   if(id==='future')name.prepend(element('small','','Doug Garceau’s'));
   frame.append(name);
  }else{
   const art=new Image();art.alt=title;art.decoding='async';art.referrerPolicy='no-referrer';
   if(compact||!['amadeus','enclave'].includes(id))art.loading='lazy';
   art.onerror=()=>art.replaceWith(name);
   art.src=img||(city&&!['ghost','guitardoug'].includes(edition)?'img/pubs/'+id+'.webp':asset+'/showcase/img/mast/'+id+'-2027.webp');
   frame.append(art);
  }
  const line=element('span','np-label',label);line.append(element('span','','→'));a.append(frame,line);return a;
 }
 function group(rows,kind){
  const g=element('div','np-set '+kind);g.setAttribute('role','group');g.setAttribute('aria-label','Other publications');
  rows.forEach(p=>g.append(tile(p,kind==='np-more')));return g;
 }
 function revenue(side){
  const a=element('a','np-revenue',side?'Advertise':'Support local media');
  const local=city&&edition!=='ghost';
  const support=local?'/independent-media/':edition==='quartzsite'?'/quartzsite/independent-media/':base+'/independent-media/';
  const ads=city?'support.html#advertise':edition==='quartzsite'?'/quartzsite/#advertise':'https://islandnewsmedia.com/#advertise';
  a.href=side?ads:support;
  a.target='_blank';a.rel='noopener noreferrer';return a;
 }
 function phone(){
  const g=group(homes.slice(0,2),'np-phone');g.append(revenue(0),revenue(1));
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
  const top=element('div','nd-report');center.prepend(top);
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

/* Lights around the masthead (owner's request, Dec 14, 2026): a ring of small bulbs that twinkle around the masthead box.
   The Guitar Doug Report (Seattle) gets white bulbs only: no red on that site. Decorative only; hidden from screen readers. */
(function(){
 if(window.__lt27)return;window.__lt27=1;
 var sea=/guitardougreport|seattlesinner/i.test(location.hostname);
 var COL=sea?['#FFFFFF','#DCE6F5','#FFFFFF','#C9D8EE']:['#E8101B','#FFD400','#FFFFFF','#2A64FF'];
 function glow(c){return c==='#E8101B'?'rgba(232,16,27,.45)':c==='#FFD400'?'rgba(255,212,0,.45)':c==='#2A64FF'?'rgba(42,100,255,.5)':'rgba(255,255,255,.45)'}
 function mast(){return document.querySelector('.nd-mark')}
 function build(){
  var m=mast();if(!m||!m.offsetWidth)return false;
  if(getComputedStyle(m).position==='static')m.style.position='relative';
  var o=m.querySelector(':scope > .lt27');
  if(!o){o=document.createElement('lt-ring');o.className='lt27';o.setAttribute('aria-hidden','true');m.appendChild(o)}
  var w=m.offsetWidth+18,h=m.offsetHeight+18,key=w+'x'+h;if(o.dataset.wh===key)return true;o.dataset.wh=key;
  var gap=w<520?22:26,nx=Math.max(4,Math.round(w/gap)),ny=Math.max(2,Math.round(h/gap)),p=[],i;
  for(i=0;i<nx;i++)p.push([i*w/nx,0]);
  for(i=0;i<ny;i++)p.push([w,i*h/ny]);
  for(i=0;i<nx;i++)p.push([w-i*w/nx,h]);
  for(i=0;i<ny;i++)p.push([0,h-i*h/ny]);
  var frag=document.createDocumentFragment();
  p.forEach(function(q,k){var c=COL[k%COL.length],el=document.createElement('lt-b');
   el.style.left=q[0].toFixed(1)+'px';el.style.top=q[1].toFixed(1)+'px';
   el.style.setProperty('--c',c);el.style.setProperty('--g',glow(c));el.style.setProperty('--d','-'+((k*.41)%2.6).toFixed(2)+'s');frag.appendChild(el)});
  o.replaceChildren(frag);
  return true}
 function go(){  var t;var run=function(){clearTimeout(t);t=setTimeout(build,120)};
  if(!build()){var mo=new MutationObserver(function(){if(build())mo.disconnect()});mo.observe(document.documentElement,{childList:true,subtree:true})}
  addEventListener('resize',run);addEventListener('load',run);
  try{var ro=new ResizeObserver(run);var m=mast();if(m)ro.observe(m);else setTimeout(function(){var n=mast();if(n)ro.observe(n)},1500)}catch(e){}}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go();
})();
