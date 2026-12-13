/* Enclave newsletter service (Cloudflare Worker + Workers KV).
   Stores subscriptions privately, confirms them by email, lets subscribers change or cancel by
   token link, and sends daily or weekly issues built from the public digest. Subscriber
   addresses never leave this service except to the configured mail sender. */
import { normalizePrefs, composeIssue, composeConfirm, composeManageLink, topicSummary, FREQUENCIES, escapeHtml } from './compose.js';

export const VERSION = '2026-12-13';
const PENDING_TTL = 7 * 86400, FEATURE_MEMORY = 60, STALE_HOURS = 36, MAX_FAILS = 3;
const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const stamp = d => new Date(d).toISOString().slice(0, 16) + 'Z';
const minus = (s, days) => stamp(Date.parse(s.replace(/Z$/, ':00Z')) - days * 864e5);

async function sha256(s) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
async function emailKey(env, email) {
  if (!env.HASH_SECRET) return 's:' + await sha256(email);
  const key = await crypto.subtle.importKey('raw', enc.encode(env.HASH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return 's:' + hex(await crypto.subtle.sign('HMAC', key, enc.encode(email)));
}
function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function cleanEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  const [local, domain] = e.split('@');
  return e.length <= 254 && local && local.length <= 64 && /^[^\s@<>()",;:\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e) && !domain.startsWith('-') ? e : '';
}
const mask = e => { const [l, d] = e.split('@'); return l[0] + '•••@' + d; };
const meta = r => ({ s: r.status, f: r.frequency, d: r.day || '' });
const clock = env => (env.CLOCK ? env.CLOCK() : Date.now()); // CLOCK is for tests only
const site = env => (env.SITE_URL || 'https://douggarceau.github.io/irtc-site/').replace(/\/?$/, '/');

function links(env, api, token) {
  const s = site(env);
  return { site: s, confirm: `${api}/confirm?t=${token}`, manage: `${s}#newsletter=manage&t=${token}`, unsubscribe: `${api}/unsubscribe?t=${token}` };
}

let cached = null;
export async function loadDigest(env, maxAgeMs = 5 * 60e3) {
  if (cached && Date.now() - cached.at < maxAgeMs) return cached.digest;
  const r = await fetch(env.DIGEST_URL || site(env) + 'data/newsletter/digest.json', { cf: { cacheTtl: 300 } });
  if (!r.ok) throw new Error('digest HTTP ' + r.status);
  const digest = await r.json();
  if (digest.version !== 1 || !Array.isArray(digest.items)) throw new Error('unexpected digest');
  cached = { at: Date.now(), digest };
  return digest;
}

export async function sendMail(env, msg) {
  const provider = env.MAIL_PROVIDER || '';
  if (provider === 'test') { (env.OUTBOX ||= []).push(msg); return; }
  if (!env.MAIL_FROM) throw new Error('MAIL_FROM is not set');
  const fromMatch = /^(.*?)\s*<([^>]+)>$/.exec(env.MAIL_FROM);
  const from = fromMatch ? { name: fromMatch[1].replace(/^"|"$/g, ''), email: fromMatch[2] } : { email: env.MAIL_FROM };
  let r;
  if (provider === 'cloudflare') {
    if (!env.EMAIL) throw new Error('EMAIL binding is not set');
    await env.EMAIL.send({ to: msg.to, from, subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers });
    return;
  } else if (provider === 'resend') {
    r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text, headers: msg.headers }) });
  } else if (provider === 'brevo') {
    r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sender: from, to: [{ email: msg.to }], subject: msg.subject, htmlContent: msg.html, textContent: msg.text, headers: msg.headers }) });
  } else throw new Error('mail sender is not configured');
  if (!r.ok) throw new Error(provider + ' HTTP ' + r.status);
}
const mailReady = env => env.MAIL_PROVIDER === 'test' || (!!env.MAIL_FROM && ((env.MAIL_PROVIDER === 'cloudflare' && !!env.EMAIL) ||
  (env.MAIL_PROVIDER === 'resend' && !!env.RESEND_API_KEY) || (env.MAIL_PROVIDER === 'brevo' && !!env.BREVO_API_KEY)));

/* Fixed-window counter in KV; approximate under concurrency, which is acceptable for abuse limits. */
async function limited(env, key, max, ttl) {
  const n = Number(await env.SUBS.get(key)) || 0;
  if (n >= max) return true;
  await env.SUBS.put(key, String(n + 1), { expirationTtl: ttl });
  return false;
}

function corsHeaders(env, request) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || 'https://douggarceau.github.io').split(',').map(s => s.trim());
  return allowed.includes(origin) ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } : null;
}
const json = (data, status, headers) => new Response(JSON.stringify(data), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(headers || {}) } });
function page(env, title, body, status = 200) {
  const h = escapeHtml;
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${h(title)} · Enclave</title>` +
    `<style>body{margin:0;background:#0A1428;color:#F4F6F9;font:17px/1.6 Georgia,serif}main{max-width:560px;margin:10vh auto;padding:28px;background:#13294A;border:1px solid rgba(212,236,245,.22);border-radius:10px}` +
    `h1{font:700 1.6rem/1.25 Georgia,serif;color:#F3E9D2;margin:0 0 12px}a{color:#b2d9f8}button{font:700 1rem Arial,sans-serif;background:#F3E9D2;color:#0A1428;border:0;border-radius:6px;padding:11px 18px;cursor:pointer}</style></head>` +
    `<body><main><h1>${h(title)}</h1>${body}<p><a href="${h(site(env))}">Return to Enclave</a></p></main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer' } });
}

async function byToken(env, token) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token || '')) return null;
  const key = await env.SUBS.get('t:' + await sha256(token));
  if (!key) return null;
  const rec = await env.SUBS.get(key, 'json');
  return rec && rec.token === token ? { key, rec } : null;
}
async function save(env, key, rec, ttl) {
  const opts = { metadata: meta(rec), ...(ttl ? { expirationTtl: ttl } : {}) };
  await env.SUBS.put(key, JSON.stringify(rec), opts);
  await env.SUBS.put('t:' + await sha256(rec.token), key, ttl ? { expirationTtl: ttl } : undefined);
}
async function remove(env, key, rec) {
  await env.SUBS.delete(key);
  await env.SUBS.delete('t:' + await sha256(rec.token));
}

async function subscribe(env, request, api, cors) {
  const body = await request.json().catch(() => null);
  if (!body) return json({ ok: false, error: 'Send the form as JSON.' }, 400, cors);
  if (body.company) return json({ ok: true, status: 'check-email' }, 200, cors); // honeypot: silently ignore
  const email = cleanEmail(body.email);
  if (!email) return json({ ok: false, error: 'Enter a valid email address.' }, 400, cors);
  const digest = await loadDigest(env);
  const prefs = normalizePrefs(body, digest);
  if (prefs.errors.length) return json({ ok: false, error: prefs.errors.join(' ') }, 400, cors);
  const ip = await sha256(request.headers.get('CF-Connecting-IP') || 'unknown');
  const now = stamp(clock(env));
  if (await limited(env, `rl:${ip}:${now.slice(0, 13)}`, 6, 3600)) return json({ ok: false, error: 'Too many requests. Try again in an hour.' }, 429, cors);
  const key = await emailKey(env, email);
  if (await limited(env, `re:${key}:${now.slice(0, 10)}`, 3, 86400)) return json({ ok: true, status: 'check-email' }, 200, cors);
  const old = await env.SUBS.get(key, 'json');
  if (old && old.status === 'active') {
    await sendMail(env, { to: email, ...composeManageLink({ links: links(env, api, old.token) }) });
  } else {
    const rec = { v: 1, email, topics: prefs.topics, interests: prefs.interests, frequency: prefs.frequency, status: 'pending',
      token: old ? old.token : newToken(), created: old ? old.created : now, confirmed: '', cursor: '', day: '', features: [], sent: 0, fails: 0 };
    await save(env, key, rec, PENDING_TTL);
    await sendMail(env, { to: email, ...composeConfirm({ digest, prefs, links: links(env, api, rec.token) }) });
  }
  return json({ ok: true, status: 'check-email' }, 200, cors);
}

async function manageLink(env, request, api, cors) {
  const body = await request.json().catch(() => null);
  const email = cleanEmail(body && body.email);
  if (!email) return json({ ok: false, error: 'Enter a valid email address.' }, 400, cors);
  const ip = await sha256(request.headers.get('CF-Connecting-IP') || 'unknown');
  const now = stamp(clock(env));
  if (await limited(env, `rl:${ip}:${now.slice(0, 13)}`, 6, 3600)) return json({ ok: false, error: 'Too many requests. Try again in an hour.' }, 429, cors);
  const key = await emailKey(env, email);
  const rec = await env.SUBS.get(key, 'json');
  if (rec && rec.status === 'active' && !(await limited(env, `re:${key}:${now.slice(0, 10)}`, 3, 86400)))
    await sendMail(env, { to: email, ...composeManageLink({ links: links(env, api, rec.token) }) });
  return json({ ok: true, status: 'check-email' }, 200, cors); // same answer whether or not the address is subscribed
}

export async function handle(request, env) {
  const url = new URL(request.url), api = env.API_URL ? env.API_URL.replace(/\/$/, '') : url.origin;
  const cors = corsHeaders(env, request);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (request.method === 'OPTIONS') return new Response(null, { status: cors ? 204 : 403, headers: cors || {} });
  if (path === '/health') {
    const last = await env.SUBS.get('run:last', 'json');
    return json({ ok: true, version: VERSION, mail: mailReady(env), lastRun: last }, 200, cors || {});
  }
  const t = url.searchParams.get('t') || '';
  if (path === '/confirm' && request.method === 'GET') {
    const found = await byToken(env, t);
    if (!found) return Response.redirect(site(env) + '#newsletter=invalid', 303);
    const { key, rec } = found;
    if (rec.status !== 'active') {
      // The first issue covers the last day or week; a failed send keeps this cursor, so nothing is skipped.
      const now = stamp(clock(env));
      Object.assign(rec, { status: 'active', confirmed: now, cursor: minus(now, rec.frequency === 'daily' ? 1 : 7) });
      await save(env, key, rec);
    }
    return Response.redirect(`${site(env)}#newsletter=confirmed&t=${rec.token}`, 303);
  }
  if (path === '/unsubscribe') {
    const found = await byToken(env, t);
    if (request.method === 'GET') {
      if (!found) return page(env, 'Link not recognized', '<p>This unsubscribe link is not active. The address may already be unsubscribed.</p>', 404);
      return page(env, 'Unsubscribe from the Enclave newsletter', `<p>${escapeHtml(mask(found.rec.email))} will stop receiving the newsletter, and the address will be deleted from the list.</p>` +
        `<form method="post" action="${escapeHtml(api)}/unsubscribe?t=${escapeHtml(t)}"><button type="submit">Unsubscribe</button></form>`);
    }
    if (request.method === 'POST') {
      if (found) await remove(env, found.key, found.rec);
      if (cors) return json({ ok: true, status: 'unsubscribed' }, 200, cors);
      if ((request.headers.get('Content-Type') || '').includes('form') && !(await request.clone().text()).includes('List-Unsubscribe=One-Click'))
        return page(env, 'You are unsubscribed', '<p>No more newsletters will be sent, and your address has been deleted from the list.</p>');
      return new Response('Unsubscribed', { status: 200, headers: { 'Content-Type': 'text/plain' } });
    }
  }
  if (!cors) return json({ ok: false, error: 'Not available.' }, path === '/' ? 404 : 403);
  if (!mailReady(env)) return json({ ok: false, error: 'Newsletter sign-up is not available yet.' }, 503, cors);
  if (path === '/subscribe' && request.method === 'POST') return subscribe(env, request, api, cors);
  if (path === '/manage-link' && request.method === 'POST') return manageLink(env, request, api, cors);
  if (path === '/prefs') {
    if (request.method === 'GET') {
      const found = await byToken(env, t);
      if (!found || found.rec.status !== 'active') return json({ ok: false, error: 'This settings link is not active.' }, 404, cors);
      const r = found.rec;
      return json({ ok: true, email: mask(r.email), topics: r.topics, interests: r.interests, frequency: r.frequency }, 200, cors);
    }
    if (request.method === 'POST') {
      const body = await request.json().catch(() => null);
      const found = await byToken(env, body && body.t);
      if (!found || found.rec.status !== 'active') return json({ ok: false, error: 'This settings link is not active.' }, 404, cors);
      const prefs = normalizePrefs(body, await loadDigest(env));
      if (prefs.errors.length) return json({ ok: false, error: prefs.errors.join(' ') }, 400, cors);
      Object.assign(found.rec, { topics: prefs.topics, interests: prefs.interests, frequency: prefs.frequency });
      await save(env, found.key, found.rec);
      return json({ ok: true, topics: prefs.topics, interests: prefs.interests, frequency: prefs.frequency }, 200, cors);
    }
  }
  return json({ ok: false, error: 'Not found.' }, 404, cors);
}

/* Sends due issues in batches; each cron run in the delivery window continues where the last stopped. */
export async function deliver(env, when = Date.now()) {
  const now = stamp(when), today = now.slice(0, 10), weekday = new Date(when).getUTCDay();
  const weeklyDay = Number(env.WEEKLY_DAY ?? 1), batch = Number(env.BATCH || 40);
  const api = (env.API_URL || '').replace(/\/$/, '');
  const run = { at: now, digest: '', due: 0, sent: 0, nothingNew: 0, failed: 0, remaining: 0, note: '' };
  try {
    if (!mailReady(env) || !api) { run.note = 'mail sender or API_URL not configured'; return run; }
    const digest = await loadDigest(env, 0);
    run.digest = digest.generated;
    if (digest.generated < minus(now, STALE_HOURS / 24)) { run.note = 'digest older than ' + STALE_HOURS + ' hours; nothing sent'; return run; }
    const due = [];
    let cursor;
    do {
      const page = await env.SUBS.list({ prefix: 's:', cursor });
      for (const k of page.keys) {
        const m = k.metadata || {};
        if (m.s === 'active' && m.d !== today && (m.f === 'daily' || (m.f === 'weekly' && weekday === weeklyDay))) due.push(k.name);
      }
      cursor = page.list_complete ? null : page.cursor;
    } while (cursor);
    run.due = due.length;
    const oldest = minus(digest.generated, digest.item_days || 10);
    for (const key of due.slice(0, batch)) {
      const rec = await env.SUBS.get(key, 'json');
      if (!rec || rec.status !== 'active' || rec.day === today) continue;
      const window = rec.frequency === 'daily' ? 1 : 7;
      let since = rec.cursor || minus(now, window);
      if (since < oldest) since = oldest;
      const issue = composeIssue({ digest, prefs: rec, since, sentFeatures: rec.features || [], links: links(env, api, rec.token), now });
      if (!issue) { run.nothingNew++; Object.assign(rec, { day: today, cursor: digest.generated, fails: 0 }); await save(env, key, rec); continue; }
      try {
        await sendMail(env, { to: rec.email, subject: issue.subject, text: issue.text, html: issue.html,
          headers: { 'List-Unsubscribe': `<${api}/unsubscribe?t=${rec.token}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } });
        run.sent++;
        if (Number(env.SEND_DELAY_MS) > 0) await new Promise(r => setTimeout(r, Number(env.SEND_DELAY_MS))); // provider rate limit
        Object.assign(rec, { day: today, cursor: digest.generated, last: now, sent: (rec.sent || 0) + 1, fails: 0,
          features: issue.feature ? [issue.feature, ...(rec.features || [])].slice(0, FEATURE_MEMORY) : rec.features || [] });
      } catch (err) {
        run.failed++; run.note = String(err.message || err).slice(0, 120);
        rec.fails = (rec.fails || 0) + 1;
        if (rec.fails >= MAX_FAILS) Object.assign(rec, { day: today, fails: 0 }); // stop retrying today; cursor kept, so nothing is skipped
      }
      await save(env, key, rec);
    }
    run.remaining = Math.max(0, due.length - batch);
  } catch (err) {
    run.note = String(err.message || err).slice(0, 160);
  } finally {
    await env.SUBS.put('run:last', JSON.stringify(run));
  }
  return run;
}

export default {
  async fetch(request, env) {
    try { return await handle(request, env); }
    catch (err) { return json({ ok: false, error: 'The newsletter service had a problem. Try again later.' }, 500, corsHeaders(env, request) || {}); }
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(deliver(env, event.scheduledTime)); },
};
