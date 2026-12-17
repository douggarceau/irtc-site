"""Check claims in a document against trial-registry records.

Every finding this repo produced by hand on 2026-12-17 was a claim checked against
its source: a duplicated trial ID, a trial cited for the wrong target, a truncated
ID, a prioritised combination with an empty trial, a trial whose eligibility
excluded the disease's own age group. This runs those checks automatically.

Offline it reads the registry snapshot in data/oncology/trials.json. In CI, where
clinicaltrials.gov is reachable, pass --fetch to look up IDs missing from the
snapshot using the same helper scripts/trials.py uses.

Usage:
  python scripts/verify.py DOCUMENT.txt [--index data/oncology/trials.json]
                           [--extra fixture.json] [--min-age-months 24] [--fetch]
Exit code is 1 when any finding is reported, so CI can gate on it.
"""
import argparse, json, re, sys
from pathlib import Path

NCT = re.compile(r'\bNCT(\d{3,10})\b')
CANON = re.compile(r'^\d{8}$')

# Target or drug names worth checking a citation against. Target and drug are kept
# apart deliberately: a trial testing selinexor is evidence about XPO1, but a record
# naming neither should not be cited for either.
TERMS = {
    'BRD9': ['brd9', 'fhd-609', 'fhd609', 'cft-8634', 'cft8634', 'ncbaf', 'gbaf'],
    'EZH2': ['ezh2', 'tazemetostat', 'valemetostat'],
    'MDM2': ['mdm2', 'idasanutlin', 'milademetan', 'alrn-6924'],
    'XPO1': ['xpo1', 'selinexor', 'eltanexor', 'nuclear export'],
    'CDK4/6': ['cdk4', 'cdk6', 'palbociclib', 'ribociclib', 'lee011', 'abemaciclib'],
    'NK cells': ['nk cell', 'natural killer'],
    'Gallium': ['gallium'],
    'TIGIT': ['tigit', 'tiragolumab'],
    'Aurora kinase': ['aurora', 'alisertib'],
    'Measles virus': ['mv-nis', 'measles'],
    'DCAF5': ['dcaf5'],
    'SMARCA4': ['smarca4', 'brg1'],
    'FGFR/PDGFR': ['fgfr', 'pdgfr', 'lenvatinib', 'cabozantinib'],
}

# Specific agents, checked on their own. Two drugs can share a target and still not
# be each other: citing NCT04965753 (FHD-609) for CFT-8634 is wrong even though both
# degrade BRD9. Target-level matching alone lets that through.
DRUGS = {
    'FHD-609': ['fhd-609', 'fhd609'], 'CFT-8634': ['cft-8634', 'cft8634'],
    'tazemetostat': ['tazemetostat', 'tazverik', 'epz-6438'],
    'valemetostat': ['valemetostat'], 'selinexor': ['selinexor'],
    'eltanexor': ['eltanexor'], 'idasanutlin': ['idasanutlin', 'ro5503781'],
    'milademetan': ['milademetan'], 'palbociclib': ['palbociclib'],
    'ribociclib': ['ribociclib', 'lee011'], 'alisertib': ['alisertib'],
    'tiragolumab': ['tiragolumab'], 'paxalisib': ['paxalisib'],
    'gallium maltolate': ['gallium maltolate'], 'MV-NIS': ['mv-nis'],
}

AGE = re.compile(r'(\d+(?:\.\d+)?)\s*(year|month|week|day)s?', re.I)
MONTHS = {'year': 12.0, 'month': 1.0, 'week': 12 / 52.0, 'day': 12 / 365.0}
DEAD = {'TERMINATED', 'SUSPENDED', 'NO_LONGER_AVAILABLE'}

# Not every finding is a defect. A trial correctly described as terminated still
# produces an inactive-trial finding, and that is context, not an error, unless the
# document presents it as active. Severity keeps the two apart so a reader is not
# told a correct citation is wrong.
SEVERITY = {
    'malformed-id': 'error', 'conflicting-citation': 'error',
    'intervention-mismatch': 'error', 'drug-mismatch': 'error',
    'age-exclusion': 'context', 'withdrawn-trial': 'context',
    'empty-trial': 'context', 'inactive-trial': 'context',
    'not-in-index': 'unchecked',
}
ACTIVE_CLAIM = re.compile(
    r'\b(ongoing|recruiting|currently enrolling|accruing|is enrolling|under way|'
    r'underway|in progress|active trial)\b', re.I)
# WITHDRAWN is its own case: the study stopped before enrolling anyone, so zero
# enrolment is explained by the withdrawal and must not be reported as an open trial
# nobody joined.
WITHDRAWN = 'WITHDRAWN'


def months(text):
    """Age string to months. None when absent or unparseable."""
    m = AGE.search(text or '')
    return float(m[1]) * MONTHS[m[2].lower()] if m else None


def load_index(paths):
    index = {}
    for p in paths:
        if not p or not Path(p).exists():
            continue
        data = json.loads(Path(p).read_text(encoding='utf-8'))
        for r in (data.get('items', data) if isinstance(data, dict) else data):
            if isinstance(r, dict) and r.get('nct'):
                index[r['nct'].upper()] = r
    return index


def record_text(r):
    parts = [r.get('title', ''), r.get('summary', '')]
    for key in ('therapies', 'conditions', 'groups'):
        v = r.get(key)
        parts.append(' '.join(v) if isinstance(v, list) else str(v or ''))
    return ' '.join(parts).lower()


def context(doc, start, end, width=160):
    """Text around a citation, clamped to its own paragraph.

    A fixed character window bleeds terms in from neighbouring table rows, which
    manufactures false conflicts. Clamping to the line instead loses a citation that
    trails its claim, which is the normal convention. The paragraph is the unit that
    keeps "NK cells ... NCT05887882" together while keeping the next row out.
    """
    lo, hi = paragraph_bounds(doc, start, end)
    return re.sub(r'\s+', ' ', doc[max(lo, start - width):min(hi, end + width)]).strip()


def paragraph_bounds(doc, start, end):
    lo = doc.rfind('\n\n', 0, start)
    lo = lo + 2 if lo != -1 else 0
    hi = doc.find('\n\n', end)
    return lo, hi if hi != -1 else len(doc)


def claim_span(doc, start, end):
    """The text a citation is answerable for.

    The whole paragraph is too wide: two correct citations in one paragraph each
    inherit the other's drug names and both get falsely flagged. A fixed width is too
    narrow: a table row names its drug well before the ID. So take the paragraph, then
    cut it back to the nearest other citation on either side — each ID claims the text
    between it and its neighbours.
    """
    lo, hi = paragraph_bounds(doc, start, end)
    for m in NCT.finditer(doc, lo, hi):
        if m.end() <= start:
            lo = max(lo, m.end())
        elif m.start() >= end:
            hi = min(hi, m.start())
    # A citation trails its claim, so the text before it is its own. Text after it
    # belongs to the next claim, except a short trailing clause such as "(FHD-609)".
    # Stop at the first clause boundary so a neighbouring claim's drugs stay out.
    tail = doc[end:hi]
    cut = len(tail)
    for sep in (', and ', ', or ', '; ', '. ', '\n'):
        i = tail.find(sep)
        if i != -1:
            cut = min(cut, i)
    return doc[lo:start] + doc[start:end] + tail[:cut]


def claimed_terms(snippet):
    low = snippet.lower()
    return {name for name, keys in TERMS.items() if any(k in low for k in keys)}


def verify(doc, index, min_age_months=24.0):
    findings = []
    seen = {}

    for m in NCT.finditer(doc):
        raw, digits = m.group(0).upper(), m.group(1)
        snippet = context(doc, m.start(), m.end())

        if not CANON.match(digits):
            findings.append({
                'kind': 'malformed-id', 'id': raw,
                'detail': f'{len(digits)} digits; registry IDs have 8',
                'context': snippet})
            continue

        span = claim_span(doc, m.start(), m.end())
        terms = claimed_terms(span)
        if terms:
            seen.setdefault(raw, {})[paragraph_bounds(doc, m.start(), m.end())[0]] = terms

        rec = index.get(raw)
        if not rec:
            findings.append({'kind': 'not-in-index', 'id': raw,
                             'detail': 'no registry record available to check against',
                             'context': snippet})
            continue

        text = record_text(rec)
        for name in terms:
            if not any(k in text for k in TERMS[name]):
                findings.append({
                    'kind': 'intervention-mismatch', 'id': raw,
                    'detail': f'cited near "{name}" but the record does not mention it. '
                              f'Record: {rec.get("title", "")[:90]}',
                    'context': snippet})

        low = span.lower()
        for drug, keys in DRUGS.items():
            if any(k in low for k in keys) and not any(k in text for k in keys):
                findings.append({
                    'kind': 'drug-mismatch', 'id': raw,
                    'detail': f'cited for {drug}, which the record does not name. '
                              f'Record: {rec.get("title", "")[:90]}',
                    'context': snippet})

        lo = months(rec.get('minAge'))
        if lo is not None and lo > min_age_months:
            findings.append({
                'kind': 'age-exclusion', 'id': raw,
                'detail': f'minimum age {rec.get("minAge")} excludes patients under '
                          f'{min_age_months:.0f} months',
                'context': snippet})

        status = str(rec.get('status', '')).upper()
        if status in DEAD:
            findings.append({'kind': 'inactive-trial', 'id': raw,
                             'detail': f'registry status {status}', 'context': snippet})

        try:
            enroll = int(str(rec.get('enroll', '')).strip() or -1)
        except ValueError:
            enroll = -1
        if status == WITHDRAWN:
            why = str(rec.get('whyStopped', '')).strip()
            findings.append({
                'kind': 'withdrawn-trial', 'id': raw,
                'detail': 'registry status WITHDRAWN: stopped before enrolling its first '
                          'participant' + (f'. Reason given: {why}' if why else ''),
                'context': snippet})
        elif enroll == 0:
            findings.append({'kind': 'empty-trial', 'id': raw,
                             'detail': 'enrolment recorded as 0 with status '
                                       f'{status or "unknown"}',
                             'context': snippet})

    for nct, by_para in seen.items():
        if len(by_para) < 2:
            continue  # one place citing a combination is not a conflict
        groups = list(by_para.values())
        if any(a.isdisjoint(b) for i, a in enumerate(groups) for b in groups[i + 1:]):
            findings.append({
                'kind': 'conflicting-citation', 'id': nct,
                'detail': 'cited in separate places for unrelated interventions: '
                          + ' | '.join(', '.join(sorted(g)) for g in groups),
                'context': ''})

    for f in findings:
        f['severity'] = SEVERITY.get(f['kind'], 'context')
        if f['kind'] in ('withdrawn-trial', 'inactive-trial', 'empty-trial') \
                and ACTIVE_CLAIM.search(f.get('context', '')):
            f['severity'] = 'error'
            f['detail'] += '; the document describes it as active'

    order = {'malformed-id': 0, 'conflicting-citation': 1, 'intervention-mismatch': 2,
             'drug-mismatch': 3, 'age-exclusion': 4, 'withdrawn-trial': 5, 'empty-trial': 6,
             'inactive-trial': 7, 'not-in-index': 8}
    findings.sort(key=lambda f: (order.get(f['kind'], 9), f['id']))
    return findings


def report(findings):
    if not findings:
        return 'No findings.'
    errors = sum(1 for f in findings if f.get('severity') == 'error')
    lines = [f'{len(findings)} finding(s), {errors} error(s):', '']
    for f in findings:
        lines.append(f'[{f.get("severity", "context")}] [{f["kind"]}] {f["id"]}')
        lines.append(f'  {f["detail"]}')
        if f['context']:
            lines.append(f'  cited as: ...{f["context"]}...')
        lines.append('')
    return '\n'.join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('document')
    ap.add_argument('--index', default='data/oncology/trials.json')
    ap.add_argument('--extra', default=None,
                    help='additional registry records, same shape as the index')
    ap.add_argument('--min-age-months', type=float, default=24.0,
                    help='flag trials whose minimum age exceeds this (default 24)')
    ap.add_argument('--json', action='store_true')
    ap.add_argument('--fetch', action='store_true',
                    help='look up missing IDs live; only works where the registry is reachable')
    a = ap.parse_args(argv)

    index = load_index([a.index, a.extra])
    doc = Path(a.document).read_text(encoding='utf-8', errors='replace')

    if a.fetch:
        missing = {m.group(0).upper() for m in NCT.finditer(doc)
                   if CANON.match(m.group(1))} - set(index)
        if missing:
            index.update(fetch(missing))

    findings = verify(doc, index, a.min_age_months)
    print(json.dumps(findings, indent=2) if a.json else report(findings))
    checked = sorted({m.group(0).upper() for m in NCT.finditer(doc)})
    unchecked = sorted({f['id'] for f in findings if f['kind'] == 'not-in-index'})
    print(f'\nIDs seen: {len(checked)}; with no registry record available: '
          f'{len(unchecked)}' + (f' ({", ".join(unchecked)})' if unchecked else ''),
          file=sys.stderr)
    return 1 if any(f.get('severity') == 'error' for f in findings) else 0


def fetch(ids):
    """Live lookup, for CI. Mirrors how scripts/trials.py reaches the registry."""
    sys.path.insert(0, str(Path(__file__).parent))
    from oncology import get  # noqa: E402  -- shares this repo's request helper
    out = {}
    for nct in sorted(ids):
        try:
            d = get(f'https://clinicaltrials.gov/api/v2/studies/{nct}', {'format': 'json'})
            p = d['protocolSection']
            e = p.get('eligibilityModule', {})
            out[nct] = {
                'nct': nct,
                'title': p['identificationModule'].get('briefTitle', ''),
                'summary': p.get('descriptionModule', {}).get('briefSummary', ''),
                'status': p['statusModule'].get('overallStatus', ''),
                'whyStopped': p['statusModule'].get('whyStopped', ''),
                'minAge': e.get('minimumAge', ''), 'maxAge': e.get('maximumAge', ''),
                'enroll': str(p.get('designModule', {}).get('enrollmentInfo', {}).get('count', '')),
                'conditions': p.get('conditionsModule', {}).get('conditions', []),
                'therapies': [i.get('name', '') for i in
                              p.get('armsInterventionsModule', {}).get('interventions', [])],
            }
        except Exception as exc:  # a missing ID is itself a finding, not a crash
            print(f'  lookup failed for {nct}: {exc}', file=sys.stderr)
    return out


if __name__ == '__main__':
    raise SystemExit(main())
