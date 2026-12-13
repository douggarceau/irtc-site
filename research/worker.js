/* The public build pins the complete offline set to one immutable release. */
'use strict';
const FILES = __PUBLIC_FILES__;
const VERSION = '__RELEASE__';
const PREFIX = 'enclave-public-v1-';
const CACHE = PREFIX + VERSION;
const ROOT = new URL('/enclave/', self.location.origin).href;
const address = path => new URL(path==='index.html' ? '' : path, ROOT).href;
const paths = new Map(Object.keys(FILES).map(p=>[address(p),p]));
const digest = async body => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',body)),
  n=>n.toString(16).padStart(2,'0')).join('');

async function install() {
  if (self.registration.scope!==ROOT) throw Error('Wrong scope');
  const cache=await caches.open(CACHE);
  try {
    const entries=Object.entries(FILES);
    // Bound the number of simultaneous transfers on mobile.
    for (let i=0; i<entries.length; i+=4) {
      await Promise.all(entries.slice(i,i+4).map(async ([path,expected])=>{
        const url=address(path);
        const res=await fetch(url,{credentials:'omit',mode:'same-origin',redirect:'error',
          cache:'no-store',referrerPolicy:'no-referrer'});
        if (res.status!==200 || res.url!==url || res.redirected) throw Error('Invalid public response');
        const body=await res.arrayBuffer();
        if (await digest(body)!==expected) throw Error('Incomplete release');
        const type=res.headers.get('content-type');
        if (!type) throw Error('Missing media type');
        // Never persist cookies, headers from visitors, or a navigation request.
        await cache.put(url,new Response(body,{headers:{'Content-Type':type,'Referrer-Policy':'no-referrer'}}));
      }));
    }
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
  await self.skipWaiting();
}
self.addEventListener('install', event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim();
  for (const key of await caches.keys()) {
    if (key.startsWith(PREFIX) && key!==CACHE) await caches.delete(key);
  }
})()));

function publicKey(req) {
  if (req.method!=='GET' || req.headers.has('authorization') || req.headers.has('range')) return;
  const u=new URL(req.url);
  if (u.origin!==self.location.origin || u.username || u.password) return;
  if (req.mode==='navigate' && (u.pathname==='/enclave/' || u.pathname==='/enclave/index.html')) {
    for (const [key,value] of u.searchParams) {
      if (!['topic','view'].includes(key) || !/^[a-z0-9-]{1,80}$/.test(value)) return;
    }
    return ROOT;
  }
  if (paths.has(u.href) && u.href!==ROOT) return u.href;
}

async function serve(key) {
  const cached=await caches.match(key,{cacheName:CACHE});
  if (cached) return cached;
  // Storage can be evicted independently of the worker. Never add runtime responses.
  return fetch(key,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'});
}
self.addEventListener('fetch',event=>{
  const key=publicKey(event.request);
  if (key) event.respondWith(serve(key));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const app=(await self.clients.matchAll({type:'window'})).find(c=>c.url.startsWith(ROOT));
    return app ? app.focus() : self.clients.openWindow(ROOT);
  })());
});
