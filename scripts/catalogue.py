"""Public literature index. No third-party model endpoints or website writes."""
from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sys
import time
import urllib.parse as url
import urllib.request as http
from xml.etree import ElementTree as ET
import zipfile

from observe import NoRedirect, publication

ROOT = Path(__file__).resolve().parent
NCBI = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
EUROPE = 'https://www.ebi.ac.uk/europepmc/webservices/rest/'
BIOC = 'https://www.ncbi.nlm.nih.gov/research/bionlp/RESTful/pmcoa.cgi/BioC_xml/'
CLOUD = 'https://pmc-oa-opendata.s3.amazonaws.com/'
SEEDS = ('31883020', '33737307', '32105509', '41008919', '40121526')
TOPIC = ('("atypical teratoid"[tiab] OR ATRT[tiab] OR "AT/RT"[tiab]) AND '
         '(subgroup*[tiab] OR TYR[tiab] OR methylation[tiab] OR ACNS0333[tiab]) AND '
         '(outcome*[tiab] OR survival[tiab] OR prognos*[tiab])')
RECORDS = []


def now():
    return datetime.now(timezone.utc).isoformat()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def get(address, **params):
    if not (address in (NCBI+'esearch.fcgi', NCBI+'efetch.fcgi', EUROPE+'search') or
            re.fullmatch(re.escape(CLOUD)+r'(PMC\d+\.1)/\1\.xml', address) or
            re.fullmatch(re.escape(EUROPE)+r'PMC\d+/fullTextXML', address) or
            re.fullmatch(re.escape(BIOC)+r'PMC\d+/unicode', address)):
        raise ValueError('Outside public catalogue')
    target = address + ('?'+url.urlencode(params) if params else '')
    primary = address.startswith(NCBI)
    for attempt in range(3 if primary else 1):
        time.sleep(.52 * (2**attempt))
        record = dict(at=now(), url=target)
        RECORDS.append(record)
        try:
            request = http.Request(target, headers={'User-Agent': 'Enclave-public-index/4.0'})
            with http.build_opener(http.ProxyHandler({}), NoRedirect).open(request, timeout=18 if primary else 7) as response:
                data = response.read(15000001)
                if len(data)>15000000 or b'<!ENTITY' in data:
                    raise ValueError('Invalid document')
                record.update(status=response.status, sha256=sha(data), bytes=len(data))
                return data
        except OSError as exc:
            record.update(error=getattr(exc, 'code', type(exc).__name__))
            if not primary or attempt == 2 or record['error'] in (400, 401, 403, 404): raise


def search(term, limit, order='relevance'):
    data = json.loads(get(NCBI+'esearch.fcgi', db='pubmed', term=term, sort=order,
                          retmax=limit, retmode='json'))['esearchresult']
    if not data['idlist'] or not all(re.fullmatch(r'\d+', s) for s in data['idlist']):
        raise ValueError('Search empty')
    return int(data['count']), data['idlist']


def articles(ids):
    rows = {}
    for i in range(0, len(ids), 70):
        batch = ids[i:i+70]
        content = get(NCBI+'efetch.fcgi', db='pubmed', id=','.join(batch), retmode='xml')
        for a in ET.fromstring(content).findall('PubmedArticle'):
            pmid, row = publication(a)
            if pmid not in batch or pmid in rows: raise ValueError('Identity')
            row['abstract'] = ' '.join(flat(x) for x in a.findall('.//Article/Abstract/AbstractText'))
            row['terms'] = [flat(x) for x in a.findall('.//MeshHeading/DescriptorName')]
            row['pmc'] = a.findtext('.//ArticleId[@IdType="pmc"]', '')
            row['types'] = [flat(x) for x in a.findall('.//PublicationType')]
            rows[pmid] = row
    return rows


def flat(node):
    return ' '.join(''.join(node.itertext()).split())


def full_text(pmc, pmid):
    if not re.fullmatch(r'PMC\d+',pmc): raise ValueError('Invalid PMC ID')
    for mode, endpoint in [('JATS', CLOUD+pmc+'.1/'+pmc+'.1.xml'),
                           ('Entrez', NCBI+'efetch.fcgi'), ('JATS', EUROPE+pmc+'/fullTextXML'),
                           ('BioC', BIOC+pmc+'/unicode')]:

        try:
            params = dict(db='pmc',id=pmc[3:],retmode='xml') if mode=='Entrez' else {}
            root = ET.fromstring(get(endpoint,**params))
            if mode in ('JATS','Entrez'):
                if root.findtext('.//article-id[@pub-id-type="pmid"]') != pmid:
                    raise ValueError('PMID mismatch')
                items = [('body', flat(p)) for p in root.findall('.//body//p')]
                for table in root.findall('.//body//table-wrap'):
                    for tr in table.findall('.//tr'):
                        items.append((table.findtext('label','table'), ' | '.join(flat(cell) for cell in tr)))
            else:
                ids = {n.text for n in root.findall('.//infon[@key="pmid"]')}
                if root.findtext('.//document/id') != pmc[3:] or (ids and pmid not in ids):
                    raise ValueError('PMC mismatch')
                items = [(p.findtext('infon[@key="section_type"]','body'), p.findtext('text',''))
                         for p in root.findall('.//passage') if p.findtext('infon[@key="section_type"]')!='REF']
            if items: return ('JATS' if mode=='Entrez' else mode), items
        except (OSError, ET.ParseError, ValueError) as e:
            RECORDS[-1]['parse'] = type(e).__name__
    return 'abstract', []


SIGNAL = re.compile(r'\bTYR\b|subgroup|multivaria|molecular group|methylation|ACNS0333|profil(?:ed|ing)|eligible|M0\b|classifi', re.I)
OUTCOME = re.compile(r'surviv|outcome|prognos|\bOS\b|hazard|relative risk|p\s*[=<]|%',re.I)


def claims(parts):
    found = []
    for section, paragraph in parts:
        for piece in re.split(r'(?<=[.!?])\s+(?=[A-Z0-9])',paragraph):
            if SIGNAL.search(piece) and (OUTCOME.search(piece) or re.search(r'\d',piece)):
                m = SIGNAL.search(piece)
                start = max(0, m.start()-140)
                found.append(dict(section=section, anchor=piece[start:start+420], digest=sha(piece.encode())))
    return found[:100]


def collect():
    total, ids = search(TOPIC, 200)
    data = articles(list(dict.fromkeys([*SEEDS, *ids])))
    ranked = sorted((k for k in ids if k in data and k not in SEEDS),
                    key=lambda k: -len(re.findall(r'\bTYR\b',data[k]['abstract'],re.I)))
    for pmid, row in data.items():
        abstract = row.pop('abstract')
        row['access'] = 'abstract' if abstract else 'metadata'
        parts = []
        if row['pmc'] and pmid in (*SEEDS, *ranked[:8]):
            row['access'], parts = full_text(row['pmc'],pmid)
        row['claims'] = claims(parts+[('abstract',abstract)])
    if not all(k in data for k in SEEDS): raise ValueError('Missing cross-check')
    skipped = [k for k in ids if k not in data]
    if len(skipped)>len(ids)*0.05: raise ValueError('Excess missing citations')
    return dict(at=now(), count=total, query=TOPIC, ids=ids, missingArticleXML=skipped, seeds=SEEDS, articles=data, requests=RECORDS)


def seal(folder, output):
    from cryptography.hazmat.primitives.serialization import load_pem_public_key
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key = load_pem_public_key((ROOT/'catalogue-public.pem').read_bytes())
    memory = io.BytesIO()
    with zipfile.ZipFile(memory,'w',zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(folder.iterdir()):
            if path.is_symlink() or not path.is_file() or path.stat().st_size>20000000:
                raise ValueError('Unexpected output')
            archive.write(path,path.name)
    secret, nonce = os.urandom(32), os.urandom(12)
    wrap = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None)
    output.write_bytes(key.encrypt(secret,wrap)+nonce+AESGCM(secret).encrypt(nonce,memory.getvalue(),None))


if __name__=='__main__':
    folder = Path(sys.argv[1])
    if len(sys.argv)>2:
        seal(folder,Path(sys.argv[2]))
    else:
        folder.mkdir(mode=0o700, exist_ok=True)
        result = collect()
        (folder/'index.json').write_text(json.dumps(result))
        print('PubMed records',len(result['articles']),'full texts',
              sum(r['access'] in ('JATS','BioC') for r in result['articles'].values()))
