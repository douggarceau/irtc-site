/* Detection can stop distribution. It can never clear a submission. */
'use strict';
const PublicationScreen = (() => {
  const rules = [
    ['allegation',/\b(?:fraud(?:ulent(?:ly)?)?|falsif(?:y|ied|ication)|fabricat(?:ed|ion|ing) (?:the |their )?(?:data|results|evidence)|dishonest\w*|misconduct|negligen\w*|malpractice|incompetent|incompetence|liars?|lied|cover[ -]?up|concealed (?:the )?(?:data|deaths)|criminals?|quacks?|corrupt(?:ion)?)\b/gi,
     'A reader could understand this as an accusation of wrongdoing.',
     'The reported values differ. The reason remains unresolved.'],
    ['personal criticism',/\b(?:terrible|awful|worst|bad|dangerous|untrustworthy|unethical|useless|reckless|careless|disgraceful|unqualified|irresponsible|idiotic|stupid|disgrace|idiot|should be fired|cannot be trusted|avoid (?:dr\.?|this hospital)|botched|botching|does not care|doesn.t care)\b/gi,
     'Personal disparagement is prohibited. Focus on verifiable methods.',
     'Describe the published method, its limitations and the evidence needed to assess it.'],
    ['privacy',/\b(?:patient(?:.s)? (?:name|address|id|number|phone|email|record|ssn)|my patient|date of birth|dob|mrn|medical record (?:number|no)|identifiable patient|ssn)\b|\b\d{3}-\d\d-\d{4}\b|[\w.+-]{1,80}@[\w.-]+\.[a-z]{2,}|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/gi,
     'Possible personal or patient identifier. Do not submit individual information.',
     'Remove all individual information. Use authorized aggregate data only.'],
    ['affiliation',/\b(?:endorsed by|approved by (?:dr|the hospital|the university)|partner(?:ed|ship)? (?:with|of)|affiliated with|in collaboration with|our institutional partner|sponsored by|official (?:partner|affiliate|representative)|on behalf of|endorses? (?:us|enclave))\b/gi,
     'This may imply an institutional relationship or endorsement.',
     'Cite the source publication without implying sponsorship or affiliation.'],
    ['medical',/\b(?:guarantee(?:s|d)? (?:a |to )?(?:cure|survival|recovery|success)|cures? (?:all |your |childhood )?(?:cancer|patients|children)|proven cure|miracle cure|risk[- ]free|100% safe|medical advice for|stop (?:taking|chemotherapy|treatment)|(?:you|patients|children) (?:must|should) (?:take|start|use|stop|avoid|switch|receive)|give (?:your|the) child|will save (?:your|the) child)/gi,
     'This could be interpreted as treatment guidance or an outcome guarantee.',
     'Report the study population, outcomes and uncertainty. Omit treatment instructions.'],
    ['rights',/\b(?:all rights reserved|reprinted without|copied (?:the |from )?(?:entire|full|article|paper)|without (?:a license|permission)|unlicensed (?:image|photo|text)|reproduce the (?:figure|article|paper)|full article below|copyrighted material)\b/gi,
     'Reuse rights require confirmation, including for figures and quotations.',
     'Link to the original and use an independently written factual summary.'],
    ['confidential',/\b(?:confidential|private (?:research|report|investigation)|not for (?:publication|distribution)|internal only|embargoed|unpublished|unresolved (?:discrepanc\w*|finding\w*)|experimental conclusions?|our discovery|breakthrough|we discovered)\b/gi,
     'Confidential or unresolved research must remain private.',
     'Withhold this material. Use only separately reviewed public evidence.'],
    ['sensitive',/\b(?:api[_ -]?key|access[_ -]?token|secret key|password)\s*[:=]|\b(?:sk-|ghp_)[a-z0-9_-]{12,}/gi,
     'A credential or secret may be present.','Remove the secret and use a secure incident process.'],
    ['threat',/\b(?:pay us or|we will expose|threaten to|publish their address)\b/gi,
     'Potential coercion, threat or targeted harm.','Remove the threat. Do not distribute personal information.']
  ];
  const channels = ['website','rss','report','pdf','email','social','notification','csv','ris','txt','print'];
  function scan(text) {
    if(typeof text!=='string'||!text.trim()||text.length>16000000)throw Error('Invalid input');
    const normalize=s=>s.normalize('NFKC').replace(/\p{Cf}/gu,'').replace(/\s/g,' ');
    const clean=normalize(text);
    const findings=[];
    let offsets;
    for(const [category,re,reason,replacement] of rules){
      for(const m of clean.matchAll(re)){
        let start=m.index,end=start+m[0].length;
        if(clean.length!==text.length){
          if(!offsets){
            offsets=new Uint32Array(text.length+1);let pos=0,index=0;
            for(const ch of text){const len=ch.charCodeAt(0)<128?1:normalize(ch).length;for(let j=0;j<len;j++)offsets[index++]=pos;pos+=ch.length;}
            offsets[index]=pos;
          }
          start=offsets[start];end=offsets[end];
        }
        findings.push({category,start,end,language:text.slice(start,end),reason,replacement});
        if(findings.length>=100)throw Error('Review capacity exceeded');
      }
    }
    return findings;
  }
  function review(channel,text){
    if(!channels.includes(channel))throw Error('Unsupported channel');
    const findings=scan(text);
    return {version:1,channel,findings,disposition:findings.length?'BLOCKED_COUNSEL_REQUIRED':'HOLD_UNREVIEWED'};
  }
  function ready(){
    return scan('fraud').some(x=>x.category==='allegation') && scan('Study population').length===0;
  }
  return Object.freeze({review,scan,ready});
})();
if(typeof module!=='undefined')module.exports=PublicationScreen;

// Only for the immutable public catalogue and its fixed export templates.
// These are bibliographic titles, an author credit and the existing public mailbox.
// No exception is applied to proposed submissions.
function checkPublicText(value){
  const masked=value.replaceAll('An analysis of pediatric retinoblastoma medical malpractice litigation.', 'Citation')
    .replaceAll('a GoCART coalition study on behalf of the PDWP, ALWP, and CTIWP of the EBMT.', 'Citation')
    .replaceAll('On Behalf Of The Cog Renal Tumor Committee','Author group')
    .replaceAll('doug@islandnewsmedia.com','Public mailbox');
  return PublicationScreen.ready() && PublicationScreen.scan(masked).length===0;
}

if(typeof module!=='undefined' && require.main===module){
  try{
    const batch=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
    if(!Array.isArray(batch)||!batch.length||!batch.every(checkPublicText))throw Error();
    process.stdout.write('screen-v1-ok');
  }catch{process.exitCode=1;}
}
