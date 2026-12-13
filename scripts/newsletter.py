"""Build the public newsletter digest from the screened research index.

The digest lists records first indexed in the past ITEM_DAYS days and up to
FEATURES_PER_TOPIC featured-study candidates per cancer type, preferring those
indexed in the past FEATURE_DAYS days. Every record keeps its
original source link. Featured journal articles are re-checked against PubMed
on every run and dropped if PubMed marks them as retracted or cannot confirm
them. The files written here are public: they never contain subscriber data.
"""
from oncology import *
import hashlib, urllib.parse

OUT = ROOT/'data'/'newsletter'
ITEM_DAYS, FEATURE_DAYS, RECHECK_DAYS, KEEP_DAYS, FEATURES_PER_TOPIC = 10, 45, 7, 400, 6
EUTILS = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi'

# Interests offered to subscribers, each a set of index channels.
INTERESTS = [
    dict(id='papers', label='Journal articles', channels=['papers']),
    dict(id='trials', label='Clinical trials', channels=['trials', 'recruiting', 'results']),
    dict(id='guidance', label='Guidelines & reviews', channels=['guidance']),
    dict(id='news', label='Research news & advances', channels=['news', 'advances', 'clinical', 'teams']),
    dict(id='regulatory', label='Regulatory & industry', channels=['regulatory', 'industry']),
    dict(id='caregivers', label='Caregiver & family research', channels=['caregivers']),
    dict(id='preprints', label='Preprints (not peer reviewed)', channels=['preprints']),
    dict(id='funding', label='Research funding', channels=['funding']),
]
TRIAL_KINDS = {'posted', 'status', 'results', 'update'}
CURATED = {'clinical', 'teams', 'caregivers', 'advances', 'industry', 'regulatory'}
HOSTS = {'paper': {'pubmed.ncbi.nlm.nih.gov'}, 'grant': {'reporter.nih.gov'},
         'preprint': {'doi.org', 'europepmc.org', 'www.biorxiv.org', 'www.medrxiv.org',
                      'www.researchsquare.com', 'www.preprints.org'},
         **{k: {'clinicaltrials.gov'} for k in TRIAL_KINDS}}
RETRACTED = {'retracted publication', 'retraction of publication', 'expression of concern'}

# Featured-study designs, strongest evidence first: (PubMed type, tier, design, caveat).
DESIGNS = [
    ('Practice Guideline', 1, 'Clinical practice guideline', 'Guidelines describe recommended care for defined patient groups. Local practice and individual circumstances differ.'),
    ('Guideline', 1, 'Clinical guideline', 'Guidelines describe recommended care for defined patient groups. Local practice and individual circumstances differ.'),
    ('Consensus Development Conference', 1, 'Consensus statement', 'Consensus statements reflect expert agreement where trial evidence may be limited.'),
    ('Meta-Analysis', 2, 'Meta-analysis', 'Pooled results depend on the quality and similarity of the studies included.'),
    ('Systematic Review', 2, 'Systematic review', 'Pooled results depend on the quality and similarity of the studies included.'),
    ('Randomized Controlled Trial', 3, 'Randomized controlled trial', 'Results apply to the patients, treatments and settings studied.'),
    ('Clinical Trial, Phase III', 3, 'Phase 3 clinical trial', 'Results apply to the patients, treatments and settings studied.'),
    ('Clinical Trial, Phase II', 4, 'Phase 2 clinical trial', 'Phase 2 trials assess activity and safety in limited groups. They do not by themselves establish benefit over standard treatment.'),
    ('Clinical Trial, Phase I', 5, 'Phase 1 clinical trial', 'Phase 1 trials assess safety and dosing in small groups. They are not designed to show benefit.'),
    ('Clinical Trial', 5, 'Clinical trial report', 'Read the trial design, size and comparison group before drawing conclusions.'),
    ('Clinical trial report', 5, 'Clinical trial report', 'Read the trial design, size and comparison group before drawing conclusions.'),
    ('Multicenter Study', 6, 'Multicenter study', 'Check the article for the study design and whether it used a comparison group.'),
    ('Observational Study', 6, 'Observational study', 'Observational studies can show associations but not cause and effect.'),
    ('Comparative Study', 6, 'Comparative study', 'Comparative studies without randomization can show associations but not cause and effect.'),
    ('Review', 7, 'Review article', 'A review summarizes earlier studies and does not report new patient data.'),
    ('Journal article', 8, 'Journal article', 'Read the full article for the study design, size and limitations.'),
]
CURATED_TIER = {'regulatory': 1, 'clinical': 2, 'caregivers': 4, 'advances': 4}


def uid(url):
    return hashlib.sha1(url.rstrip('/').encode()).hexdigest()[:12]


def stamp_days(stamp, days):
    t = dt.datetime.strptime(stamp, '%Y-%m-%dT%H:%MZ') - dt.timedelta(days=days)
    return t.strftime('%Y-%m-%dT%H:%MZ')


def long_date(d):
    v = dt.date.fromisoformat(d)
    return v.strftime('%b ') + str(v.day) + v.strftime(', %Y')


def check(item, keys, now):
    """Return why a record cannot appear in a newsletter, or '' if it passes."""
    url = item.get('url', '')
    host = urllib.parse.urlparse(url).netloc.lower()
    kind = item.get('kind')
    if not url.startswith('https://') or not host: return 'source link is not HTTPS'
    if not (item.get('title') or '').strip(): return 'missing title'
    if not item.get('source'): return 'missing source name'
    if kind not in CURATED and kind not in HOSTS: return 'unknown record type'
    if kind in HOSTS and host not in HOSTS[kind]: return 'unexpected source host for record type'
    try:
        if item['date'] > now[:10]: return 'record date is in the future'
        dt.date.fromisoformat(item['date'])
    except (KeyError, ValueError): return 'invalid record date'
    if not item.get('topics') or not set(item['topics']) <= keys: return 'unknown cancer type'
    return ''


def evidence(item):
    kind = item['kind']
    if kind == 'paper': return 'Journal article indexed in PubMed'
    if kind == 'preprint': return 'Preprint posted to ' + item['source'] + ', not peer reviewed'
    if kind == 'grant': return 'NIH RePORTER funding record'
    if kind == 'results': return 'Results posted to ClinicalTrials.gov, not necessarily peer reviewed'
    if kind in TRIAL_KINDS: return 'ClinicalTrials.gov registry record'
    return 'Verified announcement from ' + item['source']


def design(types):
    for pubtype, tier, name, caveat in DESIGNS:
        if pubtype in types: return tier, name, caveat
    return DESIGNS[-1][1:]


def pubmed_check(pmids):
    """Confirm PMIDs in PubMed. Returns {pmid: dict(ok, title, reason)}; raises on network failure."""
    found = {}
    for i in range(0, len(pmids), 180):
        batch = pmids[i:i+180]
        res = get(EUTILS, dict(db='pubmed', retmode='json', id=','.join(batch)))['result']
        for p in batch:
            r = res.get(p) or {}
            types = {t.lower() for t in r.get('pubtype', [])}
            if not r or r.get('error'): found[p] = dict(ok=False, reason='not found in PubMed')
            elif types & RETRACTED: found[p] = dict(ok=False, reason='marked in PubMed as ' + ', '.join(sorted(types & RETRACTED)))
            else: found[p] = dict(ok=True, title=r.get('title', ''))
    return found


def same_title(a, b):
    n = lambda s: re.sub(r'[\W_]+', '', (s or '').casefold())
    a, b = n(a), n(b)
    return bool(a and b) and (a[:60] == b[:60])


def build(now=NOW, latest=None, pubs=None, state=None, verify=pubmed_check):
    latest = latest if latest is not None else read('latest')
    pubs = {p['pmid']: p for p in (pubs if pubs is not None else read('pubs').get('items', []))}
    path = OUT/'state.json'
    if state is None: state = json.loads(path.read_text()) if path.exists() else {}
    seen, checks = dict(state.get('seen', {})), dict(state.get('verified', {}))
    bootstrap = not seen
    keys = {v['id'] for row in TOPICS for v in [row] + row['children']}
    item_cut, feature_cut, keep_cut = stamp_days(now, ITEM_DAYS), stamp_days(now, FEATURE_DAYS), stamp_days(now, KEEP_DAYS)
    items, excluded, candidates = [], [], []
    for n in latest.get('items', []):
        key = n['url'].rstrip('/')
        if key not in seen:
            # First run: date records by their source date so the archive is not reported as new.
            seen[key] = min(now, n['date'] + 'T12:00Z') if bootstrap else now
        reason = check(n, keys, now)
        if reason:
            excluded.append(dict(url=n['url'], reason=reason)); continue
        rec = dict(id=uid(n['url']), seen=seen[key], date=n['date'], kind=n['kind'], label=n['label'], title=n['title'],
                   url=n['url'], source=n['source'], topics=n['topics'], channels=n['channels'],
                   summary=n.get('summary', ''), evidence=evidence(n))
        if rec['seen'] > item_cut: items.append(rec)
        candidates.append((n, rec))
    seen = {k: v for k, v in seen.items() if v > keep_cut}
    # Featured-study candidates and their PubMed confirmation.
    pmids = sorted({n['url'].rstrip('/').rsplit('/', 1)[-1] for n, _ in candidates if n['kind'] == 'paper'})
    report = dict(requested=len(pmids), confirmed=0, rejected=0, unavailable=0, error='')
    try:
        fresh = verify(pmids) if pmids else {}
        for p, r in fresh.items(): checks[p] = dict(r, checked=now)
    except Exception as exc:  # keep recent confirmations; never treat an unchecked record as verified
        report['error'] = type(exc).__name__ + ': ' + str(exc)[:160]
    recheck = stamp_days(now, RECHECK_DAYS)
    features = []
    for n, rec in candidates:
        f = dict(rec)
        if n['kind'] == 'paper':
            pmid = n['url'].rstrip('/').rsplit('/', 1)[-1]
            meta, c = pubs.get(pmid), checks.get(pmid)
            if not meta or not c or c.get('checked', '') <= recheck:
                report['unavailable'] += 1; continue
            if not c['ok'] or (c.get('title') and not same_title(c['title'], n['title'])):
                report['rejected'] += 1
                excluded.append(dict(url=n['url'], reason=c.get('reason') or 'PubMed title does not match')); continue
            report['confirmed'] += 1
            tier, name, caveat = design(meta['types'])
            links = [dict(label='PubMed record', url=n['url'])]
            if meta.get('doi'): links.append(dict(label='Publisher version (DOI)', url='https://doi.org/' + meta['doi']))
            if meta.get('pmc'): links.append(dict(label='Full text in PubMed Central', url='https://pmc.ncbi.nlm.nih.gov/articles/' + meta['pmc'] + '/'))
            names = [a for a in meta.get('authors', '').split(' … ') if a]
            who = ('Authors: ' + ' and '.join(names) if len(names) < 2 else 'First and last authors: ' + ', '.join(names)) + ('; ' + str(meta['nauth']) + ' authors in total.' if meta.get('nauth', 0) > 2 else '.')
            f.update(tier=tier, design=name, caveat=caveat, links=links,
                     about=(who if names else '') + (' Full text is openly available in PubMed Central.' if meta.get('pmc') else ''),
                     verification='PubMed record ' + pmid + ' confirmed on ' + long_date(c['checked'][:10]) + '; not marked as retracted.')
        elif n['kind'] in CURATED_TIER and n.get('summary'):
            f.update(tier=CURATED_TIER[n['kind']], design=n['label'], caveat='', links=[dict(label=n['source'], url=n['url'])],
                     about=n['summary'], verification='Checked against the original announcement from ' + n['source'] + '.')
        elif n['kind'] == 'results' and n.get('trial'):
            f.update(tier=5, design='Trial results posted', links=[dict(label='ClinicalTrials.gov ' + n['trial'], url=n['url'] + '?tab=results')],
                     caveat='Posted registry results have not necessarily been peer reviewed.',
                     about='Results for ' + n['trial'] + ' were posted to ClinicalTrials.gov on ' + long_date(n['date']) + '. ' + (n.get('summary') or ''),
                     verification='Registry record ' + n['trial'] + ' retrieved from the ClinicalTrials.gov API.')
        else:
            continue
        features.append(f)
    checks = {p: c for p, c in checks.items() if c.get('checked', '') > keep_cut}
    items.sort(key=lambda r: (r['seen'], r['date']), reverse=True)
    # Recent studies first (strongest design, then newest); older studies only fill cancer types
    # that have too few recent candidates, so every type can carry a featured study.
    features.sort(key=lambda r: (r['seen'], r['date']), reverse=True)
    features.sort(key=lambda r: (r['seen'] <= feature_cut, r['tier']))
    # Keep the leading candidates for every cancer type so each subscriber can be matched.
    keep, per = set(), {}
    for f in features:
        for t in f['topics']:
            if per.get(t, 0) < FEATURES_PER_TOPIC: per[t] = per.get(t, 0) + 1; keep.add(f['id'])
    features = [{k: v for k, v in f.items() if k not in ('label', 'evidence')} for f in features if f['id'] in keep]
    digest = dict(version=1, generated=now, index_updated=latest.get('updated', ''), sources=latest.get('sources', {}),
                  item_days=ITEM_DAYS, feature_days=FEATURE_DAYS, topics=TOPICS, interests=INTERESTS,
                  items=items, features=features,
                  checks=dict(records=len(latest.get('items', [])), excluded=len(excluded), pubmed=report),
                  excluded=excluded[:200])
    return digest, dict(seen=seen, verified=checks)


def save(digest, state):
    OUT.mkdir(parents=True, exist_ok=True)
    for name, data in [('digest', digest), ('state', state)]:
        tmp = OUT/(name + '.tmp')
        tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), sort_keys=name == 'state') + '\n')
        tmp.replace(OUT/(name + '.json'))


if __name__ == '__main__':
    digest, state = build()
    save(digest, state)
    c = digest['checks']
    print('newsletter digest:', len(digest['items']), 'new records,', len(digest['features']), 'featured candidates,',
          c['excluded'], 'excluded; PubMed', c['pubmed'], flush=True)
    if c['pubmed']['error']: print('::warning::PubMed confirmation unavailable: ' + c['pubmed']['error'], flush=True)
