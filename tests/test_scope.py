import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from oncology import in_scope, PED


class AgeContext(unittest.TestCase):
    def test_scales_are_not_age_groups(self):
        for scale in ('Child-Pugh', 'Child Pugh', 'Child–Pugh', 'Child‑Pugh', 'Child-Turcotte-Pugh'):
            with self.subTest(scale=scale):
                self.assertFalse(PED.search(scale))
                self.assertFalse(in_scope(f'Liver cancer and {scale} classification'))
                self.assertFalse(in_scope('Liver cancer', f'Patients with {scale} A liver cancer.'))

    def test_an_independent_age_signal_survives(self):
        self.assertTrue(in_scope('Child–Pugh classification in children with liver cancer'))
        self.assertTrue(in_scope('Child with liver cancer'))
        self.assertTrue(in_scope('Pediatric cancer and Child-Turcotte-Pugh scores'))
