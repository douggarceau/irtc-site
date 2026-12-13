// End-to-end tests of the newsletter service with an in-memory KV and a captured mail outbox.
// Run from the repository root: node --test newsletter/test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../compose.js';

const ORIGIN = 'https://douggarceau.github.io', API = 'https://newsletter.enclave.test';
const SITE = 'https://douggarceau.github.io/irtc-site/';
const topics = [{ id: 'kidney', label: 'Kidney tumors', children: [{ id: 'wilms', label: 'Wilms tumor' }, { id: 'rcc', label: 'Renal cell carcinoma' }] },
  { id: 'leukemia', label: 'Leukemia & myeloid cancers', children: [{ id: 'aml', label: 'Acute myeloid leukemia' }] }, { id: 'general', label: 'General pediatric oncology', children: [] }];
const interests = [{ id: 'papers', label: 'Journal articles', channels: ['papers'] }, { id: 'trials', label: 'Clinical trials', channels: ['trials', 'recruiting', 'results'] },
  { id: 'guidance', label: 'Guidelines & reviews', channels: ['guidance'] }, { id: 'preprints', label: 'Preprints', channels: ['preprints'] }];
const item = (n, seen, t, kind = 'paper', channels = ['papers']) => ({ id: 'i' + n, seen, date: seen.slice(0, 10), kind, label: kind === 'paper' ? 'Journal article' : kind === 'preprint' ? 'Preprint' : 'Registry update',
  title: `Record ${n}`, url: `https://pubmed.ncbi.nlm.nih.gov/${n}/`, source: 'J Test', topics: t, channels, summary: `Summary ${n}`, evidence: kind === 'preprint' ? 'Preprint posted to bioRxiv, not peer reviewed' : 'Journal article indexed in PubMed' });
const feature = (n, t, tier, seen = '2026-12-10T10:17Z') => ({ id: 'f' + n, seen, date: seen.slice(0, 10), kind: 'paper', title: `Featured ${n}`, url: `https://pubmed.ncbi.nlm.nih.gov/9${n}/`, source: 'J Test',
  topics: t, channels: ['papers'], tier, design: 'Meta-analysis', caveat: 'Pooled results depend on the studies included.', about: 'Authors: Smith A.',
  links: [{ label: 'PubMed record', url: `https://pubmed.ncbi.nlm.nih.gov/9${n}/` }], verification: 'PubMed record confirmed on Dec 13, 2026; not marked as retracted.' });
function digest(generated, items, features = []) { return { version: 1, generated, item_days: 10, topics, interests, items, features }; }

class KV {
  constructor() { this.m = new Map(); this.writes = 0; }
  async get(k, type) { const v = this.m.get(k); if (!v) return null; return type === 'json' ? JSON.parse(v.value) : v.value; }
  async put(k, value, o = {}) { this.writes++; this.m.set(k, { value, metadata: o.metadata, ttl: o.expirationTtl }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix, cursor }) {
    const keys = [...this.m.keys()].filter(k => k.startsWith(prefix)).sort();
    const start = cursor ? Number(cursor) : 0, page = keys.slice(start, start + 2); // tiny pages to exercise paging
    return { keys: page.map(name => ({ name, metadata: this.m.get(name).metadata })), list_complete: start + 2 >= keys.length, cursor: String(start + 2) };
  }
}

async function setup(d) {
  const mod = await import('../worker.js?' + Math.random()); // fresh module: fresh digest cache
  const env = { SUBS: new KV(), MAIL_PROVIDER: 'test', SITE_URL: SITE, API_URL: API, ALLOWED_ORIGINS: ORIGIN, HASH_SECRET: 'test-secret', CLOCK: () => Date.parse('2026-12-13T20:00:00Z'), WEEKLY_DAY: '1', BATCH: '40', OUTBOX: [] };
  env.digest = d;
  globalThis.fetch = async url => { assert.equal(String(url), SITE + 'data/newsletter/digest.json'); return new Response(JSON.stringify(env.digest), { status: 200 }); };
  const call = (method, path, body, origin = ORIGIN, headers = {}) => mod.default.fetch(new Request(API + path, { method,
    headers: { ...(origin ? { Origin: origin } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), 'CF-Connecting-IP': '203.0.113.9', ...headers },
    body: body ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined }), env);
  return { mod, env, call };
}
const tokenFrom = text => /[?&]t=([A-Za-z0-9_-]+)/.exec(text)[1];
const subscribe = (call, email, extra = {}) => call('POST', '/subscribe', { email, topics: ['wilms'], interests: ['papers', 'trials'], frequency: 'daily', ...extra });
async function activate(call, env, email, extra) {
  assert.equal((await subscribe(call, email, extra)).status, 200);
  const mail = env.OUTBOX.at(-1);
  assert.equal(mail.to, email.toLowerCase());
  const t = tokenFrom(mail.text);
  const r = await call('GET', '/confirm?t=' + t, null, null);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('Location'), `${SITE}#newsletter=confirmed&t=${t}`);
  return t;
}

const MONDAY = Date.parse('2026-12-14T11:00:00Z');
const base = digest('2026-12-14T10:17Z', [item(1, '2026-12-14T10:17Z', ['kidney', 'wilms']), item(2, '2026-12-13T22:20Z', ['leukemia', 'aml']),
  item(3, '2026-12-12T10:17Z', ['kidney', 'wilms'], 'preprint', ['preprints']), item(4, '2026-12-09T10:17Z', ['kidney', 'wilms'], 'update', ['trials', 'recruiting'])],
[feature(2, ['leukemia', 'aml'], 1), feature(1, ['kidney', 'wilms'], 2), feature(3, ['kidney', 'wilms'], 3)]); // digest order: strongest first

test('cross-origin requests are refused and the browser preflight is answered', async () => {
  const { call } = await setup(base);
  assert.equal((await call('OPTIONS', '/subscribe', null)).status, 204);
  assert.equal((await call('OPTIONS', '/subscribe', null, 'https://evil.example.org')).status, 403);
  assert.equal((await subscribe((m, p, b) => call(m, p, b, 'https://evil.example.org'), 'a@example.org')).status, 403);
});

test('sign-up validates input and needs email confirmation', async () => {
  const { call, env } = await setup(base);
  assert.equal((await subscribe(call, 'not-an-email')).status, 400);
  assert.equal((await subscribe(call, 'a@example.org', { topics: [] })).status, 400);
  assert.equal((await subscribe(call, 'a@example.org', { topics: ['wilms', '<script>'], interests: ['papers'], frequency: 'hourly' })).status, 400);
  assert.equal((await subscribe(call, 'bot@example.org', { company: 'x' })).status, 200);
  assert.equal(env.OUTBOX.length, 0, 'honeypot and invalid requests send nothing');
  const r = await subscribe(call, ' Reader@Example.org ');
  assert.deepEqual(await r.json(), { ok: true, status: 'check-email' });
  const mail = env.OUTBOX[0];
  assert.equal(mail.subject, 'Confirm your Enclave newsletter subscription');
  assert.match(mail.text, /Topics: Wilms tumor\./);
  const t = tokenFrom(mail.text);
  const pending = [...env.SUBS.m.values()].find(v => v.metadata?.s === 'pending');
  assert.equal(pending.ttl, 7 * 86400, 'unconfirmed sign-ups expire');
  assert.equal((await call('GET', '/prefs?t=' + t, null)).status, 404, 'settings stay closed until confirmed');
  assert.equal((await call('GET', '/confirm?t=wrongwrongwrongwrongwrong', null, null)).headers.get('Location'), SITE + '#newsletter=invalid');
  await call('GET', '/confirm?t=' + t, null, null);
  const active = [...env.SUBS.m.values()].find(v => v.metadata?.s === 'active');
  assert.equal(active.ttl, undefined, 'confirmed subscriptions do not expire');
  for (const [k, v] of env.SUBS.m) if (k.startsWith('s:')) assert.ok(!k.includes('reader'), 'addresses are not used as keys');
});

test('subscribers can change settings with their link, and nobody can change them by email address alone', async () => {
  const { call, env } = await setup(base);
  const t = await activate(call, env, 'reader@example.org');
  const prefs = await (await call('GET', '/prefs?t=' + t, null)).json();
  assert.deepEqual(prefs, { ok: true, email: 'r•••@example.org', topics: ['wilms'], interests: ['papers', 'trials'], frequency: 'daily' });
  const bad = await call('POST', '/prefs', { t, topics: ['wilms'], interests: [], frequency: 'weekly' });
  assert.equal(bad.status, 400);
  const ok = await call('POST', '/prefs', { t, topics: ['kidney', 'aml'], interests: ['papers'], frequency: 'weekly' });
  assert.deepEqual(await ok.json(), { ok: true, topics: ['kidney', 'aml'], interests: ['papers'], frequency: 'weekly' });
  const n = env.OUTBOX.length;
  await subscribe(call, 'reader@example.org', { topics: ['general'] });
  assert.equal(env.OUTBOX.length, n + 1);
  assert.equal(env.OUTBOX.at(-1).subject, 'Your Enclave newsletter settings', 'a repeat sign-up only mails the owner a settings link');
  assert.deepEqual((await (await call('GET', '/prefs?t=' + t, null)).json()).topics, ['kidney', 'aml']);
  await call('POST', '/manage-link', { email: 'stranger@example.org' });
  assert.equal(env.OUTBOX.length, n + 1, 'no mail for unknown addresses, same response');
  assert.equal((await call('POST', '/manage-link', { email: 'reader@example.org' })).status, 200);
  assert.equal(tokenFrom(env.OUTBOX.at(-1).text), t);
});

test('daily and weekly issues contain only new matching records and one featured study', async () => {
  const { mod, env, call } = await setup(base);
  const daily = await activate(call, env, 'daily@example.org');
  const weekly = await activate(call, env, 'weekly@example.org', { topics: ['all'], interests: ['papers', 'preprints', 'trials'], frequency: 'weekly' });
  env.OUTBOX.length = 0;
  const run = await mod.deliver(env, MONDAY);
  assert.deepEqual({ due: run.due, sent: run.sent, failed: run.failed }, { due: 2, sent: 2, failed: 0 });
  const d = env.OUTBOX.find(m => m.to === 'daily@example.org'), w = env.OUTBOX.find(m => m.to === 'weekly@example.org');
  assert.match(d.subject, /^Enclave daily research update · 1 new record · Dec 14, 2026$/);
  assert.match(d.text, /Record 1/);
  for (const other of ['Record 2', 'Record 3', 'Record 4']) assert.doesNotMatch(d.text, new RegExp(other), 'older or non-matching records stay out of a daily issue');
  assert.match(d.text, /FEATURED STUDY\nFeatured 1\n/);
  assert.match(d.text, /Verification: PubMed record confirmed/);
  assert.equal(d.headers['List-Unsubscribe'], `<${API}/unsubscribe?t=${daily}>`);
  assert.equal(d.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.match(d.text, new RegExp(`Change topics or frequency: ${SITE.replace(/[.?]/g, '\\$&')}#newsletter=manage&t=${daily}`));
  assert.match(w.subject, /^Enclave weekly research update · 4 new records/);
  assert.match(w.text, /Preprints \(not peer reviewed\) \(1\)/);
  assert.match(w.text, /FEATURED STUDY\nFeatured 2\n/, 'strongest design among all matching features');
  assert.doesNotMatch(w.html, /<script|<img|https?:\/\/(?!pubmed|douggarceau|newsletter\.enclave)/, 'no scripts, images, trackers or unrelated links');
  // Same day: nothing more is sent.
  assert.equal((await mod.deliver(env, MONDAY + 600e3)).sent, 0);
  // Next day: only records first indexed after the last issue; the featured study is not repeated.
  env.digest = digest('2026-12-15T10:17Z', [item(5, '2026-12-15T10:17Z', ['kidney', 'wilms']), ...base.items], base.features);
  env.OUTBOX.length = 0;
  const next = await mod.deliver(env, MONDAY + 864e5);
  assert.equal(next.sent, 1, 'weekly subscriber waits for Monday');
  assert.match(env.OUTBOX[0].text, /Record 5/);
  assert.doesNotMatch(env.OUTBOX[0].text, /Record 1\n/);
  assert.match(env.OUTBOX[0].text, /FEATURED STUDY\nFeatured 3\n/);
  // A day with nothing new sends nothing.
  env.digest = digest('2026-12-16T10:17Z', env.digest.items, base.features);
  env.OUTBOX.length = 0;
  const quiet = await mod.deliver(env, MONDAY + 2 * 864e5);
  assert.deepEqual([quiet.sent, quiet.nothingNew, env.OUTBOX.length], [0, 1, 0]);
  const last = await env.SUBS.get('run:last', 'json');
  assert.doesNotMatch(JSON.stringify(last), /@/, 'run reports hold no addresses');
});

test('stale research data, unconfigured mail and failing sends are handled without losing records', async () => {
  const { mod, env, call } = await setup(base);
  await activate(call, env, 'reader@example.org');
  env.digest = { ...base, generated: '2026-12-12T10:17Z' };
  const stale = await mod.deliver(env, MONDAY);
  assert.equal(stale.sent, 0);
  assert.match(stale.note, /older than 36 hours/);
  env.digest = base;
  env.MAIL_PROVIDER = 'resend'; env.MAIL_FROM = 'Enclave <newsletter@enclave.test>'; env.RESEND_API_KEY = 'k';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => String(url).includes('resend') ? new Response('{}', { status: 500 }) : realFetch(url, init);
  for (let i = 0; i < 3; i++) assert.equal((await mod.deliver(env, MONDAY + i * 600e3)).failed, 1);
  assert.equal((await mod.deliver(env, MONDAY + 1800e3)).due, 0, 'stops retrying after three failures today');
  globalThis.fetch = async (url, init) => String(url).includes('resend') ? new Response('{"id":"x"}', { status: 200 }) : realFetch(url, init);
  env.digest = digest('2026-12-15T10:17Z', base.items, base.features);
  const retry = await mod.deliver(env, MONDAY + 864e5);
  assert.equal(retry.sent, 1, 'next day includes the records that could not be sent');
  delete env.RESEND_API_KEY;
  assert.equal((await subscribe(call, 'new@example.org')).status, 503);
});

test('one click unsubscribes and deletes the address', async () => {
  const { env, call } = await setup(base);
  const t = await activate(call, env, 'reader@example.org');
  const page = await call('GET', '/unsubscribe?t=' + t, null, null);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<button type="submit">Unsubscribe<\/button>/);
  assert.ok([...env.SUBS.m.keys()].some(k => k.startsWith('s:')), 'viewing the page does not unsubscribe');
  const one = await call('POST', '/unsubscribe?t=' + t, 'List-Unsubscribe=One-Click', null, { 'Content-Type': 'application/x-www-form-urlencoded' });
  assert.equal(one.status, 200);
  assert.equal([...env.SUBS.m.keys()].filter(k => k.startsWith('s:') || k.startsWith('t:')).length, 0);
  assert.equal((await call('GET', '/prefs?t=' + t, null)).status, 404);
  const t2 = await activate(call, env, 'reader@example.org');
  assert.notEqual(t2, t, 'a new subscription gets a new link');
  const viaSite = await call('POST', '/unsubscribe?t=' + t2, null);
  assert.deepEqual(await viaSite.json(), { ok: true, status: 'unsubscribed' });
});

test('sign-up requests are rate limited per network and per address', async () => {
  const { env, call } = await setup(base);
  for (let i = 0; i < 6; i++) assert.equal((await subscribe(call, `r${i}@example.org`)).status, 200);
  assert.equal((await subscribe(call, 'r7@example.org')).status, 429);
  const other = (m, p, b) => call(m, p, b, ORIGIN, { 'CF-Connecting-IP': '198.51.100.' + Math.floor(Math.random() * 200) });
  const before = env.OUTBOX.length;
  for (let i = 0; i < 5; i++) await subscribe(other, 'target@example.org');
  assert.equal(env.OUTBOX.length - before, 3, 'at most three messages a day to one address');
});

test('the dashboard bundle matches the sources', async () => {
  const bundle = fs.readFileSync(new URL('../dist/worker.js', import.meta.url), 'utf8');
  const compose = fs.readFileSync(new URL('../compose.js', import.meta.url), 'utf8').replace(/^export (const|function) /gm, '$1 ');
  const worker = fs.readFileSync(new URL('../worker.js', import.meta.url), 'utf8').replace(/^import \{[^}]+\} from '\.\/compose\.js';\n/m, '');
  assert.equal(bundle, `/* Generated by newsletter/build.mjs from compose.js and worker.js. Do not edit. */\n${compose}\n${worker}`, 'run node newsletter/build.mjs');
});

test('composer works on the published digest', () => {
  const path = new URL('../../data/newsletter/digest.json', import.meta.url);
  if (!fs.existsSync(path)) return;
  const d = JSON.parse(fs.readFileSync(path, 'utf8'));
  const links = { site: SITE, manage: SITE + '#newsletter=manage&t=x', unsubscribe: API + '/unsubscribe?t=x' };
  for (const t of d.topics.flatMap(t => [t, ...t.children])) {
    const prefs = C.normalizePrefs({ topics: [t.id], interests: d.interests.map(i => i.id), frequency: 'weekly' }, d);
    assert.deepEqual(prefs.errors, []);
    const issue = C.composeIssue({ digest: d, prefs, since: '2000-01-01T00:00Z', links });
    if (!issue) continue;
    assert.ok(issue.count > 0 && issue.items.length <= C.MAX_ITEMS.weekly);
    for (const url of issue.html.match(/href="[^"]+"/g)) assert.match(url, /^href="https:\/\//);
  }
});
