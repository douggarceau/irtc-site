/* Shared offline and browser metadata checks. This module never fetches or publishes. */
'use strict';
const Enclave = (() => {
  // A small, versioned subset of NLM's 2026 descriptors. An indexing term
  // by itself cannot identify a participant population or validate a diagnosis.
  const headings = new Map(Object.entries({
    D002648:'Child',D002675:'Child, Preschool',D007223:'Infant',D000293:'Adolescent',
    D055815:'Young Adult',D000328:'Adult',D006801:'Humans',D000818:'Animals',
    D009369:'Neoplasms',D001932:'Brain Neoplasms',D008527:'Medulloblastoma',D005910:'Glioma'
  }));
  function terminology(ids){
    if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!/^D\d{6,9}$/.test(id)))throw Error('Malformed MeSH identifier');
    const known=[...new Set(ids)].filter(id=>headings.has(id)).map(id=>({
      id,label:headings.get(id),url:'https://meshb.nlm.nih.gov/record/ui?ui='+id
    }));
    return {known,unmapped:new Set(ids).size-known.length};
  }
  const sources = {
    pubs: 'PubMed', trials: 'ClinicalTrials.gov', preprints: 'Europe PMC',
    grants: 'NIH RePORTER', news: 'Selected announcements'
  };
  const labels = {
    paper:'Journal article', preprint:'Preprint', grant:'Research award', posted:'New trial',
    results:'Results posted', update:'Registry update', status:'Status change', clinical:'Clinical study',
    advances:'Research news', regulatory:'Regulatory update', teams:'Care teams',
    caregivers:'Caregivers', industry:'Industry news'
  };
  const kinds = {
    pubs:['paper'], trials:['posted','results','status','update'], preprints:['preprint'],
    grants:['grant'], news:['clinical','advances','regulatory','teams','caregivers','industry']
  };
  const trialStatuses = new Set(['RECRUITING','ACTIVE_NOT_RECRUITING','NOT_YET_RECRUITING',
    'ENROLLING_BY_INVITATION','COMPLETED','TERMINATED','WITHDRAWN','SUSPENDED','NO_LONGER_AVAILABLE',
    'AVAILABLE','TEMPORARILY_NOT_AVAILABLE','APPROVED_FOR_MARKETING','WITHHELD','UNKNOWN']);
  const text = s => typeof s === 'string' && s.trim().length > 0 && !/[\u0000-\u001f\u007f]/.test(s);
  const strings = a => Array.isArray(a) && a.every(text);
  const day = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
  const stamp = s => typeof s === 'string' && day(s.slice(0,10)) &&
    /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?Z$/.test(s);
  const fold = s => String(s || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function safeURL(s) {
    if (!text(s) || !/^https:\/\/[a-z0-9.-]+\//i.test(s) || /[\\\s]/.test(s)) return false;
    try {
      const u = new URL(s);
      return !u.username && !u.password && !u.port && u.hostname.includes('.');
    } catch { return false; }
  }
  function childLimit(age) {
    const m = /^(\d+(?:\.\d+)?) (year|month|week|day|hour|minute)s?$/i.exec(age);
    const scales = {year:1,month:12,week:52,day:365,hour:8760,minute:525600};
    return !!m && Number(m[1]) < 18 * scales[m[2].toLowerCase()];
  }
  function ambiguous(title) {
    const stripped = title.replace(/\bchild[\s‐-―-]+(?:turcotte[\s‐-―-]+)?pugh\b/gi,'');
    return stripped !== title && !/\b(?:pa?ediatric\w*|child(?:ren|hood)?|infants?|adolescents?|neonates?)\b/i.test(stripped);
  }
  const warning = /^(?:withdrawn|retracted|correction|corrigendum|erratum|retraction|(?:editorial )?expression of concern)(?:$|[\s:–—-])/i;
  function recordURL(key,s) {
    if (key === 'pubs') return typeof s.pmid==='string' && /^\d+$/.test(s.pmid) ? 'https://pubmed.ncbi.nlm.nih.gov/'+s.pmid+'/' : '';
    if (key === 'trials') return /^NCT\d{8}$/.test(s.nct) ? 'https://clinicaltrials.gov/study/'+s.nct : '';
    if (key === 'grants' && (!/^\d+$/.test(s.appl) || s.url !== 'https://reporter.nih.gov/project-details/'+s.appl)) return '';
    if (key === 'preprints') {
      if (!/^PPR\d+$/.test(s.id)) return '';
      const url = s.doi ? 'https://doi.org/'+s.doi : 'https://europepmc.org/article/PPR/'+s.id;
      if (s.url !== url || (s.doi && !/^10\.\d{4,9}\/\S+$/.test(s.doi))) return '';
    }
    return safeURL(s.url) ? s.url : '';
  }
  function checkTrial(s,n,asOf) {
    const event = s.events?.[0];
    const years = t => {
      const m=/^(\d+(?:\.\d+)?) (year|month|week|day|hour|minute)s?$/i.exec(t);
      return m ? Number(m[1])/({year:1,month:12,week:52,day:365,hour:8760,minute:525600})[m[2].toLowerCase()] : NaN;
    };
    const lo=years(s.minAge),hi=years(s.maxAge);
    const range = childLimit(s.maxAge) ? (!s.minAge || lo<=hi) :
      (s.cohort==='mixed' && lo<18 && hi>=18) || (s.cohort==='aya' && lo<=hi && hi>=18 && hi<=39) ||
      (s.cohort==='survivorship' && lo>=18 && lo<=hi);
    if (s.nct !== n.trial || !range || !trialStatuses.has(s.status) ||
        !day(s.firstPosted) || s.firstPosted > n.date || !day(s.lastUpdate) || s.lastUpdate > asOf ||
        (s.results && (!day(s.results) || s.results < s.firstPosted || s.results > asOf)) ||
        ![s.phase,s.conditions,s.countries,s.therapies].every(strings) ||
        (s.enroll != null && (!Number.isSafeInteger(s.enroll) || s.enroll < 0)) ||
        !Number.isSafeInteger(s.nsites) || s.nsites < 0 || (s.minAge && !text(s.minAge)) ||
        n.first !== s.firstPosted || n.results !== s.results ||
        (s.status === 'RECRUITING') !== n.channels.includes('recruiting') ||
        event?.date !== n.date || event?.kind !== n.kind) return false;
    if (n.kind === 'posted') return s.firstPosted === n.date;
    if (n.kind === 'results') return s.results === n.date;
    if (n.kind === 'status') return event.after === s.status && trialStatuses.has(event.before) &&
      event.before !== event.after && s.lastUpdate === n.date;
    return n.date === s.lastUpdate;
  }
  function ledger(entries,asOf) {
    if (!Array.isArray(entries)) throw Error('Missing review history');
    const last = new Map();
    for (const e of entries) {
      const key = e?.url?.replace(/\/$/,'');
      const prev = last.get(key);
      if (!safeURL(e?.url) || !day(e.date) || e.date > asOf || !text(e.reason) ||
          e.version !== (prev?.version || 0)+1 || (prev && prev.date > e.date) ||
          !['hold','corrected','reinstated'].includes(e.action) ||
          (e.action !== 'hold' && (prev?.action !== 'hold' || !safeURL(e.evidence)))) {
        throw Error('Invalid review history');
      }
      last.set(key,e);
    }
    return last;
  }
  function audit(data, now = Date.now()) {
    const index = data.latest;
    if (!stamp(index?.updated) || Date.parse(index.updated) > now + 300000 ||
        !Array.isArray(index.items) || !index.items.length || !Array.isArray(data.topics) ||
        !data.topics.length) throw Error('Invalid index or clock');
    const asOf = index.updated.slice(0,10);
    const cutoff = new Date(Date.parse(asOf)-364*86400000).toISOString().slice(0,10);
    const history = ledger(data.history,asOf);
    const topics = new Map();
    for (const t of data.topics) {
      for (const v of [t,...t.children]) {
        if (!/^[a-z][a-z0-9-]*$/.test(v.id) || !text(v.label) || topics.has(v.id)) throw Error('Invalid topics');
        topics.set(v.id,{label:v.label,parent:t.id});
      }
    }
    const lookup = {}, diagnostics = [], held = {}, rows = [], seen = new Set(), ids = new Set();
    for (const key of Object.keys(sources)) {
      const doc = data[key], map = new Map();
      const valid = Array.isArray(doc?.items) && (key === 'news' ||
        (stamp(doc.updated) && doc.updated === index.sources?.[key] &&
         doc.items.length === doc.total && Date.parse(doc.updated) <= Date.parse(index.updated)));
      if (valid) for (const item of doc.items) {
        if (!item || typeof item !== 'object') continue;
        const url = recordURL(key,item);
        if (url) map.set(url,map.has(url) ? null : item);
      }
      const updated = valid && key !== 'news' ? doc.updated : null;
      const state = !valid ? 'Unavailable or out of sync' : key === 'news' ? 'Curated' :
        now-Date.parse(updated) > 86400000 ? 'Over 24 hours old' : 'Snapshot loaded';
      diagnostics.push({key,updated,state,valid,count:0});
      lookup[key] = map;
    }
    function inspect(n) {
      if (!n || !text(n.title) || !text(n.source) || !safeURL(n.url) || !strings(n.channels) ||
          !strings(n.topics) || !n.topics.length || !day(n.date) || n.date > asOf || n.date < cutoff ||
          !n.topics.every(k=>topics.has(k) && n.topics.includes(topics.get(k).parent))) return 'Invalid metadata';
      const key = Object.keys(kinds).find(k=>kinds[k].includes(n.kind));
      const s = lookup[key]?.get(n.url);
      if (!s || n.title !== s.title || JSON.stringify(n.topics) !== JSON.stringify(s.topics) ||
          (key === 'news' && n.kind !== s.kind) ||
          (key !== 'trials' && n.date !== (key === 'grants' ? s.notice : s.date)) ||
          n.source !== ({pubs:s.journal,trials:s.sponsor,grants:s.org,news:s.source,preprints:s.server})[key])
        return 'Missing or conflicting source record';
      if (history.get(n.url.replace(/\/$/,''))?.action === 'hold') return 'Open review';
      if (key !== 'trials' && (n.channels.includes('recruiting') || n.channels.includes('results') || n.trial))
        return 'Conflicting registry labels';
      if (key === 'trials' && (!n.channels.includes('trials') || (s.events?.some(e=>e.kind==='results') ?? false)!==n.channels.includes('results')))
        return 'Conflicting registry labels';
      if ((key==='news')!==n.channels.includes('news') || (key==='pubs')!==n.channels.includes('papers') ||
          (key==='preprints')!==n.channels.includes('preprints') || (key==='grants')!==n.channels.includes('funding'))
        return 'Conflicting source labels';
      if (warning.test(n.title)) return 'Possible withdrawal or correction';
      if (ambiguous(n.title)) return 'Child-Pugh without pediatric wording in title';
      if (key === 'trials' && !checkTrial(s,n,asOf)) return 'Conflicting trial fields';
      if (key === 'pubs' && (!strings(s.types) || (s.authors && !text(s.authors)))) return 'Invalid publication';
      if (key === 'grants' && !strings(s.pis)) return 'Invalid grant';
      const doi = ['pubs','preprints'].includes(key) && text(s.doi) ? s.doi.toLowerCase() : '';
      const canonical = n.url.replace(/\/$/,'');
      if (seen.has(canonical) || (doi && ids.has(doi))) return 'Duplicate identifier';
      seen.add(canonical);
      if (doi) ids.add(doi);
      const info = diagnostics.find(x=>x.key===key);
      info.count++;
      // Project known fields only. Never surface free-text summaries or infer clinical findings.
      const row = {key,title:n.title,source:n.source,date:n.date,url:n.url,topics:n.topics,
        kind:n.kind,label:labels[n.kind],updated:info.updated,doi,channels:n.channels};
      if (key === 'trials') Object.assign(row,{nct:s.nct,status:s.status,phase:s.phase,countries:s.countries,
        conditions:s.conditions,therapies:s.therapies,age:s.minAge ? s.minAge+' – '+s.maxAge : 'Up to '+s.maxAge,
        first:s.firstPosted,results:s.results,sites:s.nsites,enroll:s.enroll});
      if (key === 'pubs') Object.assign(row,{pmid:s.pmid,authors:s.authors,types:s.types});
      if (key === 'grants') Object.assign(row,{investigators:s.pis,award:s.num});
      if (key === 'preprints') row.preprint = s.id;
      rows.push(row);
    }
    for (const n of index.items) {
      const why = inspect(n);
      if (why) held[why] = (held[why] || 0)+1;
    }
    rows.sort((a,b)=>b.date.localeCompare(a.date));
    return {asOf,updated:index.updated,checked:index.items.length,held,rows,diagnostics,topics};
  }
  function release(data,now=Date.now()){
    const index=data.latest;
    if(index?.schema!==2 || !stamp(index.updated) || Date.parse(index.updated)>now+300000 ||
        !Array.isArray(index.items) || !Array.isArray(data.topics) ||
        !Array.isArray(index.history) || JSON.stringify(index.history)!==JSON.stringify(data.history))
      throw Error('Missing release or stale review history');
    const asOf=index.updated.slice(0,10);
    const holds=ledger(data.history,asOf),topics=new Map();
    for(const t of data.topics) for(const v of [t,...t.children]) topics.set(v.id,{parent:t.id,label:v.label});
    const seen=new Set(),trialRows=new Map(),awardURLs=new Set();
    for(const row of index.items){
      const key=row.url?.replace(/\/$/,'');
      if(!safeURL(row.url) || seen.has(key) || holds.get(key)?.action==='hold' ||
         !/^[0-9a-f]{64}$/.test(row.evidence) || !text(row.level) || !text(row.limit) ||
         !text(row.title) || !Object.hasOwn(sources,row.key) || row.updated!==index.updated ||
         (row.key==='news' ? row.population!=='announcement' :
            !['pediatric','mixed','aya','survivorship','preclinical'].includes(row.population)) ||
         !day(row.date) || !row.topics.every(t=>topics.has(t)) || !strings(row.channels) || 'summary' in row)
        throw Error('Invalid or withheld public row');
      if(row.key==='trials'){
        if(recordURL('trials',row)!==row.url || !day(row.registryUpdated) || !trialStatuses.has(row.status))
          throw Error('Invalid public trial');
        trialRows.set(row.nct,row.registryUpdated);
      }
      if(row.key==='grants')awardURLs.add(row.url);
      seen.add(key);
    }
    if(!Array.isArray(index.locations)||!Array.isArray(index.grants)||
       index.locations.some(s=>!trialRows.has(s.trial)||trialRows.get(s.trial)!==s.date||
         s.kind!=='Trial site'||!text(s.name)||!text(s.country)||s.url!==undefined)||
       index.grants.some(g=>!awardURLs.has(g.url)||!text(g.org)||!text(g.country)))
      throw Error('Unbound public directory');
    if(index.items.length+Object.values(index.held).reduce((a,b)=>a+b,0)!==index.checked)
      throw Error('Invalid public totals');
    const diagnostics=index.diagnostics.map(s=>({...s,state:now-Date.parse(s.updated)>86400000?'Over 24 hours old':s.state}));
    return {...index,asOf,topics,diagnostics,rows:index.items};
  }
  function csv(rows) {
    const field = v => {
      let s = String(v ?? '').replace(/[\r\n\t]/g,' ');
      if (/^\s*[=+@-]/.test(s)) s = "'"+s;
      return '"'+s.replace(/"/g,'""')+'"';
    };
    const table = [['Date','Type','Title','Source','URL','DOI','Registry ID','Registry status','Source snapshot (UTC)','Population or setting','Evidence','Limitations','Source SHA-256','Enrollment basis'],
      ...rows.map(r=>[r.date,r.label,r.title,r.source,r.url,r.doi,r.nct,r.status,r.updated,r.population,r.level,r.limit,r.evidence,r.enrollmentType])];
    return table.map(line=>line.map(field).join(',')).join('\r\n')+'\r\n';
  }
  function ris(rows) {
    return rows.map(r=>[['TY',r.key==='pubs'?'JOUR':r.key==='preprints'?'UNPB':'ELEC'],['TI',r.title],
      [r.key==='pubs'?'JO':'PB',r.source],['DA',r.date.replaceAll('-','/')],['DO',r.doi],
      ['AN',r.nct||r.pmid||r.preprint||r.award],['UR',r.url],['N1',[r.level,r.population,r.limit,r.updated,r.evidence].filter(Boolean).join(' | ')],['ER','']]
      .filter(([k,v])=>v || k==='ER').map(([k,v])=>k+'  - '+String(v).replace(/[\r\n]/g,' ')).join('\r\n')+'\r\n').join('\r\n');
  }
  return {sources,labels,fold,safeURL,audit,release,csv,ris,childLimit,ambiguous,ledger,terminology};
})();
if (typeof module !== 'undefined') module.exports = Enclave;
