"""Tests for scripts/verify.py.

Fixtures are the real citations checked by hand on 2026-12-17 against the
rhabdoid-tumour workshop paper (Br J Cancer 2026;134:1510-1528). Each one is a
finding a person had to make manually; each test asserts the tool now makes it.
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
from verify import verify, load_index, report, main  # noqa: E402

# Registry facts as published, trimmed to the fields the checker reads.
RECORDS = [
    {'nct': 'NCT05887882',
     'title': 'Intra-Tumoral Injections of Natural Killer Cells for Recurrent '
              'Malignant Pediatric Brain Tumors (PNOC028)',
     'summary': 'Natural killer (NK) cells administered intra-tumorally via Ommaya.',
     'status': 'RECRUITING', 'minAge': '1 Year', 'maxAge': '38 Years',
     'enroll': '24', 'therapies': ['UD TGFbi NK cells'],
     'conditions': ['Malignant Brain Tumor']},
    {'nct': 'NCT03709680',
     'title': 'Study Of Palbociclib Combined With Chemotherapy In Pediatric Patients '
              'With Recurrent/Refractory Solid Tumors',
     'summary': 'Palbociclib with temozolomide and irinotecan, or topotecan and '
                'cyclophosphamide.',
     'status': 'RECRUITING', 'minAge': '2 Years', 'maxAge': '20 Years',
     'enroll': '180', 'therapies': ['Palbociclib', 'Temozolomide', 'Irinotecan'],
     'conditions': ['Solid Tumor']},
    {'nct': 'NCT04965753',
     'title': 'FHD-609 in Subjects With Advanced Synovial Sarcoma or Advanced '
              'SMARCB1-Loss Tumors',
     'summary': 'Heterobifunctional degrader of BRD9.',
     'status': 'TERMINATED', 'minAge': '16 Years', 'maxAge': '',
     'enroll': '55', 'therapies': ['FHD-609'],
     'conditions': ['Advanced Synovial Sarcoma']},
    {'nct': 'NCT05952687',
     'title': 'Trial of Idasanutlin and Selinexor Therapy for Children With '
              'Progressive/Relapsed AT/RT or Extra-CNS Malignant Rhabdoid Tumors',
     'summary': 'MDM2 and XPO1 inhibition in rhabdoid tumours.',
     'status': 'RECRUITING', 'minAge': '', 'maxAge': '30 Years',
     'enroll': '0', 'therapies': ['Idasanutlin', 'Selinexor'],
     'conditions': ['Rhabdoid Tumor', 'Atypical Teratoid/Rhabdoid Tumor']},
]


def write_index():
    fh = tempfile.NamedTemporaryFile('w', suffix='.json', delete=False)
    json.dump({'items': RECORDS}, fh)
    fh.close()
    return fh.name


def index():
    return load_index([write_index()])


class TestVerify(unittest.TestCase):
    def kinds(self, doc, **kw):
        return {(f['kind'], f['id']) for f in verify(doc, index(), **kw)}

    def test_truncated_id_is_caught(self):
        """The paper's prose drops a digit from the tiragolumab trial."""
        found = self.kinds('Tiragolumab was evaluated in NCT0528680 for TIGIT.')
        self.assertIn(('malformed-id', 'NCT0528680'), found)

    def test_same_id_cited_for_two_interventions(self):
        """Table 2 lists one ID under both NK cells and gallium maltolate.

        Separate rows, so separate paragraphs — that is what the table looks like.
        """
        doc = ('Cell Therapy NK cells All Phase I (planned).\n'
               'NCT05887882: malignant brain tumours in 1 yr+\n'
               '\n'
               'Gallium maltolate, DNA synthesis inhibitor. Preclinical data in a rat '
               'orthotopic ATRT xenograft suggests doubling of survival time. Granted '
               'FDA rare paediatric disease designation in 2024 for ATRT. NCT05887882')
        self.assertIn(('conflicting-citation', 'NCT05887882'), self.kinds(doc))

    def test_intervention_named_far_from_its_id_is_still_detected(self):
        """A table row names its drug well before the ID; a width clamp would miss it."""
        doc = ('Gallium maltolate, DNA synthesis inhibitor. Preclinical data in a rat '
               'orthotopic ATRT xenograft suggests doubling of survival time. Granted '
               'FDA rare paediatric disease designation in 2024 for ATRT. NCT05887882')
        self.assertIn(('intervention-mismatch', 'NCT05887882'), self.kinds(doc))

    def test_combination_sentence_is_not_a_conflict(self):
        """Naming several targets in one recommendation is not a conflicting citation."""
        doc = ('Combinations of EZH2, MDM2 inhibitors and selective inhibitors of '
               'nuclear export should be evaluated preclinically. NCT05952687')
        found = self.kinds(doc)
        self.assertNotIn(('conflicting-citation', 'NCT05952687'), found)
        # but the trial covers MDM2 and XPO1 only, so the EZH2 leg is still flagged
        self.assertIn(('intervention-mismatch', 'NCT05952687'), found)

    def test_trial_cited_for_a_target_it_does_not_test(self):
        """Table 3 cites a CDK4/6 trial as BRD9 evidence."""
        found = self.kinds('BRD9 and ncBAF are tractable targets (NCT03709680).')
        self.assertIn(('intervention-mismatch', 'NCT03709680'), found)

    def test_correct_citation_is_not_flagged(self):
        doc = 'The BRD9 degrader FHD-609 was tested in NCT04965753.'
        self.assertNotIn(('intervention-mismatch', 'NCT04965753'), self.kinds(doc))

    def test_age_exclusion_against_an_infant_disease(self):
        """FHD-609 required 16 years and up; rhabdoid tumours present under two."""
        found = self.kinds('BRD9 degrader FHD-609, NCT04965753.')
        self.assertIn(('age-exclusion', 'NCT04965753'), found)
        self.assertIn(('inactive-trial', 'NCT04965753'), found)

    def test_age_threshold_is_configurable_and_respected(self):
        doc = 'Palbociclib in children, NCT03709680.'
        self.assertNotIn(('age-exclusion', 'NCT03709680'),
                         self.kinds(doc, min_age_months=24.0))
        self.assertIn(('age-exclusion', 'NCT03709680'),
                      self.kinds(doc, min_age_months=12.0))

    def test_empty_trial_is_flagged(self):
        """A prioritised combination with a registered trial and nobody in it."""
        doc = 'MDM2 plus XPO1 should be evaluated preclinically (NCT05952687).'
        self.assertIn(('empty-trial', 'NCT05952687'), self.kinds(doc))

    def test_unknown_id_is_reported_not_silently_passed(self):
        self.assertIn(('not-in-index', 'NCT09999999'),
                      self.kinds('An unrelated claim, NCT09999999.'))

    def test_clean_document_yields_nothing(self):
        doc = 'Idasanutlin and selinexor are under study in rhabdoid tumours.'
        self.assertEqual(verify(doc, index()), [])
        self.assertEqual(report([]), 'No findings.')

    def test_target_and_drug_are_not_treated_as_interchangeable(self):
        """An XPO1 claim is satisfied by a selinexor trial; a CDK4/6 trial is not."""
        self.assertNotIn(('intervention-mismatch', 'NCT05952687'),
                         self.kinds('XPO1 inhibition, NCT05952687.'))
        self.assertIn(('intervention-mismatch', 'NCT03709680'),
                      self.kinds('XPO1 inhibition, NCT03709680.'))

    def test_exit_code_gates_ci(self):
        idx = write_index()

        def doc_with(text):
            fh = tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False)
            fh.write(text)
            fh.close()
            return fh.name

        self.assertEqual(main([doc_with('BRD9 target, NCT03709680.'), '--index', idx]), 1)
        self.assertEqual(main([doc_with('Nothing to check here.'), '--index', idx]), 0)


if __name__ == '__main__':
    unittest.main()
