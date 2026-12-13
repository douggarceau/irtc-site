"""Queue papers for reading. No automatic eligibility determination or publication."""
import json
from pathlib import Path
import re
import sys
from catalogue import articles, search, sha, now, RECORDS
from cohorts import AYA, EXCLUDE, ALERT, SPAN, SURV, classify
from oncology import ONC, PED
from evaluate import locked, scope, metrics

YOUNG = {'Infant, Newborn','Infant','Child, Preschool','Child','Adolescent'}
OLDER = {'Young Adult','Adult','Middle Aged','Aged','Aged, 80 and over'}
JOURNALS = ('Pediatr Blood Cancer','Neuro Oncol','J Clin Oncol','Cancer')
PERIOD = '2024/01/01:2024/12/31[dp]'
MIX = re.compile(r'\b(?:pa?ediatric|children|adolescents?)\s*(?:and|&|/|as well as|to)\s*(?:young )?adults?\b|\badults? and (?:children|pa?ediatric)',re.I)
ENTRY = re.compile(r'\b(?:eligible|included|enrolled|diagnosed|participants?|patients?|children|subjects?|aged?)\b[^.;]{0,52}?(?:<\s*(?:18|19)|under (?:18|19)|(?:[0-9]|1[0-7])\s*(?:to|[-–])\s*\d{1,2}\s*(?:years?|yrs?)|(?:[0-9]|1[0-7])[- ]years?[- ]old)\b',re.I)
SPECIFIC = re.compile(r'\b(?:DIPG|AT/?RT|Wilms|retinoblastoma|childhood acute lymphoblastic leukemia|infant.type hemispheric glioma|diffuse midline glioma|H3 K27[M-]|medulloblastoma|neuroblastoma)\b',re.I)
LETTER = re.compile(r'^(?:reply|response to|comment on|letter to|erratum|editorial[: ])',re.I)


def triage(title, abstract, disease_terms, alerts):
    if set(disease_terms) & (YOUNG | OLDER): raise ValueError('Reserved age terms')
    if alerts or not title or ALERT.search(title) or LETTER.search(title) or EXCLUDE.search(title):
        return 'hold'
    text = title+' '+abstract
    headings = ' '.join(disease_terms)
    if not (ONC.search(text+' '+headings) or SPECIFIC.search(text+' '+headings)):
        return 'hold'
    if SURV.search(text) and re.search(r'\b(?:childhood|pa?ediatric|adolescent)\b',text,re.I):
        return 'survivorship'
    span = SPAN.search(text)
    if MIX.search(text) or (span and int(span[1]) < 18 <= int(span[2])): return 'mixed'
    if AYA.search(text): return 'aya'
    if ENTRY.search(text): return 'age-criteria'
    if PED.search(title) or classify(title,abstract)!='unresolved': return 'population'
    if SPECIFIC.search(text+' '+headings): return 'molecular-review'
    if re.search(r'\b(?:childhood|pa?ediatric|children|adolescents?|infants?)\b',abstract,re.I):
        return 'abstract-review'
    return 'hold'


def score(rows, expected=None):
    results = {}
    for k, row in rows.items():
        terms = set(row['terms'])
        # Independent index proxy for age coverage. Journal content can include non-cancer topics.
        label = (True if terms & YOUNG else False if terms & OLDER else None)
        if expected is not None: label=expected[k]
        route = triage(row['title'], row['abstract'], sorted(terms-YOUNG-OLDER), row['alerts'])
        results[k] = dict(title=row['title'], sourceHash=row['hash'], label=label,
                          baseline=scope(row['title'],row['alerts']), candidate=route!='hold',
                          route=route, indexing=sorted(terms & (YOUNG|OLDER)))
    return dict(rows=results, unscored=sum(x['label'] is None for x in results.values()),
                **{name:metrics((x['label'],x[name]) for x in results.values() if x['label'] is not None)
                   for name in ('baseline','candidate')})


def draw(folder):
    prior = locked('reference-v1.json')['rows']
    old = {row['pmid'] for row in prior}
    pool, queries = [], []
    for journal in JOURNALS:
        query = '"'+journal+'"[jour] AND '+PERIOD
        total, ids = search(query, 3000, 'pub date')
        if total>len(ids): raise ValueError('Incomplete sampling frame')
        usable = set(ids)-old-set(pool)
        chosen = sorted(usable,key=lambda k:sha(('bibliography-v2:'+k).encode()))[:120]
        queries.append(dict(query=query, total=total, chosen=chosen))
        pool.extend(chosen)
    if len(pool)!=480 or old.intersection(pool): raise ValueError('Unexpected sampling frame')
    current = articles(pool)
    if set(current)!=set(pool): raise ValueError('Missing PubMed citations')
    lock = dict(at=now(), queries=queries, inputs={k:sha(json.dumps(r,sort_keys=True).encode()) for k,r in current.items()},
                classifier=sha(Path(__file__).read_bytes()), proxy='Age indexing only, no clinical adjudication')
    with (folder/'sample-lock.json').open('x') as f: json.dump(lock,f,sort_keys=True)
    print('Sample fingerprint',sha((folder/'sample-lock.json').read_bytes()),flush=True)
    new = score(current)
    labels = {r['pmid']:r['include'] for r in prior if r['split']=='test'}
    historic = articles(list(labels))
    if set(historic)!=set(labels): raise ValueError('Missing historical citations')
    report = dict(new=new, historicalRefresh=score(historic,labels), requests=RECORDS)
    with (folder/'scores.json').open('x') as f: json.dump(report,f)


if __name__ == '__main__':
    draw(Path(sys.argv[1]))
