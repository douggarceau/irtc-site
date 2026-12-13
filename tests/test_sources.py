import datetime
import json
import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from benchmark import measure
from cohorts import classify
from observe import publication,endpoint,registry,retrieve,facility_name
from oncology import read, ROOT
from preview import preview

class Evidence(unittest.TestCase):
    def test_screening(self):
        report=measure()
        self.assertGreaterEqual(report['size'],44)
        self.assertEqual(report['mismatches'],[])
        self.assertEqual(classify('Treatment of breast cancer','Other pediatric cancers may be relevant.'),'unresolved')
        self.assertEqual(classify('Pediatric brain tumor research','Patients aged 0-18 years'),'mixed')
        self.assertEqual(classify('Pediatric oncology patients','Patients aged 5-18 years'),'mixed')
        self.assertEqual(classify('Pediatric oncology resources','Patients aged 5-88 years'),'unresolved')
        self.assertEqual(classify('Children with testicular benign tumors'),'unresolved')

    def test_facility_projection(self):
        for field in ['TBD','Hospital contact','Children Hospital https://example.org','Hospital a@b.com','Research hospital 8001234567']:
            self.assertIsNone(facility_name(dict(country='India',facility=field)))
        self.assertEqual(facility_name(dict(country='India',facility='Example Hospital /ID#1234')),'Example Hospital')
        study=dict(identificationModule=dict(nctId='NCT12345678',briefTitle='Pediatric trial'),
            sponsorCollaboratorsModule=dict(leadSponsor=dict(name='Example')),
            statusModule=dict(overallStatus='RECRUITING',lastUpdatePostDateStruct=dict(date='2026-11-01'),
                              studyFirstPostDateStruct=dict(date='2026-10-02')),
            contactsLocationsModule=dict(locations=[dict(facility='Example Hospital',country='India',
                 contacts=[{'email':'example@example.org'}])]))
        result=registry(study)[1]
        self.assertEqual(result['facilities'],[('Example Hospital','','','India')])
        self.assertNotIn('@',json.dumps(result))

    def test_numerical_binding(self):
        self.assertEqual(endpoint('ORR was 3/7 (42.9%)')['numerator'],3)
        for x in ['ORR was 3/0 (99.0%)','ORR was 3/7 (42.0%)','3/7 (42.9%)','ORR was 9/7 (128.6%)']:
            self.assertIsNone(endpoint(x))
        root=ET.fromstring('<PubmedArticle><MedlineCitation><PMID>43108447</PMID><Article><ArticleTitle>PBTC-029C</ArticleTitle><Abstract><AbstractText Label="METHODS">ORR was 3/7 (42.9%)</AbstractText></Abstract></Article></MedlineCitation></PubmedArticle>')
        self.assertIsNone(publication(root)[1]['assertion'])

    def test_notices(self):
        for flag in ['ErratumIn','RetractionIn','ExpressionOfConcernIn','CorrectedandRepublishedIn']:
            a=ET.fromstring(f'<PubmedArticle><MedlineCitation><PMID>10</PMID><Article><ArticleTitle>Childhood glioma</ArticleTitle></Article><CommentsCorrectionsList><CommentsCorrections RefType="{flag}"><PMID>11</PMID></CommentsCorrections></CommentsCorrectionsList></MedlineCitation></PubmedArticle>')
            self.assertIn(flag+':11',publication(a)[1]['alerts'])

    def test_external_material_cannot_specify_arbitrary_destinations(self):
        for url in ['file:///tmp/input','https://invalid.example/','https://www.chla.org.evil.example/']:
            with self.assertRaises(ValueError):retrieve(url)

    def test_public_projection(self):
        d=read('latest')
        self.assertEqual(d['schema'],2)
        self.assertEqual(len(d['items'])+sum(d['held'].values()),d['checked'])
        allowed={i['url'] for i in d['items']}
        self.assertTrue(all(i.get('limit') and i.get('level') and len(i['evidence'])==64 and 'summary' not in i for i in d['items']))
        self.assertTrue(all(g['url'] in allowed for g in d['grants']))
        self.assertTrue(all('https://clinicaltrials.gov/study/'+s['trial'] in allowed for s in d['locations']))
        for decision in d['corrections']:
            self.assertNotIn('https://pubmed.ncbi.nlm.nih.gov/'+decision['affected']+'/',allowed)
        files=sorted((ROOT/'feeds').glob('*.xml'))
        self.assertGreaterEqual(len(files),71)
        for file in files:
            self.assertTrue(all(link.text in allowed for link in ET.parse(file).findall('channel/item/link')))
        payload=json.loads(preview().split('<script id="snapshotData" type="application/json">')[1].split('</script>')[0])
        self.assertEqual(set(payload),{'latest','centers','topics','history','catalogue','references','evaluation','abstracts'})
        self.assertEqual(payload['latest'],d)

    def test_public_entry(self):
        for file in [ROOT/'index.html',ROOT/'research/index.html',ROOT/'research/app.js']:
            text=file.read_text()
            self.assertNotIn('claude.use',text)
            self.assertNotIn('innerHTML',text)
            self.assertNotIn('type="file"',text)
            self.assertNotIn('api_key',text.lower())
