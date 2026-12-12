"""Headless layout and interaction tests. Only local, static resources are served."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
import subprocess
import sys
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from preview import preview

HARNESS = b"""<!doctype html><meta charset=utf-8><body><output>waiting</output>
<script>
const out = document.querySelector('output');
function check(ok,why){ if(!ok) throw Error(why); }
async function run() {
  for (const [width,path] of [[1440,'/research/'],[1024,'/research/'],[390,'/copy.html'],[320,'/research/']]) {
    const frame=document.createElement('iframe');
    frame.width=width; frame.height=900;
    const loaded=new Promise(done=>frame.onload=done);
    frame.src=path;
    document.body.append(frame);
    await loaded;
    const doc=frame.contentDocument;
    const item=id=>doc.getElementById(id);
    const first=sel=>doc.querySelector(sel);
    const size=()=>check(doc.documentElement.scrollWidth<=width+1,'Overflow at '+width+' on '+path);
    for (let i=0;i<100 && !first('#entries article');i++) await new Promise(done=>setTimeout(done,30));
    await doc.fonts.ready;
    check(item('entries').childElementCount>0,'Feed missing at '+width+' '+item('message').textContent);
    check([...doc.fonts].filter(f=>f.status==='loaded').length>=3,'Font load failed');
    check(item('facilityTotal').textContent.includes('countries'),'Missing directory');
    item('guide').open=true;
    item('refQuery').value='atrt';
    item('refQuery').dispatchEvent(new Event('input'));
    check(first('#refList a')?.href.includes('child-cns-atrt'),'Reference filter');
    size();
    item('guide').open=false;
    item('category').value='direct';
    item('category').dispatchEvent(new Event('input'));
    check(item('facilities').children.length===4 && item('facilities').textContent.includes('Provider page'),'Provider references');
    item('clearSites').click();
    size();
    const jump=width<=780 ? item('mobileBrain') : first('#tree .shortcut');
    check(jump.offsetWidth>0 && jump.offsetHeight>0,'Trial shortcut hidden');
    jump.click();
    check(item('heading').textContent.includes('Neuro') && !item('trialOptions').hidden,'Trial view');
    size();
    item('status').value='RECRUITING';
    item('status').dispatchEvent(new Event('input'));
    check(first('#entries .registry')?.textContent.startsWith('Recruiting'),'Status filter');
    first('#entries .recordfoot > button').click();
    item('briefTab').click();
    check(item('briefEntries').childElementCount===1 && !item('actions').hidden,'Save failed');
    const original=frame.contentWindow.URL.createObjectURL;
    const downloads=[];
    frame.contentWindow.URL.createObjectURL=blob=>{ downloads.push(blob); return original(blob); };
    doc.addEventListener('click',e=>{ if(e.target.download) e.preventDefault(); });
    item('csv').click();
    item('ris').click();
    item('email').click();
    check(downloads.length===3 && (await downloads[2].text()).includes('X-Unsent: 1') && (await downloads[0].text()).includes('https://clinicaltrials.gov/study/') &&
      (await downloads[1].text()).includes('UR  - https://clinicaltrials.gov/study/'),'Export files');
    frame.contentWindow.URL.createObjectURL=original;
    size();
    item('back').click();
    doc.querySelectorAll('#entries .recordfoot > button')[1].click();
    item('briefTab').click();
    check(!item('compare').hidden && doc.querySelectorAll('#comparison thead a').length===2,'Compare trials');
    size();
    first('#briefEntries .recordfoot > button').click();
    check(item('compare').hidden,'Clear comparison');
    first('#briefEntries .recordfoot > button').click();
    check(item('briefEntries').childElementCount===0,'Remove failed');
    item('back').click();
    item('reset').click();
    first('[data-topic="atrt"]').click();
    check(item('heading').textContent==='AT/RT','Diagnosis jump');
    item('reset').click();
    item('query').value='medulloblastoma';
    item('query').dispatchEvent(new Event('input'));
    check(first('#entries article'),'Search failed');
    item('directory').open=true;
    item('facility').value='Boston';
    item('facility').dispatchEvent(new Event('input'));
    check(item('facilities').textContent.includes('Boston'),'Directory filter');
    size();
    item('reset').click();
    item('people').open=true;
    check(item('peopleList').children.length>0,'Researcher index');
    item('population').value='aya';
    item('population').dispatchEvent(new Event('input'));
    check(first('#entries .scope')?.textContent==='Adolescent & young adult','Age cohort');
    item('follow').click();
    check(!item('openDaily').hidden && item('dailyText').textContent.includes('Adolescent'),'Daily topic');
    item('openDaily').click();
    check(item('period').value==='1','Daily filter');
    item('methodTab').click();
    check(item('sourceTable').childElementCount===5,'Source table');
    check(item('holdout').textContent.includes('216 PubMed records'),'Reference split');
    check(item('sample').textContent.includes('PubMed title check') && item('claims').textContent.includes('MeSH'),'Benchmark report');
    size();
    frame.remove();
  }
  out.textContent='passed';
}
run().catch(e=>out.textContent='failed '+e.message);
</script></body>"""


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ('/checks', '/copy.html'):
            return super().do_GET()
        body = HARNESS if self.path == '/checks' else self.server.copy
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def run():
    browser = which('google-chrome') or which('chromium')
    if not browser:
        raise RuntimeError('Chrome or Chromium is required')
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=ROOT)) as server:
        server.copy = preview().encode()
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with tempfile.TemporaryDirectory() as profile:
                result = subprocess.run([browser, '--headless', '--disable-gpu', '--disable-background-networking',
                    '--no-first-run', '--user-data-dir='+profile, '--dump-dom', '--virtual-time-budget=20000',
                    f'http://127.0.0.1:{server.server_port}/checks'], capture_output=True, text=True, timeout=80)
            if result.returncode or '<output>passed</output>' not in result.stdout:
                raise RuntimeError(result.stdout[:350] + '\n' + result.stderr[-450:])
            print('Browser passed at widths 1440, 1024, 390 and 320, including bundled preview')
            if '--screens' in sys.argv:
                output = Path('layout-checks')
                output.mkdir(exist_ok=True)
                for width, height in ((1440, 1000), (390, 844)):
                    with tempfile.TemporaryDirectory() as profile:
                        subprocess.run([browser, '--headless', '--disable-gpu', '--disable-background-networking',
                            '--no-first-run', '--user-data-dir='+profile, '--hide-scrollbars',
                            f'--window-size={width},{height}', '--virtual-time-budget=8000',
                            f'--screenshot={output.resolve()}/{width}.png',
                            f'http://127.0.0.1:{server.server_port}/research/'], check=True, timeout=50)
        finally:
            server.shutdown()


if __name__ == '__main__':
    run()
