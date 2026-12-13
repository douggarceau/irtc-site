"""Refresh public bibliographic metadata. Isolated from all review and publication decisions."""
from pathlib import Path
import json
import re
import sys
from xml.etree import ElementTree as ET
from catalogue import NCBI, get, now, RECORDS, search, sha
from observe import publication

QUERY = '("atypical teratoid"[tiab] OR ATRT[tiab] OR "AT/RT"[tiab])'
LIMIT = 6000
BATCH = 55
STUDY = re.compile(r'\b(?:NCT\d{8}|ACNS\d{4}|SJYC\d{2}|SJMB\d{2}|PBTC[- ]?\d{3}|EU[- ]?RHAB)\b', re.I)


def parse(xml, expected):
    expected=set(expected)
    data={}
    other={}
    for a in ET.fromstring(xml):
        if a.tag!='PubmedArticle':
            other[a.tag]=other.get(a.tag,0)+1
            continue
        key, meta=publication(a)
        if key not in expected or key in data: raise ValueError('PMID mismatch')
        content=' '.join(''.join(x.itertext()) for x in a.findall('.//Article/Abstract/AbstractText'))
        types=sorted(set(n.text for n in a.findall('.//Article/PublicationTypeList/PublicationType') if n.text))
        date=a.find('.//PubMedPubDate[@PubStatus="pubmed"]')
        indexed=None if date is None else '-'.join(date.findtext(k,'').zfill(2) for k in ('Year','Month','Day'))
        pmc=a.findtext('.//ArticleId[@IdType="pmc"]')
        tags=sorted(set(re.sub(r'[- ]','',m.group().upper()) for m in STUDY.finditer(meta['title']+' '+content)))
        record={k:meta[k] for k in ('title','journal','doi','alerts','hash')}
        record.update(pmc=pmc,indexed=indexed,studyMentions=tags,types=types,abstractPresent=bool(content.strip()))
        if not record['title']: raise ValueError('Empty title')
        data[key]=record
    missing=sorted(expected-set(data))
    if len(missing)!=sum(other.values()): raise ValueError('Incomplete retrieval')
    return data,other,missing


def refresh():
    n,ids=search(QUERY,LIMIT,'pub date')
    if n!=len(ids) or n!=len(set(ids)): raise ValueError('Truncated or duplicate search')
    rows={}
    excluded=[]
    for offset in range(0,n,BATCH):
        batch=ids[offset:offset+BATCH]
        data,other,missing=parse(get(NCBI+'efetch.fcgi',db='pubmed',id=','.join(batch),retmode='xml'),batch)
        if other:
            excluded.append(dict(offset=offset,types=other,unmatched=missing))
        rows.update(data)
    if not rows or len(rows)<n*.95:raise ValueError('Unusable index')
    material=json.dumps(rows,sort_keys=True,separators=(',',':')).encode()
    return dict(asOf=now(),query=QUERY,total=n,articles=rows,unmatchedBatches=excluded,sha256=sha(material),
                sources=RECORDS,noticeCount=sum(bool(r['alerts']) for r in rows.values()))


if __name__=='__main__':
    result=refresh()
    with Path(sys.argv[1]).open('x') as f:json.dump(result,f,sort_keys=True)
    print('Search hits',result['total'],'journal records',len(result['articles']),
          'notice flags',result['noticeCount'],'sha256',result['sha256'])
