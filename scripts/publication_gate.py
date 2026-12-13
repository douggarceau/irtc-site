"""Deny new releases. No approval, bypass switch or draft register in this repository."""
from pathlib import Path
import hashlib
import html
import json
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]
PINS={'source':'bf9b8685e41b2ad93478ba695ed381f53965b19bb3178211035df2a13b8901a3','site':'897caca3f3a5bf864ff9ca40f505976f30a2cc79ec4658cc97b28307a652d5be','screen':'d4a130166f899ea6ef34eaf77608d467cb2e873a53b3cced03bbf3fb298dc86f','feed':'4a782048a09af9d7686384f9471bb7829d8727487fcf9d8aa8602ef849d6acb6','preview':'45c7dff52b46108358a46047588956b6cb1a2e1b743f8b52fe54eb83331a67a5'}

class Held(RuntimeError):
    def __init__(self):
        print('\033[1;97;41m PUBLICATION SUSPENDED • private review required \033[0m',file=sys.stderr)
        super().__init__('No distribution. Verification failed or content changed.')

def digest(b):
    return hashlib.sha256(b).hexdigest()

def fingerprint(files):
    return digest(json.dumps(sorted((k,digest(v)) for k,v in files.items()),separators=(',',':')).encode())

def files_in(folder):
    files={}
    for p in folder.rglob('*'):
        if p.is_symlink():raise Held()
        if p.is_file():files[p.relative_to(folder).as_posix()]=p.read_bytes()
    return files

def source():
    files={'index.html':(ROOT/'index.html').read_bytes()}
    for prefix in ['research','feeds','data/oncology']:
        files.update({prefix+'/'+k:v for k,v in files_in(ROOT/prefix).items() if k!='live-check.json'})
    if fingerprint(files)!=PINS['source']:raise Held()
    return files

def screen(texts):
    try:
        js=ROOT/'research/screen.js'
        if digest(js.read_bytes())!=PINS['screen'] or not texts:raise Held()
        r=subprocess.run(['node',str(js)],input=json.dumps(texts,ensure_ascii=False).encode(),
                         capture_output=True,timeout=45)
        if r.returncode or r.stdout!=b'screen-v1-ok' or r.stderr:raise Held()
    except (OSError,ValueError,subprocess.SubprocessError):
        raise Held() from None

def check(kind,files):
    if kind not in ('site','feed') or fingerprint(files)!=PINS[kind]:raise Held()
    texts=[html.unescape(v.decode('utf-8')) for k,v in files.items()
           if k!='screen.js' and k.endswith(('.js','.json','.html','.xml','.webmanifest','.css'))]
    screen(texts)

def feeds(release,folder):
    files=files_in(folder)
    files['latest.json']=json.dumps(release,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()
    check('feed',files)

def preview(document,files):
    if digest(document.encode('utf-8'))!=PINS['preview']:raise Held()
    screen([html.unescape(v.decode('utf-8')) for k,v in files.items()
            if k.endswith(('.html','.xml')) or Path(k).name in
            ('abstracts.json','topics.json','latest.json','centers.json','references.json','catalogue.json','history.json','evaluation.json')])

if __name__=='__main__':
    source()
    screen(['Public index'])

