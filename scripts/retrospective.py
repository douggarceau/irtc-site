"""Compare two retrievals before considering a new release. No network or writes to the checkout."""
import json
from pathlib import Path
import sys
from datetime import datetime
from oncology import read


def compare(before,after):
    if not datetime.fromisoformat(before['checked'])<datetime.fromisoformat(after['checked']):
        raise ValueError('Recheck must be newer than baseline')
    events=[]
    totals={}
    for key in ('pubs','trials','grants','preprints','news'):
        old=before['sources'][key]['rows']
        source=after['sources'][key]
        new=source['rows']
        totals[key]=dict(requested=source['requested'],returned=len(new),
                         added=len(new.keys()-old.keys()),unavailable=len(old.keys()-new.keys()))
        for ident in sorted(set(old)|set(new)):
            was=old.get(ident)
            row=new.get(ident)
            flags=[]
            if not row:
                flags.append('unavailable')
            else:
                if row['alerts']:
                    flags.append('notice' if was and was['alerts']==row['alerts'] else 'new-notice')
                if was and was['alerts'] and set(was['alerts'])-set(row['alerts']):
                    # A disappearing relation cannot by itself clear a prior hold.
                    flags.append('review-previous-notice')
                if was and was['hash']!=row['hash']:
                    flags.append('source-revised')
                if was and was.get('directoryHash') and was['directoryHash']!=row.get('directoryHash'):
                    flags.append('directory-change')
                if key=='trials' and was and was['status']!=row['status']:
                    flags.append('status-change')
            if flags:
                event=dict(source=key,id=ident,flags=flags,prior=was and was['hash'],current=row and row['hash'],
                           notices=row and row['alerts'] or [])
                if 'status-change' in flags:
                    event.update(before=was['status'],after=row['status'])
                events.append(event)
    return dict(schema=1,baseline=before['checked'],checked=after['checked'],sources=totals,events=events)


if __name__=='__main__':
    report=compare(read('observed'),json.loads(Path(sys.argv[1]).read_text()))
    Path(sys.argv[2]).write_text(json.dumps(report,indent=2)+'\n')
    counts={k:sum(k in e['flags'] for e in report['events']) for k in
            ('new-notice','notice','status-change','unavailable','source-revised','directory-change','review-previous-notice')}
    print('Retrospective',json.dumps(counts))
    for event in report['events']:
        if set(event['flags']) & {'new-notice','status-change','review-previous-notice'}:
            print('Check',event['source'],event['id'],','.join(event['flags']))
    if counts['review-previous-notice']:
        raise SystemExit('Previous notice requires adjudication')
    if any(not s['returned'] for s in report['sources'].values()):
        raise SystemExit('Whole source unavailable')
