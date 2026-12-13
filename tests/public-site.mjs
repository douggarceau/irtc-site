// Exercise the packaged site and the public HTTPS route with a clean browser profile.
// Uses Chrome's local pipe. No debugging port, credentials, or outside test packages.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync,mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {StringDecoder} from 'node:string_decoder';

const live=process.argv.includes('--live');
const base=live?'https://douggarceau.com/enclave/':'http://127.0.0.1:8132/enclave/';
const dir=live?'live':'candidate';
mkdirSync(dir,{recursive:true});
const profile=mkdtempSync(join(tmpdir(),'public-browser-'));
const binary=process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':
  process.platform==='win32'?join(process.env.ProgramFiles,'Google','Chrome','Application','chrome.exe'):'google-chrome';
const installOnly=process.argv.includes('--desktop');
const chrome=spawn(binary,[...(installOnly?[]:['--headless']),'--disable-gpu','--disable-background-networking',
  '--no-first-run','--hide-scrollbars','--user-data-dir='+profile,'--remote-debugging-pipe'],
  {stdio:['ignore','ignore','inherit','pipe','pipe']});
const pending=new Map(), decoder=new StringDecoder('utf8'),errors=[];
let seq=0,buf='',attempts=0;
chrome.stdio[4].on('data',chunk=>{
  buf+=decoder.write(chunk);
  while(buf.includes('\0')){
    const pos=buf.indexOf('\0'),msg=JSON.parse(buf.slice(0,pos));buf=buf.slice(pos+1);
    if(msg.method==='Fetch.requestPaused') {
      const requestId=msg.params.requestId;
      if(++attempts===1) send('Fetch.failRequest',{requestId,errorReason:'ConnectionReset'},msg.sessionId);
      else send('Fetch.continueRequest',{requestId},msg.sessionId);
    }
    if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.text);
    const r=pending.get(msg.id);
    if(r){pending.delete(msg.id);clearTimeout(r.timer);if(msg.error)r.reject(Error(msg.error.message));else r.resolve(msg.result);}
  }
});
function send(method,params={},sessionId){
  return new Promise((resolve,reject)=>{
    const id=++seq;
    const timer=setTimeout(()=>reject(Error('Timeout '+method)),35000);
    pending.set(id,{resolve,reject,timer});
    chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
}

async function evidenceChecks(){
  const id=k=>document.getElementById(k),q=s=>document.querySelector(s);
  const check=(value,label)=>{if(!value)throw Error(label+' at '+innerWidth);};
  const change=(key,value)=>{id(key).value=value;id(key).dispatchEvent(new Event('input',{bubbles:true}));};
  check(document.querySelectorAll('[id]').length===new Set([...document.querySelectorAll('[id]')].map(n=>n.id)).size,'Duplicate controls');
  check(Number(q('#notesLens b').textContent)===24,'Source-bound notes');
  id('atrtFocus').click();
  check(id('heading').textContent==='AT/RT' && id('entries').children.length===7,'AT/RT publications');
  check(id('entries').textContent.includes('Diagnostic mimic'),'Mimic flag');
  id('comparePapers').click();
  check(!id('paperPanel').hidden && id('paperPanel').textContent.includes('2 and 4 years') &&
    q('#paperPanel a').href.startsWith('https://pubmed.ncbi.nlm.nih.gov/'),'Compare report');
  check(q('#paperPanel .comparisonTools a').href.endsWith('?topic=atrt&view=papers#compare=43058536,42453193') && q('#paperPanel .readingQuestion').textContent.includes('metastatic status'),'Study link and question');
  check(id('paperPanel').scrollWidth<=id('paperPanel').clientWidth+1,'Comparison overflow');
  check(document.documentElement.scrollWidth<=innerWidth+1,'Overview overflow');
  const original=URL.createObjectURL;
  let file;
  URL.createObjectURL=blob=>{file=blob;return original.call(URL,blob);};
  const download=new Promise(resolve=>{
    const onClick=event=>{
      if(!event.target.download)return;
      event.preventDefault();document.removeEventListener('click',onClick);
      file.text().then(resolve);
    };
    document.addEventListener('click',onClick);
  });
  q('#paperPanel .comparisonBody button').click();
  const csv=await download;URL.createObjectURL=original;
  check(csv.includes('42453193') && csv.includes('43058536') && csv.includes('Limitations'),'Study export');
  const audit=q('#paperPanel .comparisonReview');
  audit.open=true;
  check(audit.querySelectorAll('li').length===4 && audit.textContent.includes('2 of 2'),'Comparison review');
  URL.createObjectURL=blob=>{file=blob;return original.call(URL,blob);};
  document.addEventListener('click',function stop(e){
    if(e.target.download){e.preventDefault();document.removeEventListener('click',stop);}
  });
  q('#paperPanel .pairRis').click();
  const pair=await file.text();URL.createObjectURL=original;
  check(pair.split('TY  - JOUR').length===3 && pair.includes('AN  - 43058536') && pair.includes('AN  - 42453193'),'Two citation RIS');
  change('marker','SMARCB1');
  check(id('entries').children.length===1 && id('entries').textContent.includes('42196881'),'Molecular filter');
  change('marker','');change('studyType','mimic');
  check(id('entries').children.length===1 && id('entries').textContent.includes('42819555'),'Mimic filter');
  id('reset').click();change('query','43058536 OR 42453193');
  check(id('entries').children.length===2,'PMID query');
  check(!id('databaseLinks').textContent.includes('43058536') && !q('#databaseLinks a').href.includes('43058536'),'Local query only');
  for(const b of document.querySelectorAll('#entries .recordfoot > button'))b.click();
  id('briefTab').click();
  check(!id('savedPapers').hidden && id('savedPapers').textContent.includes('2 and 4 years'),'Saved comparison');
  id('clear').click();id('clear').click();id('back').click();id('reset').click();
  id('saveBaseline').click();check(!id('forgetBaseline').hidden && id('changesOnly').disabled,'Remember current snapshot');
  id('forgetBaseline').click();check(id('changesOnly').hidden,'Remove baseline');
  id('notesLens').click();check(q('#entries .studyNote')?.open,'Reading notes');
  id('postedLens').click();check(q('#entries .resultsLink')?.href.endsWith('?tab=results'),'Trial results');
  id('reset').click();id('atrtFocus').click();id('comparePapers').click();
  id('paperPanel').scrollIntoView({block:'start'});
  return 'PASS evidence search, study comparisons, recovery and exports';
}

async function checkSite(){
  const q=s=>document.querySelector(s), id=s=>document.getElementById(s);
  function check(ok,msg){if(!ok)throw Error(msg+' at '+innerWidth);}
  function change(k,v){id(k).value=v;id(k).dispatchEvent(new Event('input',{bubbles:true}));}
  function size(){check(document.documentElement.scrollWidth<=innerWidth+1,'Page overflow');}
  const first=s=>q('#entries '+s);
  check(document.querySelector('link[rel=canonical]')?.href==='https://douggarceau.com/enclave/','Canonical');
  check(!q('iframe,form')&&q('footer a').pathname==='/','Navigation');
  check([...document.fonts].filter(f=>f.status==='loaded').length>=3,'Font assets');
  const facilities=id('facilityTotal').textContent;
  const topics=[...document.querySelectorAll('#tree [data-topic]')];
  check(topics[1].dataset.topic==='brain' && topics.length>60,'Topic list');
  check(facilities.includes('countries')&&id('siteWarning').hidden,'Directory');
  size();
  id('directory').open=true;
  change('facility','Boston');
  check(id('facilities').textContent.includes('Boston'),'Boston search');
  id('clearSites').click();change('category','direct');
  check(id('facilities').children.length>=3 && q('#facilities a').protocol==='https:','Provider links');
  id('clearSites').click();id('guide').open=true;change('refQuery','atrt');
  check(q('#refList a')?.href.includes('child-cns-atrt'),'NCI reference');
  id('guide').open=false;
  change('query','medulloblastoma');
  check(first('article')&&first('article a').href.startsWith('https://'),'Search');
  const count=id('total').textContent;
  change('query','zzzzzzzzzzzz');check(!first('article'),'Empty search');
  id('reset').click();
  for(const b of topics){
    b.click();
    check(b.getAttribute('aria-pressed')==='true' && id('rss').pathname==='/enclave/feeds/'+b.dataset.topic+'.xml','Topic '+b.dataset.topic);
  }
  id('reset').click();q('[data-topic="atrt"]').click();
  check(id('heading').textContent==='AT/RT' && first('article'),'Child topic');
  id('reset').click();
  const jump=innerWidth<=780?id('mobileBrain'):q('#tree .shortcut');
  check(jump.offsetWidth>0,'Trial navigation');jump.click();
  check(id('heading').textContent.includes('Neuro')&&!id('trialOptions').hidden,'Trial listing');
  check(id('rss').href.endsWith('/enclave/feeds/brain-trials.xml'),'Trial feed');
  change('status','RECRUITING');
  check(first('.registry')?.textContent.startsWith('Recruiting'),'Recruiting filter');
  const url=first('article a').href;
  check(url.startsWith('https://clinicaltrials.gov/study/NCT'),'ClinicalTrials.gov link');
  check([...document.querySelectorAll('a[target="_blank"]')].every(a=>a.rel.includes('noopener')&&a.rel.includes('noreferrer')&&a.protocol==='https:'),'Source link safeguards');
  const files={},real=URL.createObjectURL.bind(URL);
  URL.createObjectURL=b=>{const u=real(b);files[u]=b;return u;};
  const downloads={};
  document.addEventListener('click',e=>{
    if(e.target.download){e.preventDefault();downloads[e.target.download.split('.').pop()]=files[e.target.href];}
  });
  first('details').open=true;first('.challenge').click();
  first('.recordfoot > button').click();document.querySelectorAll('#entries .recordfoot > button')[1].click();
  id('briefTab').click();
  check(!id('compare').hidden && document.querySelectorAll('#comparison thead a').length===2,'Trial comparison');
  size();
  for(const k of ['csv','ris','email'])id(k).click();
  let printed=false;window.print=()=>printed=true;id('print').click();check(printed,'Print button');
  const sizes={};
  for(const [ext,needle] of Object.entries({csv:url,ris:'UR  - '+url,eml:'X-Unsent: 1',txt:'Local file only'})){
    check(downloads[ext]&&(await downloads[ext].text()).includes(needle),'Export '+ext);
    sizes[ext]=downloads[ext].size;
  }
  id('methodTab').click();check(id('sourceTable').children.length===5 && id('holdout').textContent.includes('PubMed'),'Source checks');
  size();id('return').click();id('briefTab').click();size();
  return {width:innerWidth,facilities,topics:topics.length-1,search:count,sizes,registry:url};
}
const profiles=[
  [1440,1000,'windows','Win32','Windows NT 10.0; Win64; x64'],
  [390,844,'ios','iPhone','iPhone; CPU iPhone OS 18_0 like Mac OS X'],
  [320,730,'android','Linux armv8l','Linux; Android 14; Mobile'],
  [820,1180,'ios','MacIntel','Macintosh; Intel Mac OS X 10_15_7',true],
  [1280,900,'mac','MacIntel','Macintosh; Intel Mac OS X 14_6'],
  [912,1280,'android','Linux armv8l','Linux; Android 14',true]
];
async function until(run,expression,label) {
  for(let i=0;i<120;i++){
    try {if(await run(expression))return;} catch(error) {if(i===119)throw error;}
    await wait(200);
  }
  throw Error('Timeout waiting for '+label+' '+await run('[document.querySelector("#offlineInfo")?.textContent,document.querySelector("#updateInfo")?.textContent,document.querySelector("#snapshot")?.textContent]'));
}
async function checkApp(platform) {
  const id=k=>document.getElementById(k);
  function check(ok,msg){if (!ok)throw Error(msg+' at '+innerWidth);}
  check(isSecureContext && navigator.serviceWorker.controller.scriptURL===location.origin+'/enclave/sw.js','scope');
  check(id('downloadApp').offsetWidth>120 && id('installLabel').textContent==='Download the App','Install action');
  check(id('snapshot').dateTime && id('connection').textContent==='Offline ready','Release timestamp');
  check(id('copyright').parentNode.lastElementChild===id('copyright') && id('copyrightYear').textContent.startsWith('2026'),'Copyright');
  check(id('copyright').querySelector('a').href==='mailto:doug@islandnewsmedia.com','Contact link');
  check(id('privacy').parentNode.tagName==='FOOTER' && getComputedStyle(id('privacy')).fontStyle==='italic','Footer');
  id('appSettings').click();
  check(id('appDialog').open && id('device').value===platform,'device detection '+platform+' got '+id('device').value);
  check(id('steps').children.length>1 && id('appDialog').scrollWidth<=id('appDialog').clientWidth+1,'manual instructions');
  check(!localStorage.getItem('enclave.public.alerts.v1'),'Notifications require opt-in');
  id('closeApp').click();
  for (const topic of ['brain','atrt']) {
    id('addCategory').value=topic;
    id('addCategory').dispatchEvent(new Event('change'));
  }
  check(id('myTopics').children.length===2,'Save category');
  const keys=(await caches.keys()).filter(k=>k.startsWith('enclave-public-v1-'));
  check(keys.length===1,'Only one public release');
  const urls=(await (await caches.open(keys[0])).keys()).map(request=>request.url);
  check(urls.length===25 && urls.some(u=>u.endsWith('/screen.js')) && urls.some(u=>u.endsWith('/abstracts.json')) && urls.some(u=>u.endsWith('/evidence.js')) && urls.every(u=>u.startsWith(location.origin+'/enclave/') && !u.includes('?')),'Offline files');
  check(urls.some(u=>u.endsWith('/data/oncology/latest.json')),'Public index missing');
  return keys[0];
}
async function updates(run,oldKey) {
  const path='public/enclave/sw.js',original=readFileSync(path,'utf8');
  const upgrade=original.replace(/const VERSION = '[a-f0-9]+';/,"const VERSION = 'upgrade-probe';");
  assert.notEqual(upgrade,original);
  const before=await run('performance.timeOrigin');
  const index='public/enclave/index.html',html=readFileSync(index,'utf8');
  const check="document.getElementById('checkApp').click()";
  try {
    // Make a broken release, then a valid release, on the ephemeral HTTP server only.
    await wait(1200);
    writeFileSync(path,upgrade.replace('"index.html": "', '"index.html": "broken-'));
    await run(check);
    await until(run,"document.querySelector('#updateInfo')?.textContent.includes('interrupted')",'bad release rejection');
    assert.equal(await run('performance.timeOrigin'),before);
    assert.deepEqual(await run('caches.keys()'),[oldKey]);
    await wait(1200);
    writeFileSync(path,upgrade);
    await run("dispatchEvent(new Event('online'))");
    await until(run,"performance.timeOrigin!=="+before+" && document.querySelector('#connection')?.textContent==='Offline ready' && document.querySelector('#nSaved')?.textContent==='2'",'automatic upgrade');
    await until(run,"caches.keys().then(k=>k.length===1 && k[0].endsWith('upgrade-probe'))",'cache rotation');
    assert.equal(await run("document.querySelector('#topicLinks').children.length"),2);
    console.log('PASS interrupted update recovery, automatic upgrade, cache rotation and saved records');
    const upgraded=await run('performance.timeOrigin');
    await wait(1200);
    writeFileSync(index,html.replace('<script src="install.js" defer></script>',''));
    writeFileSync(path,readFileSync('scripts/retire_enclave.js'));
    await run("dispatchEvent(new Event('online'))");
    await until(run,"navigator.serviceWorker.getRegistration().then(r=>!r)",'rollback');
    await until(run,"performance.timeOrigin!=="+upgraded+" && document.querySelector('#nSaved')?.textContent==='2' && !!document.querySelector('#entries article')",'return to previous website');
    assert.deepEqual(await run('caches.keys()'),[]);
    console.log('PASS rollback to worker-free website');
  } finally {writeFileSync(path,original);writeFileSync(index,html);}
}
async function desktopInstall() {
  const {targetId}=await send('Target.createTarget',{url:base});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const c=(m,p)=>send(m,p,sessionId);
  await c('Page.enable');
  await wait(1700);
  const {installabilityErrors}=await c('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors,[]);
  const app={manifestId:base};
  // Use the page's installable manifest rather than creating a URL shortcut.
  await c('PWA.install',app);
  try {
    // Choose Chrome's "Open as window" setting in this disposable profile.
    await send('PWA.changeAppUserSettings',{...app,displayMode:'standalone'});
    const before=(await send('Target.getTargets')).targetInfos.map(t=>t.targetId);
    await send('PWA.launch',app);
    // Chrome can return a tab target. Runtime commands belong to the page inside it.
    let appPage;
    for(let i=0;i<50 && !appPage;i++) {
      await wait(160);
      const {targetInfos}=await send('Target.getTargets',{filter:[{type:'page'}]});
      appPage=targetInfos.find(t=>t.type==='page' && !before.includes(t.targetId) && t.url===base);
    }
    assert(appPage,'App window missing on '+process.platform);
    const view=await send('Target.attachToTarget',{targetId:appPage.targetId,flatten:true});
    const inspect=async expression=>(await send('Runtime.evaluate',{expression,returnByValue:true},view.sessionId)).result.value;
    await until(inspect,'!!document.querySelector("#entries article")','installed index');
    console.log('Installed window',await inspect('[matchMedia("(display-mode: standalone)").matches,document.getElementById("installLabel").textContent,location.pathname]'));
    await until(inspect,
      'matchMedia("(display-mode: standalone)").matches && document.getElementById("installLabel")?.textContent==="App settings" && !!document.querySelector("#entries article")','standalone app');
    console.log('PASS Chrome installed and launched in standalone mode',process.platform,base);
    await send('Target.closeTarget',{targetId:appPage.targetId});
  } finally {await send('PWA.uninstall',app);}
}
try{
  for(const [width,height,device,platform,identity,tablet] of (installOnly?[]:profiles)){
    const {browserContextId}=await send('Target.createBrowserContext');
    const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
    const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
    const c=(m,p)=>send(m,p,sessionId);
    const run=async expression=>{
      const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
      return r.result.value;
    };
    await c('Page.enable');await c('Runtime.enable');
    await c('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<780});
    await c('Emulation.setUserAgentOverride',{platform,userAgent:'Mozilla/5.0 ('+identity+') AppleWebKit/537.36 Chrome/138.0 Safari/537.36'});
    if(width<780 || tablet)await c('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
    async function open(url){
      const nav=await c('Page.navigate',{url});
      assert(!nav.errorText,nav.errorText);
      for(let i=0;i<100;i++){
        if(await run('location.href==='+JSON.stringify(url)+' && !!document.querySelector("#entries article") && document.readyState==="complete"')){
          await run('document.fonts.ready.then(()=>true)');return;
        }
        await wait(180);
      }
      throw Error('Load failed '+await run('document.body?.innerText.slice(0,240)'));
    }
    if (!live && width===390) {
      // Count app requests even when the service worker takes over on retry.
      await c('Page.addScriptToEvaluateOnNewDocument',{source:`
        window.indexRequests=0;
        const readPublicFile=window.fetch.bind(window);
        window.fetch=(input,options)=>{
          if(typeof input==='string' && input.endsWith('oncology/latest.json')) window.indexRequests++;
          return readPublicFile(input,options);
        };
      `});
      await c('Fetch.enable',{patterns:[{urlPattern:base+'data/oncology/latest.json',requestStage:'Request'}]});
    }
    await open(base);
    if (!live && width===390) {
      await c('Fetch.disable');
      const requests=await run('window.indexRequests');
      assert(attempts>=1 && requests>=2 && requests<=3,'Bounded recovery after connection reset');
      console.log('PASS initial index connection reset and recovery',{requests,network:attempts});
    }
    await until(run,"!!navigator.serviceWorker.controller && document.querySelector('#connection')?.textContent==='Offline ready'",'worker ready');
    const manifest=await c('Page.getAppManifest');
    assert.equal(JSON.parse(manifest.data).display,'standalone');
    assert.equal(JSON.parse(manifest.data).start_url,'/enclave/');
    const screen=await c('Page.captureScreenshot',{format:'png'});
    writeFileSync(join(dir,width+'.png'),Buffer.from(screen.data,'base64'));
    console.log(await run('('+evidenceChecks.toString()+')()'),width);
    if([1440,390,320].includes(width))writeFileSync(join(dir,'studies-'+width+'.png'),Buffer.from((await c('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await run("document.getElementById('reset').click()");
    const result=await run('('+checkSite.toString()+')()');
    assert.equal(result.width,width);
    const key=await run('('+checkApp.toString()+')('+JSON.stringify(device)+')');
    await run('document.querySelector("#appSettings").click()');
    writeFileSync(join(dir,'app-'+width+'.png'),Buffer.from((await c('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await run('document.querySelector("#closeApp").click()');
    await run('document.querySelector("#copyright").scrollIntoView({block:"end"})');
    if(width===390 || width===1440) writeFileSync(join(dir,'footer-'+width+'.png'),Buffer.from((await c('Page.captureScreenshot',{format:'png'})).data,'base64'));
    const pdf=await c('Page.printToPDF',{printBackground:true});
    assert(Buffer.from(pdf.data,'base64').length>12000);
    if(!live){
      const denied=await run(`(()=>{
        let blobs=0,prints=0;
        URL.createObjectURL=()=>{blobs++;throw Error('unverified export')};
        window.print=()=>prints++;
        window.checkPublicText=()=>{throw Error('screen unavailable')};
        for(const id of ['csv','ris','email','print'])document.getElementById(id).click();
        return !blobs && !prints && !document.getElementById('publicationStop').hidden &&
          !document.documentElement.classList.contains('printChecked');
      })()`);
      assert(denied,'Failed screen must suppress all exports');
    }
    await c('Network.enable');
    const network=offline=>c('Network.emulateNetworkConditions',{offline,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await network(true);
    await open(base+'?topic=atrt&view=papers#compare=43058536,42453193');
    assert(await run("!document.querySelector('#paperPanel').hidden && document.querySelector('#paperPanel').textContent.includes('2 and 4 years') && document.querySelectorAll('#paperPanel .pairedRow').length===8"));
    console.log('PASS linked comparison offline',width);
    await open(base+'?topic=brain&view=trials');
    assert(await run('!navigator.onLine && document.querySelector("#topicLinks").children.length===2 && document.querySelector("#connection").textContent.includes("Offline")'));
    await network(false);
    console.log('PASS offline navigation and category restore',width,device);
    if (!live && width===390) await updates(run,key);
    assert(await run('document.querySelector("#heading").textContent.includes("Neuro") && !document.querySelector("#trialOptions").hidden && document.querySelector("#nSaved").textContent==="2"'));
    await run('document.querySelector("#briefTab").click();document.querySelector("#clear").click();document.querySelector("#clear").click();');
    assert(await run('document.querySelector("#nSaved").textContent==="0"'));
    console.log('PASS',JSON.stringify({...result,pdfBytes:Buffer.from(pdf.data,'base64').length}));
    await send('Target.disposeBrowserContext',{browserContextId});
  }
  assert.deepEqual(errors,[]);
  if (installOnly) await desktopInstall();
}finally{
  for(const p of pending.values())clearTimeout(p.timer);
  if(chrome.exitCode===null && chrome.signalCode===null){
    const closed=once(chrome,'exit');
    const stop=setTimeout(()=>chrome.kill(),5000);
    await Promise.race([send('Browser.close').catch(()=>chrome.kill()),closed]);
    await closed;
    clearTimeout(stop);
  }
  for(const p of pending.values())clearTimeout(p.timer);
  rmSync(profile,{force:true,recursive:true,maxRetries:8,retryDelay:180});
}
