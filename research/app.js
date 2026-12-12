/* Public staging only. No account, backend SDK, telemetry or patient inputs. */
(() => {
  'use strict';
  const {audit, sources, fold, safeURL} = Enclave;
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
  const modes = {
    all:'All',trials:'Trials',papers:'Articles',preprints:'Preprints',funding:'Grants',news:'News',
    recruiting:'Recruiting',results:'Results posted',guidance:'Guidelines & reviews',
    industry:'Industry',advances:'Research advances',teams:'Care teams',caregivers:'Caregivers',regulatory:'Regulatory'
  };
  const pageNames = {feed:'workspace',brief:'briefing',method:'methods'};
  const storageKey = 'enclave.public.briefing.v1';
  let data, report, list, topic = 'all', mode = 'all', limit = 15, page = 'feed';
  let persistent = true, saved = new Set(), resetTimer;
  const name = id => id === 'all' ? 'All pediatric oncology' : report.topics.get(id).label;
  const isTopic = (r,k) => k==='all' || r.topics.includes(k);
  const isTrial = () => ['trials','recruiting','results'].includes(mode);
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
    const names = ['topics','latest','centers','sites','history',...Object.keys(sources)];
    const pairs = await Promise.all(names.map(async k=>{
      try {
        const res = await fetch(k==='history' ? 'history.json' : '../data/oncology/'+k+'.json',
          {cache:'no-cache',credentials:'omit',redirect:'error'});
        if (!res.ok) throw Error(k);
        return [k,await res.json()];
      } catch { return [k,null]; }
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
    // Legacy RSS does not implement the preview's review ledger.
    if (data.history.some(event=>event.action==='hold')) $('rss').hidden = true;
    $('rss').title = 'Existing feed, before preview checks';
    const terms = tokens($('query').value);
    const cutoff = new Date(Date.parse(report.asOf)-(Number($('period').value)-1)*86400000).toISOString().slice(0,10);
    const status = $('status').value, phase = $('phase').value, country = $('country').value;
    list = report.rows.filter(r=>isTopic(r,topic) && r.date>=cutoff &&
      (mode==='all' || r.channels.includes(mode)) && matches(r.search,terms) &&
      (!isTrial() || ((!status || r.status===status) && (!phase || r.phase?.includes(phase)) &&
        (!country || r.countries?.includes(country)))));
    const registryCount = list.filter(r=>r.nct).length;
    const split = isTrial() && list.length>registryCount ?
      ' · '+count(registryCount)+' registry, '+count(list.length-registryCount)+' other' : '';
    $('total').textContent = count(list.length)+' record'+(list.length===1?'':'s')+split+' · Newest first';
    $('entries').replaceChildren(...list.slice(0,limit).map(r=>card(r)));
    if (!list.length) $('entries').append(el('p','No matching records. Try a wider date range or reset filters.'));
    $('more').hidden = list.length<=limit;
  }
  function card(r,brief=false) {
    const a = el('article',null,'entry');
    const meta = el('div',null,'meta'), when = el('time',date(r.date));
    when.dateTime = r.date;
    meta.append(el('strong',r.label),when);
    const tag = r.topics.find(k=>report.topics.get(k).parent!==k) || r.topics[0];
    if (tag!=='general') meta.append(brief ? el('span',name(tag),'tag') :
      button(name(tag),()=>setTopic(tag,'all'),'tag'));
    const h = el('h3');
    h.append(link(r.title,r.url));
    a.append(meta,h);
    if (r.nct) a.append(el('p',[pretty(r.status),...r.phase.filter(v=>v!=='N/A'),r.age].join(' · '),'registry'));
    const id = r.nct || (r.pmid ? 'PMID '+r.pmid : r.award || r.preprint);
    const source = el('div',null,'byline');
    source.append(el('span',r.source));
    if (id) source.append(el('span',id));
    if (r.key==='news') source.append(el('span','Edited headline'));
    if (r.key==='preprints') source.append(el('span','Peer review unconfirmed'));
    a.append(source);
    const foot = el('div',null,'recordfoot'), details = el('details'), body = el('div',null,'detail');
    function fact(key,value) {
      if (value==null || value==='') return;
      const v = el('p');
      v.append(el('strong',key+'  '),String(value));
      body.append(v);
    }
    fact('Index',sources[r.key]);
    fact('Source snapshot',r.updated ? timestamp(r.updated) : 'No retrieval timestamp');
    fact('Topic matches',r.topics.map(name).join(' · '));
    if (r.nct) {
      fact('Conditions',r.conditions.join(', '));
      fact('Interventions listed',r.therapies.join(', '));
      fact('Countries',r.countries.join(', '));
      fact('Locations listed',r.sites);
      fact('Registry enrollment field',r.enroll);
      fact('First posted',date(r.first));
      if (r.results) body.append(link('Results posted '+date(r.results),r.url+'?tab=results'));
      body.append(el('p','Confirm recruitment, eligibility and enrollment details at the registry.'));
    }
    fact('Publication types',r.types?.join(', '));
    fact('Indexed authors',r.authors);
    fact('Investigators listed',r.investigators?.join(', '));
    if (r.doi && /^10\.\d{4,9}\/\S+$/.test(r.doi)) body.append(link('DOI '+r.doi,'https://doi.org/'+r.doi));
    body.append(el('p','Index fields match the saved source record. No clinical verification.'));
    const hist = data.history.filter(h=>h.url.replace(/\/$/,'')===r.url.replace(/\/$/,''));
    for (const item of hist) body.append(el('p',item.date+' · '+pretty(item.action)+' · '+item.reason));
    body.append(link('Open original record ↗',r.url));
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
  function download(ext,type,content) {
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
      ['Enrollment field',r=>r.enroll],['Locations listed',r=>r.sites],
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
  function renderBrief() {
    const rows = picks(), missing = saved.size-rows.length;
    $('briefMeta').textContent = (rows.length ? count(rows.length)+' saved · ' : 'Use “Add to briefing” on a record. ')+
      (persistent ? 'Public links saved in this browser.' : 'Storage unavailable. Selections last until you close or reload this page.')+
      (missing ? ' '+missing+' unavailable or held for review. These are excluded from exports.' : '');
    $('actions').hidden = !saved.size;
    for (const id of ['print','csv','ris']) $(id).hidden = !rows.length;
    compare(rows);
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
      for (const val of [sources[s.key],s.updated?.replace('T',' ').replace('Z','') || 'Unavailable',count(s.count),s.state]) tr.append(el('td',val));
      $('sourceTable').append(tr);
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
  function directory() {
    const entries = new Map();
    let limit = 8;
    const grants = (data.grants?.items || []).filter(g=>g.org && g.country).map(g=>({
      name:g.org,city:g.city,country:g.country,kind:'Grant recipient',source:'NIH RePORTER',url:g.url,topics:g.topics
    }));
    const dirSources = [data.centers,data.sites];
    const records = [...dirSources.flatMap(d=>Array.isArray(d?.items)?d.items:[]),...grants];
    $('siteWarning').hidden = dirSources.every(d=>Array.isArray(d?.items)) && !!data.grants;
    for (const s of records) {
      const url = s.url || (/^NCT\d{8}$/.test(s.trial)?'https://clinicaltrials.gov/study/'+s.trial:'');
      if (!s.name || !s.country || !s.kind || !safeURL(url) || !Array.isArray(s.topics)) continue;
      const alias = fold(s.name).replace(/^the /,'').replace(/\bsaint\b/g,'st').replace(/^childrens hospital boston$/,'boston childrens hospital');
      const key = [alias,fold(s.city),fold(s.country)].join('|');
      if (!entries.has(key)) entries.set(key,{...s,links:new Map(),kinds:new Set(),search:'',brain:false});
      const v = entries.get(key);
      v.links.set(url,s.kind+' · '+(s.source || s.trial));
      v.kinds.add(s.kind);
      v.brain ||= s.topics.includes('brain');
      v.search += ' '+fold([s.name,s.city,s.region,s.country,s.trial,s.source,s.kind].join(' '));
    }
    const sites = [...entries.values()].sort((a,b)=>a.name.localeCompare(b.name,'en'));
    options('region',sites.map(s=>s.country));
    const groups = {care:['Treatment','Care & research'],program:['Pediatric program','Shared care'],
      trials:['Trial site'],research:['Trial network','Research lab','Grant recipient','Care & research']};
    function drawSites() {
      const terms = tokens($('facility').value), country = $('region').value, group = $('category').value;
      const rows = sites.filter(s=>(!country || s.country===country) && matches(s.search,terms) &&
        (!group || (group==='brain' ? s.brain : groups[group].some(k=>s.kinds.has(k)))));
      const countries = new Set(rows.map(s=>s.country)).size;
      $('facilityTotal').textContent = count(rows.length)+' listings · '+countries+(countries===1?' country':' countries');
      $('facilities').replaceChildren(...rows.slice(0,limit).map(s=>{
        const li = el('li',null,'facility'), [[url,label],...extras] = s.links;
        li.append(link(s.name,url),el('small',[s.city,s.region,s.country].filter(Boolean).join(', ')),el('small',label));
        for (const [href,title] of extras) li.append(link(title,href,'extra'));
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
    report = audit(data);
    for (const r of report.rows) r.search = fold([r.title,r.source,r.label,r.authors,r.nct,r.pmid,r.doi,
      r.therapies,r.conditions,r.investigators,r.countries,r.award,...r.topics.map(name)].join(' '));
    $('snapshot').textContent = timestamp(report.updated);
    $('snapshot').dateTime = report.updated;
    const alert = report.diagnostics.filter(d=>!d.valid || d.state==='Over 24 hours old');
    $('message').hidden = !alert.length;
    $('message').textContent = alert.map(d=>sources[d.key]+' · '+d.state).join(' / ');
    restoreSaved(); updateSaved(); restoreRoute(); tree(); channels(); methods();
    for (const id of ['query','period','phase','status','country']) $(id).oninput = ()=>{limit=15;draw();};
    $('more').onclick = ()=>{limit+=15;draw();};
    $('reset').onclick = ()=>{$('period').value='365';setTopic('all','all');};
    for (const id of Object.keys(pageNames)) $(id+'Tab').onclick = ()=>go(id);
    $('quality').onclick = ()=>go('method');
    $('mobileBrain').onclick = ()=>setTopic('brain','trials');
    $('back').onclick = $('return').onclick = ()=>go('feed');
    $('print').onclick = ()=>window.print();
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
    addEventListener('popstate',()=>{restoreRoute();go('feed');});
    go('feed',false);
    try { directory(); }
    catch { $('siteWarning').hidden=false; $('facilityTotal').textContent='Directory unavailable'; $('moreSites').hidden=true; }
  }
  start().catch(()=>{
    $('message').hidden=false;
    $('message').textContent='Unable to check the source index. Verify the snapshot, review history and device clock, then reload.';
    for (const p of Object.values(pageNames)) $(p).hidden=true;
    $('snapshot').textContent='Index unavailable';
  });
})();
