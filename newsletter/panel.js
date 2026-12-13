/* Enclave newsletter sign-up and settings panel. Stays hidden until newsletter/config.json names the
   subscription service. Uses the same public digest and composer as the delivered issues. */
import { normalizePrefs, composeIssue, FREQUENCIES, longDate } from './compose.js';

const DEFAULT_INTERESTS = ['papers', 'trials', 'guidance', 'news', 'regulatory', 'caregivers'];
const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null && k !== false)); return e; };
let api = '', digest = null, dialog, token = '';

async function getJSON(url, opts) {
  const r = await fetch(url, { cache: 'no-cache', ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'The request could not be completed.'), { status: r.status });
  return data;
}
const post = (path, body) => getJSON(api + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function say(text, kind = '') {
  const s = $('#nlStatus');
  s.className = 'nl-status ' + kind;
  s.textContent = text;
  if (text) s.scrollIntoView({ block: 'nearest' });
}

function checkbox(name, value, label, checked, extra = {}) {
  const input = el('input', { type: 'checkbox', name, value, checked, defaultChecked: checked, ...extra });
  return el('label', { className: 'nl-check' }, input, el('span', { textContent: label }));
}

function topicField(selected) {
  const groups = [...digest.topics].sort((a, b) => a.label.localeCompare(b.label, 'en'));
  const all = checkbox('topic', 'all', 'All pediatric cancer types', selected.includes('all'));
  const box = el('div', { className: 'nl-topics' });
  for (const g of groups) {
    const kids = g.children || [];
    const open = selected.includes(g.id) || kids.some(c => selected.includes(c.id));
    const head = checkbox('topic', g.id, g.label + (kids.length ? ' (all types)' : ''), selected.includes(g.id));
    if (!kids.length) { box.append(el('div', { className: 'nl-group' }, head)); continue; }
    box.append(el('details', { className: 'nl-group', open },
      el('summary', {}, el('span', { textContent: g.label }), el('small', { textContent: kids.length + 1 + ' choices' })),
      el('div', { className: 'nl-kids' }, head, ...[...kids].sort((a, b) => a.label.localeCompare(b.label, 'en')).map(c => checkbox('topic', c.id, c.label, selected.includes(c.id))))));
  }
  const sync = () => { const on = $('input[value="all"]', all).checked; box.classList.toggle('nl-off', on); for (const i of box.querySelectorAll('input')) i.disabled = on; };
  $('input', all).addEventListener('change', sync);
  queueMicrotask(sync);
  return el('fieldset', { className: 'nl-field' }, el('legend', { textContent: 'Cancer types' }),
    el('p', { className: 'nl-hint', textContent: 'Choose any number. A group includes every type listed under it.' }), all, box);
}

function interestField(selected) {
  return el('fieldset', { className: 'nl-field' }, el('legend', { textContent: 'Research to include' }),
    el('div', { className: 'nl-grid' }, ...digest.interests.map(i => checkbox('interest', i.id, i.label, selected.includes(i.id)))));
}

function frequencyField(value) {
  return el('fieldset', { className: 'nl-field nl-row' }, el('legend', { textContent: 'Delivery' }),
    ...Object.entries(FREQUENCIES).map(([k, v]) => el('label', { className: 'nl-check' }, el('input', { type: 'radio', name: 'frequency', value: k, checked: k === value, defaultChecked: k === value }), el('span', { textContent: v }))),
    el('p', { className: 'nl-hint', textContent: 'Issues go out around 11:00 UTC (6 a.m. New York); weekly issues on Mondays. An issue is sent only when new matching research has been indexed.' }));
}

function read(form) {
  const values = n => [...form.querySelectorAll(`input[name="${n}"]:checked`)].map(i => i.value);
  const topics = values('topic');
  return normalizePrefs({ topics: topics.includes('all') ? ['all'] : topics, interests: values('interest'), frequency: values('frequency')[0] }, digest);
}

function preview(form) {
  const prefs = read(form);
  const frame = $('#nlPreview');
  if (prefs.errors.length) { say(prefs.errors.join(' '), 'bad'); return; }
  const since = new Date(Date.parse(digest.generated.replace(/Z$/, ':00Z')) - (prefs.frequency === 'daily' ? 1 : 7) * 864e5).toISOString().slice(0, 16) + 'Z';
  const issue = composeIssue({ digest, prefs, since, links: { site: location.origin + location.pathname, manage: '#', unsubscribe: '#' } });
  frame.hidden = false;
  if (!issue) { frame.srcdoc = '<p style="font:16px Georgia,serif;padding:16px">No new matching research was indexed in this period, so no issue would be sent.</p>'; return; }
  frame.srcdoc = issue.html;
  say(`Sample built from the last ${prefs.frequency === 'daily' ? 'day' : 'week'} of indexed research: ${issue.count} record${issue.count === 1 ? '' : 's'}.`);
}

function form(mode, prefs = {}) {
  const topic = new URLSearchParams(location.search).get('topic');
  const f = el('form', { className: 'nl-form', noValidate: true });
  if (mode === 'subscribe') {
    f.append(el('label', { className: 'nl-email' }, el('span', { textContent: 'Email address' }),
      el('input', { type: 'email', name: 'email', required: true, autocomplete: 'email', inputMode: 'email', placeholder: 'name@example.org' })),
      el('input', { type: 'text', name: 'company', tabIndex: -1, autocomplete: 'off', className: 'nl-trap', ariaHidden: 'true', ariaLabel: 'Leave this field empty' }));
  }
  f.append(topicField(prefs.topics || (topic && topic !== 'all' ? [topic] : [])), interestField(prefs.interests || DEFAULT_INTERESTS), frequencyField(prefs.frequency || 'weekly'));
  const actions = el('div', { className: 'nl-actions' },
    el('button', { type: 'submit', className: 'nl-primary', textContent: mode === 'subscribe' ? 'Subscribe' : 'Save changes' }),
    el('button', { type: 'button', className: 'nl-secondary', textContent: 'Preview an issue', onclick: () => preview(f) }));
  if (mode === 'manage') actions.append(el('button', { type: 'button', className: 'nl-secondary nl-stop', textContent: 'Unsubscribe', onclick: unsubscribe }));
  f.append(actions, el('iframe', { id: 'nlPreview', title: 'Sample newsletter issue', hidden: true, sandbox: '' }));
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const p = read(f), email = f.email ? f.email.value.trim() : '';
    if (mode === 'subscribe' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { say('Enter a valid email address.', 'bad'); f.email.focus(); return; }
    if (p.errors.length) { say(p.errors.join(' '), 'bad'); return; }
    const btn = $('button[type=submit]', f); btn.disabled = true;
    try {
      if (mode === 'subscribe') {
        await post('/subscribe', { email, company: f.company.value, topics: p.topics, interests: p.interests, frequency: p.frequency });
        f.email.value = ''; $('#nlPreview').hidden = true;
        say(`Check ${email} for a confirmation link. The subscription starts after you confirm. If no message arrives, check spam or junk mail.`, 'good');
      } else {
        await post('/prefs', { t: token, topics: p.topics, interests: p.interests, frequency: p.frequency });
        say('Your settings are saved. The next issue will use them.', 'good');
      }
    } catch (err) { say(err.message, 'bad'); }
    finally { btn.disabled = false; }
  });
  return f;
}

async function unsubscribe() {
  if (!token) return;
  try {
    await getJSON(api + '/unsubscribe?t=' + encodeURIComponent(token), { method: 'POST' });
    token = '';
    show('done', 'You are unsubscribed', 'No more newsletters will be sent, and your address has been deleted from the list.');
  } catch (err) { say(err.message, 'bad'); }
}

function manageRequest() {
  const f = el('form', { className: 'nl-mini', noValidate: true },
    el('label', { className: 'nl-email' }, el('span', { textContent: 'Already subscribed? Enter your address to get a link to change settings or unsubscribe.' }),
      el('input', { type: 'email', name: 'email', autocomplete: 'email', inputMode: 'email', placeholder: 'name@example.org' })),
    el('button', { type: 'submit', className: 'nl-secondary', textContent: 'Email me a link' }));
  f.addEventListener('submit', async e => {
    e.preventDefault();
    try { await post('/manage-link', { email: f.email.value.trim() }); say('If that address is subscribed, a link to its settings is on the way.', 'good'); f.reset(); }
    catch (err) { say(err.message, 'bad'); }
  });
  return el('details', { className: 'nl-manage' }, el('summary', { textContent: 'Change settings or unsubscribe' }), f);
}

function shell(title, ...body) {
  const stamp = digest.index_updated ? 'Research index last updated ' + longDate(digest.index_updated) + ' at ' + digest.index_updated.slice(11, 16) + ' UTC.' : '';
  dialog.replaceChildren(el('div', { className: 'nl-inner' }, el('div', { className: 'nl-head' }, el('h2', { id: 'nlTitle', tabIndex: -1, textContent: title }),
    el('button', { type: 'button', className: 'nl-close', ariaLabel: 'Close', textContent: '×', onclick: () => dialog.close() })),
  ...body, el('p', { id: 'nlStatus', className: 'nl-status', role: 'status' }),
  el('p', { className: 'nl-fine', textContent: 'Each issue lists only newly indexed research that matches your choices, linked to the original source, plus one featured study selected by level of evidence. Enclave does not give medical advice. Your address is used only to send this newsletter and is deleted when you unsubscribe. ' + stamp })));
}

async function show(mode, title, message) {
  if (!dialog.open) dialog.showModal();
  if (mode === 'subscribe') {
    shell('Enclave newsletter', el('p', { className: 'nl-lead', textContent: 'New pediatric oncology research for the cancer types you choose, daily or weekly by email.' }), form('subscribe'), manageRequest());
  } else if (mode === 'manage') {
    shell('Your newsletter settings', el('p', { className: 'nl-lead', textContent: 'Loading your settings…' }));
    try {
      const prefs = await getJSON(api + '/prefs?t=' + encodeURIComponent(token));
      shell('Your newsletter settings', el('p', { className: 'nl-lead', textContent: 'Settings for ' + prefs.email + '.' }), form('manage', prefs));
      if (message) say(message, 'good');
    } catch (err) { token = ''; shell('Link not active', el('p', { className: 'nl-lead', textContent: 'This settings link is not active. The address may have been unsubscribed.' }), manageRequest()); }
  } else {
    shell(title, el('p', { className: 'nl-lead', textContent: message }));
  }
  $('#nlTitle').focus?.();
}

function fromHash() {
  const m = /^#newsletter=(confirmed|manage|invalid)(?:&t=([A-Za-z0-9_-]+))?$/.exec(location.hash);
  if (!m) return false;
  history.replaceState(history.state, '', location.pathname + location.search); // keep the link token out of the address bar
  token = m[2] || '';
  if (m[1] === 'invalid') show('done', 'Link not recognized', 'This confirmation link has expired or was already used. Sign up again to receive a new one.');
  else show('manage', '', m[1] === 'confirmed' ? 'Your subscription is confirmed. You can change these settings at any time.' : '');
  return true;
}

function icon() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.75'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 7 8.5-7"/>';
  return s;
}

async function start() {
  const config = await getJSON(new URL('config.json', import.meta.url));
  api = (config.api || '').replace(/\/$/, '');
  if (!/^https:\/\//.test(api) && !/^http:\/\/localhost:\d+$/.test(api)) return; // not active yet
  digest = await getJSON(new URL('../data/newsletter/digest.json', import.meta.url));
  dialog = el('dialog', { id: 'nlDialog', className: 'nl-dialog' });
  dialog.setAttribute('aria-labelledby', 'nlTitle');
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  const open = () => show('subscribe');
  const nav = $('.fbtabs');
  if (nav) {
    const b = el('button', { type: 'button', className: 'fbtab nl-tab', onclick: open }, icon(), el('em', { textContent: 'Newsletter' }));
    b.dataset.tip = 'Email newsletter: new research for the cancer types you choose';
    nav.append(b);
  }
  const rss = $('#oRSS');
  if (rss) { const links = el('span', { className: 'nl-links' }); rss.replaceWith(links); links.append(el('button', { type: 'button', className: 'nl-link', textContent: 'Email newsletter', onclick: open }), rss); }
  addEventListener('hashchange', fromHash);
  fromHash();
}

start().catch(() => {}); // the rest of the page never depends on the newsletter
