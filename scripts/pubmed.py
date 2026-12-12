"""Retrieve recent PubMed articles. Index dates select candidates, not display dates."""
from oncology import *
import xml.etree.ElementTree as ET
import calendar
B='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
Q='''(pediatric[ti] OR paediatric[ti] OR childhood[ti] OR children[ti] OR infant*[ti] OR adolescen*[ti] OR pediatric[tiab] OR paediatric[tiab] OR "childhood cancer"[tiab] OR "childhood leukemia"[tiab] OR "children with cancer"[tiab])
 AND (cancer*[ti] OR oncol*[ti] OR neoplasm*[ti] OR malignan*[ti] OR tumor*[ti] OR tumour*[ti] OR leukemia*[ti] OR leukaemia*[ti] OR lymphoma*[ti] OR neuroblastoma*[ti] OR glioma*[ti] OR glioblastoma*[ti] OR DIPG[ti] OR medulloblastoma*[ti] OR ependymoma*[ti] OR astrocytoma*[ti] OR craniopharyngioma*[ti] OR teratoid[ti] OR retinoblastoma*[ti] OR osteosarcoma*[ti] OR sarcoma*[ti] OR rhabdomyosarcoma*[ti] OR hepatoblastoma*[ti] OR melanoma*[ti] OR carcinoma*[ti] OR histiocytosis[ti] OR "pediatric oncology"[tiab] OR "paediatric oncology"[tiab] OR "childhood cancer"[tiab])
 AND hasabstract NOT ("case reports"[pt] OR letter[pt] OR comment[pt] OR editorial[pt] OR "published erratum"[pt] OR news[pt] OR preprint[pt] OR "retracted publication"[pt] OR "retraction of publication"[pt] OR "case report"[ti] OR "case series"[ti] OR adult[ti] OR adults[ti])'''
def value(a,path):
    e=a.find(path)
    return clean(''.join(e.itertext())) if e is not None else ''
def dateof(a):
    if a is None:return ''
    m=a.findtext('Month','')
    m=int(m) if m.isdigit() else dict(zip(calendar.month_abbr,range(13))).get(m[:3],0)
    try: return dt.date(int(a.findtext('Year','')),m,int(a.findtext('Day',''))).isoformat()
    except ValueError: return ''
def article(a,expanded=False):
    b=a.find('MedlineCitation/Article')
    if b is None: return
    title=value(b,'ArticleTitle')
    abstract=' '.join(clean(''.join(e.itertext())) for e in b.findall('Abstract/AbstractText'))
    if expanded:
        from cohorts import classify
        if classify(title,abstract)=='unresolved': return
    elif not in_scope(title,abstract): return
    e=dateof(b.find('ArticleDate'))
    d=e or dateof(b.find('Journal/JournalIssue/PubDate')) or dateof(a.find('.//PubMedPubDate[@PubStatus="epublish"]'))
    if not d or not ago(365)<=d<=ago(0):return
    ids={v.get('IdType'):v.text or '' for v in a.findall('PubmedData/ArticleIdList/ArticleId')}
    authors=[(value(v,'LastName')+' '+value(v,'Initials')).strip() or value(v,'CollectiveName') for v in b.findall('AuthorList/Author')]
    types=[v.text for v in b.findall('PublicationTypeList/PublicationType') if v.text and (v.text.startswith('Clinical Trial') or v.text in ('Randomized Controlled Trial','Review','Systematic Review','Meta-Analysis','Guideline','Practice Guideline','Multicenter Study','Observational Study','Comparative Study','Consensus Development Conference'))]
    if re.search(r'phase (?:[1-4]|i{1,3}|iv)\b.{0,70}(?:trial|study)|randomi[sz]ed.{0,40}trial',title,re.I) and not any('Trial' in x for x in types): types.append('Clinical trial report')
    return dict(pmid=value(a,'MedlineCitation/PMID'),title=title,journal=value(b,'Journal/ISOAbbreviation') or value(b,'Journal/Title'),date=d,online=bool(e),pubdate=d,
        authors=' … '.join(authors[::len(authors)-1] if len(authors)>1 else authors),nauth=len(authors),doi=ids.get('doi',''),pmc=ids.get('pmc',''),types=types or ['Journal article'],topics=categorize(title,abstract))
def fetch():
    out={}
    # Reserve independent retrieval depth for neuro-oncology and less frequent diagnoses.
    rare='''(child*[ti] OR infant*[ti] OR pediatric[ti] OR paediatric[ti] OR adolescent*[ti])
    AND (synovial sarcoma[ti] OR desmoplastic small round cell[ti] OR renal cell carcinoma[ti] OR uveal melanoma[ti] OR hepatocellular carcinoma[ti] OR extragonadal[ti] OR testicular[ti] OR histiocytic sarcoma[ti] OR germ cell[ti] OR retinoblastoma[ti] OR pleuropulmonary[ti] OR chordoma[ti] OR teratoid[ti] OR rhabdoid[ti] OR ependymoma[ti] OR retinoblastoma[ti] OR Wilms[ti] OR craniopharyngioma[ti] OR sarcoma[ti] OR thyroid cancer[ti] OR adrenocortical[ti] OR liver tumor[ti] OR hepatoblastoma[ti] OR Langerhans cell histiocytosis[ti])
    AND hasabstract NOT (case reports[pt] OR letter[pt] OR comment[pt] OR editorial[pt] OR news[pt] OR preprint[pt] OR retracted publication[pt] OR retraction of publication[pt] OR published erratum[pt])'''
    for query,limit in [(Q,750),(rare,450),(Q+' AND (brain[ti] OR glioma*[ti] OR medulloblastoma*[ti] OR DIPG[ti] OR ependymoma*[ti] OR teratoid[ti] OR CNS[ti] OR astrocytoma*[ti])',160)]:
        res=get(B+'esearch.fcgi',dict(db='pubmed',retmode='json',retmax=limit,datetype='edat',reldate=365 if query==rare else 120,term=' '.join(query.split())))['esearchresult']
        ids=[v for v in res['idlist'] if v not in out]
        for j in range(0,len(ids),100):
            raw=get(B+'efetch.fcgi',dict(db='pubmed',retmode='xml',id=','.join(ids[j:j+100])),xml=True)
            for a in ET.fromstring(raw).findall('PubmedArticle'):
                item=article(a)
                if item:out[item['pmid']]=item
    return sorted(out.values(),key=lambda a:a['date'],reverse=True)
