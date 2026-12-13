// Serve this at /enclave/sw.js with the previous public site on rollback.
// Keep the endpoint available for installations that have been offline.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  if (self.registration.scope!==self.location.origin+'/enclave/') return;
  for (const name of await caches.keys()) {
    if (name.startsWith('enclave-public-v1-')) await caches.delete(name);
  }
  await self.registration.unregister();
})()));
