// Sold and lost things, maintenance, the shopping list and the insurance.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../app/src/main/assets/web/js/model.js');
const P = require('../app/src/main/assets/web/js/plan.js');

const note = (lines, body) => '---\n' + lines.join('\n') + '\ntags:\n  - Inventarium\n---\n' + (body || '');
const form = it => ({ places: it.places, images: [], receipts: [], value: it.value, date: it.date, body: it.body });
const at = new Date(2026, 11, 27);

test('sold: the fields go out and in, and back again when it is regretted', () => {
  const text = note(['Verdi (kr): 1000']), it = M.item('Sykkel.md', text);
  const sold = M.item('Sykkel.md', M.noteText(it, Object.assign(form(it), { goneHow: 'Solgt', goneDate: '2026-12-01', goneTo: 'Kari', goneSum: 0 })));
  assert.equal(M.isGone(sold), true);
  assert.equal(sold.goneSum, 0);
  assert.match(M.goneText(sold), /^Solgt 1\. desember 2026 til Kari for 0/);
  const back = M.item('Sykkel.md', M.noteText(sold, Object.assign(form(sold), { goneHow: null, goneDate: null, goneTo: null, goneSum: null })));
  assert.equal(M.isGone(back), false);
  assert.equal(M.item('A.md', note(['Avhendet: solgt'])).goneHow, 'Solgt');
  assert.equal(M.item('A.md', note(['Avhendet dato: 2026-01-01'])).goneHow, 'Avhendet');
});

test('maintenance, documents and insurance are written and read', () => {
  const it = M.item('Maskin.md', note(['Verdi (kr): 1']));
  const line = P.careLine({ what: 'Avkalke', every: 3, unit: 'måned', last: '2026-10-01' });
  assert.equal(line, 'Avkalke, hver 3. måned, sist 2026-10-01');
  const now = M.item('Maskin.md', M.noteText(it, Object.assign(form(it), { care: [line], docs: ['Bruksanvisning.pdf'], insured: 'Polise 1' })));
  assert.deepEqual([now.care, now.docs.map(d => d.link), now.insured], [[line], ['Bruksanvisning.pdf'], 'Polise 1']);
  assert.equal(M.item('X.md', note(['Egen forsikring: false'])).insured, '');
});

test('lines of maintenance: every way of saying how often', () => {
  assert.deepEqual(P.parseCare('Bytte filter, hver måned'), { what: 'Bytte filter', every: 1, unit: 'måned', last: null });
  assert.deepEqual(P.parseCare('Service hvert 2. år, sist 2025-05-05'), { what: 'Service', every: 2, unit: 'år', last: '2025-05-05' });
  assert.equal(P.parseCare('Smøre av og til'), null);
  assert.equal(P.parseCare('Smøre hver 0. uke'), null);
  for (const c of [{ what: 'A, og B', every: 1, unit: 'år', last: null }, { what: 'C', every: 2, unit: 'uke', last: '2026-01-01' }]) assert.deepEqual(P.parseCare(P.careLine(c)), c);
});

test('the next time stays inside the month', () => {
  const next = (every, unit, last) => P.careNext({ every, unit, last });
  assert.equal(next(1, 'måned', '2026-01-31'), '2026-02-28');
  assert.equal(next(1, 'år', '2024-02-29'), '2025-02-28');
  assert.equal(next(3, 'måned', '2026-11-15'), '2027-02-15');
  assert.equal(next(2, 'uke', '2026-12-25'), '2027-01-08');
  assert.equal(next(1, 'dag', null), null);
  const due = P.careDue([{ name: 'A', care: ['X, hver uke, sist 2026-12-01'] }, { name: 'B', care: ['Y, hver uke, sist 2026-12-24', 'Z, hvert år, sist 2026-12-24'] }], 7, at);
  assert.deepEqual(due.map(d => [d.item.name, d.care.what, d.days]), [['A', 'X', -19], ['B', 'Y', 4]]);
});

test('running low', () => {
  const low = o => P.isLow(o);
  assert.deepEqual([{ count: 2, minCount: 2 }, { count: 3, minCount: 2 }, { count: 2 }, { count: 1, minCount: 0 }, { count: 1, minCount: 0, usedUp: '2026-01-01' }, { count: 1, minCount: 2, goneHow: 'Solgt' }].map(low), [true, false, false, false, true, false]);
});

test('the shopping list keeps everything else in the note', () => {
  let t = P.addTo('', '[[AA-batterier]]');
  t = P.addTo(t + 'Husk pose\n', 'Melk');
  assert.equal(t, '# Handleliste\n\n- [ ] [[AA-batterier]]\nHusk pose\n- [ ] Melk\n');
  const [a, m] = P.listOf(t);
  assert.deepEqual([a.link, m.link, m.text], ['AA-batterier', null, 'Melk']);
  const done = P.setDone(t, m, true);
  assert.equal(P.listOf(done)[1].done, true);
  assert.equal(P.clearDone(done), '# Handleliste\n\n- [ ] [[AA-batterier]]\nHusk pose\n');
  assert.equal(P.removeFrom(t, a), '# Handleliste\n\nHusk pose\n- [ ] Melk\n');
  assert.throws(() => P.removeFrom('# noe helt annet', a));
  assert.equal(P.renameIn(t, 'aa-batterier', 'Batterier'), t.replace('AA-batterier', 'Batterier'));
});

test('buying more: count, value and the oldest date', () => {
  assert.deepEqual(P.bought({ count: 2, value: 20, bestBefore: '2027-01-01' }, 4, null, '2028-01-01'), { count: 6, usedUp: null, value: 60, bestBefore: '2027-01-01' });
  assert.deepEqual(P.bought({ count: 2, value: 20, bestBefore: null }, 4, 50, null), { count: 6, usedUp: null, value: 70, bestBefore: null });
  assert.deepEqual(P.bought({ count: 1, value: 10, usedUp: '2026-01-01', bestBefore: '2026-01-01' }, 3, null, '2028-01-01'), { count: 3, usedUp: null, value: 30, bestBefore: '2028-01-01' });
  // all eight used in one press: the price is for the eight
  assert.equal(P.bought({ count: 8, value: 80, usedUp: '2026-01-01' }, 2, null, null).value, 20);
  assert.equal(P.bought({ count: null, value: null }, 1, null, null).value, null);
});

test('insurance: what it costs to buy again, own insurance kept out, things over the limit', () => {
  const x = (name, o) => Object.assign({ name, how: '', newPrice: null, value: null, insured: '' }, o);
  const c = P.coverage([x('Ny', { value: 1000 }), x('Brukt', { how: 'brukt', value: 500, newPrice: 3000 }), x('Ring', { value: 90000 }), x('Maleri', { value: 50000, insured: 'Ja' }), x('Ukjent')], { sum: 100000, limit: 40000 });
  assert.deepEqual([c.need, c.own, c.left, c.above.map(i => i.name), c.unknown.map(i => i.name)], [94000, 50000, 6000, ['Ring'], ['Ukjent']]);
  assert.equal(P.coverage([], {}).left, null);
});
