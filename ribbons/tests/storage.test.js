import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
const ribbons = await import('../js/storage.js');
const mandrel = await import('../../js/storage.js');

test('neither app can see or change the other’s saved designs', () => {
  mandrel.savePreset('Same name', { bundles: [] });
  ribbons.savePreset('Same name', { ribbons: [] });
  ribbons.markPristine({});
  assert.ok([...mem.keys()].filter((k) => !k.startsWith('mandrel:')).every((k) => k.startsWith('ribbons:')));
  assert.deepEqual(mandrel.listPresets(), { 'Same name': { bundles: [] } });
  ribbons.deletePreset('Same name');
  assert.deepEqual(mandrel.presetNames(), ['Same name']);
  assert.deepEqual(ribbons.presetNames(), []);
});
