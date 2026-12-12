"""Refresh independent pediatric sources, retaining the last valid file on failure."""
from oncology import *
import pubmed, trials, sleuth
import traceback

def refresh():
    errors=[]
    write('topics',TOPICS)
    for name,fetch,minimum in [('pubs',pubmed.fetch,10),('trials',trials.fetch,5),('preprints',sleuth.preprints,1),('grants',sleuth.grants,1)]:
        try:
            items=fetch()
            if name=='trials':
                items,sites=items
                if len(sites)<10: raise ValueError('No reliable site list')
            if len(items)<minimum or not all(x.get('title') and x.get('topics') for x in items):
                raise ValueError('Unexpected response for '+name+' ('+str(len(items))+')')
            if name=='trials':
                write('sites',dict(updated=NOW,items=sites))
                print('sites',len(sites),len({s['country'] for s in sites}),'countries')
            write(name,dict(updated=NOW,total=len(items),items=items))
            print(name,len(items),'brain',sum('brain' in v['topics'] for v in items),flush=True)
        except Exception:
            traceback.print_exc()
            print('::warning::Retaining last good snapshot for '+name,flush=True)
            errors.append(name)
    import publish
    publish.build()
    return errors
if __name__=='__main__':
    errors=refresh()
    if errors: raise SystemExit('Failed sources: '+', '.join(errors))
