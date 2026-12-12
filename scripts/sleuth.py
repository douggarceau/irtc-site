"""Europe PMC preprints and NIH RePORTER awards, refreshed independently."""
from oncology import *

def preprints():
    q='(TITLE_ABS:pediatric OR TITLE_ABS:paediatric OR TITLE_ABS:childhood OR TITLE_ABS:children) AND (TITLE:cancer* OR TITLE:tumor* OR TITLE:tumour* OR TITLE:leukemia* OR TITLE:lymphoma* OR TITLE:glioma* OR TITLE:neuroblastoma* OR TITLE:medulloblastoma* OR TITLE:sarcoma* OR TITLE:oncology OR TITLE:leukaemia* OR TITLE:osteosarcoma* OR TITLE:retinoblastoma* OR TITLE:ependymoma*) AND SRC:PPR AND FIRST_PDATE:[%s TO %s]'%(ago(180),ago(0))
    args=dict(format='json',pageSize=200,sort='FIRST_PDATE_D desc',resultType='core',query=q,cursorMark='*')
    items={}
    for _ in range(4):
        d=get('https://www.ebi.ac.uk/europepmc/webservices/rest/search',args)
        rows=d['resultList']['result']
        for r in rows:
            title=clean(r.get('title')); abstract=clean(r.get('abstractText'))
            if not in_scope(title,abstract) or not r.get('firstPublicationDate') or re.search(r'withdrawn|retracted', title,re.I):continue
            au=(r.get('authorString') or '').split(', ')
            doi=r.get('doi','')
            server=(r.get('bookOrReportDetails') or {}).get('publisher') or 'Europe PMC'
            key=doi.lower() if doi else r['id']
            items.setdefault(key,dict(id=r['id'],title=title,date=r['firstPublicationDate'],server=server,doi=doi,
                first=au[0],nauth=len(au),url=('https://doi.org/'+doi) if doi else 'https://europepmc.org/article/PPR/'+r['id'],topics=categorize(title,abstract)))
        if len(rows)<args['pageSize'] or not d.get('nextCursorMark'):break
        args['cursorMark']=d['nextCursorMark']
    return list(items.values())

def grants():
    criteria=dict(advanced_text_search=dict(operator='or',search_field='projecttitle,abstracttext',
        search_text='"pediatric cancer" OR "childhood cancer" OR "pediatric oncology" OR "pediatric brain" OR "childhood leukemia" OR "pediatric leukemia" OR "pediatric glioma" OR "pediatric sarcoma" OR "neuroblastoma" OR "medulloblastoma" OR "retinoblastoma" OR "Wilms tumor" OR "rhabdomyosarcoma" OR "hepatoblastoma"'),
        fiscal_years=[TODAY.year-1,TODAY.year,TODAY.year+1])
    fields='ApplId ProjectNum CoreProjectNum ProjectTitle PrincipalInvestigators Organization AwardAmount FiscalYear ProjectStartDate ProjectEndDate AwardNoticeDate AgencyIcAdmin AbstractText'.split()
    out={}
    for offset in range(0,1500,500):
        body=dict(criteria=criteria,include_fields=fields,offset=offset,limit=500,sort_field='award_notice_date',sort_order='desc')
        rows=get('https://api.reporter.nih.gov/v2/projects/search',body=body)['results']
        for x in rows:
            title=clean(x.get('project_title')); abstract=clean(x.get('abstract_text'))
            notice=(x.get('award_notice_date') or '')[:10]
            if not ago(365)<=notice<=ago(0) or not x.get('appl_id') or not in_scope(title,abstract):continue
            org=x.get('organization') or {}
            core=x.get('core_project_num') or x.get('project_num') or x['appl_id']
            pis=[clean(p.get('full_name')).title() for p in (x.get('principal_investigators') or [])]
            out.setdefault(core,dict(appl=x['appl_id'],num=x.get('project_num',''),title=title,pis=pis[:3],org=clean(org.get('org_name')).title(),
                city=clean(org.get('org_city')).title(),country=clean(org.get('org_country')).title(),amount=x.get('award_amount'),fy=x.get('fiscal_year'),notice=notice,
                end=(x.get('project_end_date') or '')[:10],ic=(x.get('agency_ic_admin') or {}).get('abbreviation',''),topics=categorize(title,abstract),
                url='https://reporter.nih.gov/project-details/%s'%x['appl_id']))
        if len(rows)<500:break
    return list(out.values())
