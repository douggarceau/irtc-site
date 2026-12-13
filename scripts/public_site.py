"""Build a clean static /enclave/ tree from checked public projections only."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from study_notes import public_notes
from urllib.parse import urlsplit
from xml.etree import ElementTree as XML

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT/'research'
DATA = ROOT/'data/oncology'
BASE = 'https://douggarceau.com/enclave/'
FONTS = ('LibreFranklin.ttf','PTSerif-Regular.ttf','PTSerif-Bold.ttf','PlayfairDisplay.ttf',
         'librefranklin-OFL.txt','ptserif-OFL.txt','playfairdisplay-OFL.txt')


def require(value, message):
    if not value:
        raise ValueError(message)


def public_url(value):
    u=urlsplit(value)
    require(u.scheme=='https' and u.hostname and not u.username and not u.password and not u.port,
            'Invalid source URL')


def read(p):
    return json.loads(p.read_bytes())


def build(dest):
    import publication_gate as gate
    from tempfile import TemporaryDirectory
    gate.source()
    require(not dest.exists(),'Use a new output directory')
    dest.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=dest.parent) as folder:
        stage=Path(folder)/'candidate'
        _stage(stage)
        gate.check('site',gate.files_in(stage))
        require(not dest.exists(),'Destination changed')
        stage.rename(dest)

def _stage(dest):
    subprocess.run([sys.executable,'scripts/publish.py','--check'],cwd=ROOT,check=True)
    data=read(DATA/'latest.json')
    topics=read(DATA/'topics.json')
    centers=read(DATA/'centers.json')
    allowed=set('age authors award channels conditions countries date doi enroll enrollmentType evidence first investigators key kind label level limit mesh nct phase pmid population preprint registryUpdated results sites source status therapies title topics types updated url'.split())
    require(set(data)==set('schema updated items locations grants checked held diagnostics corrections benchmark sample headings registry fractions descriptors mapped history'.split()),'Unexpected release fields')
    require(data['items'] and data['locations'] and centers['items'],'Empty release')
    urls=set()
    for row in data['items']:
        require(set(row)<=allowed,'Unapproved article field')
        public_url(row['url'])
        urls.add(row['url'])
    for row in centers['items']:
        public_url(row['url'])
        require(set(row)<=set('name city country kind source url topics region'.split()),'Invalid center')
    require(set(centers)=={'items','reviewed'},'Unapproved center metadata')
    require(data['history']==read(PAGE/'history.json'),'Review history mismatch')
    require(not dest.exists(),'Use a new output directory')
    dest.mkdir(parents=True)
    def write(name,content):
        p=dest/name
        p.parent.mkdir(exist_ok=True,parents=True)
        require(not p.exists(),'Duplicate output')
        if isinstance(content,bytes):
            p.write_bytes(content)
        else:
            p.write_bytes(content.encode('utf-8'))
    html=(PAGE/'index.html').read_text()
    html=html.replace('<meta name="robots" content="noindex,nofollow">',
        '<link rel="canonical" href="'+BASE+'">\n  <meta name="description" content="Search pediatric oncology research, clinical trials, publications and facilities by cancer type, with links to original sources.">')
    html=html.replace('<span>Research preview</span>','<span>Research index</span>')
    html=html.replace('This preview uses rules','The index uses rules').replace(' Language model review is disabled.','')
    html=html.replace('Earlier development checks','Additional screening checks')
    html=html.replace('Public research records · Development preview','<a href="/">Return to homepage</a>')
    html=html.replace('Scientific review</h3>','Scope of review</h3>')
    html=re.sub(r'    +<li>(?:Independent model review|Adversarial scientific review|Professional challenges).*?</li>\n','',html)
    html=html.replace(' Generated scientific analyses are disabled.','').replace('../feeds/','feeds/')
    require(BASE in html and "default-src 'none'" in html and not re.search('preview|iframe|<form|http:',html,re.I),'Unexpected page structure')
    html=html.replace("connect-src 'self';", "connect-src 'self'; worker-src 'self'; manifest-src 'self'; img-src 'self';")
    html=html.replace('</head>', '''  <meta name="theme-color" content="#102a4e">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Enclave">
  <link rel="manifest" href="manifest.webmanifest">
  <link rel="icon" type="image/png" href="icons/enclave-192.png">
  <link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
  <link rel="stylesheet" href="install.css">
</head>''')
    html=html.replace('<script src="app.js"', '<script src="install.js" defer></script>\n  <script src="app.js"')
    html=html.replace('<span>Research index</span>','<span>Research updated</span>')
    html=html.replace('</time></div>', '</time><span id="connection" role="status"></span></div>\n'+(PAGE/'download.html').read_text())
    html=html.replace('    <section id="daily">','    '+(PAGE/'controls.html').read_text()+'    <section id="daily">')
    html=html.replace('      <button id="mobileBrain"', '      <div id="topicLinks" aria-label="My categories" role="group"></div>\n      <button id="mobileBrain"')
    html=html.replace('</body>',(PAGE/'install.html').read_text()+'</body>')
    for control in ('downloadApp','appDialog','personal','topicLinks','connection','privacy'):
        require(html.count('id="'+control+'"')==1, 'Missing or duplicate app element '+control)
    write('index.html',html)
    js=(PAGE/'app.js').read_text().replace('../feeds/','feeds/').replace('../data/oncology/','data/oncology/')
    js=js.replace('Public staging only.','Public research index.').replace(' Archived previews stay fixed.','')
    require('../' not in js,'Unexpected parent path')
    write('app.js',js)
    write('abstracts.json',json.dumps(public_notes(data),ensure_ascii=False,sort_keys=True))
    for f in ('screen.js','core.js','evidence.js','research.css','history.json'):
        write(f,(PAGE/f).read_bytes())
    # Keep intermittent or inaccessible portals in the source audit only.
    catalogue=read(PAGE/'catalogue.json')
    references=read(PAGE/'references.json')
    catalogue['sources']=[r for r in catalogue['sources'] if r['status']=='HTML returned']
    checked={r['url'] for r in catalogue['sources']}
    for key in ('records','care'):
        references[key]=[r for r in references[key] if r['url'] in checked]
    for url in checked.union(catalogue['nci']):
        public_url(url)
    write('references.json',json.dumps(references,ensure_ascii=False))
    write('catalogue.json',json.dumps(catalogue,ensure_ascii=False))
    test=next(s for s in read(PAGE/'evaluation.json')['splits'] if s['split']=='test')
    write('evaluation.json',json.dumps({'splits':[{'split':'test','screen':test['screen']}]}))
    for f in FONTS:
        write('fonts/'+f,(PAGE/'fonts'/f).read_bytes())
    for f in ('latest','topics','centers'):
        write('data/oncology/'+f+'.json',(DATA/(f+'.json')).read_bytes())
    assets=['install.js','install.css','manifest.webmanifest','icons/enclave-192.png',
            'icons/enclave-512.png','icons/enclave-maskable.png','icons/apple-touch-icon.png']
    for f in assets:
        write(f,(PAGE/f).read_bytes())
    # An explicit offline allowlist. No directory scanning or runtime URL additions.
    offline=assets+['screen.js','abstracts.json','evidence.js','index.html','app.js','core.js','research.css','history.json','catalogue.json',
                    'references.json','evaluation.json','data/oncology/latest.json',
                    'data/oncology/topics.json','data/oncology/centers.json']
    offline+=['fonts/'+f for f in FONTS if f.endswith('.ttf')]
    pinned={name:hashlib.sha256((dest/name).read_bytes()).hexdigest() for name in offline}
    template=(PAGE/'worker.js').read_text().replace('__PUBLIC_FILES__',json.dumps(pinned,sort_keys=True))
    version=hashlib.sha256(template.encode()).hexdigest()
    write('sw.js',template.replace('__RELEASE__',version))
    keys=['all','trials','brain-trials']+[t['id'] for r in topics for t in [r,*r['children']]]
    for key in keys:
        require(re.fullmatch('[a-z0-9-]+',key),'Invalid feed')
        xml=(ROOT/'feeds'/(key+'.xml')).read_text()
        channel=XML.fromstring(xml).find('channel')
        old=channel.findtext('link').split('?')[0]
        require(old=='https://douggarceau.github.io/irtc-site/' and all(x.text in urls for x in channel.findall('item/link')),'Unscreened feed')
        write('feeds/'+key+'.xml',xml.replace('<link>'+old,'<link>'+BASE,1))
    print('Checked',len(urls),'source links and',len(keys),'public RSS channels')


if __name__=='__main__':
    build(Path(sys.argv[1]))
