// Bringing a zip into the vault, with made-up notes and files: what is new, what is there already, and what a merge keeps.
const test = require('node:test');
const assert = require('node:assert');
const W = '../app/src/main/assets/web/';
const JSZip = require(W + 'lib/jszip.min.js');
const M = require(W + 'js/model.js');
const Z = require(W + 'js/zipimport.js');

const enc = s => new TextEncoder().encode(s);
async function zipOf(files) {
  const z = new JSZip();
  for (const [p, v] of Object.entries(files)) z.file(p, v);
  return z.generateAsync({ type: 'uint8array' });
}
/** A vault in memory, with the calls the import uses. */
function vaultOf(files) {
  const F = new Map(Object.entries(files).map(([p, v]) => [p, typeof v === 'string' ? enc(v) : v]));
  const text = p => new TextDecoder().decode(F.get(p));
  const store = {
    F, text,
    async writeText(p, t) { F.set(p, enc(t)); },
    async writeBlob(p, b) { F.set(p, new Uint8Array(await b.arrayBuffer())); },
    async readBlob(p) { return new Blob([F.get(p)]); },
    async trash(p) { let t = '.trash/' + p.split('/').pop(); while (F.has(t)) t += '+'; F.set(t, F.get(p)); F.delete(p); return t; },
  };
  const look = () => {
    const paths = [...F.keys()].filter(p => !p.startsWith('.trash/')), idx = M.fileIndex(paths), notes = paths.filter(p => p.endsWith('.md'));
    const items = notes.map(p => M.item(p, text(p), idx)).filter(Boolean), books = notes.map(p => M.book(p, text(p), idx)).filter(Boolean);
    return {
      files: paths.map(p => ({ p, s: F.get(p).length, m: 0 })), items, books,
      itemsDir: M.itemsFolder(items, 'Inventarium/Ting'), booksDir: 'Inventarium/Bøker', filesDir: 'Inventarium/Filer',
      use: M.fileUse(notes.map(p => ({ path: p, text: text(p) })), idx, []),
      readText: async p => text(p), readBytes: async p => F.get(p),
    };
  };
  return { store, look, text, paths: () => [...F.keys()].sort() };
}
async function compare(vault, files, opts) {
  const data = files instanceof Uint8Array ? files : await zipOf(files);
  const v = vault.look();
  return { v, m: await Z.compare(await Z.open([{ name: 'gave.zip', data }], JSZip), v, Object.assign({ name: 'gave.zip' }, opts)) };
}
async function bring(vault, files, choose, opts) {
  const { v, m } = await compare(vault, files, opts);
  if (choose) choose(m);
  const r = await Z.run(Z.plan(m, v).steps, vault.store);
  assert.deepStrictEqual(r.failed, []);
  return { m, r };
}
const note = (props, body) => '---\n' + props + '\ntags:\n  - Inventarium\n---\n' + (body || '');
const LAMP = 'Inventarium/Ting/Lampe/Lampe.md';
const vault = () => vaultOf({
  [LAMP]: note('Verdi (kr): 300\nPlassering:\n  - Stua\nPhoto: "[[lampe.jpg]]"', 'Min tekst.\n'),
  'Inventarium/Ting/Lampe/lampe.jpg': 'gammelt bilde',
});

test('new things get their own folder with their files, whatever the layout of the zip', async () => {
  const v = vault();
  await bring(v, { 'Rot/notater/Radio.md': note('Verdi (kr): 500\nPhoto: ../bilder/r.jpg', 'Se ![kvittering](../filer/r%20kvitt.pdf).'), 'Rot/bilder/r.jpg': 'R', 'Rot/filer/r kvitt.pdf': 'P' });
  assert.ok(v.paths().includes('Inventarium/Ting/Radio/r.jpg') && v.paths().includes('Inventarium/Ting/Radio/r kvitt.pdf'));
  const t = v.text('Inventarium/Ting/Radio/Radio.md');
  assert.match(t, /Photo: "\[\[r\.jpg\]\]"/);
  assert.match(t, /!\[\[r kvitt\.pdf\]\]/);
});

test('the same zip twice changes nothing the second time', async () => {
  const v = vault(), files = { 'a/Radio.md': note('Photo: "[[1.jpg]]"'), 'a/1.jpg': 'en', 'b/Klokke.md': note('Photo: "[[b/1.jpg]]"'), 'b/1.jpg': 'to' };
  await bring(v, files);
  assert.match(v.text('Inventarium/Ting/Klokke/Klokke.md'), /1 2\.jpg/);
  const before = v.paths(), { m, r } = await bring(v, files);
  assert.deepStrictEqual(m.things.map(t => t.state), ['same', 'same']);
  assert.strictEqual(r.done.length, 0);
  assert.deepStrictEqual(v.paths(), before);
});

const NEWER = {
  'Lampe/Lampe.md': note('Verdi (kr): 450\nKategori: Belysning\nPhoto: "[[lampe.jpg]]"', 'Tekst fra zip.\n\n## Historikk\n\n- 2026-01-02: Ny pære\n'),
  'Lampe/lampe.jpg': 'et nytt bilde',
};

test('a merge fills what is empty, keeps both pictures and the vault\'s values, and trashes the old note', async () => {
  const v = vault(), { m } = await bring(v, NEWER), t = v.text(LAMP);
  assert.strictEqual(m.things[0].state, 'clash');
  assert.strictEqual(m.things[0].choice, 'merge');
  assert.match(t, /Verdi \(kr\): 300/); assert.match(t, /Kategori: Belysning/); assert.match(t, /Stua/);
  assert.match(t, /Min tekst\./); assert.doesNotMatch(t, /Tekst fra zip/); assert.match(t, /2026-01-02: Ny pære/);
  assert.match(t, /Bilder:\n {2}- "\[\[lampe\.jpg\]\]"\n {2}- "\[\[lampe 2\.jpg\]\]"/);
  assert.strictEqual(v.text('Inventarium/Ting/Lampe/lampe 2.jpg'), 'et nytt bilde');
  assert.match(v.text('.trash/Lampe.md'), /300/);
});

test('a merge takes the zip\'s value where it was picked', async () => {
  const v = vault();
  await bring(v, NEWER, m => { m.things[0].picks = { 'Verdi (kr)': 'zip', '@notes': 'both' }; });
  assert.match(v.text(LAMP), /Verdi \(kr\): 450/);
  assert.match(v.text(LAMP), /Min tekst\.\n\nTekst fra zip\./);
});

test('replacing puts the old note and the picture only it used in the trash', async () => {
  const v = vault();
  await bring(v, NEWER, m => { m.things[0].choice = 'zip'; });
  assert.match(v.text(LAMP), /450/); assert.doesNotMatch(v.text(LAMP), /Stua/);
  assert.strictEqual(v.text('.trash/lampe.jpg'), 'gammelt bilde');
  assert.strictEqual(v.text('Inventarium/Ting/Lampe/lampe 2.jpg'), 'et nytt bilde');
});

test('keeping both leaves the vault\'s alone; keeping mine writes nothing', async () => {
  const v = vault(), old = v.text(LAMP);
  await bring(v, NEWER, m => { m.things[0].choice = 'both'; });
  assert.strictEqual(v.text(LAMP), old);
  assert.match(v.text('Inventarium/Ting/Lampe 2/Lampe 2.md'), /450/);
  const w = vault(), before = w.paths();
  await bring(w, NEWER, m => { m.things[0].choice = 'mine'; });
  assert.deepStrictEqual(w.paths(), before);
});

test('recognised by ISBN or serial number under another name; the vault\'s name stays', async () => {
  const v = vaultOf({
    'Inventarium/Bøker/Havet/Havet.md': '---\nISBN: "9780306406157"\ntags:\n  - Bok\n---\n',
    'Inventarium/Ting/Kamera/Kamera.md': note('Serienummer: ABC123'),
  });
  const { m } = await bring(v, { 'Havet (roman).md': '---\nISBN: 0306406152\nForfatter: Kari Nordmann\ntags: [Bok]\n---\n', 'Sort kamera.md': note('Serienummer: abc123\nVerdi (kr): 900') });
  assert.deepStrictEqual(m.things.map(t => t.why), ['samme ISBN', 'samme serienummer']);
  assert.match(v.text('Inventarium/Bøker/Havet/Havet.md'), /Kari Nordmann/);
  assert.match(v.text('Inventarium/Ting/Kamera/Kamera.md'), /900/);
});

test('parts follow their collection, also when it is kept beside the one in the vault', async () => {
  const files = { 'Sett.md': note('Verdi (kr): 10'), 'Ramme.md': note('Samling: "[[Sett]]"') };
  const v = vaultOf({}); await bring(v, files);
  assert.ok(v.paths().includes('Inventarium/Ting/Sett/Ramme/Ramme.md'));
  const w = vaultOf({ 'Inventarium/Ting/Sett/Sett.md': note('Verdi (kr): 20') });
  await bring(w, files, m => { m.things.find(t => t.name === 'Sett').choice = 'both'; });
  assert.match(w.text('Inventarium/Ting/Sett 2/Ramme/Ramme.md'), /\[\[Sett 2\]\]/);
});

test('notes without the app\'s tag: guessed from their properties, or kept as plain notes where they were', async () => {
  const v = vault(), files = { 'x/Sykkel.md': '---\nVerdi (kr): 4000\n---\n', 'Dagbok/Mandag.md': 'Sol. ![[sol.png]]', 'Dagbok/sol.png': 'S' };
  const { m } = await bring(v, files);
  assert.deepStrictEqual(m.things.map(t => [t.name, t.kind, t.guessed]).sort(), [['Mandag', 'note', true], ['Sykkel', 'item', true]]);
  assert.match(v.text('Inventarium/Ting/Sykkel/Sykkel.md'), /tags:\n {2}- Inventarium/);
  assert.ok(v.paths().includes('Dagbok/Mandag.md') && v.paths().includes('Dagbok/sol.png'));
  const w = vault(); await bring(w, files, null, { kinds: { 'Dagbok/Mandag.md': 'item' } });
  assert.ok(w.paths().includes('Inventarium/Ting/Mandag/sol.png'));
});

test('only pictures and receipts: each folder becomes a thing', async () => {
  const v = vault();
  await bring(v, { 'Stol/2.jpg': 'b', 'Stol/1.jpg': 'a', 'Stol/kvittering.pdf': 'k', 'Bord/3.jpg': 'c' });
  const t = v.text('Inventarium/Ting/Stol/Stol.md');
  assert.match(t, /Photo: "\[\[1\.jpg\]\]"/); assert.match(t, /Kvittering\/Bankutskrift: "\[\[kvittering\.pdf\]\]"/);
  assert.ok(v.paths().includes('Inventarium/Ting/Bord/3.jpg'));
});

test('paths out of the vault and hidden folders stay out; a zip in the zip is opened', async () => {
  const inner = await zipOf({ 'Radio.md': note('Verdi (kr): 5') });
  const { m } = await compare(vault(), { '../ute.md': 'x', '.obsidian/app.json': '{}', '__MACOSX/._a': 'x', 'inni.zip': inner });
  assert.deepStrictEqual(m.things.map(t => t.name), ['Radio']);
  assert.strictEqual(m.unsafe, 1); assert.strictEqual(m.hidden, 2);
});

test('a file that is not a zip, and Norwegian names in an old zip', async () => {
  await assert.rejects(Z.open([{ name: 'a.zip', data: enc('hei') }], JSZip), /ikke en zip-fil/);
  assert.strictEqual(Z.decodeName([66, 0x9b, 107, 101, 114]), 'Bøker');
  assert.strictEqual(Z.decodeName([...enc('Bøker')]), 'Bøker');
});

test('a loose file with a taken name: the vault\'s stays unless chosen', async () => {
  const v = vaultOf({ 'a.canvas': 'min' });
  const { m } = await bring(v, { 'a.canvas': 'ny' });
  assert.strictEqual(m.files[0].state, 'clash'); assert.strictEqual(v.text('a.canvas'), 'min');
  await bring(v, { 'a.canvas': 'ny' }, x => { x.files[0].choice = 'zip'; });
  assert.strictEqual(v.text('a.canvas'), 'ny'); assert.strictEqual(v.text('.trash/a.canvas'), 'min');
});

test('a step that fails puts the old note back', async () => {
  const v = vault(), old = v.text(LAMP), { v: look, m } = await compare(v, NEWER);
  const write = v.store.writeText; v.store.writeText = async () => { throw new Error('fullt'); };
  const r = await Z.run(Z.plan(m, look).steps, v.store);
  v.store.writeText = write;
  assert.strictEqual(r.failed[0].error, 'fullt'); assert.strictEqual(v.text(LAMP), old);
});

test('a backup of the whole vault is recognised as identical', async () => {
  const v = vaultOf({
    [LAMP]: note('Photo: "[[Inventarium/Filer/l.jpg]]"'), 'Inventarium/Filer/l.jpg': 'L', 'Inventarium/Ting/Lampe/ekstra.txt': 'x',
    'Inventarium/Ting/Ovn.md': note('Kvittering/Bankutskrift: "[[mangler.pdf]]"'), 'Notat.md': 'Hei [[Lampe]]', 'Inventarium/Inventarium.base': 'views: []',
  });
  const files = Object.fromEntries(v.paths().map(p => [p, v.store.F.get(p)]));
  for (const wrap of ['', 'Hvelv/']) {
    const { m } = await compare(v, Object.fromEntries(Object.entries(files).map(([p, b]) => [wrap + p, b])));
    assert.deepStrictEqual([...m.things, ...m.files].filter(t => t.state !== 'same').map(t => t.name || t.entry.path), []);
  }
});

test('pictures for the 3D view land in 3D-bilder, whether the zip has them loose or not, and nothing comes twice', async () => {
  const text = note('Photo: "[[Vase.jpg]]"\n3D forside: "[[Vase.jpg]]"\n3D bakside: "[[bak.jpg]]"\n3D-modell: "[[Vase.glb]]"'), dir = 'Inventarium/Ting/Vase/';
  const loose = { [dir + 'Vase.md']: text, [dir + 'Vase.jpg']: 'F', [dir + 'bak.jpg']: 'B', [dir + 'Vase.glb']: 'G' };
  const tidy = { [dir + 'Vase.md']: text, [dir + 'Vase.jpg']: 'F', [dir + '3D-bilder/bak.jpg']: 'B', [dir + 'Vase.glb']: 'G' };
  for (const zip of [loose, tidy]) {
    const v = vault(); await bring(v, zip);
    assert.deepEqual(v.paths().filter(p => p.startsWith(dir)), Object.keys(tidy).sort());
    assert.equal(v.look().items.find(i => i.name === 'Vase').three.sides.back.path, dir + '3D-bilder/bak.jpg');
  }
  // over a vault that has them loose: the same thing, nothing written
  const old = vaultOf(loose), before = old.paths(), { m } = await bring(old, tidy);
  assert.equal(m.things[0].state, 'same');
  assert.deepEqual(old.paths(), before);
  // a merge that brings a new picture puts it there too
  const part = vaultOf({ [dir + 'Vase.md']: note('Photo: "[[Vase.jpg]]"'), [dir + 'Vase.jpg']: 'F' });
  await bring(part, tidy);
  assert.ok(part.paths().includes(dir + '3D-bilder/bak.jpg'));
});
