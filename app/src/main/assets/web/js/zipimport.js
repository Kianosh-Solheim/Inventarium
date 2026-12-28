/* Inventarium — bringing a zip into the vault.
 *
 * Any zip will do: this app's backup or Obsidian export, an Obsidian folder with any layout, loose notes, or folders of
 * pictures and receipts without notes. open() reads it, compare() finds out what each note is and whether the vault has
 * it already (same name, ISBN, serial number, IMEI or barcode) and what differs, and plan() turns the choices made into
 * files to write. Nothing is written here, so all of it can be tested without the app.
 *
 * What comes in is laid out as the app does it: every thing in its own folder with its files. Links go by bare name, so
 * a file whose name is taken by another one gets a new name, and the links in the note follow.
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const M = node ? require('./model.js') : root.Model;
  const FM = node ? require('./frontmatter.js') : root.Frontmatter;
  const K = M.K;

  const low = s => String(s).toLowerCase();
  const isNote = p => /\.(md|markdown)$/i.test(p);
  const isCsv = p => /\.(csv|tsv)$/i.test(p);
  const isMedia = p => M.isImage(p) || M.isPdf(p) || M.MODEL_FILE.test(p);
  /** The most a zip may unpack to; more than this is a mistake, or would fill the phone. */
  const LIMIT = 2 * 1024 * 1024 * 1024;

  // ------------------------------------------------------------------ reading the zip

  // Zips made by Windows without the UTF-8 mark name files in the old DOS alphabet.
  const DOS = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»';
  function decodeName(bytes) {
    if (typeof bytes === 'string') return bytes;
    const u = Uint8Array.from(bytes);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (_) {}
    return Array.from(u, c => c < 128 ? String.fromCharCode(c) : DOS[c - 128] || '_').join('');
  }
  function decodeText(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (_) { return new TextDecoder('windows-1252').decode(bytes); }
  }

  /** "a\\b//c.md" → "a/b/c.md"; null for a path that would leave the vault. */
  function cleanPath(name) {
    const parts = String(name).replace(/\\/g, '/').normalize('NFC').split('/').filter(s => s && s !== '.');
    return !parts.length || parts.includes('..') || /^[a-z]:$/i.test(parts[0]) ? null : parts.join('/');
  }
  const junk = p => p.split('/').some(s => s.startsWith('.') || s === '__MACOSX') || /(^|\/)(thumbs\.db|desktop\.ini)$/i.test(p);

  /**
   * Reads [{ name, data }] (zips, or loose files) → { entries: [{ path, size, date, bytes() }], hidden, unsafe }.
   * A zip inside the zip is opened too, as a folder with its name.
   */
  async function open(files, JSZip) {
    const out = { entries: [], hidden: 0, unsafe: 0 };
    let total = 0;
    async function unzip(data, prefix, depth) {
      const zip = await JSZip.loadAsync(data, { decodeFileName: decodeName });
      for (const e of Object.values(zip.files)) {
        if (e.dir) continue;
        const p = cleanPath(e.unsafeOriginalName || e.name);
        if (!p) { out.unsafe++; continue; }
        if (junk(p)) { out.hidden++; continue; }
        const size = e._data && e._data.uncompressedSize || 0;
        total += size;
        if (total > LIMIT) throw new Error('Zip-filen er for stor å pakke ut (over 2 GB).');
        if (/\.zip$/i.test(p) && depth < 3) {
          try { await unzip(await e.async('uint8array'), prefix + p.replace(/\.zip$/i, '') + '/', depth + 1); continue; } catch (err) { if (/for stor/.test(err.message)) throw err; }
        }
        out.entries.push({ path: prefix + p, size, date: e.date || null, bytes: () => e.async('uint8array') });
      }
    }
    for (const f of files) {
      const u = new Uint8Array(f.data);
      if (u[0] === 0x50 && u[1] === 0x4b && u[2] < 9) {
        try { await unzip(u, files.length > 1 ? M.stem(f.name) + '/' : '', 0); } catch (e) {
          throw new Error(/encrypt/i.test(e.message) ? '«' + f.name + '» er låst med passord. Pakk den ut og lag en zip uten passord.' : /for stor/.test(e.message) ? e.message : '«' + f.name + '» er skadet og kan ikke åpnes.');
        }
      } else if (/\.(zip|rar|7z|tar|gz|tgz)$/i.test(f.name)) throw new Error('«' + f.name + '» er ikke en zip-fil som kan leses her.');
      else { const p = cleanPath(f.name); if (p) out.entries.push({ path: p, size: u.length, date: null, bytes: async () => u }); }
    }
    return out;
  }

  // ------------------------------------------------------------------ links

  const FILE_KEYS = [K.photo, K.images, K.receipt, K.originals, K.docs, K.models, ...Object.values(M.SIDES)];
  const IMAGE_KEYS = [K.photo, K.images];

  /**
   * Goes through every link to a file or note in [text] (wikilinks, Markdown links, and file names written plainly in
   * the properties that hold files). [fn] gets the target and answers with a new bare name, or null to leave it.
   */
  function mapLinks(text, fn) {
    const doc = FM.parse(text), ch = {};
    for (const e of doc.entries) if (FILE_KEYS.includes(e.key)) {
      let hit = false;
      const list = M.asList(e.value).map(v => {
        if (typeof v !== 'string' || /\[\[|\]\(/.test(v)) return v;
        const n = fn(v.trim());
        if (n) hit = true;
        return n ? M.wikilink(n) : v;
      });
      if (hit) ch[e.key] = Array.isArray(e.value) ? list : list[0];
    }
    const t = Object.keys(ch).length ? FM.stringify(doc, ch) : String(text);
    return t.replace(/(!?)\[([^\]\[\n]*)\]\((<[^>\n]+>|(?:[^()\s]|\([^()\s]*\))+)(?:\s+"[^"\n]*")?\)/g, (all, bang, label, href) => {
      let to = href.replace(/^<|>$/g, '');
      if (/^[a-z][a-z0-9+.-]*:/i.test(to) || to.startsWith('#')) return all;
      try { to = decodeURIComponent(to); } catch (_) {}
      const n = fn(to.split('#')[0]);
      return !n ? all : bang ? '![[' + n + ']]' : '[[' + n + (label && label !== n ? '|' + label : '') + ']]';
    }).replace(/\[\[([^\]\n]+)\]\]/g, (all, inner) => {
      const m = /^([^|#]*)(.*)$/.exec(inner), n = m[1].trim() ? fn(m[1].trim()) : null;
      return n ? '[[' + n + m[2] + ']]' : all;
    });
  }

  /** A target as written in the note at [from] → the entry it means, or null. */
  function resolver(paths) {
    const idx = M.fileIndex(paths), all = new Set(paths);
    return (target, from) => {
      const t = String(target).normalize('NFC').replace(/\\/g, '/');
      if (/^\.{0,2}\//.test(t) || t.includes('/')) {
        const parts = t.startsWith('/') ? [] : M.dirname(from).split('/').filter(Boolean);
        for (const s of t.split('/')) if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s);
        const p = parts.join('/');
        if (all.has(p)) return p;
        if (all.has(p + '.md')) return p + '.md';
      }
      return idx.resolve(t.replace(/^(\.{0,2}\/)+/, ''), from);
    };
  }

  // ------------------------------------------------------------------ what differs between two versions of a note

  const linkish = v => /^!?\[\[[^\]]*\]\]$/.test(String(v).trim());
  const canon = v => M.asList(v).filter(x => x !== null && x !== false && String(x).trim() !== '')
    .map(x => linkish(x) ? low(M.basename(M.linkTarget(x))) : String(x).trim());
  const same = (a, b) => { const x = canon(a), y = canon(b); return x.length === y.length && x.every((v, i) => v === y[i]); };
  const sameSet = (a, b) => { const x = canon(a).map(low), y = canon(b).map(low); return x.every(v => y.includes(v)) && y.every(v => x.includes(v)); };
  /** Two lists as one, [a] first, each value once. */
  function union(a, b) {
    const out = [], seen = new Set();
    for (const v of [...M.asList(a), ...M.asList(b)]) { const k = low(canon(v)[0] || ''); if (k && !seen.has(k)) { seen.add(k); out.push(v); } }
    return out;
  }
  const tidy = s => String(s || '').replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').trim();
  const imagesOf = p => M.asList(p[K.images]).length ? M.asList(p[K.images]) : M.asList(p[K.photo]);
  /** Properties that hold several of a kind: a merge keeps those of both. */
  const LISTS = [K.receipt, K.originals, K.docs, K.care, K.models];
  const historyKey = e => [e.from, e.to, tidy(e.text)].join('|');

  /**
   * [{ key, label, mine, theirs, kind }] — kind: 'add' (only the zip has it), 'gone' (only the vault has it), 'both'
   * (lists that a merge puts together) or 'conflict'. Empty when the two notes say the same.
   */
  function differences(mineText, theirsText) {
    const a = FM.parse(mineText), b = FM.parse(theirsText), pa = FM.props(a), pb = FM.props(b), out = [];
    const add = (key, label, mine, theirs, list) => {
      const x = canon(mine).length, y = canon(theirs).length;
      out.push({ key, label, mine, theirs, kind: !x ? 'add' : !y ? 'gone' : list ? 'both' : 'conflict' });
    };
    if (!sameSet(imagesOf(pa), imagesOf(pb))) add(K.images, 'Bilder', imagesOf(pa), imagesOf(pb), true);
    for (const key of new Set([...Object.keys(pa), ...Object.keys(pb)])) {
      if (IMAGE_KEYS.includes(key)) continue;
      const list = LISTS.includes(key) || key === K.tags;
      if (key === K.isbn && canon(pa[key]).length && isbnOf(pa[key]) === isbnOf(pb[key])) continue;
      const strip = v => key === K.tags ? M.asList(v).map(t => String(t).replace(/^#/, '')) : v;
      if (list ? !sameSet(strip(pa[key]), strip(pb[key])) : !same(pa[key], pb[key])) add(key, key === K.tags ? 'Tagger' : key, pa[key], pb[key], list);
    }
    const ha = M.splitHistory(a.body), hb = M.splitHistory(b.body);
    if (tidy(ha.notes) !== tidy(hb.notes)) add('@notes', 'Notat', tidy(ha.notes), tidy(hb.notes));
    const la = ha.history.map(historyKey), lb = hb.history.map(historyKey);
    if (la.some(x => !lb.includes(x)) || lb.some(x => !la.includes(x))) add('@history', M.HISTORY, ha.history.map(M.historyLine), hb.history.map(M.historyLine), true);
    return out;
  }

  /**
   * The vault's note filled up from the zip's: empty properties are filled, lists hold what both have, and where both
   * have a value the vault's stays unless picks[key] is 'zip' ('both' for the text, one after the other).
   */
  function merge(mineText, theirsText, picks) {
    const P = picks || {}, a = FM.parse(mineText), b = FM.parse(theirsText), pa = FM.props(a), pb = FM.props(b);
    const entries = a.entries.slice(), changes = {};
    // A property from the zip comes with its lines as they were written there.
    const take = key => {
      const e = b.entries.find(x => x.key === key), i = entries.findIndex(x => x.key === key);
      if (i >= 0) entries[i] = e; else entries.push(e);
    };
    for (const d of differences(mineText, theirsText)) {
      if (d.key.startsWith('@') || d.key === K.images) continue;
      if (d.kind === 'add' || (d.kind === 'conflict' && P[d.key] === 'zip')) take(d.key);
      else if (d.kind === 'both') changes[d.key] = d.key === K.tags ? union(M.asList(pa[d.key]).map(t => String(t).replace(/^#/, '')), M.asList(pb[d.key]).map(t => String(t).replace(/^#/, ''))) : union(pa[d.key], pb[d.key]);
    }
    const ha = M.splitHistory(a.body), hb = M.splitHistory(b.body), na = tidy(ha.notes), nb = tidy(hb.notes);
    let notes = na;
    if (!na || P['@notes'] === 'zip') notes = nb || na;
    else if (P['@notes'] === 'both' && nb && nb !== na) notes = na + '\n\n' + nb;
    // Pictures shown in the text that was left behind are not lost: they join the note's pictures, other files its end.
    let pictures = union(imagesOf(pa), imagesOf(pb));
    const embeds = s => [...s.matchAll(/!\[\[([^\]\n]+)\]\]/g)].map(m => M.linkTarget(m[1])).filter(t => M.ext(t) && !isNote(t));
    const has = new Set([...M.linksIn(notes).map(l => l.target), ...M.linksIn(FM.stringify({ has: true, entries, body: '' }, changes)).map(l => l.target), ...pictures.map(M.linkTarget)].map(t => low(M.basename(t))));
    for (const s of [na, nb]) for (const t of embeds(s)) if (!has.has(low(t))) {
      has.add(low(t));
      if (M.isImage(t)) pictures.push(M.wikilink(t)); else notes = (notes ? notes + '\n\n' : '') + '![[' + t + ']]';
    }
    if (!sameSet(pictures, imagesOf(pa))) {
      changes[K.photo] = pictures[0];
      changes[K.images] = pictures.length > 1 || K.images in pa ? pictures : undefined;
    }
    const seen = new Set(ha.history.map(historyKey)), history = ha.history.concat(hb.history.filter(e => !seen.has(historyKey(e))));
    const unchanged = notes === na && history.length === ha.history.length;
    return FM.stringify({ has: true, entries, body: a.body }, changes, unchanged ? a.body : M.joinHistory(notes, history));
  }

  // ------------------------------------------------------------------ comparing with the vault

  const ITEM_KEYS = [K.value, K.receipt, K.warranty, K.barcode, K.serial, K.imei, K.date, K.newPrice, K.seller, K.category, K.how, ...M.USE_KEYS.map(k => K[k]), ...M.KEEP_KEYS.map(k => K[k]), K.care, K.docs];
  function guessKind(props) {
    const has = k => canon(props[k]).length > 0;
    if (has(K.isbn) || (has(K.author) && (has(K.year) || K.read in props))) return 'book';
    return ITEM_KEYS.some(has) ? 'item' : null;
  }
  function withTag(text, kind) {
    const tag = kind === 'book' ? M.BOOK_TAG : kind === 'item' ? M.TAG : null;
    if (!tag) return text;
    const doc = FM.parse(text), had = M.asList(FM.props(doc)[K.tags]).map(String);
    // the other kind's tag would make it both
    const other = low(kind === 'book' ? M.TAG : M.BOOK_TAG), plain = t => low(t.replace(/^#/, ''));
    const tags = had.filter(t => kind === 'item' || plain(t) !== other);
    if (!tags.some(t => plain(t) === low(tag))) tags.push(tag);
    return tags.length === had.length && tags.every((t, i) => t === had[i]) ? text : FM.stringify(doc, { [K.tags]: tags });
  }
  const asThing = (kind, path, text) => (kind === 'book' ? M.book : M.item)(path, text, null);

  /** The vault's version of [z] and how it was recognised, or null. [free]: things not yet spoken for. */
  function findSame(z, free, byId) {
    if (!byId) {
      let list = free.filter(v => low(M.folderName(v.name)) === low(M.folderName(z.name)));
      // two parts may share a name when they belong to different collections
      if (z.thing.collectionLink) list = list.filter(v => !v.collectionLink || low(M.basename(v.collectionLink)) === low(M.basename(z.thing.collectionLink)));
      const col = v => low(M.basename(v.collectionLink || '')) === low(M.basename(z.thing.collectionLink || ''));
      const hit = list.find(v => v.path === z.path) || list.find(col) || list[0];
      return hit ? { hit, why: 'samme navn' } : null;
    }
    const t = z.thing, meet = (a, b) => a.some(x => b.map(low).includes(low(x)));
    if (z.kind === 'book') {
      const hit = t.isbn && free.find(v => v.isbn && isbnOf(v.isbn) === isbnOf(t.isbn));
      return hit ? { hit, why: 'samme ISBN' } : null;
    }
    for (const [why, test] of [['samme serienummer', v => meet(t.serials, v.serials)], ['samme IMEI', v => meet(t.imeis, v.imeis)], ['samme strekkode', v => t.barcode && t.barcode === v.barcode]]) {
      const hit = free.find(test);
      if (hit) return { hit, why };
    }
    return null;
  }

  /** ISBN-10 and 13 are one book, also where YAML has read a number and lost the zero in front. */
  const isbnOf = v => { const s = String(M.asList(v)[0] ?? '').replace(/[^0-9Xx]/g, ''); return M.isbn13(s.length === 9 ? '0' + s : s) || s; };

  const equalBytes = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

  /**
   * [zip] from open(). [vault]: { files: [{ p, s, m }], items, books, itemsDir, booksDir, filesDir, use, readText(p), readBytes(p) }.
   * [opts]: { kinds: { path: 'item' | 'book' | 'note' | 'files' } chosen by the user, name: the zip's name }.
   * → { things, files, csv, hidden, unsafe }. A thing: { path, name, kind, guessed, match, why, diff, state: 'new' |
   * 'same' | 'clash', choice, picks, files }. A file no note uses: { entry, state, match, choice, path }.
   */
  async function compare(zip, vault, opts) {
    const O = opts || {}, kinds = O.kinds || {}, entries = stripFolder(zip.entries, vault.files);
    const byPath = new Map(entries.map(e => [e.path, e])), resolve = resolver([...byPath.keys()]);
    const things = [], used = new Map(); // entry path → things that use it
    const vaultThings = { item: vault.items, book: vault.books };
    const known = (kind, name) => vaultThings[kind].some(v => low(v.name) === low(name));

    for (const e of entries) if (isNote(e.path)) {
      const text = decodeText(await e.bytes()).replace(/^\uFEFF/, ''), name = M.stem(e.path);
      const tagged = M.item(e.path, text, null) ? 'item' : M.book(e.path, text, null) ? 'book' : null;
      const guess = tagged || guessKind(FM.props(FM.parse(text))) || (known('item', name) ? 'item' : known('book', name) ? 'book' : 'note');
      const kind = kinds[e.path] || guess;
      things.push({ path: e.path, name: M.safeName(name), kind, guessed: !tagged, text: withTag(text, kind), date: e.date, files: [] });
    }
    // Only pictures, receipts and 3D files: each folder becomes a thing, with what is in it.
    if (!things.length) {
      const dirs = new Map();
      for (const e of entries) if (isMedia(e.path)) { const d = M.dirname(e.path); if (!dirs.has(d)) dirs.set(d, []); dirs.get(d).push(e.path); }
      for (const [d, list] of dirs) {
        const name = M.safeName(d ? M.basename(d) : M.stem(O.name || '') || 'Fra zip-fil'), path = M.join(d, name + '.md');
        const kind = kinds[path] || 'item';
        const t = { path, name, kind, guessed: true, made: true, date: null, files: [] };
        list.sort((a, b) => a.localeCompare(b, 'nb', { numeric: true }));
        t.text = withTag(attach('', list), kind);
        things.push(t);
      }
    }
    const real = things.filter(t => t.kind !== 'files');
    const noteAt = new Map(real.map(t => [t.path, t]));
    const usedBy = (p, t) => { if (!used.has(p)) used.set(p, new Set()); used.get(p).add(t); };
    for (const t of real) mapLinks(t.text, x => { const p = resolve(x, t.path); if (p && !isNote(p)) usedBy(p, t); return null; });

    // Which of them the vault has: by name first, then by number.
    for (const t of real) if (t.kind !== 'note') t.thing = asThing(t.kind, t.path, t.text);
    const free = { item: [...vault.items], book: [...vault.books] };
    for (const byId of [false, true]) for (const t of real) if (t.thing && !t.match) {
      const r = findSame(t, free[t.kind], byId);
      if (r) { t.match = r.hit; t.why = r.why; free[t.kind].splice(free[t.kind].indexOf(r.hit), 1); }
    }
    const taken = new Set([...vault.items, ...vault.books].map(v => v.path));
    for (const t of real) if (t.kind === 'note') {
      const own = vault.files.filter(f => isNote(f.p) && !taken.has(f.p));
      const hit = own.find(f => low(f.p) === low(t.path)) || own.find(f => low(M.basename(f.p)) === low(M.basename(t.path)));
      if (hit) { taken.add(hit.p); t.match = { path: hit.p, name: M.stem(hit.p) }; t.why = 'samme navn'; }
    }

    // Files lying in a thing's own folder without a link belong to it; when it has no picture yet they become its pictures.
    const alone = new Map();
    for (const t of real) { const d = M.dirname(t.path); alone.set(d, alone.has(d) ? null : t); }
    for (const e of entries) {
      if (isNote(e.path) || used.has(e.path)) continue;
      let d = M.dirname(e.path), t = null;
      while (d && t === null) { t = alone.has(d) ? alone.get(d) || undefined : null; if (t === null) d = M.dirname(d); }
      if (t && t.kind !== 'note' && !t.made) { e.home = t; if (!t.match && isMedia(e.path)) (t.extra = t.extra || []).push(e.path); }
    }
    for (const t of real) if (t.extra && !imagesOf(FM.props(FM.parse(t.text))).length) {
      t.text = attach(t.text, t.extra);
      for (const p of t.extra) usedBy(p, t);
    }
    for (const [p, set] of used) for (const t of set) t.files.push(byPath.get(p));

    // Files: which the vault has already, byte for byte, and a name nobody else has for the rest.
    const bySize = new Map(), names = new Set(vault.files.map(f => low(M.basename(f.p))));
    for (const f of vault.files) { if (!bySize.has(f.s)) bySize.set(f.s, []); bySize.get(f.s).push(f.p); }
    for (const e of entries) if (!isNote(e.path)) {
      const mine = new Set(), base = low(M.basename(e.path));
      for (const t of used.get(e.path) || (e.home ? [e.home] : [])) if (t.match && vault.use) for (const [f, users] of vault.use.users) if (users.has(t.match.path)) mine.add(f);
      // with the same name anywhere; with another name only among the files of the same thing
      const cand = (bySize.get(e.size) || []).filter(p => !isNote(p) && (low(M.basename(p)) === base || mine.has(p)))
        .sort((x, y) => (mine.has(y) - mine.has(x)) || (low(M.basename(y)) === base) - (low(M.basename(x)) === base));
      if (cand.length) { const b = await e.bytes(); for (const p of cand) if (equalBytes(b, await vault.readBytes(p))) { e.twin = p; break; } }
      if (e.twin) { e.name = M.basename(e.twin); continue; }
      const clean = M.safeName(M.stem(e.path)) + (M.ext(e.path) ? '.' + M.ext(e.path) : '');
      e.name = M.freePath('', low(clean) === base ? M.basename(e.path) : clean, n => names.has(low(n)));
      names.add(low(e.name));
    }

    const model = { things, files: [], csv: [], hidden: zip.hidden, unsafe: zip.unsafe, resolve, byPath, noteAt };
    for (const t of real) {
      t.picks = {};
      if (!t.match) { t.state = 'new'; t.choice = 'add'; continue; }
      t.mine = await vault.readText(t.match.path);
      t.theirs = finalText(model, t, x => x.match ? x.match.name : x.name);
      t.diff = differences(t.mine, t.theirs);
      t.state = t.diff.length ? 'clash' : 'same';
      t.gives = t.diff.some(d => d.kind === 'add') || merge(t.mine, t.theirs) !== t.mine;
      t.choice = t.state === 'same' || !t.gives ? 'mine' : 'merge';
      const f = vault.files.find(x => x.p === t.match.path);
      t.mineDate = f && f.m ? new Date(f.m) : null;
    }
    for (const e of entries) {
      if (isNote(e.path) || used.has(e.path)) continue;
      if (isCsv(e.path)) model.csv.push(e);
      const at = vault.files.find(f => low(f.p) === low(e.path)) || vault.files.find(f => low(M.basename(f.p)) === low(M.basename(e.path)));
      model.files.push({ entry: e, state: e.twin ? 'same' : at ? 'clash' : 'new', match: at ? at.p : null, choice: e.twin || at ? 'mine' : 'add' });
    }
    return model;
  }

  /** The folder around everything ("Mitt hvelv/…") is dropped, unless the vault has a folder with that name. */
  function stripFolder(entries, files) {
    const top = new Set(files.map(f => low(f.p.split('/')[0])));
    for (let k = 0; k < 4; k++) {
      const first = new Set(entries.map(e => e.path.includes('/') ? e.path.split('/')[0] : ''));
      if (first.size !== 1 || first.has('')) break;
      const d = [...first][0], inner = entries.map(e => e.path.slice(d.length + 1)).filter(p => p.includes('/')).map(p => p.split('/')[0]);
      if (top.has(low(d)) || !inner.some(p => top.has(low(p)) || (!files.length && /inventarium/i.test(p)))) break;
      entries = entries.map(e => Object.assign({}, e, { path: e.path.slice(d.length + 1) }));
    }
    return entries.map(e => Object.assign({}, e));
  }

  /** Puts files on a note that has none: pictures, receipts (PDF) and 3D files. */
  function attach(text, paths) {
    const doc = FM.parse(text), had = FM.props(doc), ch = {};
    const pics = paths.filter(M.isImage).map(M.wikilink), pdfs = paths.filter(M.isPdf).map(M.wikilink), models = paths.filter(p => M.MODEL_FILE.test(p)).map(M.wikilink);
    if (pics.length) { ch[K.photo] = pics[0]; if (pics.length > 1) ch[K.images] = pics; }
    for (const [key, list] of [[K.receipt, pdfs], [K.models, models]]) if (list.length && !canon(had[key]).length) ch[key] = list.length > 1 ? list : list[0];
    return FM.stringify(doc, ch);
  }

  /** The zip's note with every link pointing at the names things get in the vault. [nameOf](thing) → its name there. */
  function finalText(model, t, nameOf) {
    return mapLinks(t.text, x => {
      const p = model.resolve(x, t.path);
      if (!p) return null;
      if (!isNote(p)) return model.byPath.get(p).name;
      const other = model.noteAt.get(p);
      return other ? nameOf(other) : null;
    });
  }

  // ------------------------------------------------------------------ what to write

  /**
   * The choices made in [model] → { steps: [{ label, choice, files: [{ entry, path }], path, text, replace, trash }], counts }.
   * A step's files are written first, then [replace] (the old version) goes to the trash and [text] to [path], and last
   * the files that only the old version used go to the trash.
   */
  function plan(model, vault) {
    const paths = new Set(vault.files.map(f => low(f.p))), names = new Set(vault.files.filter(f => isNote(f.p)).map(f => low(M.basename(f.p))));
    const real = model.things.filter(t => t.kind !== 'files'), dest = new Map(), final = new Map();
    // An empty vault takes the zip's own layout.
    const zipItems = real.filter(t => t.kind === 'item').map(t => t.thing), zipBooks = real.filter(t => t.kind === 'book' && !t.thing.collectionLink);
    const itemsDir = !vault.items.length && zipItems.length ? M.itemsFolder(zipItems, vault.itemsDir) || vault.itemsDir : vault.itemsDir;
    const booksDir = vault.books.length || !zipBooks.length ? (itemsDir === vault.itemsDir ? vault.booksDir : M.join(M.dirname(itemsDir), 'Bøker')) : M.container(zipBooks[0].path) || vault.booksDir;
    const filesDir = itemsDir === vault.itemsDir ? vault.filesDir : M.join(M.dirname(itemsDir), 'Filer');
    const writes = t => t.choice === 'add' || t.choice === 'both' || t.choice === 'zip' || t.choice === 'merge';
    const place = t => {
      if (dest.has(t)) return dest.get(t);
      if (t.match && t.choice !== 'both') { dest.set(t, t.match.path); final.set(t, t.match.name); return t.match.path; }
      if (!writes(t)) { final.set(t, t.name); return null; }
      let dir = t.kind === 'book' ? booksDir : itemsDir;
      const link = t.thing && t.thing.collectionLink;
      if (link) {
        const p = model.resolve(link, t.path), col = p && model.noteAt.get(p), known = col ? null : vault.items.find(v => low(v.name) === low(M.stem(M.basename(link) + '.md')));
        const colPath = col && col !== t && !(col.thing && col.thing.collectionLink) ? place(col) : known ? known.path : null;
        if (t.kind === 'book') { if (colPath) dir = M.booksIn(booksDir, M.stem(colPath)); }
        else if (colPath) dir = M.partsFolder(colPath);
      }
      let path, name = t.name, n = 1;
      for (;;) {
        path = t.kind === 'note' ? M.join(M.dirname(t.path), name + '.md') : M.notePath(dir, name);
        if (!paths.has(low(path)) && !(t.choice === 'both' && names.has(low(name + '.md')))) break;
        name = t.name + ' ' + ++n;
      }
      paths.add(low(path)); names.add(low(name + '.md'));
      dest.set(t, path); final.set(t, name);
      return path;
    };
    // collections before their parts, so the parts know where to go
    for (const t of [...real].sort((a, b) => !!(a.thing && a.thing.collectionLink) - !!(b.thing && b.thing.collectionLink))) place(t);

    const steps = [], texts = new Map();
    for (const t of real) if (writes(t)) {
      const theirs = finalText(model, t, x => final.get(x) || x.name);
      texts.set(t, t.choice === 'merge' ? merge(t.mine, theirs, t.picks) : theirs);
    }
    const linked = text => new Set(M.linksIn(text).map(l => low(M.basename(l.target))));
    const wants = new Map([...texts].map(([t, text]) => [t, linked(text)]));
    const wantedBy = e => [...wants].filter(([t, set]) => t.files.includes(e) && set.has(low(e.name))).map(([t]) => t);
    const kept = new Set([...wants.values()].flatMap(s => [...s]));
    const written = new Set();
    const threeOnly = text => { const d = FM.parse(text); return M.threeOnly(FM.props(d), d.body); };
    for (const [t, text] of texts) {
      if (t.choice === 'merge' && text === t.mine) continue;
      const path = dest.get(t), step = { label: final.get(t), kind: t.kind, choice: t.choice, files: [], path, text, replace: t.choice === 'zip' || t.choice === 'merge' ? path : null, trash: [] };
      const three = t.kind === 'note' || !M.ownFolder(path) ? new Set() : threeOnly(text);
      for (const e of t.files) {
        if (e.twin || written.has(e) || !wants.get(t).has(low(e.name))) continue;
        written.add(e);
        const own = t.kind === 'note' ? M.dirname(e.path) : M.ownFolder(path) || filesDir;
        step.files.push({ entry: e, path: M.join(wantedBy(e).length > 1 && t.kind !== 'note' ? filesDir : three.has(low(e.name)) ? M.join(own, M.THREE_DIR) : own, e.name) });
      }
      if (t.choice === 'zip' && vault.use) for (const [f, users] of vault.use.users) {
        if (users.size === 1 && users.has(path) && !vault.use.pinned.has(f) && !kept.has(low(M.basename(f)))) step.trash.push(f);
      }
      steps.push(step);
    }
    for (const f of model.files) if (writes(f)) {
      const e = f.entry, home = e.home && dest.get(e.home), dir = M.dirname(e.path);
      const known = vault.files.some(v => v.p.startsWith(dir + '/'));
      const to = f.choice === 'zip' ? f.match : M.join(home ? M.ownFolder(home) || filesDir : isMedia(e.path) && !(dir && known) ? filesDir : dir, e.name);
      steps.push({ label: M.basename(to), kind: 'file', choice: f.choice, files: [{ entry: e, path: to }], replace: f.choice === 'zip' ? f.match : null, trash: [] });
    }
    return { steps };
  }

  /** Carries the steps out on [store]. One that fails is put back as it was, and the rest go on. → { done, failed: [{ label, error }] } */
  async function run(steps, store, onStep) {
    const done = [], failed = [];
    let n = 0;
    for (const s of steps) {
      onStep && onStep(n++, s);
      let old = null;
      try {
        const files = s.kind === 'file' && s.replace ? [] : s.files;
        for (const f of files) await store.writeBlob(f.path, new Blob([await f.entry.bytes()]));
        if (s.replace) { old = await store.readBlob(s.replace); old = new Blob([await old.arrayBuffer()]); await store.trash(s.replace); }
        if (s.kind === 'file' && s.replace) await store.writeBlob(s.replace, new Blob([await s.files[0].entry.bytes()]));
        else if (s.text !== undefined) await store.writeText(s.path, s.text);
        old = null;
        for (const f of s.trash) await store.trash(f);
        done.push(s);
      } catch (e) {
        if (old) try { await store.writeBlob(s.replace, old); } catch (_) {}
        failed.push({ label: s.label, error: e.message || String(e) });
      }
    }
    return { done, failed };
  }

  const api = { open, compare, differences, merge, plan, run, mapLinks, cleanPath, decodeName };
  if (node) module.exports = api;
  else root.ZipImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
