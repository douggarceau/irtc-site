"""Bounded supplemental searches. These are candidates, never a release."""
import json
import re
import sys
from pathlib import Path
import xml.etree.ElementTree as ET
from oncology import ago,read,NOW
import pubmed
import trials
from cohorts import classify,trial_group
from observe import retrieve,PUB,CT,publication

SUBJECT='(cancer*[ti] OR leukemia[ti] OR leukaemia[ti] OR glioma[ti] OR medulloblastoma[ti] OR lymphoma[ti] OR oncology[ti] OR sarcoma[ti] OR neuroblastoma[ti] OR "brain tumor"[ti] OR "brain tumour"[ti])'
TERMS={
    'AYA':'("adolescent and young adult"[ti] OR "adolescents and young adults"[ti] OR AYA[ti])',
    'Mixed':'("children and adults"[ti] OR "pediatric and adult"[ti] OR "paediatric and adult"[ti])',
    'Survivorship':'(childhood[ti] AND (survivor*[ti] OR "late effects"[ti]))',
    'Preclinical':'((pediatric[ti] OR childhood[ti] OR paediatric[ti]) AND (preclinical[ti] OR organoid*[ti] OR xenograft*[ti] OR murine[ti]))',
    'International journals':'((children[ti] OR paediatric[ti] OR pediatric[ti]) AND (China[ad] OR Japan[ad] OR France[ad] OR India[ad] OR Brazil[ad] OR Kenya[ad] OR Germany[ad] OR Korea[ad] OR Egypt[ad] OR Australia[ad]))',
    'Non-English publications':'((child[MeSH] OR adolescent[MeSH]) NOT english[la])',
    'Meetings':'((paediatric[ti] OR pediatric[ti]) AND (meeting[ti] OR congress[ti] OR conference[ti] OR symposium[ti]))'
}


def expand():
    existing={p['pmid'] for p in read('pubs')['items']}
    old={t['nct'] for t in read('trials')['items']}
    ids={}; articles=[];studies={}; errors=[]
    for label,term in TERMS.items():
        try:
            q=SUBJECT+' AND '+term+' NOT (case reports[pt] OR retracted publication[pt] OR editorial[pt] OR letter[pt])'
            result=pubmed.get(pubmed.B+'esearch.fcgi',dict(db='pubmed',retmode='json',term=q,
                    datetype='edat',reldate=365,retmax=42))['esearchresult']
            for pmid in result['idlist']:
                if pmid not in existing and re.fullmatch(r'\d+',pmid):
                    ids.setdefault(pmid,[]).append(label)
        except Exception as e:errors.append([label,type(e).__name__])
    for j in range(0,len(ids),75):
        try:
            batch=list(ids)[j:j+75]
            raw=retrieve(PUB,dict(db='pubmed',retmode='xml',id=','.join(batch)))
            for a in ET.fromstring(raw).findall('PubmedArticle'):
                ident,details=publication(a)
                if ident not in batch or details['alerts']:continue
                item=pubmed.article(a,expanded=True)
                if item and item['date']>=ago(364):
                    item.update(discovery=ids[ident],cohort=details['group'])
                    articles.append(item)
        except Exception as e:errors.append(['PubMed',type(e).__name__])
    for label,cond,term in [('CNS','brain tumor OR glioma OR medulloblastoma OR ependymoma','pediatric OR children OR adolescents'),
                            ('All cancers',trials.COND,'pediatric OR paediatric OR adolescents OR childhood'),
                            ('AYA',trials.COND,'AREA[BriefTitle]("adolescent and young adult" OR "adolescents and young adults" OR AYA OR "childhood cancer survivors")')]:
        try:
            args={'query.cond':cond,'query.term':term,'sort':'LastUpdatePostDate:desc','pageSize':150,'format':'json'}
            if label!='AYA':args['filter.advanced']='AREA[StdAge]CHILD AND AREA[StdAge]ADULT'
            response=json.loads(retrieve(CT,args))
            for row in response['studies']:
                p=row['protocolSection']
                if p['identificationModule']['nctId'] in old:continue
                t=trials.convert(p,expanded=True)
                if not t:continue
                t['events']=trials.events(t,{})
                if not t['events'] or t['events'][0]['date']<ago(364):continue
                t.update(cohort=trial_group(p),discovery=[label])
                t.pop('summary',None)
                studies[t['nct']]=t
        except Exception as e:errors.append([label,type(e).__name__])
    print('Supplemental publications',len(articles),'registry records',len(studies),'unavailable queries',errors)
    return {'updated':NOW,'pubs':articles,'trials':list(studies.values()),'errors':errors}


if __name__=='__main__':
    Path(sys.argv[1]).write_text(json.dumps(expand(),ensure_ascii=False,separators=(',',':'))+'\n')
