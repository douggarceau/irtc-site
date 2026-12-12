"""Pediatric scope, disease navigation and retrieval helpers shared by all sources."""
import datetime as dt
import html, json, re, time, urllib.request, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT/'data'/'oncology'
TODAY = dt.datetime.now(dt.timezone.utc).date()
NOW = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%MZ')
def ago(days):
    return (TODAY-dt.timedelta(days=days)).isoformat()
def clean(s):
    return ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', s or '')).split())
def read(name, default=None):
    path = DATA/(name+'.json')
    return json.loads(path.read_text()) if path.exists() else ({} if default is None else default)
def write(name, data):
    DATA.mkdir(parents=True, exist_ok=True)
    path = DATA/(name+'.json')
    path.with_suffix('.tmp').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')
    path.with_suffix('.tmp').replace(path)
def get(url, params=None, body=None, xml=False):
    if params: url += '?' + urllib.parse.urlencode(params)
    request=urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
        headers={'User-Agent':'Enclave-Pediatric-Oncology/1.0', **({'Content-Type':'application/json'} if body else {})})
    for i in range(3):
        try:
            time.sleep(1.1 if body else .45)
            with urllib.request.urlopen(request,timeout=75) as r:
                return r.read() if xml else json.load(r)
        except (OSError, ValueError) as exc:
            if i==2 or getattr(exc,'code',0) in (400,404): raise
            time.sleep(4*(i+1))

# Nonexclusive subject tags, never evidence of study eligibility.
TREE=[
 ('brain','Neuro-oncology / Brain & CNS',r'posterior fossa tumou?r|brain (?:cancer|tumou?r|neoplasm|malignan)|central nervous system (?:cancer|tumou?r|neoplasm|malignan|carcinoma)|\bCNS (?:cancer|tumou?r|neoplasm|malignan|carcinoma)|intracranial (?:tumou?r|neoplasm|germin)|neuro[- ]?oncolog|glioneuronal|meningioma|\bgliomas?\b|optic pathway tumou?r|choroid plexus (?:carcinoma|tumou?r)|cns embryonal',[
 ('infant-glioma','Infant-type hemispheric glioma',r'infant[- ]type hemispheric glioma'),
 ('atrt','AT/RT',r'\bAT[ /-]?RTs?\b|atypical teratoid|CNS rhabdoid'),
 ('medulloblastoma','Medulloblastoma',r'medulloblastoma'),
 ('dmg','Diffuse midline glioma / DIPG',r'diffuse midline glioma|intrinsic pontine|\bDIPG\b|H3 K27[- ]altered'),
 ('lgg','Low-grade glioma',r'low[- ]grade (?:\w+ ){0,2}glioma|\bp?LGG\b|pilocytic astrocytoma|optic pathway glioma'),
 ('hgg','High-grade glioma',r'high[- ]grade (?:\w+ ){0,2}glioma|\bp?HGG\b|glioblastoma'),
 ('astrocytoma','Astrocytoma',r'astrocytoma|astrocytic tumou?r'),
 ('ependymoma','Ependymoma',r'ependymoma|ependymal tumou?r'),
 ('craniopharyngioma','Craniopharyngioma',r'craniopharyngioma'),
 ('embryonal','Other CNS embryonal tumors',r'pineoblastoma|\bETMR\b|embryonal tumou?r with multilayered rosettes'),
 ('spinal','Spinal cord tumors',r'spinal (?:cord )?(?:tumou?r|neoplasm|glioma|ependymoma|astrocytoma)'),
 ('cns-germ','CNS germ cell tumors',r'(?:brain|central nervous system|CNS|intracranial|pineal) germ|germinoma\b')]),
 ('leukemia','Leukemia & myeloid cancers',r'leuk[ae]+mia|leuk[ae]+mic|myeloproliferative',[
 ('all-leukemia','Acute lymphoblastic leukemia',r'\b(?:pa?ediatric|childhood|infant|refractory|relapsed) ALL\b|lympho(?:blastic|cytic|id) leuk[ae]+mia|\b[BT][- ]ALL\b'),
 ('aml','Acute myeloid leukemia',r'acute myelo(?:id|genous|blastic) leuk[ae]+mia|\bAML\b'),
 ('apl','Acute promyelocytic leukemia',r'promyelocytic leuk[ae]+mia'),
 ('cml','Chronic myeloid leukemia',r'chronic myelo(?:id|genous) leuk[ae]+mia|\bCML\b'),
 ('jmml','Juvenile myelomonocytic leukemia',r'juvenile myelomonocytic|\bJMML\b'),
 ('mds','Myelodysplastic syndromes',r'myelodysplas')]),
 ('lymphoma','Lymphoma',r'lymphoma|lymphoproliferative disorder',[
 ('hodgkin','Hodgkin lymphoma',r'(?<!non-)(?<!non )(?<!non)Hodgkin'),
 ('nhl','Non-Hodgkin lymphoma',r'non[- ]?Hodgkin|large B.cell lymphoma|Burkitt|anaplastic large cell|lymphoblastic lymphoma|T.cell lymphoma'),
 ('burkitt','Burkitt lymphoma',r'Burkitt'),
 ('alcl','Anaplastic large cell lymphoma',r'anaplastic large cell lymphoma|\bALCL\b'),
 ('lbl','Lymphoblastic lymphoma',r'lymphoblastic lymphoma')]),
 ('neuroblastoma','Neuroblastoma',r'neuroblastoma|neuroblastic tumou?r',[
 ('hrnb','High-risk neuroblastoma',r'high[- ]risk (?:\w+ ){0,2}neuroblastoma'),
 ('relapsed-nb','Relapsed or refractory neuroblastoma',r'(?:recurrent|relapsed|refractory).{0,40}neuroblastoma|neuroblastoma.{0,25}(?:relapse|refractory)')]),
 ('bone','Bone tumors',r'bone (?:tumou?r|cancer|sarcoma|neoplasm)|sarcoma of bone',[
 ('osteosarcoma','Osteosarcoma',r'osteosarcoma|osteogenic sarcoma'),
 ('ewing','Ewing sarcoma',r'Ewing.?s? (?:family|sarcoma|tumou?r)'),
 ('chordoma','Chordoma & chondrosarcoma',r'chordoma|chondrosarcoma')]),
 ('soft-tissue','Soft tissue sarcomas',r'\bpa?ediatric sarcoma|soft[- ]tissue (?:tumou?r|cancer|neoplasm|sarcoma)|fibrosarcoma|angiosarcoma|leiomyosarcoma|liposarcoma|epithelioid sarcoma|spindle cell sarcoma',[
 ('rms','Rhabdomyosarcoma',r'rhabdomyosarcoma'),
 ('synovial','Synovial sarcoma',r'synovial sarcoma'),
 ('dsrct','Desmoplastic small round cell tumor',r'desmoplastic small round cell|\bDSRCT\b'),
 ('mpnst','Peripheral nerve sheath tumors',r'malignant peripheral nerve sheath|\bMPNST\b')]),
 ('kidney','Kidney tumors',r'(?:renal|kidney) (?:cancer|tumou?r|neoplasm)|sarcoma of the kidney|rhabdoid tumou?r of the kidney',[
 ('wilms','Wilms tumor',r'Wilms.? tumou?r|nephroblastoma'),
 ('rcc','Renal cell carcinoma',r'renal cell carcinoma')]),
 ('eye','Eye cancers',r'(?:eye|ocular|intraocular) (?:cancer|tumou?r|malignan)',[
 ('retinoblastoma','Retinoblastoma',r'retinoblastoma(?! protein| gene| pathway)'),
 ('uveal','Uveal melanoma',r'uveal melanoma')]),
 ('liver','Liver tumors',r'(?:liver|hepatic) (?:tumou?r|cancer|neoplasm)|embryonal sarcoma of the liver',[
 ('hepatoblastoma','Hepatoblastoma',r'hepatoblastoma'),
 ('hcc','Hepatocellular carcinoma',r'hepatocellular carcinoma|fibrolamellar carcinoma')]),
 ('germ-cell','Germ cell & gonadal tumors',r'germ[- ]cell (?:tumou?r|cancer|neoplasm)|germinoma|teratoma|yolk sac tumou?r',[
 ('ovary','Ovarian tumors',r'ovarian (?:germ|tumou?r|cancer|malignan|neoplasm)'),
 ('testis','Testicular tumors',r'testicular (?:germ|tumou?r|cancer|malignan|neoplasm)'),
 ('extragonadal','Extragonadal tumors',r'extragonadal|sacrococcygeal teratoma')]),
 ('histiocytosis','Histiocytic disorders',r'histiocytosis|histiocytic neoplasm',[
 ('lch','Langerhans cell histiocytosis',r'Langerhans cell histiocytosis'),
 ('histiocytic-sarcoma','Histiocytic sarcoma',r'histiocytic sarcoma')]),
 ('rare','Other solid & rare tumors',r'rare (?:pediatric |childhood )?(?:cancers?|tumou?rs?)|extracranial rhabdoid|pleuropulmonary blastoma|NUT carcinoma|pancreatoblastoma|sarcoma not otherwise specified',[
 ('thyroid','Thyroid cancer',r'thyroid (?:cancer|carcinoma|malignan)|carcinoma of the thyroid'),
 ('adrenal','Adrenocortical tumors',r'adrenocortical (?:carcinoma|cancer|tumou?r)'),
 ('skin','Melanoma & skin cancers',r'melanoma|skin cancer|basal cell carcinoma'),
 ('head-neck','Head & neck cancers',r'nasopharyngeal carcinoma|head and neck (?:cancer|tumou?r|carcinoma)|salivary gland (?:cancer|carcinoma|tumou?r)'),
 ('gut','Gastrointestinal cancers',r'colorectal cancer|gastric cancer|gastrointestinal stromal|pancreatic cancer'),
 ('lung','Lung & chest tumors',r'lung cancer|pleuropulmonary blastoma|thymoma|thymic carcinoma'),
 ('endocrine','Neuroendocrine tumors',r'neuroendocrine (?:cancer|tumou?r|neoplasm)|paraganglioma|pheochromocytoma')]),
 ('care','Supportive care & survivorship',r'rehabilitation|physical activity|fatigue|fertility preservation|nursing|symptom management|supportive care|palliative|quality of life|psychosocial|pain management|symptom burden',[
 ('survivorship','Survivorship & late effects',r'survivor|late effects|long.term (?:effects|toxicity)|cardiotoxic|ototoxici'),
 ('family','Families & caregivers',r'caregiv|parental|parents|family support|families of'),
 ('predisposition','Cancer predisposition',r'predisposition|Li.Fraumeni|hereditary cancer'),
 ('transplant','Transplant & cellular therapy',r'hematopoietic|haematopoietic|stem cell transplant|CAR[- ]?T\b|chimeric antigen receptor')]),
 ('general','General pediatric oncology',r'(?!)',[])
]
RULES=[(k,re.compile(p,re.I),[(ck,re.compile(cp,re.I)) for ck,_,cp in kids]) for k,_,p,kids in TREE]
TOPICS=[dict(id=k,label=l,children=[dict(id=a,label=b) for a,b,c in kids]) for k,l,p,kids in TREE]
def tags(text):
    out=[]
    for key,rx,kids in RULES:
        hits=[k for k,r in kids if r.search(text)]
        if hits or rx.search(text): out.extend([key]+hits)
    if not out or out[0]=='care': out.append('general')
    return out

# Child–Pugh is a classification. Require a separate pediatric signal.
PED=re.compile(r'\b(?:pa?ediatric\w*|children|child(?![\s\u2010-\u2015-]+(?:turcotte[\s\u2010-\u2015-]+)?pugh\b)|childhood|infants?|adolescents?|neonat(?:e|al)s?|boys|girls|pa?ediatrician\w*)\b',re.I)
ONC=re.compile(r'\b(?:cancer\w*|oncol\w*|neoplas\w*|malignan\w*|tumou?rs?|leuk[ae]+mi\w*|\w*lymphoma\w*|\w*blastomas?|\w*sarcomas?|\w*gliomas?|chordomas?|germinomas?|rhabdoid|germ cell (?:cancer|tumou?r)|pleuropulmonary blastoma|uveal melanoma|Wilms|DICER1|\w*carcinomas?|astrocytomas?|ependymomas?|craniopharyngiomas?|melanomas?|histiocytosis|DIPG|AT/RT|ATRT|JMML|AML)\b',re.I)
ADULT=re.compile(r'\badults?\b|adult[- ]onset|\bAYA[s]?\b|grown.up|maternal cancer|pregnan(?:t|cy)|offspring of',re.I)
BAD=re.compile(r'case reports?|case series|a case of|erratum|corrigendum|retract(?:ion|ed)|children of (?:mothers|parents|patients|women|adults)|parental cancer|parents? with cancer|cancer in parents|parent with (?:a )?cancer|survivors? of adult|adult survivors?|in adulthood|adulthood cancer|cancer in adulthood|pediatrician[s]? with|children.s hospital (?:employees|staff)|non[- ]?(?:malignant|neoplastic) (?:disease|disorder)|benign (?:skin|bone|soft tissue)|cancer risk in adulthood',re.I)
def in_scope(title,abstract=''):
    """Use explicit pediatric oncology context, never a diagnosis alone."""
    if not title or BAD.search(title) or ADULT.search(title): return False
    text=title+' '+abstract
    if BAD.search(abstract[:420]) or re.search(r'cancer in (?:a )?parent|mothers? (?:with|diagnosed)|cancer during pregnancy|breast cancer in women|children of cancer patients|adult[- ]type|^adult|in middle age|fathers? with|breast cancer risk in women|cancer in later life',title,re.I): return False
    if not ONC.search(text) or not PED.search(text): return False
    if ADULT.search(abstract) and not re.search(r'(?:pa?ediatric|child) (?:subgroup|cohort|subset|stratum|arm).{0,80}(?:separat|specifically|stratif)|separately (?:for|in) (?:children|pa?ediatric)',abstract,re.I):
        return False
    if re.search(r'\b(?:aged? |ages? |aged? from )?\d{1,2}\s*(?:to|[-–])\s*(?:19|[2-9]\d)\s*(?:years?|yrs?)\b',text,re.I): return False
    if re.search(r'cervical cancer education|tobacco|ageing|pregnancy|cancer awareness among|breast cancer awareness|cancer screening awareness|boys and men|girls and women|mother.s cancer|risk of breast cancer|HPV vaccine|HPV vaccination|risk of cervical|HPV awareness|vaccine uptake',title,re.I):return False
    if PED.search(title) and ONC.search(title): return True
    if not PED.search(title):
        specific=any(k not in ('general','family','care','predisposition','transplant','survivorship') for k in tags(title))
        study=re.search(r'(?:we |study |trial |methods|patients|includ|enroll|analys|cohort|reviewed|evaluate|diagnos|recruit|participants).{0,85}(?:\bchildren\b|pa?ediatric patients|pa?ediatric cohorts?|\binfants?\b)',abstract,re.I)
        if not specific and not re.search(r'caregiv|palliat|parents?|families of', title,re.I):return False
        if not (study or re.search(r'\b(?:pa?ediatric|childhood)\b',abstract[:250],re.I)):return False
    return any(PED.search(s) and ONC.search(s) and not ADULT.search(s) for s in re.split(r'[.!?]\s+',abstract[:1700]) if len(s)<720) and bool(ONC.search(title) or PED.search(title) or re.search('caregiv|palliat|survivor|anticancer',title,re.I))
def categorize(title,abstract=''):
    out=tags(title)
    if out[0] in ('care','general'):
        out=tags(title+' '+abstract[:500])
    return out
