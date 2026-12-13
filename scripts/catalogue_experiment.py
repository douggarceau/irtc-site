"""Constrained bibliographic parser repair. All proposed source remains in a disposable worktree."""
import json
from pathlib import Path
import re
import subprocess
import sys
import traceback
from xml.etree import ElementTree as ET

BASE = '''def identifier(node):
    if node.tag == "PubmedArticle":
        return node.findtext("MedlineCitation/PMID")
    return None
'''
IDENTIFIERS = ['30571036','33737307','31883020','32105509','41008919']
PATHS = ['MedlineCitation/PMID','BookDocument/PMID','PubmedBookData/PMID']
TAGS = ['PubmedArticle','PubmedBookArticle','BookDocument']
PURPOSE = 'Keep book metadata distinct from primary journal evidence.'


def prepare(folder, revision, run):
    from catalogue import get, NCBI, RECORDS
    raw = get(NCBI+'efetch.fcgi',db='pubmed',id=','.join(IDENTIFIERS),retmode='xml')
    root=ET.fromstring(raw)
    sample=ET.Element('PubmedArticleSet')
    for n in root:
        if n.tag not in TAGS[:2]:continue
        clone=ET.SubElement(sample,n.tag)
        for path in PATHS:
            value=n.findtext(path)
            if value and value in IDENTIFIERS:
                ET.SubElement(ET.SubElement(clone,path.split('/')[0]),'PMID').text=value
    if len(sample)!=5 or sample.find('PubmedBookArticle') is None:raise ValueError('Unexpected sample')
    ET.ElementTree(sample).write(folder/'nodes.xml')
    data=dict(revision=revision, run=run, ids=IDENTIFIERS, requests=RECORDS, purpose=PURPOSE,
              study='Identifier retention only. Enrichment and triage are unchanged.')
    (folder/'case.json').write_text(json.dumps(data))
    (folder/'route.py').write_text(BASE)


def trial(folder):
    from abstract_review import ledger, event, infer, now, serialize, hashkey
    case=json.loads((folder/'case.json').read_text())
    nodes=(folder/'nodes.xml').read_text()
    db=ledger(folder/'engineering.sqlite')
    with db:
        db.execute('insert into work values(?,?,?,?)',(case['run'],case['revision'],hashkey(nodes),PURPOSE))
    event(db,'director','public identifier regression experiment')
    originals=ET.fromstring(nodes)
    before={x.findtext(PATHS[0]) for x in originals if x.tag==TAGS[0]}
    if len(before)!=4 or '30571036' in before: raise ValueError('Failure not reproduced')
    missing = originals.find('PubmedBookArticle')
    observed_tag = missing.tag
    observed_path = next(child.tag+'/PMID' for child in missing if child.findtext('PMID')=='30571036')
    # Derive identifiers from source structure. Only the repair strategy and test design
    # are model decisions. Never execute a model-supplied code fragment.
    examples = [n for n in originals if n.tag!=TAGS[0]]
    if not all(n.tag==observed_tag and n.findtext(observed_path) for n in examples):
        raise ValueError('Conflicting layouts')
    options = {
        'fault':['missing XML branch','malformed input','duplicate identifier'],
        'repair':['add exact branch','preserve existing code'],
        'lookup':['findtext','find with null check'],
        'regression':['empty record','lookalike tag','wrong child']
    }
    failure=ET.tostring(missing,encoding='unicode')
    # Restore the public parser strategy after a template error. Do not call
    # the generator again. The original provider receipt stays with the operator.
    previous_run = '49051042699'
    previous_digest = '2b609a6f824a0f4dbfd44616a78e604705107ca5c5c304b1b0454267dfa62a18'
    engineer = {'fault': 'missing XML branch', 'lookup': 'findtext', 'regression': 'wrong child', 'repair': 'add exact branch'}
    if set(engineer)!=set(options) or any(engineer[k] not in options[k] for k in engineer):
        raise ValueError('Unsupported parser strategy')
    event(db,'engineer','reuse existing parser proposal '+previous_run+' '+previous_digest)
    proposed=BASE
    if engineer['repair']=='add exact branch':
        condition='if node.tag == "'+observed_tag+'":'
        expression='return node.findtext("'+observed_path+'")'
        if engineer['lookup']=='find with null check':
            expression='item = node.find("'+observed_path+'")\n        return item.text if item is not None else None'
        proposed=BASE.replace('    return None','    '+condition+'\n        '+expression+'\n    return None')
    tag=observed_tag
    path=observed_path.split('/')[0]
    negative={'empty record':'<PubmedBookArticle/>',
              'lookalike tag':'<PubmedBookArticleExtra><BookDocument><PMID>123</PMID></BookDocument></PubmedBookArticleExtra>',
              'wrong child':'<PubmedBookArticle><PubmedBookData><PMID>123</PMID></PubmedBookData></PubmedBookArticle>'}[engineer['regression']]
    tests=f'''from xml.etree import ElementTree as ET
from route import identifier
from pathlib import Path
def regression():
    original=ET.parse(Path(__file__).with_name('nodes.xml')).getroot()
    assert sorted(filter(None,map(identifier,original)))==sorted({IDENTIFIERS!r})
    assert all(identifier(n) is not None for n in original)
    entry=ET.fromstring("<{tag}><{path}><PMID>30571036</PMID></{path}></{tag}>")
    assert identifier(entry)=="30571036"
    assert identifier(ET.fromstring("<PubmedArticle><MedlineCitation><PMID>33737307</PMID></MedlineCitation></PubmedArticle>"))=="33737307"
    assert identifier(ET.fromstring("<Unrecognized/>")) is None
    assert identifier(ET.fromstring("{negative}")) is None
regression()
'''
    # Only finite enumerated strings can reach the two generated files.
    compile(proposed,'route.py','exec')
    compile(tests,'test_route.py','exec')
    (folder/'test_route.py').write_text(tests)
    def run_tests():
        check = subprocess.run([sys.executable,'-E','-s','-B','test_route.py'],cwd=folder,
                                capture_output=True,timeout=5)
        return check.returncode
    base_tests=run_tests()
    (folder/'route.py').write_text(proposed)
    new_tests=run_tests()
    # Independently evaluate exact source ID recovery in the two real XML record types.
    def measure(code):
        allowed={'__builtins__':{}}
        exec(compile(code,'route.py','exec'),allowed)
        ids=[allowed['identifier'](n) for n in originals]
        return dict(matched=len(set(ids)&set(IDENTIFIERS)),missing=sorted(set(IDENTIFIERS)-set(ids)),
                    incorrect=sum(k is not None and k not in IDENTIFIERS for k in ids))
    metrics=dict(before=measure(BASE),after=measure(proposed),baseTestExit=base_tests,newTestExit=new_tests)
    reviewer=infer(db,'check',[
        dict(role='system',content='Independent code reviewer. Check the candidate against input, results, scope and regression. No release authority.'),
        dict(role='user',content='Previous source:\n'+BASE+'\nObserved input:\n'+nodes+'\n'+PURPOSE+' Repair applies only to PMID extraction. '+failure+
             '\nCandidate\n'+proposed+'\nTests\n'+tests+'\nResults\n'+serialize(metrics))],
        dict(identifierFix=['correct','incorrect','uncertain'],journalBranch=['preserved','changed'],
             concern=['sample-size','overfit','test-mismatch','unsafe-scope','none'],
             disposition=['accept-for-further-testing','revise','reject']))
    result=dict(proposal=engineer,originRun=previous_run,originResponseHash=previous_digest,review=reviewer,measurement=metrics,automaticPromotion=False,
                evidence=case,sourceSHA256=hashkey(proposed),testSHA256=hashkey(tests))
    report=serialize(result)
    with db:db.execute('INSERT INTO decisions VALUES(?,?,?,?)',(now(),hashkey(report),'hold for review',report))
    (folder/'decision.json').write_text(report)
    event(db,'director','experiment held, no deployment')
    db.close()


if __name__=='__main__':
    if sys.argv[1]=='prepare':prepare(Path(sys.argv[2]),*sys.argv[3:5])
    else:
        try:trial(Path('/records'))
        except Exception as exc:
            Path('/records/errors.log').write_text(type(exc).__name__+' '+str(getattr(exc,'code',''))+' '+str([s.lineno for s in traceback.extract_tb(exc.__traceback__)]))
            sys.exit(1)
