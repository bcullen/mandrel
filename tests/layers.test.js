import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeDesign, setUI, getUI, init } from '../js/state.js';
import { renderSVG } from '../js/render.js';

const bundle = (extra = {}) => ({
  id: 'b1', lineCount: 3, colors: ['#111111', '#222222', '#333333'], strokeWidth: 10, spacing: 4,
  points: [{ x: 0, y: 100 }, { x: 400, y: 100 }], ...extra,
});
const design = (bundles) => ({ canvas: { width: 400, height: 200, background: '#ffffff' }, bundles });

test('the default tool is select', () => {
  assert.equal(getUI().tool, 'select');
});

test('bundle names and hidden flags survive sanitizing; junk is dropped', () => {
  const d = sanitizeDesign(design([
    bundle({ id: 'a', name: '  Sky band  ', hidden: true }),
    bundle({ id: 'b', name: 42, hidden: 'yes' }),
    bundle({ id: 'c', name: 'x'.repeat(80) }),
  ]));
  assert.equal(d.bundles[0].name, 'Sky band');
  assert.equal(d.bundles[0].hidden, true);
  assert.equal('name' in d.bundles[1], false);
  assert.equal('hidden' in d.bundles[1], false);
  assert.equal(d.bundles[2].name.length, 60);
});

test('older designs without names or hidden flags are unchanged', () => {
  const d = sanitizeDesign(design([bundle()]));
  assert.equal('name' in d.bundles[0], false);
  assert.equal('hidden' in d.bundles[0], false);
});

test('hidden bundles are left out of the export', () => {
  const d = sanitizeDesign(design([bundle({ id: 'a' }), bundle({ id: 'b', hidden: true, colors: ['#abcdef', '#abcdef', '#abcdef'] })]));
  const svg = renderSVG(d);
  assert.equal((svg.match(/<g id="mandrel-bundle-/g) || []).length, 1);
  assert.equal(svg.includes('#abcdef'), false);
});

test('selecting something else lets go of the vanishing point', () => {
  init({ ...design([bundle()]), vp: { x: 10, y: 10 } });
  setUI({ vpSelected: true });
  assert.equal(getUI().vpSelected, true);
  setUI({ tool: 'point' });
  assert.equal(getUI().vpSelected, true, 'changing tool keeps it');
  setUI({ mandrelId: null });
  assert.equal(getUI().vpSelected, false);
});

