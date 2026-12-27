import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RANDOM_DEFAULTS, sanitizeRandomSettings, randomDesign, randomBundle } from '../js/random.js';
import { sanitizeDesign } from '../js/state.js';
import { PALETTES } from '../tool-ui/js/palettes.js';

const runs = (n, fn) => { for (let i = 0; i < n; i++) fn(); };

test('settings fall back to the defaults, clamp, and order each range', () => {
  assert.deepEqual(sanitizeRandomSettings(null), RANDOM_DEFAULTS);
  const s = sanitizeRandomSettings({ lines: [9, 0], perspective: 250, cap: 'nope', knockout: 'yes', stroke: [1.234, 2] });
  assert.deepEqual(s.lines, [1, 8]);
  assert.equal(s.perspective, 100);
  assert.equal(s.cap, RANDOM_DEFAULTS.cap);
  assert.equal(s.knockout, RANDOM_DEFAULTS.knockout);
  assert.deepEqual(s.stroke, [1.2, 2]);
});

test('designs stay inside the bundle, line and turn ranges', () => {
  const s = sanitizeRandomSettings({ bundles: [2, 4], lines: [2, 2], turns: [4, 5] });
  runs(40, () => {
    const d = randomDesign(1600, 900, { s });
    assert.ok(d.bundles.length >= 2 && d.bundles.length <= 4);
    for (const b of d.bundles) {
      assert.equal(b.lineCount, 2);
      assert.ok(b.points.length >= 6 && b.points.length <= 7); // turns + both ends
    }
  });
});

test('a named palette, round ends and sharp corners are used', () => {
  const pal = PALETTES[2];
  const s = sanitizeRandomSettings({ palette: pal.name, cap: 'round', angled: 100 });
  runs(20, () => {
    const d = randomDesign(1200, 1200, { s });
    assert.equal(d.canvas.background, pal.bg);
    for (const b of d.bundles) {
      assert.ok(b.colors.every((c) => pal.colors.includes(c)));
      assert.equal(b.cap, 'round');
      assert.ok(b.points.every((p) => p.corner.type === 'angle'));
    }
  });
});

test('without the palette background the current one is kept', () => {
  const s = sanitizeRandomSettings({ paletteBg: false });
  assert.equal(randomDesign(800, 600, { s, background: 'transparent' }).canvas.background, 'transparent');
});

test('perspective aimed at the vanishing point gives the design one', () => {
  const s = sanitizeRandomSettings({ perspective: 100, aim: 'vp', taper: 'smooth' });
  runs(20, () => {
    const d = sanitizeDesign(randomDesign(1600, 900, { s }));
    assert.ok(d.vp);
    for (const b of d.bundles) assert.ok(b.perspective && b.aimVP && b.taper === 'smooth');
  });
});

test('random widths stay in range', () => {
  const s = sanitizeRandomSettings({ perspective: 100, aim: 'widths', widths: [40, 60] });
  runs(20, () => {
    const b = randomBundle(1600, 900, { s });
    assert.ok(b.perspective && !b.aimVP);
    assert.ok(b.points.every((p) => p.scale >= 0.4 && p.scale <= 0.6));
  });
});
