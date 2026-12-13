"""Constrained improvement experiment for manual review prioritization, never for admission.
Only fixed audited templates may run. No untrusted executable code is accepted.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from evaluate import locked,scope,metrics

PATTERNS=('pediatric and adult','paediatric and adult','adults and children','children and adults')
TEMPLATE=r'''import re
def flag(title, notices):
    if notices or re.search(r"\b(corrigendum|correction|erratum|retraction|reply|letter|comment|correspondence|withdrawn|retracted)\b",title,re.I):
        return False
    if not re.search(r"\b(cancers?|oncology|leuk[ae]+mia|gliomas?|sarcomas?|lymphomas?|tumou?rs?)\b",title,re.I):
        return False
    return any(re.search(r"\b"+re.escape(token)+r"\b",title.casefold()) for token in {phrases!r})
'''
TEST='''assert flag({example!r}, [])
assert not flag({example!r}, ["source notice"])
assert not flag("adult study", [])
assert not flag("pediatric and adult dentistry", [])
assert not flag("pediatric and adulthood cancer", [])
assert not flag("Correction to pediatric and adult tumors", [])
assert not flag("Reply to a letter on pediatric and adult tumors", [])
'''

def compare_predictions(labels,submitted):
    if set(submitted)!=set(labels) or any(type(v) is not bool for v in submitted.values()):
        raise ValueError('Missing, duplicate or invalid candidate predictions')
    return metrics((label,submitted[key]) for key,label in labels.items())


def draft():
    rows=locked('reference-v1.json')['rows']
    failures=[r for r in rows if r['split']=='development' and r['include'] and not scope(r['title'],r['notices'])]
    phrases=tuple(p for p in PATTERNS if sum(p in x['title'].casefold() for x in failures)>=2)
    if not phrases:raise ValueError('No supported proposal')
    candidate=TEMPLATE.format(phrases=phrases)
    checks=TEST.format(example=phrases[0]+' cancer evidence review')
    code=candidate+checks+'''
import json,sys
inputs=json.load(sys.stdin)
print(json.dumps({k:flag(*v) for k,v in inputs.items()}))
'''
    result=dict(state='independent-review-required',purpose='Route selected missed titles to manual review',
        revision=hashlib.sha256(code.encode()).hexdigest(),developmentMisses=len(failures),patterns=phrases,
        source=candidate,tests=checks,changesToPublication=0,scores={})
    with tempfile.TemporaryDirectory() as work:
        file=Path(work)/'experiment.py'
        file.write_text(code)
        for split in ('development','validation'):
            inputs={r['pmid']:[r['title'],r['notices']] for r in rows if r['split']==split}
            labels={r['pmid']:r['include'] for r in rows if r['split']==split}
            child=subprocess.run([sys.executable,'-I','-B',str(file)],input=json.dumps(inputs),env={'LANG':'C'},
                check=True,capture_output=True,cwd=work,timeout=5,text=True)
            suggested=json.loads(child.stdout)
            baseline={k:scope(*v) for k,v in inputs.items()}
            alternate={k:baseline[k] or suggested[k] for k in baseline}
            result['scores'][split]=dict(baseline=compare_predictions(labels,baseline),
                includingReviewQueue=compare_predictions(labels,alternate),
                extraReview=sum(baseline[k]!=alternate[k] for k in baseline))
    return result

if __name__=='__main__':print(json.dumps(draft(),indent=2))
