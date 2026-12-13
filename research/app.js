/* Public staging only. No account, backend SDK, telemetry or patient inputs. */
(() => {
  'use strict';
  const {release, sources, fold, safeURL} = Enclave;
  const $ = id => document.getElementById(id);
  const el = (tag,value,cls) => {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    if (cls) node.className = cls;
    return node;
  };
  const button = (name,fn,cls) => {
    const b = el('button',name,cls);
    b.type = 'button';
    b.addEventListener('click',fn);
    return b;
  };
  const link = (title,url,cls) => {
    if (!safeURL(url)) return el('span',title,cls);
    const a = el('a',title,cls);
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  };
  const pretty = s => s.replaceAll('_',' ').toLowerCase().replace(/^\w/,x=>x.toUpperCase());
  const date = d => new Date(d).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  const timestamp = s => date(s)+' · '+s.slice(11,16)+'\u00a0UTC';
  const count = n => n.toLocaleString('en-US');
  const options = (id,values,label = v=>v) => {
    for (const v of [...new Set(values)].filter(Boolean).sort()) $(id).add(new Option(label(v),v));
  };
  const tokens = s => fold(s).split(' ').filter(Boolean);
  const matches = (s,terms) => terms.every(t=>s.includes(t));
  const compact = matchMedia('(max-width: 780px)');
  const bundle = $('snapshotData');
  const scopeNames = {pediatric:'Pediatric focus',mixed:'Mixed ages',aya:'Adolescent & young adult',preclinical:'Preclinical',survivorship:'Survivorship',announcement:'Announcement'};
  const modes = {
    all:'All',trials:'Trials',papers:'Articles',preprints:'Preprints',funding:'Grants',news:'News',
    recruiting:'Recruiting',results:'Results posted',guidance:'Guidelines & reviews',
    industry:'Industry',advances:'Research advances',teams:'Care teams',caregivers:'Caregivers',regulatory:'Regulatory',meetings:'Meetings'
  };
  const pageNames = {feed:'workspace',brief:'briefing',method:'methods'};
  const storageKey = 'enclave.public.briefing.v1';
  let data, report, list, topic = 'all', mode = 'all', limit = 15, page = 'feed';
  let persistent = true, saved = new Set(), resetTimer;
  const name = id => id === 'all' ? 'All pediatric oncology' : report.topics.get(id).label;
  const isTopic = (r,k) => k==='all' || r.topics.includes(k);
  const isTrial = () => ['trials','recruiting','results'].includes(mode);
  const baselineKey='enclave.public.review.v1';
  let lens='', baseline=null;
  const noteDate=x=>date(x.checked);
  const designs=Evidence.groups;
  const eligible=(r,key)=>{
    switch(key){
      case 'recent':return r.date>=new Date(Date.parse(report.asOf)-29*86400000).toISOString().slice(0,10);
      case 'notes':return !!r.note;
      case 'recruit':return r.key==='trials' && r.status==='RECRUITING';
      case 'posted':return r.key==='trials' && !!r.results;
      case 'changed':return r.delta.length>0;
      default:return true;
    }
  };
  function clearFocus(){
    lens='';$('studyType').value='';$('marker').value='';$('paperPanel').hidden=true;
  }
  function evidenceSetup(){
    const classifications=new Set(report.rows.map(r=>r.studyGroup));
    for(const [id,label] of Object.entries(designs)) if(classifications.has(id))
      $('studyType').add(new Option(label,id));
    options('marker',report.rows.flatMap(r=>r.markers));
    for(const id of ['studyType','marker']) $(id).oninput=()=>{limit=15;lens='';draw();};
    for(const b of document.querySelectorAll('[data-lens]')){
      b.onclick=()=>{
        lens=lens===b.dataset.lens?'':b.dataset.lens;
        limit=15;draw();
      };
    }
    $('atrtFocus').onclick=()=>{
      $('population').value='';$('period').value='365';
      setTopic('atrt','papers');
    };
    $('comparePapers').onclick=()=>{
      const panel=$('paperPanel');
      papers(panel,list,false);
      panel.hidden=false;
      panel.focus({preventScroll:true});panel.scrollIntoView({block:'start'});
    };
    try{
      const b=JSON.parse(localStorage.getItem(baselineKey));
      if(b && b.rows && typeof b.rows==='object' && Date.parse(b.updated)<=Date.parse(report.updated)) baseline=b;
    }catch{}
    function refresh(){
      for(const r of report.rows)r.delta=Evidence.changes(r,baseline,report.updated);
      $('baselineInfo').textContent=baseline?
        'Comparing against '+timestamp(baseline.updated)+'. Changes cover new or updated records still present. Removed items are omitted.':
        'Remember the full public index here to see new records and changes to trial status, enrollment and sites after the next release. No search text is saved.';
      $('forgetBaseline').hidden=$('changesOnly').hidden=!baseline;
      $('saveBaseline').hidden=baseline?.updated===report.updated;
    }
    refresh();
    function storeIndex(value){
      try{
        if(value)localStorage.setItem(baselineKey,JSON.stringify(value));
        else localStorage.removeItem(baselineKey);
        baseline=value;
        if(lens==='changed')lens='';
        refresh();draw();
      }catch{$('baselineInfo').textContent='Local storage unavailable. Unable to change your comparison date.';}
    }
    $('saveBaseline').onclick=()=>storeIndex(Evidence.baseline(report));
    $('forgetBaseline').onclick=()=>storeIndex(null);
    $('exportEvidence').onclick=()=>download('csv','text/csv;charset=utf-8','\ufeff'+evidenceCSV(list));
  }
  function overview(rows){
    const p=$('paperPanel');p.hidden=true;
    for(const b of document.querySelectorAll('[data-lens]')){
      const key=b.dataset.lens;
      const n=rows.filter(r=>eligible(r,key)).length;
      if(key==='changed')b.textContent=count(n)+' changes';
      else b.querySelector('b').textContent=count(n);
      b.setAttribute('aria-pressed',String(key===lens));
      b.disabled=!n && key!==lens;
    }
    const explain={
      recent:'Dated within 30 days ending '+date(report.asOf)+'. Registry dates can reflect updates to older studies.',
      notes:'Selected PubMed abstracts with study design, reported results and limitations. No independent clinical review.',
      recruit:'Registry status at the index date. Confirm eligibility and open sites with the study team.',
      posted:'Registry records with a posted results date. Open the results to check outcome definitions and denominators.',
      changed:'Records added or changed since your saved index. Open a record for its original source.'
    };
    $('lensInfo').hidden=!lens;
    $('lensInfo').textContent=explain[lens]||'';
    $('overviewLabel').textContent=lens?'Evidence filters':'Evidence overview';
    $('atrtFocus').hidden=!['all','brain'].includes(topic);
    $('comparePapers').hidden=list.filter(r=>r.key==='pubs').length<2;
    $('exportEvidence').hidden=!list.length;
    const dates=report.diagnostics.filter(d=>!d.valid||d.state==='Over 24 hours old'||d.state==='Partial coverage');
    const sample=data.evaluation?.splits?.find(s=>s.split==='test')?.screen;
    $('scopeSummary').textContent='Index through '+date(report.asOf)+'. '+
      (sample?'The PubMed title screen missed '+sample.fn+' of '+(sample.tp+sample.fn)+' provisionally relevant records in testing. ':'')+
      'Search the original databases for broader coverage.'+
      (dates.length?' Check coverage for '+dates.map(d=>sources[d.key]).join(', ')+'.':'');
    const [pubs,trials]=Evidence.sources(topic,name(topic));
    $('databaseLinks').replaceChildren(link('Search PubMed ↗',pubs),link('Search ClinicalTrials.gov ↗',trials));
  }
  function noteBlock(r,open){
    const d=el('details',null,'studyNote');
    d.open=open;
    d.append(el('summary','Study note · '+r.note.design));
    for(const [label,key] of [['Population','cohort'],['Measure','endpoint'],['Authors’ report','observation'],['Interpretation limit','limit']]){
      const line=el('p');line.append(el('strong',label+'  '),r.note[key]);d.append(line);
    }
    const source=el('p',null,'small');
    source.append(link('PubMed '+r.pmid,r.url),' · Abstract checked '+noteDate(r.note)+' · No clinical review');
    d.append(source);
    return d;
  }
  function evidenceCSV(rows){
    const cell=v=>{
      const s=String(v??'').replace(/[\r\n\t]/g,' ');
      return '"'+(/^[=+@-]/.test(s.trimStart())?"'":'')+s.replaceAll('"','""')+'"';
    };
    const header=['Record date','Title','Publication or registry','Link','Study type','Scope','Molecular mentions','Population or sample','Measure','Authors’ report','Limitations','Abstract checked','Trial status','Results posted','Index checked','Source hash'];
    return [header,...rows.map(r=>[r.date,r.title,r.source,r.url,r.note?.design||designs[r.studyGroup],scopeNames[r.population],
      r.markers.join(' | '),r.note?.cohort||r.age,r.note?.endpoint,r.note?.observation,r.note?.limit||r.limit,
      r.note?.checked,r.status,r.results,report.updated,r.evidence])].map(row=>row.map(cell).join(',')).join('\r\n');
  }
  function openSharedPapers(){
    if(bundle)return;
    const ids=Evidence.comparisonIds(location.hash);
    if(!ids)return;
    const panel=$('paperPanel');
    if(!ids.every(id=>list.some(r=>r.key==='pubs' && r.pmid===id))){
      panel.replaceChildren(el('p','This comparison is unavailable in the current public index. Check the original publications.','small'));
      panel.hidden=false;
    }else papers(panel,list,false,ids);
    panel.focus({preventScroll:true});panel.scrollIntoView({block:'start'});
  }
  function papers(panel,rows,savedOnly,requested){
    const candidates=rows.filter(r=>r.key==='pubs');
    panel.replaceChildren();panel.hidden=candidates.length<2;
    if(panel.hidden)return;
    const pair=candidates.filter(r=>r.note);
    const pool=[...pair,...candidates.filter(r=>!r.note)];
    const find=id=>pool.find(r=>r.pmid===id);
    const paired=[['43058536','42453193'],['42942484','41530397'],['42923178','41834439']]
      .find(ids=>ids.every(id=>find(id)?.note));
    const selected=requested?requested.map(find):paired?paired.map(find):pool.slice(0,2);
    const top=el('div',null,'overviewTop');
    top.append(el('h3',savedOnly?'Saved paper comparison':'Compare papers'));
    if(!savedOnly)top.append(button('Close',()=>{panel.hidden=true;$('comparePapers').focus();}));
    const caption=el('p',savedOnly?'Choose two saved papers.':'Choose two articles from the current results. Papers with study notes appear first.','small');
    const pickers=el('div',null,'studyFilters'),content=el('div',null,'comparisonBody');
    const controls=selected.map((_,index)=>{
      const select=el('select');
      select.setAttribute('aria-label','Paper '+(index+1));
      for(const r of pool)select.add(new Option(r.pmid+' · '+r.title,r.pmid));
      select.onchange=()=>{selected[index]=find(select.value);render();};
      pickers.append(select);return select;
    });
    function render(){
      content.replaceChildren();
      controls.forEach((control,i)=>{
        control.value=selected[i].pmid;
        for(const o of control.options)o.disabled=o.value===selected[1-i].pmid;
      });
        const grid=el('div',null,'paperGrid');
      for(const [label,field] of [
        ['Study',r=>link(r.title,r.url)],['Citation',r=>r.source+' · '+date(r.date)+' · PMID '+r.pmid],
        ['Design',r=>r.note?.design||r.types?.join(' · ')||'Unspecified'],
        ['Population',r=>r.note?.cohort||scopeNames[r.population]+' · index label only'],
        ['Measure',r=>r.note?.endpoint],['Authors’ report',r=>r.note?.observation],
        ['Limitations',r=>r.note?.limit||r.limit],
        ['Source',r=>r.note?'Abstract checked '+noteDate(r.note):'Bibliographic fields only']
      ]){
        const row=el('div',null,'pairedRow');row.append(el('h4',label));
        selected.forEach((r,i)=>{
          const p=el('p');p.append(el('span',String(i+1)+'. ','pairNumber'),field(r)||'Not extracted. See the original publication.');
          row.append(p);
        });
        grid.append(row);
      }
      const note=el('p',Evidence.compareCaution(selected),'caution');
      const printLinks=el('p',selected.map(r=>r.url).join(' · '),'printurl');
      const tools=el('div',null,'comparisonTools');
      tools.append(button('Download comparison CSV',()=>download('csv','text/csv;charset=utf-8','\ufeff'+evidenceCSV(selected)),'outline'));
      const ris=button('Download both citations (RIS)',()=>download('ris','application/x-research-info-systems',Enclave.ris(selected)),'outline');
      ris.classList.add('pairRis');
      tools.append(ris);
      if(!bundle){
        const share=el('a','Link to this comparison');
        const common=selected[0].topics.filter(t=>selected[1].topics.includes(t));
        const preferred=common.find(t=>report.topics.get(t)?.parent!==t)||common[0];
        share.href='?'+(preferred?'topic='+encodeURIComponent(preferred)+'&':'')+'view=papers#compare='+selected.map(r=>r.pmid).join(',');
        tools.append(share);
      }
      const question=el('p',null,'readingQuestion');
      question.append(el('strong','Question for review'),Evidence.readingQuestion(selected));
      const review=el('details',null,'comparisonReview');
      const checklist=el('ul');
      for(const item of [
        'Check enrollment dates, sites and trial identifiers for participants counted in both papers.',
        'Compare age limits, eligibility, diagnosis criteria and exclusions before comparing results.',
        'Match the endpoint, start of follow-up, time horizon and censoring rules.',
        'Check numbers at risk, missing observations, confidence intervals and adjustment variables.'
      ])checklist.append(el('li',item));
      review.append(el('summary','Before comparing results · '+selected.filter(r=>r.note).length+' of 2 abstracts checked'),checklist);
      content.append(note,review,grid,question,printLinks,tools);
    }
    panel.append(top,caption,pickers,content);
    render();
  }
  function restoreSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(raw)) saved = new Set(raw.filter(safeURL));
      localStorage.setItem(storageKey,JSON.stringify([...saved]));
    } catch { persistent = false; }
  }
  function picks() { return report.rows.filter(r=>saved.has(r.url)); }
  function updateSaved() {
    $('nSaved').textContent = count(picks().length);
    if (persistent) {
      try { localStorage.setItem(storageKey,JSON.stringify([...saved])); }
      catch { persistent = false; }
    }
  }
  async function load() {
    if (bundle) return JSON.parse(bundle.textContent);
    const files=['history','references','catalogue','evaluation','abstracts'];
    const names = ['topics','latest','centers',...files];
    const pairs = await Promise.all(names.map(async k=>{
      const path=files.includes(k) ? k+'.json' : '../data/oncology/'+k+'.json';
      // A first navigation can lose a transfer before the verified offline copy takes control.
      // Retry only the same public file. Never bypass the release checks below.
      for (const delay of [0,350,1200]) {
        if (delay) await new Promise(resolve=>setTimeout(resolve,delay));
        try {
          const res=await fetch(path,{cache:'no-cache',credentials:'omit',redirect:'error'});
          if (res.ok) return [k,await res.json()];
          if (res.status<500 && res.status!==408) break;
        } catch { /* interrupted transfer or incomplete JSON */ }
      }
      return [k,null];
    }));
    return Object.fromEntries(pairs);
  }
  function go(target,scroll = true) {
    page = target;
    for (const [id,panel] of Object.entries(pageNames)) {
      $(panel).hidden = page!==id;
      if (page===id) $(id+'Tab').setAttribute('aria-current','page');
      else $(id+'Tab').removeAttribute('aria-current');
    }
    if (page==='brief') renderBrief();
    if (page==='feed') draw();
    if (scroll) {
      window.scrollTo(0,0);
      $('content').focus({preventScroll:true});
    }
  }
  function setTopic(t,v) {
    clearFocus();
    topic = t; mode = v; limit = 15;
    for (const id of ['query','status','phase','country']) $(id).value = '';
    if (compact.matches) $('topics').open = $('directory').open = false;
    if (!bundle) {
      const u = new URL(location.href);
      u.search = ''; u.hash = '';
      if (t!=='all') u.searchParams.set('topic',t);
      if (v!=='all') u.searchParams.set('view',v);
      history.pushState(null,'',u);
    }
    draw();
    if (compact.matches || $('heading').getBoundingClientRect().top<0) {
      $('heading').scrollIntoView({block:'start'});
    }
  }
  function restoreRoute() {
    clearFocus();
    const p = new URLSearchParams(location.search);
    topic = report.topics.has(p.get('topic')) ? p.get('topic') : 'all';
    mode = Object.hasOwn(modes,p.get('view')) ? p.get('view') : 'all';
    for (const id of ['query','status','phase','country']) $(id).value = '';
    $('period').value = '365';
    limit = 15;
  }
  function tree() {
    const root = $('tree');
    const make = k=>{
      const b = button(name(k),()=>setTopic(k,mode),'topic');
      b.append(el('span',count(report.rows.filter(r=>isTopic(r,k)).length)));
      b.dataset.topic = k;
      return b;
    };
    const shortcut = button('Neuro-oncology trials',()=>setTopic('brain','trials'),'shortcut');
    shortcut.append(el('span','→'));
    root.append(shortcut,make('all'));
    for (const parent of data.topics) {
      const row = el('div',null,'topicrow');
      const main = make(parent.id);
      row.append(main);
      root.append(row);
      if (!parent.children.length) continue;
      const kids = el('div',null,'children');
      kids.id = 'sub-'+parent.id;
      const expand = open=>{
        kids.hidden = !open;
        toggle.setAttribute('aria-expanded',String(open));
      };
      const toggle = button('›',()=>expand(kids.hidden),'toggle');
      toggle.setAttribute('aria-label',parent.label+' subcategories');
      toggle.setAttribute('aria-controls',kids.id);
      row.append(toggle);
      kids.append(...parent.children.map(c=>make(c.id)));
      root.append(kids);
      main.addEventListener('click',()=>expand(true));
      expand(report.topics.get(topic)?.parent === parent.id);
    }
  }
  function channels() {
    const menu = el('select');
    menu.id = 'other'; menu.setAttribute('aria-label','More categories');
    menu.add(new Option('More',''));
    Object.entries(modes).forEach(([k,label],i)=>{
      if (i>=6) { menu.add(new Option(label,k)); return; }
      const b = button(label,()=>setTopic(topic,k));
      b.dataset.mode = k;
      $('channels').append(b);
    });
    menu.onchange = ()=>setTopic(topic,menu.value||'all');
    $('channels').append(menu);
    const trials = report.rows.filter(r=>r.key==='trials');
    options('phase',trials.flatMap(r=>r.phase));
    options('status',trials.map(r=>r.status),pretty);
    options('country',trials.flatMap(r=>r.countries));
  }
  function draw() {
    $('heading').textContent = name(topic);
    const selected = [...$('channels').querySelectorAll('button')];
    selected.forEach(b=>b.setAttribute('aria-pressed',String(mode===b.dataset.mode)));
    const more = !selected.some(b=>b.dataset.mode===mode);
    $('other').value = more ? mode : '';
    $('other').classList.toggle('selected',more);
    $('trialOptions').hidden = !isTrial();
    $('status').disabled = mode==='recruiting';
    if (mode==='recruiting') $('status').value = 'RECRUITING';
    for (const b of $('tree').querySelectorAll('[data-topic]')) {
      const active = b.dataset.topic===topic;
      b.setAttribute('aria-pressed',String(active));
      if (active && b.closest('.children')?.hidden) b.closest('.children').previousElementSibling.querySelector('.toggle').click();
    }
    const trialFeed = mode==='trials' && ['brain','all'].includes(topic);
    $('rss').hidden = !!bundle;
    $('rss').href = '../feeds/'+(trialFeed ? topic==='brain'?'brain-trials':'trials' : topic)+'.xml';
    $('rss').textContent = trialFeed ? 'Trial RSS' : 'Topic RSS';

    
    $('rss').title = 'Screened records for this topic';
    const matchQuery=Evidence.query($('query').value,fold);
    const cutoff = new Date(Date.parse(report.asOf)-(Number($('period').value)-1)*86400000).toISOString().slice(0,10);
    const status = $('status').value, phase = $('phase').value, country = $('country').value;
    const matchesBase = report.rows.filter(r=>(!$('population').value || r.population===$('population').value) && isTopic(r,topic) && r.date>=cutoff &&
      (mode==='all' || r.channels.includes(mode)) && matchQuery(r.search) &&
      (!isTrial() || ((!status || r.status===status) && (!phase || r.phase?.includes(phase)) &&
        (!country || r.countries?.includes(country)))));
    const design=$('studyType').value, marker=$('marker').value;
    const scoped=matchesBase.filter(r=>(!design || r.studyGroup===design) && (!marker || r.markers.includes(marker)));
    list=scoped.filter(r=>eligible(r,lens));
    overview(scoped);
    const registryCount = list.filter(r=>r.nct).length;
    const split = isTrial() && list.length>registryCount ?
      ' · '+count(registryCount)+' registry, '+count(list.length-registryCount)+' other' : '';
    $('total').textContent = count(list.length)+' record'+(list.length===1?'':'s')+split+' · Newest first';
    $('entries').replaceChildren(...list.slice(0,limit).map(r=>card(r)));
    if (!list.length) {
      $('entries').append(el('p','No matches in this snapshot. Try a wider range or check the original sources.'),
        button('Check coverage and sources',()=>{$('scopeDetails').open=true;$('scopeDetails').scrollIntoView({block:'center'});},'outline'));
    }
    $('more').hidden = list.length<=limit;
  }
  function card(r,brief=false) {
    const a = el('article',null,'entry');
    const meta = el('div',null,'meta'), when = el('time',date(r.date));
    when.dateTime = r.date;
    meta.append(el('strong',r.studyGroup==='mimic'?'Diagnostic mimic':r.label),when);
    const tag = r.topics.find(k=>report.topics.get(k).parent!==k) || r.topics[0];
    if (tag!=='general') meta.append(brief ? el('span',name(tag),'tag') :
      button(name(tag),()=>setTopic(tag,'all'),'tag'));
    const h = el('h3');
    h.append(link(r.title,r.url));
    a.append(meta,h);
    if(r.delta.length)a.append(el('p',r.delta.join(' · '),'changeLine'));
    if(r.markers.length)a.append(el('p','Mentions · '+r.markers.join(' · '),'markerLine'));
    if(r.key==='pubs' && !r.note && r.studyGroup!=='article')a.append(el('p',r.types?.join(' · ')||designs[r.studyGroup],'markerLine'));
    if(r.results && r.nct)a.append(link('Registry results posted '+date(r.results)+' ↗',r.url+'?tab=results','resultsLink'));
    if (r.nct) a.append(el('p',[pretty(r.status),...r.phase.filter(v=>v!=='N/A'),r.age].join(' · '),'registry'));
    if (r.population!=='pediatric') meta.append(el('span',scopeNames[r.population],'scope'));
    const id = r.nct || (r.pmid ? 'PMID '+r.pmid : r.award || r.preprint);
    const source = el('div',null,'byline');
    source.append(el('span',r.source));
    if (id) source.append(el('span',id));
    if (r.key==='news') source.append(el('span','Source headline'));
    if (r.key==='preprints') source.append(el('span','Peer review unconfirmed'));
    a.append(source);
    if(r.note) a.append(noteBlock(r,brief || lens==='notes' || r.studyGroup==='mimic'));
    const foot = el('div',null,'recordfoot'), details = el('details'), body = el('div',null,'detail');
    function fact(key,value) {
      if (value==null || value==='') return;
      const v = el('p');
      v.append(el('strong',key+'  '),String(value));
      body.append(v);
    }
    fact('Source',sources[r.key]);
    fact('Evidence type',r.level);
    fact('Scope',scopeNames[r.population]);
    fact('Limitations',r.limit);
    fact('Evidence fingerprint',r.evidence);
    if (r.mesh?.length) {
      fact('PubMed MeSH identifiers',r.mesh.join(', '));
      const {known}=Enclave.terminology(r.mesh);
      if(known.length){
        const terms=el('p');
        terms.append(el('strong','Selected NLM headings '));
        for (const [i,t] of known.entries()) terms.append(i?' · ':'',link(t.label,t.url));
        body.append(terms);
      }
    }
    fact('Source snapshot',r.updated ? timestamp(r.updated) : 'No retrieval timestamp');
    fact('Topic matches',r.topics.map(name).join(' · '));
    if (r.nct) {
      fact('Conditions',r.conditions.join(', '));
      fact('Interventions listed',r.therapies.join(', '));
      fact('Countries',r.countries.join(', '));
      fact('Locations listed',r.sites);
      fact('Registry enrollment ('+pretty(r.enrollmentType)+')',r.enroll);
      fact('First posted',date(r.first));
      fact('Registry last updated',date(r.registryUpdated));
      if (r.results) body.append(link('Results posted '+date(r.results),r.url+'?tab=results'));
      body.append(el('p','Confirm recruitment, eligibility and enrollment details at the registry.'));
    }
    fact('Publication types',r.types?.join(', '));
    fact('Indexed authors',r.authors);
    fact('Investigators listed',r.investigators?.join(', '));
    if (r.doi && /^10\.\d{4,9}\/\S+$/.test(r.doi)) body.append(link('DOI '+r.doi,'https://doi.org/'+r.doi));
    body.append(el('p','Source fields were screened at the displayed time. No clinical verification.'));
    const hist = data.history.filter(h=>h.url.replace(/\/$/,'')===r.url.replace(/\/$/,''));
    for (const item of hist) body.append(el('p',item.date+' · '+pretty(item.action)+' · '+item.reason));
    const field=el('select');
    field.setAttribute('aria-label','Field for local review');
    for(const key of ['title','date','population',...(r.nct?['status','enroll','sites','age']:[])])
      field.add(new Option('Review '+key,key));
    body.append(link('Open original record ↗',r.url),field,button('Download a challenge form · local only',()=>form(r,field.value),'challenge'));
    details.append(el('summary',r.nct?'Trial & source details':'Source details'),body);
    const toggle = button('',()=>{
      if (saved.has(r.url)) saved.delete(r.url); else saved.add(r.url);
      updateSaved();
      if (brief) renderBrief(); else mark();
    });
    function mark() {
      const active = saved.has(r.url);
      toggle.setAttribute('aria-pressed',String(active));
      toggle.textContent = active ? brief?'Remove':'✓ Saved' : '+ Add to briefing';
      toggle.setAttribute('aria-label',(active?'Remove from briefing — ':'Add to briefing — ')+r.title);
    }
    mark();
    foot.append(details,toggle);
    a.append(foot,el('p',r.url,'printurl'));
    return a;
  }
  let verified=false;
  function suspend(){
    verified=false;
    $('publicationStop').hidden=false;
    document.documentElement.classList.remove('printChecked');
    return false;
  }
  function permitted(text){
    try{
      if(verified && checkPublicText(text))return true;
    }catch{/* No alternate output when screening fails. */}
    return suspend();
  }
  function printCheck(){
    if(!permitted(document.body.innerText))return false;
    document.documentElement.classList.add('printChecked');
    return true;
  }
  addEventListener('beforeprint',printCheck);
  addEventListener('afterprint',()=>document.documentElement.classList.remove('printChecked'));
  function download(ext,type,content) {
    if(!permitted(content))return;
    const blob = URL.createObjectURL(new Blob([content],{type}));
    const a = el('a');
    a.href = blob; a.download = 'Enclave-'+report.asOf+'.'+ext;
    document.body.append(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(blob),2000);
  }
  function compare(rows) {
    const trials = rows.filter(r=>r.nct);
    $('comparison').replaceChildren();
    $('compare').hidden = trials.length<2;
    if (trials.length<2) return;
    const selected = trials.slice(0,3);
    $('compareNote').textContent = (trials.length>3 ? 'Showing the three most recent saved registry updates. ' : '')+
      'Source snapshot '+timestamp(report.updated)+'. Check each registry for eligibility and current status.';
    const head = el('thead'), header = el('tr'), body = el('tbody');
    header.append(el('th','Registry ID'));
    for (const r of selected) {
      const th = el('th'); th.scope = 'col'; th.append(link(r.nct,r.url)); header.append(th);
    }
    head.append(header);
    for (const [label,value] of [
      ['Study',r=>r.title],['Status',r=>pretty(r.status)],['Phase',r=>r.phase.join(', ')],
      ['Age range',r=>r.age],['Conditions',r=>r.conditions.join(', ')],
      ['Interventions listed',r=>r.therapies.join(', ')],['Sponsor',r=>r.source],
      ['Enrollment',r=>r.enroll==null?'':r.enroll+' · '+pretty(r.enrollmentType)],['Locations listed',r=>r.sites],
      ['Countries',r=>r.countries.join(', ')],['First posted',r=>date(r.first)],
      ['Results posted',r=>r.results ? date(r.results) : '']
    ]) {
      const tr = el('tr'), th = el('th',label);
      th.scope = 'row'; tr.append(th);
      for (const r of selected) {
        const v = value(r);
        tr.append(el('td',v==null || v==='' ? 'Not listed' : v));
      }
      body.append(tr);
    }
    $('comparison').append(head,body);
  }
  const followKey='enclave.public.follow.v1';
  let subscription=null;
  function personalize(){
    try{
      const f=JSON.parse(localStorage.getItem(followKey));
      if(f && (f.topic==='all'||report.topics.has(f.topic)) && Object.hasOwn(modes,f.mode) &&
          (!f.scope || Object.hasOwn(scopeNames,f.scope))) subscription=f;
    }catch{}
    $('follow').onclick=()=>{
      subscription={topic,mode,scope:$('population').value};
      try{localStorage.setItem(followKey,JSON.stringify(subscription));}catch{persistent=false;}
      go('brief');
    };
    $('unfollow').onclick=()=>{
      subscription=null;
      try{localStorage.removeItem(followKey);}catch{}
      renderBrief();
    };
    $('openDaily').onclick=()=>{
      if(!subscription)return;
      $('period').value='1';
      $('population').value=subscription.scope;
      setTopic(subscription.topic,subscription.mode);
      go('feed');
    };
    $('email').onclick=()=>{
      const lines=['X-Unsent: 1','Subject: Enclave public research records '+report.asOf,
        'MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: 8bit','',
        'Public research index. Not clinically validated. Source check '+report.updated,''];
      for(const r of picks()) lines.push(r.title,r.source+' | '+r.date,r.level+' | '+r.population,r.limit,r.url,'');
      download('eml','message/rfc822',lines.join('\r\n'));
    };
  }
  function daily(){
    $('openDaily').hidden=$('unfollow').hidden=!subscription;
    if(!subscription){$('dailyText').textContent='Choose “Follow this feed” to track a topic, channel and population on the latest index day.';return;}
    const {topic:t,mode:m,scope}=subscription;
    const n=report.rows.filter(r=>r.date===report.asOf && isTopic(r,t) &&
      (m==='all'||r.channels.includes(m)) && (!scope||r.population===scope)).length;
    $('dailyText').textContent=[name(t),modes[m],scopeNames[scope]||'All groups',date(report.asOf),
      n+' records on the index day'].join(' · ');
    $('openDaily').textContent='Open index day';
  }
  function researchers(){
    const names=new Map();
    for(const r of report.rows){
      const labels=r.investigators || (r.authors||'').split(' … ');
      for(const person of labels.filter(Boolean)){
        const id=fold(person);
        if(!names.has(id)) names.set(id,{person,num:0});
        names.get(id).num++;
      }
    }
    let size=8;
    const sorted=[...names.values()].sort((a,b)=>a.person.localeCompare(b.person,'en'));
    const drawPeople=()=>{
      const q=tokens($('person').value);
      const rows=sorted.filter(v=>matches(fold(v.person),q));
      $('peopleTotal').textContent=count(rows.length)+' indexed names';
      $('peopleList').replaceChildren(...rows.slice(0,size).map(x=>{
        const li=el('li');
        li.append(button(x.person+' · '+x.num,()=>{
          $('reset').click();
          $('query').value=x.person;
          draw();
          $('heading').scrollIntoView({block:'start'});
        }));
        return li;
      }));
      $('morePeople').hidden=rows.length<=size;
    };
    $('person').oninput=()=>{size=8;drawPeople();};
    $('morePeople').onclick=()=>{size+=20;drawPeople();};
    drawPeople();
  }
  function form(r,field){
    const lines=['Enclave | Draft for scientific review','Local file only. No submission has been made.',
      'Do not include patient information.','',r.title,r.url,'Record date '+r.date,
      'Source checked '+r.updated,'Evidence SHA-256 '+r.evidence,'Claim '+r.evidence+'#'+field,
      'Recorded '+field+' · '+(r[field]??'Unspecified'),'Source location or table','',
      'Specific disputed statement or field','','Reason','','Primary evidence URL or DOI','',
      'Proposed correction','','Potential safety concern','','Conflicts of interest',''];
    download('txt','text/plain;charset=utf-8',lines.join('\n'));
  }
  function renderBrief() {
    daily();
    const rows = picks(), missing = saved.size-rows.length;
    $('briefMeta').textContent = (rows.length ? count(rows.length)+' saved · ' : 'Use “Add to briefing” on a record. ')+
      (persistent ? 'Public links saved in this browser.' : 'Storage unavailable. Selections last until you close or reload this page.')+
      (missing ? ' '+missing+' unavailable or held for review. These are excluded from exports.' : '');
    $('actions').hidden = !saved.size;
    for (const id of ['print','csv','ris','email']) $(id).hidden = !rows.length;
    compare(rows);
    papers($('savedPapers'),rows,true);
    $('briefEntries').replaceChildren(...rows.map(r=>card(r,true)));
  }
  function methods() {
    $('methodDate').textContent = 'Index built '+timestamp(report.updated)+'. Counts reflect this snapshot. Archived previews stay fixed.';
    const visible = report.rows.length;
    for (const [n,label] of [[report.checked,'Records screened'],[visible,'Shown'],[report.checked-visible,'Withheld']]) {
      const box = el('div'); box.append(el('b',count(n)),label); $('metrics').append(box);
    }
    for (const s of report.diagnostics) {
      const tr = el('tr');
      for (const val of [sources[s.key],s.returned+' / '+s.requested,s.updated?.replace('T',' ').replace('Z','') || 'Unavailable',count(s.count),s.state]) tr.append(el('td',val));
      $('sourceTable').append(tr);
    }
    const score=report.benchmark;
    $('bench').textContent=score.exact+' of '+score.size+' exact classifications on authored screening cases. Inclusion precision '+(score.precision*100).toFixed(1)+'%, recall '+(score.recall*100).toFixed(1)+'%. Independent clinical accuracy has not been measured.';
    const s=report.sample;
    const rate=(a,b)=>b?(a/b*100).toFixed(1)+'%':'unavailable';
    const test=data.evaluation?.splits?.find(x=>x.split==='test')?.screen;
    $('holdout').textContent=test?'Held-out title and notice screen · '+test.n+' PubMed records. '+
      test.tp+' of '+(test.tp+test.fn)+' provisionally in-scope records were included. '+test.fn+' were missed. '+
      'Recall '+rate(test.tp,test.tp+test.fn)+' (95% Wilson interval '+rate(test.recall[1],1)+' to '+rate(test.recall[2],1)+'). '+
      test.fp+' false inclusions among '+(test.tn+test.fp)+' out-of-scope labels. Search criteria supplied these provisional labels. This measures a limited screen, not clinical accuracy.':'Held-out results unavailable.';
    $('sample').textContent='PubMed title check · '+s.size+' records selected by identifier hash. '+s.uncertain+
      ' ambiguous titles and '+s.changed+' changed or missing records excluded. Compared with developer-assigned labels, the cohort screen included '+
      s.tp+' in scope and '+s.fp+' out of scope. It excluded '+s.tn+' out of scope and '+s.fn+' in scope. Precision '+
      rate(s.tp,s.tp+s.fp)+', recall '+rate(s.tp,s.tp+s.fn)+'. These examples informed rule changes. They cannot estimate accuracy on new research.';
    $('claims').textContent=report.registry+' registry entries matched structured source fields. '+report.headings+' displayed papers have MeSH identifiers. '+
      'A 12-term NLM reference list resolves '+count(report.mapped)+' of '+count(report.descriptors)+' descriptor assignments. '+
      (report.fractions?'One predefined abstract calculation matched.':'The predefined abstract calculation was unavailable or did not match.')+
      ' No clinical findings have been approved through this system.';
    for(const notice of report.corrections){
      const li=el('li','Held PMID '+notice.affected+' · ');
      li.append(link('Notice '+notice.notice,'https://pubmed.ncbi.nlm.nih.gov/'+notice.notice+'/'));
      $('notices').append(li);
    }
    for (const [why,n] of Object.entries(report.held)) $('reasons').append(el('li',count(n)+' · '+why));
    if (visible===report.checked) $('reasons').append(el('li','No records withheld by these checks.'));
    for (const e of data.history) {
      const p = el('p',e.date+' · Version '+e.version+' · '+pretty(e.action)+' · '+e.reason+' ');
      if (e.evidence) p.append(link('Supporting source',e.evidence));
      $('history').append(p);
    }
    if (!data.history.length) $('history').textContent = 'No editorial decisions recorded in this snapshot. Automatic exclusions are counted above.';
  }
  function library(){
    const main=data.references?.records||[], check=data.catalogue;
    const results=new Map(check?.sources?.map(x=>[x.url,x.status])||[]);
    const guide=(check?.nci||[]).filter(url=>/^https:\/\/www\.cancer\.gov\/types\/[a-z0-9/-]+\/hp\/[a-z0-9-]+-pdq$/.test(url)).map(url=>{
      const short=url.split('/').at(-1).replace(/^(child|pediatric)-/,'').replace(/(-treatment)?-pdq$/,'');
      const name=({'cns-atrt':'AT/RT · atypical teratoid/rhabdoid tumor','cns-embryonal':'CNS embryonal tumors',
        'cns-germ-cell':'CNS germ cell tumors',cranio:'Craniopharyngioma',all:'Acute lymphoblastic leukemia (ALL)',
        aml:'Acute myeloid leukemia (AML)',nhl:'Non-Hodgkin lymphoma',gist:'Gastrointestinal stromal tumor',
        'gi-neuroendocrine':'Gastrointestinal neuroendocrine tumors'})[short]||pretty(short.replaceAll('-',' '));
      return {name,kind:'NCI PDQ',url,priority:short==='cns-atrt'?0:url.includes('/brain/')?1:3,info:'NCI pediatric index'};
    });
    const links=guide.concat(main.filter(r=>safeURL(r.url)).map(r=>({...r,priority:2,
      info:r.cadence+' · '+(results.get(r.url)||'Unchecked')+'. '+r.note}))).sort((a,b)=>a.priority-b.priority);
    let cap=8;
    function draw(){
      const query=tokens($('refQuery').value);
      const selected=links.filter(r=>matches(fold([r.name,r.kind,r.url].join(' ')),query));
      $('refCount').textContent=selected.length+' references · '+(check?.checked?.slice(0,10)||'unchecked');
      $('refList').replaceChildren(...selected.slice(0,cap).map(r=>{
        const li=el('li',null,'facility');
        li.append(link(r.name,r.url),el('small',r.kind+' · '+r.info));
        return li;
      }));
      $('moreRefs').hidden=cap>=selected.length;
    }
    $('refQuery').oninput=()=>{cap=8;draw();};
    $('moreRefs').onclick=()=>{cap+=15;draw();};
    draw();
  }
  function directory() {
    const entries = new Map();
    let limit = 8;
    const grants = report.grants.filter(g=>g.org && g.country).map(g=>({
      name:g.org,city:g.city,country:g.country,kind:'Grant recipient',source:'NIH RePORTER',url:g.url,topics:g.topics
    }));
    const dirSources = [data.centers,{items:report.locations}];
    const direct=(data.references?.care||[]).filter(d=>data.catalogue?.sources?.some(v=>v.url===d.url && v.status==='HTML returned'))
      .map(d=>({...d,kind:'Provider page',source:'Pediatric care · '+data.references.date,topics:[]}));
    const records = [...direct,...dirSources.flatMap(d=>Array.isArray(d?.items)?d.items:[]),...grants];
    $('siteWarning').hidden = dirSources.every(d=>Array.isArray(d?.items)) && !!report.grants;
    for (const s of records) {
      const url = s.url || (/^NCT\d{8}$/.test(s.trial)?'https://clinicaltrials.gov/study/'+s.trial:'');
      if (!s.name || !s.country || !s.kind || !safeURL(url) || !Array.isArray(s.topics)) continue;
      const alias = fold(s.name).replace(/^the /,'').replace(/\buniv\b/g,'university').replace(/\bcentre\b/g,'center').replace(/\bchildrens hospital of philadelphia\b/g,'chop').replace(/\bsaint\b/g,'st').replace(/^childrens hospital boston$/,'boston childrens hospital');
      const key = [alias,fold(s.city).replace(/^muenster$/,'munster').replace(/^zuerich$/,'zurich'),fold(s.country)].join('|');
      if (!entries.has(key)) entries.set(key,{...s,links:new Map(),kinds:new Set(),search:'',brain:false});
      const v = entries.get(key);
      v.links.set(url,s.kind+' · '+(s.source || s.trial));
      v.kinds.add(s.kind);
      v.brain ||= s.topics.includes('brain');
      v.search += ' '+fold([s.name,s.city,s.region,s.country,s.trial,s.source,s.kind].join(' '));
    }
    const sites = [...entries.values()].sort((a,b)=>a.name.localeCompare(b.name,'en'));
    options('region',sites.map(s=>s.country));
    const groups = {direct:['Provider page'],grant:['Grant recipient'],care:['Provider page','Treatment','Care & research'],program:['Pediatric program','Shared care'],
      trials:['Trial site'],research:['Trial network','Research lab','Care & research']};
    function drawSites() {
      const terms = tokens($('facility').value), country = $('region').value, group = $('category').value;
      const rows = sites.filter(s=>(!country || s.country===country) && matches(s.search,terms) &&
        (!group || (group==='brain' ? s.brain : groups[group].some(k=>s.kinds.has(k)))));
      const countries = new Set(rows.map(s=>s.country)).size;
      $('facilityTotal').textContent = count(rows.length)+' listings · '+countries+(countries===1?' country':' countries');
      $('facilities').replaceChildren(...rows.slice(0,limit).map(s=>{
        const li = el('li',null,'facility'), [[url,label],...extras] = s.links;
        li.append(link(s.name,url),el('small',[s.city,s.region,s.country].filter(Boolean).join(', ')),el('small',label));
        if(extras.length){
          const more=el('details',null,'note');
          more.append(el('summary',extras.length+' additional '+(extras.length===1?'source':'sources')));
          for (const [href,title] of extras) more.append(link(title,href,'extra'));
          li.append(more);
        }
        return li;
      }));
      if (!rows.length) $('facilities').append(el('li','No matching listings.','facility'));
      $('moreSites').hidden = rows.length<=limit;
    }
    for (const id of ['facility','region','category']) $(id).oninput = ()=>{limit=8;drawSites();};
    $('moreSites').onclick = ()=>{limit+=20;drawSites();};
    $('clearSites').onclick = ()=>{for (const id of ['facility','region','category']) $(id).value = ''; limit=8;drawSites();};
    drawSites();
  }
  async function start() {
    data = await load();
    const payload=JSON.stringify(data);
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload));
    const fingerprint=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
    if(!['b695e800686ba3d6c7521de2fd680e08b0967ab598c7498b343b6d5a245b3fb9',
         '901d0b89e0de6e6b426b031b1fe0c383986166dbbb38ebcd893e522007a38ce6'].includes(fingerprint)
         || !PublicationScreen.ready())throw Error('Unverified index');
    report = release(data);
    verified=true;
    for(const r of report.rows){
      r.note=Evidence.note(r,data.abstracts,report.corrections);
      r.studyGroup=Evidence.classify(r,r.note);
      r.markers=Evidence.markerSet(r,r.note);
    }
    evidenceSetup();
    $('noteMethod').textContent=count(report.rows.filter(r=>r.note).length)+' selected PubMed records have AI-assisted abstract notes. These are research reading aids without physician review. Notes are excluded when the cited record is missing, changed or flagged for correction.';
    for (const r of report.rows) r.search = fold([r.title,r.source,r.label,r.authors,r.nct,r.pmid,r.doi,
      r.therapies,r.conditions,r.investigators,r.countries,r.award,r.types,r.markers,
      Evidence.aliasesFor(r),r.note?.design,r.note?.endpoint,r.note?.terms,
      ...Enclave.terminology(r.mesh||[]).known.map(t=>t.label),...r.topics.map(name)].join(' '));
    $('snapshot').textContent = timestamp(report.updated);
    $('snapshot').dateTime = report.updated;
    const alert = report.diagnostics.filter(d=>!d.valid || d.state==='Over 24 hours old' || d.state==='Partial coverage');
    $('message').hidden = !alert.length;
    $('message').textContent = alert.map(d=>sources[d.key]+' · '+d.state).join(' / ');
    for(const [k,v] of Object.entries(scopeNames)) $('population').add(new Option(v,k));
    restoreSaved(); updateSaved(); restoreRoute(); tree(); channels(); methods(); personalize(); researchers(); library();
    for (const id of ['query','period','phase','status','country','population']) $(id).oninput = ()=>{limit=15;draw();};
    $('more').onclick = ()=>{limit+=15;draw();};
    $('reset').onclick = ()=>{$('population').value='';$('period').value='365';setTopic('all','all');};
    for (const id of Object.keys(pageNames)) $(id+'Tab').onclick = ()=>go(id);
    $('quality').onclick = ()=>go('method');
    $('mobileBrain').onclick = ()=>setTopic('brain','trials');
    $('back').onclick = $('return').onclick = ()=>go('feed');
    $('print').onclick = ()=>{if(printCheck())window.print();};
    $('csv').onclick = ()=>download('csv','text/csv;charset=utf-8','\ufeff'+Enclave.csv(picks()));
    $('ris').onclick = ()=>download('ris','application/x-research-info-systems',Enclave.ris(picks()));
    $('clear').onclick = ()=>{
      if (resetTimer) {
        clearTimeout(resetTimer);resetTimer=null;$('clear').textContent='Clear briefing';
        saved.clear();updateSaved();renderBrief();return;
      }
      $('clear').textContent='Confirm clear';
      resetTimer=setTimeout(()=>{resetTimer=null;$('clear').textContent='Clear briefing';},4000);
    };
    const layout = ()=>{
      $('topics').open=!compact.matches; $('directory').open=window.innerWidth>1100;
      $('query').placeholder = compact.matches ? 'Search records' : 'Search a diagnosis, drug, author or trial ID';
    };
    compact.addEventListener('change',layout);
    matchMedia('(max-width: 1100px)').addEventListener('change',layout);
    layout();
    addEventListener('popstate',()=>{restoreRoute();go('feed');openSharedPapers();});
    go('feed',false);
    openSharedPapers();
    document.dispatchEvent(new CustomEvent('enclave-index',{detail:report}));
    try { directory(); }
    catch { $('siteWarning').hidden=false; $('facilityTotal').textContent='Directory unavailable'; $('moreSites').hidden=true; }
  }
  start().catch(()=>{
    suspend();
    $('message').hidden=false;
    $('message').textContent='Unable to check the source index. Verify the snapshot, review history and device clock, then reload.';
    for (const p of Object.values(pageNames)) $(p).hidden=true;
    $('snapshot').textContent='Index unavailable';
  });
})();
