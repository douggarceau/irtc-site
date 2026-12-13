import sys
from pathlib import Path
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import medline_index as mi

NODE='''<PubmedArticle><MedlineCitation><PMID>11223344</PMID>
<Article><ArticleTitle>Example cohort</ArticleTitle><Abstract><AbstractText>Example private sentinel. ACNS0333 and EU-RHAB, PBTC-001.</AbstractText></Abstract></Article>
<CommentsCorrectionsList><CommentsCorrections RefType="ErratumIn"><PMID>11224433</PMID></CommentsCorrections></CommentsCorrectionsList></MedlineCitation></PubmedArticle>'''


class IndexTests(unittest.TestCase):
    def test_flags_and_payload(self):
        data,other,missing=mi.parse('<set>'+NODE+'</set>', ['11223344'])
        self.assertNotIn('sentinel',str(data))
        self.assertEqual(data['11223344']['studyMentions'],['ACNS0333','EURHAB','PBTC001'])
        self.assertEqual(data['11223344']['alerts'],['ErratumIn:11224433'])
        self.assertFalse(other or missing)

    def test_unsupported(self):
        data,other,missing=mi.parse('<set>'+NODE+'<PubmedBookArticle/></set>',['11223344','2'])
        self.assertEqual((len(data),other,missing),(1,{'PubmedBookArticle':1},['2']))

    def test_coverage(self):
        for n,ids in [(2,['1']),(2,['1','1'])]:
            with patch.object(mi,'search',return_value=(n,ids)):
                with self.assertRaises(ValueError):mi.refresh()
        for content in [NODE*2,'',NODE.replace('11223344','11223345')]:
            with self.assertRaises(ValueError):mi.parse('<set>'+content+'</set>',['11223344'])
