import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
const storage = await import('../js/designs-storage.js');

beforeEach(() => mem.clear());

test('saved palettes round-trip, sorted by name', () => {
  storage.savePalette('Zest', { bg: '#FFFFFF', colors: ['#AABBCC', '#112233'] });
  storage.savePalette('Autumn', { bg: null, colors: ['#ff0000'] });
  assert.deepEqual(storage.listPalettes(), [
    { name: 'Autumn', bg: null, colors: ['#ff0000'] },
    { name: 'Zest', bg: '#ffffff', colors: ['#aabbcc', '#112233'] },
  ]);
});

test('saving an existing name overwrites it', () => {
  storage.savePalette('A', { bg: null, colors: ['#000000'] });
  storage.savePalette('A', { bg: null, colors: ['#ffffff'] });
  assert.deepEqual(storage.listPalettes(), [{ name: 'A', bg: null, colors: ['#ffffff'] }]);
});

test('deletePalette removes only that palette', () => {
  storage.savePalette('A', { bg: null, colors: ['#000000'] });
  storage.savePalette('B', { bg: null, colors: ['#000000'] });
  assert.equal(storage.deletePalette('A'), true);
  assert.equal(storage.deletePalette('missing'), false);
  assert.deepEqual(storage.listPalettes().map((p) => p.name), ['B']);
});

test('malformed stored palettes are ignored', () => {
  mem.set('mandrel:palettes', JSON.stringify({
    Good: { bg: 'red', colors: ['#123456', 'nope', 7] },
    Empty: { colors: ['bad'] },
    Null: null,
  }));
  assert.deepEqual(storage.listPalettes(), [{ name: 'Good', bg: null, colors: ['#123456'] }]);
  mem.set('mandrel:palettes', '{not json');
  assert.deepEqual(storage.listPalettes(), []);
});
