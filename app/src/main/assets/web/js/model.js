/* Inventarium — the inventory read from a vault: which notes are items, what their properties mean,
 * how [[links]] find their files. No screen and no storage here, so it can be tested on its own.
 */
(function (root) {
  'use strict';
  const FM = (typeof module !== 'undefined' && module.exports) ? require('./frontmatter.js') : root.Frontmatter;

  const K = {
    place: 'Plassering', photo: 'Photo', images: 'Bilder', value: 'Verdi (kr)',
    date: 'Anskaffelse', receipt: 'Kvittering/Bankutskrift', tags: 'tags',
  };
  const TAG = 'Inventarium';
  const IMAGE = /\.(png|jpe?g|webp|gif|avif|heic|bmp|svg)$/i;

  const basename = p => String(p).split('/').pop();
  const dirname = p => { const i = String(p).lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); };
  const stem = p => basename(p).replace(/\.[^.]+$/, '');
  const ext = p => { const m = /\.([^./]+)$/.exec(String(p)); return m ? m[1].toLowerCase() : ''; };
  const isImage = p => IMAGE.test(String(p));
  const isPdf = p => ext(p) === 'pdf';
  const join = (a, b) => (a ? a + '/' : '') + b;

  /** "[[Sony.jpeg]]", "![[Sony.jpeg|200]]" or "Sony.jpeg" → "Sony.jpeg". */
  function linkTarget(v) {
    if (v === null || v === undefined) return '';
    const s = String(v).trim();
    const m = /^!?\[\[([^\]]*)\]\]$/.exec(s);
    const t = m ? m[1] : s;
    return t.split('|')[0].split('#')[0].trim();
  }
  const wikilink = name => '[[' + name + ']]';

  /** Looks files up the way Obsidian resolves links: by path, else by name anywhere in the vault. */
  function fileIndex(paths) {
    const byName = new Map();
    const all = new Set(paths);
    for (const p of paths) {
      const k = basename(p).toLowerCase();
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(p);
    }
    function resolve(target, from) {
      const t = linkTarget(target);
      if (!t) return null;
      if (all.has(t)) return t;
      const tries = ext(t) ? [t] : [t + '.md', t];
      for (const name of tries) {
        if (name.includes('/')) {
          const hit = [...all].find(p => p.toLowerCase().endsWith('/' + name.toLowerCase()) || p.toLowerCase() === name.toLowerCase());
          if (hit) return hit;
        }
        const list = byName.get(basename(name).toLowerCase());
        if (list && list.length) {
          const here = from ? list.find(p => dirname(p) === dirname(from)) : null;
          return here || list[0];
        }
      }
      return null;
    }
    return { resolve, has: p => all.has(p), paths: () => [...all] };
  }

  const asList = v => v === null || v === undefined || v === '' ? [] : (Array.isArray(v) ? v : [v]);

  function hasTag(props) {
    return asList(props[K.tags]).some(t => String(t).replace(/^#/, '').toLowerCase() === TAG.toLowerCase());
  }

  function num(v) {
    if (typeof v === 'number') return v;
    if (v === null || v === undefined || v === '') return null;
    const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }

  function isoDate(v) {
    if (!v) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    return m ? m[0] : null;
  }

  /** One note → an item, or null when it is not part of the inventory. */
  function item(path, text, idx) {
    const doc = FM.parse(text);
    const props = FM.props(doc);
    if (!hasTag(props)) return null;
    const imgsRaw = asList(props[K.images]).length ? asList(props[K.images]) : asList(props[K.photo]);
    const images = imgsRaw.map(r => ({ link: linkTarget(r), path: idx ? idx.resolve(r, path) : null })).filter(x => x.link);
    const receipts = asList(props[K.receipt]).map(r => ({ link: linkTarget(r), path: idx ? idx.resolve(r, path) : null })).filter(x => x.link);
    return {
      path, name: stem(path), doc, props, body: doc.body,
      value: num(props[K.value]),
      date: isoDate(props[K.date]),
      places: asList(props[K.place]).map(String).filter(Boolean),
      images, receipts,
    };
  }

  /** The folder most items are in, where new items go. */
  function itemsFolder(items, fallback) {
    return mostCommon(items.map(i => dirname(i.path))) ?? fallback ?? 'Inventarium';
  }

  /** The folder the attachments are in (photos and receipts), where new ones go. */
  function filesFolder(items, itemsDir) {
    const dirs = [];
    for (const i of items) for (const f of [...i.images, ...i.receipts]) if (f.path) dirs.push(dirname(f.path));
    const common = mostCommon(dirs.filter(d => d !== itemsDir));
    if (common !== undefined) return common;
    return join(dirname(itemsDir), 'Filer');
  }

  function mostCommon(list) {
    const n = new Map();
    for (const x of list) n.set(x, (n.get(x) || 0) + 1);
    let best, bn = 0;
    for (const [k, v] of n) if (v > bn) { best = k; bn = v; }
    return best;
  }

  // ------------------------------------------------------------------ numbers, dates, names

  const nbNum = new Intl.NumberFormat('nb-NO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const nbNum2 = new Intl.NumberFormat('nb-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  /** 16990 → "16 990 kr", 1341.88 → "1 341,88 kr". */
  function kr(n, opts) {
    if (n === null || n === undefined) return '–';
    const whole = Math.abs(n - Math.round(n)) < 0.005;
    const s = (whole && !(opts && opts.decimals) ? nbNum.format(Math.round(n)) : nbNum2.format(n)).replace(/[  ]/g, ' ');
    return opts && opts.bare ? s : s + ' kr';
  }
  const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
  function dateLong(iso) {
    const d = isoDate(iso); if (!d) return '';
    const [y, m, day] = d.split('-').map(Number);
    return day + '. ' + MONTHS[m - 1] + ' ' + y;
  }
  function dateShort(iso) {
    const d = isoDate(iso); if (!d) return '';
    const [y, m, day] = d.split('-');
    return day + '.' + m + '.' + y;
  }
  /** A moment → "8. desember 2026 kl. 14.12". */
  function stamp(date) {
    const d = date || new Date();
    const p = n => String(n).padStart(2, '0');
    return d.getDate() + '. ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ' kl. ' + p(d.getHours()) + '.' + p(d.getMinutes());
  }

  /** A name that is safe as a file name on every system and in an Obsidian link. */
  function safeName(name) {
    return String(name || '').replace(/[\\/:*?"<>|#^\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Uten navn';
  }

  /** A path not in [taken]: "Filer/Sony.jpg", "Filer/Sony 2.jpg", … */
  function freePath(dir, name, taken) {
    const e = ext(name), s = e ? name.slice(0, -(e.length + 1)) : name;
    let p = join(dir, name), n = 1;
    while (taken(p)) { n++; p = join(dir, s + ' ' + n + (e ? '.' + e : '')); }
    return p;
  }

  const SORTS = {
    'value-desc': (a, b) => (b.value ?? -1) - (a.value ?? -1) || a.name.localeCompare(b.name, 'nb'),
    'value-asc': (a, b) => (a.value ?? Infinity) - (b.value ?? Infinity) || a.name.localeCompare(b.name, 'nb'),
    'name': (a, b) => a.name.localeCompare(b.name, 'nb'),
    'date-desc': (a, b) => (b.date || '').localeCompare(a.date || '') || a.name.localeCompare(b.name, 'nb'),
    'date-asc': (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.name.localeCompare(b.name, 'nb'),
  };
  const SORT_NAMES = {
    'value-desc': 'Verdi, høyest først', 'value-asc': 'Verdi, lavest først', 'name': 'Navn, A–Å',
    'date-desc': 'Anskaffet, nyeste først', 'date-asc': 'Anskaffet, eldste først',
  };

  function total(items) { return items.reduce((s, i) => s + (i.value || 0), 0); }

  function places(items) {
    const m = new Map();
    for (const i of items) for (const p of i.places) {
      if (!m.has(p)) m.set(p, { name: p, count: 0, value: 0 });
      const e = m.get(p); e.count++; e.value += i.value || 0;
    }
    return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'nb'));
  }

  function matches(i, q) {
    if (!q) return true;
    const hay = (i.name + ' ' + i.places.join(' ') + ' ' + i.body).toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
  }

  /** Writes an item's properties back to its note text. [form] holds the edited values. */
  function noteText(it, form) {
    const doc = it ? it.doc : FM.parse('');
    const had = it ? it.props : {};
    const ch = {};
    ch[K.place] = form.places.length ? form.places : (K.place in had ? [] : undefined);
    const imgs = form.images.map(wikilink);
    ch[K.photo] = imgs.length ? imgs[0] : (K.photo in had ? undefined : undefined);
    ch[K.images] = imgs.length > 1 || (K.images in had && imgs.length) ? imgs : undefined;
    ch[K.value] = form.value === null ? (K.value in had ? null : undefined) : form.value;
    ch[K.date] = form.date || (K.date in had ? null : undefined);
    ch[K.receipt] = form.receipts.length === 0 ? (K.receipt in had ? undefined : undefined)
      : form.receipts.length === 1 ? wikilink(form.receipts[0]) : form.receipts.map(wikilink);
    const tags = asList(had[K.tags]).map(String);
    if (!tags.some(t => t.replace(/^#/, '').toLowerCase() === TAG.toLowerCase())) tags.push(TAG);
    ch[K.tags] = tags;
    return FM.stringify(doc, ch, form.body);
  }

  const api = {
    K, TAG, basename, dirname, stem, ext, isImage, isPdf, join, linkTarget, wikilink, fileIndex, item,
    itemsFolder, filesFolder, kr, dateLong, dateShort, stamp, safeName, freePath, SORTS, SORT_NAMES,
    total, places, matches, noteText, num, isoDate, asList,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Model = api;
})(typeof window !== 'undefined' ? window : globalThis);
