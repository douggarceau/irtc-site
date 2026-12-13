"""Build a single-file, offline inspection copy from public files only."""
import argparse
from base64 import b64encode
from hashlib import sha256
import json
from pathlib import Path
from study_notes import public_notes
import re

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / 'research'
SNAPSHOTS = ('topics', 'latest', 'centers')


def encoded(raw):
    return b64encode(raw).decode('ascii')


def digest(text):
    return "'sha256-" + encoded(sha256(text.encode()).digest()) + "'"


def preview():
    import publication_gate as gate
    files=gate.source()
    html = (PAGE / 'index.html').read_text(encoding='utf-8')
    css = (PAGE / 'research.css').read_text(encoding='utf-8')
    for font in (PAGE / 'fonts').glob('*.ttf'):
        css = css.replace('fonts/' + font.name, 'data:font/ttf;base64,' + encoded(font.read_bytes()))
    licenses = '\n'.join(p.read_text(encoding='utf-8') for p in sorted((PAGE / 'fonts').glob('*-OFL.txt')))
    scripts = [(PAGE / name).read_text(encoding='utf-8') for name in ('screen.js','core.js', 'evidence.js', 'app.js')]
    data = {n: json.loads((ROOT / 'data' / 'oncology' / (n+'.json')).read_text(encoding='utf-8')) for n in SNAPSHOTS}
    for key in ('history','references','catalogue','evaluation'):
        data[key] = json.loads((PAGE / (key+'.json')).read_text(encoding='utf-8'))
    if data['latest'].get('schema')!=2 or data['latest']['history']!=data['history']:
        raise ValueError('No current gated release')
    data['abstracts']=public_notes(data['latest'])
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    html = html.replace("script-src 'self'", 'script-src ' + ' '.join(map(digest, scripts)))
    html = html.replace("style-src 'self'", 'style-src ' + digest(css))
    html = html.replace("connect-src 'self'", "connect-src 'none'").replace("font-src 'self'", 'font-src data:')
    html = html.replace('<link rel="stylesheet" href="research.css">', '<style>' + css + '</style>')
    html = re.sub(r'<script src="(?:screen|core|evidence|app)\.js" defer></script>', '', html)
    html = html.replace('href="../feeds/all.xml"', 'hidden')
    content = '<script id="snapshotData" type="application/json">' + payload + '</script>\n'
    content += '\n'.join('<script>'+s+'</script>' for s in scripts)
    content += '\n<!-- Bundled font licenses\n' + licenses.replace('--','- -') + '\n-->\n'
    result=html.replace('</body>', content + '</body>')
    gate.preview(result,files)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    approved=preview()
    with args.destination.open('x', encoding='utf-8', newline='\n') as output:
        output.write(approved)
