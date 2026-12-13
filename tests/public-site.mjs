// Exercise the packaged site and the public HTTPS route with a clean browser profile.
// Uses Chrome's local pipe. No debugging port, credentials, or outside test packages.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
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
const chrome=spawn('google-chrome',['--headless','--disable-gpu','--disable-background-networking',
  '--no-first-run','--hide-scrollbars','--user-data-dir='+profile,'--remote-debugging-pipe'],
  {stdio:['ignore','ignore','inherit','pipe','pipe']});
const pending=new Map(), decoder=new StringDecoder('utf8'),errors=[];
let seq=0,buf='';
chrome.stdio[4].on('data',chunk=>{
  buf+=decoder.write(chunk);
  while(buf.includes('\0')){
    const pos=buf.indexOf('\0'),msg=JSON.parse(buf.slice(0,pos));buf=buf.slice(pos+1);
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
try{
  for(const [width,height] of [[1440,1000],[390,844],[320,730]]){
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
    if(width<780)await c('Emulation.setTouchEmulationEnabled',{enabled:true});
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
    await open(base);
    const screen=await c('Page.captureScreenshot',{format:'png'});
    writeFileSync(join(dir,width+'.png'),Buffer.from(screen.data,'base64'));
    const result=await run('('+checkSite.toString()+')()');
    assert.equal(result.width,width);
    const pdf=await c('Page.printToPDF',{printBackground:true});
    assert(Buffer.from(pdf.data,'base64').length>12000);
    await open(base+'?topic=brain&view=trials');
    assert(await run('document.querySelector("#heading").textContent.includes("Neuro") && !document.querySelector("#trialOptions").hidden && document.querySelector("#nSaved").textContent==="2"'));
    await run('document.querySelector("#briefTab").click();document.querySelector("#clear").click();document.querySelector("#clear").click();');
    assert(await run('document.querySelector("#nSaved").textContent==="0"'));
    console.log('PASS',JSON.stringify({...result,pdfBytes:Buffer.from(pdf.data,'base64').length}));
    await send('Target.disposeBrowserContext',{browserContextId});
  }
  assert.deepEqual(errors,[]);
}finally{
  for(const p of pending.values())clearTimeout(p.timer);
  if(chrome.exitCode===null){const closed=once(chrome,'exit');chrome.kill();await closed;}
  rmSync(profile,{force:true,recursive:true});
}
