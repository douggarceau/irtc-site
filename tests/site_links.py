"""Read-only HTTP checks limited to the published static package and public reference pages."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import sys
import time
from urllib.request import Request, HTTPRedirectHandler, build_opener
from urllib.parse import urlsplit

ROOT=Path('public/enclave')
BASE='https://douggarceau.com/enclave/'
ORIGINS={'www.cancer.gov','clinicaltrials.gov','pubmed.ncbi.nlm.nih.gov','reporter.nih.gov',
         'www.fda.gov','www.asco.org','www.chop.edu','www.stjude.org','www.dana-farber.org',
         'www.gustaveroussy.fr','www.ema.europa.eu','www.who.int','siope.eu','gtr.ukri.org',
         'med.stanford.edu','pnoc.us','douggarceau.com','eutils.ncbi.nlm.nih.gov'}


class SameHost(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        if urlsplit(newurl).scheme!='https' or urlsplit(newurl).netloc!=urlsplit(req.full_url).netloc:
            raise ValueError('Redirect to another origin')
        return super().redirect_request(req,fp,code,msg,headers,newurl)


def retrieve(url,limit):
    if urlsplit(url).netloc not in ORIGINS or urlsplit(url).scheme!='https':
        raise ValueError('Unexpected origin')
    with build_opener(SameHost).open(Request(url,headers={'User-Agent':'Enclave public link check/1.0'}),timeout=15) as r:
        if r.status!=200:raise ValueError(r.status)
        return r.read(limit)


def check_sources():
    latest=json.loads((ROOT/'data/oncology/latest.json').read_bytes())
    urls=[r['url'] for r in json.loads((ROOT/'catalogue.json').read_bytes())['sources']]
    urls+=[next(r['url'] for r in latest['items'] if r['key']==key) for key in ('pubs','trials','grants')]
    urls+=[next(url for url in json.loads((ROOT/'catalogue.json').read_bytes())['nci'] if 'child-cns-atrt' in url),
           'https://pnoc.us/participating-sites/']
    successes=0
    for url in urls:
        try:
            if not retrieve(url,2048):raise ValueError('Empty response')
            successes+=1
            print('HTTP 200',url)
        except Exception as e:
            print('Not verified',url,str(e)[:90])
    print('External reference pages responding:',successes,'of',len(urls))
    # Independently verify the PMID even when the HTML landing page returns a bot interstitial.
    pmid=next(r['pmid'] for r in latest['items'] if r['key']=='pubs')
    if not pmid.isdigit():raise ValueError('Unexpected PMID')
    record=json.loads(retrieve('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id='+pmid,400000))
    if record['result'][pmid]['uid']!=pmid:raise ValueError('PMID mismatch')
    print('Verified PubMed record via NCBI',pmid)


def live():
    def check(p):
        path=str(p.relative_to(ROOT))
        link=BASE+('' if path=='index.html' else path)
        for i in range(3):
            try:
                if retrieve(link,6000000)==p.read_bytes():return True
            except Exception as e:
                if i==2:print(path,str(e)[:100])
            time.sleep(2)
        print('Live mismatch',path)
        return False
    paths=[p for p in ROOT.rglob('*') if p.is_file()]
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        verified=sum(pool.map(check,paths))
    print('Matching live files',verified,'of',len(paths))
    if verified!=len(paths):raise ValueError('Published package differs from candidate')
    home=retrieve('https://douggarceau.com/',5000000)
    if home.count(b'href="/enclave/"')<2:raise ValueError('Homepage navigation unavailable')
    print('Homepage links verified',hashlib.sha256(home).hexdigest())


if __name__=='__main__':
    if '--live' in sys.argv:live()
    else:check_sources()
