import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { sanitizeDesign } from '../js/state.js';
import { encodeDesign, decodeDesign, shareURL, sharedFromHash } from '../js/share.js';

const line = (extra = {}) => ({ id: 'a', colors: ['#112233'], lineCount: 1, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], ...extra });
const pack = (v) => `1.${deflateRawSync(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')}`;

const full = sanitizeDesign({
  canvas: { width: 1200, height: 800, background: 'transparent' },
  vp: { x: 900, y: -50 },
  mandrels: [{ id: 'm1', x: 400, y: 300, d: 120 }],
  bundles: [
    line({ id: 'wrapped', name: 'Línea 線 🌈', points: [{ x: 0, y: 200 }, { x: 420, y: 200, wrap: { m: 'm1', s: 1 } }, { x: 420, y: 700 }] }),
    line({ id: 'aimed', perspective: true, aimVP: true, taper: 'smooth' }),
    line({ id: 'off', hidden: true }),
  ],
});

test('a design survives the round trip through a link', async () => {
  assert.ok(full.bundles[0].points.some((p) => p.wrap), 'the fixture has a wrap');
  const url = await shareURL(full, 'https://example.com/mandrel/?x=1#old');
  assert.match(url, /^https:\/\/example\.com\/mandrel\/#d=1\.[\w-]+$/);
  assert.deepEqual(await decodeDesign(sharedFromHash(new URL(url).hash)), full);
});

test('other fragments are not share links', () => {
  assert.equal(sharedFromHash(''), null);
  assert.equal(sharedFromHash('#design'), null);
});

test('damaged, unknown and empty links are rejected', async () => {
  const code = await encodeDesign(full);
  for (const bad of ['', '1.', '1.%%%', '1.AAAA', code.slice(0, code.length / 2), code.replace('1.', '2.'), pack('{nope'), pack('null'), pack({ bundles: [] })]) {
    await assert.rejects(decodeDesign(bad), undefined, `accepted ${bad.slice(0, 20)}`);
  }
});

test('oversized designs are rejected both ways', async () => {
  await assert.rejects(decodeDesign(pack({ bundles: [line()], pad: 'x'.repeat(5e6) })), /too large/);
  const crowd = { bundles: Array.from({ length: 101 }, () => line()) };
  await assert.rejects(decodeDesign(pack(crowd)), /too large/);
  await assert.rejects(encodeDesign(crowd), /too large/);
  const long = { bundles: [line({ points: Array.from({ length: 2001 }, (_, x) => ({ x, y: 0 })) })] };
  await assert.rejects(decodeDesign(pack(long)), /too large/);
});

test('hostile values are made safe', async () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const d = await decodeDesign(pack({
    mandrels: [{ id: evil, x: 0, y: 0, d: 10 }],
    bundles: [null, 7, line({ id: evil, points: [{ x: 1e300, y: 0 }, { x: 0, y: -1e300 }] })],
  }));
  assert.equal(d.bundles.length, 1);
  assert.match(d.bundles[0].id, /^[\w-]+$/);
  assert.match(d.mandrels[0].id, /^[\w-]+$/);
  assert.equal(d.bundles[0].points[0].x, 100000);
  assert.equal(d.bundles[0].points[1].y, -100000);
});
