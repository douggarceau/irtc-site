"""Conservative screening rules. Eligibility, study population and research setting differ."""
import re
from decimal import Decimal
from oncology import PED, ONC, BAD

AYA = re.compile(r'\b(?:AYA(?:s)?|adolescents?\s+(?:and|&|/)\s*(?:young\s+)?adults?|adolescent[- /]young adult)\b', re.I)
SURV = re.compile(r'\b(?:survivors?|survivorship|late effects?|long[- ]term sequelae)\b',re.I)
MODEL = re.compile(r'\b(?:preclinical|pre-clinical|xenografts?|organoids?|cell lines?|in vitro|murine|mouse models?|mice|animal models?|patient-derived models?)\b',re.I)
ADULT = re.compile(r'\badults?\b|\badult[- ]onset\b',re.I)
GROUP = re.compile(r'\b(?:pa?ediatric (?:subgroup|cohort|subset|patients|arm|participants|stratum)|\d+ children|\d+ adolescents|(?:participants|patients) (?:aged |younger than |under )?(?:<\s*18|under 18)|children and adults|adults and children|separately (?:for|in) children)\b',re.I)
EXCLUDE = re.compile(r'\b(?:parental cancer|children of (?:parents|adults|women|mothers|fathers|patients)|cancer in (?:a )?parent|parent with cancer|pregnan\w*|adult[- ]onset|maternal cancer|childbearing|children.s hospital employees)\b',re.I)
SPAN = re.compile(r'\b(?:ages?|aged|ages? ranging from)\s+(\d{1,2})\s*(?:to|[-–])\s*(\d{1,2})\s*(?:years?|yrs?)\b',re.I)
ALERT = re.compile(r'^(?:withdrawn|retraction|retracted|expression of concern|published erratum|corrigendum|correction)\b',re.I)


def classify(title, abstract=''):
    """Classify topical evidence, never infer individual eligibility or efficacy."""
    text = title+' '+abstract[:3500]
    if not title or ALERT.search(title.strip()) or EXCLUDE.search(title) or not ONC.search(text):
        return 'unresolved'
    if re.search(r'\b(?:testicular benign|benign testicular) tumou?rs?\b',title,re.I) and not re.search(
            r'\b(?:malignant|cancer|carcinoma)\b',title,re.I):
        return 'unresolved'
    if re.search(r'child[\s‐-―-]+(?:turcotte[\s‐-―-]+)?pugh\b',title,re.I) and not PED.search(title):
        return 'unresolved'
    span = SPAN.search(text)
    lead=abstract[:550]
    pediatric = PED.search(title) or GROUP.search(abstract) or re.search(
        r'\b(?:children with|adolescents with|infants with|(?:in|among|for|of|on|treating) (?:pa?ediatric|childhood)|^(?:pa?ediatric|childhood))\b',lead,re.I)
    if pediatric and (SURV.search(title) or (SURV.search(abstract[:220]) and re.search('childhood cancer',text,re.I))):
        return 'survivorship'
    if pediatric and (MODEL.search(title) or MODEL.search(abstract[:500]) and
                      not re.search(r'clinical trial|enrolled|randomi[sz]ed patients',title,re.I)):
        return 'preclinical'
    if AYA.search(title) or (AYA.search(abstract[:350]) and not PED.search(title)):
        return 'aya'
    if span and int(span[1]) < 18 <= int(span[2]):
        # Explicit pediatric populations spanning the eighteenth birthday.
        # Keep these separate from exclusively under-18 cohorts.
        if int(span[2])==18 and PED.search(title):
            return 'mixed'
        return 'mixed' if GROUP.search(text) else 'unresolved'
    if ADULT.search(text) or (span and int(span[1])>=18):
        return 'mixed' if GROUP.search(text) else 'unresolved'
    if pediatric and not BAD.search(title):
        return 'pediatric'
    return 'unresolved'


def age_years(label):
    match = re.fullmatch(r'(\d+(?:\.\d+)?) (year|month|week|day|hour|minute)s?',label or '',re.I)
    if not match:
        return None
    return Decimal(match[1])/Decimal(dict(year=1,month=12,week=52,day=365,hour=8760,minute=525600)[match[2].lower()])


def trial_group(study):
    m=study.get('eligibilityModule',{})
    ages=set(m.get('stdAges',[]))
    low,high=age_years(m.get('minimumAge')),age_years(m.get('maximumAge'))
    title=study.get('identificationModule',{}).get('briefTitle','')
    if high is None or low is not None and high<low:
        return 'unresolved'
    if ages=={'CHILD'} and high<18:
        return 'pediatric'
    if low is None:
        return 'unresolved'
    if 'CHILD' in ages and 'ADULT' in ages and low<18<=high:
        # Broad all-age protocols need an explicit pediatric or AYA group.
        if high>39 and not GROUP.search(title) and not AYA.search(title):
            return 'unresolved'
        return 'aya' if AYA.search(title) else 'mixed'
    if 'ADULT' in ages and 18<=low<=high<=39 and AYA.search(title):
        return 'aya'
    if 'ADULT' in ages and SURV.search(title) and re.search(r'childhood|pediatric',title,re.I):
        return 'survivorship'
    return 'unresolved'
