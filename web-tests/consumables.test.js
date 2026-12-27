// Things that are used up, and the wine guide.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../app/src/main/assets/web/js/model.js');
const W = require('../app/src/main/assets/web/js/wine.js');

const note = (lines, body) => '---\n' + lines.join('\n') + '\ntags:\n  - Inventarium\n---\n' + (body || '');
const form = it => ({ places: it.places, images: [], receipts: [], value: it.value, date: it.date, body: it.body });
const at = new Date(2026, 11, 27);

test('reads the fields and writes one without touching the others', () => {
  const it = M.item('Vin.md', note(['Kategori: Vin og brennevin', 'Verdi (kr): 600', 'Antall: 6', 'Årgang: 2015', 'Drikkes fra: 2021', 'Drikkes til: 2030', 'Passer til: Lam, vilt']));
  assert.deepEqual([it.count, it.vintage, it.drinkFrom, it.drinkTo, it.food], [6, 2015, 2021, 2030, 'Lam, vilt']);
  const again = M.item('Vin.md', M.noteText(it, Object.assign(form(it), M.useOne(it, '2026-12-27'))));
  assert.deepEqual([again.count, again.value, again.vintage, again.food], [5, 500, 2015, 'Lam, vilt']);
});

test('a note without the fields stays byte for byte the same', () => {
  const text = note(['Plassering:', '  - Stue', 'Verdi (kr): 100', 'Anskaffelse: 2025-01-02']);
  const it = M.item('Stol.md', text);
  assert.equal(M.isConsumable(it), false);
  assert.equal(M.noteText(it, Object.assign(form(it), Object.fromEntries(M.USE_KEYS.map(k => [k, null])))), text);
});

test('the last one marks it as used up and keeps the price', () => {
  assert.deepEqual(M.useOne({ count: 1, value: 80 }, '2026-12-27'), { usedUp: '2026-12-27' });
  assert.deepEqual(M.useOne({ count: null, value: 80 }, '2026-12-27'), { usedUp: '2026-12-27' });
  assert.deepEqual(M.useOne({ count: 3, value: null }, '2026-12-27'), { count: 2, value: null });
  assert.deepEqual(M.useOne({ count: 3, value: 100 }, '2026-12-27'), { count: 2, value: 66.67 });
});

test('no loss of value and no warranty by itself, also for categories people write themselves', () => {
  for (const c of ['Mat og drikke', 'Vin og brennevin', 'Forbruksvarer', 'Vin', 'øl', 'Batterier']) {
    assert.equal(M.rateOf({ category: c }), 0, c);
    assert.equal(M.autoWarranty({ category: c, date: '2026-12-25', how: '' }), null, c);
    assert.equal(M.isConsumable({ category: c }), true, c);
  }
  assert.equal(M.rateOf({ category: 'Vin' }, { Vin: 5 }), 5);
  assert.equal(M.isConsumable({ category: 'Vinterdekk' }), false);
  assert.notEqual(M.autoWarranty({ category: 'Elektronikk', date: '2026-12-25', how: '' }), null);
});

test('what to use soon: passed, near, and bottles in their last year', () => {
  const x = (name, o) => Object.assign({ name }, o);
  const list = [x('Melk', { bestBefore: '2026-12-30' }), x('Ris', { bestBefore: '2028-01-01' }), x('Ost', { bestBefore: '2026-12-01' }), x('A', { drinkTo: 2026 }), x('B', { drinkTo: 2020 }), x('C', { drinkFrom: 2020, drinkTo: 2035 }), x('D', { bestBefore: '2026-12-01', usedUp: '2026-11-20' })];
  assert.deepEqual(M.useSoon(list, 14, at).map(u => u.item.name), ['B', 'Ost', 'Melk', 'A']);
  assert.deepEqual([{ drinkFrom: 2030 }, { drinkTo: 2026 }, { drinkTo: 2020 }, { drinkFrom: 2020, drinkTo: 2035 }, {}].map(i => M.drinkState(i, at)), ['wait', 'last', 'past', 'ready', null]);
});

test('the guide knows the kind from the type or the name', () => {
  const kind = (name, type, text) => (W.guide({ name, type, text }) || {}).kind;
  assert.equal(kind('Château Palmer 2007', 'Rødvin, Margaux, Bordeaux'), 'Bordeaux, klassifisert slott');
  assert.equal(kind('Slottet 2018', 'Bordeaux'), 'Bordeaux');
  assert.equal(kind('Et navn', 'Rosé'), 'Rosévin');
  assert.equal(kind('Et navn', 'Øl'), 'Øl');
  assert.equal(kind('Viña Eksempel Reserva 2016', 'Rødvin, Rioja'), 'Rioja eller Ribera, reserva');
  assert.equal(kind('Viña Eksempel Gran Reserva 2010', 'Rioja'), 'Rioja, gran reserva');
  assert.equal(kind('Huset', 'Rødvin', 'Laget av pinot noir'), 'Pinot noir');
  assert.equal(kind('Skrutrekker', ''), undefined);
  assert.equal(kind('Fantastisk grøt', ''), undefined);
});

test('years come from the vintage, or from when it was bought', () => {
  const g = W.guide({ name: 'Eksempel 2015', type: 'Barolo' });
  assert.deepEqual([g.vintage, g.from, g.to], [2015, 2023, 2040]);
  assert.deepEqual([W.guide({ name: 'X', type: 'Chablis premier cru', vintage: 2020 }).from, W.guide({ name: 'X', type: 'Chablis', vintage: 2020 }).from], [2025, 2021]);
  const p = W.guide({ name: 'Prosecco', type: '', bought: '2026-05-01' });
  assert.deepEqual([p.from, p.to], [null, 2028]);
  assert.equal(W.guide({ name: 'Whisky 2001', type: '' }).to, null);
});

test('every kind can be used, and the search links carry only the name and the year', () => {
  for (const k of W.KINDS) { assert.ok(k.name && k.re instanceof RegExp); if (k.years) assert.ok(k.years[0] < k.years[1], k.name); }
  const l = Object.fromEntries(W.links({ name: 'Château Test 2010', vintage: null }));
  assert.equal(l['Wine-Searcher'], 'https://www.wine-searcher.com/find/Ch%C3%A2teau+Test/2010');
  assert.equal(l.Vinmonopolet, 'https://www.vinmonopolet.no/search?q=Ch%C3%A2teau%20Test');
});
