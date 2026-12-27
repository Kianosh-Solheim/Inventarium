// LOfavør Innboforsikring: kinds of things, limits, deductibles and the deduction for age.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../app/src/main/assets/web/js/policy.js');

const at = new Date(2026, 11, 27), later = new Date(2027, 0, 1);
const x = (name, category, o) => Object.assign({ name, category, how: '', newPrice: null, value: null, insured: '', date: null, path: name }, o);
const S = 'lofavor-student';

test('the kind of thing, from its name and category', () => {
  const g = (n, c) => L.groupOf(x(n, c || ''));
  assert.deepEqual(['Terrengsykkel', 'El-sykkel', 'Sykkelhjelm', 'Motorsykkel', 'Elsparkesykkel', 'Bilde', 'Bil'].map(n => g(n)), ['bike', 'bike', 'other', 'vehicle', 'vehicle', 'other', 'vehicle']);
  assert.deepEqual(['iPhone 15', 'iPad Air', 'Mobildeksel', 'Galaxy S24', 'USB-lader'].map(n => g(n, 'Mobil og nettbrett')), ['phone', 'electronics', 'electronics', 'phone', 'electronics']);
  assert.deepEqual([g('Solbriller'), g('Ring', 'Smykker og klokker'), g('TV', 'Lyd og bilde'), g('Palmer', 'Vin og brennevin'), g('Stol', 'Møbler')], ['glasses', 'jewellery', 'appliance', 'wine', 'other']);
});

test('students pay no deductible, except for phones, and nothing is paid under 3 000 kr', () => {
  const pc = x('PC', 'Data og tilbehør', { value: 10000, date: '2026-06-01' });
  assert.equal(L.forThing(pc, S, at).payout, 10000);
  assert.equal(L.forThing(pc, 'lofavor', at).payout, 7000);
  assert.equal(L.forThing(x('iPhone', 'Mobil og nettbrett', { value: 10000, date: '2026-06-01' }), S, at).payout, 8000);
  const small = L.forThing(x('Lampe', 'Belysning', { value: 900 }), S, at);
  assert.deepEqual([small.small, small.payout], [true, 0]);
  assert.equal(L.forThing(pc, 'noe annet', at), null);
});

test('the deduction for age counts each year begun after the free ones, at most 80 %', () => {
  const p = (g, d) => L.agePercent(g, d, at);
  assert.deepEqual([p('electronics', '2025-12-27'), p('electronics', '2025-12-26'), p('phone', '2023-12-27'), p('appliance', '2021-12-27'), p('bike', '2000-01-01'), p('other', '2000-01-01'), p('phone', null)], [0, 10, 40, 0, 80, null, null]);
  // no date, so nothing is said about what is paid
  assert.equal(L.forThing(x('PC', 'Elektronikk', { value: 10000 }), S, at).payout, null);
});

test('used things and art are paid at what they are worth used', () => {
  const r = L.forThing(x('Sofa', 'Møbler', { how: 'brukt', value: 4000, newPrice: 20000 }), S, at);
  assert.deepEqual([r.resale, r.cost, r.payout], [true, 20000, 4000]);
});

test('limits: bikes go up in 2027, wine counts together, own insurance is kept out', () => {
  const bike = x('Sykkel', '', { value: 45000, date: '2026-05-01' });
  assert.deepEqual([L.forThing(bike, S, at).over, L.forThing(bike, S, later).over], [true, false]);
  assert.equal(L.forThing(bike, S, at).payout, 40000);
  const list = [bike, x('A', 'Vin og brennevin', { value: 300000 }), x('B', 'Vin og brennevin', { value: 300000 }), x('Ring', 'Smykker og klokker', { value: 900000, insured: 'Ja' }), x('Moped', '', { value: 9000 })];
  const o = L.overview(list, S, at);
  assert.deepEqual(o.rows.map(r => [r.id, r.over]), [['bike', true], ['wine', true], ['vehicle', false]]);
  assert.deepEqual([o.above.map(i => i.name), o.uncovered.map(i => i.name)], [['Sykkel'], ['Moped']]);
});

test('the terms shown differ for students and other members', () => {
  const first = k => L.terms(k, at)[0][1].map(r => r.join(': '));
  assert.ok(first(S).includes('Vanlig skade: 0 kr'));
  assert.ok(first('lofavor').includes('Vanlig skade: 3 000 kr'));
});
