import datetime
import sys
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from oncology import ROOT, TOPICS, read, in_scope, tags, ago
from trials import child_only, events


class FeedChecks(unittest.TestCase):
    def test_age(self):
        def eligible(age,groups=('CHILD',)):
            return child_only({'eligibilityModule':dict(maximumAge=age,stdAges=groups)})
        self.assertTrue(eligible('17 Years'))
        self.assertTrue(eligible('11 Months'))
        self.assertFalse(eligible('18 Years'))
        self.assertFalse(eligible('216 Months'))
        self.assertFalse(eligible('17 Years',['CHILD','ADULT']))
        self.assertFalse(eligible(''))

    def test_pediatric_focus(self):
        self.assertTrue(in_scope('Pediatric high-grade glioma'))
        self.assertTrue(in_scope('Caregivers of children with cancer'))
        self.assertFalse(in_scope('Adults with glioma'))
        self.assertFalse(in_scope('Children of parents with cancer'))
        self.assertFalse(in_scope('Treatment of breast cancer','Other pediatric cancers may be relevant.'))
        self.assertIn('dmg',tags('Diffuse midline glioma'))
        self.assertNotIn('brain',tags('High-risk neuroblastoma'))
        self.assertNotIn('hodgkin',tags('Non-Hodgkin lymphoma'))

    def test_status(self):
        t=dict(status='RECRUITING',firstPosted=ago(14),lastUpdate=ago(1),results='')
        self.assertEqual(events(t,{})[0]['kind'],'update')
        before=dict(status='NOT_YET_RECRUITING',lastUpdate=ago(14))
        self.assertEqual(events(t,before)[0]['kind'],'status')
        self.assertEqual(events(dict(t,results=ago(0)),before)[0]['kind'],'results')

    def test_index(self):
        records=read('latest')['items']
        self.assertTrue(records)
        self.assertEqual(TOPICS,read('topics'))
        self.assertEqual(TOPICS[0]['id'],'brain')
        self.assertEqual(len(records),len({v['url'].rstrip('/') for v in records}))
        self.assertEqual(records,sorted(records,key=lambda n:n['date'],reverse=True))
        keys={v['id'] for row in TOPICS for v in [row]+row['children']}
        for n in records:
            self.assertTrue(n['url'].startswith('https://'))
            self.assertTrue(n['topics'] and set(n['topics'])<=keys)
            self.assertTrue(datetime.date.fromisoformat(n['date']))
            for row in TOPICS:
                if any(c['id'] in n['topics'] for c in row['children']):
                    self.assertIn(row['id'],n['topics'])
        for k in sorted(keys|{'all','brain-trials','trials'}):
            doc=ET.parse(ROOT/'feeds'/(k+'.xml'))
            links=[item.findtext('link') for item in doc.findall('channel/item')]
            expected=[n['url'] for n in records if k=='all' or k in n['topics'] or
                      ('trials' in n['channels'] and (k=='trials' or k=='brain-trials' and 'brain' in n['topics']))]
            self.assertEqual(links,expected[:60],k)

    def test_facilities(self):
        for s in read('centers')['items']:
            self.assertTrue(s['name'] and s['country'] and s['source'] and s['url'].startswith('https://'))
        for s in read('sites')['items']:
            self.assertRegex(s['trial'],r'^NCT\d{8}$')
            self.assertTrue(s['name'] and s['country'] and s['kind']=='Trial site')
