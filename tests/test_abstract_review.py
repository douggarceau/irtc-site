from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import abstract_review as a


class Boundaries(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = a.ledger(Path(tmp.name)/'test.db')
        self.addCleanup(self.db.close)
        self.model, self.prefix = a.MODELS['analysis']
        self.body = dict(model=self.model,messages=['test'],
                         options=dict(num_predict=a.MAX_OUTPUT,num_ctx=a.CONTEXT))

    def reserve(self, amount=0):
        return a.reserve(self.db,'analysis',self.body,self.prefix,amount)

    def test_limits(self):
        for x in (-1,1,True,10**7):
            with self.assertRaises(ValueError): self.reserve(x)
        with patch.object(a,'MAX_CALLS',0):
            with self.assertRaises(RuntimeError): self.reserve()
        self.body['messages']=['x'*a.MAX_INPUT]
        with self.assertRaises(ValueError): self.reserve()
        self.body['messages']=['ok']
        self.body['options']['num_predict']+=1
        with self.assertRaises(ValueError): self.reserve()
        self.assertEqual(self.db.execute('select count(*) from calls').fetchone()[0],0)

    def test_failure_blocks_replay(self):
        self.reserve()
        with self.assertRaises(RuntimeError): self.reserve()
        self.db.execute("update calls set status='unresolved'")
        self.db.commit()
        with self.assertRaises(RuntimeError): self.reserve()
        self.assertEqual(self.db.execute('select count(*) from calls').fetchone()[0],1)

    def test_closed_transport(self):
        for url in ('chat','https://example.com/','tags?extra','chat/../tags'):
            with self.assertRaises(ValueError): a.local(url)
        self.body['model']='remote'
        with self.assertRaises(ValueError): self.reserve()

    def test_timeout_reserves_once(self):
        tags={'models':[dict(name=self.model,digest=self.prefix)]}
        with patch.object(a,'local',side_effect=[tags,TimeoutError(),tags]) as client:
            with self.assertRaises(TimeoutError):a.infer(self.db,'analysis',[],dict(result=['x']))
            with self.assertRaises(RuntimeError):a.infer(self.db,'analysis',[],dict(result=['x']))
            self.assertEqual(client.call_count,3)
        self.assertEqual(tuple(self.db.execute('select status,error,actual_micro_usd from calls').fetchone()),
                         ('unresolved','TimeoutError',None))
