/* Regression tests for Enclave search vocabulary.
   search.js is a classic script, so it is evaluated in a VM context rather than imported. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..');
const ctx = createContext({});
runInContext(readFileSync(join(repo, 'search.js'), 'utf8'), ctx);
const S = ctx.EnclaveSearch;

const rec = (...fields) => S.index(fields);

test('AT/RT and ATRT reach each other in both directions', () => {
  const slash = rec('AT/RT laboratory study identifies a potential target for treatment');
  const plain = rec('ATRT laboratory study identifies a potential target');
  const spelled = rec('Phase II study in atypical teratoid/rhabdoid tumor');

  for (const q of ['ATRT', 'AT/RT', 'AT-RT', 'atypical teratoid rhabdoid']) {
    assert.ok(S.matches(slash, q), `slash record should match ${q}`);
    assert.ok(S.matches(plain, q), `plain record should match ${q}`);
    assert.ok(S.matches(spelled, q), `spelled-out record should match ${q}`);
  }
});

test('"at" no longer matches inside ordinary words', () => {
  const unrelated = rec('New treatment approach for osteosarcoma at a referral centre');
  assert.equal(S.matches(unrelated, 'AT/RT'), false);
  assert.equal(S.matches(unrelated, 'ATRT'), false);
});

test('SMARCB1 aliases resolve to one entity', () => {
  const a = rec('SMARCB1-deficient tumour cohort');
  const b = rec('INI1-negative paediatric cancers');
  const c = rec('Loss of BAF47 expression by immunohistochemistry');
  const d = rec('hSNF5 inactivation in rhabdoid tumours');
  for (const q of ['SMARCB1', 'INI1', 'INI-1', 'BAF47', 'SNF5', 'hSNF5']) {
    for (const r of [a, b, c, d]) assert.ok(S.matches(r, q), `${q} should match`);
  }
});

test('SMARCA4 and BRG1 resolve to one entity, distinct from SMARCB1', () => {
  const brg = rec('SMARCA4-deficient thoracic tumour');
  assert.ok(S.matches(brg, 'BRG1'));
  assert.ok(S.matches(brg, 'SMARCA4'));
  assert.equal(S.matches(brg, 'SMARCB1'), false);
});

test('CNS and extracranial disease stay separate entities', () => {
  const cns = rec('Atypical teratoid/rhabdoid tumour of the posterior fossa');
  const ec = rec('Extracranial malignant rhabdoid tumour of the kidney');
  assert.ok(S.matches(cns, 'ATRT'));
  assert.equal(S.matches(cns, 'eMRT'), false);
  assert.ok(S.matches(ec, 'eMRT'));
  assert.equal(S.matches(ec, 'ATRT'), false);
});

test('drug and target are NOT aliases by default', () => {
  const target = rec('XPO1 nuclear export inhibition in rhabdoid models');
  const drug = rec('Selinexor with radiation in intracranial models');
  assert.ok(S.matches(target, 'XPO1'));
  assert.equal(S.matches(target, 'selinexor'), false, 'XPO1 record must not answer a selinexor query');
  assert.equal(S.matches(drug, 'XPO1'), false, 'selinexor record must not answer an XPO1 query');

  const ezh2 = rec('EZH2 degrader development priority');
  assert.equal(S.matches(ezh2, 'tazemetostat'), false, 'EZH2 is not tazemetostat');
});

test('related-term widening is opt-in only', () => {
  const drug = rec('Selinexor with radiation and cyclophosphamide');
  assert.equal(S.matches(drug, 'XPO1'), false);
  assert.ok(S.matches(drug, 'XPO1', { related: true }), 'explicit widening should reach the drug');
});

test('multi-token queries combine entity and residual terms', () => {
  const both = rec('Nuclear export inhibition is a potent strategy in atypical teratoid/rhabdoid tumors', 'XPO1');
  const onlyDisease = rec('AT/RT incidence in a national registry');
  assert.ok(S.matches(both, 'ATRT XPO1'));
  assert.ok(S.matches(both, 'AT/RT XPO1'));
  assert.equal(S.matches(onlyDisease, 'ATRT XPO1'), false);
});

test('prefix typing still works', () => {
  const r = rec('Rhabdoid tumour predisposition syndrome surveillance');
  assert.ok(S.matches(r, 'rhabd'));
  assert.ok(S.matches(r, 'surveil'));
});

test('empty query matches everything', () => {
  assert.ok(S.matches(rec('anything at all'), ''));
  assert.ok(S.matches(rec('anything at all'), '   '));
});

test('subgroup tags are distinct', () => {
  const tyr = rec('ATRT-TYR patient derived model');
  const shh = rec('ATRT-SHH metastatic presentation');
  assert.ok(S.matches(tyr, 'ATRT-TYR'));
  assert.equal(S.matches(tyr, 'ATRT-SHH'), false);
  assert.ok(S.matches(shh, 'ATRT-SHH'));
  assert.ok(S.matches(tyr, 'ATRT'), 'a subgroup record is still an ATRT record');
});
