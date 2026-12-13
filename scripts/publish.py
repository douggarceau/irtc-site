"""Build the home page index and per-topic RSS files from the same dated source records."""
from oncology import *
from email.utils import format_datetime
from xml.etree import ElementTree as ET
from collections import Counter
import unicodedata

BASE='https://douggarceau.github.io/irtc-site/'
LABELS={'posted':'Trial first posted','status':'Trial status change','results':'Results posted','update':'Registry update',
        'clinical':'Clinical study','teams':'Doctors & care teams','caregivers':'Caregivers','advances':'Research advance',
        'industry':'Industry news','regulatory':'Regulatory update','paper':'Journal article','preprint':'Preprint','grant':'Research award'}
def norm(s):return re.sub(r'[\W_]','',unicodedata.normalize('NFKD',s.casefold()))
def status(s):return s.replace('_',' ').lower().capitalize()
def candidates(at):
    # A single as-of date also makes historical checks reproducible.
    end=dt.date.fromisoformat(at[:10])
    start=(end-dt.timedelta(days=364)).isoformat()
    extra=read('extension')
    def items(key):
        return read(key).get('items',[])+extra.get(key,[])
    news=[]; seen=set(); titles=set(); dois=set()
    def add(v,kind,date,source,url,description='',channels=(),**kw):
        if not date or not start<=date<=at[:10] or not url.startswith('https://'):return
        t=norm(v['title']); doi=v.get('doi','').lower()
        if url.rstrip('/') in seen or (not kw.get('trial') and t in titles) or (doi and doi in dois):return
        seen.add(url.rstrip('/')); titles.add(t)
        if doi:dois.add(doi)
        topics=v['topics']; keys=set(channels)
        if 'family' in topics:keys.add('caregivers')
        if re.search('nursing|care team|pa?ediatric oncology nurses|workforce|burnout',v['title'],re.I):keys.add('teams')
        news.append(dict(date=date,label=LABELS[kind],title=v['title'],url=url,source=source,
            topics=topics,summary=description,channels=sorted(keys),kind=kind,**kw))
    for n in read('news').get('items',[]):
        if n['url'].startswith('https://pubmed.ncbi.nlm.nih.gov/'):continue
        add(n,n['kind'],n['date'],n['source'],n['url'],n['summary'],[n['kind'],'news']+({'clinical':['trials'],'regulatory':['industry']}.get(n['kind'],[])))
    for t in items('trials'):
        if not t['events']:continue
        e=t['events'][0]; dates={x['kind']:x['date'] for x in t['events']}
        age=(t['minAge']+' – '+t['maxAge']) if t['minAge'] else 'Up to '+t['maxAge'].lower()
        fields=[t['nct'],status(t['status']),age]+[p for p in t['phase'] if p!='N/A']
        if e['kind']=='status': fields[1]=status(e['before'])+' to '+status(e['after'])
        if 'results' in dates and e['kind']!='results':fields.append('Results posted '+dates['results'])
        channels=['trials']
        if 'results' in dates:channels.append('results')
        if t['status']=='RECRUITING':channels.append('recruiting')
        if t.get('industry'):channels.append('industry')
        if re.search(r'conference|congress|symposium',t['title'],re.I):channels.append('meetings')
        add(t,e['kind'],e['date'],t['sponsor'],'https://clinicaltrials.gov/study/'+t['nct'],' · '.join(fields),channels,
            trial=t['nct'],terms=' · '.join(t['conditions']+t['therapies']+t['countries']),first=t['firstPosted'],results=t['results'])
    for v in items('pubs'):
        typ=', '.join(v['types']); channels=['papers']
        if 'Meetings' in v.get('discovery',[]) or re.search(r'conference|congress|symposium',v['title'],re.I):channels.append('meetings')
        if re.search('trial',typ,re.I):channels+=['trials','clinical']
        if re.search('systematic review|guideline|consensus|meta-analysis',typ+' '+v['title'],re.I):channels+=['guidance']
        add(v,'paper',v['date'],v['journal'],'https://pubmed.ncbi.nlm.nih.gov/'+v['pmid']+'/',
            ' · '.join(k for k in [v['authors'],typ if typ!=LABELS['paper'] else '', 'PMID '+v['pmid']] if k),channels)
    for p in read('preprints').get('items',[]):
        add(p,'preprint',p['date'],p['server'],p['url'],'Preprint awaiting peer review.',['preprints'])
    for g in read('grants').get('items',[]):
        add(g,'grant',g['notice'],g['org'],g['url'],' · '.join(g['pis'][:2]+[g['num']]),['funding'])
    news.sort(key=lambda v:v['date'],reverse=True)
    if not news: raise ValueError('No validated records')
    return dict(updated=at,items=news,sources={s:read(s).get('updated') for s in ['pubs','trials','preprints','grants']})


def rss(news,folder):
    folder.mkdir(exist_ok=True)
    sections=[('all','All pediatric oncology')]+[(v['id'],v['label']) for row in TOPICS for v in [row]+row['children']]
    for key,label in sections+[('trials','Trial news'),('brain-trials','Pediatric neuro-oncology trials')]:
        rss=ET.Element('rss',version='2.0');ch=ET.SubElement(rss,'channel')
        ET.SubElement(ch,'title').text='Enclave · '+label
        ET.SubElement(ch,'description').text='Pediatric oncology updates for '+label
        ET.SubElement(ch,'link').text=BASE+('?topic=brain&view=trials' if key=='brain-trials' else '?view=trials' if key=='trials' else '?topic='+key)
        rows=[v for v in news if key=='all' or key in v['topics'] or (key in ('trials','brain-trials') and 'trials' in v['channels'] and (key=='trials' or 'brain' in v['topics']))]
        for n in rows[:60]:
            it=ET.SubElement(ch,'item')
            ET.SubElement(it,'title').text=n['label']+' · '+n['title']
            ET.SubElement(it,'link').text=n['url']
            ET.SubElement(it,'guid',isPermaLink='false').text=n['url']+('#'+n['date'] if n.get('nct') else '')
            ET.SubElement(it,'pubDate').text=format_datetime(dt.datetime.fromisoformat(n['date']).replace(tzinfo=dt.timezone.utc),usegmt=True)
            ET.SubElement(it,'description').text=html.escape(n['source']+' · '+n['population']+' · '+n['level']+' · '+n['limit'])
        (folder/(key+'.xml')).write_bytes(ET.tostring(rss,encoding='utf-8',xml_declaration=True))
    print(len(news),'unique items,',len(sections)+2,'RSS feeds;',Counter(v['kind'] for v in news))
def build():
    import publication_gate as gate
    gate.source()
    import subprocess
    import tempfile
    import sys
    observed=read('observed')
    raw=candidates(observed['checked'])
    result=subprocess.run(['node',str(ROOT/'scripts'/'publication.cjs')],input=json.dumps(raw).encode(),stdout=subprocess.PIPE,check=True)
    release=json.loads(result.stdout)
    with tempfile.TemporaryDirectory(dir=ROOT) as folder:
        directory=Path(folder)
        rss(release['items'],directory)
        gate.feeds(release,directory)
        if '--check' in sys.argv:
            if release!=read('latest'):raise ValueError('Stale or inconsistent release')
            for f in directory.glob('*.xml'):
                if f.read_bytes()!=(ROOT/'feeds'/f.name).read_bytes():raise ValueError('Out-of-date RSS '+f.name)
        else:
            (ROOT/'feeds').mkdir(exist_ok=True)
            for f in directory.glob('*.xml'):f.replace(ROOT/'feeds'/f.name)
            write('latest',release)


if __name__=='__main__':
    import sys
    if '--candidates' in sys.argv:
        print(json.dumps(candidates(read('observed')['checked'])))
    else:build()
