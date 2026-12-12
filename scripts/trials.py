"""Child-only trial records, dated changes, and publicly listed research locations."""
from oncology import *
import unicodedata
NOVEL=r'tazemetostat|ribociclib|lee011|palbociclib|abemaciclib|alisertib|vorinostat|panobinostat|selinexor|olaparib|samotolisib|tipifarnib|ulixertinib|erdafitinib|ensartinib|larotrectinib|selpercatinib|vemurafenib|idasanutlin|ivosidenib|cabozantinib|cediranib|sirolimus|bortezomib|talabostat|everolimus|paxalisib|nivolumab|ipilimumab|pembrolizumab|atezolizumab|tiragolumab|durvalumab|ono-4538|car[ -]?t|\bcar\b|t cell|t-cell|lymphocyte|virus|g207|pvsripo|dnx|vaccine|8h9|moab|omburtamab|antibody|inhibitor|gallium|celecoxib|onivyde|talazoparib|nk cell|dendritic|chimeric|dfmo|eflornithine|amxt|onc206|becotatug|clr 131|zoledronic|fhd-609'
CARE=r'cyclophosphamide|etoposide|carboplatin|cisplatin|methotrexate|vincristine|thiotepa|melphalan|busulfan|topotecan|irinotecan|temozolomide|doxorubicin|ifosfamide|dactinomycin|gemcitabine|docetaxel|transplant|stem cell|chemotherapy|radiation|irradiation|radiotherapy|proton|surgery|surgical|backbone|quality|psychosocial|counseling|neurocog'
LB=r'liquid biopsy|cell-free|cfdna|ctdna|circulating tumor|cerebrospinal fluid'

ACTIVE={'RECRUITING','NOT_YET_RECRUITING','ACTIVE_NOT_RECRUITING','ENROLLING_BY_INVITATION','AVAILABLE'}
COND='cancer OR neoplasm OR leukemia OR lymphoma OR sarcoma OR brain tumor OR neuroblastoma OR retinoblastoma OR glioma OR medulloblastoma OR solid tumor OR hepatoblastoma OR Wilms tumor OR histiocytosis OR ependymoma OR germ cell tumor OR rhabdoid'
URL='https://clinicaltrials.gov/api/v2/studies'
def child_only(p):
  e=p.get('eligibilityModule',{})
  if set(e.get('stdAges',[]))!={'CHILD'}: return False
  m=re.fullmatch(r'(\d+(?:\.\d+)?) (year|month|week|day|hour|minute)s?',e.get('maximumAge',''),re.I)
  return bool(m and float(m[1])<18*{'year':1,'month':12,'week':52,'day':365,'hour':8760,'minute':525600}[m[2].lower()])
def pages():
  args={'query.cond':COND, 'filter.advanced':'AREA[StdAge]CHILD AND NOT AREA[StdAge]ADULT',
     'sort':'LastUpdatePostDate:desc','pageSize':150, 'format':'json'}
  for page in range(45):
    d=get(URL,args)
    stop=False
    for st in d['studies']:
      p=st['protocolSection']
      if p['statusModule'].get('lastUpdatePostDateStruct',{}).get('date','')<ago(365*4):
        stop=True
        continue
      if child_only(p):yield p
    if stop or not d.get('nextPageToken'):break
    args['pageToken']=d['nextPageToken']
def convert(p,expanded=False):
  idm=p['identificationModule']
  sm=p['statusModule']; dm=p.get('designModule',{})
  ivs=p.get('armsInterventionsModule',{}).get('interventions',[])
  locs=p.get('contactsLocationsModule',{}).get('locations',[])
  title=idm['briefTitle']; summ=clean(p.get('descriptionModule',{}).get('briefSummary',''))
  ivtxt=' '.join(i['name'] for i in ivs).lower(); full=(title+' '+summ+' '+ivtxt).lower()
  conditions=p.get('conditionsModule',{}).get('conditions',[])
  info=title+' '+' '.join(conditions)
  if not ONC.search(info) or re.search(r'(?i)\b(?:benign|non[- ]?malignant|non[- ]?cancer|non[- ]?oncolog|sickle cell|cerebral palsy|autism|healthy volunteers|ha?emangioma)\b',info): return
  if expanded:
    from cohorts import trial_group
    if trial_group(p) not in ('mixed','aya','survivorship'):return
  if (not expanded and ADULT.search(title)) or re.search(r'\bHPV\b|papillomavirus|sun protection|ultraviolet radiation exposure|breast cancer awareness|healthy participants',title,re.I):return
  if not re.search(r'\byears?\b',p['eligibilityModule']['maximumAge'],re.I) and not PED.search(info+' '+summ) and not re.search(r'infant|baby|neonat|babies',info+' '+summ,re.I):return
  if re.search(r'\b18 (?:Days|Weeks|Months)\b',p['eligibilityModule'].get('minimumAge','')) and not PED.search(info+' '+summ):return
  if not ONC.search(title+' '+summ) and not any(tags(c)[0] not in ('general','care') for c in conditions):return
  topics=tags(info)
  specific='atrt' in topics
  g=[]
  if re.search(NOVEL,ivtxt): g.append('novel')
  elif re.search(CARE,ivtxt) or any(i['type'] in('RADIATION','BEHAVIORAL') for i in ivs): g.append('care')
  if re.search(LB,full) and dm.get('studyType')=='OBSERVATIONAL' or re.search(r'liquid biopsy|cfdna|ctdna|cell-free',full): g.append('liquid')
  if dm.get('studyType')=='OBSERVATIONAL' and 'liquid' not in g: g.append('data')
  if not g: g.append('novel' if ivs else 'data')
  ther=[]
  for i in ivs:
    n=i['name']
    if i['type'] in('OTHER','PROCEDURE','GENETIC','DIAGNOSTIC_TEST','DEVICE') and not re.search(r'surg|transplant|car|t cell',n.lower()): continue
    if re.search(r'filgrastim|mesna|leucovorin|laboratory|pharmacolog|imaging|questionnaire|echocardiograph',n.lower()): continue
    if n.lower() not in [x.lower() for x in ther]: ther.append(n)
  return dict(nct=idm['nctId'],title=title,status=sm['overallStatus'],
    phase=[x.replace('PHASE','Phase ').replace('EARLY_Phase 1','Early Phase 1').replace('NA','N/A') for x in dm.get('phases',[])],
    industry=p['sponsorCollaboratorsModule']['leadSponsor'].get('class')=='INDUSTRY',type=dm.get('studyType'),start=sm.get('startDateStruct',{}).get('date',''),
    firstPosted=sm.get('studyFirstPostDateStruct',{}).get('date',''),lastUpdate=sm.get('lastUpdatePostDateStruct',{}).get('date',''),
    enroll=dm.get('enrollmentInfo',{}).get('count'),sponsor=p['sponsorCollaboratorsModule']['leadSponsor']['name'],
    countries=sorted({l.get('country') for l in locs if l.get('country')}),nsites=len(locs),specific=specific,
    minAge=p.get('eligibilityModule',{}).get('minimumAge',''),maxAge=p.get('eligibilityModule',{}).get('maximumAge',''),
    summary=(summ[:400].rsplit(' ',1)[0]+'…') if len(summ)>400 else summ,groups=g,therapies=ther[:8],topics=topics,conditions=conditions[:10],results=sm.get('resultsFirstPostDateStruct',{}).get('date',''))

def events(t,prev):
  # First observation is not a status change. Only infer a change between two dated snapshots.
  out={x['date']:x for x in prev.get('events',[]) if x['date']>=ago(365) and x['kind']!='update'}
  first,latest,results=t['firstPosted'],t['lastUpdate'],t['results']
  def add(date,kind,**meta):
    if date and ago(365)<=date<=ago(0):out[date]=dict(date=date,kind=kind,**meta)
  if latest not in out: add(latest,'update')
  add(first,'posted')
  if prev.get('status') and prev['status']!=t['status'] and latest>prev.get('lastUpdate',''):
    add(latest,'status',before=prev['status'],after=t['status'])
  add(results,'results')
  return sorted(out.values(),key=lambda x:x['date'],reverse=True)
def facility_name(l):
  name=re.sub(r'\s*(?:/ID#|[- ]Site Number:).*$', '', clean(l.get('facility')),flags=re.I)
  if not re.search(r'hospital|cent[er]|zentrum|clin[ií]|cancer|câncer|oncol|klinik|ch[u r]\b|univ|institu|istituto|children|spital|kranken|sickkids|skejby|health|medic|h[oô]pit|policlinico|infirmary|NHS|CHU|NCI|sjukhus|sanit|faculty|hastanesi|school of|fondation|Kanton|osped|IRCCS|fundac|fondaz|Fakult|CHRU|AP-HP|\bUZ |\bUMC\b|Kaiser|Sloan Kettering|Anderson|Gustave Roussy|CCOP|pediatr|nemocnice|UCSF|Rigshosp|^A\.?O\.?\b|SOLCA |St. Jude|Hautepierre|St Jude|ASST |LKH |oncolog|medizin|Permanente|GRAACC',name,re.I):return None
  if len(name)<3 or not l.get('country') or re.search(r'(?i)site (?:\d|#)|investigat(?:ive|or) (?:site|location)|for (?:more |additional )?information|study (?:site|center) \d|research site$|^site$|@|https?:|local institution|^location \d|^hospital$|^TBD$|^research center$|^trial site',name):return None
  if len(name)>240 or re.search(r'\b(?:contact|principal investigator|tel|fax|e-mail)\b|\d{7,}',name,re.I):return None
  return name

def fetch():
  prev={v['nct']:v for v in read('trials').get('items',[])}
  trials={}; sites={}
  for p in pages():
    t=convert(p)
    if t is None:continue
    nct=t['nct']; t['events']=events(t,prev.get(nct,{}))
    if t['status'] in ACTIVE or t['events']:trials[nct]=t
    for l in p.get('contactsLocationsModule',{}).get('locations',[]):
      name=facility_name(l)
      if not name:continue
      def norm(s):
        s=unicodedata.normalize('NFKD',s.casefold()).encode('ascii','ignore').decode() or s
        return re.sub(r'\W+','',re.sub(r'^(?:the )|\bsaint\b',lambda m:'st' if m[0]=='saint' else '',s))
      key=(norm(name),norm(l.get('city','')),l['country'])
      if key not in sites:
        sites[key]=dict(name=name,country=l['country'],city=l.get('city',''),region=l.get('state',''),trial=nct,date=t['lastUpdate'],topics=[],kind='Trial site')
      site=sites[key]
      site['topics']=sorted(set(site['topics']+t['topics']))
  return list(trials.values()),sorted(sites.values(),key=lambda s:(s['country'],s['city'],s['name']))
