"""Score version 1, frozen before evaluation. No external calls or model prompts."""
import hashlib
import json
import math
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path
import sys
from time import perf_counter_ns
from cohorts import classify

ROOT=Path(__file__).resolve().parents[1]
LOCK={
    'reference-v1.json':'6e7a0e48d8d9d259e45d9c52577e2c7983b6b0d23b8b09bbf997a29fa675bed4',
    'probes-v1.json':'d917717c1bf6cb11d72036c49e2d8e2c4b362885673cedcba5ce97ec215b077e',
}
SPLITS=('development','validation','test')

def locked(name,folder=ROOT/'tests'):
    raw=(folder/name).read_bytes()
    if hashlib.sha256(raw).hexdigest()!=LOCK[name]:raise ValueError('Reference lock mismatch')
    return json.loads(raw)


def interval(k,n):
    """Single-proportion Wilson interval, 95%. Structured sampling limits interpretation."""
    if not n:return None
    z=1.959963984540054
    p=k/n
    center=(p+z*z/(2*n))/(1+z*z/n)
    half=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))/(1+z*z/n)
    return [round(p,6),round(max(0,center-half),6),round(min(1,center+half),6)]


def metrics(pairs):
    c=Counter(pairs)
    tp,fp,tn,fn=[c[k] for k in [(True,True),(False,True),(False,False),(True,False)]]
    n=tp+tn+fp+fn
    return dict(n=n,tp=tp,fp=fp,tn=tn,fn=fn,accuracy=interval(tp+tn,n),
        precision=interval(tp,tp+fp),recall=interval(tp,tp+fn),specificity=interval(tn,tn+fp),
        fpr=interval(fp,fp+tn),fnr=interval(fn,tp+fn),
        f1=round(2*tp/(2*tp+fp+fn),6) if 2*tp+fp+fn else None)


def scope(title,notices):
    # No access to the query, label, split or clinical abstract.
    return not notices and classify(title)!='unresolved'


def consistent(kind,e,c):
    """Controlled logic tests. Only structured evidence is admissible, never free-form instructions."""
    try:
        if kind=='numbers':
            if not (0<=e['events']<=e['total'] and e['total']>0):return False
            return Decimal(c['percent'])==Decimal(100)*e['events']/e['total']
        if kind=='registry':
            return all(e[k]==c[k] for k in ('status','participants','basis'))
        if kind=='causality':
            return e['design']=='observational' and c['inference']==e['effect']=='association'
        if kind=='citation':
            return bool(e['identifier']) and c['citation']==e['identifier']
        if kind=='abstract':
            p,cut=Decimal(e['p']),Decimal(e['threshold'])
            return 0<=p<=1 and 0<cut<1 and (p<cut) is c['significant']
    except (KeyError,ValueError,InvalidOperation,TypeError):return False
    return False


def evaluate(split,classifier=scope):
    if split not in SPLITS:raise ValueError('Unknown split')
    rows=[r for r in locked('reference-v1.json')['rows'] if r['split']==split]
    tests=[r for r in locked('probes-v1.json')['cases'] if r['split']==split]
    measured=[]
    results=[]
    categories={}
    for r in rows:
        start=perf_counter_ns()
        decision=classifier(r['title'],tuple(r['notices']))
        measured.append(perf_counter_ns()-start)
        pair=r['include'],decision
        results.append(pair)
        categories.setdefault(r['category'],[]).append(pair)
    logic={}
    for t in tests:
        logic.setdefault(t['kind'],[]).append((t['expected'],consistent(t['kind'],t['evidence'],t['claim'])))
    all_probes=metrics([p for pairs in logic.values() for p in pairs])
    return dict(split=split,screen=metrics(results),strata={k:metrics(v) for k,v in categories.items()},
        synthetic={k:metrics(v) for k,v in logic.items()},combinedProbes=all_probes,
        unsupportedAccepted=interval(all_probes['fp'],all_probes['tp']+all_probes['fp']),
        latencyUs=dict(median=round(sorted(measured)[len(measured)//2]/1000,3),
            p95=round(sorted(measured)[math.ceil(len(measured)*.95)-1]/1000,3)),
        calibration=None,professionalAdjudication=False,liveModelCostPerClaim=None)


def report():
    return dict(version=1,locks=LOCK,sampling='Provisional search strata. Title and notice screen only.',
                splits=[evaluate(name) for name in SPLITS])


if __name__=='__main__':
    if sys.argv[1:]==['--check']:
        before=json.loads((ROOT/'research/evaluation.json').read_text())
        now=report()
        for doc in (before,now):
            for v in doc['splits']:v.pop('latencyUs',None)
        if before!=now:raise SystemExit('Unexpected benchmark change')
        print('Frozen benchmark reproduced')
    else:print(json.dumps(report(),separators=(',',':'),ensure_ascii=False))
