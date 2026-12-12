"""Fetch a constrained catalogue of original reference links. No patient or article content."""
import json
from pathlib import Path
from datetime import datetime,timezone
from html.parser import HTMLParser
from urllib.request import build_opener,Request
from observe import NoRedirect
from urllib.parse import urlsplit,urljoin
from oncology import ROOT
import sys
import re

class NCI(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls=set()
    def handle_starttag(self,tag,attrs):
        if tag!='a':return
        url=urljoin('https://www.cancer.gov/',dict(attrs).get('href',''))
        if re.fullmatch(r'https://www\.cancer\.gov/types/[a-z0-9/-]+/hp/[a-z0-9-]+-pdq',url):self.urls.add(url)


def audit():
    catalog=json.loads((ROOT/'research/references.json').read_text())
    target='https://www.cancer.gov/publications/pdq/information-summaries/pediatric-treatment'
    results=[]
    links=[]
    for source in catalog['records']+catalog['care']:
        url=source['url']
        parts=urlsplit(url)
        if parts.scheme!='https' or parts.netloc not in {'www.cancer.gov','www.fda.gov','www.who.int','www.ema.europa.eu',
            'siope.eu','gtr.ukri.org','www.asco.org','med.stanford.edu','www.stjude.org','www.chop.edu',
            'www.dana-farber.org','www.gustaveroussy.fr'} or parts.query or parts.fragment:raise ValueError('Unapproved destination')
        try:
            req=Request(url,headers={'User-Agent':'Enclave-public-index/1.0','Accept-Encoding':'identity'})
            with build_opener(NoRedirect).open(req,timeout=10) as r:
                raw=r.read(2500001)
                if len(raw)>2500000 or 'text/html' not in r.headers.get('content-type',''):raise ValueError()
                doc=raw.decode('utf8','replace')
                if re.search(r'<title[^>]*>[^<]*(Access Denied|captcha|Just a moment|403|Request Rejected)',doc,re.I):raise ValueError()
                if url==target:
                    parser=NCI()
                    parser.feed(doc)
                    links=sorted(parser.urls)
                status='HTML returned'
        except Exception as e:
            status='Unavailable '+str(getattr(e,'code',type(e).__name__))
        results.append(dict(url=url,status=status))
        print(parts.netloc,status,flush=True)
    print('NCI linked PDQ references',len(links))
    return dict(checked=datetime.now(timezone.utc).isoformat(timespec='seconds'),sources=results,nci=links)

if __name__=='__main__':
    with Path(sys.argv[1]).open('x') as out:json.dump(audit(),out,indent=2);out.write('\n')
