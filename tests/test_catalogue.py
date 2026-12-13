import sys
from pathlib import Path
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import catalogue
from population import triage,score


class CatalogueTests(unittest.TestCase):
    def test_origins(self):
        for target in ('http://example.org','https://example.org',catalogue.EUROPE+'PMCX/fullTextXML',
                       catalogue.BIOC+'PMC1/unicode?out=x',catalogue.NCBI+'efetch.fcgi/other'):
            with self.assertRaises(ValueError): catalogue.get(target)

    def test_anchors(self):
        x=catalogue.claims([('table','TYR | 0.5 | p=0.03'),('body','Survival analysis was performed.')])
        self.assertEqual(len(x),1)
        self.assertEqual(x[0]['section'],'table')
        self.assertEqual(x[0]['digest'],catalogue.sha(x[0]['anchor'].encode()))

    def test_context(self):
        self.assertEqual(triage('Outcomes','Patients aged 6 to 22 years were eligible.',['Leukemia'],[]),'mixed')
        self.assertEqual(triage('Late effects','Survivors of childhood cancer',[],[]),'survivorship')
        self.assertEqual(triage('Subgroup review','',['Medulloblastoma'],[]),'molecular-review')
        self.assertEqual(triage('Cohort','Patients under 18 with lymphoma were eligible.',[],[]),'age-criteria')
        self.assertEqual(triage('Pediatric and adult lymphoma','',[],[]),'mixed')
        self.assertEqual(triage('Adult liver cancer','Child-Pugh score',[],[]),'hold')

    def test_no_label_leakage(self):
        with self.assertRaises(ValueError): triage('','','Child'.split(),[])
        data={k:dict(terms=[k],title='Cancer diagnosis',abstract='',hash='data',alerts=[])
              for k in ('Child','Adult','Humans')}
        out=score(data)
        self.assertEqual(out['unscored'],1)
        self.assertEqual(out['candidate']['n'],2)
        self.assertEqual({x['route'] for x in out['rows'].values()},{'hold'})

    def test_notice_gate(self):
        for t in ('Pediatric cancer','Childhood cancer','Children with brain tumors'):
            self.assertEqual(triage(t,'',[],['ErratumIn']),'hold')
            self.assertEqual(triage('Correction to '+t,'',[],[]),'hold')
