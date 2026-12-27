import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PALETTES, extendColors } from '../js/palettes.js';

const sunset = PALETTES[0].colors;

test('adding lines to a one-line bundle picks new palette colors', () => {
  const out = extendColors([sunset[2]], 4);
  assert.deepEqual(out, [sunset[2], sunset[3], sunset[4], sunset[5]]);
  assert.equal(new Set(out).size, 4);
});

test('added lines skip colors already in the bundle and wrap around the palette', () => {
  assert.deepEqual(extendColors([sunset[5], sunset[0]], 4), [sunset[5], sunset[0], sunset[1], sunset[2]]);
  assert.deepEqual(extendColors([sunset[4]], 3), [sunset[4], sunset[5], sunset[0]]);
});

test('colors outside any palette fall back to the first palette', () => {
  assert.deepEqual(extendColors(['#123456'], 3), ['#123456', sunset[0], sunset[1]]);
});

test('more lines than palette colors repeat only once the palette is used up', () => {
  const out = extendColors([sunset[0]], 8);
  assert.equal(new Set(out).size, 6);
});

test('removing lines trims from the end', () => {
  assert.deepEqual(extendColors(sunset.slice(0, 4), 2), sunset.slice(0, 2));
});
