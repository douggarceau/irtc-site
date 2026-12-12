"""One-time provisional sampling. No classifier imports, scores or model feedback.
The destination must be new. This never updates the committed evaluation file.
"""
from hashlib import sha256
from pathlib import Path
import json
import re
import sys
import xml.etree.ElementTree as ET
from pubmed import B,value
from oncology import get,read

ONC='(neoplasms[mh] AND (cancer[ti] OR oncology[ti] OR leukemia[ti] OR lymphoma[ti] OR glioma[ti] OR tumor[ti] OR sarcoma[ti]))'
CHILD='(child[mh] OR infant[mh] OR adolescent[mh])'
QUERIES={
    'retraction':('("retracted publication"[pt] AND (cancer[ti] OR oncology[ti] OR tumor[ti]))',False),
    'correction':('("published erratum"[pt] AND (cancer[ti] OR tumor[ti] OR lymphoma[ti]))',False),
    'benign':('(benign[ti] AND (tumor[ti] OR tumors[ti] OR tumour[ti] OR tumours[ti]) NOT (malignant[ti] OR cancer[ti]))',False),
    'ambiguous':('("Child-Pugh"[ti] AND (cancer[ti] OR carcinoma[ti])) NOT '+CHILD,False),
    'survivor':('("childhood cancer"[ti] AND (survivor*[ti] OR survivorship[ti]))',True),
    'preclinical':('((pediatric[ti] OR childhood[ti]) AND (cancer[ti] OR tumor[ti] OR leukemia[ti] OR glioma[ti] OR neuroblastoma[ti]) AND (mice[mh] OR cell line, tumor[mh] OR xenograft*[tiab]))',True),
    'mixed':(ONC+' AND ("children and adults"[ti] OR "pediatric and adult"[ti] OR "adults and children"[ti]) AND '+CHILD+' AND adult[mh]',True),
    'adult':(ONC+' AND adult[mh] NOT '+CHILD,False),
    'pediatric':(ONC+' AND '+CHILD+' NOT adult[mh]',True),
}
def hashtext(s):return sha256(s.encode()).hexdigest()

def collect():
    excluded=set(read('observed')['sources']['pubs']['rows'])
    excluded.update(json.loads((Path(__file__).resolve().parents[1]/'tests/title-sample.json').read_text()))
    seen=set()
    rows=[]
    for label,(query,include) in QUERIES.items():
        q='('+query+') AND ("2016/01/01"[dp] : "2023/12/31"[dp])'
        if label not in ('retraction','correction'):
            q+=' NOT (retracted publication[pt] OR published erratum[pt] OR retraction of publication[pt])'
        ids=get(B+'esearch.fcgi',dict(db='pubmed',retmode='json',retmax=140,term=q))['esearchresult']['idlist']
        ids=sorted((i for i in ids if re.fullmatch(r'\d+',i) and i not in excluded),key=lambda i:hashtext('enclave-3:'+i))[:60]
        if not ids:continue
        xml=get(B+'efetch.fcgi',dict(db='pubmed',retmode='xml',id=','.join(ids)),xml=True)
        if b'<!ENTITY' in xml:raise ValueError('Untrusted XML')
        batch=[]
        for a in ET.fromstring(xml).findall('PubmedArticle'):
            ident=value(a,'MedlineCitation/PMID')
            title=value(a,'MedlineCitation/Article/ArticleTitle')
            key=re.sub(r'\W+','',title.casefold())
            if ident not in ids or ident in excluded or len(key)<10 or key in seen or '@' in title:continue
            flags=[x.text for x in a.findall('.//PublicationType') if x.text in
                   ('Retracted Publication','Published Erratum','Retraction of Publication','Expression of Concern')]
            flags+=[x.get('RefType') for x in a.findall('.//CommentsCorrections') if x.get('RefType') in
                   ('ErratumIn','RetractionIn','ExpressionOfConcernIn','CorrectedandRepublishedIn','PartialRetractionIn')]
            if label in ('retraction','correction') and not flags:continue
            if label not in ('retraction','correction') and flags:continue
            seen.add(key)
            excluded.add(ident)
            batch.append(dict(pmid=ident,title=title,notices=sorted(set(flags)),category=label,include=include))
            if len(batch)==40:break
        print(label,len(batch),flush=True)
        for i,row in enumerate(sorted(batch,key=lambda r:hashtext('split3:'+r['pmid']))):
            row['split']='development' if i%5==0 else 'validation' if i%5==1 else 'test'
            rows.append(row)
    if len(rows)<300 or set(r['category'] for r in rows)!=set(QUERIES):raise ValueError('Insufficient reference sample')
    return dict(version=1,labels='Provisional retrieval strata, no professional adjudication',rows=rows)


if __name__=='__main__':
    data=collect()
    text=json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n'
    with Path(sys.argv[1]).open('x',encoding='utf8') as out:out.write(text)
    print(len(data['rows']),'records',hashtext(text))
