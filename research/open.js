'use strict';
const target=new URL('research/',location.href);
const query=new URLSearchParams(location.search);
for(const key of ['topic','view']){
  const value=query.get(key);
  if(value && /^[a-z0-9-]{1,50}$/.test(value)) target.searchParams.set(key,value);
}
location.replace(target.href);
