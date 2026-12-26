import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeholderName } from '../js/shared/names.js';

test('placeholder names are two words', () => {
  for (let i = 0; i < 50; i++) assert.match(placeholderName(), /^[A-Z][a-z]+ [A-Z][a-z]+$/);
});

test('placeholder names avoid names already in use', () => {
  const first = () => 0; // always picks the same words
  const name = placeholderName([], first);
  assert.equal(placeholderName([name], first), `${name} 2`);
  assert.equal(placeholderName([name, `${name} 2`], first), `${name} 3`);
});
