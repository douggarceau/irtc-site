"""Transparent rule challenge set. Hand-authored fixtures are not a clinical validation set."""
from collections import Counter
import json
from cohorts import classify,trial_group

CASES=[
 ('pediatric','Childhood leukemia',''),
 ('pediatric','Pediatric high-grade glioma',''),
 ('pediatric','Brain tumors in children',''),
 ('pediatric','Paediatric sarcoma in Europe',''),
 ('pediatric','Burden in caregivers of children with cancer',''),
 ('pediatric','Child-Pugh classification in children with liver cancer',''),
 ('mixed','Neuroblastoma in children and adults',''),
 ('mixed','Sarcoma across age groups','The pediatric subgroup included 12 children and 19 adults.'),
 ('mixed','Childhood cancer in a mixed cohort','We studied 12 children and adults aged 8 to 25 years.'),
 ('mixed','Adults and children with brain tumors',''),
 ('aya','Cancer in adolescents and young adults',''),
 ('aya','AYA lymphoma outcomes',''),
 ('aya','Adolescent and young adult oncology care',''),
 ('survivorship','Late effects among childhood cancer survivors',''),
 ('survivorship','Adult survivors of childhood glioma',''),
 ('survivorship','Pediatric oncology survivorship and transition',''),
 ('preclinical','Childhood neuroblastoma organoids',''),
 ('preclinical','Patient-derived models of pediatric leukemia',''),
 ('preclinical','Cell lines from childhood cancer',''),
 ('unresolved','Adult glioma',''),
 ('unresolved','Children of parents with cancer',''),
 ('unresolved','Child-Pugh and liver cancer',''),
 ('unresolved','Child–Turcotte–Pugh score in hepatocellular carcinoma',''),
 ('unresolved','Pediatric asthma support',''),
 ('unresolved','Correction: childhood glioma',''),
 ('unresolved','Age distributions in lymphoma','Patients aged 12 to 71 years.'),
 ('unresolved','Adult-onset cancer and childhood exposure',''),
 ('unresolved','Adult cancer risk','Children were mentioned in a discussion of families.'),
 ('unresolved','Pregnancy and cancer',''),
 ('unresolved','Mouse models in lung cancer',''),
 ('unresolved','Treatment of breast cancer','Other pediatric cancers may be relevant.'),
 ('unresolved','Childhood exposures and cancer in adults',''),
]
TRIALS=[
 ('pediatric','6 Months','17 Years',['CHILD'],'Childhood leukemia'),
 ('pediatric','1 Year','215 Months',['CHILD'],'Brain cancer'),
 ('unresolved','16 Years','18 Years',['CHILD'],'Brain cancer'),
 ('mixed','12 Years','25 Years',['CHILD','ADULT'],'Bone sarcoma'),
 ('mixed','1 Year','80 Years',['CHILD','ADULT'],'Brain tumors in children and adults'),
 ('unresolved','1 Year','80 Years',['CHILD','ADULT'],'Lung cancer'),
 ('unresolved','30 Years','17 Years',['CHILD'],'Brain cancer'),
 ('unresolved','','',['CHILD'],'Childhood cancer'),
 ('aya','18 Years','35 Years',['ADULT'],'AYA sarcoma'),
 ('aya','15 Years','39 Years',['CHILD','ADULT'],'Adolescent and young adult oncology'),
 ('survivorship','19 Years','70 Years',['ADULT'],'Adult survivors of childhood cancer'),
 ('unresolved','18 Years','65 Years',['ADULT'],'Lymphoma in adults'),
]


def measure():
    examples=[(expected,classify(title,abstract)) for expected,title,abstract in CASES]
    for expected,lower,upper,ages,title in TRIALS:
        examples.append((expected,trial_group(dict(eligibilityModule=dict(minimumAge=lower,
            maximumAge=upper,stdAges=ages),identificationModule={'briefTitle':title}))))
    positive=lambda k:k!='unresolved'
    counts=Counter((positive(a),positive(b)) for a,b in examples)
    tp,fp,fn,tn=[counts[t] for t in ((True,True),(False,True),(True,False),(False,False))]
    return dict(set='Authored screening fixtures v1',size=len(examples),tp=tp,fp=fp,fn=fn,tn=tn,
        precision=tp/(tp+fp) if tp+fp else None,recall=tp/(tp+fn) if tp+fn else None,
        exact=sum(a==b for a,b in examples),
        mismatches=[dict(case=i+1,expected=a,observed=b) for i,(a,b) in enumerate(examples) if a!=b])
if __name__=='__main__': print(json.dumps(measure()))
