// Tests for "Rett opp": flattening a photo of one side of a thing, and finding the side's true proportions.
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../app/src/main/assets/web/js/straighten.js');

/** The corners of a [w] × [h] rectangle seen by a camera with focal length [f], tilted and turned, in a W × H photo. */
function photo(w, h, { f, W, H, tilt, turn, away = 4 }) {
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => {
    const x1 = x * Math.cos(turn), z1 = x * Math.sin(turn);
    const y2 = y * Math.cos(tilt) - z1 * Math.sin(tilt), z2 = y * Math.sin(tilt) + z1 * Math.cos(tilt) + away;
    return [W / 2 + f * x1 / z2, H / 2 + f * y2 / z2];
  });
}

test('the transform puts the corners where they were set', () => {
  const q = [[10, 20], [90, 12], [97, 80], [5, 70]], t = Q.transform(q);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], k) => {
    const p = Q.apply(t, u, v);
    assert.ok(Math.abs(p[0] - q[k][0]) < 1e-9 && Math.abs(p[1] - q[k][1]) < 1e-9);
  });
});

test('finds the proportions of a cover photographed at an angle', () => {
  for (const [tilt, turn] of [[0, 0], [0.6, 0], [0, 0.5], [0.5, 0.35], [-0.4, 0.3]]) {
    const a = Q.aspect(photo(1.4, 2, { f: 3072, W: 3072, H: 4096, tilt, turn }), 3072, 4096);
    assert.ok(Math.abs(a - 0.7) < 0.01, 'tilt ' + tilt + ', turn ' + turn + ': ' + a);
  }
});

test('finds the lens from the picture when it is not a phone’s main camera', () => {
  const a = Q.aspect(photo(1.4, 2, { f: 6000, W: 3072, H: 4096, tilt: 0.6, turn: 0.5, away: 5 }), 3072, 4096);
  assert.ok(Math.abs(a - 0.7) < 0.01, String(a));
});

test('refuses crossed and mirrored corners', () => {
  assert.equal(Q.convex([[0, 0], [10, 0], [10, 10], [0, 10]]), true);
  assert.equal(Q.convex([[0, 0], [10, 10], [10, 0], [0, 10]]), false);
  assert.equal(Q.convex([[10, 0], [0, 0], [0, 10], [10, 10]]), false);
});

test('flattening a straight cut-out copies its pixels', () => {
  const W = 6, H = 5, data = new Uint8ClampedArray(W * H * 4).map((_, i) => (i * 7) % 251);
  const out = Q.flatten({ data, width: W, height: H }, [[1, 1], [4, 1], [4, 3], [1, 3]], 3, 2);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 3; x++) for (let c = 0; c < 3; c++) assert.equal(out[(y * 3 + x) * 4 + c], data[((y + 1) * W + x + 1) * 4 + c]);
});
