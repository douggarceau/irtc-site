import unittest
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from retrospective import compare


def snapshot(day):
    return dict(checked='2026-12-0'+day+'T12:00:00Z',sources={k:dict(requested=1,rows={
        '1':dict(hash='x',alerts=[],status='RECRUITING')}) for k in ('pubs','trials','grants','preprints','news')})


class Changes(unittest.TestCase):
    def test_replay_and_new_evidence(self):
        old,new=snapshot('1'),snapshot('2')
        with self.assertRaises(ValueError):compare(new,new)
        self.assertEqual(compare(old,new)['events'],[])
        new['sources']['trials']['rows']['1'].update(status='TERMINATED',hash='y')
        new['sources']['pubs']['rows']['1']['alerts'].append('ExpressionOfConcernIn:2')
        new['sources']['grants']['rows'].clear()
        actions=compare(old,new)['events']
        self.assertEqual([x['flags'] for x in actions],[['new-notice'],['source-revised','status-change'],['unavailable']])
        self.assertEqual(actions[1]['before'],'RECRUITING')
        self.assertEqual(actions[1]['after'],'TERMINATED')
        self.assertIn('review-previous-notice',compare(new,snapshot('3'))['events'][0]['flags'])
