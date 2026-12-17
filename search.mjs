/* Enclave search vocabulary and matching.
   ES module. Imported by oncology.js and available to generative-epistemology/core.mjs.

   Problem this fixes: fold() turns every non-alphanumeric run into a space, so "AT/RT"
   became the two tokens "at" + "rt" while "ATRT" stayed one token. Matching was
   substring .includes(), so a query for "ATRT" missed every "AT/RT" record, and a query
   for "AT/RT" matched any record containing "at" inside an ordinary word such as
   "treatment". Both directions were wrong.

   Design rules:
   - ALIASES hold only different names for the SAME entity.
   - Drug and target are NOT aliases. selinexor is not XPO1; tazemetostat is not EZH2.
   Those live in RELATED, which is never applied as identity.
   - Intracranial ATRT and extracranial rhabdoid tumour are kept as separate entities.
*/
export const fold = function (s) {
  return (s || '').normalize('NFD').replace(/\p{Pd}/gu, ' ').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['\u2019]/g, '').replace(/[^a-z0-9\u0080-\uffff]+/g, ' ').trim();
};

/* Each rule's regexes run against FOLDED text, so punctuation is already spaces:
   "AT/RT" -> "at rt", "teratoid/rhabdoid" -> "teratoid rhabdoid", "INI-1" -> "ini 1". */
export const ALIASES = [
  { tag: 'atrt', label: 'Atypical teratoid/rhabdoid tumour (CNS)', res: [
    /\batrt\b/g, /\bat rt\b/g, /\batypical teratoid rhabdoid(?: tumou?rs?)?\b/g, /\batypical teratoid\b/g
  ] },
  { tag: 'ecrt', label: 'Extracranial rhabdoid tumour', res: [
    /\bemrt\b/g, /\bextracranial (?:malignant )?rhabdoid(?: tumou?rs?)?\b/g,
    /\brenal rhabdoid(?: tumou?rs?)?\b/g
  ] },
  { tag: 'mrt', label: 'Malignant rhabdoid tumour (site unspecified)', res: [
    /\bmrt\b/g, /\bmalignant rhabdoid tumou?rs?\b/g
  ] },
  { tag: 'smarcb1', label: 'SMARCB1 gene', res: [
    /\bsmarcb1\b/g, /\bsmarcb 1\b/g, /\bini1\b/g, /\bini 1\b/g,
    /\bbaf47\b/g, /\bbaf 47\b/g, /\bhsnf5\b/g, /\bsnf5\b/g, /\bsmarcb1 ini1\b/g
  ] },
  { tag: 'smarca4', label: 'SMARCA4 gene', res: [/\bsmarca4\b/g, /\bsmarca 4\b/g, /\bbrg1\b/g] },
  { tag: 'rtps', label: 'Rhabdoid tumour predisposition syndrome', res: [
    /\brtps\b(?! [12]\b)/g, /\brhabdoid tumou?r predisposition(?: syndrome)?\b/g
  ] },
  { tag: 'rtps1', label: 'RTPS type 1', res: [/\brtps ?1\b/g] },
  { tag: 'rtps2', label: 'RTPS type 2', res: [/\brtps ?2\b/g] },
  { tag: 'tazemetostat', label: 'Tazemetostat', res: [/\btazemetostat\b/g, /\btazverik\b/g, /\bepz ?6438\b/g] },
  { tag: 'atrt-tyr', label: 'ATRT-TYR subgroup', res: [/\batrt tyr\b/g, /\btyr subgroup\b/g] },
  { tag: 'atrt-shh', label: 'ATRT-SHH subgroup', res: [/\batrt shh\b/g, /\bshh subgroup\b/g] },
  { tag: 'atrt-myc', label: 'ATRT-MYC subgroup', res: [/\batrt myc\b/g, /\bmyc subgroup\b/g] }
];

/* Related, NOT equivalent. Never used for identity matching. A caller may offer these
   as an explicit "include related terms" widening; the default search does not. */
export const RELATED = {
  xpo1: ['selinexor', 'eltanexor', 'nuclear export', 'sine'],
  ezh2: ['tazemetostat', 'valemetostat', 'epz 6438', 'tazverik'],
  mdm2: ['idasanutlin', 'milademetan', 'alrn 6924'],
  brd9: ['cft 8634', 'fhd 609'],
  'aurora kinase': ['alisertib'],
  cdk4: ['ribociclib', 'palbociclib'],
  dcaf5: []
};

/* Pull entity tags out of folded text; returns {tags, residual}.
   Matched spans are blanked so their tokens are not also required literally. */
export function parse(foldedText) {
  var text = ' ' + foldedText + ' ';
  var tags = [];
  for (var i = 0; i < ALIASES.length; i++) {
    var rule = ALIASES[i], hit = false;
    for (var j = 0; j < rule.res.length; j++) {
      var re = new RegExp(rule.res[j].source, 'g');
      if (re.test(text)) {
        hit = true;
        text = text.replace(new RegExp(rule.res[j].source, 'g'), ' ');
      }
    }
    if (hit && tags.indexOf(rule.tag) === -1) tags.push(rule.tag);
  }
  return { tags: tags, residual: text.trim().split(/\s+/).filter(Boolean) };
}

/* Index-time: the string stored on each record. Tags are prefixed with # so they can
   never collide with a word a user types. Padded with spaces for boundary matching. */
export function index(fields) {
  var folded = fold(Array.isArray(fields) ? fields.join(' ') : fields);
  var tags = entityTags(parse(folded).tags);
  return ' ' + folded + (tags.length ? ' ' + tags.join(' ') : '') + ' ';
}

/* Query-time: does this indexed string satisfy the query?
   Residual tokens match at a word start (prefix), so incremental typing still works
   but "at" no longer matches inside "treatment". */
export function matches(indexed, query, opts) {
  var p = parse(fold(query));
  for (var i = 0; i < p.tags.length; i++) {
    if (indexed.indexOf(' #' + p.tags[i] + ' ') === -1) return false;
  }
  for (var k = 0; k < p.residual.length; k++) {
    var tok = p.residual[k];
    if (indexed.indexOf(' ' + tok) !== -1) continue;
    var widened = false;
    if (opts && opts.related && RELATED[tok]) {
      for (var r = 0; r < RELATED[tok].length; r++) {
        if (indexed.indexOf(' ' + RELATED[tok][r]) !== -1) { widened = true; break; }
      }
    }
    if (!widened) return false;
  }
  return true;
}

// Reviewed subject headings from the article, not conclusions about efficacy.
// Never tag a kidney-only paper as CNS disease based on "rhabdoid" alone.
export function withTopics(record) {
  if (!/^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/41680284\/?$/.test(record.url)) return record;
  return { ...record, topics: [...new Set([...(record.topics || []), 'brain', 'atrt'])],
    terms: [record.terms, 'ATRT SMARCB1 SMARCA4 DCAF5 MDM2 PDGFR FGFR1 BRD9 EP400 TIP60 EZH2'].filter(Boolean).join(' ') };
}

// Research maps require complete tokens even when the news UI allows prefixes.
// Retain original words so a search for "rhabdoid" still finds long titles.
function entityTags(tags) {
  const values = tags.map(t => '#' + t);
  if (tags.includes('rtps1') || tags.includes('rtps2')) values.push('#rtps');
  return values;
}
export function concepts(value, indexing = false) {
  var p = parse(fold(value));
  return p.residual.concat(indexing ? entityTags(p.tags) : p.tags.map(t => '#' + t));
}
