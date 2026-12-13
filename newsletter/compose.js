/* Enclave newsletter composer. Shared by the subscription service and the site preview.
   Input: the public digest (data/newsletter/digest.json) and one subscriber's settings.
   Output: an issue with only (1) newly indexed records that match the settings, each linked to
   its original source, and (2) one featured study chosen by evidence level. No other content. */

export const FREQUENCIES = { daily: 'Daily', weekly: 'Weekly' };
export const MAX_ITEMS = { daily: 30, weekly: 60 };
export const SECTIONS = [
  ['news', 'Research news and advances', r => ['clinical', 'advances', 'regulatory', 'industry', 'teams', 'caregivers'].includes(r.kind)],
  ['trials', 'Clinical trials', r => ['posted', 'status', 'update', 'results'].includes(r.kind)],
  ['guidance', 'Guidelines and reviews', r => r.kind === 'paper' && r.channels.includes('guidance')],
  ['papers', 'Journal articles', r => r.kind === 'paper'],
  ['preprints', 'Preprints (not peer reviewed)', r => r.kind === 'preprint'],
  ['funding', 'Research funding', r => r.kind === 'grant'],
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function longDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  return m ? `${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}` : '';
}
export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SHOW_EVIDENCE = new Set(['results', 'clinical', 'advances', 'regulatory', 'industry', 'teams', 'caregivers']);
const evidenceLine = r => (SHOW_EVIDENCE.has(r.kind) ? r.evidence : '');
export const safeUrl = u => (typeof u === 'string' && /^https:\/\/[^\s<>"']+$/.test(u) ? u : '');

export function topicLabels(digest) {
  const labels = { all: 'All pediatric cancer types' };
  for (const t of digest.topics || []) for (const x of [t, ...(t.children || [])]) labels[x.id] = x.label;
  return labels;
}

/* Keep only known topics and interests; reject anything else. */
export function normalizePrefs(p, digest) {
  const labels = topicLabels(digest);
  const interestIds = (digest.interests || []).map(i => i.id);
  const uniq = a => [...new Set(Array.isArray(a) ? a.map(String) : [])];
  let topics = uniq(p && p.topics).filter(t => Object.hasOwn(labels, t));
  if (topics.includes('all')) topics = ['all'];
  const interests = uniq(p && p.interests).filter(i => interestIds.includes(i));
  const frequency = Object.hasOwn(FREQUENCIES, p && p.frequency) ? p.frequency : '';
  const errors = [];
  if (!topics.length) errors.push('Choose at least one cancer type.');
  if (!interests.length) errors.push('Choose at least one kind of research.');
  if (!frequency) errors.push('Choose daily or weekly delivery.');
  return { topics, interests, frequency, errors };
}

function channelsFor(digest, interests) {
  const set = new Set();
  for (const i of digest.interests || []) if (interests.includes(i.id)) i.channels.forEach(c => set.add(c));
  return set;
}
export function topicMatch(record, prefs) {
  return prefs.topics.includes('all') || record.topics.some(t => prefs.topics.includes(t));
}

/* New records for this subscriber: first indexed after `since`, matching cancer type and interest. */
export function selectItems(digest, prefs, since) {
  const channels = channelsFor(digest, prefs.interests);
  return (digest.items || []).filter(r => r.seen > since && topicMatch(r, prefs) && r.channels.some(c => channels.has(c)) && safeUrl(r.url));
}

/* One featured study: matching cancer type, not sent before; matching interests first; digest order = evidence rank. */
export function selectFeature(digest, prefs, exclude = []) {
  const channels = channelsFor(digest, prefs.interests);
  const pool = (digest.features || []).filter(f => topicMatch(f, prefs) && !exclude.includes(f.id) && f.links?.every(l => safeUrl(l.url)));
  return pool.find(f => (f.channels || []).some(c => channels.has(c))) || pool[0] || null;
}

function grouped(items) {
  const out = [], used = new Set();
  for (const [id, title, test] of SECTIONS) {
    const list = items.filter(r => !used.has(r.id) && test(r));
    list.forEach(r => used.add(r.id));
    if (list.length) out.push({ id, title, items: list.sort((a, b) => (b.date + b.seen).localeCompare(a.date + a.seen)) });
  }
  return out;
}

export function topicSummary(digest, prefs) {
  const labels = topicLabels(digest);
  return prefs.topics.map(t => labels[t]).filter(Boolean).join('; ');
}

const FOOTER = 'Enclave lists public research records for information only. It does not give medical advice. Decisions about an individual’s care belong with their care team.';

/* Returns null when nothing new matches: an issue is never sent without new research. */
export function composeIssue({ digest, prefs, since, sentFeatures = [], links, now = digest.generated }) {
  const fresh = selectItems(digest, prefs, since);
  if (!fresh.length) return null;
  const feature = selectFeature(digest, prefs, sentFeatures);
  const listed = fresh.filter(r => !feature || r.id !== feature.id);
  const cap = MAX_ITEMS[prefs.frequency] || MAX_ITEMS.weekly;
  const shown = listed.slice(0, cap), extra = listed.length - shown.length;
  const sections = grouped(shown);
  const total = fresh.length;
  const kind = FREQUENCIES[prefs.frequency];
  const day = longDate(now);
  const subject = `Enclave ${kind.toLowerCase()} research update · ${total} new record${total === 1 ? '' : 's'} · ${day}`;
  const topics = topicSummary(digest, prefs);
  const intro = `${total} new record${total === 1 ? '' : 's'} first indexed by Enclave since ${longDate(since) || 'your last update'}.`;
  const more = extra > 0 ? `${extra} more matching record${extra === 1 ? ' is' : 's are'} listed on Enclave: ${links.site}` : '';

  const t = [`Enclave · Pediatric oncology research`, `${kind} update · ${day}`, '', `Your topics: ${topics}`, intro, ''];
  if (feature) {
    t.push('FEATURED STUDY', feature.title, [feature.design, feature.source, longDate(feature.date)].filter(Boolean).join(' · '), ...(feature.about ? [feature.about] : []));
    if (feature.caveat) t.push('Limitations: ' + feature.caveat);
    t.push('Verification: ' + feature.verification, ...feature.links.map(l => `${l.label}: ${l.url}`), '');
  }
  if (sections.length) t.push('NEW RESEARCH');
  for (const s of sections) {
    t.push('', `${s.title} (${s.items.length})`);
    for (const r of s.items) t.push(`- ${r.title}`, `  ${[r.label, r.source, longDate(r.date)].join(' · ')}`, ...(r.summary ? [`  ${r.summary}`] : []), ...(evidenceLine(r) ? [`  ${evidenceLine(r)}`] : []), `  ${r.url}`);
  }
  if (more) t.push('', more);
  t.push('', '—', FOOTER, `Change topics or frequency: ${links.manage}`, `Unsubscribe: ${links.unsubscribe}`);

  const h = escapeHtml, a = (href, text, style = '') => safeUrl(href) ? `<a href="${h(href)}" style="color:#13294A;${style}">${h(text)}</a>` : h(text);
  const small = 'font:13px/1.5 Arial,Helvetica,sans-serif;color:#4A5568;margin:2px 0';
  const html = [`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${h(subject)}</title></head>`,
    `<body style="margin:0;padding:0;background:#EEF1F5"><div style="display:none;max-height:0;overflow:hidden">${h(intro)}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EEF1F5"><tr><td align="center" style="padding:16px 8px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#FFFFFF;border:1px solid #D2D6DB">`,
    `<tr><td style="background:#0A1428;padding:20px 24px"><div style="font:700 26px/1.2 Georgia,'Times New Roman',serif;color:#F3E9D2">Enclave</div>`,
    `<div style="font:600 13px/1.5 Arial,Helvetica,sans-serif;color:#D2D6DB">Pediatric oncology research · ${h(kind)} update · ${h(day)}</div></td></tr>`,
    `<tr><td style="padding:20px 24px 4px;font:16px/1.55 Georgia,serif;color:#0A1428"><p style="margin:0 0 6px"><b>Your topics:</b> ${h(topics)}</p><p style="margin:0">${h(intro)}</p></td></tr>`];
  if (feature) {
    html.push(`<tr><td style="padding:16px 24px 4px"><div style="border-left:4px solid #C8102E;background:#F7F4EC;padding:14px 16px">`,
      `<div style="font:700 12px/1.4 Arial,Helvetica,sans-serif;letter-spacing:.08em;color:#8A1C2B;text-transform:uppercase">Featured study</div>`,
      `<div style="font:700 19px/1.35 Georgia,serif;margin:6px 0">${a(feature.links[0].url, feature.title, 'text-decoration:none')}</div>`,
      `<p style="${small}">${h([feature.design, feature.source, longDate(feature.date)].filter(Boolean).join(' · '))}</p>`,
      feature.about ? `<p style="font:15px/1.55 Georgia,serif;color:#0A1428;margin:8px 0">${h(feature.about)}</p>` : '',
      feature.caveat ? `<p style="${small}"><b>Limitations:</b> ${h(feature.caveat)}</p>` : '',
      `<p style="${small}"><b>Verification:</b> ${h(feature.verification)}</p>`,
      `<p style="${small}">${feature.links.map(l => a(l.url, l.label)).join(' · ')}</p></div></td></tr>`);
  }
  for (const s of sections) {
    html.push(`<tr><td style="padding:18px 24px 0"><h2 style="font:700 18px/1.3 Georgia,serif;color:#0A1428;margin:0;padding-bottom:6px;border-bottom:1px solid #D2D6DB">${h(s.title)} <span style="font:600 13px Arial,Helvetica,sans-serif;color:#4A5568">(${s.items.length})</span></h2>`);
    for (const r of s.items) {
      html.push(`<div style="padding:10px 0;border-bottom:1px solid #EEF1F5"><div style="font:700 16px/1.4 Georgia,serif">${a(r.url, r.title, 'text-decoration:none')}</div>`,
        `<p style="${small}">${h([r.label, r.source, longDate(r.date)].join(' · '))}</p>`,
        r.summary ? `<p style="font:14px/1.5 Georgia,serif;color:#1F2937;margin:4px 0">${h(r.summary)}</p>` : '',
        evidenceLine(r) ? `<p style="${small}">${h(evidenceLine(r))}</p>` : '', '</div>');
    }
    html.push('</td></tr>');
  }
  if (more) html.push(`<tr><td style="padding:12px 24px 0;font:14px/1.5 Georgia,serif;color:#0A1428">${h(extra)} more matching record${extra === 1 ? ' is' : 's are'} listed on ${a(links.site, 'Enclave')}.</td></tr>`);
  html.push(`<tr><td style="padding:20px 24px 22px"><p style="${small}">${h(FOOTER)}</p>`,
    `<p style="${small}">${a(links.manage, 'Change topics or frequency')} · ${a(links.unsubscribe, 'Unsubscribe')}</p></td></tr>`,
    '</table></td></tr></table></body></html>');
  return { subject, text: t.join('\n'), html: html.filter(Boolean).join(''), items: shown.map(r => r.id), feature: feature ? feature.id : '', count: total };
}

function simple(subject, heading, paragraphs, actions) {
  const h = escapeHtml;
  const text = [heading, '', ...paragraphs, '', ...actions.map(([label, url]) => `${label}: ${url}`)].join('\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${h(subject)}</title></head><body style="margin:0;background:#EEF1F5">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:16px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #D2D6DB">` +
    `<tr><td style="background:#0A1428;padding:18px 24px;font:700 24px Georgia,serif;color:#F3E9D2">Enclave</td></tr><tr><td style="padding:20px 24px;font:16px/1.55 Georgia,serif;color:#0A1428">` +
    `<h1 style="font:700 20px/1.3 Georgia,serif;margin:0 0 12px">${h(heading)}</h1>${paragraphs.map(p => `<p style="margin:0 0 12px">${h(p)}</p>`).join('')}` +
    actions.map(([label, url], i) => safeUrl(url) ? `<p style="margin:0 0 10px"><a href="${h(url)}" style="${i ? 'color:#13294A' : 'display:inline-block;background:#0A1428;color:#F3E9D2;padding:10px 16px;text-decoration:none;font:700 15px Arial,Helvetica,sans-serif'}">${h(label)}</a></p>` : '').join('') +
    `</td></tr></table></td></tr></table></body></html>`;
  return { subject, text, html };
}

export function composeConfirm({ digest, prefs, links }) {
  return simple('Confirm your Enclave newsletter subscription', 'Confirm your subscription',
    [`Topics: ${topicSummary(digest, prefs)}.`, `Delivery: ${FREQUENCIES[prefs.frequency].toLowerCase()}.`,
      'If you did not ask for this newsletter, ignore this message. You will not be subscribed, and the request expires in 7 days.'],
    [['Confirm subscription', links.confirm]]);
}

export function composeManageLink({ links }) {
  return simple('Your Enclave newsletter settings', 'Change or cancel your subscription',
    ['Use the links below to change your cancer types, research interests or delivery frequency, or to unsubscribe.',
      'If you did not ask for this message, ignore it. Nothing has changed.'],
    [['Change settings', links.manage], ['Unsubscribe', links.unsubscribe]]);
}
