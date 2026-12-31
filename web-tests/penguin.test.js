// Tests for the Penguin series: which books are in them, and finding the white band on a front.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../app/src/main/assets/web/js/penguin.js');

/** A front of [w] × [h] pixels; [at](x, y) with x and y from 0 to 1 gives its colour. */
function front(at, w = 100, h = 300) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...at(x / w, y / h), 255], (y * w + x) * 4);
  return [d, w, h];
}
const black = [58, 62, 61], white = [250, 248, 240];
const words = (x, y) => x > 0.2 && x < 0.8 && Math.round(x * 40) % 3 === 0 && y % 0.02 < 0.008;

test('the series is read from the note', () => {
  assert.equal(P.series({ series: ['Penguin Little Black Classics'] }), 'little');
  assert.equal(P.series({ series: ['', 'Penguin Classics'] }), 'classic');
  assert.equal(P.series({ series: ['Penguin Black Classics'] }), 'classic');
  assert.equal(P.series({ series: ['Penguin Modern Classics'] }), null);
  assert.equal(P.series({ series: ['Penguin Clothbound Classics'] }), null);
  assert.equal(P.series({ series: ['Gyldendal'] }), null);
  assert.equal(P.series({}), null);
});

test('the number in the series', () => {
  assert.equal(P.numberOf({ series: ['Penguin Little Black Classics #56'] }), '56');
  assert.equal(P.numberOf({ series: ['Little Black Classics, No. 7'] }), '7');
  assert.equal(P.numberOf({ series: ['Little Black Classics'] }), '');
});

test('a Little Black Classic is known by its band', () => {
  const b = P.band(...front((x, y) => y > 0.425 && y < 0.527 ? (words(x, y) ? black : white) : (y > 0.15 && y < 0.25 || y > 0.68 && y < 0.8) && words(x, y) ? white : black));
  assert.equal(b.kind, 'little');
  assert.ok(Math.abs(b.top - 0.425) < 0.01 && Math.abs(b.bottom - 0.527) < 0.01);
});

test('a Penguin Classic has a picture above its band', () => {
  const b = P.band(...front((x, y) => y < 0.62 ? [120 + 100 * x, 90, 60 + 80 * y] : y < 0.7 ? white : black));
  assert.equal(b.kind, 'classic');
  assert.ok(Math.abs(b.top - 0.62) < 0.01);
});

test('other covers have no band', () => {
  assert.equal(P.band(...front(() => black)), null);
  assert.equal(P.band(...front(() => white)), null);
  assert.equal(P.band(...front((x, y) => y > 0.33 && y < 0.66 ? white : [240, 120, 30])), null);   // the old three bands
  assert.equal(P.band(...front((x, y) => y > 0.4 && y < 0.5 && x > 0.2 && x < 0.8 ? white : black)), null);   // a label, not a band
});

test('the bars of an ISBN', () => {
  const b = P.bars('9780141439518');
  assert.equal(b.code.length, 95);
  assert.equal(P.bars('0141439513').digits, '9780141439518');
  assert.equal(P.bars('9780141439519'), null);
  assert.equal(P.bars(''), null);
});

test('a long description ends with a whole sentence', () => {
  assert.equal(P.shorten('En **god** bok. Den er lang, og her kommer mer.', 25), 'En god bok.');
  assert.equal(P.shorten('Kort.', 25), 'Kort.');
});
