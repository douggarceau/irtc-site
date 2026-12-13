"""Offline checks for the public newsletter digest: sources, verification, freshness and privacy."""
import datetime
import json
import re
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import newsletter as N
from oncology import ROOT, TOPICS

EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}')
KEYS = {v['id'] for row in TOPICS for v in [row] + row['children']}
NOW = '2026-12-14T10:17Z'


def record(n, kind='paper', date='2026-12-13', topics=('kidney', 'wilms'), **kw):
    hosts = {'paper': 'https://pubmed.ncbi.nlm.nih.gov/%d/', 'preprint': 'https://doi.org/10.1/%d',
             'update': 'https://clinicaltrials.gov/study/NCT%08d', 'results': 'https://clinicaltrials.gov/study/NCT%08d',
             'grant': 'https://reporter.nih.gov/project-details/%d', 'clinical': 'https://www.example.org/news/%d'}
    labels = {'paper': 'Journal article', 'preprint': 'Preprint', 'update': 'Registry update', 'results': 'Results posted',
              'grant': 'Research award', 'clinical': 'Clinical study'}
    v = dict(date=date, label=labels[kind], title='Record %d about Wilms tumor' % n, url=hosts[kind] % n,
             source='Source %d' % n, topics=list(topics), summary='Summary %d.' % n, channels=['papers'], kind=kind)
    if kind in ('update', 'results'): v['trial'] = 'NCT%08d' % n
    v.update(kw)
    return v


def pub(n, types=('Journal article',)):
    return dict(pmid=str(n), title='Record %d about Wilms tumor' % n, journal='J Test', date='2026-12-13',
                authors='Smith A … Jones B', nauth=7, doi='10.1/x%d' % n, pmc='', types=list(types), topics=['kidney', 'wilms'])


def ok(pmids):
    return {p: dict(ok=True, title='Record %s about Wilms tumor' % p) for p in pmids}


class Digest(unittest.TestCase):
    def test_published_digest(self):
        path = ROOT/'data'/'newsletter'/'digest.json'
        if not path.exists():
            self.skipTest('digest not built yet')
        d = json.loads(path.read_text())
        self.assertEqual(d['version'], 1)
        made = datetime.datetime.strptime(d['generated'], '%Y-%m-%dT%H:%MZ')
        cut = (made - datetime.timedelta(days=d['item_days'])).strftime('%Y-%m-%dT%H:%MZ')
        self.assertEqual(d['topics'], TOPICS)
        self.assertEqual([i['id'] for i in d['interests']], [i['id'] for i in N.INTERESTS])
        ids = set()
        for r in d['items']:
            self.assertEqual(N.check(r, KEYS, d['generated']), '', r['url'])
            self.assertEqual(r['id'], N.uid(r['url']))
            self.assertTrue(cut < r['seen'] <= d['generated'])
            self.assertTrue(r['evidence'])
            if r['kind'] == 'preprint':
                self.assertIn('not peer reviewed', r['evidence'])
            ids.add(r['id'])
        self.assertEqual(len(ids), len(d['items']))
        self.assertEqual(d['items'], sorted(d['items'], key=lambda r: (r['seen'], r['date']), reverse=True))
        for f in d['features']:
            self.assertIn(f['kind'], {'paper', 'results'} | set(N.CURATED_TIER))
            self.assertTrue(f['about'] and f['verification'] and f['links'])
            self.assertTrue(all(link['url'].startswith('https://') for link in f['links']))
            self.assertTrue(set(f['topics']) <= KEYS)
        for e in d['excluded']:
            self.assertNotIn(e['url'], {f['url'] for f in d['features']})

    def test_no_personal_data_in_public_files(self):
        for folder in ['data', 'feeds', 'newsletter']:
            for path in (ROOT/folder).rglob('*'):
                if path.suffix in {'.json', '.xml', '.js', '.html', '.toml', '.md'}:
                    found = [m for m in EMAIL.findall(path.read_text(errors='ignore'))
                             if not m.endswith(('@example.org', '@example.com', '@enclave.test', '@mail.islandnewsmedia.com'))]  # last: the newsletter's own sending address
                    self.assertEqual(found, [], str(path))


class Build(unittest.TestCase):
    def test_first_run_dates_archive_by_source_date(self):
        latest = dict(updated=NOW, items=[record(1, date='2026-12-13'), record(2, date='2026-11-01')])
        d, state = N.build(NOW, latest, [pub(1), pub(2)], {}, ok)
        self.assertEqual([r['title'] for r in d['items']], ['Record 1 about Wilms tumor'])
        self.assertEqual(state['seen']['https://pubmed.ncbi.nlm.nih.gov/2'], '2026-11-01T12:00Z')

    def test_newly_indexed_record_counts_as_new(self):
        old = dict(seen={'https://pubmed.ncbi.nlm.nih.gov/1': '2026-12-01T10:17Z'}, verified={})
        latest = dict(updated=NOW, items=[record(1), record(3, date='2026-06-01')])
        d, state = N.build(NOW, latest, [pub(1), pub(3)], old, ok)
        self.assertEqual([r['title'] for r in d['items']], ['Record 3 about Wilms tumor'])
        self.assertEqual(state['seen']['https://pubmed.ncbi.nlm.nih.gov/3'], NOW)

    def test_screening(self):
        bad = [record(4, url='http://pubmed.ncbi.nlm.nih.gov/4/'), record(5, url='https://example.com/5'),
               record(6, date='2027-01-01'), record(7, topics=['unknown']), record(8, title=' ')]
        d, _ = N.build(NOW, dict(updated=NOW, items=bad), [], {'seen': {'x': NOW}}, ok)
        self.assertEqual(d['items'], [])
        self.assertEqual(len(d['excluded']), 5)

    def test_retracted_or_unconfirmed_articles_are_not_featured(self):
        latest = dict(updated=NOW, items=[record(10), record(11), record(12), record(13)])
        pubs = [pub(10, ['Meta-Analysis']), pub(11, ['Randomized Controlled Trial']), pub(12), pub(13)]
        def verify(pmids):
            return {'10': dict(ok=False, reason='marked in PubMed as retracted publication'), '11': dict(ok=True, title='Record 11 about Wilms tumor'),
                    '12': dict(ok=True, title='A different article')}
        d, _ = N.build(NOW, latest, pubs, {'seen': {'x': NOW}}, verify)
        self.assertEqual([f['url'] for f in d['features']], ['https://pubmed.ncbi.nlm.nih.gov/11/'])
        self.assertEqual(d['features'][0]['design'], 'Randomized controlled trial')
        self.assertEqual(d['checks']['pubmed']['rejected'], 2)
        self.assertEqual(d['checks']['pubmed']['unavailable'], 1)

    def test_pubmed_outage_keeps_recent_confirmations_only(self):
        latest = dict(updated=NOW, items=[record(20), record(21)])
        state = {'seen': {'x': NOW}, 'verified': {'20': dict(ok=True, title='Record 20 about Wilms tumor', checked='2026-12-12T10:17Z'),
                                                   '21': dict(ok=True, title='Record 21 about Wilms tumor', checked='2026-11-01T10:17Z')}}
        def down(pmids):
            raise OSError('unreachable')
        d, _ = N.build(NOW, latest, [pub(20), pub(21)], state, down)
        self.assertEqual([f['url'] for f in d['features']], ['https://pubmed.ncbi.nlm.nih.gov/20/'])
        self.assertIn('unreachable', d['checks']['pubmed']['error'])

    def test_feature_order_and_kinds(self):
        latest = dict(updated=NOW, items=[record(30), record(31, kind='preprint', channels=['preprints']),
                                          record(32, kind='clinical', channels=['clinical', 'news'], summary='Among 20 patients, results were mixed.'),
                                          record(33, kind='results', channels=['trials', 'results']), record(34, kind='grant', channels=['funding'])])
        d, _ = N.build(NOW, latest, [pub(30, ['Review'])], {'seen': {'x': NOW}}, ok)
        self.assertEqual([f['kind'] for f in d['features']], ['clinical', 'results', 'paper'])
        self.assertIn('not peer reviewed', [r for r in d['items'] if r['kind'] == 'preprint'][0]['evidence'])


if __name__ == '__main__':
    unittest.main()
