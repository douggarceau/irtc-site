import sys, unittest, tempfile, subprocess
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import publication_gate as gate
import public_site
class Controls(unittest.TestCase):
    def test_screen_outage(self):
        for result in [OSError(),subprocess.TimeoutExpired('scanner',3)]:
            with patch.object(gate.subprocess,'run',side_effect=result),self.assertRaises(gate.Held):
                gate.screen(['Article'])
        for result in [b'',b'ok',b'screen-v1-ok\n']:
            with patch.object(gate.subprocess,'run',return_value=subprocess.CompletedProcess([],0,result,b'')),self.assertRaises(gate.Held):
                gate.screen(['Article'])
    def test_content(self):
        gate.screen(['Study methods differ.'])
        for text in ['Clinical misconduct','Guaranteed cure','Patient ID','Unpublished result']:
            with self.assertRaises(gate.Held):gate.screen([text])
    def test_no_unscreened_sink(self):
        for name in ['site','feed','social','email','report']:
            with self.assertRaises(gate.Held):gate.check(name,{'draft':b'Owner approved'})
    def test_atomic_output(self):
        def fake(stage):
            stage.mkdir()
            (stage/'index.html').write_text('unreviewed')
        with tempfile.TemporaryDirectory() as tmp,patch.object(public_site,'_stage',fake):
            with self.assertRaises(gate.Held):public_site.build(Path(tmp)/'release')
            self.assertEqual(list(Path(tmp).iterdir()),[])
    def test_source_lock(self):
        with patch.object(gate,'files_in',return_value={'x':b'injected'}),self.assertRaises(gate.Held):gate.source()
