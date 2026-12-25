const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../app/src/main/assets/web/js/suggest.js');

// spaces in amounts may be of the kind that does not break
const line = r => [r.label, r.from, r.to].map(v => v.replace(/[\u00a0\u202f]/g, ' '));
const draft = () => ({ name: 'Lampe', value: '1200', date: '', places: ['Stua'], category: '', warranty: '', barcode: '', serials: '', imeis: '', collection: '', how: '', newPrice: '', seller: '', giver: '', lapp: '', body: 'Fin lampe\n' });
const it = { path: 'E/Lampe/Lampe.md', lentTo: 'Ola', lentDate: '2026-01-02', lentDue: null };
const x = { it, book: false, find: p => p };

test('every field the assistants have can be shown and saved', () => {
  const kt = fs.readFileSync(path.join(__dirname, '../app/src/main/java/no/kianosh/inventarium/Assistant.kt'), 'utf8');
  const keys = [...kt.matchAll(/Field\("([a-z_]+)", T\./g)].map(m => m[1]);
  assert.ok(keys.length > 20);
  assert.deepEqual(keys.sort(), Object.keys(G.FIELDS).sort());
});

test('changes go into the draft, and only real changes are listed', () => {
  const D = draft();
  const rows = G.apply(D, { fields: { value: 1341.88, category: 'Belysning', places: ['Stua'], acquired: '2025-10-17', how: 'used', note: 'Pæren er byttet' } }, x);
  assert.equal(D.value, '1341,88'); assert.equal(D.how, 'brukt'); assert.equal(D.body, 'Fin lampe\n\nPæren er byttet');
  assert.deepEqual(rows.map(line), [
    ['Anskaffet som', 'Kjøpt ny', 'Kjøpt brukt'], ['Verdi', '1 200 kr', '1 341,88 kr'], ['Anskaffet', '', '17. oktober 2025'], ['Kategori', '', 'Belysning'], ['Notat, lagt til', '', 'Pæren er byttet']]);
});

test('null empties a field, and a loan keeps what is not mentioned', () => {
  const D = draft();
  assert.deepEqual(G.apply(D, { fields: { value: null, lent_due: '2026-03-01' } }, x).map(line), [['Verdi', '1 200 kr', ''], ['Tilbake innen', '', '1. mars 2026']]);
  assert.equal(D.value, '');
  assert.deepEqual(D.loan, { lentTo: 'Ola', lentDate: '2026-01-02', lentDue: '2026-03-01' });
});

test('a new book shows only what is filled in', () => {
  const D = { title: '', authors: '', year: '', read: false, body: '' };
  const rows = G.apply(D, { fields: { name: 'Momo', authors: ['Michael Ende'], read: false, year: '1973' } }, { it: null, book: true, find: p => p });
  assert.equal(D.title, 'Momo');
  assert.deepEqual(rows.map(r => r.label), ['Navn', 'Forfatter', 'Utgitt']);
});

test('a thing that has moved since is found by its file name', () => {
  const m = new Map([['E/Lampe/Lampe.md', it], ['E/A/Stol.md', { path: 'E/A/Stol.md' }], ['E/B/Stol.md', { path: 'E/B/Stol.md' }]]);
  assert.equal(G.find(m, 'E/Lampe.md'), it);
  assert.equal(G.find(m, 'E/Stol.md'), null);
  assert.equal(G.find(m, 'E/Borte.md'), null);
});

test('an occasion goes into the draft as name and year', () => {
  const D = draft();
  const rows = G.apply(D, { fields: { how: 'gift', occasion: 'julen 2026' } }, x);
  assert.equal(D.occasion, 'Jul'); assert.equal(D.occasionYear, '2026');
  assert.deepEqual(rows.map(line).pop(), ['Anledning', '', 'Jul 2026']);
  G.apply(D, { fields: { occasion: null } }, x);
  assert.equal(D.occasion, ''); assert.equal(D.occasionYear, '');
});
