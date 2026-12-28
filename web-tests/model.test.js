// Tests for the page's logic that needs no browser: front matter and the inventory model.
// Run with: node --test web-tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const FM = require('../app/src/main/assets/web/js/frontmatter.js');
const M = require('../app/src/main/assets/web/js/model.js');

const SONY = `---
Plassering:
  - Fantoft
Photo: "[[Sony WH-1000XM6.jpeg]]"
Verdi (kr): 5490
Anskaffelse: 2025-10-17
Kvittering/Bankutskrift: "[[Kvittering for Sony.pdf]]"
tags:
  - Inventarium
---
![[Kvittering for Sony.pdf]]`;

test('reads the properties Obsidian writes', () => {
  const p = FM.props(FM.parse(SONY));
  assert.deepEqual(p.Plassering, ['Fantoft']);
  assert.equal(p.Photo, '[[Sony WH-1000XM6.jpeg]]');
  assert.equal(p['Verdi (kr)'], 5490);
  assert.equal(p.Anskaffelse, '2025-10-17');
  assert.equal(p['Kvittering/Bankutskrift'], '[[Kvittering for Sony.pdf]]');
  assert.deepEqual(p.tags, ['Inventarium']);
});

test('writing back without changes keeps the note byte for byte', () => {
  const doc = FM.parse(SONY);
  assert.equal(FM.stringify(doc, {}), SONY);
  assert.equal(FM.stringify(doc, { 'Verdi (kr)': 5490, Plassering: ['Fantoft'] }), SONY);
});

test('a changed key is rewritten, the rest keeps its lines', () => {
  const doc = FM.parse(SONY);
  const out = FM.stringify(doc, { 'Verdi (kr)': 4990.5, Ukjent: undefined, Bilder: ['[[a.jpg]]', '[[b.jpg]]'] });
  assert.match(out, /Verdi \(kr\): 4990\.5\n/);
  assert.match(out, /Photo: "\[\[Sony WH-1000XM6\.jpeg\]\]"/);
  assert.match(out, /Bilder:\n  - "\[\[a\.jpg\]\]"\n  - "\[\[b\.jpg\]\]"\n---/);
  const back = FM.props(FM.parse(out));
  assert.deepEqual(back.Bilder, ['[[a.jpg]]', '[[b.jpg]]']);
});

test('unknown keys and odd lines survive an edit', () => {
  const src = '---\ncssclasses:\n  - wide\nNote: "a: b"\nVerdi (kr): 1\ntags: [Inventarium, Annet]\n---\nTekst';
  const out = FM.stringify(FM.parse(src), { 'Verdi (kr)': 2 });
  assert.equal(out, src.replace('Verdi (kr): 1', 'Verdi (kr): 2'));
  assert.deepEqual(FM.props(FM.parse(src)).tags, ['Inventarium', 'Annet']);
});

test('a note without front matter gets one', () => {
  const out = FM.stringify(FM.parse('Bare tekst'), { tags: ['Inventarium'] });
  assert.equal(out, '---\ntags:\n  - Inventarium\n---\nBare tekst');
});

test('links resolve by name anywhere in the vault, as in Obsidian', () => {
  const idx = M.fileIndex(['Inventarium/Filer/Sony WH-1000XM6.jpeg', 'Inventarium/Inventarium - alle eiendeler/Sony.md', 'Inventarium/Inventarium - alle eiendeler/Byste.png']);
  assert.equal(idx.resolve('[[Sony WH-1000XM6.jpeg]]'), 'Inventarium/Filer/Sony WH-1000XM6.jpeg');
  assert.equal(idx.resolve('Byste.png'), 'Inventarium/Inventarium - alle eiendeler/Byste.png');
  assert.equal(idx.resolve('[[Sony]]'), 'Inventarium/Inventarium - alle eiendeler/Sony.md');
  assert.equal(idx.resolve('[[Mangler.pdf]]'), null);
  assert.equal(M.linkTarget('![[Bilde.png|200]]'), 'Bilde.png');
});

test('an item has its value, places, pictures and receipt', () => {
  const idx = M.fileIndex(['Inventarium/Filer/Sony WH-1000XM6.jpeg', 'Inventarium/Inventarium - alle eiendeler/Sony WH-1000XM6.md']);
  const it = M.item('Inventarium/Inventarium - alle eiendeler/Sony WH-1000XM6.md', SONY, idx);
  assert.equal(it.name, 'Sony WH-1000XM6');
  assert.equal(it.value, 5490);
  assert.equal(it.date, '2025-10-17');
  assert.deepEqual(it.places, ['Fantoft']);
  assert.equal(it.images[0].path, 'Inventarium/Filer/Sony WH-1000XM6.jpeg');
  assert.equal(it.receipts[0].path, null);
  assert.equal(M.item('x.md', '---\ntags:\n  - Annet\n---\n', idx), null);
});

test('the gallery is written as Bilder, with the first picture as Photo', () => {
  const idx = M.fileIndex([]);
  const it = M.item('I/Sony.md', SONY, idx);
  const out = M.noteText(it, { places: ['Fantoft', 'Lesesalen'], images: ['Sony WH-1000XM6.jpeg', 'Sony 2.jpg'], value: 5490, date: '2025-10-17', receipts: ['Kvittering for Sony.pdf'], body: it.body });
  const p = FM.props(FM.parse(out));
  assert.equal(p.Photo, '[[Sony WH-1000XM6.jpeg]]');
  assert.deepEqual(p.Bilder, ['[[Sony WH-1000XM6.jpeg]]', '[[Sony 2.jpg]]']);
  assert.deepEqual(p.Plassering, ['Fantoft', 'Lesesalen']);
  assert.match(out, /Photo: "\[\[Sony WH-1000XM6\.jpeg\]\]"\nVerdi/);
  const fresh = M.noteText(null, { places: [], images: [], value: null, date: null, receipts: [], body: 'Hei' });
  assert.equal(fresh, '---\ntags:\n  - Inventarium\n---\nHei');
});

test('kroner and dates in Norwegian', () => {
  assert.equal(M.kr(16990), '16 990 kr');
  assert.equal(M.kr(1341.88), '1 341,88 kr');
  assert.equal(M.kr(64232.82), '64 232,82 kr');
  assert.equal(M.dateLong('2025-10-17'), '17. oktober 2025');
  assert.equal(M.dateShort('2025-10-17'), '17.10.2025');
  assert.equal(M.stamp(new Date(2026, 11, 8, 14, 12)), '8. desember 2026 kl. 14.12');
  assert.equal(M.num('1 341,88'), 1341.88);
});

test('file names are safe and never taken', () => {
  assert.equal(M.safeName('Hylle: eik/bjørk [2]'), 'Hylle eik bjørk 2');
  const taken = new Set(['F/Sony.jpg', 'F/Sony 2.jpg']);
  assert.equal(M.freePath('F', 'Sony.jpg', p => taken.has(p)), 'F/Sony 3.jpg');
});

test('value today falls by the category rate, never below 10 %', () => {
  const at = new Date(2026, 11, 8);
  const it = { value: 1000, date: '2024-12-08', category: 'Elektronikk' };
  assert.ok(Math.abs(M.valueAt(it, {}, at) - 640) < 2);
  assert.equal(Math.round(M.valueAt({ value: 1000, date: '1990-01-01', category: 'Elektronikk' }, {}, at)), 100);
  assert.equal(M.valueAt({ value: 1000, date: '2010-01-01', category: 'Kunst og samleobjekter' }, {}, at), 1000);
  assert.equal(M.valueAt({ value: 500, date: null }, {}, at), 500);
  assert.ok(Math.abs(M.valueAt(it, { Elektronikk: 50 }, at) - 250) < 2);
});

test('warranty: days left, soon list and +2 years', () => {
  const at = new Date(2026, 11, 8);
  const a = { name: 'A', warranty: '2026-12-20' }, b = { name: 'B', warranty: '2027-06-01' }, c = { name: 'C', warranty: '2026-01-01' };
  assert.equal(M.warrantyDays(a, at), 12);
  assert.deepEqual(M.warrantySoon([b, a, c], 60, at).map(x => x.item.name), ['A']);
  assert.equal(M.addYears('2025-10-17', 2), '2027-10-17');
});

test('new fields are read and written without touching the rest', () => {
  const src = '---\nPlassering:\n  - Fantoft\nVerdi (kr): 100\ntags:\n  - Inventarium\n---\nTekst\n';
  const it = M.item('Inventarium/Lampe.md', src, M.fileIndex([]));
  assert.equal(it.category, '');
  const out = M.noteText(it, { places: ['Fantoft'], images: [], value: 100, date: null, receipts: [], body: it.body, category: 'Belysning', warranty: '2027-01-01', barcode: '7038010009457' });
  const back = M.item('Inventarium/Lampe.md', out, M.fileIndex([]));
  assert.equal(back.category, 'Belysning');
  assert.equal(back.warranty, '2027-01-01');
  assert.equal(back.barcode, '7038010009457');
  assert.ok(out.includes('Plassering:\n  - Fantoft'));
});

test('timeline sums purchases month by month', () => {
  const items = [{ value: 100, date: '2026-01-15', category: 'Kunst og samleobjekter' }, { value: 50, date: '2026-03-02', category: 'Kunst og samleobjekter' }];
  const t = M.timeline(items, {}, new Date(2026, 3, 10));
  assert.equal(t[0].bought, 100);
  assert.equal(t[t.length - 1].bought, 150);
  assert.equal(t[t.length - 1].estimated, 150);
  assert.equal(M.qrPath(M.qrText({ name: 'A b', path: 'Inventarium/A b.md' })), 'A b');
});

test('books: read from notes, kept out of items, written back', () => {
  const idx = M.fileIndex(['Inventarium/Eiendeler/Dickens.md']);
  const src = '---\nForfatter:\n  - Charles Dickens\nUtgitt: 1838\nLest: ja\nSamling: "[[Dickens]]"\ntags:\n  - Bok\n---\n';
  assert.equal(M.item('Inventarium/Bøker/Dickens/Oliver Twist.md', src, idx), null);
  const b = M.book('Inventarium/Bøker/Dickens/Oliver Twist.md', src, idx);
  assert.equal(b.collection, 'Inventarium/Eiendeler/Dickens.md');
  assert.equal(b.read, true);
  assert.deepEqual(b.authors, ['Charles Dickens']);
  const out = M.bookText(b, { authors: ['Charles Dickens'], year: '1838', isbn: '', read: false, readDate: '', collection: 'Dickens', images: [], value: null, date: '', places: [], body: '' });
  assert.ok(out.includes('Forfatter:\n  - Charles Dickens'));
  assert.ok(out.includes('Lest: false'));
  assert.equal(M.notePath(M.booksIn('Inventarium/Bøker', 'Dickens'), 'Oliver Twist'), 'Inventarium/Bøker/Dickens/Oliver Twist/Oliver Twist.md');
  const loose = { collection: null, value: 199 }, inCol = { collection: 'x', value: 50 };
  assert.equal(M.total(M.counted([{ value: 1000 }], [loose, inCol])), 1199);
  assert.equal(M.isbn13('82-03-19353-7'), '9788203193538');
});

test('Følger med meg: a fixed place only on things you take with you', () => {
  const idx = M.fileIndex(['Inventarium/PC.md']);
  const plain = M.item('Inventarium/PC.md', SONY, idx);
  assert.equal(plain.carry, false);
  assert.equal(M.placeText(plain), 'Fantoft');

  const form = { places: ['Fantoft'], images: [], value: 20000, date: null, receipts: [], body: '', carry: true, home: 'Lesesalen' };
  const text = M.noteText(plain, form);
  assert.match(text, /Følger med meg: true/);
  assert.match(text, /Fast plass: Lesesalen/);
  const pc = M.item('Inventarium/PC.md', text, idx);
  assert.equal(pc.carry, true);
  assert.equal(pc.home, 'Lesesalen');
  assert.deepEqual(pc.places, ['Lesesalen', 'Fantoft']);
  assert.equal(M.placeText(pc), 'Lesesalen, Fantoft, følger med meg');
  assert.ok(M.matches(pc, 'med meg'));

  const off = M.item('Inventarium/PC.md', M.noteText(pc, Object.assign({}, form, { places: pc.places, carry: false })), idx);
  assert.equal(off.carry, false);
  assert.equal(off.home, '');
  assert.doesNotMatch(off.doc.raw || M.noteText(off, Object.assign({}, form, { places: off.places, carry: false })), /Fast plass|Følger med meg/);
});

test('collections of things: parts link to their collection, and nothing is counted twice', () => {
  const idx = M.fileIndex(['Inventarium/Eiendeler/Maleri.md', 'Inventarium/Eiendeler/Maleri/Ramme.md', 'Inventarium/Eiendeler/Maleri/Lerret.md']);
  const part = M.item('Inventarium/Eiendeler/Maleri/Ramme.md', '---\nVerdi (kr): 800\nSamling: "[[Maleri]]"\ntags:\n  - Inventarium\n---\n', idx);
  assert.equal(part.collection, 'Inventarium/Eiendeler/Maleri.md');
  assert.equal(part.collectionLink, 'Maleri');
  const canvas = { path: 'Inventarium/Eiendeler/Maleri/Lerret.md', collection: part.collection, value: 1200 };
  const col = { path: 'Inventarium/Eiendeler/Maleri.md', collection: null, value: null };
  // No price on the collection: it is worth what its parts add up to, and the parts count.
  assert.equal(M.groupValue(col, [part, canvas]), 2000);
  assert.equal(M.total(M.counted([col, part, canvas])), 2000);
  // A price of its own covers the parts.
  const priced = Object.assign({}, col, { value: 2500 });
  assert.equal(M.groupValue(priced, [part, canvas]), 2500);
  assert.equal(M.total(M.counted([priced, part, canvas])), 2500);
  assert.equal(M.total(M.counted([part], [], [priced, part, canvas])), 0);
  assert.equal(M.groupValue(col, []), null);
  // Written back with the link, and the link taken away again.
  const out = M.noteText(part, { places: [], images: [], value: 800, date: null, receipts: [], body: '', collection: 'Maleri' });
  assert.ok(out.includes('Samling: "[[Maleri]]"'));
  assert.ok(!M.noteText(part, { places: [], images: [], value: 800, date: null, receipts: [], body: '', collection: '' }).includes('[[Maleri]]'));
  // a collection's parts are in its folder, whether or not its own note has moved in there yet
  for (const c of ['Inventarium/Eiendeler/Maleri.md', 'Inventarium/Eiendeler/Maleri/Maleri.md']) assert.equal(M.notePath(M.partsFolder(c), 'Ramme'), 'Inventarium/Eiendeler/Maleri/Ramme/Ramme.md');
  // A note that links to itself is no part.
  assert.equal(M.item('Inventarium/Eiendeler/Maleri.md', '---\nSamling: "[[Maleri]]"\ntags:\n  - Inventarium\n---\n', idx).collection, null);
});

// ------------------------------------------------------------------ bought used, gifts, the note card

test('an item bought used keeps price paid, price new, seller and both kinds of receipt', () => {
  const idx = M.fileIndex(['I/Kamera.md', 'Filer/Finn.pdf', 'Filer/Original.pdf']);
  const text = M.noteText(null, { places: [], images: [], value: 3000, date: '2026-05-01', receipts: ['Finn.pdf'], body: '',
    how: 'brukt', newPrice: 8990, seller: 'Finn.no: Ola', originals: ['Original.pdf'], giver: 'ignorert', lapp: '' });
  assert.match(text, /Anskaffet som: Brukt\n/);
  assert.match(text, /Nypris \(kr\): 8990\n/);
  assert.match(text, /Kjøpt fra: "Finn.no: Ola"\n/);
  assert.match(text, /Original kvittering: "\[\[Original.pdf\]\]"\n/);
  assert.doesNotMatch(text, /Gave fra/);
  const it = M.item('I/Kamera.md', text, idx);
  assert.equal(it.how, 'brukt');
  assert.equal(it.value, 3000);
  assert.equal(it.newPrice, 8990);
  assert.equal(it.seller, 'Finn.no: Ola');
  assert.deepEqual(it.receipts.map(r => r.path), ['Filer/Finn.pdf']);
  assert.deepEqual(it.originals.map(r => r.path), ['Filer/Original.pdf']);
  assert.equal(M.saved(it), 5990);
});

test('a gift keeps who gave it and a note card over several lines', () => {
  const text = M.noteText(null, { places: [], images: [], value: 500, date: null, receipts: [], body: '',
    how: 'gave', newPrice: null, seller: 'ignorert', originals: ['x.pdf'], giver: 'Mormor', lapp: 'God jul!\nKlem: mormor' });
  assert.match(text, /Anskaffet som: Gave\n/);
  assert.match(text, /Gave fra: Mormor\n/);
  assert.doesNotMatch(text, /Kjøpt fra|Original kvittering|Nypris/);
  const it = M.item('I/Skjerf.md', text, null);
  assert.equal(it.how, 'gave');
  assert.equal(it.giver, 'Mormor');
  assert.equal(it.lapp, 'God jul!\nKlem: mormor');
  assert.ok(M.matches(it, 'gave mormor'));
});

test('changing back to bought new removes the marks, and forms without the fields leave them alone', () => {
  const used = M.noteText(null, { places: [], images: [], value: 100, date: null, receipts: [], body: '', how: 'brukt', newPrice: 200, seller: 'Finn', originals: [], giver: '', lapp: 'Lapp' });
  const it = M.item('I/A.md', used, null);
  const untouched = M.noteText(it, { places: [], images: [], value: 100, date: null, receipts: [], body: '' });
  assert.match(untouched, /Anskaffet som: Brukt/);
  assert.match(untouched, /Lapp: Lapp/);
  const back = M.noteText(it, { places: [], images: [], value: 100, date: null, receipts: [], body: '', how: '', newPrice: 200, seller: 'Finn', originals: [], giver: '', lapp: 'Lapp' });
  assert.doesNotMatch(back, /Anskaffet som|Nypris|Kjøpt fra/);
  assert.match(back, /Lapp: Lapp/);
  assert.equal(M.item('I/A.md', back, null).how, '');
});

test('books carry the same marks and their own receipts', () => {
  const text = M.bookText(null, { authors: ['A'], year: '', isbn: '', read: false, readDate: '', collection: '', images: [], value: 80, date: '', places: [], body: '',
    receipts: ['Finn bok.png'], how: 'brukt', newPrice: 399, seller: 'Finn', originals: [], giver: '', lapp: '' });
  const b = M.book('Bøker/B.md', text, null);
  assert.equal(b.how, 'brukt');
  assert.equal(b.newPrice, 399);
  assert.deepEqual(b.receipts.map(r => r.link), ['Finn bok.png']);
  assert.equal(M.howOf('gift'), 'gave');
  assert.equal(M.howOf('Ny'), '');
});

test('Betalt (kr) and Originalpris are written from a receipt and survive an edit', () => {
  const out = M.noteText(null, { places: ['Fantoft'], images: [], value: 4490, date: '2026-01-03', receipts: ['k.pdf'], body: 'Tekst\n', category: '', warranty: null, barcode: '', paid: 0, origPrice: '$71.34' });
  const it = M.item('Inventarium/Klokke.md', out, M.fileIndex([]));
  assert.equal(it.value, 4490);
  assert.equal(it.paid, 0);
  assert.equal(it.origPrice, '$71.34');
  // the item form does not know these fields and leaves them be
  const again = M.item('Inventarium/Klokke.md', M.noteText(it, { places: ['Fantoft'], images: [], value: 4000, date: it.date, receipts: ['k.pdf'], body: it.body, category: 'Elektronikk' }), M.fileIndex([]));
  assert.equal(again.paid, 0);
  assert.equal(again.origPrice, '$71.34');
  // nothing is written when nothing differs
  assert.ok(!M.noteText(null, { places: [], images: [], value: 5, date: null, receipts: [], body: '', paid: null, origPrice: '' }).includes('Betalt'));
});

test('serial numbers, IMEIs and loans are read and written', () => {
  const M = require('../app/src/main/assets/web/js/model.js');
  const text = ['---', 'Verdi (kr): 8990', 'Anskaffelse: 2026-11-02', 'Kategori: Mobil og nettbrett', 'IMEI:', '  - "490154203237518"', '  - "352099001761481"', 'Serienummer: NP12A00X9931', 'tags:', '  - Inventarium', '---', ''].join('\n');
  const it = M.item('Inv/Telefon.md', text, null);
  assert.deepStrictEqual(it.imeis, ['490154203237518', '352099001761481']);
  assert.deepStrictEqual(it.serials, ['NP12A00X9931']);
  assert.ok(M.matches(it, '352099001761481'));
  assert.ok(M.isImei('490154203237518') && !M.isImei('490154203237519'));
  assert.deepStrictEqual(M.splitCodes('A1, B2\nA1'), ['A1', 'B2']);
  const base = { places: [], images: [], value: 8990, date: '2026-11-02', receipts: [], body: '' };
  const lent = M.noteText(it, Object.assign({}, base, { serials: ['NP12A00X9931'], imeis: it.imeis, lentTo: 'Kari', lentDate: '2026-12-01', lentDue: '2026-12-20' }));
  const back = M.item('Inv/Telefon.md', lent, null);
  assert.strictEqual(back.lentTo, 'Kari');
  assert.strictEqual(back.lentDue, '2026-12-20');
  assert.strictEqual(M.loanDays(back, new Date(2026, 11, 17)), 3);
  const returned = M.noteText(back, Object.assign({}, base, { lentTo: '', serials: [], imeis: back.imeis }));
  assert.ok(!/Utlånt|Tilbake innen|Serienummer/.test(returned));
  assert.ok(/IMEI:/.test(returned));
});

test('complaint period: 5 years for things meant to last, 2 for the rest, none for used things', () => {
  const M = require('../app/src/main/assets/web/js/model.js');
  assert.strictEqual(M.autoWarranty({ date: '2026-11-02', category: 'Mobil og nettbrett', how: '' }), '2031-11-02');
  assert.strictEqual(M.autoWarranty({ date: '2026-11-02', category: 'Klær og sko', how: '' }), '2028-11-02');
  assert.strictEqual(M.autoWarranty({ date: '2026-11-02', category: 'Klær og sko', how: '' }, ['Klær og sko']), '2031-11-02');
  assert.strictEqual(M.autoWarranty({ date: '2026-11-02', category: 'Møbler', how: 'brukt' }), null);
  assert.strictEqual(M.autoWarranty({ date: '2026-11-02', category: 'Møbler', warranty: '2027-01-01' }), null);
  assert.strictEqual(M.autoWarranty({ date: null, category: 'Møbler' }), null);
});

test('history: read from and written back to the note body under "## Historikk"', () => {
  const body = 'Serienummer 123.\n\n## Historikk\n\n- 2025-03-01 – 2025-03-20: På reparasjon hos Elkjøp\n- 17.3.2026 - nå: Lånt ut til Ola\n- 2024: Flyttet\n- Uten dato\n\n## Annet\n\nMer tekst.\n';
  const r = M.splitHistory(body);
  assert.equal(r.notes, 'Serienummer 123.\n\n## Annet\n\nMer tekst.\n');
  assert.deepEqual(r.history, [
    { from: '2025-03-01', to: '2025-03-20', text: 'På reparasjon hos Elkjøp' },
    { from: '2026-03-17', to: M.NOW, text: 'Lånt ut til Ola' },
    { from: '2024', to: '', text: 'Flyttet' },
    { from: '', to: '', text: 'Uten dato' },
  ]);
  const out = M.joinHistory(r.notes, r.history);
  assert.match(out, /## Historikk\n\n- 2024: Flyttet\n- 2025-03-01 – 2025-03-20: På reparasjon hos Elkjøp\n- 2026-03-17 – nå: Lånt ut til Ola\n- Uten dato\n$/);
  assert.deepEqual(M.splitHistory(out).history.map(e => e.text), ['Flyttet', 'På reparasjon hos Elkjøp', 'Lånt ut til Ola', 'Uten dato']);
  assert.equal(M.joinHistory('Bare notater.\n', []), 'Bare notater.\n');
  assert.equal(M.joinHistory('', [{ from: '2026-01-02', to: '', text: 'Service' }]), '## Historikk\n\n- 2026-01-02: Service\n');
  assert.equal(M.historyWhen({ from: '2025-03-01', to: '2025-03-20' }), '1. mars 2025 – 20. mars 2025');
  assert.equal(M.historyWhen({ from: '2026-11-02', to: M.NOW }), 'Fra 2. november 2026, pågår');
  assert.equal(M.historyWhen({ from: '2025-03', to: '' }), 'Mars 2025');
});

test('history: items and books carry it, and saving keeps the front matter', () => {
  const text = '---\nVerdi (kr): 100\ntags:\n  - Inventarium\n---\nNotat.\n\n## Historikk\n\n- 2026-01-01: Service\n';
  const it = M.item('Inventarium/Ting.md', text, null);
  assert.equal(it.notes, 'Notat.\n');
  assert.equal(it.history.length, 1);
  assert.equal(FM.stringify(it.doc, {}, M.joinHistory(it.notes, [...it.history, { from: '2026-02-01', to: M.NOW, text: 'Lånt ut' }])),
    '---\nVerdi (kr): 100\ntags:\n  - Inventarium\n---\nNotat.\n\n## Historikk\n\n- 2026-01-01: Service\n- 2026-02-01 – nå: Lånt ut\n');
  const b = M.book('Bøker/B.md', '---\ntags: [Bok]\n---\n## Historikk\n- 2025-05-05: Lånt ut\n', null);
  assert.equal(b.history[0].text, 'Lånt ut');
  assert.equal(b.notes, '');
});

test('3D files and photos of the sides: read, written, and the wrapping kept only on a gift', () => {
  const idx = M.fileIndex(['Filer/Bok front.jpg', 'Filer/Papir.jpg', 'Filer/Vase.glb']);
  const three = { models: ['Vase.glb'], sides: { front: 'Bok front.jpg', wrap: 'Papir.jpg' } };
  const form = { authors: ['A'], year: '', isbn: '', read: false, readDate: '', collection: '', images: [], value: null, date: '', places: [], body: '', how: 'gave', giver: 'Mormor', three };
  const text = M.bookText(null, form);
  assert.match(text, /3D-modell: "\[\[Vase\.glb\]\]"/);
  const b = M.book('Bøker/Bok.md', text, idx);
  assert.equal(b.three.sides.front.path, 'Filer/Bok front.jpg');
  assert.equal(b.three.sides.wrap.path, 'Filer/Papir.jpg');
  assert.deepEqual(M.threeFiles(b).map(f => f.path), ['Filer/Vase.glb', 'Filer/Bok front.jpg', 'Filer/Papir.jpg']);
  // a quick change that says nothing about 3D leaves it alone
  const quick = Object.assign({}, form, { read: true }); delete quick.three; delete quick.how;
  assert.match(M.bookText(b, quick), /3D innpakning: "\[\[Papir\.jpg\]\]"/);
  // no longer a gift: the wrapping goes, the book's own side stays
  const own = M.bookText(b, Object.assign({}, form, { how: '' }));
  assert.doesNotMatch(own, /3D innpakning/);
  assert.match(own, /3D forside/);
});

test('one folder per thing: the note and the files only it uses move in, shared and pinned files stay', () => {
  const note = (...l) => '---\ntags:\n  - Inventarium\nKvittering/Bankutskrift:\n' + l.map(x => '  - "[[' + x + ']]"').join('\n') + '\n---\n';
  const notes = [{ path: 'T/Lampe.md', text: note('lampe.pdf', 'felles.pdf') }, { path: 'T/Stol.md', text: note('felles.pdf', 'Filer/stol.pdf') }];
  const files = ['T/Lampe.md', 'T/Stol.md', 'Filer/lampe.pdf', 'Filer/felles.pdf', 'Filer/stol.pdf'];
  const idx = M.fileIndex(files), use = M.fileUse(notes, idx, []);
  const [lampe, stol] = notes.map(n => M.item(n.path, n.text, idx));
  assert.deepEqual(M.relocation(lampe, 'T', 'Lampe', files, use).moves, [['Filer/lampe.pdf', 'T/Lampe/lampe.pdf'], ['T/Lampe.md', 'T/Lampe/Lampe.md']]);
  // a link that spells out the folder would break in Obsidian, so that file is left alone
  assert.deepEqual(M.relocation(stol, 'T', 'Stol', files, use).moves, [['T/Stol.md', 'T/Stol/Stol.md']]);
  // a canvas names full paths
  assert.ok(M.fileUse(notes, idx, ['{"file":"Filer/lampe.pdf"}']).pinned.has('Filer/lampe.pdf'));
});

test('renaming takes the whole folder along, parts too, and refuses a name in use', () => {
  const files = ['T/Maleri/Maleri.md', 'T/Maleri/m.jpg', 'T/Maleri/Ramme/Ramme.md', 'T/Bord/Bord.md'];
  const idx = M.fileIndex(files), use = M.fileUse([], idx, []);
  const it = M.item('T/Maleri/Maleri.md', '---\ntags: [Inventarium]\n---\n', idx);
  const p = M.relocation(it, 'T', 'Kunst', files, use);
  assert.deepEqual(p.moves, [['T/Maleri/m.jpg', 'T/Kunst/m.jpg'], ['T/Maleri/Ramme/Ramme.md', 'T/Kunst/Ramme/Ramme.md'], ['T/Maleri/Maleri.md', 'T/Kunst/Kunst.md']]);
  assert.equal(p.from, 'T/Maleri');
  assert.throws(() => M.relocation(it, 'T', 'Bord', files, use), /finnes allerede/);
  assert.deepEqual(M.relocation(it, 'T', 'Maleri', files, use).moves, []);
  assert.deepEqual(M.relocation(it, 'T', 'maleri', files, use).moves, [['T/Maleri/Maleri.md', 'T/Maleri/maleri.md']]);
});

test('folders: new things, new files, and Obsidian tables that must look inside', () => {
  assert.equal(M.itemsFolder([{ path: 'I/T/A/A.md' }, { path: 'I/T/B/B.md' }, { path: 'I/T/C.md' }]), 'I/T');
  assert.equal(M.filesFolder([{ path: 'I/T/A/A.md', images: [{ path: 'I/T/A/a.jpg' }], receipts: [] }], 'I/T'), 'I/Filer');
  assert.equal(M.newNote('B', 'Momo', new Set(['B/Momo/Momo.md'])), 'B/Momo 2/Momo 2.md');
  assert.equal(M.newFile('B/Momo', 'bilde.jpg', new Set(['Filer/Bilde.jpg'])), 'B/Momo/bilde 2.jpg');
  assert.equal(M.notePath('B', 'Mr.'), 'B/Mr/Mr..md');
  const base = 'and:\n    - file.folder == "I/T"\n    - file.folder == "I/T2"\n';
  assert.equal(M.baseWithFolders(base, 'I/T'), 'and:\n    - file.inFolder("I/T")\n    - file.folder == "I/T2"\n');
});

test('a gift bag and a ribbon are written on a wrapped gift only, and read back', () => {
  const write = (three, how) => { const ch = {}; M.writeThree(ch, Object.assign({ models: [], sides: { wrap: 'p.jpg', top: 't.jpg' }, bag: false, bow: '' }, three), how); return ch; };
  const bag = write({ bag: true, bow: 'Rød' }, 'gave');
  assert.equal(bag['3D innpakningstype'], 'Pose');
  assert.equal(bag['3D sløyfe'], undefined);   // a bag has handles, not a ribbon
  assert.equal(bag['3D topp'], '[[t.jpg]]');
  assert.equal(write({ bow: 'Rød' }, 'gave')['3D sløyfe'], 'Rød');
  assert.equal(write({ bow: 'Rød' }, '')['3D sløyfe'], undefined);
  const roll = write({ roll: true, bow: 'Rød, hvit' }, 'gave');
  assert.deepEqual([roll['3D innpakningstype'], roll['3D sløyfe']], ['Rull', 'Rød, hvit']);
  assert.equal(write({ roll: true }, '')['3D innpakningstype'], undefined);
  assert.equal(write({ bag: true, sides: {} }, 'gave')['3D innpakningstype'], undefined);
  const read = p => M.threeOf(p, 'a.md', null);
  assert.deepEqual([read({ '3D innpakningstype': 'Pose' }).bag, read({}).bag, read({ '3D sløyfe': 'Rød' }).bow], [true, false, 'Rød']);
  assert.deepEqual([read({ '3D innpakningstype': 'Rull' }).roll, read({ '3D innpakningstype': 'Pose' }).roll, read({}).roll], [true, false, false]);
  assert.deepEqual([M.bowColours('Rød, hvit og grønn'), M.bowColours('Rød'), M.bowColours('')], [[M.BOWS['Rød'], M.BOWS['Hvit'], M.BOWS['Grønn']], [M.BOWS['Rød']], null]);
  assert.deepEqual([M.bowColour('rød'), M.bowColour('#123abc'), M.bowColour('url(x)'), M.bowColour('')], [M.BOWS['Rød'], '#123abc', null, null]);
});

// ------------------------------------------------------------------ gifts: occasion, year, who from

const gift = (name, props) => M.item('I/' + name + '.md', '---\nAnskaffet som: Gave\n' + props + 'tags:\n  - Inventarium\n---\n', null);

test('an occasion is read whatever way it is written, with or without a year', () => {
  assert.deepEqual(M.parseOccasion('julen 2026'), { occasion: 'Jul', occasionYear: 2026 });
  assert.deepEqual(M.parseOccasion('Christmas'), { occasion: 'Jul', occasionYear: null });
  assert.deepEqual(M.parseOccasion('bursdag (2025)'), { occasion: 'Bursdag', occasionYear: 2025 });
  assert.deepEqual(M.parseOccasion('juli-fest'), { occasion: 'Juli-fest', occasionYear: null });
  assert.deepEqual(M.parseOccasion(2026), { occasion: '', occasionYear: 2026 });
  assert.deepEqual(M.parseOccasion(null), { occasion: '', occasionYear: null });
  assert.equal(M.occasionText('jul', 2026), 'Jul 2026');
  assert.equal(M.occasionText('', 2026), '');
});

test('the year of a gift comes from the occasion, else the date, and January belongs to last Christmas', () => {
  assert.equal(M.giftYear(gift('A', 'Anledning: Jul 2024\nAnskaffelse: 2026-01-03\n')), 2024);
  assert.equal(M.giftYear(gift('A', 'Anledning: Jul\nAnskaffelse: 2026-01-03\n')), 2025);
  assert.equal(M.giftYear(gift('A', 'Anledning: Bursdag\nAnskaffelse: 2026-01-03\n')), 2026);
  assert.equal(M.giftYear(gift('A', 'Anledning: Jul\n')), null);
});

test('a gift from several people is found under each, and the choices count what they give', () => {
  const list = [gift('A', 'Gave fra: Filip, Emilie og Teddy\nAnledning: Jul 2026\n'), gift('B', 'Gave fra: Mamma og Pappa\nAnledning: Jul 2025\n'), gift('C', 'Gave fra: mamma\nAnledning: Bursdag 2026\n'), gift('D', '')];
  assert.deepEqual(M.givers(list[0]), ['Filip', 'Emilie', 'Teddy']);
  assert.deepEqual(M.givers({ giver: 'Georg' }), ['Georg']);
  const names = f => list.filter(i => M.giftFits(i, f)).map(i => i.name).join('');
  assert.equal(names({}), 'ABCD');
  assert.equal(names({ giver: 'Mamma' }), 'BC');
  assert.equal(names({ occasion: 'Jul', year: 2026 }), 'A');
  assert.equal(names({ occasion: M.NONE }), 'D');
  const c = M.giftChoices(list, { giver: 'Mamma' });
  assert.deepEqual(c.occasion.map(x => [x.value, x.count]), [['Bursdag', 1], ['Jul', 1]]);
  assert.deepEqual(c.year.map(x => x.value), [2026, 2025]);
  assert.deepEqual(c.giver.find(x => x.value === 'Mamma'), { value: 'Mamma', count: 2 });
  assert.equal(c.giver[c.giver.length - 1].value, M.NONE);
  assert.deepEqual(M.giftEvents(list).map(e => [e.occasion, e.year, e.gifts.length]), [['Bursdag', 2026, 1], ['Jul', 2026, 1], ['Jul', 2025, 1]]);
});

test('the occasion is guessed from the card or a Christmas date, never over one that is there', () => {
  assert.equal(M.guessOccasion(gift('A', 'Lapp: "Til deg\\nGod jul!"\n')), 'Jul');
  assert.equal(M.guessOccasion(gift('A', 'Lapp: Gratulerer med dagen\n')), 'Bursdag');
  assert.equal(M.guessOccasion(gift('A', 'Anskaffelse: 2025-12-24\n')), 'Jul');
  assert.equal(M.guessOccasion(gift('A', 'Lapp: God jul\nAnledning: Bursdag\n')), '');
  assert.equal(M.guessOccasion(gift('A', 'Lapp: Klem\n')), '');
});

test('the occasion is written on a gift only, and left alone by forms without it', () => {
  const form = { places: [], images: [], value: null, date: null, receipts: [], body: '', newPrice: null, seller: '', originals: [], giver: 'Mormor', lapp: '' };
  const text = M.noteText(null, Object.assign({ how: 'gave', occasion: 'jul', occasionYear: 2026 }, form));
  assert.match(text, /Anledning: Jul 2026\n/);
  const it = M.item('I/A.md', text, null);
  assert.match(M.noteText(it, Object.assign({ how: 'gave' }, form)), /Anledning: Jul 2026\n/);
  assert.doesNotMatch(M.noteText(it, Object.assign({ how: '', occasion: 'jul' }, form)), /Anledning/);
  assert.ok(M.matches(it, 'jul 2026'));
});

test('glitter on the front of a card is written with the card of a gift only, and read back', () => {
  const write = (three, how) => { const ch = {}; M.writeThree(ch, Object.assign({ models: [], sides: { card: 'k.png' }, cardFace: 'Rød glitter' }, three), how); return ch['3D kort overflate']; };
  assert.deepEqual([write({}, 'gave'), write({}, ''), write({ sides: {} }, 'gave'), write({ cardFace: '' }, 'gave')], ['Rød glitter', undefined, undefined, undefined]);
  assert.equal(M.threeOf({ '3D kort overflate': 'Rød glitter' }, 'a.md', null).cardFace, 'Rød glitter');
  assert.deepEqual([M.glitterColour('Rød glitter'), M.glitterColour('#123abc glitter'), M.glitterColour('Rød'), M.glitterColour('')], [M.BOWS['Rød'], '#123abc', null, null]);
});

test('twine with an envelope, gold foil and a folded sheet are written where they belong, and read back', () => {
  const three = { models: [], sides: { front: 'a.jpg', wrap: 'p.jpg', wrapTop: 't.jpg', envelope: 'e.jpg', card: 'k.jpg', cardFoil: 'f.jpg' }, bow: 'Naturbrun', paper: 'Matt', twine: true, folds: '2 x 4' };
  const write = (more, how) => { const ch = {}; M.writeThree(ch, Object.assign({}, three, more), how); return ch; };
  const keys = ['3D sløyfetype', '3D innpakning topp', '3D konvolutt', '3D kort folie', '3D brett'], all = write({}, 'gave');
  assert.deepEqual(keys.map(k => all[k]), ['Hyssing', '[[t.jpg]]', '[[e.jpg]]', '[[f.jpg]]', '2 x 4']);
  const long = write({ twine: false, longBow: true }, 'gave'), back = M.threeOf(long, 'a.md', null);
  assert.deepEqual([long['3D sløyfetype'], long['3D konvolutt'], back.longBow, back.twine], ['Lange krøller', '[[e.jpg]]', true, false]);
  const own = write({}, ''); assert.deepEqual(keys.map(k => own[k]), [undefined, undefined, undefined, undefined, '2 x 4']);
  assert.equal(write({ sides: { wrap: 'p.jpg' } }, 'gave')['3D brett'], undefined);
  const t = M.threeOf(all, 'a.md', null);
  assert.deepEqual([t.twine, t.simpleBow, t.longBow, t.folds, M.bowColours(t.bow)], [true, false, false, '2 x 4', [M.BOWS.Naturbrun]]);
  assert.deepEqual(['2 x 4', '1×3', '1 x 1', '0 x 2', 'to', ''].map(M.foldsOf), [[2, 4], [1, 3], null, null, null, null]);
});

test('the box a gift was sent in is written on a gift only, and read back', () => {
  const sides = { wrap: 'p.jpg', ship: 'a.jpg', shipBack: 'b.jpg', shipTop: 'c.jpg', shipBottom: 'd.jpg', shipEnd: 'e.jpg', shipFar: 'f.jpg', shipFlap: 'g.webp' }, write = how => { const ch = {}; M.writeThree(ch, { models: [], sides }, how); return ch; };
  const keys = ['3D eske', '3D eske bak', '3D eske over', '3D eske under', '3D eske ende', '3D eske bortre ende', '3D eske klaff'], gift = write('gave'), own = write('');
  assert.deepEqual(keys.map(k => gift[k]), ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg', 'f.jpg', 'g.webp'].map(f => '[[' + f + ']]'));
  assert.deepEqual(keys.map(k => own[k]), keys.map(() => undefined));
  const back = M.threeOf(gift, 'a.md', null).sides; assert.deepEqual(Object.fromEntries(Object.entries(back).map(([k, f]) => [k, f.link])), sides);
});

test('the kind of paper is written on a wrapped gift, a simple bow on a square parcel only, and read back', () => {
  const write = (three, how) => { const ch = {}; M.writeThree(ch, Object.assign({ models: [], sides: { wrap: 'p.jpg' }, bow: 'Vinrød', paper: 'Blankt og slitt', simpleBow: true }, three), how); return [ch['3D papir'], ch['3D sløyfetype']]; };
  assert.deepEqual(write({}, 'gave'), ['Blankt og slitt', 'Enkel']);
  assert.deepEqual([write({ bow: '' }, 'gave'), write({ paper: '' }, 'gave')], [['Blankt og slitt', undefined], [undefined, undefined]]);
  for (const other of [write({ bag: true }, 'gave'), write({ roll: true }, 'gave')]) assert.deepEqual(other, ['Blankt og slitt', undefined]);
  assert.deepEqual(write({}, ''), [undefined, undefined]);
  assert.deepEqual([write({ simpleBow: false, longBow: true }, 'gave')[1], write({ simpleBow: false }, 'gave')[1], M.threeOf({ '3D sløyfetype': 'Lange krøller' }, 'a.md', null).longBow], ['Lange krøller', undefined, true]);
  const t = M.threeOf({ '3D papir': 'Blankt og slitt', '3D sløyfetype': 'Enkel' }, 'a.md', null);
  assert.deepEqual([t.paper, t.simpleBow, M.threeOf({}, 'a.md', null).simpleBow], ['Blankt og slitt', true, false]);
  assert.deepEqual([M.paperOf('Blankt og slitt'), M.paperOf('Matt'), M.paperOf('Folie'), M.paperOf('')], [{ gloss: true, worn: true, foil: false }, { gloss: false, worn: false, foil: false }, { gloss: true, worn: false, foil: true }, null]);
});

test('pictures only for the 3D view go in a folder of their own; a cover, a shared or a pinned one stays', () => {
  const text = '---\ntags: [Inventarium]\nPhoto: "[[front.jpg]]"\n3D forside: "[[front.jpg]]"\n3D bakside: "[[back.jpg]]"\n3D kort: "[[kort.jpg]]"\n3D topp: "[[felles.jpg]]"\n3D rygg: "[[T/Vase/rygg.jpg]]"\n3D-modell: "[[Vase.glb]]"\n---\nSe ![[kort.jpg]]\n';
  const files = ['T/Vase/Vase.md', 'T/Bolle/Bolle.md', ...['front.jpg', 'back.jpg', 'kort.jpg', 'felles.jpg', 'rygg.jpg', 'Vase.glb'].map(f => 'T/Vase/' + f)];
  const idx = M.fileIndex(files), use = M.fileUse([{ path: 'T/Vase/Vase.md', text }, { path: 'T/Bolle/Bolle.md', text: '![[felles.jpg]]' }], idx, []);
  const it = M.item('T/Vase/Vase.md', text, idx), move = ['T/Vase/back.jpg', 'T/Vase/3D-bilder/back.jpg'];
  assert.deepEqual(M.relocation(it, 'T', 'Vase', files, use).moves, [move]);
  // with a new name at the same time
  assert.ok(M.relocation(it, 'T', 'Krukke', files, use).moves.some(([a, b]) => a === move[0] && b === 'T/Krukke/3D-bilder/back.jpg'));
  // done once, it is done, and the links still find them
  const after = files.map(f => f === move[0] ? move[1] : f), idx2 = M.fileIndex(after), it2 = M.item('T/Vase/Vase.md', text, idx2);
  const use2 = M.fileUse([{ path: 'T/Vase/Vase.md', text }], idx2, []);
  assert.equal(it2.three.sides.back.path, move[1]);
  assert.ok(!M.relocation(it2, 'T', 'Vase', after, use2).moves.some(m => m[0] === move[1]));
  assert.ok(M.relocation(it2, 'T', 'Krukke', after, use2).moves.some(([a, b]) => a === move[1] && b === 'T/Krukke/3D-bilder/back.jpg'));
  // from side by side in one folder, straight to the right place
  const flat = ['T/Vase.md', 'Filer/back.jpg'], fi = M.fileIndex(flat), t = '---\ntags: [Inventarium]\n3D bakside: "[[back.jpg]]"\n---\n';
  assert.deepEqual(M.relocation(M.item('T/Vase.md', t, fi), 'T', 'Vase', flat, M.fileUse([{ path: 'T/Vase.md', text: t }], fi, [])).moves, [['Filer/back.jpg', 'T/Vase/3D-bilder/back.jpg'], ['T/Vase.md', 'T/Vase/Vase.md']]);
});
