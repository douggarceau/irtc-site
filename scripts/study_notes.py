"""Join a finite, dated set of public abstract extractions to the screened release."""
from datetime import date
from pathlib import Path
import hashlib
import json
import re

SOURCE = Path(__file__).resolve().parents[1]/'research'/'abstracts.json'
LOCK = '8f4a2916bf04174a8aae7901914bb46ca593d3a6bacc213d74cc360cd9bf360c'
FIELDS = set('evidence doi checked kind design cohort endpoint observation limit terms'.split())
KINDS = set('observational mimic laboratory review randomized synthesis trial followup protocol'.split())


def public_notes(release, path=SOURCE):
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=LOCK:
        raise ValueError('Study notes changed independently of their source lock')
    inputs=json.loads(raw)
    excluded={r['affected'] for r in release['corrections']}
    output={}
    for row in release['items']:
        pmid=row.get('pmid')
        if row['key']!='pubs' or pmid not in inputs or pmid in excluded:
            continue
        item=inputs[pmid]
        if (set(item)!=FIELDS or item['kind'] not in KINDS or
            not re.fullmatch(r'[0-9]+',pmid) or not re.fullmatch(r'[a-f0-9]{64}',item['evidence']) or
            date.fromisoformat(item['checked']).isoformat()!=item['checked'] or
            any(not isinstance(x,str) or len(x)>500 or '<' in x for x in item.values())):
            raise ValueError('Malformed study note')
        if (row['url']=='https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/' and
            row.get('doi')==item['doi'] and row['evidence']==item['evidence']):
            output[pmid]=item
    return output
