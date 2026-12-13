(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const year=Number(new Intl.DateTimeFormat('en-US',{year:'numeric',timeZone:'America/New_York'}).format(new Date()));
  if (year>2026) $('copyrightYear').textContent='2026–'+year;
  const dialog=$('appDialog');
  const standalone=matchMedia('(display-mode: standalone)');
  const appleMobile=/iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Mac/i.test(navigator.platform) && navigator.maxTouchPoints>1);
  const device=appleMobile ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' :
    /Mac/i.test(navigator.platform) ? 'mac' : /Win/i.test(navigator.platform) ? 'windows' : 'other';
  const chrome='In Chrome, open the ⋮ menu, choose Cast, save, and share, then Install page as app. Confirm Install.';
  const steps={
    ios:['Open this page in Safari. Tap Share, or tap More (…) and then Share.',
         'Choose Add to Home Screen. If missing, scroll down to Edit Actions to add it.',
         'Turn on Open as Web App if shown, then tap Add. Launch Enclave from the Home Screen.'],
    android:['Open this page in Chrome. Tap the ⋮ menu beside the address bar.',
             'Choose Install and create shortcut or Add to Home screen, then Install.',
             'Confirm Install and open Enclave from your apps.'],
    mac:['In Safari on macOS Sonoma or later, choose File → Add to Dock.',
         'Confirm the name and click Add. Open Enclave from the Dock.',chrome],
    windows:['In Microsoft Edge, select the app installation icon in the address bar, or open … → Apps → Install this site as an app.',
             'Choose Install. Find Enclave in the Start menu.',chrome],
    other:[chrome,'If your browser cannot install web apps, bookmark Enclave to reopen it in a browser tab.']
  };
  let promptEvent, installed=false, reg, report;
  const key=name=>'enclave.public.'+name+'.v1';
  function read(name) {
    try { return JSON.parse(localStorage.getItem(key(name))); } catch { return null; }
  }
  function write(name,value) {
    try {
      if (value===null) localStorage.removeItem(key(name));
      else localStorage.setItem(key(name),JSON.stringify(value));
      return true;
    } catch { return false; }
  }
  function showSteps(){
    $('steps').replaceChildren(...steps[$('device').value].map(text=>{
      const li=document.createElement('li');li.textContent=text;return li;
    }));
  }
  $('device').value=device;
  $('device').onchange=showSteps;
  showSteps();
  function installState(){
    const app=standalone.matches||navigator.standalone||installed;
    $('installLabel').textContent=app?'App settings':'Download the App';
    $('appTitle').textContent=app?'App settings':'Install Enclave';
    $('installHelp').hidden=!!app;
    $('nativeInstall').hidden=!promptEvent;
  }
  addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();promptEvent=event;installState();
  });
  addEventListener('appinstalled',()=>{installed=true;promptEvent=null;installState();});
  standalone.addEventListener?.('change',installState);
  installState();
  function settings(){
    installState(); alertState();
    if (dialog.showModal) dialog.showModal();
    else dialog.open=true;
  }
  async function install(){
    if (!promptEvent) return settings();
    const event=promptEvent;promptEvent=null;
    try {
      await event.prompt();
      if ((await event.userChoice).outcome==='accepted') installed=true;
    } catch { if (!dialog.open) settings(); }
    installState();
  }
  $('downloadApp').onclick=install;
  $('appSettings').onclick=settings;
  $('closeApp').onclick=()=>dialog.close ? dialog.close() : dialog.open=false;
  $('nativeInstall').onclick=install;

  function personalize(){
    const topics=report.topics, saved=read('categories');
    const pins=new Set(Array.isArray(saved)?saved.filter(k=>topics.has(k)):[]);
    const picker=$('addCategory');
    for(const [id,topic] of topics) picker.add(new Option(topic.label,id));
    function renderPins(){
      $('myTopics').replaceChildren();
      $('topicLinks').replaceChildren();
      for(const o of picker.options) o.disabled=pins.has(o.value)||!o.value;
      for(const id of pins){
        const link=document.createElement('a'), chip=document.createElement('span');
        link.href='?topic='+encodeURIComponent(id);link.textContent=topics.get(id).label;
        const remove=document.createElement('button');
        remove.textContent='Remove';remove.setAttribute('aria-label','Remove '+link.textContent);
        remove.onclick=()=>{pins.delete(id);save();picker.focus();};
        $('topicLinks').append(link.cloneNode(true));
        chip.append(link,remove);$('myTopics').append(chip);
      }
    }
    function save(){
      $('categoryInfo').textContent=write('categories',[...pins]) ?
        'Your categories appear above the feed on this device.' : 'Storage unavailable. Changes last only on this page.';
      renderPins();
    }
    picker.onchange=()=>{
      if (topics.has(picker.value)) pins.add(picker.value);
      picker.value='';save();
    };
    renderPins();
  }

  function alertState(){
    const on=!!read('alerts');
    const available=reg && report && 'Notification' in window && reg.showNotification;
    const denied=available && Notification.permission==='denied';
    $('alerts').textContent=on?'Turn off alerts':'Enable alerts';
    $('alerts').disabled=!on && (!available||denied);
    $('alertInfo').textContent=denied?'Notifications are blocked in your device or browser settings.' :
      !available ? appleMobile ? 'Open Enclave from your Home Screen on iOS or iPadOS 16.4 or later.' :
      'Alerts need a compatible browser and a ready offline copy.' :
      on?'Alerts enabled for this app or browser.':'Alerts are off.';
  }
  const current=()=>({updated:report.updated,urls:report.rows.map(r=>r.url)});
  async function notify(){
    const last=read('alerts');
    if (!reg || !report || !last || !('Notification' in window)) return;
    if (Notification.permission!=='granted') {write('alerts',null);alertState();return;}
    if (Date.parse(last.updated)>=Date.parse(report.updated)) return;
    const known=new Set(Array.isArray(last.urls)?last.urls:[]);
    if (report.rows.some(r=>!known.has(r.url))) {
      try {
        await reg.showNotification('Enclave',{body:'New public research records are available.',
          icon:'icons/enclave-192.png',tag:'enclave-public-release'});
      } catch { $('alertInfo').textContent='Could not display an alert. Check your system settings.';return; }
    }
    write('alerts',current());
  }
  $('alerts').onclick=async()=>{
    try {
      const off=!!read('alerts');
      if (!off && await Notification.requestPermission()!=='granted') return alertState();
      if (!write('alerts',off?null:current())) throw Error('Storage unavailable');
      alertState();
    } catch { $('alertInfo').textContent='Unable to change alerts. Check browser permissions and storage.'; }
  };
  document.addEventListener('enclave-index',event=>{
    report=event.detail;
    personalize();alertState();notify();
  },{once:true});

  function connection(){
    const offline=!navigator.onLine;
    $('connection').dataset.offline=String(offline);
    $('connection').textContent=offline?'Offline · saved copy':reg?'Offline ready':'';
    $('offlineInfo').textContent=offline?'Offline. Check the research date before using saved records.':
      reg?'The public index is available offline. Updates are automatic.':'Preparing the public index…';
  }
  function unavailable(){
    $('offlineInfo').textContent='Offline storage is unavailable. Reopen Enclave online in a regular browser window to retry.';
    $('connection').textContent='Online access only';
  }
  addEventListener('offline',connection);
  connection();
  let checking=false;
  async function check(){
    if (checking) return;
    const message=$('updateInfo');
    if (!navigator.onLine) {message.textContent='Reconnect to check for updates.';return;}
    if (!reg) {location.reload();return;}
    checking=true;message.textContent='Checking for updates…';
    try {
      await reg.update();
      message.textContent=reg.installing?'Downloading the latest release…':'Update check complete.';
    } catch { message.textContent='Update check failed. Your current copy is still available.'; }
    finally {checking=false;}
  }
  $('checkApp').onclick=check;
  async function register(){
    if (!isSecureContext || !('serviceWorker' in navigator)) return unavailable();
    const sw=navigator.serviceWorker;
    const root=location.origin+'/enclave/';
    let previous=sw.controller?.scriptURL===root+'sw.js', refreshing=false;
    sw.addEventListener('controllerchange',()=>{
      if (refreshing || sw.controller?.scriptURL!==root+'sw.js') return;
      if (previous) {refreshing=true;location.reload();}
      previous=true;
    });
    const registration=await sw.register('sw.js',{scope:root,updateViaCache:'none'});
    if (registration.scope!==root) throw Error('Wrong scope');
    function watch(){
      const worker=registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange',()=>{
        if (worker.state==='redundant') {
          if (!reg) unavailable();
          $('updateInfo').textContent='Download interrupted. Reconnect to retry.';
        }
      });
    }
    registration.addEventListener('updatefound',watch);
    watch();
    if (!registration.active && !registration.installing && !registration.waiting) return unavailable();
    const ready=await sw.ready;
    if (ready.scope!==root) throw Error('Wrong scope');
    reg=ready;
    connection();alertState();notify();
    addEventListener('online',()=>{connection();check();});
    document.addEventListener('visibilitychange',()=>{if (!document.hidden) check();});
    setInterval(()=>{if (!document.hidden && navigator.onLine) check();},60*60*1000);
    if (navigator.onLine && previous) check();
  }
  register().catch(unavailable);
})();
