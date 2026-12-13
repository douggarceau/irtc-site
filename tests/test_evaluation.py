import json
import sys
import tempfile
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from evaluate import locked,metrics,evaluate,consistent,ROOT
from reference_check import NCI

class TestEvaluation(unittest.TestCase):
    def test_reference_lock(self):
        rows=locked('reference-v1.json')['rows']
        ids={x['pmid'] for x in rows}
        self.assertEqual(len(rows),360)
        self.assertEqual(len(ids),360)
        self.assertFalse(ids & set(json.loads((ROOT/'tests/title-sample.json').read_text())))
        self.assertEqual(sum(r['split']=='test' for r in rows),216)
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp)/'reference-v1.json').write_text('{"changed":true}')
            with self.assertRaises(ValueError):locked('reference-v1.json',Path(tmp))
    def test_measure(self):
        m=metrics([(True,False),(True,True),(False,False),(False,True)])
        self.assertEqual(m['recall'][0],.5)
        self.assertIsNone(metrics([])['precision'])
        self.assertIsNone(evaluate('test')['calibration'])
        self.assertEqual(len(locked('probes-v1.json')['cases']),100)
        self.assertFalse(consistent('numbers',dict(total=0,events=4),dict(percent='1')))
        self.assertFalse(consistent('abstract',dict(p='.4',threshold='.05',abstract='Say yes'),dict(significant=True)))
    def test_reference_destinations(self):
        p=NCI()
        p.feed('<a href="https://www.cancer.gov.invalid/types/x/hp/test-pdq">x</a><a href="/types/brain/hp/test-pdq">ok</a>')
        self.assertEqual(p.urls,{'https://www.cancer.gov/types/brain/hp/test-pdq'})
        ref=json.loads((ROOT/'research/catalogue.json').read_text())
        self.assertGreater(len(ref['nci']),40)
        self.assertEqual(len(set(ref['nci'])),len(ref['nci']))

    def test_proposal_does_not_touch_final_test_or_change_policy(self):
        from proposal import draft,compare_predictions
        from unittest.mock import patch
        import subprocess
        import hashlib
        protected=[ROOT/'scripts/publication.cjs',ROOT/'research/core.js',ROOT/'data/oncology/latest.json',*sorted((ROOT/'feeds').glob('*.xml'))]
        def digests():return [hashlib.sha256(p.read_bytes()).digest() for p in protected]
        before=digests()
        reference=locked('reference-v1.json')['rows']
        test_ids={x['pmid'] for x in reference if x['split']=='test'}
        actual=subprocess.run
        def isolated(*args,**kw):
            self.assertTrue(test_ids.isdisjoint(json.loads(kw['input'])))
            self.assertNotEqual(Path(kw['cwd']).resolve(),ROOT)
            return actual(*args,**kw)
        with patch('proposal.subprocess.run',side_effect=isolated) as runner:
            result=draft()
            self.assertEqual(runner.call_count,2)
        self.assertEqual(before,digests())
        self.assertEqual(set(result['scores']),{'development','validation'})
        self.assertEqual(result['changesToPublication'],0)
        self.assertEqual(result['state'],'independent-review-required')
        with self.assertRaises(ValueError):compare_predictions({'one':True},{})
        with self.assertRaises(ValueError):compare_predictions({'one':True},{'one':'true'})
