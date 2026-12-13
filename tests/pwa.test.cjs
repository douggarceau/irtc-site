'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const origin='https://example.test',root=origin+'/enclave/';
const path=name=>__dirname+'/../research/'+name;
const manifest=JSON.parse(fs.readFileSync(path('manifest.webmanifest'),'utf8'));
function engine(){
  const events={},requests=[],stores=[],deletes=[];
  const context={
    URL,Response,crypto,
    self:{location:{origin},registration:{scope:root},addEventListener:(n,f)=>events[n]=f,
      clients:{claim:async()=>{}},skipWaiting:async()=>{}},
    caches:{
      open:async()=>({put:(url,res)=>stores.push([url,res])}),
      keys:async()=>['unrelated-cache','enclave-public-v1-prior'],
      delete:k=>deletes.push(k)
    },
    fetch:async(url,opts)=>{
      requests.push([url,opts]);
      const res=new Response('abc',{headers:{'X-Visitor':'drop','Set-Cookie':'drop'}});
      Object.defineProperty(res,'url',{value:url});
      return res;
    }
  };
  const digest='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  vm.runInNewContext(fs.readFileSync(path('worker.js'),'utf8')
    .replace('__PUBLIC_FILES__',JSON.stringify({'index.html':digest,'app.js':digest}))
    .replace('__RELEASE__','test'),context);
  const key=(url,headers={},method='GET',mode='navigate')=>
    context.publicKey({url,method,mode,headers:new Headers(headers)});
  return {events,key,context,requests,stores,deletes};
}
test('manifest identity, app scope, PNG dimensions and shortcuts',()=>{
  for (const field of ['id','scope','start_url'])assert.equal(manifest[field],'/enclave/');
  assert.equal(manifest.display,'standalone');
  assert(manifest.icons.some(i=>i.purpose==='maskable'));
  for(const icon of manifest.icons) {
    const file=fs.readFileSync(path(icon.src));
    assert.equal(file.toString('ascii',1,4),'PNG');
    assert.equal(icon.sizes,file.readUInt32BE(16)+'x'+file.readUInt32BE(20));
  }
  for(const s of manifest.shortcuts)assert(new URL(s.url,root).href.startsWith(root));
});
test('only public documents and exact assets qualify for offline responses',()=>{
  const {key}=engine();
  assert.equal(key(root+'?topic=atrt&view=trials'),root);
  assert.equal(key(root+'index.html'),root);
  assert.equal(key(root+'app.js'),root+'app.js');
  for (const u of ['','admin','enclave/admin','enclave/inbox.json','enclave/?token=x','enclave/app.js?key=x','enclave/?view=x%2Fy','enclave/feeds/all.xml'])
    assert.equal(key(origin+'/'+u),undefined);
  assert.equal(key('https://another.example/enclave/'),undefined);
  assert.equal(key(root,{Authorization:'test'}),undefined);
  assert.equal(key(root,{Range:'bytes=0-9'}),undefined);
  assert.equal(key(root,{},'POST'),undefined);
  assert.equal(key(root,{},'GET','cors'),undefined);
});
test('installation makes only anonymous requests and stores no visitor metadata',async()=>{
  const {context,requests,stores,deletes,events}=engine();
  await context.install();
  assert.deepEqual(requests.map(([url])=>url),[root,root+'app.js']);
  for(const [,opts] of requests) {
    assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
    assert.equal(opts.cache,'no-store');assert.equal(opts.referrerPolicy,'no-referrer');
  }
  assert.equal(stores.length,2);
  for(const [,res] of stores)assert.deepEqual([...res.headers.keys()],['content-type','referrer-policy']);
  let active;events.activate({waitUntil:p=>active=p});await active;
  assert.deepEqual(deletes,['enclave-public-v1-prior']);
});
test('wrong scope and modified bytes abort installation',async()=>{
  const {context,deletes,stores}=engine();
  context.self.registration.scope=origin+'/';
  await assert.rejects(context.install(),/Wrong scope/);
  context.self.registration.scope=root;
  context.fetch=async url=>Object.assign(Object.create(null),{status:200,url,arrayBuffer:async()=>new ArrayBuffer(1)});
  await assert.rejects(context.install(),/Incomplete release/);
  assert.deepEqual(deletes,['enclave-public-v1-test']);
  assert.equal(stores.length,0);
});
