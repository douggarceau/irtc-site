"""Read public records at fixed API origins. Output is a candidate audit, never an authorization."""
import hashlib
import json
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from html.parser import HTMLParser
from pathlib import Path
from cohorts import classify, trial_group, ALERT
from oncology import clean, read
from pubmed import value
from trials import facility_name

PUB='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi'
CT='https://clinicaltrials.gov/api/v2/studies'
PMC='https://www.ebi.ac.uk/europepmc/webservices/rest/search'
NIH='https://api.reporter.nih.gov/v2/projects/search'
NOTICES={'RetractionIn','RetractionOf','ErratumIn','ErratumFor','ExpressionOfConcernIn',
         'ExpressionOfConcernFor','CorrectedandRepublishedIn','CorrectedandRepublishedFrom',
         'UpdateIn','PartialRetractionIn','PartialRetractionOf'}
HOSTS={'www.stjude.org','www.ema.europa.eu','www.soc-neuro-onc.org','www.dana-farber.org',
       'www.luriechildrens.org','www.chla.org'}
def digest(v):
    return hashlib.sha256(json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args):
        return None


def retrieve(origin,params=None,body=None):
    if origin not in (PUB,CT,PMC,NIH):
        u=urllib.parse.urlsplit(origin)
        if u.scheme!='https' or u.netloc not in HOSTS or u.query or u.fragment:
            raise ValueError('Unapproved source')
    url=origin+('?' + urllib.parse.urlencode(params) if params else '')
    req=urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
        headers={'User-Agent':'Enclave-public-research/2.0','Accept-Encoding':'identity',
                 **({'Content-Type':'application/json'} if body else {})})
    for attempt in range(3):
        time.sleep((1.1 if origin==NIH else .55)*(2**attempt))
        try:
            with urllib.request.build_opener(NoRedirect).open(req,timeout=25) as r:
                payload=r.read(12_000_001)
                if len(payload)>12_000_000: raise ValueError('Oversized source')
                return payload
        except OSError as e:
            if attempt==2 or getattr(e,'code',0) in (400,401,403,404):raise


def endpoint(results):
    """One allowlisted assertion from the Results section. No interpretation or free text."""
    match=re.search(r'\b(?:ORR|objective response rate)\s+(?:was|of)\s+(\d+)\s*/\s*(\d+)\s*\((\d+(?:\.\d+)?)\s*%\)',results,re.I)
    if not match:return None
    n,d=int(match[1]),int(match[2])
    if not 0<=n<=d or d==0:return None
    shown=Decimal(match[3])
    calc=(Decimal(n)*100/d).quantize(Decimal('0.1'),rounding=ROUND_HALF_UP)
    if calc!=shown:return None
    return {'field':'objective response rate','numerator':n,'denominator':d,'percent':str(shown),
            'anchor':'Abstract/Results','spanHash':digest(match.group(0))}


def publication(a):
    ident=value(a,'MedlineCitation/PMID')
    b=a.find('MedlineCitation/Article')
    if b is None or not re.fullmatch(r'\d+',ident):raise ValueError('No citation')
    title=value(b,'ArticleTitle')
    sections=[(s.get('NlmCategory') or s.get('Label',''),clean(''.join(s.itertext()))) for s in b.findall('Abstract/AbstractText')]
    abstract=' '.join(v for k,v in sections)
    notices=[x.get('RefType')+':'+x.findtext('PMID','') for x in a.findall('.//CommentsCorrections') if x.get('RefType') in NOTICES]
    notices.extend(x.text for x in b.findall('PublicationTypeList/PublicationType')
                   if x.text in ('Retracted Publication','Retraction of Publication','Published Erratum','Expression of Concern'))
    if ALERT.search(title):notices.append('title alert')
    doi=value(a,'PubmedData/ArticleIdList/ArticleId[@IdType="doi"]')
    mesh=[node.get('UI') for node in a.findall('MedlineCitation/MeshHeadingList/MeshHeading/DescriptorName')
          if re.fullmatch(r'D\d+',node.get('UI',''))]
    out=dict(title=title,doi=doi,group=classify(title,abstract),alerts=sorted(set(notices)),
             hash=digest([title,sections,doi,notices,mesh]),mesh=mesh,
             journal=value(b,'Journal/ISOAbbreviation') or value(b,'Journal/Title'))
    if ident=='43108447':
        results=' '.join(t for label,t in sections if label.upper()=='RESULTS')
        if not results:
            m=re.search(r'\bRESULTS\s*:\s*(.*?)(?:CONCLUSIONS?\s*:|$)',abstract,re.I)
            results=m[1] if m else ''
        if 'PBTC-029C' in title:
            out['assertion']=endpoint(results)
    return ident,out


def registry(p):
    ident=p['identificationModule']['nctId']
    sm=p['statusModule']
    e=p.get('eligibilityModule',{})
    design=p.get('designModule',{})
    info=design.get('enrollmentInfo',{})
    if not re.fullmatch(r'NCT\d{8}',ident):raise ValueError('Invalid registry ID')
    fields=dict(title=p['identificationModule']['briefTitle'],status=sm['overallStatus'],
        last=sm['lastUpdatePostDateStruct']['date'],first=sm['studyFirstPostDateStruct']['date'],
        results=sm.get('resultsFirstPostDateStruct',{}).get('date',''),
        minimum=e.get('minimumAge',''),maximum=e.get('maximumAge',''),group=trial_group(p),
        enrollment=info.get('count'),basis=info.get('type',''),phase=design.get('phases',[]),
        sponsor=p['sponsorCollaboratorsModule']['leadSponsor']['name'],
        locations=len(p.get('contactsLocationsModule',{}).get('locations',[])))
    places=set()
    for loc in p.get('contactsLocationsModule',{}).get('locations',[]):
        name=facility_name(loc)
        if not name:continue
        place=(name,clean(loc.get('city')),clean(loc.get('state')),clean(loc.get('country')))
        if all(len(x)<=240 and not re.search(r'@|https?:|\d{7,}',x,re.I) for x in place):
            places.add(place)
    sites=sorted(places)
    return ident,dict(fields,hash=digest(fields),alerts=[],facilities=sites,directoryHash=digest(sites))


class Headline(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active=False
        self.title=''
        self.og=''
    def handle_starttag(self,tag,attrs):
        if tag=='title':self.active=True
        fields=dict(attrs)
        if tag=='meta' and fields.get('property')=='og:title':
            self.og=fields.get('content','')
    def handle_endtag(self,tag):
        if tag=='title':self.active=False
    def handle_data(self,data):
        if self.active:self.title+=data


def fetch(key,ids):
    if key=='pubs':
        raw=retrieve(PUB,dict(db='pubmed',retmode='xml',id=','.join(ids),tool='enclave_public'))
        if b'<!ENTITY' in raw:raise ValueError('Unexpected entity declaration')
        for a in ET.fromstring(raw).findall('PubmedArticle'):
            yield publication(a)
    elif key=='trials':
        result=json.loads(retrieve(CT,{'query.id':','.join(ids),'pageSize':len(ids),'format':'json'}))
        for study in result['studies']:
            yield registry(study['protocolSection'])
    elif key=='grants':
        result=json.loads(retrieve(NIH,body={'criteria':{'appl_ids':[int(i) for i in ids]},
            'include_fields':['ApplId','ProjectTitle','AwardNoticeDate','ProjectNum','AbstractText','Organization'],'limit':len(ids)}))
        for v in result['results']:
            title=clean(v['project_title'])
            org=v.pop('organization',None) or {}
            recipient=[clean(org.get(k)).title() for k in ('org_name','org_city','org_country')]
            yield str(v['appl_id']),dict(title=title,group=classify(title,clean(v.get('abstract_text'))),
                    hash=digest(v),alerts=[],number=v.get('project_num'),notice=(v.get('award_notice_date') or '')[:10],
                    recipient=recipient,directoryHash=digest(recipient))
    elif key=='preprints':
        result=json.loads(retrieve(PMC,{'query':'SRC:PPR AND ('+' OR '.join('EXT_ID:'+i for i in ids)+')',
                      'resultType':'core','pageSize':len(ids),'format':'json'}))
        for v in result['resultList']['result']:
            title=clean(v.get('title'))
            yield v['id'],dict(title=title,group=classify(title,clean(v.get('abstractText'))),doi=v.get('doi',''),
                alerts=['publication notice'] if ALERT.search(title) or v.get('isRetracted') in ('Y',True) else [],
                hash=digest([title,v.get('doi'),v.get('abstractText'),v.get('isRetracted')]))
    else:
        for url in ids:
            parser=Headline()
            parser.feed(retrieve(url).decode('utf8',errors='replace'))
            title=clean(parser.og or parser.title)
            if not 5<len(title)<=400 or re.search(r'access denied|captcha|403|not found|just a moment|checking your browser',title,re.I):
                raise ValueError('Unusable title')
            yield url,dict(title=title,group=classify(title),alerts=['title alert'] if ALERT.search(title) else [],hash=digest([url,title]))


def observe(extra=None,previous=None):
    out={'schema':1,'started':datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),'sources':{}}
    for key,field,rule,size in [('pubs','pmid',r'\d+',80),('trials','nct',r'NCT\d{8}',25),
            ('grants','appl',r'\d+',80),('preprints','id',r'PPR\d+',30),('news','url',r'https://.+',1)]:
        records=read(key)['items']+(extra or {}).get(key,[])
        prior=previous['sources'][key]['rows'] if previous else {}
        ids=sorted({str(v[field]) for v in records if re.fullmatch(rule,str(v[field]))} |
                   {ident for ident in prior if re.fullmatch(rule,ident)})
        if key=='news':ids=[i for i in ids if urllib.parse.urlsplit(i).netloc in HOSTS]
        if len(ids)>4000:raise ValueError('Retrieval budget exceeded')
        found={};errors=Counter()
        for start in range(0,len(ids),size):
            group=ids[start:start+size]
            try:
                for ident,row in fetch(key,group):
                    if ident not in group:continue
                    if ident in found:found[ident]['alerts'].append('duplicate source ID')
                    else:found[ident]=row
            except Exception as error:
                errors[type(error).__name__+' '+str(getattr(error,'code',''))]+=1
        out['sources'][key]=dict(requested=len(ids),rows=found,errors=dict(errors))
        print(key,len(found),'of',len(ids),'notices',sum(bool(x['alerts']) for x in found.values()),
              'errors',dict(errors),'groups',dict(Counter(x['group'] for x in found.values())),flush=True)
    out['checked']=datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    return out


if __name__=='__main__':
    extra=json.loads(Path(sys.argv[2]).read_text()) if len(sys.argv)>2 else read('extension')
    Path(sys.argv[1]).write_text(json.dumps(observe(extra,read('observed')),separators=(',',':'),ensure_ascii=False)+'\n')
