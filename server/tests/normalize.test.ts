import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeApiKeyInput,
  normalizeBoundedNumber,
  normalizeModelName,
  normalizeSearchQuery,
} from '@replaylab-ai/shared';
import { ReplaylabStore } from '../src/db.js';
import { seedDemoData } from '../src/demo.js';

test('normalizeSearchQuery trims outer space and collapses repeated whitespace', () => {
  assert.equal(normalizeSearchQuery(undefined), '');
  assert.equal(normalizeSearchQuery(null), '');
  assert.equal(normalizeSearchQuery('   '), '');
  assert.equal(normalizeSearchQuery('  refund   tool \n fail  '), 'refund tool fail');
});

test('normalizeApiKeyInput tolerates quotes, Bearer prefixes, and Authorization labels', () => {
  assert.equal(normalizeApiKeyInput(''), '');
  assert.equal(normalizeApiKeyInput('  sk-abc-123  '), 'sk-abc-123');
  assert.equal(normalizeApiKeyInput('"Bearer sk-quoted-456"'), 'sk-quoted-456');
  assert.equal(normalizeApiKeyInput("'Authorization: Bearer sk-single-789'"), 'sk-single-789');
  assert.equal(normalizeApiKeyInput('authorization:   sk-raw-000'), 'sk-raw-000');
});

test('normalizeModelName trims input and falls back only when empty', () => {
  assert.equal(normalizeModelName('  gpt-4o-mini  ', 'gpt-4o'), 'gpt-4o-mini');
  assert.equal(normalizeModelName('   ', 'gpt-4o-mini'), 'gpt-4o-mini');
  assert.equal(normalizeModelName(null, 'o4-mini'), 'o4-mini');
});

test('normalizeBoundedNumber handles comma formatting, rounding, and bounds', () => {
  assert.equal(normalizeBoundedNumber(undefined), undefined);
  assert.equal(normalizeBoundedNumber('   '), undefined);
  assert.equal(normalizeBoundedNumber('abc'), undefined);
  assert.equal(normalizeBoundedNumber(' 1,500 ', { min: 1, integer: true }), 1500);
  assert.equal(normalizeBoundedNumber('2.7', { min: 0, max: 2 }), 2);
  assert.equal(normalizeBoundedNumber(-1.4, { min: 0, max: 2 }), 0);
  assert.equal(normalizeBoundedNumber('42.6', { integer: true }), 43);
});

test('ReplaylabStore.listRuns matches multi-token messy search queries (Postel tolerance)', () => {
  const store = new ReplaylabStore(':memory:');
  try {
    seedDemoData(store);
    const matched = store.listRuns({ q: '  refund   JSON  ' });
    assert.equal(matched.length, 1);
    assert.equal(matched[0].id, 'demo_refund_json_fail');
  } finally {
    store.close();
  }
});
