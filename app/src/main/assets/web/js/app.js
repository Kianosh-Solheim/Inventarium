/* Inventarium — the app's screens: overview (list, table, cards), an item with its gallery, the edit
 * form, export and settings. One page, routed by the address's #hash. Works the same on the phone
 * (inside the app) and on a computer (Chrome or Edge, with the vault folder opened in the browser).
 */
(function () {
  'use strict';
  const P = window.Plan;
  const L = window.Policy;
  const M = window.Model;
  const FM = window.Frontmatter;
  const X = window.Exporter;
  const R = window.Report;

  const SETTINGS = '.inventarium/innstillinger.json';
  const S = {
    store: null, files: [], fileMap: new Map(), idx: null, items: [], out: [], used: [], gone: [], shop: { path: null, text: '', entries: [] }, pick: null, byPath: new Map(), books: [], bookByPath: new Map(), booksOf: new Map(), partsOf: new Map(), booksDir: 'Inventarium/Bøker',
    colMode: localStorage.getItem('inv.colMode') || 'samlet',
    bookGroup: localStorage.getItem('inv.bookGroup') || 'collection', bookSort: localStorage.getItem('inv.bookSort') || 'author', bookView: localStorage.getItem('inv.bookView') || 'grid', bq: '',
    settings: { name: 'Inventarium', owner: 'Kianosh F. Solheim', logo: null, rates: {}, warnDays: 60, lookup: true }, itemsDir: 'Inventarium', filesDir: 'Filer',
    view: localStorage.getItem('inv.view') || 'list', sort: localStorage.getItem('inv.sort') || 'value-desc',
    suggestions: [], assistantKeys: null, newKey: null,
    place: null, gift: {}, giftBook: false, q: '', onlyMissing: false, loading: false, error: null, draft: null,
  };
  const wide = window.matchMedia('(min-width: 1000px)');

  // ------------------------------------------------------------------ small DOM helpers

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.setAttribute('style', v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') e.innerHTML = v;
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    back: '<path d="m15 5-7 7 7 7"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    export: '<path d="M12 3v12M7 8l5-5 5 5M5 15v5h14v-5"/>',
    import: '<path d="M12 3v12M7 10l5 5 5-5M5 15v5h14v-5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="m21 17-5-5-8 7"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    left: '<path d="m14 6-6 6 6 6"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    scan: '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M7 9v6M10 9v6M13 9v6M16 9v6"/>',
    book: '<path d="M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h9"/>',
    door: '<path d="M6 21V3h12v18M3 21h18"/><path d="M14.5 12v.01"/>',
    chart: '<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>',
    cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
  };
  const icon = (name, size) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); if (size) { s.style.width = size + 'px'; s.style.height = size + 'px'; } s.innerHTML = ICONS[name]; return s; };

  const ownerLine = () => S.settings.owner ? h('div', { class: 'owner' }, S.settings.owner) : null;
  function crest(size) {
    const wrap = h('span', { class: 'crest', style: size ? `width:${size}px;height:${Math.round(size * 1.2)}px` : null });
    if (S.settings.logo && S.fileMap.has(S.settings.logo)) { const im = h('img', { alt: 'Logo' }); setSrc(im, S.settings.logo); wrap.append(im); }
    else wrap.append(h('img', { src: 'shield.svg', alt: 'Våpenskjold' }));
    return wrap;
  }

  /** Points an <img> at a vault file. */
  function setSrc(img, path) {
    const f = S.fileMap.get(path);
    const u = S.store.url(path, f && f.m);
    if (u) { img.src = u; return; }
    if (S.store.urlAsync) S.store.urlAsync(path).then(x => { img.src = x; }).catch(() => {});
  }
  function thumb(item, cls) {
    const p = pics(item)[0];
    if (!p) return h('span', { class: (cls || 'thumb') + ' none', 'aria-hidden': 'true' }, icon('photo', 22));
    const im = h('img', { class: cls || 'thumb', alt: '', loading: 'lazy' }); setSrc(im, p.path); return im;
  }

  // ------------------------------------------------------------------ collections of things

  /** The parts of a collection (empty for anything else). */
  function partsOf(it) { return S.partsOf.get(it.path) || []; }
  /** The pictures to show: an item's own, or for a part without any, its collection's. */
  function pics(it) {
    const own = it.images.filter(x => x.path);
    return own.length || !it.parent ? own : it.parent.images.filter(x => x.path);
  }
  /** The receipts that cover an item: its own, or for a part without any, the one shared with its collection. */
  function receiptsFor(it) { return it.receipts.length || !it.parent ? it.receipts : it.parent.receipts; }
  /** The value shown for an item: a collection is worth its own price, or what its parts add up to. */
  function shownValue(it) { return it.parts ? M.groupValue(it, it.parts) : it.value; }
  /** In the list: shown together, a collection carries its parts' value; shown one by one, only its own price. */
  function listValue(it) { return S.place === GIFTS || S.colMode === 'samlet' ? shownValue(it) : it.value; }
  /** The sum under a list. Shown together, a collection carries its parts; shown one by one, nothing counts twice. */
  function listTotal(list) {
    if (S.place === GIFTS) { const on = new Set(list.map(i => i.path)); return list.reduce((s, i) => s + (i.collection && on.has(i.collection) ? 0 : shownValue(i) || 0), 0); }
    return list.some(i => i.parent) ? M.total(M.counted(list, [], S.items)) : list.reduce((s, i) => s + (listValue(i) || 0), 0);
  }
  function subline(i) {
    const n = partsOf(i).length, b = (S.booksOf.get(i.path) || []).length;
    const sum = n && S.colMode !== 'samlet' && i.value === null && shownValue(i) !== null ? ', ' + M.kr(shownValue(i)) + ' til sammen' : '';
    return [n ? n + (n === 1 ? ' del' : ' deler') + sum : null, b ? bookCount(b) : null, i.parent ? 'Del av ' + i.parent.name : null, i.lentTo ? 'Utlånt til ' + i.lentTo : null,
      i.goneHow ? M.goneText(i) : i.usedUp ? 'Brukt opp ' + M.dateLong(i.usedUp) : [i.count !== null && i.count !== undefined ? amountText(i.count) + ' stk.' : null, P.isLow(i) ? 'snart tomt' : null, i.bestBefore ? 'Best før ' + M.dateShort(i.bestBefore) : M.drinkState(i) ? drinkText(i) : null].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  }
  const amountText = n => String(n).replace('.', ',');
  /** How long before best before the app says so. */
  const bestDays = () => S.settings.bestDays ?? 14;
  /** Where a bottle is in its years, in words. */
  function drinkText(i) {
    const s = M.drinkState(i);
    return s === 'wait' ? 'Bør ligge til ' + i.drinkFrom : s === 'past' ? 'Burde vært drukket innen ' + i.drinkTo : s === 'last' ? 'Bør drikkes i år'
      : s === 'ready' ? 'Klar til å drikkes' + (i.drinkTo ? ', helst innen ' + i.drinkTo : '') : '';
  }
  /** "går ut på dato i morgen", for the notice in the overview. */
  const useText = u => u.days === null ? (u.state === 'last' ? 'bør drikkes i år' : 'burde vært drukket innen ' + u.item.drinkTo)
    : u.days < 0 ? 'gikk ut på dato ' + M.dateLong(u.by) : 'går ut på dato ' + whenText(u.days);
  /** Items that can be moved into [col]: not itself, not a part, not a collection. */
  const movable = col => S.items.filter(i => i !== col && !i.parent && !i.parts && !S.booksOf.has(i.path));

  /**
   * Puts [item] into the collection [col] (or takes it out, with null): the Samling link is written, and the
   * note moves to the collection's folder (or back beside the collection). The old file goes to the trash.
   */
  async function setCollection(item, col) {
    const plan = M.relocation(item, col ? M.partsFolder(col.path) : item.parent ? M.container(item.parent.path) : M.container(item.path), item.name, S.files.map(f => f.p), S.use);
    const text = FM.stringify(item.doc, { [M.K.collection]: col ? M.wikilink(col.name) : undefined }, item.body);
    await relocate(plan);
    await S.store.writeText(plan.path, text);
    return plan.path;
  }

  /** Carries out a plan from M.relocation. The note goes last, so a stop halfway leaves it where it was, links intact. */
  async function relocate(plan) {
    for (const [from, to] of plan.moves) {
      // within one folder (only capitals changed) a rename is safe where capitals don't tell files apart
      if (M.dirname(from) === M.dirname(to)) await S.store.rename(from, M.basename(to)); else await S.store.move(from, to);
    }
    // the folders this emptied, innermost first; prune leaves any with something in it
    if (plan.from) {
      const dirs = new Set([plan.from]);
      for (const [from] of plan.moves) for (let d = M.dirname(from); d.startsWith(plan.from + '/'); d = M.dirname(d)) dirs.add(d);
      for (const d of [...dirs].sort((x, y) => y.length - x.length)) await S.store.prune(d);
    }
    await openBases(M.dirname(plan.folder));
  }
  /** Obsidian tables that show only what lies directly in [dir] would lose a note that gets its own folder. */
  async function openBases(dir) {
    for (const b of S.bases) {
      const text = M.baseWithFolders(b.text, dir);
      if (text !== b.text) { await S.store.writeText(b.path, text); b.text = text; }
    }
  }

  /** After a collection is renamed: its parts and books link to the new name. */
  async function relinkParts(oldPath, newName, moves) {
    const now = new Map(moves || []);
    const kids = [...(S.partsOf.get(oldPath) || []), ...(S.booksOf.get(oldPath) || [])];
    for (const k of kids) await S.store.writeText(now.get(k.path) || k.path, FM.stringify(k.doc, { [M.K.collection]: M.wikilink(newName) }, k.body));
  }

  function toast(text) {
    const t = h('div', { class: 'toast', role: 'status' }, text);
    document.body.append(t); setTimeout(() => t.remove(), 3200);
  }

  function ask(text, okLabel, danger) {
    return new Promise(res => {
      const d = h('dialog', { class: 'ask' });
      const done = v => { d.close(); d.remove(); res(v); };
      d.append(h('p', {}, text), h('div', { class: 'acts' },
        h('button', { class: 'btn small ghost', onclick: () => done(false) }, 'Avbryt'),
        h('button', { class: 'btn small primary', style: null, onclick: () => done(true) }, okLabel)));
      d.addEventListener('cancel', () => done(false));
      document.body.append(d); d.showModal();
    });
  }

  // ------------------------------------------------------------------ loading the vault

  async function load() {
    S.loading = true;
    try {
      S.files = await S.store.list();
      S.fileMap = new Map(S.files.map(f => [f.p, f]));
      S.idx = M.fileIndex(S.files.map(f => f.p));
      const notes = S.files.filter(f => /\.md$/i.test(f.p));
      const items = [], books = [], texts = [];
      let i = 0;
      async function next() {
        while (i < notes.length) {
          const f = notes[i++];
          try {
            const text = await S.store.readText(f.p);
            texts.push({ path: f.p, text });
            const it = M.item(f.p, text, S.idx);
            if (it) items.push(it);
            else { const b = M.book(f.p, text, S.idx); if (b) books.push(b); }
          } catch (_) {}
        }
      }
      await Promise.all([next(), next(), next(), next()]);
      S.bases = [];
      const others = [];
      for (const f of S.files) if (/\.(base|canvas)$/i.test(f.p)) {
        try { const text = await S.store.readText(f.p); others.push(text); if (/\.base$/i.test(f.p)) S.bases.push({ path: f.p, text }); } catch (_) {}
      }
      S.use = M.fileUse(texts, S.idx, others);
      // What is used up, sold or lost stays in the vault and can be found, but is no longer part of what is owned.
      S.items = items.filter(x => !M.isGone(x));
      S.out = items.filter(M.isGone);
      S.used = S.out.filter(x => !x.goneHow);
      S.gone = S.out.filter(x => x.goneHow);
      S.byPath = new Map(items.map(x => [x.path, x]));
      // Collections of things: a part links to its collection with Samling. One level only, so a collection
      // that is itself a part does not take parts.
      S.partsOf = new Map();
      for (const x of items) { x.parent = null; x.parts = null; }
      for (const x of items) {
        const c = x.collection ? S.byPath.get(x.collection) : null;
        if (!c || c.collection) { x.collection = null; continue; }
        // what is left of a collection that is sold stands on its own
        if (M.isGone(c) && !M.isGone(x)) { x.collection = null; continue; }
        x.parent = c;
        if (M.isGone(x)) continue;
        if (!S.partsOf.has(c.path)) S.partsOf.set(c.path, []);
        S.partsOf.get(c.path).push(x);
      }
      for (const [k, list] of S.partsOf) { list.sort((a, b) => a.name.localeCompare(b.name, 'nb')); S.byPath.get(k).parts = list; }
      S.books = books;
      S.bookByPath = new Map(books.map(b => [b.path, b]));
      S.booksOf = new Map();
      for (const b of books) if (b.collection && S.byPath.has(b.collection)) { if (!S.booksOf.has(b.collection)) S.booksOf.set(b.collection, []); S.booksOf.get(b.collection).push(b); }
      for (const list of S.booksOf.values()) list.sort(M.BOOK_SORTS.title);
      S.itemsDir = M.itemsFolder(items, guessItemsDir());
      S.filesDir = M.filesFolder(items, S.itemsDir);
      const loose = books.filter(b => !b.collection).map(b => M.container(b.path));
      S.booksDir = loose.length ? loose.sort((a, b) => a.length - b.length)[0] : M.join(M.dirname(S.itemsDir), 'Bøker');
      if (S.fileMap.has(SETTINGS)) {
        try { S.settings = Object.assign({ name: 'Inventarium', owner: 'Kianosh F. Solheim', logo: null, rates: {}, warnDays: 60, lookup: true }, JSON.parse(await S.store.readText(SETTINGS))); } catch (_) {}
      }
      await loadShop();
      await loadSuggestions();
      S.error = null;
    } catch (e) {
      S.error = e.message || String(e);
    }
    S.loading = false;
  }

  function guessItemsDir() {
    const dirs = new Set(S.files.map(f => M.dirname(f.p)));
    for (const d of dirs) if (/inventarium/i.test(d)) return d;
    return 'Inventarium';
  }

  async function saveSettings() {
    await S.store.writeText(SETTINGS, JSON.stringify(S.settings, null, 2));
  }

  // ------------------------------------------------------------------ routing

  function route() {
    const hsh = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    const [kind, ...rest] = hsh.split('/');
    return { kind: kind || 'home', arg: rest.join('/') };
  }
  const go = (kind, arg) => { location.hash = '#/' + kind + (arg ? '/' + arg.split('/').map(encodeURIComponent).join('/') : ''); };
  const itemHref = p => '#/i/' + p.split('/').map(encodeURIComponent).join('/');

  window.inv = {
    /** The Android back button: true when the page went back itself. */
    back() {
      const r = route();
      const ov = [...document.querySelectorAll('.overlay')].pop();
      if (ov) { ov.remove(); return true; }
      if (S.spreadNav && document.querySelector('.spread-ov')) { closeSpread(); return true; }
      if (r.kind === 'home') return false;
      if (r.kind === 'e') go('i', r.arg);
      else if (r.kind === 'be') go('b', r.arg);
      else if ((r.kind === 'b' || r.kind === 'nybok') && S.giftBook) go('');
      else if (r.kind === 'b' || r.kind === 'nybok' || r.kind === 'importer') go('boker');
      else go('');
      return true;
    },
    onNative(name, data) {
      if (name === 'update') onUpdate(data);
      if (name === 'shared') receiveShared();
      if (name === 'rooms') onRooms(data);
      if (name === 'share' && route().kind === 'innstillinger') loadSuggestions().then(render);
      // an assistant suggested something, or a browser answered it
      if (name === 'share' && ['home', 'forslag'].includes(route().kind) && !S.draft) { const n = S.suggestions.length; loadSuggestions().then(() => { if (S.suggestions.length !== n) return load().then(render); }); }
    },
    /** The phone no longer knows this browser (signed out there, or the session ran out). */
    signedOut() { if (!S.signedOutShown) { S.signedOutShown = true; render(); } },
  };

  // ------------------------------------------------------------------ updates (Android)

  /** The bar that offers a new version. One at a time; "Senere" hides it until the next start. */
  function updateBar(version) {
    document.querySelector('.updbar')?.remove();
    if (S.updateDismissed) return;
    const bar = h('div', { class: 'updbar', role: 'status' },
      h('span', {}, 'Versjon ' + version + ' er klar.'),
      h('button', { class: 'btn small ghost', onclick: () => { S.updateDismissed = true; bar.remove(); } }, 'Senere'),
      h('button', { class: 'btn small primary', onclick: () => installUpdate() }, 'Installer'));
    document.body.append(bar);
  }

  async function installUpdate() {
    if (S.draft && !await ask('Appen starter på nytt under installasjonen. Endringer som ikke er lagret går tapt.', 'Installer')) return;
    document.querySelector('.updbar')?.remove();
    S.store.update.install();
  }

  function onUpdate(d) {
    S.update = d;
    if (d.state === 'downloading') toast('Laster ned versjon ' + d.version + ' …');
    else if (d.state === 'installing') toast('Installerer versjon ' + d.version + ' …');
    else if (d.state === 'allow') toast('Slå på «Tillat fra denne kilden» for Inventarium, og trykk Installer igjen.');
    else if (d.state === 'error') toast('Oppdatering: ' + d.error);
    if (route().kind === 'innstillinger') render();
  }

  async function checkUpdateOnStart() {
    const U = S.store.update;
    if (!U) return;
    const c = U.config();
    if (c.updatedFrom) { toast('Oppdatert til versjon ' + c.current); U.setConfig({ seenUpdated: true }); }
    if (!c.auto) return;
    if (c.available) { updateBar(c.available); return; }
    if (Date.now() - c.last < 12 * 3600e3) return;
    const r = await U.check().catch(() => null);
    if (r && r.ok && r.state === 'available') updateBar(r.version);
  }

  // ------------------------------------------------------------------ rendering

  const app = document.getElementById('app');

  function render() {
    const r = route();
    if (r.kind !== 'rom' && S.rooms && S.rooms.loaded) S.rooms = null;   // asked for again next time
    app.innerHTML = '';
    if (!S.store.info().vault && S.store.kind !== 'memory') return app.append(welcome());
    if (S.loading) return app.append(h('div', { class: 'empty' }, h('p', {}, 'Leser hvelvet …')));
    if (S.error) return app.append(h('div', { class: 'empty' }, h('h2', {}, 'Kunne ikke lese hvelvet'), h('p', {}, S.error), h('button', { class: 'btn primary', onclick: pickVault }, 'Velg mappe på nytt')));

    const isWide = wide.matches;
    const shell = h('div', { class: 'shell' });
    if (isWide) shell.append(side(r));
    const main = h('div', { class: 'main' });
    const panel = h('aside', { class: 'panel', 'aria-label': 'Valgt eiendel' });
    const it = S.byPath.get(r.arg);
    // A book opened from the gifts goes back to them.
    if (S.place !== GIFTS || !['home', 'b', 'be', 'nybok'].includes(r.kind)) S.giftBook = false;

    if (r.kind === 'eksport') { main.classList.add('full'); main.append(exportPage()); }
    else if (r.kind === 'innstillinger') { main.classList.add('full'); main.append(settingsPage()); }
    else if (r.kind === 'statistikk') { main.classList.add('full'); main.append(statsPage()); }
    else if (r.kind === 'kvittering') { main.classList.add('full'); main.append(receiptPage()); }
    else if (r.kind === 'forslag') { main.classList.add('full'); main.append(suggestionsPage()); }
    else if (r.kind === 'mangler') { main.classList.add('full'); main.append(gapsPage()); }
    else if (r.kind === 'importer') { main.classList.add('full'); main.append(importPage()); }
    else if (r.kind === 'handleliste') { main.classList.add('full'); main.append(shopPage()); }
    else if (r.kind === 'forsikring') { main.classList.add('full'); main.append(insurancePage()); }
    else if (r.kind === 'rom') { main.classList.add('full'); main.append(roomsPage()); }
    else if (r.kind === 'zip') { main.classList.add('full'); main.append(zipPage()); }
    else if (['boker', 'b', 'be', 'nybok'].includes(r.kind)) {
      const b = S.bookByPath.get(r.arg);
      const detail = r.kind === 'b' && b ? bookView(b, isWide) : (r.kind === 'be' && b) ? bookEdit(b, isWide) : r.kind === 'nybok' ? bookEdit(null, isWide, r.arg) : null;
      if (isWide) { main.append(S.giftBook ? overview(r) : booksPage(r)); if (detail) panel.append(h('div', { class: 'pbox' }, detail)); }
      else main.append(detail || booksPage(r));
    }
    else if (isWide) {
      main.append(overview(r));
      if (r.kind === 'i' && it) panel.append(h('div', { class: 'pbox' }, itemView(it, true)));
      if (r.kind === 'e' && it) panel.append(h('div', { class: 'pbox' }, editView(it, true)));
      if (r.kind === 'ny') panel.append(h('div', { class: 'pbox' }, editView(null, true, r.arg)));
    } else {
      if (r.kind === 'i' && it) main.append(itemView(it));
      else if (r.kind === 'e' && it) main.append(editView(it));
      else if (r.kind === 'ny') main.append(editView(null, false, r.arg));
      else main.append(overview(r));
    }
    shell.append(main, panel);
    app.append(shell);
    const full = !isWide && ['i', 'e', 'ny', 'b', 'be', 'nybok', 'kvittering', 'mangler', 'forslag', 'importer', 'zip', 'handleliste', 'forsikring'].includes(r.kind);
    if (!isWide && !full) app.append(bottomNav(r));
  }

  function welcome() {
    if (S.store.kind === 'remote') return remoteWelcome();
    const browserNoFs = S.store.kind === 'browser' && !S.store.supported;
    const box = h('div', { class: 'empty', style: 'min-height:80vh;justify-content:center' },
      crest(64), h('h2', {}, 'Inventarium'),
      h('p', {}, browserNoFs
        ? 'Denne nettleseren kan ikke åpne mapper. Bruk Chrome eller Edge på datamaskinen.'
        : 'Velg mappen med Obsidian-hvelvet ditt. Appen leser og skriver notatene direkte der, og ingenting sendes noe sted.'));
    if (!browserNoFs) box.append(h('button', { class: 'btn primary', onclick: pickVault }, 'Velg hvelvmappe'));
    if (S.store.kind === 'browser' && S.reopen) box.append(h('button', { class: 'btn', onclick: async () => { if (await S.store.restore(true) === true) { await load(); render(); } } }, 'Åpne «' + S.reopen + '» igjen'));
    return box;
  }

  /** A browser opening the inventory from the phone: the PIN, or why there is nothing to show. */
  function remoteWelcome() {
    const box = h('div', { class: 'empty', style: 'min-height:80vh;justify-content:center' }, crest(64), h('h2', {}, S.settings.name || 'Inventarium'));
    if (S.store.authed) {
      box.append(h('p', {}, 'Ingen hvelvmappe er valgt i appen på telefonen ennå. Velg mappen der, og last inn siden på nytt.'),
        h('button', { class: 'btn', onclick: () => location.reload() }, 'Last inn på nytt'));
      return box;
    }
    const msg = h('p', { class: 'soft', role: 'status', style: 'min-height:1.4em;margin:0' });
    const input = h('input', { class: 'input pin', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7', placeholder: '000 000', 'aria-label': 'PIN-kode',
      style: 'max-width:220px;text-align:center;font-size:24px;letter-spacing:.2em;height:52px' });
    const form = h('form', { style: 'display:flex;flex-direction:column;align-items:center;gap:12px;width:100%', onsubmit: async e => {
      e.preventDefault();
      const pin = input.value.replace(/\D/g, '');
      if (pin.length < 6) { msg.textContent = 'Skriv inn alle seks sifrene.'; return; }
      btn.disabled = true; msg.textContent = 'Logger inn …';
      try { await S.store.login(pin); S.signedOutShown = false; S.loading = true; render(); await load(); render(); }
      catch (err) { msg.textContent = err.message || String(err); btn.disabled = false; input.select(); }
    } });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Logg inn');
    form.append(input, btn, msg);
    box.append(h('p', {}, 'Skriv inn PIN-koden som vises i Inventarium på telefonen, under Innstillinger og i varselet.'), form);
    setTimeout(() => input.focus(), 50);
    return box;
  }

  async function pickVault() {
    try {
      const r = await S.store.pick();
      if (!r || !r.ok) return;
      S.loading = true; render();
      await load(); go(''); render();
    } catch (e) { if (e && e.name !== 'AbortError') toast(e.message || String(e)); }
  }

  function bottomNav(r) {
    const a = (href, ic, label, on) => h('a', { href, 'aria-current': on ? 'page' : null }, icon(ic, 22), label);
    return h('nav', { class: 'nav' + (hasRooms() ? ' six' : ''), 'aria-label': 'Hovedmeny' },
      a('#/', 'list', 'Eiendeler', r.kind === 'home'), a('#/boker', 'book', 'Bøker', ['boker', 'importer'].includes(r.kind)), hasRooms() ? a('#/rom', 'door', 'Rom', r.kind === 'rom') : null, a('#/statistikk', 'chart', 'Statistikk', r.kind === 'statistikk'), a('#/eksport', 'export', 'Eksport', r.kind === 'eksport'), a('#/innstillinger', 'gear', 'Innstillinger', r.kind === 'innstillinger'));
  }

  /** The filter for things you often carry with you, beside the places in the sidebar and the chips. */
  const CARRY = '\u0001med-meg';
  /** The filter for gifts, things and books alike, which can be narrowed by occasion, year and who gave them. */
  const GIFTS = '\u0001gaver';
  /** The filters for things that are used up as they are used, and for those that are gone. */
  const STOCK = '\u0001forbruk', USED = '\u0001bruktopp', GONE = '\u0001avhendet';
  const inPlace = (i, p) => !p || (p === CARRY ? !!i.carry : p === GIFTS ? M.isGift(i) : p === STOCK ? M.isConsumable(i) : p === USED ? S.used.includes(i) : p === GONE ? !!i.goneHow : i.places.includes(p));
  const placeLabel = p => p === CARRY ? 'Følger med meg' : p === GIFTS ? 'Gaver' : p === STOCK ? 'Forbruk' : p === USED ? 'Brukt opp' : p === GONE ? 'Solgt eller borte' : p;
  /** The chosen place when it is a real one, not one of the filters above. */
  const realPlace = () => S.place && ![CARRY, GIFTS, STOCK, USED, GONE].includes(S.place) ? S.place : null;
  /** A gift stays one after it has been eaten or drunk. */
  const allGifts = () => S.items.concat(S.out, S.books).filter(M.isGift);

  /** The pages that are not the list of things. */
  const PAGES = ['eksport', 'innstillinger', 'statistikk', 'boker', 'b', 'be', 'nybok', 'kvittering', 'mangler', 'forslag', 'importer', 'zip', 'handleliste', 'forsikring', 'rom'];
  function side(r) {
    const pl = M.places(S.items);
    const nav = h('nav', { 'aria-label': 'Plasseringer' },
      h('button', { 'aria-current': !S.place && !PAGES.includes(r.kind) ? 'true' : null, onclick: () => { S.place = null; if (PAGES.includes(r.kind)) go(''); else render(); } }, h('span', {}, 'Alle'), h('span', { class: 'n' }, String(S.items.length))));
    for (const p of pl) nav.append(h('button', { 'aria-current': S.place === p.name ? 'true' : null, onclick: () => { S.place = p.name; if (PAGES.includes(r.kind)) go(''); else render(); } }, h('span', {}, p.name), h('span', { class: 'n' }, M.kr(p.value))));
    const carried = S.items.filter(i => i.carry);
    if (carried.length) nav.append(h('button', { 'aria-current': S.place === CARRY ? 'true' : null, onclick: () => { S.place = CARRY; if (PAGES.includes(r.kind)) go(''); else render(); } }, h('span', {}, 'Følger med meg'), h('span', { class: 'n' }, M.kr(M.total(carried)))));
    const gifts = allGifts().length;
    if (gifts) nav.append(h('button', { 'aria-current': S.place === GIFTS && (S.giftBook || ['home', 'i', 'e', 'ny'].includes(r.kind)) ? 'true' : null, onclick: () => { S.place = GIFTS; S.gift = {}; if (r.kind !== 'home') go(''); else render(); } }, h('span', {}, 'Gaver'), h('span', { class: 'n' }, String(gifts))));
    for (const [place, name, n] of [[STOCK, 'Forbruk', S.items.filter(M.isConsumable).length], [USED, 'Brukt opp', S.used.length], [GONE, 'Solgt eller borte', S.gone.length]]) {
      if (n) nav.append(h('button', { 'aria-current': S.place === place && ['home', 'i', 'e', 'ny'].includes(r.kind) ? 'true' : null, onclick: () => { S.place = place; if (r.kind !== 'home') go(''); else render(); } }, h('span', {}, name), h('span', { class: 'n' }, String(n))));
    }
    return h('aside', { class: 'side' },
      h('div', { style: 'display:flex;flex-direction:column;gap:12px' }, h('div', { class: 'brand' }, crest(48), h('div', { style: 'min-width:0' }, ownerLine(), h('h1', {}, S.settings.name || 'Inventarium'))),
        h('div', {}, h('div', { class: 'soft', style: 'font-size:13px' }, 'Samlet verdi, ' + S.items.length + ' eiendeler'), h('div', { class: 'big' }, M.kr(M.total(M.counted(S.items, S.books)))),
          h('div', { class: 'soft', style: 'font-size:13px;margin-top:2px' }, 'Anslått i dag ' + M.kr(Math.round(M.totalToday(M.counted(S.items, S.books), S.settings.rates)))))),
      h('div', { style: 'display:flex;flex-direction:column;gap:8px' }, h('button', { class: 'btn primary', 'aria-haspopup': 'dialog', onclick: plusMenu }, icon('plus', 18), 'Ny'),
        h('a', { class: 'btn', href: '#/kvittering', onclick: () => { S.rc = null; } }, icon('receipt', 18), 'Les kvittering')),
      h('div', {}, h('h2', { class: 'sec', style: 'margin:0 0 6px 2px' }, 'Plasseringer'), nav),
      h('nav', { class: 'tools', 'aria-label': 'Verktøy' },
        h('a', { href: '#/', 'aria-current': r.kind === 'home' || r.kind === 'i' || r.kind === 'e' ? 'page' : null }, 'Eiendeler'),
        h('a', { href: '#/boker', 'aria-current': ['boker', 'b', 'be', 'nybok', 'importer'].includes(r.kind) && !S.giftBook ? 'page' : null }, 'Bøker', h('span', { class: 'soft', style: 'margin-left:6px' }, String(S.books.length))),
        hasRooms() ? h('a', { href: '#/rom', 'aria-current': r.kind === 'rom' ? 'page' : null }, 'Rom') : null,
        h('a', { href: '#/statistikk', 'aria-current': r.kind === 'statistikk' ? 'page' : null }, 'Statistikk'),
        h('a', { href: '#/mangler', 'aria-current': r.kind === 'mangler' ? 'page' : null }, 'Mangler noe', h('span', { class: 'soft', style: 'margin-left:6px' }, String(lacking().length))),
        h('a', { href: '#/handleliste', 'aria-current': r.kind === 'handleliste' ? 'page' : null }, 'Handleliste', h('span', { class: 'soft', style: 'margin-left:6px' }, String(shopOpen().length))),
        h('a', { href: '#/forsikring', 'aria-current': r.kind === 'forsikring' ? 'page' : null }, 'Forsikring'),
        S.suggestions.length || r.kind === 'forslag' ? h('a', { href: '#/forslag', 'aria-current': r.kind === 'forslag' ? 'page' : null }, 'Forslag', h('span', { class: 'soft', style: 'margin-left:6px' }, String(S.suggestions.length))) : null,
        h('a', { href: '#/eksport', 'aria-current': r.kind === 'eksport' ? 'page' : null }, 'Eksport'),
        h('a', { href: '#/innstillinger', 'aria-current': r.kind === 'innstillinger' ? 'page' : null }, 'Innstillinger og backup')),
      h('p', { class: 'soft', style: 'font-size:12px;margin:0' }, 'Hvelv: ' + (S.store.info().vault || '')));
  }

  function shown() {
    if (S.place === GIFTS) return allGifts().filter(i => M.giftFits(i, S.gift) && (i.kind === 'book' ? M.bookMatches : M.matches)(i, S.q))
      .sort(S.sort.startsWith('value-') ? byListValue(S.sort === 'value-asc') : (M.SORTS[S.sort] || M.SORTS['value-desc']));
    const soon = S.onlyWarranty ? new Set(M.warrantySoon(S.items, S.settings.warnDays || 60).map(x => x.item)) : null;
    const how = S.how === undefined || S.how === null || S.place === USED || S.place === GONE ? null : S.how;
    const care = S.onlyCare ? new Set(P.careDue(S.items, CARE_DAYS).map(x => x.item)) : null;
    const use = S.onlyUse ? new Set(M.useSoon(S.items, bestDays()).map(x => x.item)) : null;
    // gifts are things and books alike, also when they are chosen among the ways things were acquired
    return (S.place === USED ? S.used : S.place === GONE ? S.gone : how === 'gave' ? allGifts() : S.items).filter(i => (S.colMode !== 'samlet' || S.q || !i.parent || how === 'gave' || S.place === USED || S.place === GONE) && inPlace(i, S.place) && (i.kind === 'book' ? M.bookMatches : M.matches)(i, S.q) && (!S.onlyMissing || missingReceipt(i)) && (!soon || soon.has(i)) && (!use || use.has(i)) && (!care || care.has(i)) && (!S.onlyLent || i.lentTo) && (how === null || i.how === how))
      .sort(S.sort.startsWith('value-') ? byListValue(S.sort === 'value-asc') : (M.SORTS[S.sort] || M.SORTS['value-desc']));
  }
  /** Sorting by value goes by the value shown in the list, so a collection sorts by what it is worth. */
  const byListValue = asc => (a, b) => { const x = listValue(a), y = listValue(b); return x === null && y === null ? a.name.localeCompare(b.name, 'nb') : x === null ? 1 : y === null ? -1 : asc ? x - y : y - x; };
  const missingReceipt = i => i.receipts.some(r => !r.path) || (i.originals || []).some(r => !r.path);

  function overview(r) {
    const list = shown();
    const frag = document.createDocumentFragment();
    const pl = M.places(S.items);

    frag.append(h('header', { class: 'head' },
      h('div', { class: 'brand' }, crest(), h('div', { class: 'brandtext' }, ownerLine(), h('h1', {}, S.settings.name || 'Inventarium'))),
      h('div', { class: 'total' }, h('div', { style: 'min-width:0' }, h('div', { class: 'soft', style: 'font-size:13px' }, S.place === CARRY ? 'Verdi av det du ofte har med deg' : S.place === GIFTS ? 'Verdi av gavene' : S.place === STOCK ? 'Verdi av mat, drikke og forbruk' : S.place === USED ? 'Verdi av det som er brukt opp' : S.place === GONE ? 'Fikk igjen for det som er solgt eller borte' : S.place ? 'Verdi i ' + S.place : 'Samlet verdi, ' + S.items.length + ' eiendeler'), h('div', { class: 'big' }, M.kr(S.place === GIFTS ? listTotal(allGifts()) : S.place === USED ? M.total(S.used) : S.place === GONE ? S.gone.reduce((x, i) => x + (i.goneSum || 0), 0) : M.total(M.counted(S.items, S.books).filter(i => inPlace(i, S.place)))))),
),
      h('div', { class: 'actions' },
        h('button', { class: 'btn small primary', 'aria-haspopup': 'dialog', onclick: plusMenu }, icon('plus', 16), 'Ny'),
        h('button', { class: 'btn small', 'aria-pressed': String(!!S.searchOpen), onclick: () => { S.searchOpen = !S.searchOpen; render(); } }, icon('search', 16), 'Søk'),
        S.store.scan ? h('button', { class: 'btn small', onclick: () => scanToFind() }, icon('scan', 16), 'Skann') : null,
        h('a', { class: 'btn small', href: '#/kvittering', onclick: () => { S.rc = null; } }, icon('receipt', 16), 'Kvittering'))));

    const search = h('label', { class: 'search', style: wide.matches || S.searchOpen || S.q ? null : 'display:none' }, icon('search', 18), h('span', { class: 'sr' }, 'Søk'),
      h('input', { type: 'search', placeholder: 'Søk i eiendeler', value: S.q, oninput: e => { S.q = e.target.value; refreshList(); } }));
    const stock = S.items.filter(M.isConsumable).length;
    const chips = h('div', { class: 'chips' },
      h('button', { class: 'chip', 'aria-pressed': String(!S.place), onclick: () => { S.place = null; render(); } }, 'Alle ' + S.items.length),
      pl.map(p => h('button', { class: 'chip', 'aria-pressed': String(S.place === p.name), onclick: () => { S.place = p.name; render(); } }, p.name + ' ' + p.count)),
      S.items.some(i => i.carry) ? h('button', { class: 'chip', 'aria-pressed': String(S.place === CARRY), onclick: () => { S.place = CARRY; render(); } }, 'Følger med meg ' + S.items.filter(i => i.carry).length) : null,
      allGifts().length ? h('button', { class: 'chip', 'aria-pressed': String(S.place === GIFTS), onclick: () => { S.place = S.place === GIFTS ? null : GIFTS; S.gift = {}; render(); } }, 'Gaver ' + allGifts().length) : null,
      stock ? h('button', { class: 'chip', 'aria-pressed': String(S.place === STOCK), onclick: () => { S.place = S.place === STOCK ? null : STOCK; render(); } }, 'Forbruk ' + stock) : null,
      S.used.length || S.place === USED ? h('button', { class: 'chip', 'aria-pressed': String(S.place === USED), onclick: () => { S.place = S.place === USED ? null : USED; render(); } }, 'Brukt opp ' + S.used.length) : null,
      S.gone.length || S.place === GONE ? h('button', { class: 'chip', 'aria-pressed': String(S.place === GONE), onclick: () => { S.place = S.place === GONE ? null : GONE; render(); } }, 'Solgt eller borte ' + S.gone.length) : null,
      stock || shopOpen().length ? h('a', { class: 'chip', style: 'text-decoration:none;color:inherit', href: '#/handleliste' }, 'Handleliste ' + shopOpen().length) : null);
    const gifts = S.place === GIFTS;
    const viewToggle = wide.matches
      ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Visning' },
        h('button', { 'aria-pressed': String(S.view === 'list'), onclick: () => setView('list') }, 'Tabell'),
        h('button', { 'aria-pressed': String(S.view === 'cards'), onclick: () => setView('cards') }, 'Kort'))
      : h('button', { class: 'iconbtn bare', 'aria-label': S.view === 'list' ? 'Bytt til kortvisning' : 'Bytt til listevisning', onclick: () => setView(S.view === 'list' ? 'cards' : 'list') }, icon(S.view === 'list' ? 'grid' : 'list'));
    frag.append(h('div', { class: 'filters' }, wide.matches ? search : chips, viewToggle));
    if (!wide.matches) frag.append(h('div', { style: 'padding:0 20px 8px' }, search));
    if (gifts) frag.append(giftFilter());
    const sortSel = h('select', { 'aria-label': 'Sortering', onchange: e => { S.sort = e.target.value; localStorage.setItem('inv.sort', S.sort); refreshList(); } },
      Object.entries(M.SORT_NAMES).map(([k, v]) => h('option', { value: k, selected: k === S.sort }, v)));
    const colSeg = S.partsOf.size && !gifts ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Samlinger' },
      h('button', { 'aria-pressed': String(S.colMode === 'samlet'), title: 'En samling vises som én ting, med samlet verdi', onclick: () => setColMode('samlet') }, 'Samlet'),
      h('button', { 'aria-pressed': String(S.colMode !== 'samlet'), title: 'Hver del av en samling vises for seg', onclick: () => setColMode('hver') }, 'Hver for seg')) : null;
    // Kjøpt ny / brukt / gave: offered once anything is marked.
    const howSel = gifts ? null : S.items.some(i => i.how) || allGifts().length || S.how !== null && S.how !== undefined ? h('select', { 'aria-label': 'Anskaffet som', onchange: e => {
      // «Gave» is the filter for gifts, with occasion, year and who from; in a chosen place it narrows that place
      if (e.target.value === 'gave' && !S.place) { S.how = null; S.place = GIFTS; S.gift = {}; return render(); }
      S.how = e.target.value === 'alle' ? null : e.target.value; refreshList();
    } },
      h('option', { value: 'alle', selected: S.how === null || S.how === undefined }, 'Alle måter'),
      ['', 'brukt', 'gave'].map(k => h('option', { value: k, selected: S.how === k }, M.HOW_NAMES[k] + ' (' + (k === 'gave' ? allGifts() : S.items.filter(i => i.how === k)).length + ')'))) : null;
    frag.append(h('div', { class: 'subbar' }, h('span', { id: 'count' }, countText(list)), h('span', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end' }, colSeg, howSel, sortSel,
      gifts || !list.length && !S.pick ? null : h('button', { class: 'linkbtn', 'aria-pressed': String(!!S.pick), onclick: () => { S.pick = S.pick ? null : new Set(); S.bulk = null; render(); } }, S.pick ? 'Avslutt valg' : 'Velg flere'))));
    if (S.pick && !gifts) frag.append(pickBar());
    if (gifts) {
      const guess = giftGuesses(); if (guess) frag.append(guess);
      else if (S.gift.occasion === M.NONE && list.length) frag.append(giftSetter(list));
      const holder = h('div', { id: 'listholder' }); holder.append(listBody(list, r)); frag.append(holder);
      return frag;
    }
    if (S.suggestions.length) frag.append(h('p', { class: 'notice' }, suggestionCount() + ' fra KI-assistenter venter på deg. ', h('a', { href: '#/forslag' }, 'Se gjennom')));
    const miss = S.items.filter(missingReceipt).length;
    if (miss) frag.append(h('p', { class: 'notice' }, miss + (miss === 1 ? ' eiendel lenker' : ' eiendeler lenker') + ' til en kvittering som ikke finnes i hvelvet. ',
      h('button', { onclick: () => { S.onlyMissing = !S.onlyMissing; render(); } }, S.onlyMissing ? 'Vis alle' : 'Vis bare disse')));
    const gaps = lacking().length;
    if (gaps && !S.place) frag.append(h('p', { class: 'notice' }, gaps + (gaps === 1 ? ' eiendel mangler' : ' eiendeler mangler') + ' kvittering, bilde, verdi, dato eller kategori. ', h('a', { href: '#/mangler' }, 'Se hva')));
    const bk = backupNotice();
    if (bk) frag.append(bk);
    const warn = M.warrantySoon(S.items, S.settings.warnDays || 60);
    if (warn.length) frag.append(h('p', { class: 'notice' }, warn.length === 1
      ? 'Garantien for «' + warn[0].item.name + '» går ut ' + whenText(warn[0].days) + '. '
      : warn.length + ' garantier går ut innen ' + (S.settings.warnDays || 60) + ' dager. ',
      warn.length === 1 ? h('a', { href: itemHref(warn[0].item.path) }, 'Vis') : h('button', { onclick: () => { S.onlyWarranty = !S.onlyWarranty; render(); } }, S.onlyWarranty ? 'Vis alle' : 'Vis bare disse')));
    const use = M.useSoon(S.items, bestDays());
    if (use.length) frag.append(h('p', { class: 'notice' }, use.length === 1 ? '«' + use[0].item.name + '» ' + useText(use[0]) + '. ' : use.length + ' ting bør brukes snart. ',
      use.length === 1 ? h('a', { href: itemHref(use[0].item.path) }, 'Vis') : h('button', { onclick: () => { S.onlyUse = !S.onlyUse; render(); } }, S.onlyUse ? 'Vis alle' : 'Vis bare disse')));
    const care = P.careDue(S.items, CARE_DAYS);
    if (care.length) frag.append(h('p', { class: 'notice' }, care.length === 1 ? '«' + care[0].item.name + '»: ' + careText(care[0]) + '. ' : care.length + ' ting trenger vedlikehold. ',
      care.length === 1 ? h('a', { href: itemHref(care[0].item.path) }, 'Vis') : h('button', { onclick: () => { S.onlyCare = !S.onlyCare; render(); } }, S.onlyCare ? 'Vis alle' : 'Vis bare disse')));
    const low = lowNotListed();
    if (low.length) frag.append(h('p', { class: 'notice' }, (low.length === 1 ? '«' + low[0].name + '» er snart tomt. ' : low.length + ' ting er snart tomme. '), h('a', { href: '#/handleliste' }, 'Se handlelisten')));
    const lent = S.items.filter(i => i.lentTo), late = lent.filter(i => (M.loanDays(i) ?? 0) < 0);
    if (lent.length) frag.append(h('p', { class: 'notice' }, (lent.length === 1 ? '«' + lent[0].name + '» er utlånt til ' + lent[0].lentTo : lent.length + ' ting er utlånt') + (late.length ? ', ' + (late.length === 1 && lent.length > 1 ? '1 er' : lent.length === 1 ? 'og skulle vært' : late.length + ' er') + ' over tiden' + (lent.length === 1 ? ' levert tilbake' : '') : '') + '. ',
      lent.length === 1 ? h('a', { href: itemHref(lent[0].path) }, 'Vis') : h('button', { onclick: () => { S.onlyLent = !S.onlyLent; render(); } }, S.onlyLent ? 'Vis alle' : 'Vis bare disse')));
    const holder = h('div', { id: 'listholder' });
    holder.append(listBody(list, r));
    frag.append(holder);
    if (!S.items.length) frag.append(h('div', { class: 'empty' }, h('h2', {}, 'Ingen eiendeler ennå'), h('p', {}, 'Eiendeler er notater med taggen Inventarium. Legg til den første.'), h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center' }, h('a', { class: 'btn primary', href: '#/ny' }, 'Ny eiendel'), h('a', { class: 'btn', href: '#/zip' }, icon('import', 16), 'Importer zip'))));
    return frag;
  }

  /** What the plus offers: something new by hand, from a receipt, or a whole zip. */
  function plusMenu() {
    const close = () => ov.remove();
    const row = (ic, title, text, to, before) => h('button', { class: 'pmrow', onclick: () => { close(); if (before) before(); go(to); } },
      icon(ic, 22), h('span', {}, h('strong', {}, title), h('span', { class: 'soft' }, text)));
    const ov = h('div', { class: 'overlay plusmenu', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Legg til', onclick: e => { if (e.target === ov) close(); }, onkeydown: e => { if (e.key === 'Escape') close(); } },
      h('div', { class: 'pmbox' },
        row('plus', 'Ny eiendel', 'Skriv inn selv, med bilder', 'ny'),
        row('book', 'Ny bok', 'Skriv inn eller skann ISBN', 'nybok'),
        row('receipt', 'Les kvittering', 'Fyll ut fra PDF eller bilde', 'kvittering', () => { S.rc = null; }),
        row('list', 'Handleliste', 'Det som er tomt, og annet du må kjøpe', 'handleliste'),
        row('import', 'Importer zip', 'Legg til, erstatt eller slå sammen', 'zip', () => { if (S.zip && S.zip.done) S.zip = null; }),
        h('button', { class: 'btn ghost', onclick: close }, 'Avbryt')));
    document.body.append(ov);
    ov.querySelector('button').focus({ preventScroll: true });
  }

  /** The rows under «Gaver»: occasion, year and who from. A chosen one is let go by pressing it again. */
  function giftFilter() {
    const c = M.giftChoices(allGifts(), S.gift);
    const names = { occasion: ['Anledning', 'Alle gaver', 'Uten anledning'], year: ['År', 'Alle år', 'Uten år'], giver: ['Fra', 'Alle', 'Ukjent'] };
    const row = kind => {
      const list = c[kind], [title, all, none] = names[kind];
      if (!list.some(x => x.value !== M.NONE)) return null;
      const pick = v => { S.gift = Object.assign({}, S.gift, { [kind]: v }); render(); };
      return h('div', { class: 'gf-row', role: 'group', 'aria-label': title }, h('span', { class: 'gf-t' }, title),
        h('div', { class: 'gf-chips' }, h('button', { class: 'chip', 'aria-pressed': String(!S.gift[kind]), onclick: () => pick(null) }, all),
          list.map(x => { const on = S.gift[kind] === x.value; return h('button', { class: 'chip', 'aria-pressed': String(on), onclick: () => pick(on ? null : x.value) }, x.value === M.NONE ? none : String(x.value), h('span', { class: 'gf-n' }, String(x.count))); })));
    };
    const some = allGifts().some(i => M.giftFits(i, S.gift)), rows = [row('occasion'), row('year'), row('giver')];
    // on the phone the rows scroll sideways: the chosen one is brought into view
    requestAnimationFrame(() => { for (const r of rows) if (r) { const box = r.lastChild, on = box.querySelector('[aria-pressed=true]'); if (on) box.scrollLeft = on.offsetLeft - box.offsetLeft - 40; } });
    return h('div', { class: 'giftfilter' }, rows,
      window.Gifts3D && some ? h('button', { class: 'btn small gf-3d', type: 'button', onclick: openGiftScene }, icon('cube', 16), S.gift.occasion === 'Jul' ? 'Se gavene under juletreet' : S.gift.occasion === 'Bursdag' ? 'Se gavene ved bursdagskaken' : 'Se gavene i 3D') : null);
  }

  /** The gifts in the filter, laid out in 3D: under the tree for Christmas, beside the cake for a birthday. */
  function openGiftScene() {
    const list = allGifts().filter(i => M.giftFits(i, S.gift)), rest = list.filter(i => !i.occasion);
    const events = M.giftEvents(list);
    if (rest.length) events.push({ occasion: '', year: null, gifts: rest });
    const from = S.gift.giver && S.gift.giver !== M.NONE ? ', fra ' + S.gift.giver : '';
    Gifts3D.open(events.map(e => ({
      kind: e.occasion === 'Jul' ? 'jul' : e.occasion === 'Bursdag' ? 'bursdag' : 'annet',
      name: (e.occasion ? e.occasion + (e.year ? ' ' + e.year : ', uten år') : 'Uten anledning') + from,
      gifts: e.gifts.map(i => ({ title: i.name, giver: i.giver, book: i.kind === 'book', three: threeOf(i), go: () => openThing(i) })),
    })));
  }

  /** Opens a thing or a book from the gifts. */
  function openThing(i) { if (i.kind === 'book') { S.giftBook = S.place === GIFTS; location.hash = bookHref(i.path); } else go('i', i.path); }
  const thingHref = i => i.kind === 'book' ? bookHref(i.path) : itemHref(i.path);

  /** With «Uten anledning» chosen: one occasion for all the gifts in the list. */
  function giftSetter(list) {
    const name = h('input', { class: 'input', list: 'occlist2', placeholder: 'Jul, bursdag …', 'aria-label': 'Anledning' }), year = h('input', { class: 'input num', inputmode: 'numeric', maxlength: '4', placeholder: 'År', 'aria-label': 'År' });
    const btn = h('button', { class: 'btn small primary', type: 'button', onclick: () => {
      const y = year.value.trim();
      if (!name.value.trim()) return toast('Skriv en anledning først.');
      if (y && !/^(19|20)\d{2}$/.test(y)) return toast('Året må ha fire siffer.');
      setOccasion(list, M.parseOccasion(name.value).occasion, () => Number(y) || M.parseOccasion(name.value).occasionYear, btn);
    } }, 'Sett');
    return h('div', { class: 'box giftguess' }, h('div', { class: 'gg' }, h('span', {}, list.length === 1 ? 'Sett anledning på gaven i listen:' : 'Sett samme anledning på alle ' + list.length + ' i listen:'),
      h('div', { class: 'gg-acts' }, name, h('datalist', { id: 'occlist2' }, M.OCCASIONS.map(o => h('option', { value: o }))), year, btn)));
  }
  /** Writes the occasion into each gift's note, and nothing else. yearOf(gift): the year to write with it, or null. */
  async function setOccasion(list, name, yearOf, btn) {
    btn.disabled = true; btn.textContent = 'Lagrer …';
    try {
      for (const i of list) await S.store.writeText(i.path, FM.stringify(i.doc, { [M.K.occasion]: M.occasionText(name, yearOf(i)) }, i.body));
      if (S.gift.occasion === M.NONE) S.gift = Object.assign({}, S.gift, { occasion: name, year: null });
      await load(); render(); toast(name + ' satt på ' + list.length + (list.length === 1 ? ' gave' : ' gaver'));
    } catch (e) { btn.disabled = false; btn.textContent = 'Prøv igjen'; toast(e.message || String(e)); }
  }

  /** Gifts without an occasion whose card or date gives it away: offered to be filled in together. */
  function giftGuesses() {
    const by = new Map();
    for (const i of allGifts()) { const g = M.guessOccasion(i); if (g) { if (!by.has(g)) by.set(g, []); by.get(g).push(i); } }
    if (!by.size) return null;
    const now = new Date(), box = h('div', { class: 'box giftguess' });
    for (const [name, list] of by) {
      const undated = list.filter(i => !M.giftYear(i)).length;
      const last = name === 'Jul' && now.getMonth() < 11 ? now.getFullYear() - 1 : now.getFullYear();
      const year = undated ? h('select', { class: 'select', 'aria-label': 'År for gavene uten dato' }, h('option', { value: '' }, 'Uten år'), Array.from({ length: 30 }, (_, k) => h('option', { value: String(last - k), selected: k === 0 }, String(last - k)))) : null;
      const btn = h('button', { class: 'btn small primary', type: 'button', onclick: () => setOccasion(list, name, i => !i.date && year ? Number(year.value) || null : null, btn) }, 'Sett «' + name + '»');
      box.append(h('div', { class: 'gg' },
        h('span', {}, (list.length === 1 ? '1 gave' : list.length + ' gaver') + ' ser ut til å være til ' + name.toLowerCase() + ', etter lappen eller datoen:'),
        h('span', { class: 'soft', style: 'font-size:13px' }, list.map(i => i.name).join(', ')),
        h('div', { class: 'gg-acts' }, year, btn), undated ? h('span', { class: 'hint' }, 'Året settes bare på ' + (undated === list.length ? 'dem, siden de er uten dato.' : 'de ' + undated + ' som er uten dato.')) : null));
    }
    return box;
  }

  const countText = list => {
    if (S.place === GIFTS) { const all = allGifts().length; return (list.length === all ? all : list.length + ' av ' + all) + (all === 1 ? ' gave, ' : ' gaver, ') + M.kr(listTotal(list)); }
    if (S.place === USED) return (list.length === S.used.length ? '' : list.length + ' av ') + S.used.length + ' brukt opp';
    if (S.place === GONE) return (list.length === S.gone.length ? '' : list.length + ' av ') + S.gone.length + ' ting' + ', kjøpt for ' + M.kr(M.total(list));
    if (S.how === 'gave') return list.length + (list.length === 1 ? ' gave, ' : ' gaver, ') + M.kr(listTotal(list));
    const all = S.colMode === 'samlet' ? S.items.filter(i => !i.parent).length : S.items.length;
    return (list.length === all ? list.length + ' eiendeler' : list.length + ' av ' + all) + ', ' + M.kr(listTotal(list));
  };

  function refreshList() {
    const holder = document.getElementById('listholder'); if (!holder) return render();
    const list = shown();
    holder.innerHTML = ''; holder.append(listBody(list, route()));
    const c = document.getElementById('count'); if (c) c.textContent = countText(list);
  }

  function setView(v) { S.view = v; localStorage.setItem('inv.view', v); render(); }
  function setColMode(v) { S.colMode = v; localStorage.setItem('inv.colMode', v); render(); }

  function listBody(list, r) {
    const cur = r.arg;
    if (S.pick && S.place !== GIFTS) return pickList(list);
    if (S.view === 'cards') return h('div', { class: 'cards' }, list.map(i => itemCard(i, cur, false, S.place === GIFTS)));
    const frag = document.createDocumentFragment();
    frag.append(h('ul', { class: 'list mob' }, list.map(i => h('li', {}, h('a', { href: thingHref(i), onclick: () => { if (i.kind === 'book') S.giftBook = true; }, 'aria-current': cur === i.path ? 'true' : null }, thumb(i),
      h('span', { class: 'nm' }, h('b', {}, i.name), h('span', {}, S.place === GIFTS ? giftLine(i) || 'Gave' : [i.how ? M.HOW[i.how] : null, subline(i) || null, M.placeText(i), M.dateShort(i.date)].filter(Boolean).join(', '))),
      h('span', { class: 'val' }, M.kr(listValue(i))))))));
    if (wide.matches) {
      const rows = list.map(i => h('tr', { 'aria-current': cur === i.path ? 'true' : null, tabindex: '0', onclick: () => openThing(i), onkeydown: e => { if (e.key === 'Enter') openThing(i); } },
        h('td', {}, thumb(i)), h('td', { class: 'n' }, i.name, i.how && S.place !== GIFTS ? [' ', howBadge(i)] : null, (S.place === GIFTS ? giftLine(i) : subline(i)) ? h('span', { class: 'soft', style: 'display:block;font:400 12px var(--sans)' }, S.place === GIFTS ? giftLine(i) : subline(i)) : null), h('td', { class: 'r' }, listValue(i) === null ? '–' : M.kr(listValue(i), { bare: true, decimals: true })),
        h('td', {}, M.placeText(i)), h('td', { class: 'num', style: i.date ? null : 'color:var(--soft)' }, i.date ? M.dateShort(i.date) : 'Ikke oppgitt'),
        h('td', {}, receiptBadge(i))));
      frag.append(h('div', { class: 'tablebox' }, h('table', { class: 'inv' },
        h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'sr' }, 'Bilde')), h('th', {}, 'Navn'), h('th', { class: 'r' }, 'Verdi (kr)'), h('th', {}, 'Plassering'), h('th', {}, 'Anskaffet'), h('th', {}, 'Kvittering'))),
        h('tbody', {}, rows),
        h('tfoot', {}, h('tr', {}, h('td'), h('td', { class: 'soft' }, list.length + (S.place === GIFTS ? ' gaver' : ' eiendeler')), h('td', { class: 'r', style: 'font-weight:600' }, M.kr(listTotal(list), { bare: true, decimals: true })), h('td', { colspan: '3' }))))));
    }
    return frag;
  }

  function receiptBadge(i) {
    const rs = receiptsFor(i);
    if (!rs.length) return h('span', { class: 'soft' }, '–');
    if (rs.some(r => !r.path)) return h('span', { class: 'badge warn' }, 'Fil mangler');
    return h('span', { class: 'badge pdf', title: rs !== i.receipts ? 'Felles kvittering med samlingen' : null }, rs !== i.receipts ? 'Felles' : M.isPdf(rs[0].path) ? 'PDF' : 'Bilde');
  }

  /** "Fra Mormor, Jul 2026": what matters about a gift in the list of gifts. */
  const giftLine = i => [i.giver ? 'Fra ' + i.giver : '', i.occasion ? M.occasionText(i.occasion, M.giftYear(i)) : M.dateShort(i.date)].filter(Boolean).join(', ');

  function itemCard(i, cur, inside, gift) {
    const p = pics(i)[0];
    const ph = h('span', { class: 'ph' });
    if (p) { const im = h('img', { alt: '', loading: 'lazy' }); setSrc(im, p.path); ph.append(im); }
    else ph.append(h('span', { class: 'soft', style: 'display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px' }, icon('photo', 26), 'Uten bilde'));
    if (missingReceipt(i)) ph.append(h('span', { class: 'badge warn' }, 'Kvittering mangler'));
    if (i.how && !gift) ph.append(h('span', { class: 'badge how corner ' + i.how }, M.HOW[i.how]));
    return h('a', { class: 'card', href: thingHref(i), onclick: () => { if (gift && i.kind === 'book') S.giftBook = true; }, 'aria-current': cur === i.path ? 'true' : null }, ph,
      h('span', { class: 'tx' }, h('b', {}, i.name), h('span', {}, h('strong', { class: 'num' }, M.kr(listValue(i))), h('span', { class: 'soft' }, (gift ? giftLine(i) : !inside && subline(i)) || M.placeText(i)))));
  }

  // ------------------------------------------------------------------ one item

  function gallery(it) {
    const imgs = pics(it);
    if (!imgs.length) return null;
    let cur = 0;
    const big = h('div', { class: 'big' });
    const main = h('img', { alt: it.name, tabindex: '0', 'data-press': '' });
    const count = h('span', { class: 'count num' });
    big.append(main);
    if (imgs.length > 1) big.append(count);
    const strip = h('div', { class: 'strip' });
    const show = k => {
      cur = (k + imgs.length) % imgs.length;
      setSrc(main, imgs[cur].path); main.alt = it.name + ', bilde ' + (cur + 1) + ' av ' + imgs.length;
      count.textContent = (cur + 1) + ' av ' + imgs.length;
      [...strip.children].forEach((b, n) => b.setAttribute('aria-current', String(n === cur)));
    };
    imgs.forEach((im, k) => { const t = h('img', { alt: '', loading: 'lazy' }); setSrc(t, im.path); strip.append(h('button', { 'aria-label': 'Bilde ' + (k + 1), onclick: () => show(k) }, t)); });
    let x0 = null;
    big.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    big.addEventListener('touchend', e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) show(cur + (dx < 0 ? 1 : -1)); });
    main.addEventListener('click', () => openImages(imgs.map(i => i.path), cur, it.name));
    show(0);
    return h('section', { class: 'gallery', 'aria-label': 'Bilder' }, big, imgs.length > 1 ? strip : null);
  }

  function itemView(it, inPanel) {
    const frag = document.createDocumentFragment();
    frag.append(h('div', { class: 'topbar' },
      inPanel ? h('span', { class: 'soft', style: 'padding-left:8px;font-size:13px' }, it.path.split('/').slice(-2, -1)[0] || '') : h('a', { class: 'back', href: '#/' }, icon('back'), 'Eiendeler'),
      h('div', { style: 'display:flex;gap:4px' }, h('a', { class: 'btn small ghost', href: '#/e/' + it.path.split('/').map(encodeURIComponent).join('/'), style: 'font-weight:600;color:var(--gules)' }, 'Rediger'),
        inPanel ? h('a', { class: 'iconbtn bare', href: '#/', 'aria-label': 'Lukk' }, icon('close')) : null)));
    const g = gallery(it); if (g) frag.append(g);
    const d = h('div', { class: 'detail' });
    const parts = partsOf(it), gv = shownValue(it);
    const partSum = parts.length ? M.total(parts) : 0;
    d.append(h('div', { style: 'display:flex;flex-direction:column;gap:4px' }, h('h2', { class: 'name' }, it.name),
      h('div', { class: 'value' }, gv === null ? 'Verdi ikke oppgitt' : M.kr(gv), it.how ? ' ' : null, howBadge(it)),
      parts.length && it.value === null && gv !== null ? h('span', { class: 'soft', style: 'font-size:13px' }, 'Samlet verdi av ' + parts.length + (parts.length === 1 ? ' del' : ' deler')) : null,
      parts.length && it.value !== null && partSum ? h('span', { class: 'soft', style: 'font-size:13px' }, 'Prisen for hele samlingen. Delene er satt til ' + M.kr(partSum) + ' til sammen.') : null,
      it.parent ? h('a', { class: 'partof', href: itemHref(it.parent.path) }, h('span', { class: 'soft' }, 'Del av samlingen'), h('b', {}, it.parent.name), icon('next', 16)) : null));
    const tb = threeButton(it); if (tb) d.append(tb);
    const lp = lappCard(it); if (lp) d.append(lp);
    if (it.goneHow) d.append(goneSection(it));
    else if (M.isConsumable(it)) d.append(useSection(it));
    if (M.isWine(it)) d.append(wineSection(it));
    const today = M.valueAt(it, S.settings.rates);
    const wd = M.warrantyDays(it);
    d.append(h('dl', { class: 'facts box' },
      it.carry ? [h('dt', {}, 'Fast plass'), h('dd', { style: it.home ? null : 'color:var(--soft)' }, it.home || 'Ikke valgt'), h('dt', {}, 'Følger med meg'), h('dd', {}, 'Ja'),
          it.places.some(p => p !== it.home) ? [h('dt', {}, 'Også'), h('dd', {}, it.places.filter(p => p !== it.home).join(', '))] : null]
        : [h('dt', {}, 'Plassering'), h('dd', {}, it.places.join(', ') || '–')],
      h('dt', {}, it.how === 'gave' ? 'Fikk den' : 'Anskaffet'), h('dd', { style: it.date ? null : 'color:var(--soft)' }, it.date ? M.dateLong(it.date) : 'Ikke oppgitt'),
      acqFacts(it),
      it.paid !== null && it.paid !== undefined && it.paid !== it.value ? [h('dt', {}, 'Betalt'), h('dd', {}, M.kr(it.paid), it.value !== null ? h('span', { class: 'soft' }, ' (verdien er listeprisen)') : null)] : null,
      it.origPrice ? [h('dt', {}, 'Pris på kvitteringen'), h('dd', { class: 'num' }, it.origPrice)] : null,
      h('dt', {}, 'Kategori'), h('dd', { style: it.category ? null : 'color:var(--soft)' }, it.category || 'Ingen'),
      it.vintage ? [h('dt', {}, 'Årgang'), h('dd', { class: 'num' }, String(it.vintage))] : null,
      it.wineType ? [h('dt', {}, 'Vintype'), h('dd', {}, it.wineType)] : null,
      it.value !== null && !it.parts && !M.isConsumable(it) ? [h('dt', {}, 'Anslått verdi i dag'), h('dd', {}, M.kr(Math.round(today)), h('span', { class: 'soft' }, it.date ? ' (' + M.rateOf(it, S.settings.rates) + ' % i året)' : ' (uten dato)'))] : null,
      it.warranty ? [h('dt', {}, 'Garanti til'), h('dd', { class: wd !== null && wd >= 0 && wd <= (S.settings.warnDays || 60) ? 'warnText' : null }, M.dateLong(it.warranty), h('span', { class: 'soft' }, wd < 0 ? ' (utløpt)' : ' (' + whenText(wd) + ')'))] : null,
      it.insured ? [h('dt', {}, 'Egen forsikring'), h('dd', {}, it.insured)] : null,
      it.barcode ? [h('dt', {}, 'Strekkode'), h('dd', { class: 'num' }, it.barcode)] : null,
      it.serials.length ? [h('dt', {}, 'Serienummer'), h('dd', { class: 'num' }, it.serials.join(', '))] : null,
      it.imeis.length ? [h('dt', {}, it.imeis.length > 1 ? 'IMEI-numre' : 'IMEI'), h('dd', { class: 'num' }, it.imeis.join(', '))] : null,
      h('dt', {}, 'Tagger'), h('dd', {}, M.asList(it.props[M.K.tags]).join(', '))));
    const recs = receiptsFor(it), shared = recs !== it.receipts;
    if (recs.length) {
      const box = h('div', { class: 'box' });
      for (const r of recs) box.append(fileRow(r));
      const readable = shared ? null : it.receipts.find(r => r.path && /\.(pdf|png|jpe?g|webp|heic)$/i.test(r.path) && !/bankutskrift|kontoutskrift/i.test(r.path));
      d.append(h('section', { style: 'display:flex;flex-direction:column;gap:8px' },
        h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, (recs.length > 1 ? 'Kvitteringer' : 'Kvittering') + (shared ? ', felles for samlingen' : it.how === 'brukt' ? ' for kjøpet' : '')),
          readable ? h('button', { class: 'btn small', onclick: () => { S.draft = null; S.autoRead = readable.path; go('e', it.path); } }, icon('receipt', 16), 'Fyll inn fra kvitteringen') : null),
        box));
    }
    const og = originalsSection(it); if (og) d.append(og);
    if (parts.length || (!it.parent && it.category !== 'Bøker' && !M.isConsumable(it) && !M.isGone(it))) d.append(partsSection(it, parts));
    const inside = S.booksOf.get(it.path) || [];
    if (inside.length || it.category === 'Bøker') {
      const read = inside.filter(b => b.read).length;
      d.append(h('section', { style: 'display:flex;flex-direction:column;gap:8px' },
        h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Bøker i samlingen'),
          inside.length ? h('span', { class: 'hint' }, inside.length + ' bøker, ' + read + ' lest') : null),
        inside.length ? bookGrid(inside, true) : h('p', { class: 'placeholder' }, 'Ingen bøker lagt inn ennå.'),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          h('a', { class: 'btn small', href: '#/nybok/' + it.path.split('/').map(encodeURIComponent).join('/') }, icon('plus', 16), 'Legg til bok'),
          S.store.scan ? h('button', { class: 'btn small', onclick: () => scanBook(it.path) }, icon('scan', 16), 'Skann ISBN') : null,
          inside.length ? h('a', { class: 'btn small ghost', href: '#/boker', onclick: () => { S.bookFilter = it.path; } }, 'Vis på Bøker-siden') : null)));
    }
    const dc = docsSection(it); if (dc) d.append(dc);
    if (!M.isGone(it)) {
      if (it.lentTo || !M.isConsumable(it)) d.append(loanSection(it));
      const cover = coverSection(it); if (cover) d.append(cover);
      if (it.care.length || !M.isConsumable(it)) d.append(careSection(it));
    }
    d.append(historySection(it));
    const body = bodyHtml(it);
    d.append(h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Notater'),
      body ? h('div', { class: 'md', html: body }) : h('p', { class: 'placeholder' }, 'Ingen notater ennå.')));
    d.append(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('button', { class: 'btn small ghost', onclick: () => {
      const C = claimState(); if (!C.picked.includes(it.path)) C.picked.push(it.path);
      (S.exportOpts || (S.exportOpts = { format: 'html', scope: 'all', files: true })).format = 'claim'; go('eksport');
    } }, 'Lag skademelding'),
      M.isGone(it) || S.leave === it.path ? null : h('button', { class: 'btn small ghost', onclick: () => { S.leave = it.path; render(); document.getElementById('leave')?.scrollIntoView({ block: 'center' }); } }, 'Solgt, gitt bort eller tapt')));
    if (S.leave === it.path && !M.isGone(it)) d.append(leaveForm(it));
    frag.append(d);
    fillImages(d);
    return frag;
  }

  /**
   * Writes changes to one or several notes, [[item, form, event]], where event is a line for the history or null. The
   * change can be undone on [home]'s page (or in the bar for several) until something else is changed there.
   */
  async function writeItems(list, msg, home) {
    const notes = [];
    try {
      for (const [it, form, event] of list) {
        const before = await S.store.readText(it.path);
        const text = M.noteText(it, Object.assign(baseForm(it), form, event ? { body: M.joinHistory(it.notes, [...it.history, { from: todayIso(), to: '', text: event }]) } : {}));
        await S.store.writeText(it.path, text);
        notes.push({ path: it.path, before, after: text });
      }
    } catch (e) { msg = (notes.length ? notes.length + ' av ' + list.length + ' er endret. ' : '') + (e.message || e); }
    if (notes.length) { S.useUndo = { path: home, notes }; await load(); render(); }
    toast(msg);
    return notes.length === list.length;
  }
  function undoButton(it) {
    const U = S.useUndo && S.useUndo.path === (it ? it.path : null) ? S.useUndo : null;
    return U ? h('button', { class: 'btn small ghost', onclick: async () => {
      S.useUndo = null;
      let kept = 0;
      try {
        for (const n of U.notes) if (await S.store.readText(n.path) === n.after) await S.store.writeText(n.path, n.before); else kept++;
        await load(); render(); toast(kept ? (U.notes.length === 1 ? 'Notatet er endret siden, så det kan ikke angres her.' : kept + ' notater er endret siden og ble ikke angret.') : 'Angret');
      } catch (e) { toast(e.message || String(e)); }
    } }, 'Angre') : null;
  }

  // ------------------------------------------------------------------ sold, given away, lost

  function goneSection(it) {
    const parts = S.out.filter(x => x.parent === it);
    return h('section', { class: 'box', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:8px' }, h('b', {}, M.goneText(it)),
      it.goneSum !== null && it.value !== null ? h('span', { class: 'soft' }, 'Du betalte ' + M.kr(it.value) + '.') : null,
      parts.length ? h('span', { class: 'soft' }, 'Sammen med ' + parts.map(x => x.name).join(', ') + '.') : null,
      h('span', { class: 'hint' }, 'Regnes ikke med lenger, men ligger her og under «Solgt eller borte».'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, undoButton(it) || h('button', { class: 'btn small', onclick: () => {
        const back = { goneHow: null, goneDate: null, goneTo: null, goneSum: null };
        writeItems([it, ...parts].map(x => [x, back, 'Tilbake i inventaret']), 'Tilbake i inventaret', it.path);
      } }, 'Jeg har den igjen')));
  }

  /** How it went, when, to whom and what came back for it. A collection takes its parts along unless told not to. */
  function leaveForm(it) {
    const L = S.leaveDraft && S.leaveDraft.path === it.path ? S.leaveDraft : (S.leaveDraft = { path: it.path, how: 'Solgt', date: todayIso(), to: '', sum: '', parts: true, err: '' });
    const parts = partsOf(it), books = (S.booksOf.get(it.path) || []).length, person = L.how === 'Solgt' || L.how === 'Gitt bort', again = () => { document.getElementById('leave').replaceWith(leaveForm(it)); };
    return h('section', { id: 'leave', class: 'box', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:10px' },
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, M.GONE.map(g => h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(L.how === g), onclick: () => { L.how = g; again(); } }, L.how === g ? icon('check', 14) : null, g))),
      h('div', { class: 'two' }, h('label', { class: 'f' }, 'Dato', h('input', { class: 'input', type: 'date', value: L.date, oninput: e => { L.date = e.target.value; } })),
        L.how === 'Gitt bort' ? null : h('label', { class: 'f' }, L.how === 'Solgt' ? 'Solgt for (kr)' : 'Erstatning (kr)', h('input', { class: 'input num', inputmode: 'decimal', value: L.sum, oninput: e => { L.sum = e.target.value; } }))),
      person ? h('label', { class: 'f' }, 'Til', h('input', { class: 'input', value: L.to, placeholder: 'Navn, eller Finn.no', oninput: e => { L.to = e.target.value; } })) : null,
      parts.length ? h('label', { class: 'checkrow' }, h('input', { type: 'checkbox', checked: L.parts, onchange: e => { L.parts = e.target.checked; } }), 'Gjelder også ' + (parts.length === 1 ? 'delen' : 'de ' + parts.length + ' delene') + ' i samlingen') : null,
      books ? h('span', { class: 'hint' }, 'Bøkene i samlingen blir liggende under Bøker.') : null,
      h('p', { class: 'err', role: 'alert', hidden: !L.err }, L.err),
      h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'btn small primary', onclick: async () => {
        const sum = L.how === 'Gitt bort' || !L.sum.trim() ? null : M.num(L.sum);
        if (L.how !== 'Gitt bort' && L.sum.trim() && !(sum >= 0)) { L.err = 'Beløpet må være et tall, for eksempel 500.'; return again(); }
        const form = { goneHow: L.how, goneDate: L.date || null, goneTo: person ? L.to.trim() : null, goneSum: sum }, says = M.goneText(Object.assign({}, form, { goneDate: null, goneTo: form.goneTo || '' }));
        S.leave = S.leaveDraft = null;
        await writeItems([[it, form, says], ...(L.parts ? parts : []).map(x => [x, Object.assign({}, form, { goneSum: null }), L.how + ' sammen med ' + it.name])], says, it.path);
      } }, 'Lagre'), h('button', { class: 'btn small ghost', onclick: () => { S.leave = S.leaveDraft = null; render(); } }, 'Avbryt')));
  }

  // ------------------------------------------------------------------ documents and maintenance

  function docsSection(it) {
    if (!it.docs.length) return null;
    return h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Dokumenter'), h('div', { class: 'box' }, it.docs.map(fileRow)));
  }

  /** How long before maintenance is due the overview says so. */
  const CARE_DAYS = 7;
  const lower = t => /^\p{Lu}\p{Ll}/u.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
  const careWhen = d => d.days < 0 ? -d.days + (d.days === -1 ? ' dag' : ' dager') + ' på overtid' : whenText(d.days);
  const careText = d => lower(d.care.what) + ' ' + (d.days < 0 ? 'er ' : '') + careWhen(d);

  /** What has to be done again and again: when next, one press when it is done, and a small form to add or change one. */
  /** What the chosen home contents insurance says about this thing, or nothing when none is chosen. */
  function coverSection(it) {
    const key = (S.settings.insurance || {}).policy, c = it.insured ? null : L.forThing(it, key); if (!c) return null;
    const row = (a, b, cls) => h('div', { class: 'row' }, h('span', {}, a), h('span', { class: 'v num ' + (cls || '') }, b)), kr = v => M.kr(Math.round(v));
    const notes = !c.covered ? ['Motorkjøretøy er ikke med i innboforsikringen, og el-sparkesykkel må ha egen ansvarsforsikring.'] : [
      c.over ? 'Tingen koster mer enn grensen. Vurder en egen forsikring for den.' : null,
      c.small ? 'Studentmedlemmer får ikke utbetalt skader under 3 000 kr, men flere ting i samme skade regnes sammen.' : null,
      c.resale ? 'Brukte ting og samleobjekter erstattes med det de er verdt brukt.' : null,
      c.payout === null ? (c.cost === null ? 'Fyll inn verdien for å få et anslag.' : 'Fyll inn datoen for å få et anslag.') : 'Anslag for en ting som er helt tapt. Slitasje kan trekkes fra. Selskapet avgjør.',
    ].filter(Boolean);
    return h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Dekning'),
      h('div', { class: 'box' }, h('a', { class: 'row', href: '#/forsikring', style: 'color:inherit' }, h('span', {}, L.POLICIES[key].short), h('span', { class: 'v' }, c.name)),
        c.covered ? [row(c.each ? 'Grense' : 'Grense for alle slike', kr(c.limit), c.over ? 'warnText' : ''), row('Egenandel', c.deductible ? kr(c.deductible) : 'Ingen'),
          c.percent !== null ? row('Fradrag for alder', c.percent + ' %') : null, c.payout !== null ? row('Anslått utbetalt', c.small ? 'Ingenting alene' : 'ca. ' + kr(c.payout)) : null] : row('Dekket', 'Nei', 'warnText')),
      h('p', { class: 'hint', style: 'margin:0' }, notes.join(' ')));
  }

  function careSection(it) {
    const E = S.careDraft && S.careDraft.path === it.path ? S.careDraft : null;
    const write = (care, event, msg) => { S.careDraft = null; return writeItems([[it, { care }, event]], msg, it.path); };
    const rows = it.care.map((line, k) => {
      const c = P.parseCare(line);
      if (!c) return h('div', { class: 'row' }, h('span', {}, line), h('span', { class: 'hint' }, 'Uten «hver …»'));
      const d = P.careDue([it], Infinity).find(x => x.index === k);
      return h('div', { class: 'row', style: 'flex-wrap:wrap;height:auto;padding-top:10px;padding-bottom:10px;gap:8px' },
        h('span', { style: 'display:flex;flex-direction:column;gap:2px;flex:1;min-width:160px' }, h('b', { style: 'font-weight:600' }, c.what), h('span', { class: d && d.days <= CARE_DAYS ? 'warnText' : 'soft', style: 'font-size:13px' }, P.often(c)[0].toUpperCase() + P.often(c).slice(1) + (d ? ', neste ' + M.dateLong(d.next) + ' (' + careWhen(d) + ')' : ', ikke gjort ennå'))),
        h('span', { style: 'display:flex;gap:4px' }, h('button', { class: 'btn small', onclick: () => write(it.care.map((l, n) => n === k ? P.careLine(Object.assign({}, c, { last: todayIso() })) : l), c.what, 'Ført som gjort i dag') }, 'Gjort i dag'),
          h('button', { class: 'btn small ghost', onclick: () => { S.careDraft = { path: it.path, at: k, what: c.what, every: String(c.every), unit: c.unit, last: c.last || '' }; render(); } }, 'Endre')));
    });
    const sec = h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Vedlikehold'), rows.length ? h('div', { class: 'box' }, rows) : null);
    if (!E) {
      sec.append(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('button', { class: 'btn small', onclick: () => { S.careDraft = { path: it.path, at: null, what: '', every: '1', unit: 'år', last: todayIso() }; render(); } }, icon('plus', 16), 'Legg til påminnelse'), undoButton(it)));
      return sec;
    }
    const err = h('p', { class: 'err', role: 'alert', hidden: true });
    sec.append(h('div', { class: 'box', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:10px' },
      h('label', { class: 'f' }, 'Hva skal gjøres', h('input', { class: 'input', value: E.what, placeholder: 'Avkalke, bytte filter, service …', oninput: e => { E.what = e.target.value; } })),
      h('div', { class: 'two' }, h('label', { class: 'f' }, 'Hver', h('input', { class: 'input num', inputmode: 'numeric', value: E.every, oninput: e => { E.every = e.target.value; } })),
        h('label', { class: 'f' }, 'Dag, uke, måned eller år', h('select', { class: 'input', onchange: e => { E.unit = e.target.value; } }, P.UNITS.map(u => h('option', { value: u, selected: E.unit === u }, u))))),
      h('label', { class: 'f' }, 'Sist gjort', h('input', { class: 'input', type: 'date', value: E.last, oninput: e => { E.last = e.target.value; } })), h('p', { class: 'hint', style: 'margin:0' }, 'Første påminnelse regnes fra denne datoen.'), err,
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('button', { class: 'btn small primary', onclick: async () => {
        const line = P.careLine({ what: E.what, every: Number(E.every), unit: E.unit, last: E.last || todayIso() });
        const bad = !E.what.trim() ? 'Skriv hva som skal gjøres.' : !/^\d{1,3}$/.test(E.every.trim()) || !P.parseCare(line) ? 'Skriv et helt tall fra 1 til 999.' : '';
        if (bad) { err.hidden = false; err.textContent = bad; return; }
        if (S.store.askNotifications) S.store.askNotifications();
        await write(E.at === null ? [...it.care, line] : it.care.map((l, n) => n === E.at ? line : l), null, 'Påminnelsen er lagret');
      } }, 'Lagre'), h('button', { class: 'btn small ghost', onclick: () => { S.careDraft = null; render(); } }, 'Avbryt'),
        E.at === null ? null : h('button', { class: 'btn small ghost', onclick: () => write(it.care.filter((l, n) => n !== E.at), null, 'Påminnelsen er fjernet') }, 'Fjern'))));
    return sec;
  }

  // ------------------------------------------------------------------ the shopping list

  const SHOP = 'Handleliste.md';
  /** The list is a note anywhere in the vault called Handleliste; a new one is put beside the folder of the things. */
  async function loadShop() {
    const path = (S.files.find(f => M.basename(f.p).toLowerCase() === SHOP.toLowerCase()) || {}).p || null;
    let text = '';
    if (path) try { text = await S.store.readText(path); } catch (_) {}
    S.shop = { path, text, entries: P.listOf(text) };
  }
  const shopItem = e => { const p = e.link && S.idx ? S.idx.resolve(e.link, S.shop.path || '') : null; return p ? S.byPath.get(p) || null : null; };
  const shopOpen = () => S.shop.entries.filter(e => !e.done);
  const onShop = it => shopOpen().some(e => shopItem(e) === it);
  const lowNotListed = () => S.items.concat(S.used).filter(i => P.isLow(i) && !onShop(i));

  /** Changes the note as it is now, which may be newer than what was read. */
  async function changeShop(fn) {
    const path = S.shop.path || M.join(M.dirname(S.itemsDir) || S.itemsDir, SHOP);
    const now = S.shop.path ? await S.store.readText(path) : '';
    const text = fn(now);
    if (text !== now) await S.store.writeText(path, text);
    if (!S.shop.path) await load(); else S.shop = { path, text, entries: P.listOf(text) };
  }
  async function shopDo(fn, msg) {
    try { await changeShop(fn); if (msg) toast(msg); } catch (e) { toast(e.message || String(e)); try { await loadShop(); } catch (_) {} }
    render();
  }
  const addShop = items => shopDo(t => items.reduce((x, it) => P.addTo(x, M.wikilink(it.name)), t), items.length === 1 ? 'Satt på handlelisten' : items.length + ' ting satt på handlelisten');

  function shopPage() {
    const page = h('div', { class: 'page wide' });
    if (!wide.matches) page.append(h('div', { class: 'rchead' }, h('a', { class: 'btn small ghost', href: '#/' }, icon('back', 16), 'Tilbake')));
    page.append(h('h1', { class: 't' }, 'Handleliste'));
    const input = h('input', { class: 'input', placeholder: 'Hva må kjøpes?', 'aria-label': 'Hva må kjøpes?' });
    page.append(h('form', { style: 'display:flex;gap:8px', onsubmit: async e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; await shopDo(t => P.addTo(t, v)); document.querySelector('#shopadd input')?.focus(); }, id: 'shopadd' }, input, h('button', { class: 'btn primary', type: 'submit', style: 'flex:none;white-space:nowrap' }, 'Legg til')));

    const low = lowNotListed();
    if (low.length) page.append(h('h2', { class: 'sec' }, 'Snart tomt'), h('div', { class: 'box' }, low.map(i => h('div', { class: 'row' }, h('a', { href: itemHref(i.path), style: 'color:inherit' }, i.name, h('span', { class: 'soft' }, i.usedUp ? ', brukt opp' : ', ' + amountText(i.count) + ' igjen')),
      h('button', { class: 'btn small', onclick: () => addShop([i]) }, 'Sett på listen')))),
      low.length > 1 ? h('div', {}, h('button', { class: 'btn small', onclick: () => addShop(low) }, 'Sett alle på listen')) : '');

    const open = shopOpen(), done = S.shop.entries.filter(e => e.done);
    const row = e => {
      const it = shopItem(e), B = S.buy && S.buy.text === e.text && S.buy.line === e.line ? S.buy : null;
      const tick = () => {
        if (!e.done && it && !it.goneHow && M.isConsumable(it)) { S.buy = { text: e.text, line: e.line, n: '1', price: '', best: '', err: '' }; return render(); }
        shopDo(t => P.setDone(t, e, !e.done));
      };
      const name = it ? it.name + (e.text.replace(/^\[\[[^\]]+\]\]/, '') || '') : e.link ? e.text.replace(/^\[\[[^\]]+\]\]/, e.link) : e.text;
      const r = h('div', { class: 'row' }, h('label', { style: 'display:flex;gap:10px;align-items:center;flex:1;min-width:0;overflow-wrap:anywhere' + (e.done ? ';text-decoration:line-through;color:var(--soft)' : '') }, h('input', { type: 'checkbox', checked: e.done || !!B, onchange: B ? () => { S.buy = null; render(); } : tick }), h('span', {}, name)),
        h('span', { style: 'display:flex;gap:4px;align-items:center' }, it ? h('a', { class: 'btn small ghost', href: itemHref(it.path) }, 'Vis') : null, h('button', { class: 'btn small ghost', 'aria-label': 'Fjern ' + name, onclick: () => shopDo(t => P.removeFrom(t, e)) }, icon('close', 16))));
      if (!B) return r;
      return [r, h('form', { style: 'padding:0 14px 14px;display:flex;flex-direction:column;gap:10px', onsubmit: async ev => {
        ev.preventDefault();
        const n = M.num(B.n), price = B.price.trim() ? M.num(B.price) : null;
        if (!(n > 0) || B.price.trim() && !(price >= 0)) { B.err = 'Antall og pris må være tall.'; return render(); }
        S.buy = null;
        // the list first: if it was changed elsewhere, nothing is bought twice
        try { await changeShop(t => P.setDone(t, e, true)); } catch (x) { toast(x.message || String(x)); await loadShop(); return render(); }
        await writeItems([[it, P.bought(it, n, price, B.best || null), 'Kjøpt ' + amountText(n) + (price !== null ? ' for ' + M.kr(price) : '')]], 'Lagt i beholdningen', it.path);
      } }, h('div', { class: 'two' }, h('label', { class: 'f' }, 'Antall kjøpt', h('input', { class: 'input num', inputmode: 'decimal', value: B.n, oninput: x => { B.n = x.target.value; } })),
        h('label', { class: 'f' }, 'Pris til sammen (kr)', h('input', { class: 'input num', inputmode: 'decimal', value: B.price, placeholder: 'Som sist', oninput: x => { B.price = x.target.value; } }))),
        h('label', { class: 'f' }, 'Best før', h('input', { class: 'input', type: 'date', value: B.best, oninput: x => { B.best = x.target.value; } })),
        h('p', { class: 'err', role: 'alert', hidden: !B.err }, B.err),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('button', { class: 'btn small primary', type: 'submit' }, 'Legg i beholdningen'), h('button', { class: 'btn small ghost', type: 'button', onclick: () => { S.buy = null; shopDo(t => P.setDone(t, e, true)); } }, 'Bare kryss av')))];
    };
    page.append(h('h2', { class: 'sec' }, 'Må kjøpes'), open.length ? h('div', { class: 'box' }, open.map(row)) : h('p', { class: 'placeholder', style: 'margin:0' }, 'Listen er tom.'));
    if (done.length) page.append(h('h2', { class: 'sec' }, 'Kjøpt'), h('div', { class: 'box' }, done.map(row)), h('div', {}, h('button', { class: 'btn small', onclick: () => shopDo(P.clearDone, 'Kjøpte ting er fjernet fra listen') }, 'Fjern de kjøpte')));
    page.append(h('p', { class: 'hint' }, 'Listen er notatet ' + (S.shop.path || SHOP) + ' i hvelvet, så den kan også åpnes i Obsidian. For å få beskjed når noe snart er tomt, fyll inn «Si fra ved» på tingen under Rediger.'));
    return page;
  }

  // ------------------------------------------------------------------ is the insurance large enough

  function insurancePage() {
    const page = h('div', { class: 'page wide' }), I = Object.assign({ sum: null, limit: null, places: null, policy: null }, S.settings.insurance), lo = L.POLICIES[I.policy] ? I.policy : null;
    if (!wide.matches) page.append(h('div', { class: 'rchead' }, h('a', { class: 'btn small ghost', href: '#/statistikk' }, icon('back', 16), 'Tilbake')));
    page.append(h('h1', { class: 't' }, 'Forsikring'), h('p', { class: 'soft', style: 'margin:0' }, 'Sammenligner tingene dine med innboforsikringen. Det du velger og skriver her, blir i hvelvet.'));
    const keep = async ch => { S.settings.insurance = Object.assign(I, ch); await saveSettings(); render(); };
    const amount = (key, label, ph) => h('label', { class: 'f' }, label, h('input', { class: 'input num', inputmode: 'decimal', value: I[key] ? amountText(I[key]) : '', placeholder: ph, onchange: e => { const v = e.target.value.trim() ? M.num(e.target.value) : null; if (v !== null && !(v >= 0)) return toast('Skriv et tall, for eksempel 500000.'); keep({ [key]: v || null }); } }));
    page.append(h('label', { class: 'f' }, 'Innboforsikringen min', h('select', { class: 'input', onchange: e => keep({ policy: e.target.value || null }) },
      [['', 'En annen, jeg skriver inn tallene']].concat(Object.entries(L.POLICIES).map(([k, p]) => [k, p.name])).map(([k, t]) => h('option', { value: k, selected: k === (lo || '') }, t)))));
    if (!lo) page.append(h('div', { class: 'two' }, amount('sum', 'Innboforsikring (kr)', 'Står i polisen'), amount('limit', 'Grense for én ting (kr)', 'Høyeste for enkeltting')));
    const all = M.counted(S.items, S.books), names = [...new Set(all.flatMap(i => i.places))].sort((a, b) => a.localeCompare(b, 'nb'));
    const has = (i, p) => p === '' ? !i.places.length : i.places.includes(p), choices = names.concat(all.some(i => !i.places.length) ? [''] : []);
    if (choices.length > 1) {
      const on = p => !I.places || I.places.includes(p);
      page.append(h('div', { style: 'display:flex;flex-direction:column;gap:8px' }, h('span', { style: 'font-size:13px;font-weight:500;color:var(--ink2)' }, 'Forsikringen gjelder ting her'),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, choices.map(p => h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(on(p)), onclick: () => { const now = choices.filter(x => x === p ? !on(x) : on(x)); keep({ places: now.length === choices.length ? null : now }); } }, on(p) ? icon('check', 14) : null, p || 'Uten plassering')))));
    }
    const here = I.places ? all.filter(i => I.places.some(p => has(i, p))) : all, c = P.coverage(here, I), o = lo ? L.overview(here, lo) : null, kr = v => M.kr(Math.round(v));
    page.append(h('div', { class: 'tiles' }, h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Koster å kjøpe på nytt'), h('b', { class: 'num' }, kr(c.need))),
      lo ? h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Forsikringssum'), h('b', {}, 'Uten øvre grense'))
        : I.sum ? h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Forsikringssum'), h('b', { class: 'num' }, kr(I.sum))) : null,
      c.ownItems.length ? h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Egen forsikring, ' + c.ownItems.length + ' ting'), h('b', { class: 'num' }, kr(c.own))) : null));
    if (!lo) page.append(h('p', { class: 'box ' + (c.left !== null && c.left < 0 ? 'warnText' : ''), style: 'margin:0;padding:12px 14px;font-weight:600', role: 'status' }, c.left === null ? 'Skriv inn forsikringssummen for å se om den dekker tingene.'
      : c.left < 0 ? 'Forsikringssummen er ' + kr(-c.left) + ' for lav for det som er registrert.' : 'Forsikringssummen dekker det som er registrert, med ' + kr(c.left) + ' til overs.'));
    // a collection whose value is what its parts add up to is not missing one
    const unknown = c.unknown.filter(i => shownValue(i) === null);
    const rows = list => h('div', { class: 'box' }, list.map(i => h('a', { class: 'row', href: thingHref(i), style: 'color:inherit;text-decoration:none' }, h('span', {}, i.name), h('span', { class: 'v num' }, P.replaceCost(i) === null ? 'Uten verdi' : kr(P.replaceCost(i))))));
    if (lo) {
      const bad = o.rows.filter(r => r.over);
      page.append(h('p', { class: 'box ' + (bad.length ? 'warnText' : ''), style: 'margin:0;padding:12px 14px;font-weight:600', role: 'status' }, bad.length ? 'Over grensen: ' + bad.map(r => r.name.toLowerCase()).join(', ') + '.' : 'Ingenting av det som er registrert, er over grensene.'));
      const line = (name, sub, v, cls) => h('div', { class: 'row', style: 'height:auto;padding-top:10px;padding-bottom:10px' }, h('span', { style: 'display:flex;flex-direction:column;gap:2px' }, name, sub ? h('span', { class: 'soft', style: 'font-size:13px' }, sub) : null), h('span', { class: 'v num ' + (cls || ''), style: 'flex:none' }, v));
      if (o.rows.length) page.append(h('h2', { class: 'sec' }, 'Tingene dine mot grensene'), h('div', { class: 'box' }, o.rows.map(r => line(r.name,
        r.count + ' ting, ' + (!r.sum ? 'uten verdi' : r.each && r.count > 1 ? 'dyreste ' + kr(r.top) : kr(r.sum)) + (r.deductible === null ? '' : r.deductible ? ', egenandel ' + kr(r.deductible) : ', ingen egenandel'),
        r.limit === null ? 'Ikke dekket' : kr(r.limit) + (r.each ? ' per ting' : ' samlet'), r.over || r.limit === null ? 'warnText' : ''))));
      if (o.above.length) page.append(h('h2', { class: 'sec' }, 'Over grensen'), rows(o.above), h('p', { class: 'hint' }, 'Disse kan trenge en egen forsikring. Har de det allerede, skriver du det i «Egen forsikring» på tingen.'));
      if (o.uncovered.length) page.append(h('h2', { class: 'sec' }, 'Ikke med i innboforsikringen'), rows(o.uncovered));
      for (const [title, list] of L.terms(lo)) page.append(h('h2', { class: 'sec' }, title), h('div', { class: 'box' }, list.map(([a, b]) => line(a, null, b))));
      page.append(h('p', { class: 'hint' }, 'Lest fra vilkårene ' + M.dateLong(L.READ) + '. Vilkårene fornyes hvert år, så sjekk dem før du melder en skade. Der de ikke sier om en grense er per ting eller samlet, regner appen forsiktig. Du må være medlem av et LO-forbund som har forsikringen, og ikke ha reservert deg. Elevmedlemmer har den ikke.'),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, L.LINKS.map(([t, u]) => h('a', { class: 'btn small', href: u, target: '_blank', rel: 'noopener' }, t))));
    } else if (c.above.length) page.append(h('h2', { class: 'sec' }, 'Over grensen for én ting'), rows(c.above), h('p', { class: 'hint' }, 'Disse kan trenge en egen forsikring. Har de det allerede, skriver du det i «Egen forsikring» på tingen.'));
    if (c.ownItems.length) page.append(h('h2', { class: 'sec' }, 'Har egen forsikring'), rows(c.ownItems));
    if (unknown.length) page.append(h('h2', { class: 'sec' }, 'Mangler verdi, ikke regnet med'), rows(unknown.slice(0, 30)), unknown.length > 30 ? h('p', { class: 'hint' }, 'Og ' + (unknown.length - 30) + ' til.') : '');
    page.append(h('p', { class: 'hint' }, 'Regnet ut fra kjøpesummen, og fra nyprisen for ting du har kjøpt brukt eller fått. Ting som ikke er registrert, er ikke med, og prisene kan ha steget siden kjøpet.' + (lo ? '' : ' Sjekk vilkårene hos selskapet; mange har egne grenser for blant annet smykker, sykler og ting utenfor hjemmet.')));
    return page;
  }

  // ------------------------------------------------------------------ changing several at once

  function pickList(list) {
    return h('ul', { class: 'list picklist' }, list.map(i => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(S.pick.has(i.path)), onclick: e => {
      if (S.pick.has(i.path)) S.pick.delete(i.path); else S.pick.add(i.path);
      e.currentTarget.setAttribute('aria-pressed', String(S.pick.has(i.path))); pickCount();
    } }, h('span', { class: 'pickbox' }, icon('check', 16)), thumb(i), h('span', { class: 'nm' }, h('b', {}, i.name), h('span', {}, [i.category || 'Uten kategori', M.placeText(i) || 'Uten plassering'].join(', ')))))));
  }
  const pickCount = () => { const b = document.getElementById('pickgo'); if (b) { b.textContent = 'Endre ' + S.pick.size; b.disabled = !S.pick.size; } };
  function pickBar() {
    const B = S.bulk || (S.bulk = { place: '', category: '', keep: false });
    const cats = [...new Set([...M.CATEGORIES.map(c => c[0]), ...S.items.map(i => i.category).filter(Boolean)])];
    return h('form', { class: 'pickbar box', onsubmit: async e => {
      e.preventDefault();
      const place = B.place.trim(), category = B.category.trim();
      if (!place && !category) return toast('Skriv en plassering eller en kategori først.');
      const items = [...S.pick].map(p => S.byPath.get(p)).filter(Boolean);
      const list = items.map(i => [i, Object.assign({}, place ? { places: B.keep ? [...new Set([...i.places, place])] : [place] } : {}, category ? { category } : {}), null]);
      S.pick = new Set(); S.bulk = null;
      await writeItems(list, items.length + ' ting er endret', null);
    } },
      h('div', { class: 'two' }, h('label', { class: 'f' }, 'Ny plassering', h('input', { class: 'input', list: 'bulkplaces', value: B.place, placeholder: 'Uendret', oninput: e => { B.place = e.target.value; } }), h('datalist', { id: 'bulkplaces' }, M.places(S.items).map(p => h('option', { value: p.name })))),
        h('label', { class: 'f' }, 'Ny kategori', h('input', { class: 'input', list: 'bulkcats', value: B.category, placeholder: 'Uendret', oninput: e => { B.category = e.target.value; } }), h('datalist', { id: 'bulkcats' }, cats.map(c => h('option', { value: c }))))),
      h('label', { class: 'checkrow' }, h('input', { type: 'checkbox', checked: B.keep, onchange: e => { B.keep = e.target.checked; } }), 'Behold de gamle plasseringene også'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, h('button', { class: 'btn small primary', type: 'submit', id: 'pickgo', disabled: !S.pick.size }, 'Endre ' + S.pick.size),
        h('button', { class: 'btn small', type: 'button', onclick: () => { const l = shown(); const all = l.every(i => S.pick.has(i.path)); for (const i of l) if (all) S.pick.delete(i.path); else S.pick.add(i.path); refreshList(); pickCount(); } }, 'Velg alle'), undoButton(null)));
  }

  /** How many are left and best before, with one press for each one used and one for when it is all gone. */
  function useSection(it) {
    const wine = M.isWine(it), days = M.bestDays(it), n = it.count;
    const write = (form, event, msg) => writeItems([[it, form, event]], msg, it.path), undo = undoButton(it);
    const box = h('div', { class: 'box', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:8px' });
    if (it.usedUp) box.append(h('span', {}, h('b', {}, 'Brukt opp'), ' ' + M.dateLong(it.usedUp)), h('span', { class: 'hint' }, 'Regnes ikke med i verdien lenger, men ligger her og under «Brukt opp».'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, undo || h('button', { class: 'btn small', onclick: () => write({ usedUp: null }, 'Lagt tilbake', 'Lagt tilbake i inventaret') }, 'Jeg har den fortsatt')));
    else {
      const one = async () => { const f = M.useOne(it, todayIso()); await write(f, f.usedUp ? 'Brukt opp' : (wine ? 'Åpnet 1, ' : 'Brukt 1, ') + amountText(f.count) + ' igjen', f.usedUp ? 'Brukt opp' : amountText(f.count) + ' igjen'); };
      box.append(h('span', {}, h('b', {}, n === null ? 'Antall ikke oppgitt' : amountText(n) + ' igjen')));
      if (it.bestBefore) box.append(h('span', { class: days <= bestDays() ? 'warnText' : 'soft' }, 'Best før ' + M.dateLong(it.bestBefore) + (days < 0 ? ' (gått ut)' : ' (' + whenText(days) + ')')));
      box.append(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        n !== null && n > 1 ? h('button', { class: 'btn small primary', onclick: one }, wine ? 'Åpnet én' : 'Brukt én') : null,
        h('button', { class: 'btn small' + (n !== null && n > 1 ? '' : ' primary'), onclick: () => write({ usedUp: todayIso() }, 'Brukt opp', 'Brukt opp') }, n !== null && n > 1 ? 'Alt er brukt opp' : 'Brukt opp'), undo));
      if (it.minCount !== null) box.append(h('span', { class: P.isLow(it) ? 'warnText' : 'hint' }, P.isLow(it) ? 'Snart tomt' : 'Sier fra når det er ' + amountText(it.minCount) + ' igjen'));
    }
    box.append(onShop(it) ? h('span', { class: 'hint' }, 'Står på ', h('a', { href: '#/handleliste' }, 'handlelisten'), '.') : h('div', {}, h('button', { class: 'btn small', onclick: () => addShop([it]) }, icon('plus', 16), 'Sett på handlelisten')));
    return h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Beholdning'), box);
  }

  const wineOf = x => ({ name: x.name, type: [x.wineType, x.category].filter(Boolean).join(' '), vintage: x.vintage, bought: x.date, text: x.notes !== undefined ? x.notes : x.body });
  /** What the guide can add to [x] (an item or a draft): only fields that are empty, or null when there is nothing. */
  function wineFill(x) {
    const g = window.Wine.guide(wineOf(x)); if (!g) return null;
    const out = {};
    if (!x.vintage && g.vintage) out.vintage = g.vintage;
    // the years belong together, so a half filled pair is left alone
    if (!x.drinkFrom && !x.drinkTo) { if (g.from) out.drinkFrom = g.from; if (g.to) out.drinkTo = g.to; }
    if (!x.food && g.food) out.food = g.food;
    if (!x.serve && g.serve) out.serve = g.serve;
    return Object.keys(out).length ? { guide: g, fields: out } : null;
  }
  const GUIDE_SOURCE = 'Vinguiden i appen (anslag)';
  const sourceWith = s => !s ? GUIDE_SOURCE : s.includes(GUIDE_SOURCE) ? s : s + ', ' + GUIDE_SOURCE;

  /** When to drink a bottle, what it goes with and how to serve it: from the note, and what is missing from the guide. */
  function wineSection(it) {
    const fill = it.usedUp ? null : wineFill(it), f = fill ? fill.fields : {}, all = Object.assign({}, it, f);
    const est = k => k in f ? h('span', { class: 'soft' }, ' (anslag)') : null;
    const state = it.usedUp ? null : M.drinkState(all), span = all.drinkFrom && all.drinkTo ? all.drinkFrom + '–' + all.drinkTo : all.drinkTo ? 'innen ' + all.drinkTo : all.drinkFrom ? 'fra ' + all.drinkFrom : '';
    const src = it.wineSource && /^https?:\/\/\S+$/.test(it.wineSource) ? h('a', { href: it.wineSource, target: '_blank', rel: 'noopener' }, it.wineSource.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]) : it.wineSource;
    return h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Om flasken'),
      state ? h('p', { class: 'box ' + (state === 'past' || state === 'last' ? 'warnText' : ''), style: 'margin:0;padding:12px 14px;font-weight:600' }, drinkText(all), est('drinkTo') || est('drinkFrom')) : null,
      span || all.food || all.serve ? h('dl', { class: 'facts box' },
        span ? [h('dt', {}, 'Drikkes'), h('dd', {}, span, est('drinkTo') || est('drinkFrom'))] : null,
        all.food ? [h('dt', {}, 'Passer til'), h('dd', {}, all.food, est('food'))] : null,
        all.serve ? [h('dt', {}, 'Servering'), h('dd', {}, all.serve, est('serve'))] : null,
        it.wineSource ? [h('dt', {}, 'Kilde'), h('dd', {}, src)] : null)
        : h('p', { class: 'placeholder', style: 'margin:0' }, 'Skriv vintype, drue eller område under «Rediger», så foreslår appen mat, temperatur og når den bør drikkes.'),
      fill ? h('p', { class: 'hint', style: 'margin:0' }, 'Anslagene er vanlige for «' + fill.guide.kind + '» når flasken har ligget mørkt og kjølig. ', h('button', { class: 'linkbtn', onclick: async () => {
        try { await S.store.writeText(it.path, M.noteText(it, Object.assign(baseForm(it), f, { wineSource: sourceWith(it.wineSource) }))); await load(); render(); toast('Lagret i notatet'); }
        catch (e) { toast(e.message || String(e)); }
      } }, 'Lagre i notatet')) : null,
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, h('span', { class: 'hint' }, 'Søk etter flasken:'),
        window.Wine.links(it).map(([n, u]) => h('a', { class: 'btn small', href: u, target: '_blank', rel: 'noopener' }, n))));
  }

  /** The form's fields for things that are used up, and for bottles. Shown by category, or when asked for. */
  function useFields(D, rerender) {
    const as = Object.assign({}, D, { count: D.count === '' ? null : D.count, minCount: D.minCount === '' ? null : D.minCount });
    if (!M.isConsumable(as) && !D.useOpen) return h('div', {}, h('button', { type: 'button', class: 'btn small', onclick: () => { D.useOpen = true; rerender(); } }, icon('plus', 16), 'Antall og best før'));
    const field = (key, label, attrs) => h('label', { class: 'f' }, label, h('input', Object.assign({ class: 'input', value: D[key], autocomplete: 'off', oninput: e => { D[key] = e.target.value; } }, attrs)));
    const box = h('fieldset', { style: 'margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:12px' },
      h('div', { class: 'two' }, field('count', 'Antall', { class: 'input num', inputmode: 'decimal', placeholder: '1' }), field('bestBefore', 'Best før', { type: 'date' })),
      field('minCount', 'Si fra ved (antall igjen)', { class: 'input num', inputmode: 'decimal', placeholder: 'Ingen beskjed' }),
      h('p', { class: 'hint', style: 'margin:-4px 0 0' }, 'Verdien gjelder alle til sammen, og synker når du bruker av dem.'));
    if (D.usedUp) box.append(field('usedUp', 'Brukt opp', { type: 'date' }));
    if (!M.isWine(as)) return box;
    const yr = { class: 'input num', inputmode: 'numeric', maxlength: 4 };
    box.append(h('div', { class: 'two' }, field('vintage', 'Årgang', Object.assign({ placeholder: '2019' }, yr)), field('wineType', 'Vintype eller område', { placeholder: 'Rødvin, Rioja' })),
      h('div', { class: 'two' }, field('drinkFrom', 'Drikkes fra (år)', yr), field('drinkTo', 'Drikkes til (år)', yr)),
      field('food', 'Passer til', { placeholder: 'Lam, vilt, harde oster' }), field('serve', 'Servering', { placeholder: '16–18 °C' }), field('wineSource', 'Kilde', { placeholder: 'Hvor opplysningene er fra' }),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, h('button', { type: 'button', class: 'btn small', onclick: () => {
        const fill = wineFill(D);
        if (fill) { for (const [k, v] of Object.entries(fill.fields)) D[k] = String(v); D.wineSource = sourceWith(D.wineSource); D.wineMsg = 'Fylt inn for ' + fill.guide.kind + '. Det er anslag, så rett gjerne på dem.'; }
        else D.wineMsg = window.Wine.guide(wineOf(D)) ? 'Alt guiden vet, er alt fylt inn.' : 'Skriv vintype, drue eller område først, for eksempel «Rødvin, Rioja».';
        rerender();
      } }, 'Foreslå fra vinguiden'), h('span', { class: 'hint', role: 'status' }, D.wineMsg || 'Fyller bare inn tomme felt.')));
    return box;
  }

  /** Lent out: to whom, since when, back by when. Lend and take back right here, without the edit form. */
  function loanSection(it) {
    const L = S.loanDraft && S.loanDraft.path === it.path ? S.loanDraft : null;
    const write = async form => {
      await S.store.writeText(it.path, M.noteText(it, Object.assign(baseForm(it), form)));
      S.loanDraft = null; await load(); render();
    };
    const sec = h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Utlånt'));
    if (it.lentTo && !L) {
      const d = M.loanDays(it);
      sec.append(h('div', { class: 'box', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:6px' },
        h('span', {}, 'Utlånt til ', h('b', {}, it.lentTo), it.lentDate ? ' siden ' + M.dateLong(it.lentDate) : ''),
        it.lentDue ? h('span', { class: d !== null && d < 0 ? 'warnText' : 'soft' }, 'Skal tilbake ' + M.dateLong(it.lentDue) + (d < 0 ? ' (' + -d + (d === -1 ? ' dag' : ' dager') + ' over tiden)' : ' (' + whenText(d) + ')')) : null,
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn small primary', onclick: async () => { await write({ lentTo: '' }); toast('Registrert som levert tilbake'); } }, 'Fått den tilbake'),
          h('button', { class: 'btn small ghost', onclick: () => { S.loanDraft = { path: it.path, to: it.lentTo, date: it.lentDate || '', due: it.lentDue || '' }; render(); } }, 'Endre'))));
      return sec;
    }
    if (!L) { sec.append(h('div', {}, h('button', { class: 'btn small', onclick: () => { const t = new Date(); S.loanDraft = { path: it.path, to: '', date: [t.getFullYear(), String(t.getMonth() + 1).padStart(2, '0'), String(t.getDate()).padStart(2, '0')].join('-'), due: '' }; render(); } }, 'Lån ut'))); return sec; }
    const known = [...new Set(S.items.map(i => i.lentTo).filter(Boolean))];
    sec.append(h('div', { class: 'box', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:10px' },
      h('label', { class: 'f' }, 'Lånt til', h('input', { class: 'input', list: 'lentlist', value: L.to, placeholder: 'Navn', oninput: e => { L.to = e.target.value; } }), h('datalist', { id: 'lentlist' }, known.map(n => h('option', { value: n })))),
      h('div', { class: 'two' },
        h('label', { class: 'f' }, 'Fra', h('input', { class: 'input', type: 'date', value: L.date, oninput: e => { L.date = e.target.value; } })),
        h('label', { class: 'f' }, 'Tilbake innen', h('input', { class: 'input', type: 'date', value: L.due, oninput: e => { L.due = e.target.value; } }))),
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { class: 'btn small primary', onclick: async () => { if (!L.to.trim()) return toast('Skriv hvem som låner den.'); await write({ lentTo: L.to.trim(), lentDate: L.date, lentDue: L.due }); if (L.due && S.store.askNotifications) S.store.askNotifications(); toast('Utlånt til ' + L.to.trim()); } }, 'Lagre'),
        h('button', { class: 'btn small ghost', onclick: () => { S.loanDraft = null; render(); } }, 'Avbryt'))));
    return sec;
  }

  /** What a collection holds, with buttons to add a new part or move an item in. On a plain item, a way to start. */
  function partsSection(it, parts) {
    const newHref = '#/ny/' + it.path.split('/').map(encodeURIComponent).join('/');
    const cands = movable(it);
    const pick = cands.length ? h('select', { class: 'btn small', style: 'padding-right:28px', 'aria-label': 'Flytt en eiendel inn i samlingen', onchange: async e => {
      const x = S.byPath.get(e.target.value); if (!x) return;
      try { await setCollection(x, it); await load(); render(); toast('«' + x.name + '» er nå en del av ' + it.name); }
      catch (err) { toast(err.message || String(err)); e.target.value = ''; }
    } }, h('option', { value: '' }, 'Flytt en eiendel hit …'), cands.sort((a, b) => a.name.localeCompare(b.name, 'nb')).map(c => h('option', { value: c.path }, c.name))) : null;
    const btns = h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('a', { class: 'btn small', href: newHref }, icon('plus', 16), 'Legg til del'), pick);
    if (!parts.length) return h('section', { style: 'display:flex;flex-direction:column;gap:8px' },
      h('h2', { class: 'sec', style: 'margin:0' }, 'Samling'),
      h('p', { class: 'hint', style: 'margin:0' }, 'Består dette av flere ting, for eksempel et bilde og rammen? Legg inn hver del, så blir det en samling.'), btns);
    return h('section', { style: 'display:flex;flex-direction:column;gap:8px' },
      h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Inneholder'),
        h('span', { class: 'hint' }, parts.length + (parts.length === 1 ? ' del' : ' deler'))),
      h('div', { class: 'cards parts' }, parts.map(p => itemCard(p, null, true))), btns);
  }

  function fileRow(r) {
    if (!r.path) return h('div', { class: 'file missing' }, h('span', { class: 'tag' }, 'Mangler'), h('span', { class: 'fn' }, r.link, h('br'), h('span', { class: 'soft', style: 'font-size:12px' }, 'Filen finnes ikke i hvelvet')));
    const tag = h('span', { class: 'tag' }, M.isPdf(r.path) ? 'PDF' : '');
    if (M.isImage(r.path)) { const im = h('img', { alt: '' }); setSrc(im, r.path); tag.append(im); }
    return h('button', { class: 'file', onclick: () => openFile(r.path) }, tag, h('span', { class: 'fn' }, M.basename(r.path)), icon('next', 18));
  }

  /** The note's text as HTML: Markdown, with ![[embeds]] of pictures shown and of other files linked. */
  function renderMarkdown(md, embed) {
    let text = String(md || '');
    const tokens = [];
    text = text.replace(/(!?)\[\[([^\]]+)\]\]/g, (_, bang, inner) => {
      const target = inner.split('|')[0].split('#')[0].trim();
      const label = (inner.split('|')[1] || '').trim();
      const r = embed(target, !!bang, label);
      if (r === null) return '';
      tokens.push(r); return '\u0000' + (tokens.length - 1) + '\u0000';
    });
    let html = window.marked ? window.marked.parse(text, { breaks: true, gfm: true }) : text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    html = html.replace(/\u0000(\d+)\u0000/g, (_, n) => tokens[Number(n)]);
    return sanitize(html);
  }

  const ALLOWED = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'DEL', 'CODE', 'PRE', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'A', 'IMG', 'HR', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'SPAN', 'INPUT']);
  function sanitize(html) {
    const t = document.createElement('template'); t.innerHTML = html;
    const walk = n => {
      for (const c of [...n.children]) {
        if (!ALLOWED.has(c.tagName)) { c.replaceWith(document.createTextNode(c.textContent)); continue; }
        for (const a of [...c.attributes]) {
          const ok = ['href', 'src', 'alt', 'title', 'class', 'data-path', 'type', 'checked', 'disabled'].includes(a.name);
          if (!ok || /^\s*javascript:/i.test(a.value)) c.removeAttribute(a.name);
        }
        if (c.tagName === 'INPUT' && c.getAttribute('type') !== 'checkbox') c.remove();
        walk(c);
      }
    };
    walk(t.content);
    return t.innerHTML;
  }

  /** The note's body for the item page: the receipt and photo embeds are shown above, so left out here. */
  function bodyHtml(it) {
    const known = new Set([...it.images, ...it.receipts].map(x => x.link.toLowerCase()));
    const body = String(it.notes !== undefined ? it.notes : it.body || '');
    if (!body.trim()) return '';
    const html = renderMarkdown(body, (target, isEmbed, label) => {
      if (isEmbed && known.has(target.toLowerCase())) return null;
      const p = S.idx.resolve(target, it.path);
      if (isEmbed && p && M.isImage(p)) return '<img data-path="' + escAttr(p) + '" alt="">';
      if (p && !/\.md$/i.test(p)) return '<a class="att" href="#" data-path="' + escAttr(p) + '">' + escText(label || M.basename(p)) + '</a>';
      return escText(label || target);
    });
    return html.replace(/<p>\s*<\/p>/g, '').trim();
  }
  const escText = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const escAttr = s => escText(s).replace(/"/g, '&quot;');

  function fillImages(root) {
    setTimeout(() => {
      root.querySelectorAll('img[data-path]').forEach(im => setSrc(im, im.getAttribute('data-path')));
      root.querySelectorAll('a[data-path]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); openFile(a.getAttribute('data-path')); }));
    });
  }

  // ------------------------------------------------------------------ viewers

  function overlay(title) {
    const pages = h('div', { class: 'pages' });
    const o = h('div', { class: 'overlay', role: 'dialog', 'aria-label': title },
      h('div', { class: 'ob' }, h('span', {}, title), h('div', { style: 'display:flex;gap:4px' },
        h('button', { class: 'btn small', onclick: () => S.store.openExternally(S.overlayPath) }, 'Åpne i annen app'),
        h('button', { class: 'iconbtn', 'aria-label': 'Lukk', onclick: () => o.remove() }, icon('close')))), pages);
    o.addEventListener('keydown', e => { if (e.key === 'Escape') o.remove(); });
    document.body.append(o);
    o.querySelector('button[aria-label=Lukk]').focus();
    return pages;
  }

  function openImages(paths, start, title) {
    S.overlayPath = paths[start];
    const pages = overlay(title);
    const im = h('img', { alt: title }); setSrc(im, paths[start]); pages.append(im);
  }

  /** Shows a file of the vault, or [blob], one that is not in it yet. */
  async function openFile(path, blob) {
    if (blob && M.isImage(path)) {
      const im = h('img', { alt: path }); im.src = URL.createObjectURL(blob); im.onload = () => URL.revokeObjectURL(im.src);
      const pages = overlay(path); pages.append(im); pages.parentNode.querySelector('.ob .btn').remove(); return;
    }
    if (M.isImage(path)) return openImages([path], 0, M.basename(path));
    if (!M.isPdf(path)) return S.store.openExternally(path);
    S.overlayPath = path;
    const pages = overlay(M.basename(path));
    if (blob) pages.parentNode.querySelector('.ob .btn').remove();
    pages.append(h('p', { style: 'color:#fff' }, 'Åpner …'));
    try {
      const lib = window.pdfjsLib;
      if (!lib) throw new Error('Ingen PDF-leser');
      lib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
      const data = new Uint8Array(await (blob || await S.store.readBlob(path)).arrayBuffer());
      const doc = await lib.getDocument({ data }).promise;
      pages.innerHTML = '';
      const width = Math.min(pages.clientWidth - 16, 900);
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const vp1 = page.getViewport({ scale: 1 });
        const scale = (width / vp1.width) * (window.devicePixelRatio || 1);
        const vp = page.getViewport({ scale });
        const c = h('canvas', { width: Math.round(vp.width), height: Math.round(vp.height), style: 'width:' + Math.round(vp.width / (window.devicePixelRatio || 1)) + 'px' });
        pages.append(c);
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      }
    } catch (e) {
      pages.innerHTML = '';
      pages.append(h('p', { style: 'color:#fff' }, 'Kunne ikke vise PDF-en her.'), blob ? '' : h('button', { class: 'btn', onclick: () => S.store.openExternally(path) }, 'Åpne i annen app'));
    }
  }

  // ------------------------------------------------------------------ in 3D

  /** Everything in a book's note that can tell which series it belongs to. */
  const seriesOf = b => [].concat(b.props.Serie || [], b.collectionLink || [], b.props.Forlag || []).map(String);

  /** What the 3D view shows of a thing or book, or null when there is nothing: a book always has something. */
  function threeOf(it) {
    const book = it.kind === 'book', sides = {};
    for (const [k, f] of Object.entries(it.three.sides)) if (f.path && (it.how === 'gave' || !M.GIFT_SIDES.includes(k))) sides[k] = f.path;
    const models = it.three.models.filter(m => m.path && M.MODEL_FILE.test(m.path));
    const photo = (book ? it.images.filter(x => x.path) : pics(it))[0];
    if (!Object.keys(sides).length && !models.length && !(book && (photo || Penguin.series({ series: seriesOf(it) })))) return null;
    return {
      title: it.name, author: book ? it.authors.join(', ') : '', book, pages: Number(it.props.Sider) || null, isbn: book ? it.isbn : '', blurb: book ? it.notes.split(/^#+ /m)[0] : '', series: book ? seriesOf(it) : [], giver: it.giver, lapp: it.lapp,
      bag: it.three.bag, roll: it.three.roll, bow: it.three.bag ? null : M.bowColours(it.three.bow), glitter: M.glitterColour(it.three.cardFace), paper: M.paperOf(it.three.paper), simpleBow: it.three.simpleBow, longBow: it.three.longBow, twine: it.three.twine, folds: book ? null : M.foldsOf(it.three.folds), sides, load: k => S.store.readBlob(sides[k]), photo: photo ? () => S.store.readBlob(photo.path) : null,
      models: models.map(m => ({ name: M.basename(m.path), load: () => S.store.readBlob(m.path) })),
    };
  }
  /** The same printed cover for a Penguin book on the shelf as in the 3D view, own photos of its sides included; else null. */
  async function shelfSkin(b, size) {
    const t = threeOf(b);
    if (!t || t.models.length) return null;
    const picture = async (load, upright) => View3D.canvasOf(await Straighten.image(await load()), upright, 1000);
    const side = (k, upright) => t.sides[k] ? picture(() => t.load(k), upright).catch(() => null) : null;
    if (document.fonts) await Promise.race([Promise.all(Penguin.FONTS.map(f => document.fonts.load(f, 'aū'))).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
    const front = await side('front') || (t.photo ? await picture(t.photo).catch(() => null) : null);
    const made = Penguin.dress(front, t, kind => { const s = size(kind, t.pages); return s.t / s.h; });
    if (!made) return null;
    return { kind: made.kind, pages: t.pages, front: made.front, spine: await side('spine', true) || made.spine, back: await side('back') || made.back };
  }
  /** Whether the note alone says that a book may have one, so those are looked at first. */
  const likelySkin = b => !!Penguin.series({ series: seriesOf(b) }) || Penguin.isPenguin({ series: seriesOf(b), isbn: b.isbn });
  function threeButton(it, cls) {
    const t = threeOf(it);
    if (!t) return null;
    return h('button', { class: cls || 'btn small', type: 'button', style: cls ? null : 'align-self:flex-start', onclick: () => View3D.open(t) }, icon('cube', 16), t.sides.wrap ? 'Se gaven i 3D' : 'Vis i 3D');
  }

  /** Draft fields for the 3D view, from an item or a book. */
  function threeDraft(it) {
    const t = it ? it.three : { models: [], sides: {} };
    return { models: t.models.map(m => ({ link: m.link, path: m.path })), sides: Object.fromEntries(Object.entries(t.sides).map(([k, f]) => [k, { link: f.link, path: f.path }])), bag: !!t.bag, roll: !!t.roll, bow: t.bow || '', cardFace: t.cardFace || '', paper: t.paper || '', simpleBow: !!t.simpleBow, longBow: !!t.longBow, twine: !!t.twine, folds: t.folds || '', threeOpen: false };
  }
  const SIDE_HINT = 'Dra de fire hjørnene til hjørnene på siden du vil ha med. Roter til bildet står riktig vei.';
  /** The biggest 3D file: the phone holds the whole file in memory while it is saved and shown. */
  const MODEL_MAX = 60 * 1024 * 1024;

  /** The form's 3D part: a photo for each side, the wrapping and card of a gift, and 3D files. Folded in until used. */
  function threeFields(D, book, rerender) {
    const T = D.three, n = Object.keys(T.sides).length + T.models.length;
    const choose = async (k, title, blob) => {
      try { await Straighten.open(blob, title, SIDE_HINT, flat => { T.sides[k] = { blob: flat }; rerender(); }); }
      catch (e) { toast(e.message || String(e)); }
    };
    const slot = (k, label, title) => {
      const f = T.sides[k];
      const im = h('img', { alt: title });
      if (f && f.blob) im.src = f.url || (f.url = URL.createObjectURL(f.blob)); else if (f && f.path) setSrc(im, f.path);
      return h('div', { class: 'side3' },
        h('button', { type: 'button', class: f ? 'on' : null, 'aria-label': (f ? 'Bytt bilde: ' : 'Velg bilde: ') + title, onclick: () => pickSide(D, title, blob => choose(k, title, blob)) }, !f ? icon('plus') : f.blob || f.path ? im : h('span', { class: 'soft' }, 'Mangler')),
        h('span', {}, label),
        f ? h('button', { type: 'button', class: 'x', 'aria-label': 'Fjern bilde: ' + title, onclick: () => { delete T.sides[k]; rerender(); } }, '×') : null);
    };
    const row = (name, hint, ...slots) => h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, fieldLabel(name), h('div', { class: 'sides3' }, slots), hint ? h('p', { class: 'hint' }, hint) : null);
    const files = h('input', { type: 'file', accept: S.store.kind === 'android' ? '*/*' : '.glb,.stl,.obj', multiple: true, style: 'display:none', onchange: async e => {
      for (const file of e.target.files) {
        // some file pickers hand over a name without its ending; a GLB says what it is in its first four letters
        let name = file.name;
        if (!M.MODEL_FILE.test(name) && await file.slice(0, 4).text() === 'glTF') name += '.glb';
        if (!M.MODEL_FILE.test(name)) toast(file.name + ' er ikke en GLB-, STL- eller OBJ-fil.');
        else if (file.size > MODEL_MAX) toast(file.name + ' er for stor (over 60 MB).');
        else T.models.push({ blob: file, name });
      }
      rerender();
    } });
    const list = h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, fieldLabel('3D-filer'),
      T.models.map((m, k) => h('div', { class: 'attach' }, h('span', { class: 'badge ' + (m.path || m.blob ? 'pdf' : 'warn') }, m.blob ? 'Ny' : m.path ? '3D' : 'Mangler'), h('span', { class: 'fn' }, m.blob ? m.name : m.link),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => { T.models.splice(k, 1); rerender(); } }, 'Fjern'))),
      files, h('div', {}, h('button', { type: 'button', class: 'btn small', onclick: () => files.click() }, icon('plus', 16), 'Legg til 3D-fil')),
      h('p', { class: 'hint' }, 'GLB, STL eller OBJ, for eksempel fra en app som skanner ting i 3D.'));
    return h('details', { class: 'box three', open: T.threeOpen, ontoggle: e => { T.threeOpen = e.target.open; } },
      h('summary', {}, icon('cube', 18), h('b', {}, '3D-visning'), h('span', { class: 'hint' }, n ? n + (n === 1 ? ' bilde eller fil' : ' bilder og filer') : 'Valgfritt')),
      h('div', { class: 'in' },
        row(book ? 'Boken' : 'Tingen', book ? 'Uten bilde av forsiden brukes omslaget, og en rygg lages i samme farge.' : 'For esker og andre ting med rette sider.',
          slot('front', 'Forside', 'Forsiden'), slot('spine', book ? 'Rygg' : 'Side', book ? 'Ryggen' : 'Siden'), slot('back', 'Bakside', 'Baksiden'), book ? null : slot('top', 'Topp', 'Toppen')),
        book || !T.sides.front || T.sides.spine || T.sides.top ? null : h('label', { style: 'display:flex;align-items:center;gap:10px' }, fieldLabel('Et brettet ark'), h('select', { class: 'select', onchange: e => { T.folds = e.target.value; rerender(); } },
          [...new Set(['', '1 x 2', '1 x 3', '2 x 2', '2 x 4', T.folds])].map(b => h('option', { value: b, selected: b === T.folds }, b ? b.replace('x', '×') + ' felter' : 'Nei')))),
        D.how === 'gave' ? [
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Innpakket i', style: 'align-self:flex-start' },
            [['', 'Papir'], ['roll', 'Rull'], ['bag', 'Gavepose']].map(([kind, name]) => h('button', { type: 'button', 'aria-pressed': String((T.bag ? 'bag' : T.roll ? 'roll' : '') === kind), onclick: () => { T.bag = kind === 'bag'; T.roll = kind === 'roll'; rerender(); } }, name))),
          T.bag ? row('Posen', 'Bare forsiden trengs. Siden tar du bilde av der bretten er.', slot('wrap', 'Forside', 'Posen forfra'), slot('wrapSide', 'Side', 'Siden av posen'), slot('wrapBack', 'Bakside', 'Baksiden av posen'))
            : T.roll ? row('Rullen', 'For lange, avrundede pakker. Ta bildene rett ovenfra med pakken liggende på langs' + (T.bow ? ', uten båndet.' : '.'), slot('wrap', 'Overside', 'Pakken ovenfra'), slot('wrapBack', 'Underside', 'Pakken fra undersiden'))
            : row('Innpakningen', T.bow ? 'Ta bildene uten båndet. Oversiden er der sløyfen sitter; side og ende tar du bilde av slik pakken ligger.' : 'Bare forsiden trengs. Papiret fortsetter rundt kantene av seg selv.', slot('wrap', T.bow ? 'Overside' : 'Forside', 'Innpakningen forfra'), slot('wrapSide', 'Side', 'Siden av pakken'), T.paper ? slot('wrapRight', 'Høyre side', 'Høyre side av pakken') : null, slot('wrapEnd', 'Ende', 'Enden av pakken'), T.paper ? slot('wrapTop', 'Øvre ende', 'Den øvre enden av pakken') : null, slot('wrapBack', T.bow ? 'Underside' : 'Bakside', 'Baksiden av pakken')),
          T.bag ? null : h('label', { style: 'display:flex;align-items:center;gap:10px' }, fieldLabel('Bånd og sløyfe'), h('select', { class: 'select', onchange: e => { T.bow = e.target.value; rerender(); } },
            [...new Set(['', ...Object.keys(M.BOWS), T.bow])].map(b => h('option', { value: b, selected: b === T.bow }, b || 'Uten, eller med på bildet')))),
          h('label', { style: 'display:flex;align-items:center;gap:10px' }, fieldLabel('Papiret er'), h('select', { class: 'select', onchange: e => { T.paper = e.target.value; rerender(); } },
            [...new Set(['', 'Blankt', 'Blankt og slitt', 'Matt', 'Matt og slitt', 'Folie', T.paper])].map(p => h('option', { value: p, selected: p === T.paper }, p || 'Glatt og jevnt')))),
          T.bag || T.roll || !T.bow || !T.paper ? null : h('label', { style: 'display:flex;align-items:center;gap:10px' }, h('span', { style: 'flex:none' }, fieldLabel('Knyttet med')), h('select', { class: 'select', style: 'min-width:0', onchange: e => { T.simpleBow = e.target.value === 'simple'; T.longBow = e.target.value === 'long'; T.twine = e.target.value === 'twine'; rerender(); } },
            [['', 'Bånd begge veier og krøller'], ['long', 'Bånd begge veier og lange krøller'], ['simple', 'Ett bånd og enkel sløyfe'], ['twine', 'Hyssing begge veier']].map(([v, name]) => h('option', { value: v, selected: v === (T.simpleBow ? 'simple' : T.longBow ? 'long' : T.twine ? 'twine' : '') }, name)))),
          !T.sides.card && !T.sides.cardIn && !T.sides.envelope && !((T.twine || T.longBow) && T.bow && T.paper) ? null : row('Konvolutten', 'Kortet kommer ut av den.' + (T.bag || T.roll || !T.bow || !T.paper ? '' : T.twine ? ' På pakken ligger den under hyssingen.' : T.longBow ? ' På pakken ligger den på skrå under båndet.' : ''), slot('envelope', 'Forside', 'Forsiden av konvolutten')),
          row('Kortet', 'Innsiden tar du bilde av med kortet helt åpent. Et kort som ikke er brettet, trenger bare forside og bakside.', slot('card', 'Forside', 'Forsiden av kortet'), slot('cardIn', 'Innside', 'Innsiden av kortet, helt åpent'), slot('cardBack', 'Bakside', 'Baksiden av kortet'), T.sides.cardFoil ? slot('cardFoil', 'Gullfolie', 'Hvor gullfolien er: hvitt på svart, og blått der det er glitter') : null),
          T.sides.card && !T.sides.cardIn ? h('label', { style: 'display:flex;align-items:center;gap:10px' }, fieldLabel('Glitter på forsiden'), h('select', { class: 'select', onchange: e => { T.cardFace = e.target.value; rerender(); } },
            [...new Set(['', ...Object.keys(M.BOWS).map(b => b + ' glitter'), T.cardFace])].map(b => h('option', { value: b, selected: b === T.cardFace }, b || 'Uten')))) : null,
          row('Esken den kom i', 'For en gave som ble sendt i posten: pakken ligger i esken, som åpnes i enden til venstre for adressen.' + (T.sides.ship ? ' Alle bilder tas med adressesiden opp. Klaffen er den som var brettet inn.' : ''), slot('ship', 'Forside', 'Esken med adressen'),
            !T.sides.ship ? [] : [['shipBack', 'Bakside', 'Baksiden av esken'], ['shipTop', 'Over', 'Langsiden over adressen'], ['shipBottom', 'Under', 'Langsiden under adressen'], ['shipEnd', 'Åpen ende', 'Enden som åpnes'], ['shipFar', 'Andre ende', 'Enden som er lukket'], ['shipFlap', 'Klaff', 'Klaffen innenfor enden']].map(x => slot(...x))),
        ] : h('p', { class: 'hint' }, 'Er det en gave? Velg Gave over, så kan du også legge inn innpakningen og kortet.'),
        list));
  }

  /** Where a side's photo comes from: one of the pictures already in the form, the camera or a file. */
  function pickSide(D, title, use) {
    const take = async get => { ov.remove(); try { use(await get()); } catch (e) { toast(e.message || String(e)); } };
    const input = capture => h('input', { type: 'file', accept: 'image/*', capture: capture ? 'environment' : null, style: 'display:none', onchange: e => { const f = e.target.files[0]; if (f) take(async () => f); } });
    const cam = input(true), file = input(false);
    const mine = D.images.filter(im => im.blob || im.path || im.dataUrl);
    const ov = h('div', { class: 'overlay pick3', role: 'dialog', 'aria-label': title },
      h('div', { class: 'ob' }, h('span', {}, title), h('button', { class: 'btn small', type: 'button', onclick: () => ov.remove() }, 'Avbryt')),
      h('div', { class: 'in' },
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, cam, file, h('button', { type: 'button', class: 'btn', onclick: () => cam.click() }, icon('camera', 18), 'Ta bilde'), h('button', { type: 'button', class: 'btn', onclick: () => file.click() }, icon('photo', 18), 'Velg et bilde')),
        mine.length ? h('p', {}, 'Eller bruk et av bildene som alt ligger her:') : null,
        h('div', { class: 'grid' }, mine.map((im, k) => {
          const x = h('img', { alt: '' });
          if (im.dataUrl) x.src = im.dataUrl; else if (im.blob) x.src = im.url || (im.url = URL.createObjectURL(im.blob)); else setSrc(x, im.path);
          return h('button', { type: 'button', 'aria-label': 'Bruk bilde ' + (k + 1), onclick: () => take(async () => im.blob || (im.dataUrl ? (await fetch(im.dataUrl)).blob() : S.store.readBlob(im.path))) }, x);
        }))));
    ov.addEventListener('keydown', e => { if (e.key === 'Escape') ov.remove(); });
    document.body.append(ov);
    ov.querySelector('.in button').focus();
  }

  /** Writes the new 3D pictures (in a folder of their own, but a front that becomes the cover beside the note) and files, and returns what the note links to. */
  async function storeThree(D, name, dir, taken) {
    const put = async (file, blob, to = dir) => { const p = M.newFile(to, file, taken); await S.store.writeBlob(p, blob); taken.add(p); return M.basename(p); };
    const out = { models: [], sides: {}, bag: D.three.bag, roll: D.three.roll, bow: D.three.bow, cardFace: D.three.cardFace, paper: D.three.paper, simpleBow: D.three.simpleBow, longBow: D.three.longBow, twine: D.three.twine, folds: D.three.folds };
    for (const [k, f] of Object.entries(D.three.sides)) {
      if (M.GIFT_SIDES.includes(k) && D.how !== 'gave') continue;
      out.sides[k] = f.blob ? await put(name + ' (' + M.SIDES[k] + ').jpg', f.blob, k === 'front' && !D.images.length ? dir : M.join(dir, M.THREE_DIR)) : f.path ? M.basename(f.path) : f.link;
    }
    for (const m of D.three.models) out.models.push(m.blob ? await put(M.safeName(m.name.replace(/\.[^.]+$/, '')) + '.' + M.ext(m.name), m.blob) : m.path ? M.basename(m.path) : m.link);
    return out;
  }

  // ------------------------------------------------------------------ bought used, gifts, the note card

  /** A small mark beside the name: "Brukt" or "Gave", or nothing for a thing bought new. */
  const howBadge = i => i.how ? h('span', { class: 'badge how ' + i.how }, M.HOW[i.how]) : null;

  /** The facts on how a thing was acquired, for the detail view's list. */
  function acqFacts(it) {
    if (!it.how) return null;
    const out = [h('dt', {}, 'Anskaffet som'), h('dd', {}, M.HOW_NAMES[it.how])];
    if (it.how === 'brukt') {
      if (it.newPrice !== null) out.push(h('dt', {}, 'Nypris'), h('dd', {}, M.kr(it.newPrice)));
      if (it.value !== null) out.push(h('dt', {}, 'Betalt brukt'), h('dd', {}, M.kr(it.value), M.saved(it) !== null ? h('span', { class: 'soft' }, ' (' + M.kr(M.saved(it)) + ' under nypris)') : null));
      if (it.seller) out.push(h('dt', {}, 'Kjøpt fra'), h('dd', {}, it.seller));
    } else {
      if (it.giver) out.push(h('dt', {}, 'Gave fra'), h('dd', {}, it.giver));
      if (it.occasion) out.push(h('dt', {}, 'Anledning'), h('dd', {}, M.occasionText(it.occasion, M.giftYear(it))));
      if (it.newPrice !== null) out.push(h('dt', {}, 'Nypris'), h('dd', {}, M.kr(it.newPrice)));
    }
    return out;
  }

  /** The note card ("lapp"): a few lines of text, shown like a small paper card. */
  function lappCard(it) {
    if (!it.lapp) return null;
    return h('figure', { class: 'lapp' }, h('blockquote', {}, it.lapp), it.how === 'gave' && it.giver ? h('figcaption', {}, 'Fra ' + it.giver) : null);
  }

  /** The original receipts of a used thing, as their own box under the purchase's receipts. */
  function originalsSection(it) {
    if (!it.originals || !it.originals.length) return null;
    const box = h('div', { class: 'box' });
    for (const r of it.originals) box.append(fileRow(r));
    return h('section', { style: 'display:flex;flex-direction:column;gap:8px' },
      h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, it.originals.length > 1 ? 'Originale kvitteringer' : 'Original kvittering'), h('span', { class: 'hint' }, 'Fra første eier')),
      box);
  }

  // ------------------------------------------------------------------ history: a timeline of what happened to a thing

  const todayIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  /** Words offered for what happened; anything else can be typed. */
  const HIST_KINDS = ['På reparasjon', 'Service', 'Lånt ut', 'Utlånt til', 'Flyttet til', 'Skadet', 'Reparert', 'Oppgradert', 'Rengjort', 'Batteri byttet', 'Reklamert', 'Forsikringssak'];
  const isFullDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  /** "20 dager", "3 måneder": how long a span lasted, or how long it has gone on; '' when the dates are not whole days. */
  function spanText(e) {
    const end = e.to === M.NOW ? todayIso() : e.to;
    if (!isFullDate(e.from) || !isFullDate(end) || end < e.from) return '';
    const days = Math.round((M.toDate(end) - M.toDate(e.from)) / 86400000) + (e.to === M.NOW ? 0 : 1);
    if (days < 2 && e.to !== M.NOW) return '';
    if (days < 60) return days + (days === 1 ? ' dag' : ' dager');
    const months = Math.round(days / 30.44);
    return months < 24 ? months + ' måneder' : (Math.round(days / 365.25 * 10) / 10).toString().replace('.', ',') + ' år';
  }
  /** Where a thing's timeline begins: the day it was bought or given, when that is known. */
  function originEvent(it) {
    if (!it.date) return null;
    const text = it.how === 'gave' ? 'Fikk den' + (it.giver ? ' av ' + it.giver : '') : it.how === 'brukt' ? 'Kjøpt brukt' + (it.seller ? ' fra ' + it.seller : '') : 'Anskaffet';
    return { from: it.date, to: '', text, origin: true };
  }

  /** The history as a vertical timeline, oldest first. [onEnd(k)]: ends the k-th (sorted) event that is still going on. */
  function historyTimeline(it, onEnd) {
    const list = M.sortHistory(it.history || []);
    const origin = originEvent(it);
    const nodes = [...list];
    if (origin) { const at = nodes.findIndex(e => !e.from || e.from >= origin.from); nodes.splice(at < 0 ? nodes.length : at, 0, origin); }
    return h('ol', { class: 'tl' }, nodes.map(e => {
      const now = e.to === M.NOW, span = spanText(e);
      return h('li', { class: 'tl-e' + (e.origin ? ' origin' : '') + (now ? ' now' : '') + (e.from ? '' : ' undated') },
        h('div', { class: 'tl-when' }, M.historyWhen(e) || 'Uten dato', span ? h('span', { class: 'soft' }, ' · ' + span + (now ? ' så langt' : '')) : null),
        e.text ? h('div', { class: 'tl-what' }, e.text) : null,
        now && onEnd ? h('button', { type: 'button', class: 'linkbtn tl-end', onclick: () => onEnd(list.indexOf(e)) }, 'Ferdig i dag') : null);
    }));
  }

  /** Writes a new history into the note, leaving everything else as it is. */
  async function saveHistory(it, history, msg) {
    try { await S.store.writeText(it.path, FM.stringify(it.doc, {}, M.joinHistory(it.notes, history))); await load(); render(); toast(msg || 'Historikken er lagret'); }
    catch (e) { toast(e.message || String(e)); }
  }

  /** The history section of a detail page: the timeline, and a small form to add an event right here. */
  function historySection(it) {
    const sorted = M.sortHistory(it.history || []);
    const holder = h('div');
    const add = h('button', { type: 'button', class: 'btn small', onclick: () => { add.hidden = true; holder.replaceChildren(quickForm()); holder.querySelector('input[name=what]').focus(); } }, icon('plus', 16), 'Legg til');
    function quickForm() {
      const E = { from: todayIso(), to: '', now: false, text: '' };
      const toIn = h('input', { class: 'input', type: 'date', 'aria-label': 'Til', oninput: e => { E.to = e.target.value; } });
      const err = h('p', { class: 'err', role: 'alert', hidden: true });
      const f = h('form', { class: 'box histquick', onsubmit: async e => {
        e.preventDefault();
        if (!E.text.trim()) { err.hidden = false; err.textContent = 'Skriv hva som skjedde.'; return; }
        if (E.to && E.from && E.to < E.from) { err.hidden = false; err.textContent = 'Til-datoen kommer før fra-datoen.'; return; }
        await saveHistory(it, [...it.history, { from: E.from, to: E.now ? M.NOW : E.to, text: E.text }], 'Lagt til i historikken');
      } },
        h('label', { class: 'f' }, 'Hva skjedde', h('input', { class: 'input', name: 'what', list: 'histkinds', placeholder: 'På reparasjon hos …, lånt ut til …', oninput: e => { E.text = e.target.value; } }), histKindsList()),
        h('div', { class: 'two' },
          h('label', { class: 'f' }, 'Fra', h('input', { class: 'input', type: 'date', value: E.from, oninput: e => { E.from = e.target.value; } })),
          h('label', { class: 'f' }, 'Til', toIn)),
        h('label', { class: 'checkrow' }, h('input', { type: 'checkbox', onchange: e => { E.now = e.target.checked; toIn.disabled = E.now; if (E.now) { toIn.value = ''; E.to = ''; } } }), 'Pågår fortsatt'),
        h('p', { class: 'hint' }, 'La «Til» stå tom for noe som skjedde på én dag.'), err,
        h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'btn small primary', type: 'submit' }, 'Lagre'),
          h('button', { type: 'button', class: 'btn small ghost', onclick: () => { holder.replaceChildren(); add.hidden = false; } }, 'Avbryt')));
      return f;
    }
    const onEnd = k => saveHistory(it, sorted.map((e, j) => j === k ? Object.assign({}, e, { to: todayIso() }) : e), 'Avsluttet i dag');
    return h('section', { class: 'histsec', style: 'display:flex;flex-direction:column;gap:8px' },
      h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Historikk'), add),
      sorted.length ? historyTimeline(it, onEnd) : h('p', { class: 'placeholder', style: 'margin:0' }, 'Ingen hendelser ennå. Reparasjoner, service, utlån og flytting kan føres her.'),
      holder);
  }
  const histKindsList = () => h('datalist', { id: 'histkinds' }, HIST_KINDS.map(k => h('option', { value: k })));

  /** The history in the edit form: one row per event, with dates, "pågår" and what happened. */
  function historyEditor(D, rerender) {
    const box = h('div', { class: 'f histed' },
      h('span', { style: 'display:flex;justify-content:space-between;gap:8px;align-items:baseline' }, fieldLabel('Historikk'), h('span', { class: 'hint' }, 'Vises som en tidslinje')), histKindsList());
    const dateIn = (e, key, label) => {
      const v = key === 'to' && e.to === M.NOW ? '' : e[key] || '';
      // a date written by hand in Obsidian ("2025-03", "2024") stays as text so it is not lost
      return h('input', { class: 'input', type: !v || isFullDate(v) ? 'date' : 'text', value: v, 'aria-label': label, disabled: key === 'to' && e.to === M.NOW, oninput: ev => { e[key] = ev.target.value; } });
    };
    D.history.forEach((e, k) => box.append(h('div', { class: 'histrow' },
      h('input', { class: 'input what', list: 'histkinds', value: e.text, placeholder: 'Hva skjedde', 'aria-label': 'Hva skjedde', oninput: ev => { e.text = ev.target.value; } }),
      h('div', { class: 'dates' }, dateIn(e, 'from', 'Fra'), h('span', { class: 'soft' }, '–'), dateIn(e, 'to', 'Til')),
      h('div', { class: 'rowend' },
        h('label', { class: 'checkrow' }, h('input', { type: 'checkbox', checked: e.to === M.NOW, onchange: ev => { e.to = ev.target.checked ? M.NOW : ''; rerender(); } }), 'Pågår'),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => { D.history.splice(k, 1); rerender(); } }, 'Fjern')))));
    box.append(h('div', {}, h('button', { type: 'button', class: 'btn small', onclick: () => { D.history.push({ from: todayIso(), to: '', text: '' }); rerender(); setTimeout(() => { const all = document.querySelectorAll('.histrow .what'); if (all.length) all[all.length - 1].focus(); }); } }, icon('plus', 16), D.history.length ? 'Legg til en hendelse til' : 'Legg til hendelse')));
    return box;
  }
  /** Checks the history rows; returns an error text or null. */
  function historyError(D) {
    for (const e of D.history) {
      if ((e.from || e.to) && !String(e.text || '').trim()) return 'En hendelse i historikken mangler tekst. Skriv hva som skjedde, eller fjern den.';
      if (e.to && e.to !== M.NOW && e.from && isFullDate(e.from) && isFullDate(e.to) && e.to < e.from) return 'I historikken kommer en til-dato før fra-datoen.';
    }
    return null;
  }

  /** Draft fields for the acquisition, from an item or a book (or empty for a new one). */
  function acqDraft(it) {
    return {
      how: it ? it.how : '', newPrice: it && it.newPrice !== null && it.newPrice !== undefined ? String(it.newPrice).replace('.', ',') : '',
      seller: it ? it.seller : '', giver: it ? it.giver : '', lapp: it ? it.lapp : '',
      occasion: it ? it.occasion : '', occasionYear: it && it.occasionYear ? String(it.occasionYear) : '',
      originals: it ? it.originals.map(r => ({ link: r.link, path: r.path })) : [],
    };
  }

  /** A list of attached files in a form: each with its kind, name and a remove button, and a button to add more. */
  function attachList(list, label, addLabel, rerender, extra) {
    const pick = h('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, style: 'display:none', onchange: e => {
      const added = [...e.target.files].map(file => ({ blob: file, name: file.name }));
      list.push(...added); rerender();
      if (extra && extra.onAdd) extra.onAdd(added);
    } });
    const box = h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, label);
    list.forEach((r, k) => box.append(h('div', { class: 'attach' },
      h('span', { class: 'badge ' + (r.path || r.blob ? 'pdf' : 'warn') }, r.blob ? 'Ny' : (r.path ? (M.isPdf(r.path) ? 'PDF' : 'Bilde') : 'Mangler')),
      h('span', { class: 'fn' }, r.blob ? r.name : r.link),
      extra && extra.button ? extra.button(r) : null,
      h('button', { type: 'button', class: 'btn small ghost', onclick: () => { list.splice(k, 1); rerender(); } }, 'Fjern'))));
    box.append(pick, h('div', {}, h('button', { type: 'button', class: 'btn small', onclick: () => pick.click() }, icon('plus', 16), list.length ? 'Legg til en til' : addLabel)));
    return box;
  }
  const fieldLabel = t => h('span', { style: 'font-size:13px;font-weight:500;color:var(--ink2)' }, t);

  /** Kjøpt ny / Kjøpt brukt / Gave, and the fields that belong to the choice. [valueLabel] gets the value field's label. */
  function acqChooser(D, rerender) {
    return h('div', { class: 'f' }, fieldLabel('Hvordan fikk du den?'),
      h('div', { class: 'seg howseg', role: 'group', 'aria-label': 'Anskaffet som' },
        ['', 'brukt', 'gave'].map(k => h('button', { type: 'button', 'aria-pressed': String(D.how === k), onclick: () => { D.how = k; rerender(); } }, M.HOW_NAMES[k]))));
  }
  function acqFields(D) {
    if (D.how === 'brukt') return h('div', { class: 'two' },
      h('label', { class: 'f' }, 'Nypris (kr)', h('input', { class: 'input num', inputmode: 'decimal', value: D.newPrice, placeholder: 'Hva den kostet ny', oninput: e => { D.newPrice = e.target.value; } })),
      h('label', { class: 'f' }, 'Kjøpt fra', h('input', { class: 'input', value: D.seller, placeholder: 'Finn.no, selgerens navn …', oninput: e => { D.seller = e.target.value; } })));
    if (D.how === 'gave') return h('div', { class: 'giftfields' }, h('div', { class: 'two' },
      h('label', { class: 'f' }, 'Gave fra', h('input', { class: 'input', value: D.giver, placeholder: 'Hvem du fikk den av', oninput: e => { D.giver = e.target.value; } })),
      h('label', { class: 'f' }, 'Nypris (kr)', h('input', { class: 'input num', inputmode: 'decimal', value: D.newPrice, placeholder: 'Valgfritt', oninput: e => { D.newPrice = e.target.value; } }))),
      h('div', { class: 'two' },
        h('label', { class: 'f' }, 'Anledning', h('input', { class: 'input', list: 'occlist', value: D.occasion, placeholder: 'Jul, bursdag …', oninput: e => { D.occasion = e.target.value; } }),
          h('datalist', { id: 'occlist' }, [...new Set([...M.OCCASIONS, ...allGifts().map(i => i.occasion).filter(Boolean)])].map(o => h('option', { value: o })))),
        h('label', { class: 'f' }, 'År', h('input', { class: 'input num', inputmode: 'numeric', maxlength: '4', value: D.occasionYear, placeholder: 'Fra datoen', oninput: e => { D.occasionYear = e.target.value; } }))));
    return null;
  }
  const valueLabel = D => D.how === 'brukt' ? 'Betalt (kr)' : D.how === 'gave' ? 'Verdi (kr)' : 'Verdi (kr)';
  const valueHint = D => D.how === 'brukt' ? 'Det du betalte for den brukt.' : D.how === 'gave' ? 'Omtrent hva gaven er verdt.' : null;
  function lappField(D) {
    return h('label', { class: 'f' }, 'Lapp', h('textarea', { class: 'input lappin', rows: 3, placeholder: D.how === 'gave' ? 'Det som sto på gavelappen, eller en liten hilsen …' : 'En liten lapp: hvorfor, hvem, et minne …', oninput: e => { D.lapp = e.target.value; } }, D.lapp));
  }
  /** Checks the acquisition fields; returns an error text or null. */
  function acqError(D) {
    if (D.how === 'gave' && D.occasionYear.trim() && !/^(19|20)\d{2}$/.test(D.occasionYear.trim())) return 'Året for anledningen må ha fire siffer, for eksempel 2026.';
    if (D.how === 'gave' && D.occasionYear.trim() && !D.occasion.trim()) return 'Skriv hvilken anledning gaven var til, for eksempel Jul.';
    if (D.how && D.newPrice.trim() !== '' && M.num(D.newPrice) === null) return 'Nyprisen må være et tall, for eksempel 8990.';
    return null;
  }
  /** Writes new attached files to [dir], the thing's own folder, and returns the list as link names. */
  async function storeFiles(list, dir, taken) {
    const out = [];
    for (const r of list) {
      if (!r.blob) { out.push(r.path ? M.basename(r.path) : r.link); continue; }
      const p = M.newFile(dir, M.safeName(r.name.replace(/\.[^.]+$/, '')) + '.' + (M.ext(r.name) || 'pdf'), taken);
      await S.store.writeBlob(p, r.blob); taken.add(p); out.push(M.basename(p));
    }
    return out;
  }
  /** The acquisition part of what is saved. */
  async function acqForm(D, dir, taken) {
    return {
      how: D.how, newPrice: D.how && D.newPrice.trim() !== '' ? M.num(D.newPrice) : null, seller: D.seller, giver: D.giver, lapp: D.lapp, occasion: D.occasion, occasionYear: Number(D.occasionYear) || null,
      originals: D.how === 'brukt' ? await storeFiles(D.originals, dir, taken) : [],
    };
  }

  // ------------------------------------------------------------------ edit

  /** An item's fields as the form gives them to M.noteText, unchanged: the start for a quick change of one field. */
  function baseForm(it) {
    return { places: it.places, images: it.images.map(x => x.path ? M.basename(x.path) : x.link), value: it.value, date: it.date || null,
      receipts: it.receipts.map(x => x.path ? M.basename(x.path) : x.link), body: it.body, category: it.category, warranty: it.warranty || null, barcode: it.barcode };
  }

  /** The categories that get 5 years of complaint period (settings, or the defaults). */
  const longCats = () => Array.isArray(S.settings.longCats) ? S.settings.longCats : M.LONG_CATS;

  /** Serial number and IMEI, typed or scanned off the box; several are separated by commas. */
  function idFields(D, rerender) {
    const scanInto = key => S.store.scan ? h('button', { type: 'button', class: 'btn small', style: 'height:44px', 'aria-label': 'Skann ' + (key === 'imeis' ? 'IMEI' : 'serienummer'), onclick: async () => {
      const r = await S.store.scan();
      if (r && r.ok && r.value) { const have = M.splitCodes(D[key]); if (!have.includes(r.value.trim())) have.push(r.value.trim()); D[key] = have.join(', '); rerender(); }
      else if (r && r.error) toast(r.error);
    } }, icon('scan', 16)) : null;
    const bad = M.splitCodes(D.imeis).filter(x => !M.isImei(x));
    const field = (key, label, ph) => h('div', { class: 'f' }, h('label', { for: 'f-' + key }, label),
      h('div', { style: 'display:flex;gap:8px' }, h('input', { id: 'f-' + key, class: 'input num', value: D[key], placeholder: ph, autocomplete: 'off', oninput: e => { D[key] = e.target.value; },
        onchange: key === 'imeis' ? () => rerender() : null }), scanInto(key)));
    return h('div', { style: 'display:flex;flex-direction:column;gap:6px' },
      h('div', { class: 'two' }, field('serials', 'Serienummer', 'S/N fra esken eller kvitteringen'), field('imeis', 'IMEI', '15 siffer, *#06# på telefonen')),
      bad.length ? h('p', { class: 'hint warnText', role: 'status', style: 'margin:0' }, (bad.length === 1 ? bad[0] + ' ser ikke ut som et IMEI' : bad.join(', ') + ' ser ikke ut som IMEI') + ' (15 siffer med kontrollsiffer). Sjekk tallene.') : null);
  }

  /** A new thing made while looking at gifts is one, on the occasion being looked at. */
  const newGift = () => { const f = S.gift, v = x => x && x !== M.NONE ? String(x) : ''; return { how: 'gave', giver: v(f.giver), occasion: v(f.occasion), occasionYear: f.occasion && f.occasion !== M.NONE ? v(f.year) : '' }; };
  function startDraft(it, colArg) {
    const col = !it && colArg ? S.byPath.get(colArg) : null;
    return {
      collection: it ? (it.parent ? it.parent.path : '') : (col ? col.path : ''),
      path: it ? it.path : null,
      name: it ? it.name : '',
      value: it && it.value !== null ? String(it.value).replace('.', ',') : '',
      date: it ? (it.date || '') : '',
      places: it ? [...it.places] : col ? [...col.places] : (realPlace() ? [realPlace()] : []),
      carry: it ? !!it.carry : S.place === CARRY,
      home: it ? (it.home || '') : '',
      images: it ? it.images.map(i => ({ link: i.link, path: i.path })) : [],
      receipts: it ? it.receipts.map(r => ({ link: r.link, path: r.path })) : [],
      body: it ? it.notes : '',
      history: it ? it.history.map(e => Object.assign({}, e)) : [],
      category: it ? it.category : '',
      warranty: it ? (it.warranty || '') : '',
      barcode: it ? it.barcode : (S.newBarcode || ''),
      serials: it ? it.serials.join(', ') : '', imeis: it ? it.imeis.join(', ') : '',
      ...Object.fromEntries(M.USE_KEYS.map(k => [k, it && it[k] !== null && it[k] !== undefined ? k === 'count' || k === 'minCount' ? amountText(it[k]) : String(it[k]) : ''])),
      goneHow: it ? it.goneHow : '', goneDate: it ? it.goneDate || '' : '', goneTo: it ? it.goneTo : '', goneSum: it && it.goneSum !== null ? amountText(it.goneSum) : '', insured: it ? it.insured : '',
      care: it ? [...it.care] : [], docs: it ? it.docs.map(r => ({ link: r.link, path: r.path })) : [],
      ...acqDraft(it), three: threeDraft(it),
      lookupMsg: '', rcMsg: '', rc: null, rcSuggest: [], rcReading: null,
      error: null, saving: false,
    };
  }

  /** What is wrong with an item's draft, or null when it can be saved. */
  function itemError(D) {
    if (!D.name.trim()) return 'Gi eiendelen et navn.';
    if (D.value.trim() !== '' && M.num(D.value) === null) return 'Verdien må være et tall, for eksempel 1499 eller 1341,88.';
    if (D.count.trim() !== '' && !(M.num(D.count) > 0)) return 'Antallet må være et tall over 0. Er det tomt, bruker du «Brukt opp».';
    if (D.minCount.trim() !== '' && !(M.num(D.minCount) >= 0)) return '«Si fra ved» må være et tall, for eksempel 2.';
    if (D.goneSum.trim() !== '' && !(M.num(D.goneSum) >= 0)) return '«Fikk igjen» må være et tall, for eksempel 500.';
    for (const [k, n] of [['vintage', 'Årgang'], ['drinkFrom', 'Drikkes fra'], ['drinkTo', 'Drikkes til']]) if (D[k].trim() && !/^[12]\d{3}$/.test(D[k].trim())) return '«' + n + '» må være et årstall med fire siffer.';
    if (D.drinkFrom.trim() && D.drinkTo.trim() && D.drinkTo.trim() < D.drinkFrom.trim()) return '«Drikkes til» kommer før «Drikkes fra».';
    return acqError(D) || historyError(D);
  }
  /** The fields for things that are used up, from the draft to the note. */
  const useForm = D => Object.fromEntries(M.USE_KEYS.map(k => { const v = String(D[k] || '').trim(); return [k, v === '' ? null : ['count', 'minCount', 'vintage', 'drinkFrom', 'drinkTo'].includes(k) ? M.num(v) : v]; }));

  const keepForm = D => Object.fromEntries(M.KEEP_KEYS.map(k => { const v = String(D[k] || '').trim(); return [k, v === '' ? null : k === 'goneSum' ? M.num(v) : v]; }));

  /** Writes a draft to the vault, as the item [it] or a new one, and returns the path of its note. The vault is not read again here. */
  async function storeItem(it, D) {
    const name = M.safeName(D.name), value = D.value.trim() === '' ? null : M.num(D.value);
    const taken = new Set(S.files.map(f => f.p));
    // Its own folder, inside the collection's when it is a part; leaving the collection, it moves back beside it.
    const col = D.collection ? S.byPath.get(D.collection) : null;
    const home = col ? M.partsFolder(col.path) : it ? M.container(it.parent ? it.parent.path : it.path) : S.itemsDir;
    const plan = it ? M.relocation(it, home, name, [...taken], S.use) : { path: M.newNote(home, name, taken), moves: [] };
    const path = plan.path, dir = M.dirname(path);
    const images = [];
    let n = 0;
    for (const im of D.images) {
      if (!im.blob) { images.push(im.path ? M.basename(im.path) : im.link); continue; }
      n++;
      const data = await X.shrink(im.blob, 2000);
      const blob = await (await fetch(data)).blob();
      const p = M.newFile(dir, name + (D.images.length > 1 ? ' ' + n : '') + '.jpg', taken);
      await S.store.writeBlob(p, blob); taken.add(p); images.push(M.basename(p));
    }
    const receipts = await storeFiles(D.receipts, dir, taken);
    const acq = await acqForm(D, dir, taken), three = await storeThree(D, name, dir, taken);
    if (!images.length && three.sides.front) images.push(three.sides.front);   // the straightened front serves as the picture too
    const warranty = D.warranty || M.autoWarranty(Object.assign({ date: D.date, how: D.how, category: D.category }, useForm(D)), longCats()) || null;
    const text = M.noteText(it, { places: D.places, images, value, date: D.date || null, receipts, body: M.joinHistory(D.body, D.history), category: D.category, warranty, barcode: D.barcode, carry: D.carry, home: D.carry ? D.home : '', collection: col ? col.name : '',
      serials: M.splitCodes(D.serials), imeis: M.splitCodes(D.imeis).map(x => /^[\d ]+$/.test(x) ? x.replace(/ /g, '') : x), ...useForm(D), ...keepForm(D), care: D.care, docs: await storeFiles(D.docs, dir, taken), ...acq, three, ...(D.loan || {}) });
    if ((warranty || D.bestBefore || D.drinkTo) && S.store.askNotifications) S.store.askNotifications();
    S.newBarcode = null;
    if (it) await relocate(plan); else await openBases(home);
    await S.store.writeText(path, text);
    if (it && name !== it.name && (it.parts || S.booksOf.has(it.path))) await relinkParts(it.path, name, plan.moves);
    if (it && name !== it.name && S.shop.entries.some(e => e.link)) try { await changeShop(t => P.renameIn(t, it.name, name)); } catch (_) {}
    await suggestionDone(D, path);
    return path;
  }

  function editView(it, inPanel, colArg) {
    const key = it ? it.path : '__new' + (colArg || '');
    if (!S.draft || S.draft.key !== key) S.draft = Object.assign(startDraft(it, colArg), !it && S.place === GIFTS ? newGift() : {}, { key });
    const D = S.draft;
    const rerender = () => { const r = document.getElementById('editform'); if (r) r.replaceWith(form()); };
    if (S.autoRead && it) { const path = S.autoRead; S.autoRead = null; setTimeout(() => readIntoDraft(D, { path }, rerender)); }
    const cancelHref = it ? itemHref(it.path) : colArg && S.byPath.has(colArg) ? itemHref(colArg) : '#/';

    function form() {
      const f = h('form', { class: 'form', id: 'editform', onsubmit: e => { e.preventDefault(); save(); } });
      f.__rerender = rerender;
      f.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
      f.addEventListener('drop', e => {
        const files = [...e.dataTransfer.files].filter(x => /^image\//.test(x.type));
        if (files.length) { e.preventDefault(); addPictures(files); }
      });

      // pictures
      const tiles = h('div', { class: 'imgs' });
      D.images.forEach((im, k) => {
        const t = h('span', { class: 'imgtile' + (k === 0 ? ' cover' : '') });
        if (im.blob) { const x = h('img', { alt: 'Bilde ' + (k + 1) }); x.src = im.url || (im.url = URL.createObjectURL(im.blob)); t.append(x); }
        else if (im.path) { const x = h('img', { alt: 'Bilde ' + (k + 1) }); setSrc(x, im.path); t.append(x); }
        else t.append(h('span', { class: 'soft', style: 'font-size:10px;padding:4px;text-align:center' }, 'Mangler'));
        if (k === 0) t.append(h('span', { class: 'cv' }, 'Forside'));
        else t.append(h('button', { type: 'button', class: 'mv', 'aria-label': 'Flytt bilde ' + (k + 1) + ' fremover', onclick: () => { const [x] = D.images.splice(k, 1); D.images.splice(k - 1, 0, x); rerender(); } }, icon('left', 16)));
        t.append(h('button', { type: 'button', class: 'x', 'aria-label': 'Fjern bilde ' + (k + 1), onclick: () => { D.images.splice(k, 1); rerender(); } }, '×'));
        tiles.append(t);
      });
      const pickImgs = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none', onchange: e => { for (const file of e.target.files) D.images.push({ blob: file, name: file.name }); rerender(); } });
      const camera = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', onchange: e => { for (const file of e.target.files) D.images.push({ blob: file, name: 'kamera.jpg' }); rerender(); } });
      tiles.append(h('button', { type: 'button', class: 'addtile', 'aria-label': 'Legg til bilder', onclick: () => pickImgs.click() }, icon('plus'), 'Legg til'));
      f.append(h('section', { 'aria-label': 'Bilder', style: 'display:flex;flex-direction:column;gap:8px' },
        h('div', { style: 'display:flex;justify-content:space-between;align-items:baseline' }, h('span', { style: 'font-size:13px;font-weight:500;color:var(--ink2)' }, 'Bilder'), h('span', { class: 'hint' }, 'Det første er forsidebildet')),
        tiles, pickImgs, camera,
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('button', { type: 'button', class: 'btn small', onclick: () => camera.click() }, icon('camera', 16), 'Ta bilde'), h('button', { type: 'button', class: 'btn small', onclick: () => pickImgs.click() }, 'Velg fra galleriet'),
          h('button', { type: 'button', class: 'btn small', title: 'Søk etter produktet i Google Bilder', onclick: () => {
            const q = (D.name.trim() || D.barcode || '').trim();
            if (!q) { D.imgHint = 'Skriv inn navnet først, så vet søket hva det skal lete etter.'; return rerender(); }
            S.imageBack = location.hash; D.imgHint = 'search';
            const a = h('a', { href: imageSearchUrl(q), target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove();
            rerender();
          } }, icon('search', 16), 'Finn bilde')),
        D.imgHint ? h('p', { class: 'hint', role: 'status' }, D.imgHint !== 'search' ? D.imgHint
          : S.store.kind === 'android' ? 'Google Bilder er åpnet. Trykk på bildet du vil ha, trykk lenge på det, velg Del og så Inventarium.'
          : 'Google Bilder er åpnet i en ny fane. Høyreklikk bildet du vil ha, velg Kopier bilde, og lim det inn her med Ctrl+V. Du kan også dra en bildefil hit.') : null));

      f.append(h('label', { class: 'f' }, 'Navn', h('input', { id: 'f-name', class: 'input serif', style: 'font-size:19px;font-weight:600', required: true, value: D.name, oninput: e => { D.name = e.target.value; } })));

      // barcode, scanned or typed, and looked up online when that is on
      const codeInput = h('input', { class: 'input num', inputmode: 'numeric', value: D.barcode, placeholder: 'EAN, UPC eller annen kode', oninput: e => { D.barcode = e.target.value.trim(); } });
      const lookupNow = async () => {
        if (!D.barcode) return;
        D.lookupMsg = 'Slår opp …'; rerender();
        const r = await S.store.lookup(D.barcode);
        if (!r.ok) D.lookupMsg = r.error || 'Oppslaget feilet.';
        else if (!r.found) D.lookupMsg = 'Fant ikke koden i produktregisteret. Skriv inn navnet selv.';
        else {
          const name = M.safeName(r.name);
          if (!D.name.trim()) { D.name = name; D.lookupMsg = 'Navn hentet fra ' + r.source + '.'; }
          else D.lookupMsg = h('span', {}, r.source + ' foreslår «' + name + '». ', h('button', { type: 'button', class: 'linkbtn', onclick: () => { D.name = name; D.lookupMsg = ''; rerender(); } }, 'Bruk dette navnet'));
        }
        rerender();
      };
      const canLookup = S.settings.lookup !== false && S.store.lookup;
      if (S.autoLookup && D.barcode) { S.autoLookup = false; setTimeout(lookupNow); }
      f.append(h('div', { class: 'f' }, h('label', { for: 'f-code' }, 'Strekkode'),
        h('div', { style: 'display:flex;gap:8px' }, Object.assign(codeInput, { id: 'f-code' }),
          S.store.scan ? h('button', { type: 'button', class: 'btn small', style: 'height:44px', onclick: async () => {
            const r = await S.store.scan();
            if (r && r.ok && r.value) { D.barcode = r.value; rerender(); if (canLookup && !M.qrPath(r.value)) lookupNow(); }
            else if (r && r.error) toast(r.error);
          } }, icon('scan', 16), 'Skann') : null,
          canLookup ? h('button', { type: 'button', class: 'btn small ghost', style: 'height:44px', disabled: !D.barcode, onclick: lookupNow }, 'Slå opp') : null),
        D.lookupMsg ? h('p', { class: 'hint', role: 'status' }, D.lookupMsg) : null));
      f.append(idFields(D, rerender));
      f.append(acqChooser(D, rerender));
      f.append(h('div', { class: 'two' },
        h('label', { class: 'f' }, valueLabel(D), h('input', { class: 'input num', inputmode: 'decimal', value: D.value, placeholder: '0', oninput: e => { D.value = e.target.value; } })),
        h('label', { class: 'f' }, D.how === 'gave' ? 'Fikk den' : 'Anskaffet', h('input', { class: 'input', type: 'date', value: D.date, oninput: e => { D.date = e.target.value; } }))));
      if (valueHint(D)) f.append(h('p', { class: 'hint', style: 'margin-top:-6px' }, valueHint(D)));
      const af = acqFields(D); if (af) f.append(af);

      // category and warranty
      const cats = [...new Set([...M.CATEGORIES.map(c => c[0]), ...S.items.map(i => i.category).filter(Boolean), ...Object.keys(S.settings.rates || {})])].filter(c => c !== 'Uten kategori');
      const warrantyBtn = (n, label) => h('button', { type: 'button', class: 'chip', disabled: !D.date, title: D.date ? null : 'Fyll inn Anskaffet først', onclick: () => { D.warranty = M.addYears(D.date, n); rerender(); } }, label);
      f.append(h('div', { class: 'two' },
        h('label', { class: 'f' }, 'Kategori', h('input', { class: 'input', list: 'catlist', value: D.category, placeholder: 'Velg eller skriv', oninput: e => { D.category = e.target.value.trim(); }, onchange: () => rerender() }),
          h('datalist', { id: 'catlist' }, cats.map(c => h('option', { value: c })))),
        h('label', { class: 'f' }, 'Garanti til', h('input', { class: 'input', type: 'date', value: D.warranty, oninput: e => { D.warranty = e.target.value; } }))));
      const consumed = M.isConsumable(Object.assign({}, D, { count: D.count === '' ? null : D.count, minCount: D.minCount === '' ? null : D.minCount }));
      const auto = M.autoWarranty({ warranty: D.warranty, date: D.date, how: D.how, category: D.category }, longCats());
      if (!consumed) f.append(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:-6px' }, h('span', { class: 'hint' }, 'Garanti fra anskaffet:'), warrantyBtn(1, '1 år'), warrantyBtn(2, '2 år'), warrantyBtn(5, '5 år'),
        h('span', { class: 'hint' }, auto ? 'Står feltet tomt, settes reklamasjonsfristen til ' + M.dateShort(auto) + ' (' + M.complaintYears({ category: D.category }, longCats()) + ' år) når du lagrer.'
          : D.how === 'brukt' ? 'Kjøpt brukt: ingen frist settes av seg selv.' : 'Reklamasjonsretten er 2 år, eller 5 år for ting som skal vare lenge.')));

      f.append(useFields(D, rerender));

      // places
      const known = [...new Set([...M.places(S.items).map(p => p.name), ...D.places, ...(D.home ? [D.home] : [])])];
      const chips = h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, known.map(p => {
        const on = D.places.includes(p);
        return h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(on), onclick: () => { if (on) { D.places = D.places.filter(x => x !== p); if (D.home === p) D.home = ''; } else D.places.push(p); rerender(); } }, on ? icon('check', 14) : null, p);
      }));
      const newPlace = h('input', { class: 'input', style: 'height:36px;width:180px;font-size:14px;border-radius:18px', placeholder: 'Ny plassering', 'aria-label': 'Ny plassering', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); addPlace(); } } });
      const addPlace = () => { const v = newPlace.value.trim(); if (v && !D.places.includes(v)) D.places.push(v); rerender(); };
      chips.append(h('span', { style: 'display:flex;gap:6px' }, newPlace, h('button', { type: 'button', class: 'chip add', onclick: addPlace }, 'Legg til')));
      // things you take with you: a toggle, and only then a fixed place (where it mostly stays)
      const carryBtn = h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(!!D.carry), onclick: () => { D.carry = !D.carry; if (D.carry && !D.home && D.places.length === 1) D.home = D.places[0]; rerender(); } }, D.carry ? icon('check', 14) : null, 'Følger med meg');
      const homeRow = D.carry ? h('label', { class: 'f', style: 'flex-direction:row;align-items:center;gap:10px;flex-wrap:wrap' },
        h('span', { style: 'font-size:13px;font-weight:500;color:var(--ink2)' }, 'Fast plass'),
        h('select', { class: 'input', style: 'height:36px;width:auto;min-width:160px;font-size:14px', onchange: e => { D.home = e.target.value; if (D.home && !D.places.includes(D.home)) D.places.unshift(D.home); rerender(); } },
          h('option', { value: '', selected: !D.home }, 'Velg'), known.map(p => h('option', { value: p, selected: p === D.home }, p))),
        h('span', { class: 'hint' }, 'Der den står når du ikke har den med deg.')) : null;
      f.append(h('fieldset', { style: 'margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:8px' }, h('legend', { style: 'padding:0;margin-bottom:8px;font-size:13px;font-weight:500;color:var(--ink2)' }, 'Plassering'), chips,
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, carryBtn, D.carry ? null : h('span', { class: 'hint' }, 'For ting du ofte har med deg, som en PC eller et kamera.')), homeRow));

      // part of a collection (a collection cannot itself be a part)
      if (!(it && (it.parts || S.booksOf.has(it.path)))) {
        const cols = S.items.filter(c => c !== it && !c.parent && !S.booksOf.has(c.path) && c.category !== 'Bøker').sort((a, b) => a.name.localeCompare(b.name, 'nb'));
        if (cols.length) f.append(h('label', { class: 'f' }, 'Del av samling',
          h('select', { class: 'input', onchange: e => { D.collection = e.target.value; rerender(); } },
            h('option', { value: '', selected: !D.collection }, 'Ingen, en egen ting'),
            cols.map(c => h('option', { value: c.path, selected: D.collection === c.path }, c.name + (c.parts ? ' (' + c.parts.length + (c.parts.length === 1 ? ' del' : ' deler') + ')' : '')))),
          D.collection ? h('span', { class: 'hint' }, 'Uten egne bilder eller kvittering brukes samlingens. Har samlingen en egen pris, telles ikke delen med i totalen.') : null));
      } else if (it.parts) f.append(h('p', { class: 'hint', style: 'margin:0' }, 'Dette er en samling med ' + it.parts.length + (it.parts.length === 1 ? ' del' : ' deler') + '. Står verdien tom, er samlingen verdt summen av delene.'));

      // receipts
      const pickReceipt = h('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, style: 'display:none', onchange: e => {
        const added = [...e.target.files].map(file => ({ blob: file, name: file.name }));
        D.receipts.push(...added); rerender();
        // the first receipt in the batch fills in what it can
        if (added[0] && added[0].name && !/bankutskrift|kontoutskrift/i.test(added[0].name)) readIntoDraft(D, added[0], rerender);
      } });
      const rec = h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, h('span', { style: 'font-size:13px;font-weight:500;color:var(--ink2)' }, D.how === 'brukt' ? 'Kvittering for kjøpet (Finn, Vipps, bankutskrift)' : 'Kvittering eller bankutskrift'));
      D.receipts.forEach((r, k) => rec.append(h('div', { class: 'attach' },
        h('span', { class: 'badge ' + (r.path || r.blob ? 'pdf' : 'warn') }, r.blob ? 'Ny' : (r.path ? (M.isPdf(r.path) ? 'PDF' : 'Bilde') : 'Mangler')),
        h('span', { class: 'fn' }, r.blob ? r.name : r.link),
        (r.blob || r.path) && /\.(pdf|png|jpe?g|webp|heic)$/i.test(r.blob ? r.name : r.path) ? h('button', { type: 'button', class: 'btn small', disabled: !!D.rcReading, title: 'Se om kvitteringen kan fylle inn mer', onclick: () => readIntoDraft(D, r.blob ? { blob: r.blob, name: r.name } : { path: r.path }, rerender) }, icon('receipt', 16), D.rcReading === (r.path || r.name) ? 'Leser …' : 'Fyll inn') : null,
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => { D.receipts.splice(k, 1); rerender(); } }, 'Fjern'))));
      rec.append(pickReceipt, h('div', {}, h('button', { type: 'button', class: 'btn small', onclick: () => pickReceipt.click() }, icon('plus', 16), D.receipts.length ? 'Legg til en til' : 'Legg til kvittering')));
      const note = draftReceiptNote(D, rerender);
      if (note) rec.append(note);
      f.append(rec);
      if (D.how === 'brukt') f.append(attachList(D.originals, h('span', { style: 'display:flex;justify-content:space-between;gap:8px;align-items:baseline' }, fieldLabel('Original kvittering'), h('span', { class: 'hint' }, 'Fra den som kjøpte den ny')), 'Legg til original kvittering', rerender));
      f.append(attachList(D.docs, h('span', { style: 'display:flex;justify-content:space-between;gap:8px;align-items:baseline' }, fieldLabel('Dokumenter'), h('span', { class: 'hint' }, 'Bruksanvisning, garantibevis')), 'Legg til dokument', rerender));
      if (!consumed) f.append(h('label', { class: 'f' }, 'Egen forsikring', h('input', { class: 'input', value: D.insured, placeholder: 'Selskap og avtale, hvis tingen er forsikret for seg', oninput: e => { D.insured = e.target.value; } })));
      if (it && it.goneHow) f.append(h('div', { class: 'two' }, h('label', { class: 'f' }, 'Avhendet dato', h('input', { class: 'input', type: 'date', value: D.goneDate, oninput: e => { D.goneDate = e.target.value; } })), h('label', { class: 'f' }, 'Fikk igjen (kr)', h('input', { class: 'input num', inputmode: 'decimal', value: D.goneSum, oninput: e => { D.goneSum = e.target.value; } }))),
        h('label', { class: 'f' }, 'Avhendet til', h('input', { class: 'input', value: D.goneTo, oninput: e => { D.goneTo = e.target.value; } })));
      f.append(lappField(D));
      f.append(threeFields(D, false, rerender));

      f.append(historyEditor(D, rerender));
      f.append(h('label', { class: 'f' }, 'Notater', h('textarea', { class: 'input', rows: 5, placeholder: 'Serienummer, garanti, tilstand …', oninput: e => { D.body = e.target.value; } }, D.body)));
      if (D.error) f.append(h('p', { class: 'err', role: 'alert' }, D.error));
      if (it) f.append(h('button', { type: 'button', class: 'btn danger', style: 'align-self:flex-start;height:44px', onclick: () => remove(it) }, 'Flytt til papirkurv'));
      return f;
    }

    async function save() {
      if (D.saving) return;
      const bad = itemError(D);
      if (bad) { D.error = bad; return rerender(); }
      D.saving = true; D.error = null; saveBtn.disabled = true; saveBtn.textContent = 'Lagrer …';
      try {
        const path = await storeItem(it, D);
        S.draft = null;
        await load();
        go('i', path);
        toast('Lagret');
      } catch (e) {
        D.saving = false; D.error = e.message || String(e); rerender();
        saveBtn.disabled = false; saveBtn.textContent = 'Lagre';
      }
    }

    async function remove(item) {
      if (!await ask('Flytte «' + item.name + '» til papirkurven? Bildene og kvitteringen blir liggende i hvelvet.', 'Flytt', true)) return;
      try { await S.store.trash(item.path); S.draft = null; await load(); go(''); toast('Flyttet til papirkurven (.trash)'); }
      catch (e) { toast(e.message || String(e)); }
    }

    const saveBtn = h('button', { class: 'btn small primary', onclick: () => save() }, 'Lagre');
    const frag = document.createDocumentFragment();
    frag.append(h('div', { class: 'topbar', style: 'display:grid;grid-template-columns:1fr auto 1fr' },
      h('a', { class: 'btn small ghost', href: cancelHref, style: 'justify-self:start', onclick: () => { S.draft = null; } }, 'Avbryt'),
      h('h1', {}, it ? 'Rediger eiendel' : 'Ny eiendel'),
      h('span', { style: 'justify-self:end' }, saveBtn)));
    frag.append(form());
    return frag;
  }

  // ------------------------------------------------------------------ AI assistants

  const G = window.Suggest;
  /** What the assistants have suggested and that waits for an answer. */
  async function loadSuggestions() {
    if (!S.store.assistant) return;
    try { const st = await S.store.assistant.state(); S.suggestions = st.suggestions; S.assistantKeys = st.keys; } catch (_) { /* a phone with an older version */ }
  }
  /** After a suggestion has been saved to the vault, as it was or changed in the form first. */
  async function suggestionDone(D, path) {
    if (!D.suggestion) return;
    const id = D.suggestion;
    S.suggestions = S.suggestions.filter(s => s.id !== id);
    // the note is written; a failure here must not make it look unsaved
    try { await S.store.assistant.decide(id, 'approved', path); } catch (e) { toast('Lagret, men forslaget kunne ikke krysses av: ' + (e.message || e)); }
  }
  const suggestionCount = () => S.suggestions.length === 1 ? '1 forslag' : S.suggestions.length + ' forslag';

  /** A suggestion with what it is about, the draft with its changes in, and the list of them; or { gone } when it cannot be done. */
  function readSuggestion(s) {
    const it = s.action === 'new' ? null : G.find(s.book ? S.bookByPath : S.byPath, s.path);
    if (s.action !== 'new' && !it) return { s, gone: '«' + s.name + '» finnes ikke lenger, eller har fått nytt navn.' };
    const D = s.book ? startBookDraft(it) : startDraft(it);
    // a new thing starts empty, not with the filter or code that happens to be on
    if (!it && !s.book) Object.assign(D, { places: [], carry: false, barcode: '' });
    if (!it && s.book) D.isbn = '';
    try {
      const rows = G.apply(D, s, { it, book: s.book, find: id => { const c = G.find(S.byPath, id); if (!c) throw new Error('Samlingen «' + M.stem(id) + '» finnes ikke lenger.'); return c.path; } });
      return { s, it, D, rows };
    } catch (e) { return { s, gone: e.message }; }
  }
  /** The draft with the suggestion's pictures and receipts fetched too, ready to save or to open in the form. */
  async function suggestionDraft(p) {
    const { s, it, D } = p;
    const title = s.book ? D.title : D.name;
    for (const n of s.photos || []) D.images.push({ blob: await S.store.assistant.file(n), name: title + '.' + M.ext(n) });
    for (const n of s.receipts || []) D.receipts.push({ blob: await S.store.assistant.file(n), name: title + ' (kvittering).' + M.ext(n) });
    D.suggestion = s.id;
    D.key = s.book ? (it ? 'book:' + it.path : 'book:new:') : it ? it.path : '__new';
    return D;
  }
  /** Saves one suggestion, with the inventory as it is right now. */
  async function approve(id) {
    // it may have been answered in another window
    await loadSuggestions();
    const s = S.suggestions.find(x => x.id === id);
    if (!s) throw new Error('Forslaget er allerede besvart.');
    const p = readSuggestion(s);
    if (p.gone) throw new Error(p.gone);
    const bad = s.book ? bookError(p.D) : itemError(p.D);
    if (bad) throw new Error(bad);
    const D = await suggestionDraft(p);
    const path = await (s.book ? storeBook : storeItem)(p.it, D);
    await load();
    return path;
  }

  function suggestionsPage() {
    const page = h('div', { class: 'page wide' });
    if (!wide.matches) page.append(h('div', { class: 'rchead' }, h('a', { class: 'btn small ghost', href: '#/' }, icon('back', 16), 'Tilbake')));
    page.append(h('h1', { class: 't' }, 'Forslag fra KI-assistenter'));
    if (!S.store.assistant || !S.suggestions.length) {
      page.append(h('p', { class: 'soft', style: 'margin:0' }, 'Ingen forslag venter. Når en KI-assistent foreslår noe nytt eller en endring, dukker det opp her, og ingenting lagres før du godkjenner det.'),
        h('div', {}, h('a', { class: 'btn small', href: '#/innstillinger' }, 'Koble til en assistent')));
      return page;
    }
    const msg = h('p', { class: 'progress sugmsg', role: 'status' });
    let busy = false;
    const lock = on => { busy = on; for (const b of page.querySelectorAll('button')) b.disabled = on; };
    const act = async fn => { if (busy) return; lock(true); try { await fn(); render(); } catch (e) { lock(false); msg.textContent = ''; toast(e.message || String(e)); } };
    page.append(h('p', { class: 'soft', style: 'margin:0' }, 'Ingenting lagres før du godkjenner det.'));

    const list = S.suggestions.map(readSuggestion), able = list.filter(p => !p.gone);
    if (list.length > 1) page.append(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
      able.length > 1 ? h('button', { class: 'btn small', onclick: async () => {
        if (!await ask('Godkjenne og lagre alle ' + able.length + ' forslagene?', 'Godkjenn alle')) return;
        act(async () => {
          let done = 0; const failed = [];
          for (const p of able) {
            msg.textContent = 'Lagrer ' + (done + failed.length + 1) + ' av ' + able.length + ' …';
            try { await approve(p.s.id); done++; } catch (e) { failed.push('«' + p.s.name + '»: ' + (e.message || e)); }
          }
          toast(done + ' lagret' + (failed.length ? '. Ikke lagret: ' + failed.join(' ') : ''));
        });
      } }, 'Godkjenn alle ' + able.length) : null,
      h('button', { class: 'btn small ghost', onclick: async () => {
        if (!await ask('Avvise alle ' + list.length + ' forslagene? Ingenting i inventaret endres.', 'Avvis alle')) return;
        act(async () => { for (const p of list) await S.store.assistant.decide(p.s.id, 'rejected'); await loadSuggestions(); });
      } }, 'Avvis alle')));
    page.append(msg);

    for (const p of list) {
      const { s, it } = p;
      const twin = s.action === 'new' && (s.book ? S.books : S.items).find(i => i.name.toLowerCase() === M.safeName(s.fields.name).toLowerCase());
      const card = h('article', { class: 'box sug', 'aria-label': s.name },
        h('div', { class: 'sughead' }, it ? thumb(it, 'thumb small') : null,
          h('div', { style: 'min-width:0;flex:1' },
            h('h2', {}, it ? h('a', { href: s.book ? bookHref(it.path) : itemHref(it.path) }, it.name) : s.name),
            h('div', { class: 'soft', style: 'font-size:13px' }, 'Fra ' + s.by + ', ' + M.stamp(new Date(s.created)))),
          h('span', { class: 'badge ' + (s.action === 'new' ? 'pdf' : 'how') }, s.action === 'new' ? (s.book ? 'Ny bok' : 'Ny eiendel') : 'Endring')),
        s.reason ? h('p', { class: 'sugwhy' }, s.reason) : null);
      if (twin) card.append(h('p', { class: 'warnText', style: 'margin:0;font-size:14px' }, 'Du har allerede ', h('a', { href: s.book ? bookHref(twin.path) : itemHref(twin.path) }, twin.name), '. Godkjenner du, får du en til.'));
      if (p.gone) card.append(h('p', { class: 'warnText', style: 'margin:0;font-size:14px' }, p.gone + ' Forslaget kan bare avvises.'));
      else {
        const rows = it ? p.rows : p.rows.filter(r => r.label !== 'Navn');
        if (rows.length) card.append(h('dl', { class: 'sugrows' }, rows.map(r => [h('dt', {}, r.label), h('dd', {}, r.from ? [h('del', {}, r.from), ' '] : null, r.to ? h('ins', {}, r.to) : h('span', { class: 'soft' }, 'Tømmes'))])));
        else if (it && !(s.photos || s.receipts)) card.append(h('p', { class: 'soft', style: 'margin:0;font-size:14px' }, 'Alt dette står der allerede.'));
        const files = [...(s.photos || []).map(n => [n, 'Bilde']), ...(s.receipts || []).map(n => [n, 'Kvittering'])];
        if (files.length) card.append(h('div', { class: 'sugfiles' }, files.map(([n, label]) => {
          const b = h('button', { class: 'btn small', onclick: async () => { try { await openFile(label + '.' + M.ext(n), await S.store.assistant.file(n)); } catch (e) { toast(e.message || String(e)); } } }, icon(label === 'Bilde' ? 'photo' : 'receipt', 16), label);
          if (label === 'Bilde') S.store.assistant.file(n).then(blob => { const im = h('img', { alt: '' }); im.onload = () => URL.revokeObjectURL(im.src); im.src = URL.createObjectURL(blob); b.querySelector('svg').replaceWith(im); }).catch(() => {});
          return b;
        })));
      }
      card.append(h('div', { class: 'sugacts' },
        p.gone ? null : h('button', { class: 'btn small primary', onclick: () => act(async () => { msg.textContent = 'Lagrer «' + s.name + '» …'; await approve(s.id); toast('Lagret'); }) }, icon('check', 16), 'Godkjenn'),
        p.gone ? null : h('button', { class: 'btn small', onclick: () => act(async () => { S.draft = await suggestionDraft(readSuggestion(s)); go(s.book ? (it ? 'be' : 'nybok') : (it ? 'e' : 'ny'), it ? it.path : ''); }) }, 'Endre først'),
        h('button', { class: 'btn small ghost', onclick: () => act(async () => { await S.store.assistant.decide(s.id, 'rejected'); await loadSuggestions(); toast('Avvist'); }) }, 'Avvis')));
      page.append(card);
    }
    return page;
  }

  /** Copies text. A page from the phone's own address is not "secure" to a browser, so there it goes the old way. */
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (_) {
      const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = text; document.body.append(t); t.select();
      const ok = document.execCommand('copy'); t.remove();
      if (!ok) return toast('Kunne ikke kopiere. Merk teksten og kopier den selv.');
    }
    toast('Kopiert');
  }

  /** Settings: the assistants' access keys, and how to connect one. The key is shown only here, right after it is made. */
  function assistantSection() {
    const A = S.store.assistant;
    if (!A || !S.assistantKeys) return null;
    const share = S.store.share && S.store.share.state();
    const base = S.store.kind === 'remote' ? location.origin : (share && share.addresses[0]) || 'http://inventarium.local:8080';
    const again = async () => { await loadSuggestions(); render(); };
    const name = h('input', { class: 'input', maxlength: '40', placeholder: 'Navn, for eksempel Claude', 'aria-label': 'Navn på assistenten' });
    const add = h('form', { class: 'row', style: 'padding:10px 14px', onsubmit: async e => {
      e.preventDefault();
      try { S.newKey = await A.addKey(name.value.trim()); await again(); } catch (err) { toast(err.message || String(err)); }
    } }, name, h('button', { class: 'btn small', type: 'submit', style: 'flex:none' }, 'Lag nøkkel'));
    const sec = h('section', { style: 'display:flex;flex-direction:column;gap:10px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'KI-assistenter'), h('div', { class: 'box' },
      S.assistantKeys.map(k => h('div', { class: 'row' }, h('span', { style: 'min-width:0;display:flex;flex-direction:column' }, k.name, h('span', { class: 'soft', style: 'font-size:13px' }, k.used ? 'Sist brukt ' + M.stamp(new Date(k.used)) : 'Ikke brukt ennå')),
        h('button', { class: 'btn small ghost', onclick: async () => {
          if (!await ask('Fjerne tilgangen til «' + k.name + '»? Den kommer ikke inn igjen med nøkkelen sin.', 'Fjern')) return;
          try { await A.forget(k.name); if (S.newKey && S.newKey.name === k.name) S.newKey = null; await again(); } catch (err) { toast(err.message || String(err)); }
        } }, 'Fjern'))),
      add,
      h('a', { class: 'row', href: '#/forslag', style: 'text-decoration:none;color:inherit' }, h('span', {}, 'Forslag som venter'), h('span', { class: 'v' }, String(S.suggestions.length), ' ', icon('next', 16)))));
    if (S.newKey) {
      const key = S.newKey.key, bearer = 'Bearer ' + key;
      const ways = [
        ['Claude Code', 'claude mcp add --transport http inventarium ' + base + '/mcp --header "Authorization: ' + bearer + '"'],
        ['Claude Desktop og andre med en JSON-fil (krever Node.js)', JSON.stringify({ mcpServers: { inventarium: { command: 'npx', args: ['-y', 'mcp-remote', base + '/mcp', '--allow-http', '--header', 'Authorization:${AUTH}'], env: { AUTH: bearer } } } }, null, 2)],
        ['Programmer som støtter MCP over HTTP', 'Adresse: ' + base + '/mcp\nHeader: Authorization: ' + bearer],
        ['Andre assistenter som kan hente nettsider eller kjøre kommandoer: lim inn dette i samtalen', 'Du kan bruke hjemmeinventaret mitt, Inventarium. Les først veiledningen på ' + base + '/ai og bruk denne nøkkelen: ' + key],
      ];
      sec.append(h('div', { class: 'box newkey' }, h('b', {}, 'Nøkkel for ' + S.newKey.name),
        h('p', { class: 'hint', style: 'margin:0' }, 'Kopier det som passer, nå. Nøkkelen vises ikke igjen, men du kan alltid lage en ny.'),
        ways.map(([t, v]) => h('div', { class: 'way' }, h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px' }, h('span', {}, t), h('button', { class: 'btn small', style: 'flex:none', onclick: () => copyText(v) }, 'Kopier')), h('pre', {}, v))),
        h('div', {}, h('button', { class: 'btn small ghost', onclick: () => { S.newKey = null; render(); } }, 'Ferdig'))));
    }
    sec.append(h('p', { class: 'hint', style: 'margin:0' }, 'En assistent på en datamaskin på samme Wi-Fi kan lese inventaret med bilder og kvitteringer, og foreslå nye ting og endringer. Den kan ikke lagre noe selv: du godkjenner hvert forslag. Den kommer til bare når «Åpne i nettleser» er på. ',
      'Det assistenten leser, sendes til den som driver den.', S.store.kind === 'android' ? ' Lettest er det å lage nøkkelen i nettleseren på datamaskinen, så du kan kopiere den rett inn.' : ''));
    return sec;
  }

  // ------------------------------------------------------------------ what is missing, and category suggestions

  const GAPS = [
    // A gift has no receipt to keep, nor has food; a used thing counts the original receipt as one; a part can share its collection's.
    ['receipt', 'Kvittering', i => i.how !== 'gave' && !M.isConsumable(i) && !receiptsFor(i).some(r => r.path) && !(i.originals || []).some(r => r.path)],
    ['photo', 'Bilde', i => !pics(i).length],
    ['value', 'Verdi', i => i.value === null || i.value === undefined],
    ['date', 'Kjøpsdato', i => !i.date],
    ['category', 'Kategori', i => !i.category],
  ];
  const gapsOf = i => GAPS.filter(g => g[2](i)).map(g => g[1].toLowerCase());
  const lacking = () => S.items.filter(i => gapsOf(i).length);

  function gapsPage() {
    const page = h('div', { class: 'page wide' });
    if (!wide.matches) page.append(h('div', { class: 'rchead' }, h('a', { class: 'btn small ghost', href: '#/' }, icon('back', 16), 'Tilbake')));
    page.append(h('h1', { class: 't' }, 'Mangler noe'));
    const tab = S.gapTab || 'all';
    const counts = Object.fromEntries(GAPS.map(g => [g[0], S.items.filter(g[2]).length]));
    page.append(h('p', { class: 'soft', style: 'margin:0' }, lacking().length ? lacking().length + ' av ' + S.items.length + ' eiendeler mangler noe. Et godt inventar for forsikringen har kvittering, bilde, verdi og dato på alt.' : 'Alle eiendelene har kvittering, bilde, verdi, kjøpsdato og kategori.'));
    page.append(h('div', { class: 'chips', style: 'display:flex;flex-wrap:wrap;gap:6px' },
      h('button', { class: 'chip', 'aria-pressed': String(tab === 'all'), onclick: () => { S.gapTab = 'all'; render(); } }, 'Alt', h('span', { class: 'soft' }, String(lacking().length))),
      GAPS.map(g => h('button', { class: 'chip', 'aria-pressed': String(tab === g[0]), onclick: () => { S.gapTab = g[0]; render(); } }, g[1], h('span', { class: tab === g[0] ? '' : 'soft' }, String(counts[g[0]]))))));

    const noWarranty = S.items.filter(i => M.autoWarranty(i, longCats()));
    if (noWarranty.length) {
      const btn = h('button', { class: 'btn small', onclick: async () => {
        btn.disabled = true; btn.textContent = 'Lagrer …';
        try {
          for (const it of noWarranty) await S.store.writeText(it.path, M.noteText(it, Object.assign(baseForm(it), { warranty: M.autoWarranty(it, longCats()) })));
          await load(); render(); toast('Reklamasjonsfrist satt på ' + noWarranty.length + (noWarranty.length === 1 ? ' eiendel' : ' eiendeler'));
        } catch (e) { btn.disabled = false; btn.textContent = 'Prøv igjen'; toast(e.message || String(e)); }
      } }, 'Sett frist på ' + (noWarranty.length === 1 ? 'den' : 'alle ' + noWarranty.length));
      page.append(h('div', { class: 'box', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:8px' },
        h('span', {}, noWarranty.length === 1 ? '1 eiendel har kjøpsdato, men ingen garantidato.' : noWarranty.length + ' eiendeler har kjøpsdato, men ingen garantidato.'),
        h('span', { class: 'soft', style: 'font-size:13px' }, 'Reklamasjonsfristen blir kjøpsdato pluss 5 år for ' + listText(longCats().map(c => c.toLowerCase())) + ', ellers 2 år. Da varsler appen før den går ut.'),
        h('div', {}, btn)));
    }
    if (tab === 'category' && counts.category) page.append(categorySuggestions());
    const list = (tab === 'all' ? lacking() : S.items.filter(GAPS.find(g => g[0] === tab)[2])).sort((a, b) => (b.value || 0) - (a.value || 0));
    if (tab !== 'category' || !counts.category) {
      const box = h('div', { class: 'box' });
      for (const it of list) box.append(h('a', { class: 'row gaprow', href: '#/e/' + it.path.split('/').map(encodeURIComponent).join('/') },
        h('span', { class: 'gapname' }, thumb(it, 'thumb small'), h('span', {}, h('b', {}, it.name), h('span', { class: 'soft' }, 'Mangler ' + listText(gapsOf(it))))),
        h('span', { class: 'v' }, it.value !== null ? M.kr(it.value) : '', ' ', icon('next', 16))));
      if (list.length) page.append(box);
    }
    return page;
  }

  /** Categories for the items without one: guessed from the name, checked and changed before they are saved. */
  function categorySuggestions() {
    const items = S.items.filter(i => !i.category);
    if (!S.catDraft || S.catDraft.size !== items.length || items.some(i => !S.catDraft.has(i.path))) {
      S.catDraft = new Map(items.map(i => [i.path, { on: true, cat: RC.categoryFor(i.name, S.items.filter(x => x.category)) || 'Annet' }]));
    }
    const cats = [...new Set([...M.CATEGORIES.map(c => c[0]), ...S.items.map(i => i.category).filter(Boolean)])];
    const wrap = h('section', { style: 'display:flex;flex-direction:column;gap:10px' },
      h('p', { class: 'hint', style: 'font-size:13px' }, 'Forslag ut fra navnet. Kategorien bestemmer verdifallet (se Innstillinger). Endre det som er feil, og lagre.'));
    const box = h('div', { class: 'box' });
    for (const it of items) {
      const d = S.catDraft.get(it.path);
      box.append(h('div', { class: 'row catrow' },
        h('label', { class: 'catname' }, h('input', { type: 'checkbox', checked: d.on, onchange: e => { d.on = e.target.checked; } }), h('span', {}, it.name)),
        h('select', { class: 'select', 'aria-label': 'Kategori for ' + it.name, onchange: e => { d.cat = e.target.value; d.on = true; } }, cats.map(c => h('option', { value: c, selected: c === d.cat }, c)))));
    }
    const btn = h('button', { class: 'btn primary', onclick: async () => {
      const chosen = items.filter(i => S.catDraft.get(i.path).on);
      if (!chosen.length) return;
      btn.disabled = true; btn.textContent = 'Lagrer …';
      try {
        for (const it of chosen) {
          const text = M.noteText(it, { places: it.places, images: it.images.map(x => x.path ? M.basename(x.path) : x.link), value: it.value, date: it.date || null,
            receipts: it.receipts.map(x => x.path ? M.basename(x.path) : x.link), body: it.body, category: S.catDraft.get(it.path).cat, warranty: it.warranty || null, barcode: it.barcode });
          await S.store.writeText(it.path, text);
        }
        S.catDraft = null; await load(); render(); toast('Kategori satt på ' + chosen.length + (chosen.length === 1 ? ' eiendel' : ' eiendeler'));
      } catch (e) { btn.disabled = false; btn.textContent = 'Prøv igjen'; toast(e.message || String(e)); }
    } }, 'Lagre kategoriene');
    wrap.append(box, h('div', {}, btn));
    return wrap;
  }

  // ------------------------------------------------------------------ backup reminder

  const BACKUP_DAYS = 30;
  /** Days since the last backup (Infinity when there is none), from the phone's settings or this browser. */
  function backupAge() {
    const B = S.store.backup;
    let last = 0;
    if (B && B.native) { try { last = B.config().last || 0; } catch (_) { /* no backup support */ } }
    else last = Number(localStorage.getItem('inv.lastBackup.' + (S.store.info().vault || '')) || 0);
    return last ? Math.floor((Date.now() - last) / 86400000) : Infinity;
  }
  function backupNotice() {
    if (S.store.kind === 'memory' && !window.__invShowBackup) return null;
    if (S.store.kind === 'remote') return null;
    const snooze = Number(localStorage.getItem('inv.backupSnooze') || 0);
    if (Date.now() < snooze) return null;
    const age = backupAge();
    if (age < BACKUP_DAYS) return null;
    const auto = S.store.backup && S.store.backup.native && (() => { try { const c = S.store.backup.config(); return c.interval !== 'none' && c.target; } catch (_) { return false; } })();
    return h('p', { class: 'notice' }, (age === Infinity ? 'Du har ikke tatt backup av inventaret ennå. ' : 'Siste backup er ' + age + ' dager gammel. '),
      h('a', { href: '#/innstillinger' }, auto ? 'Sjekk backupen' : 'Ta backup'), ' · ',
      h('button', { onclick: () => { localStorage.setItem('inv.backupSnooze', String(Date.now() + 7 * 86400000)); render(); } }, 'Om en uke'));
  }

  // ------------------------------------------------------------------ pictures from the web

  const imageSearchUrl = q => 'https://www.google.com/search?udm=2&q=' + encodeURIComponent(q);
  /** Pictures for the item being made or edited, from a paste, a drop or a share. */
  function addPictures(files) {
    if (!S.draft) return;
    for (const f of files) S.draft.images.push({ blob: f, name: f.name && f.name !== 'image.png' ? f.name : 'bilde.' + ((f.type || '').split('/')[1] || 'jpg').replace('jpeg', 'jpg') });
    const form = document.getElementById('editform');
    if (form && form.__rerender) form.__rerender(); else render();
    toast(files.length === 1 ? 'Bildet er lagt til' : files.length + ' bilder er lagt til');
  }
  /**
   * Files shared to the app on the phone. A picture goes onto the item being edited, or starts a new item.
   * A PDF, or several files, are receipts: on the item being edited they are attached and read; otherwise they
   * are read one by one on the receipt page.
   */
  function receiveShared() {
    const r = S.store && S.store.takeShared ? S.store.takeShared() : null;
    if (!r || !r.ok) return;
    if (r.rooms) return go('rom');   // a room package: the phone is taking it in already
    if (r.zips) return receiveZips(r.zips);
    const toBlob = f => { const bin = atob(f.data), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: f.mime || 'image/jpeg' }); };
    const files = (r.files || [{ mime: r.mime, data: r.data, name: '' }]).map(f => ({ blob: toBlob(f), name: f.name || (/pdf/.test(f.mime) ? 'kvittering.pdf' : 'bilde.jpg'), pdf: /pdf/.test(f.mime || '') }));
    const editing = S.draft && ['e', 'ny'].includes(route().kind);
    if (files.some(f => f.pdf) || files.length > 1) {
      if (editing && files.length === 1) {
        S.draft.receipts.push({ blob: files[0].blob, name: files[0].name });
        const form = document.getElementById('editform');
        if (form && form.__rerender) { form.__rerender(); readIntoDraft(S.draft, S.draft.receipts[S.draft.receipts.length - 1], form.__rerender); }
        return toast('Kvitteringen er lagt til');
      }
      S.draft = null;
      return startReceiptQueue(files);
    }
    const blob = files[0].blob;
    if (editing) return addPictures([blob]);
    if (S.draft && S.imageBack) { location.hash = S.imageBack; setTimeout(() => addPictures([blob]), 50); return; }
    S.draft = Object.assign(startDraft(null), { key: '__new' });
    go('ny');
    setTimeout(() => addPictures([blob]), 50);
  }

  // ------------------------------------------------------------------ reading receipts

  const RC = window.Receipt;
  const isReceiptFile = f => f && (/pdf|image/.test(f.type) || /\.(pdf|png|jpe?g|webp|heic)$/i.test(f.name || ''));
  const valueText = v => v === null || v === undefined || v === '' ? '' : String(Math.round(v * 100) / 100).replace('.', ',');
  const money = (v, c) => c === 'NOK' ? M.kr(v, { decimals: !Number.isInteger(v) }) : curText(v, c);
  const curText = (v, c) => (c === 'GBP' ? '£' : c === 'EUR' ? '€' : c === 'USD' ? '$' : '') + valueText(v) + (['GBP', 'EUR', 'USD'].includes(c) ? '' : ' ' + c);

  /** Text out of the file, on this device, then the parts of the receipt. */
  async function readReceipt(blob, name, say) {
    const ocr = S.store.ocr ? (b, s) => S.store.ocr(b, s) : null;
    const r = await RC.readFile(blob, name, ocr, say);
    return Object.assign(RC.parse(r.text), { how: r.how });
  }

  /** One suggested line: what the receipt says, with a category and a possible match in the vault. */
  function receiptRow(p, x) {
    const nok = (x.currency || p.currency) === 'NOK';
    const match = RC.matchItem(x.name, S.items, 0.6);
    return {
      on: true, name: M.safeName(x.name), qty: x.qty || 1, currency: x.currency || p.currency, price: x.price,
      value: nok ? valueText(x.price * (x.qty || 1)) : '', paid: x.paid !== undefined ? x.paid : null, discount: x.discount || '', rate: null, suggested: null,
      category: RC.categoryFor(x.name, S.items), match: match ? match.item : null, useMatch: !!match,
      serials: x.serials || [], imeis: x.imeis || [],
    };
  }

  /** Several receipts: read one, save it, and the next one comes up. */
  function startReceiptQueue(files) {
    const list = files.filter(f => isReceiptFile(f.blob) || /\.(pdf|png|jpe?g|webp|heic)$/i.test(f.name || ''));
    if (!list.length) return;
    S.rcQueue = list.slice(1); S.rcCount = { n: 1, of: list.length, saved: 0 };
    startReceipt(list[0].blob, list[0].name);
    go('kvittering'); render(); readInto(S.rc);
  }
  /** The next receipt in the queue, or false when there is none. */
  function nextReceipt() {
    if (!S.rcQueue || !S.rcQueue.length) { S.rcQueue = null; return false; }
    const f = S.rcQueue.shift(); S.rcCount.n++;
    startReceipt(f.blob, f.name); render(); window.scrollTo(0, 0); readInto(S.rc);
    return true;
  }

  function startReceipt(blob, name, parsed, opts) {
    S.rc = Object.assign({ blob, name, status: parsed ? 'done' : 'reading', msg: '', parsed: null, rows: [], date: '', place: realPlace() || (M.places(S.items)[0] || {}).name || '', back: null, saving: false }, opts || {});
    if (parsed) setParsed(parsed, opts && opts.skip);
  }
  function setParsed(p, skip) {
    S.rc.parsed = p; S.rc.status = 'done'; S.rc.date = p.date || '';
    S.rc.rows = p.items.map(x => receiptRow(p, x));
    if (skip !== undefined && S.rc.rows[skip]) S.rc.rows[skip].on = false;
    fillRates(S.rc);
  }

  /**
   * A receipt in another currency: suggests the value in kroner with Norges Bank's rate on the purchase date
   * (online, can be turned off with the other lookups). A value the person typed is left alone.
   */
  async function fillRates(rc) {
    const curs = [...new Set(rc.rows.filter(r => r.currency && r.currency !== 'NOK' && r.price !== null).map(r => r.currency))];
    rc.rateMsg = '';
    if (!curs.length || S.settings.lookup === false || !S.store.rates) return;
    const now = new Date(), date = rc.date || [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
    rc.rateMsg = 'Henter valutakurs fra Norges Bank …';
    for (const cur of curs) {
      let got = null, error = '';
      try {
        const r = await S.store.rates(cur, date);
        if (r && r.ok) got = RC.rateFrom(r.text, date); else error = (r && r.error) || 'Fant ingen kurs';
      } catch (e) { error = e.message || String(e); }
      if (S.rc !== rc) return;
      for (const row of rc.rows.filter(r => r.currency === cur)) {
        if (!got) { row.rate = null; continue; }
        row.rate = { rate: got.rate, date: got.date, cur };
        if (row.value === '' || row.value === row.suggested) { row.value = valueText(Math.round(row.price * row.qty * got.rate)); row.suggested = row.value; }
      }
      rc.rateMsg = got ? '' : 'Fant ingen kurs for ' + cur + (error ? ' (' + error + ')' : '') + '. Skriv inn beløpet i kroner selv.';
    }
    if (route().kind === 'kvittering') render();
  }
  async function readInto(rc) {
    try { const p = await readReceipt(rc.blob, rc.name, t => { rc.msg = t; if (S.rc === rc && route().kind === 'kvittering') render(); }); if (S.rc === rc) setParsed(p); }
    catch (e) { rc.status = 'error'; rc.msg = e.message || String(e); }
    if (S.rc === rc && route().kind === 'kvittering') render();
  }

  function receiptPage() {
    const rc = S.rc;
    const page = h('div', { class: 'page rcpage' });
    const back = () => { const to = rc && rc.back; S.rc = null; S.rcQueue = null; S.rcCount = null; if (to) location.hash = to; else go(''); };
    const q = rc && S.rcCount && S.rcCount.of > 1 ? S.rcCount : null;
    page.append(h('div', { class: 'rchead' }, h('button', { class: 'btn small ghost', onclick: back }, icon('back', 16), q ? 'Avslutt' : 'Tilbake'), h('h1', { class: 't' }, q ? 'Kvittering ' + q.n + ' av ' + q.of : 'Les kvittering'),
      q && q.n < q.of ? h('button', { class: 'btn small ghost', onclick: () => nextReceipt() }, 'Hopp over') : null));
    const pick = h('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, style: 'display:none', onchange: e => choose([...e.target.files]) });
    const cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', onchange: e => choose([...e.target.files]) });
    function choose(fs) {
      fs = fs.filter(isReceiptFile);
      if (!fs.length) return;
      if (fs.length > 1) return startReceiptQueue(fs.map(f => ({ blob: f, name: f.name })));
      S.rcQueue = null; S.rcCount = null;
      startReceipt(fs[0], fs[0].name || 'kvittering.jpg'); render(); readInto(S.rc);
    }
    page.append(pick, cam);

    if (!rc) {
      page.append(h('div', { class: 'box rcintro' },
        h('p', {}, 'Velg en kvittering som PDF eller bilde. Appen finner butikk, dato og varene, og foreslår en eiendel for hver vare. Du velger hva som legges inn.'),
        h('p', {}, 'Velg gjerne mange på en gang, for eksempel alle PDF-ene i en mappe. Da går du gjennom dem én etter én.' + (S.store.kind === 'android' ? ' Du kan også dele en PDF rett hit fra e-post eller nettleseren: trykk Del og velg Inventarium.' : '')),
        h('p', { class: 'soft' }, 'Alt leses på denne enheten. Ingenting sendes noe sted.'),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn primary', onclick: () => pick.click() }, icon('plus', 18), 'Velg PDF-er eller bilder'),
          !wide.matches ? h('button', { class: 'btn', onclick: () => cam.click() }, icon('camera', 18), 'Ta bilde') : null)));
      return page;
    }
    if (rc.status === 'reading') { page.append(h('div', { class: 'box rcintro', role: 'status' }, h('p', {}, rc.msg || 'Leser kvitteringen …'), h('p', { class: 'soft' }, rc.name))); return page; }
    if (rc.status === 'error') {
      page.append(h('div', { class: 'box rcintro', role: 'alert' }, h('p', {}, rc.msg), q && q.n < q.of ? h('button', { class: 'btn primary', onclick: () => nextReceipt() }, 'Neste kvittering') : h('button', { class: 'btn', onclick: () => pick.click() }, 'Velg en annen fil')));
      return page;
    }

    const p = rc.parsed;
    const rerender = () => render();
    page.append(h('div', { class: 'box' },
      h('div', { class: 'row' }, h('span', {}, 'Fil'), h('span', { class: 'v' }, rc.name)),
      h('div', { class: 'row' }, h('span', {}, 'Butikk'), h('span', { class: 'v' }, p.store || 'Ikke funnet')),
      h('label', { class: 'row' }, h('span', {}, 'Kjøpsdato'), h('input', { type: 'date', class: 'input', style: 'height:36px;width:auto', value: rc.date, onchange: e => { rc.date = e.target.value; fillRates(rc); } })),
      p.order ? h('div', { class: 'row' }, h('span', {}, 'Ordre- eller fakturanummer'), h('span', { class: 'v num' }, p.order)) : null,
      p.total !== null ? h('div', { class: 'row' }, h('span', {}, 'Totalt'), h('span', { class: 'v num' }, money(p.total, p.currency))) : null,
      p.ids && p.ids.length ? h('div', { class: 'row' }, h('span', {}, 'Serienummer og IMEI'), h('span', { class: 'v num' }, p.ids.map(x => x.value).join(', '))) : null));

    const known = M.places(S.items).map(x => x.name);
    if (rc.place && !known.includes(rc.place)) known.push(rc.place);
    page.append(h('div', { class: 'f' }, h('span', { style: 'font-size:13px;font-weight:500;color:var(--ink2)' }, 'Plassering for nye eiendeler'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, known.map(pl => h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(rc.place === pl), onclick: () => { rc.place = rc.place === pl ? '' : pl; rerender(); } }, rc.place === pl ? icon('check', 14) : null, pl)))));

    const cats = [...new Set([...M.CATEGORIES.map(c => c[0]), ...S.items.map(i => i.category).filter(Boolean)])];
    page.append(h('h2', { class: 'sec' }, rc.rows.length ? (rc.rows.length === 1 ? 'Fant 1 vare' : 'Fant ' + rc.rows.length + ' varer') : 'Fant ingen varer. Legg dem inn selv nedenfor.'));
    const list = h('div', { class: 'rcrows' });
    rc.rows.forEach((row, k) => {
      const foreign = row.currency !== 'NOK';
      list.append(h('div', { class: 'box rcrow' + (row.on ? '' : ' off') },
        h('label', { class: 'rcon' }, h('input', { type: 'checkbox', checked: row.on, onchange: e => { row.on = e.target.checked; rerender(); } }), h('span', {}, row.on ? 'Tas med' : 'Hoppes over')),
        h('label', { class: 'f' }, 'Navn', h('input', { class: 'input serif', style: 'font-size:17px;font-weight:600', value: row.name, oninput: e => { row.name = e.target.value; } })),
        h('div', { class: 'two' },
          h('label', { class: 'f' }, 'Verdi (kr)', h('input', { class: 'input num', inputmode: 'decimal', value: row.value, placeholder: foreign ? curText(row.price * row.qty, row.currency) + ' i kr' : '0', oninput: e => { row.value = e.target.value; } })),
          h('label', { class: 'f' }, 'Kategori', h('input', { class: 'input', list: 'rccats', value: row.category, placeholder: 'Velg eller skriv', oninput: e => { row.category = e.target.value.trim(); } }))),
        row.serials.length || row.imeis.length ? h('p', { class: 'hint num' }, [row.serials.length ? 'Serienummer ' + row.serials.join(', ') : '', row.imeis.length ? 'IMEI ' + row.imeis.join(', ') : ''].filter(Boolean).join('. ') + '. Lagres på eiendelen.') : null,
        row.qty > 1 ? h('p', { class: 'hint' }, row.qty + ' stykk à ' + curText(row.price, row.currency) + '. Verdien gjelder alle.') : null,
        foreign ? h('p', { class: 'hint' }, row.rate
          ? curText(row.price * row.qty, row.currency) + ' omregnet med Norges Banks kurs ' + M.dateLong(row.rate.date) + ': ' + String(Math.round(row.rate.rate * 10000) / 10000).replace('.', ',') + ' kr per ' + row.rate.cur + '. Rett gjerne til beløpet på kontoutskriften.'
          : rc.rateMsg || 'Kvitteringen er i ' + row.currency + '. Skriv inn hva det kostet i kroner, for eksempel fra kontoutskriften.') : null,
        row.paid !== null && Math.abs(row.paid - row.price * row.qty) > 0.005 ? h('p', { class: 'hint' }, 'Betalt ' + money(row.paid, row.currency) + (row.discount ? ' etter «' + row.discount + '»' : '') + '. Verdien er listeprisen, og det du betalte lagres for seg.') : null,
        row.match ? h('div', { class: 'seg rcmatch', role: 'radiogroup', 'aria-label': 'Ny eller eksisterende' },
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(row.useMatch), 'aria-pressed': String(row.useMatch), onclick: () => { row.useMatch = true; rerender(); } }, 'Legg kvitteringen til «' + row.match.name + '»'),
          h('button', { type: 'button', role: 'radio', 'aria-checked': String(!row.useMatch), 'aria-pressed': String(!row.useMatch), onclick: () => { row.useMatch = false; rerender(); } }, 'Ny eiendel')) : null));
    });
    list.append(h('datalist', { id: 'rccats' }, cats.map(c => h('option', { value: c }))));
    page.append(list, h('div', {}, h('button', { class: 'btn small', onclick: () => { rc.rows.push({ on: true, name: '', qty: 1, currency: 'NOK', price: null, value: '', category: '', match: null, useMatch: false, serials: [], imeis: [] }); rerender(); } }, icon('plus', 16), 'Legg til en linje')));

    const n = rc.rows.filter(r => r.on && r.name.trim()).length;
    const err = h('p', { class: 'err', role: 'alert' });
    const saveBtn = h('button', { class: 'btn primary', disabled: !n || rc.saving, onclick: () => saveReceipt(err, saveBtn) }, n === 1 ? 'Legg inn 1 eiendel' : 'Legg inn ' + n + ' eiendeler');
    page.append(h('div', { class: 'rcsave' }, saveBtn, err));
    page.append(h('details', { class: 'rctext' }, h('summary', {}, p.how === 'ocr' ? 'Teksten som ble gjenkjent' : 'Teksten i PDF-en'), h('pre', {}, p.text)));
    return page;
  }

  /** A file in the vault with exactly these bytes, so a receipt read twice is kept once. */
  async function sameFileInVault(blob) {
    const want = new Uint8Array(await blob.arrayBuffer());
    for (const f of S.files) {
      if (f.s !== want.length || /\.md$/i.test(f.p)) continue;
      try {
        const got = new Uint8Array(await (await S.store.readBlob(f.p)).arrayBuffer());
        if (got.length === want.length && got.every((v, i) => v === want[i])) return f.p;
      } catch (_) { /* unreadable: not the same */ }
    }
    return null;
  }

  async function saveReceipt(err, btn) {
    const rc = S.rc;
    const rows = rc.rows.filter(r => r.on && r.name.trim());
    for (const r of rows) if (r.value.trim() !== '' && M.num(r.value) === null) { err.textContent = 'Verdien for «' + r.name + '» må være et tall.'; return; }
    rc.saving = true; btn.disabled = true; btn.textContent = 'Lagrer …';
    try {
      const taken = new Set(S.files.map(f => f.p));
      const ext = M.ext(rc.name) || (/pdf/.test(rc.blob.type) ? 'pdf' : 'jpg');
      const names = rows.map(r => M.safeName(r.useMatch && r.match ? r.match.name : r.name));
      const p = rc.parsed;
      const base = names.length <= 2 && names.join(' og ').length < 110 ? 'Kvittering for ' + names.join(' og ') : 'Kvittering ' + [p.store, rc.date].filter(Boolean).join(' ') || 'Kvittering';
      let file = rc.savedPath || await sameFileInVault(rc.blob);
      if (!file) {
        // one thing: the receipt goes in its folder; several share it, so it lies with the other shared files
        const only = rows.length === 1 ? rows[0] : null, old = only && only.useMatch && only.match ? only.match : null;
        const dir = !only ? S.filesDir : old ? M.ownFolder(old.path) || S.filesDir : M.dirname(M.newNote(S.itemsDir, M.safeName(only.name), taken));
        file = M.newFile(dir, M.safeName(base) + '.' + ext, taken);
        await S.store.writeBlob(file, rc.blob); taken.add(file); rc.savedPath = file;
      }
      const link = M.basename(file);
      const about = [p.store ? 'Kjøpt hos ' + p.store : '', p.order ? 'ordre ' + p.order : ''].filter(Boolean).join(', ');
      let first = null;
      for (const r of rows) {
        const value = r.value.trim() === '' ? null : M.num(r.value);
        if (r.useMatch && r.match) {
          const it = r.match;
          const receipts = it.receipts.map(x => x.path ? M.basename(x.path) : x.link);
          if (!receipts.includes(link)) receipts.push(link);
          const merged = { date: it.date || rc.date || null, category: it.category || r.category, how: it.how };
          const text = M.noteText(it, { places: it.places, images: it.images.map(x => x.path ? M.basename(x.path) : x.link), value: it.value !== null ? it.value : value,
            date: merged.date, receipts, body: it.body, category: merged.category, warranty: it.warranty || M.autoWarranty(merged, longCats()) || null, barcode: it.barcode,
            serials: [...new Set([...it.serials, ...r.serials])], imeis: [...new Set([...it.imeis, ...r.imeis])] });
          await S.store.writeText(it.path, text);
          first = first || it.path;
          continue;
        }
        const name = M.safeName(r.name);
        const path = M.newNote(S.itemsDir, name, taken);
        await openBases(S.itemsDir);
        taken.add(path);
        const foreign = r.currency && r.currency !== 'NOK' && r.price !== null;
        const listed = r.price !== null ? r.price * r.qty : null;
        const converted = foreign && r.rate && r.value === r.suggested;
        // what was paid, when a discount made it differ from the list price; in kroner, converted like the value
        const differs = r.paid !== null && listed !== null && Math.abs(r.paid - listed) > 0.005;
        const paid = !differs ? null : !foreign ? r.paid : r.rate ? Math.round(r.paid * r.rate.rate) : null;
        const body = [about ? about + '.' : '', r.qty > 1 ? 'Antall: ' + r.qty + '.' : '',
          foreign ? 'Pris på kvitteringen: ' + curText(listed, r.currency) + '.' + (converted ? ' Verdien er omregnet med Norges Banks kurs ' + M.dateLong(r.rate.date) + ' (' + String(Math.round(r.rate.rate * 10000) / 10000).replace('.', ',') + ' kr per ' + r.rate.cur + ').' : '') : '',
          differs ? 'Betalt ' + money(r.paid, r.currency) + (r.discount ? ' etter «' + r.discount + '»' : '') + '. Verdien er listeprisen.' : ''].filter(Boolean).join(' ');
        const text = M.noteText(null, { places: rc.place ? [rc.place] : [], images: [], value, date: rc.date || null, receipts: [link], body: body ? body + '\n' : '', category: r.category,
          warranty: M.autoWarranty({ date: rc.date || null, category: r.category }, longCats()), barcode: '', serials: r.serials || [], imeis: r.imeis || [],
          paid, origPrice: foreign ? curText(listed, r.currency) : '' });
        await S.store.writeText(path, text);
        first = first || path;
      }
      // An item being made or edited that had this file attached now points to the saved copy.
      if (S.draft) S.draft.receipts = S.draft.receipts.map(x => x.blob === rc.blob ? { link, path: file } : x);
      const to = rc.back;
      S.rc = null;
      await load();
      toast(rows.length === 1 ? 'La inn 1 eiendel' : 'La inn ' + rows.length + ' eiendeler');
      if (S.rcCount) S.rcCount.saved += rows.length;
      if (nextReceipt()) return;
      if (S.rcCount && S.rcCount.of > 1) { const c = S.rcCount; S.rcCount = null; toast('Ferdig med ' + c.of + ' kvitteringer, ' + c.saved + (c.saved === 1 ? ' eiendel' : ' eiendeler') + ' lagt inn'); go(''); return; }
      S.rcCount = null;
      if (to) location.hash = to; else if (rows.length === 1 && first) go('i', first); else go('');
    } catch (e) {
      rc.saving = false; btn.disabled = false; btn.textContent = 'Prøv igjen'; err.textContent = e.message || String(e);
    }
  }

  /** In the item form: reads a newly attached receipt and fills what is still empty. */
  /**
   * In the item form: reads a receipt (newly attached, or one already in the vault), fills what is still
   * empty, and offers what the receipt says where a field already has something else.
   */
  async function readIntoDraft(D, entry, rerender) {
    if (entry.blob && !isReceiptFile(entry.blob)) return;
    D.rcMsg = 'Leser kvitteringen …'; D.rc = null; D.rcSuggest = []; D.rcReading = entry.path || entry.name; rerender();
    try {
      const blob = entry.blob || await S.store.readBlob(entry.path);
      const name = entry.name || M.basename(entry.path);
      const p = await readReceipt(blob, name, t => { D.rcMsg = t; rerender(); });
      D.rc = { parsed: p, blob, name, used: null };
      let k = p.items.length === 1 ? 0 : null;
      if (k === null && p.items.length > 1 && D.name.trim()) {
        const m = RC.matchItem(D.name, p.items.map((x, i) => ({ name: x.name, i })), 0.4);
        if (m) k = m.item.i;
      }
      if (k !== null) useLine(D, p, k, false);
      else if (p.items.length > 1) D.rcMsg = '';
      else {
        const got = [];
        if (!D.date && p.date) { D.date = p.date; got.push('kjøpsdato'); }
        D.rcSuggest = noteSuggestion(D, p);
        D.rcMsg = 'Fant ingen varer på kvitteringen' + (got.length ? ', men fylte inn ' + listText(got) + '.' : '.');
      }
    } catch (e) { D.rcMsg = e.message || String(e); }
    D.rcReading = null;
    rerender();
  }
  const listText = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' og ' + a[a.length - 1];

  /** Fills the empty fields from one line of the receipt (all of them when force), and lists the rest as offers. */
  function useLine(D, p, k, force) {
    const got = fillDraft(D, p, k, force);
    D.rcSuggest = differences(D, p, k).concat(noteSuggestion(D, p));
    D.rcMsg = got.length ? 'Fylte inn ' + listText(got) + ' fra kvitteringen.'
      : D.rcSuggest.length ? 'Kvitteringen er lest. Forslag:' : 'Kvitteringen er lest. Alt den sier, står allerede her.';
    if (got.length && D.rcSuggest.length) D.rcMsg += ' Forslag:';
  }
  function fillDraft(D, p, k, force) {
    const x = p.items[k], row = receiptRow(p, x), got = [];
    if (force || !D.name.trim()) { D.name = row.name; got.push('navn'); }
    if (row.value && (force || !D.value.trim())) { D.value = row.value; got.push('verdi'); }
    if (p.date && !D.date) { D.date = p.date; got.push('kjøpsdato'); }
    if (row.category && (force || !D.category)) { D.category = row.category; got.push('kategori'); }
    if (row.serials.length && (force || !D.serials.trim())) { D.serials = row.serials.join(', '); got.push('serienummer'); }
    if (row.imeis.length && (force || !D.imeis.trim())) { D.imeis = row.imeis.join(', '); got.push('IMEI'); }
    if (D.rc) D.rc.used = k;
    return got;
  }
  /** Where the receipt and a filled-in field disagree: [{ text, apply }]. */
  function differences(D, p, k) {
    const x = p.items[k], row = receiptRow(p, x), out = [];
    const v = D.value.trim() === '' ? null : M.num(D.value);
    if (row.value && v !== null && Math.abs(M.num(row.value) - v) > 0.5) out.push({ text: 'Verdi ' + M.kr(M.num(row.value), { decimals: !Number.isInteger(M.num(row.value)) }) + ' (nå ' + M.kr(v) + ')', apply: () => { D.value = row.value; } });
    if (p.date && D.date && p.date !== D.date) out.push({ text: 'Kjøpsdato ' + M.dateShort(p.date) + ' (nå ' + M.dateShort(D.date) + ')', apply: () => { D.date = p.date; } });
    for (const [key, name] of [['serials', 'Serienummer'], ['imeis', 'IMEI']]) {
      const have = M.splitCodes(D[key]), more = row[key].filter(x => !have.includes(x));
      if (have.length && more.length) out.push({ text: name + ' ' + more.join(', ') + ' (nå ' + have.join(', ') + ')', apply: () => { D[key] = have.concat(more).join(', '); } });
    }
    return out;
  }
  /** The store and the order number in the notes, when they are not there yet. */
  function noteSuggestion(D, p) {
    const line = [p.store ? 'Kjøpt hos ' + p.store : '', p.order ? 'ordre ' + p.order : ''].filter(Boolean).join(', ');
    if (!line || (p.order && D.body.includes(p.order)) || (!p.order && D.body.includes(p.store))) return [];
    return [{ text: 'Notat: «' + line + '.»', apply: () => { D.body = (D.body.trim() ? D.body.replace(/\s*$/, '\n\n') : '') + line + '.\n'; } }];
  }

  /** What the form shows about the receipt it read: a message, offers, and a choice when it lists several things. */
  function draftReceiptNote(D, rerender) {
    const box = h('div', { class: 'rcnote', role: 'status' });
    if (D.rcMsg) box.append(h('p', { class: 'hint' }, D.rcMsg));
    if (D.rcSuggest && D.rcSuggest.length) {
      for (const sg of D.rcSuggest) box.append(h('div', { class: 'rcsug' }, h('span', {}, sg.text),
        h('button', { type: 'button', class: 'btn small', onclick: () => { sg.apply(); D.rcSuggest = D.rcSuggest.filter(x => x !== sg); rerender(); } }, 'Bruk')));
      if (D.rcSuggest.length > 1) box.append(h('div', {}, h('button', { type: 'button', class: 'linkbtn', onclick: () => { for (const sg of D.rcSuggest) sg.apply(); D.rcSuggest = []; rerender(); } }, 'Bruk alle')));
    }
    const p = D.rc && D.rc.parsed;
    if (p && p.items.length > 1) {
      box.append(h('p', { class: 'hint' }, 'Kvitteringen har ' + p.items.length + ' varer. ' + (D.rc.used === null ? 'Hvilken er denne eiendelen?' : 'Denne eiendelen er merket.')));
      p.items.forEach((x, k) => box.append(h('button', { type: 'button', class: 'pickline', 'aria-pressed': String(D.rc.used === k), onclick: () => { useLine(D, p, k, !D.path); rerender(); } },
        h('span', {}, M.safeName(x.name)), h('span', { class: 'num' }, money(x.price, x.currency)))));
      box.append(h('button', { type: 'button', class: 'linkbtn', onclick: () => {
        startReceipt(D.rc.blob, D.rc.name, p, { back: location.hash, skip: D.rc.used === null ? undefined : D.rc.used });
        go('kvittering');
      } }, D.rc.used === null ? 'Legg inn alle som egne eiendeler' : 'Legg inn de andre som egne eiendeler'));
    }
    return box.childNodes.length ? box : null;
  }

  // ------------------------------------------------------------------ export

  function exportPage() {
    const E = S.exportOpts || (S.exportOpts = { format: 'html', scope: 'all', files: true });
    const page = h('div', { class: 'page' });
    const progress = h('p', { class: 'progress', role: 'status' });
    page.append(h('h1', { class: 't' }, 'Eksport'));
    page.append(h('figure', { class: 'box coverprev', style: 'margin:0' }, crest(56), S.settings.owner ? h('span', { class: 'owner' }, S.settings.owner) : null, h('span', { class: 'ttl' }, S.settings.name || 'Inventarium'),
      h('span', { class: 'when' }, 'eksportert ' + M.stamp(new Date())), h('span', { class: 'soft', style: 'font-size:13px' }, selected().length + ' eiendeler, samlet verdi ' + M.kr(M.total(M.counted(selected(), [], S.items)))),
      h('figcaption', { class: 'soft', style: 'margin-top:8px;font-size:12px' }, 'Forside i eksporten. ', h('a', { href: '#/innstillinger' }, 'Endre navn og logo'))));
    const opt = (val, title, text) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'fmt', checked: E.format === val, onchange: () => { E.format = val; render(); } }), h('span', {}, h('b', {}, title), text));
    page.append(h('fieldset', { style: 'margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:8px' },
      h('legend', { class: 'sec', style: 'margin:0 0 8px;font-size:13px;font-weight:600;color:var(--soft)' }, 'Format'),
      opt('html', 'Interaktiv nettside (.html)', 'Én fil med søk, filter og kvitteringer. Virker uten nett.'),
      opt('zip', 'Obsidian-hvelv (.zip)', 'Notater, vedlegg og Inventarium.base, klare for Obsidian.'),
      opt('report', 'Forsikringsrapport (PDF)', 'Oversikt med kjøpesum og anslått verdi i dag, og en side per eiendel med bilder og kvitteringer. Velg «Lagre som PDF» i utskriftsvinduet.'),
      opt('claim', 'Skademelding (PDF)', 'For tyveri, innbrudd, brann eller vannskade: hva som skjedde, og en side per eiendel med kvittering, serienummer og IMEI. Velg eiendelene nedenfor.'),
      opt('labels', 'QR-etiketter (utskrift)', 'Ark med 3 × 8 etiketter på 70 × 37 mm. Skann en etikett i appen for å åpne eiendelen.')));
    const scopes = [['all', 'Alle eiendeler (' + S.items.length + ')']].concat(M.places(S.items).map(p => ['place:' + p.name, p.name + ' (' + p.count + ')']))
      .concat(S.items.some(i => i.carry) ? [['carry', 'Følger med meg (' + S.items.filter(i => i.carry).length + ')']] : []);
    if (E.format !== 'claim') page.append(h('div', { class: 'box' },
      h('label', { class: 'row' }, h('span', {}, 'Utvalg'), h('select', { style: 'border:0;background:transparent;color:var(--soft);font-size:14px;max-width:60%', onchange: e => { E.scope = e.target.value; render(); } }, scopes.map(([v, t]) => h('option', { value: v, selected: E.scope === v }, t)))),
      h('label', { class: 'row' }, h('span', {}, 'Ta med kvitteringer og bilder'), h('input', { type: 'checkbox', checked: E.files, style: 'width:20px;height:20px;accent-color:var(--gules)', onchange: e => { E.files = e.target.checked; } }))));
    if (E.format === 'claim') page.append(claimForm());
    else if (E.format !== 'labels') { const bc = bookChooser(); if (bc) page.append(bc); }
    const btn = h('button', { class: 'btn primary', style: 'height:50px;border-radius:25px', onclick: async () => {
      btn.disabled = true; progress.textContent = 'Lager eksport …';
      if (E.format === 'claim') {
        try {
          const C = S.claim, items = claimItems();
          if (!items.length) { progress.textContent = 'Velg minst én eiendel.'; btn.disabled = false; return; }
          S.settings.insurer = C.insurer; S.settings.policy = C.policy; await saveSettings();
          const doc = await R.insuranceHtml({ store: S.store, items, bookGroups: [], settings: S.settings, logoBlob: await logoBlob(), rates: S.settings.rates, claim: C,
            renderBody: it => bodyForPrint(it), onProgress: (a, b) => { progress.textContent = 'Henter bilder og kvitteringer: ' + a + ' av ' + b; } });
          progress.textContent = 'Åpner utskrift …';
          await printDoc(doc);
          progress.textContent = 'Velg «Lagre som PDF» som skriver, og legg PDF-en ved skademeldingen hos forsikringsselskapet.';
        } catch (e) { progress.textContent = 'Feil: ' + (e.message || e); }
        btn.disabled = false;
        return;
      }
      if (E.format === 'report' || E.format === 'labels') {
        try {
          const items = selected();
          const doc = E.format === 'report'
            ? await R.insuranceHtml({ store: S.store, items, bookGroups: bookGroups(items), settings: S.settings, logoBlob: await logoBlob(), rates: S.settings.rates, renderBody: it => E.files ? bodyForPrint(it) : exportBody(it.notes), onProgress: (a, b) => { progress.textContent = 'Henter bilder og kvitteringer: ' + a + ' av ' + b; } })
            : await R.labelsHtml({ items, settings: S.settings });
          progress.textContent = 'Åpner utskrift …';
          await printDoc(doc);
          progress.textContent = E.format === 'report' ? 'Velg «Lagre som PDF» som skriver for å få en PDF-fil.' : 'Etikettene er sendt til utskrift.';
        } catch (e) { progress.textContent = 'Feil: ' + (e.message || e); }
        btn.disabled = false;
        return;
      }
      try {
        const items = selected();
        const logo = await logoBlob();
        const res = E.format === 'html'
          ? await X.html({ store: S.store, items, bookGroups: bookGroups(items), settings: S.settings, logoBlob: logo, includeFiles: E.files, renderBody: md => exportBody(md), onProgress: (a, b) => { progress.textContent = 'Henter bilder og kvitteringer: ' + a + ' av ' + b; } })
          : await X.obsidian({ store: S.store, items, books: bookGroups(items).flatMap(g => g.books), booksDir: S.booksDir, allPaths: S.files.map(f => f.p), settings: S.settings, logoBlob: logo, logoPath: logoPathFor(), filesDir: S.filesDir, includeFiles: E.files, embedsOf: embedsOf });
        progress.textContent = 'Lagrer ' + res.name + ' …';
        const r = await S.store.save(res.name, E.format === 'html' ? 'text/html' : 'application/zip', res.blob);
        progress.textContent = r && r.ok ? 'Eksportert: ' + res.name : 'Eksporten ble ikke lagret.';
      } catch (e) { progress.textContent = 'Feil: ' + (e.message || e); }
      btn.disabled = false;
    } }, ({ html: 'Eksporter nettside', zip: 'Eksporter for Obsidian', report: 'Lag forsikringsrapport', claim: 'Lag skademelding', labels: 'Skriv ut QR-etiketter' })[E.format]);
    page.append(btn, progress);
    return page;
  }

  /** The claim being written: what happened, and which things (paths). Policy and insurer are remembered. */
  function claimState() {
    return S.claim || (S.claim = { kind: 'Tyveri', date: '', place: '', police: false, policeRef: '', insurer: S.settings.insurer || (L.POLICIES[(S.settings.insurance || {}).policy] ? L.INSURER : ''), policy: S.settings.policy || '', claimRef: '', text: '', picked: [], q: '' });
  }
  /** The picked things, with the parts of a picked collection. */
  function claimItems() {
    const C = claimState(), out = new Set();
    for (const p of C.picked) { const it = S.byPath.get(p); if (!it) continue; out.add(it); for (const x of partsOf(it)) out.add(x); }
    return [...out];
  }
  /** On the export page: what happened, and a searchable list of things to tick. */
  function claimForm() {
    const C = claimState();
    const field = (label, key, attrs) => h('label', { class: 'f' }, label, h('input', Object.assign({ class: 'input', value: C[key], oninput: e => { C[key] = e.target.value; } }, attrs || {})));
    const kinds = ['Tyveri', 'Innbrudd', 'Brann', 'Vannskade', 'Skade ved uhell', 'Tap'];
    const box = h('section', { style: 'display:flex;flex-direction:column;gap:12px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Hva skjedde'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, kinds.map(k => h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(C.kind === k), onclick: () => { C.kind = k; render(); } }, C.kind === k ? icon('check', 14) : null, k))),
      h('div', { class: 'two' }, field('Dato', 'date', { type: 'date' }), field('Sted', 'place', { placeholder: 'Adresse eller sted' })),
      h('label', { class: 'f' }, 'Beskrivelse', h('textarea', { class: 'input', rows: 4, placeholder: 'Hva skjedde, når det ble oppdaget, hvem som var der …', oninput: e => { C.text = e.target.value; } }, C.text)),
      h('label', { style: 'display:flex;gap:10px;align-items:center' }, h('input', { type: 'checkbox', checked: C.police, style: 'width:20px;height:20px;accent-color:var(--gules)', onchange: e => { C.police = e.target.checked; render(); } }), 'Anmeldt til politiet'),
      C.police ? field('Anmeldelsesnummer', 'policeRef', { class: 'input num' }) : null,
      h('div', { class: 'two' }, field('Forsikringsselskap', 'insurer'), field('Polisenummer', 'policy', { class: 'input num' })),
      field('Skadenummer (hvis du har fått et)', 'claimRef', { class: 'input num' }));
    const picked = new Set(C.picked);
    const q = C.q.trim();
    const cands = S.items.filter(i => !i.parent && (!q || M.matches(i, q) || picked.has(i.path))).sort((a, b) => Number(picked.has(b.path)) - Number(picked.has(a.path)) || a.name.localeCompare(b.name, 'nb'));
    const list = h('div', { class: 'box' }, cands.slice(0, 60).map(i => h('label', { class: 'pickrow' },
      h('input', { type: 'checkbox', checked: picked.has(i.path), style: 'width:18px;height:18px;accent-color:var(--gules)', onchange: e => { C.picked = e.target.checked ? C.picked.concat(i.path) : C.picked.filter(p => p !== i.path); render(); } }),
      thumb(i, 'thumb small'), h('span', { style: 'display:flex;flex-direction:column;min-width:0;flex:1' }, h('b', {}, i.name), h('span', { class: 'soft', style: 'font-size:12px' }, [M.kr(shownValue(i)), (i.serials.length || i.imeis.length) ? 'serienr./IMEI' : '', receiptsFor(i).some(r => r.path) ? 'kvittering' : 'uten kvittering'].filter(Boolean).join(' · '))))));
    const search = h('input', { class: 'input', type: 'search', placeholder: 'Søk etter eiendeler', value: C.q, oninput: e => { C.q = e.target.value; clearTimeout(S.claimT); S.claimT = setTimeout(() => { render(); const el = document.getElementById('claimq'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 250); } });
    search.id = 'claimq';
    const items = claimItems();
    box.append(h('h2', { class: 'sec', style: 'margin:8px 0 0' }, 'Eiendeler'), search, list,
      h('p', { class: 'hint' }, items.length ? items.length + (items.length === 1 ? ' eiendel' : ' eiendeler') + ', kjøpesum ' + M.kr(M.total(M.counted(items, [], items))) + '.' : 'Ingen valgt ennå.'));
    return box;
  }

  /**
   * The books that go with an export: for each collection in [items], the books ticked for it (all by default),
   * and, when the whole inventory is exported, the books on their own. → [{ key, name, item, books }]
   */
  function bookGroups(items) {
    const E = S.exportOpts || {};
    const sel = E.bookSel || (E.bookSel = {});
    const groups = [];
    for (const it of items) {
      const list = S.booksOf.get(it.path);
      if (!list || !list.length) continue;
      const pick = sel[it.path];
      groups.push({ key: it.path, name: it.name, item: it, all: list, books: pick ? list.filter(b => pick.includes(b.path)) : list });
    }
    const loose = S.books.filter(b => !b.collection).sort(M.BOOK_SORTS.author);
    if (loose.length && (E.scope || 'all') === 'all') {
      const pick = sel.loose;
      groups.push({ key: 'loose', name: 'Enkeltbøker', item: null, all: loose, books: pick ? loose.filter(b => pick.includes(b.path)) : loose });
    }
    return groups;
  }

  /** The "Bøker" part of the export page: per collection, take all its books, none, or pick them. */
  function bookChooser() {
    const groups = bookGroups(selected());
    if (!groups.length) return null;
    const E = S.exportOpts;
    const box = h('div', { class: 'box' });
    for (const g of groups) {
      const n = g.books.length, all = g.all.length;
      const open = E.bookOpen === g.key;
      box.append(h('div', { class: 'row', style: 'gap:10px' },
        h('label', { style: 'display:flex;align-items:center;gap:10px;flex:1;min-width:0' },
          h('input', { type: 'checkbox', checked: n > 0, style: 'width:20px;height:20px;accent-color:var(--gules);flex:none', onchange: e => { E.bookSel[g.key] = e.target.checked ? g.all.map(b => b.path) : []; render(); } }),
          h('span', { style: 'display:flex;flex-direction:column;min-width:0' }, h('span', { style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, g.name),
            h('span', { class: 'soft', style: 'font-size:13px' }, n === all ? (all === 1 ? '1 bok' : 'Alle ' + all + ' bøkene') : n === 0 ? 'Ingen bøker' : n + ' av ' + all + ' bøker'))),
        h('button', { class: 'btn small ghost', 'aria-expanded': String(open), onclick: () => { E.bookOpen = open ? null : g.key; render(); } }, open ? 'Ferdig' : 'Velg')));
      if (open) {
        const chosen = new Set(g.books.map(b => b.path));
        box.append(h('div', { class: 'bpick' },
          h('div', { style: 'display:flex;gap:8px;padding:4px 0 8px' },
            h('button', { class: 'chip', onclick: () => { E.bookSel[g.key] = g.all.map(b => b.path); render(); } }, 'Velg alle'),
            h('button', { class: 'chip', onclick: () => { E.bookSel[g.key] = []; render(); } }, 'Velg ingen')),
          g.all.map(b => h('label', { class: 'pickrow' }, h('input', { type: 'checkbox', checked: chosen.has(b.path), style: 'width:18px;height:18px;accent-color:var(--gules)', onchange: e => {
            const cur = new Set((E.bookSel[g.key] || g.all.map(x => x.path)));
            if (e.target.checked) cur.add(b.path); else cur.delete(b.path);
            E.bookSel[g.key] = g.all.map(x => x.path).filter(p => cur.has(p)); render();
          } }), bookCover(b, 'bthumb'), h('span', { style: 'display:flex;flex-direction:column;min-width:0' }, h('b', { style: 'font:600 15px var(--serif)' }, b.name), h('span', { class: 'soft', style: 'font-size:12px' }, [b.authors.join(', '), b.year].filter(Boolean).join(', ')))))));
      }
    }
    return h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Bøker i samlingene'), box,
      h('p', { class: 'hint' }, 'De valgte bøkene vises på en egen side for hver samling, som et rutenett med omslag.'));
  }

  function selected() {
    const E = S.exportOpts || { scope: 'all' };
    const list = E.scope === 'carry' ? S.items.filter(i => i.carry) : E.scope.startsWith('place:') ? S.items.filter(i => i.places.includes(E.scope.slice(6))) : S.items;
    const out = new Set(list);
    for (const i of list) for (const p of partsOf(i)) out.add(p);
    return [...out].sort(M.SORTS['value-desc']);
  }

  function exportBody(md) {
    return renderMarkdown(md, (target, isEmbed, label) => isEmbed ? null : escText(label || target));
  }

  function embedsOf(it) {
    const out = [];
    String(it.body || '').replace(/!\[\[([^\]]+)\]\]/g, (_, inner) => { const p = S.idx.resolve(inner, it.path); if (p) out.push(p); return ''; });
    return out;
  }

  /** The note's text for the printed report, without the embeds shown elsewhere. */
  function bodyForPrint(it) {
    const known = new Set([...it.images, ...it.receipts].map(x => x.link.toLowerCase()));
    return renderMarkdown(it.notes !== undefined ? it.notes : it.body, (target, isEmbed, label) => (isEmbed && known.has(target.toLowerCase())) || isEmbed ? null : escText(label || target)).replace(/<p>\s*<\/p>/g, '').trim();
  }

  /** Prints a document: Android's print dialog in the app, the browser's in a browser. Both can save a PDF. */
  async function printDoc(doc) {
    if (S.store.print) { S.store.print(doc.html, doc.name); return; }
    document.getElementById('printframe')?.remove();
    const f = h('iframe', { id: 'printframe', title: doc.title, style: 'position:fixed;right:0;bottom:0;width:0;height:0;border:0' });
    document.body.append(f);
    await new Promise(res => { f.onload = res; f.srcdoc = doc.html; });
    await f.contentDocument.fonts?.ready;
    await Promise.all([...f.contentDocument.images].map(im => im.complete ? null : new Promise(r => { im.onload = im.onerror = r; })));
    f.contentDocument.title = doc.name;
    const old = document.title; document.title = doc.name;
    f.contentWindow.focus(); f.contentWindow.print();
    setTimeout(() => { document.title = old; }, 1000);
  }

  const whenText = d => d === 0 ? 'i dag' : d === 1 ? 'i morgen' : 'om ' + d + ' dager';

  /** The scan button on the overview: a QR label opens its item; a barcode finds the item, or starts a new one. */
  async function scanToFind() {
    const r = await S.store.scan();
    if (!r || !r.ok || !r.value) { if (r && r.error) toast(r.error); return; }
    const key = M.qrPath(r.value);
    if (key !== null) {
      const it = S.byPath.get(key) || S.items.concat(S.out).find(i => i.name === key) || S.items.find(i => i.name.toLowerCase() === key.toLowerCase());
      return it ? go('i', it.path) : toast('Etiketten hører til «' + key + '», som ikke finnes i inventaret lenger.');
    }
    const hit = S.items.concat(S.out).find(i => i.barcode && i.barcode === r.value.trim());
    if (hit) return go('i', hit.path);
    if (await ask('Ingen eiendel har strekkoden ' + r.value + '. Lage en ny eiendel med den?', 'Ny eiendel')) {
      S.draft = null; S.newBarcode = r.value.trim(); go('ny');
      S.autoLookup = S.settings.lookup !== false && !!S.store.lookup;
    }
  }

  // ------------------------------------------------------------------ books

  const bookCount = n => n + (n === 1 ? ' bok' : ' bøker');
  const bookHref = p => '#/b/' + p.split('/').map(encodeURIComponent).join('/');

  function bookCover(b, cls) {
    const p = b.images.find(x => x.path);
    const box = h('span', { class: cls || 'bcover' });
    if (p) { const im = h('img', { alt: '', loading: 'lazy' }); setSrc(im, p.path); box.append(im); }
    else box.append(h('span', { class: 'btitle' }, b.name), b.authors[0] ? h('span', { class: 'bauth' }, b.authors[0]) : null);
    return box;
  }

  /** Books as a grid of covers (or as rows), each opening its own page. */
  function bookGrid(list, small) {
    const cur = route().arg;
    return h('div', { class: 'bgrid' + (small ? ' small' : '') }, list.map(b => h('a', { class: 'bcard', href: bookHref(b.path), 'aria-current': cur === b.path ? 'true' : null },
      bookCover(b), h('span', { class: 'bt' }, b.name), h('span', { class: 'ba soft' }, [b.authors.join(', '), b.year].filter(Boolean).join(', ')),
      b.read ? h('span', { class: 'bread' }, icon('check', 12), 'Lest') : null)));
  }

  function bookRows(list) {
    const cur = route().arg;
    return h('ul', { class: 'list' }, list.map(b => h('li', {}, h('a', { href: bookHref(b.path), 'aria-current': cur === b.path ? 'true' : null },
      bookCover(b, 'bthumb'),
      h('span', { class: 'nm' }, h('b', {}, b.name), h('span', {}, [b.authors.join(', '), b.year, b.collection ? null : 'Enkeltbok', b.how ? M.HOW[b.how] + (b.giver ? ' fra ' + b.giver : '') : null].filter(Boolean).join(', '))),
      b.read ? h('span', { class: 'bread' }, icon('check', 12), 'Lest') : h('span', { class: 'soft', style: 'font-size:12px' }, 'Ikke lest')))));
  }

  function booksPage(r) {
    const page = h('div', { class: 'page wide bookspage' });
    const colName = p => (S.byPath.get(p) || { name: M.stem(p) }).name;
    page.append(h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' },
      h('h1', { class: 't' }, 'Bøker'),
      h('div', { style: 'display:flex;gap:8px' },
        S.store.scan ? h('button', { class: 'btn small', onclick: () => scanBook(S.bookFilter && S.bookFilter !== 'loose' ? S.bookFilter : null) }, icon('scan', 16), 'Skann ISBN') : null,
        h('a', { class: 'btn small', href: '#/importer' }, icon('import', 16), 'Importer CSV'),
        h('a', { class: 'btn small primary', href: '#/nybok' + (S.bookFilter && S.bookFilter !== 'loose' ? '/' + S.bookFilter.split('/').map(encodeURIComponent).join('/') : '') }, icon('plus', 16), 'Ny bok'))));
    const read = S.books.filter(b => b.read).length;
    page.append(h('p', { class: 'soft', style: 'margin:-6px 0 0;font-size:13px' }, S.books.length ? bookCount(S.books.length) + ', ' + read + ' lest, ' + S.booksOf.size + (S.booksOf.size === 1 ? ' samling' : ' samlinger') : 'Ingen bøker ennå.'));
    const search = h('label', { class: 'search', style: 'flex:1 1 220px' }, icon('search', 18), h('span', { class: 'sr' }, 'Søk i bøker'),
      h('input', { type: 'search', placeholder: 'Søk etter tittel, forfatter, ISBN', value: S.bq, oninput: e => { S.bq = e.target.value; refresh(); } }));
    const sel = (cur, opts, on, label) => h('select', { class: 'select', 'aria-label': label, onchange: e => on(e.target.value) }, opts.map(([v, t]) => h('option', { value: v, selected: cur === v }, t)));
    const filterOpts = [['', 'Alle bøker'], ['loose', 'Enkeltbøker']].concat([...S.booksOf.keys()].map(p => [p, colName(p)]));
    page.append(h('div', { class: 'bfilters' }, search,
      sel(S.bookFilter || '', filterOpts, v => { S.bookFilter = v || null; render(); }, 'Utvalg'),
      sel(S.bookGroup, [['collection', 'Grupper etter samling'], ['author', 'Grupper etter forfatter'], ['read', 'Grupper etter lest'], ['none', 'Ingen gruppering']], v => { S.bookGroup = v; localStorage.setItem('inv.bookGroup', v); refresh(); }, 'Gruppering'),
      sel(S.bookSort, [['author', 'Forfatter'], ['title', 'Tittel'], ['year', 'Utgitt']], v => { S.bookSort = v; localStorage.setItem('inv.bookSort', v); refresh(); }, 'Sortering'),
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Visning' },
        h('button', { 'aria-pressed': String(S.bookView === 'grid'), onclick: () => { S.bookView = 'grid'; localStorage.setItem('inv.bookView', 'grid'); render(); } }, 'Omslag'),
        h('button', { 'aria-pressed': String(S.bookView === 'list'), onclick: () => { S.bookView = 'list'; localStorage.setItem('inv.bookView', 'list'); render(); } }, 'Liste'),
        window.Shelf ? h('button', { 'aria-pressed': String(S.bookView === 'shelf'), onclick: () => { S.bookView = 'shelf'; localStorage.setItem('inv.bookView', 'shelf'); render(); } }, 'Hylle') : null)));
    const holder = h('div', { id: 'bookholder' });
    page.append(holder);
    function refresh() {
      const list = S.books.filter(b => (!S.bookFilter || (S.bookFilter === 'loose' ? !b.collection : b.collection === S.bookFilter)) && M.bookMatches(b, S.bq)).sort(M.BOOK_SORTS[S.bookSort] || M.BOOK_SORTS.author);
      holder.innerHTML = '';
      if (!S.books.length) { holder.append(h('div', { class: 'empty' }, h('h2', {}, 'Ingen bøker ennå'), h('p', {}, 'Legg til en bok for hånd, skann ISBN-koden, eller åpne en samling og legg bøkene inn der.'))); return; }
      if (!list.length) { holder.append(h('p', { class: 'soft' }, 'Ingen bøker passer søket.')); return; }
      const groups = new Map();
      const keyOf = b => S.bookGroup === 'collection' ? (b.collection ? colName(b.collection) : 'Enkeltbøker')
        : S.bookGroup === 'author' ? (b.authors[0] || 'Ukjent forfatter') : S.bookGroup === 'read' ? (b.read ? 'Lest' : 'Ikke lest') : '';
      for (const b of list) { const k = keyOf(b); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
      const keys = [...groups.keys()].sort((a, b) => S.bookGroup === 'read' ? (a === 'Lest' ? 1 : -1) : (a === 'Enkeltbøker' || a === 'Ukjent forfatter') ? 1 : (b === 'Enkeltbøker' || b === 'Ukjent forfatter') ? -1 : a.localeCompare(b, 'nb'));
      if (S.bookView === 'shelf' && window.Shelf) {
        // the whole selection on one bookcase; each group starts at a brass bookend with its name on the shelf edge
        const order = keys.flatMap(k => groups.get(k).map(b => b.path));
        Shelf.mount(holder, keys.map(k => ({ label: k || null, books: groups.get(k) })), {
          selected: S.spread || (r.kind === 'b' || r.kind === 'be' ? r.arg : null),
          onOpen: p => openSpread(p, holder, order, true),
          meta: b => b.collection ? colName(b.collection) : 'Enkeltbok',
          skin: shelfSkin, likely: likelySkin,
        }).then(() => { if (S.spread) openSpread(S.spread, holder, order, false); }).catch(() => { holder.innerHTML = ''; for (const k of keys) holder.append(bookGrid(groups.get(k))); });
        return;
      }
      S.spread = null; S.spreadNav = null;
      for (const k of keys) {
        const g = groups.get(k);
        if (k) holder.append(h('h2', { class: 'sec bgroup' }, k, h('span', { style: 'font-weight:400' }, ', ' + bookCount(g.length) + (S.bookGroup === 'collection' || S.bookGroup === 'author' ? ', ' + g.filter(b => b.read).length + ' lest' : ''))));
        holder.append(S.bookView === 'grid' ? bookGrid(g) : bookRows(g));
      }
    }
    refresh();
    return page;
  }

  // ------------------------------------------------------------------ import a zip

  // ------------------------------------------------------------------ the 3D rooms (on the phone, Rooms.kt)

  /** On the computer without the phone the page is there too, and tells how to get to the rooms. */
  const hasRooms = () => !!S.store.rooms || S.store.kind === 'browser';
  const megabytes = n => (n / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: 0 }) + ' MB';

  function onRooms(d) {
    S.rooms = d.state === 'done' ? { errors: d.errors || [] } : { busy: 'Pakker ut ' + d.name + (d.of > 1 ? ' (' + d.at + ' av ' + d.of + ')' : ''), bytes: d.bytes || 0 };
    if (route().kind === 'rom') render();
  }

  function roomsPage() {
    const R = S.store.rooms, now = S.rooms || {};
    const page = h('div', { class: 'page wide' }, h('h1', { class: 't' }, 'Rom'));
    if (!R) return page.append(h('p', { class: 'soft', style: 'margin:0;max-width:62ch' }, 'Rommene ligger på telefonen. For å gå i dem her på datamaskinen, slå på «Åpne i nettleser» under Innstillinger i appen på telefonen, og åpne adressen som vises der.')), page;
    if (R.load && !now.loaded) {
      if (!now.loading) { S.rooms = { loading: true }; R.load().then(() => ({ loaded: true }), e => ({ loaded: true, errors: [e.message || String(e)] })).then(x => { S.rooms = x; if (route().kind === 'rom') render(); }); }
      return page.append(h('p', { class: 'soft', role: 'status', style: 'margin:0' }, 'Henter rommene fra telefonen …')), page;
    }
    if (now.busy) return page.append(h('div', { class: 'box', role: 'status', style: 'padding:16px' }, h('p', { style: 'margin:0;font:600 17px/1.3 var(--serif)' }, now.busy), h('p', { class: 'soft', style: 'margin:6px 0 0' }, now.bytes ? megabytes(now.bytes) + ' pakket ut' : 'Åpner filen'))), page;
    let st;
    try { st = R.state(); } catch (e) { st = { rooms: [], size: 0 }; page.append(h('div', { class: 'box', role: 'alert', style: 'padding:14px' }, e.message || String(e))); }
    if (now.errors && now.errors.length) page.append(h('div', { class: 'box', role: 'alert', style: 'padding:14px' }, now.errors.map(e => h('p', { style: 'margin:0' }, e))));
    const pick = (label, cls) => h('button', { class: 'btn' + cls, onclick: () => { S.rooms = null; R.pick(); } }, icon('import', 16), label);
    if (!st.rooms.length && !R.pick) return page.append(now.errors ? '' : h('p', { class: 'soft', style: 'margin:0;max-width:62ch' }, 'Det ligger ingen rom på telefonen ennå. Hent rompakken på siden Rom i appen der.')), page;
    if (!st.rooms.length) {
      page.append(h('p', { class: 'soft', style: 'margin:0;max-width:62ch' }, 'Her kan du gå rundt i gangen og 3D-rommene. Hent rompakken, én eller flere zip-filer, så legges rommene på denne telefonen. De tas ikke med i hvelvet, eksporten eller backupen, men kan åpnes på en datamaskin med «Åpne i nettleser».'), h('div', {}, pick('Hent rompakke', ' primary')));
      return page;
    }
    page.append(h('div', { class: 'rooms' }, st.rooms.map(r => h('button', { class: 'room', disabled: r.missing > 0, onclick: () => R.open(r.page) },
      r.picture ? h('img', { src: R.picture(r.picture), alt: '', loading: 'lazy' }) : h('span', { class: 'noimg' }, icon('door', 40)),
      h('span', { class: 'rt' }, h('strong', {}, r.name), h('span', { class: 'soft' }, r.missing ? 'Mangler ' + count(r.missing, 'fil', 'filer') : r.text || ''))))));
    if (!R.pick) return page.append(h('p', { class: 'hint' }, 'Gå med W A S D eller piltastene, se deg rundt ved å dra med musen, og rull for å gå nærmere. I de fleste rommene senker og hever Q og E deg. Det du endrer i rommene her, lagres i denne nettleseren.')), page;
    if (st.missing) page.append(h('p', { class: 'soft', style: 'margin:0' }, 'Pakken er ikke komplett. Hent de andre zip-filene også, i hvilken rekkefølge du vil.'));
    page.append(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, pick(st.missing ? 'Hent flere zip-filer' : 'Hent ny rompakke', st.missing ? ' primary' : ''),
      h('button', { class: 'btn ghost', onclick: async () => { if (!await ask('Rommene fjernes fra telefonen (' + megabytes(st.size) + '). De kan hentes igjen fra zip-filene.', 'Fjern rommene')) return; try { R.clear(); S.rooms = null; } catch (e) { toast(e.message || String(e)); } render(); } }, 'Fjern rommene')),
      h('p', { class: 'hint' }, 'Rommene bruker ' + megabytes(st.size) + ' og ligger bare på denne telefonen. Det du endrer i dem, lagres også bare her.'));
    return page;
  }

  const ZI = window.ZipImport;
  const KIND_NAMES = { item: 'Eiendel', book: 'Bok', note: 'Vanlig notat', files: 'Bare filer' };
  const count = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const zipVault = () => ({
    files: S.files, items: S.items.concat(S.out), books: S.books, itemsDir: S.itemsDir, booksDir: S.booksDir, filesDir: S.filesDir, use: S.use,
    readText: p => S.store.readText(p), readBytes: async p => new Uint8Array(await (await S.store.readBlob(p)).arrayBuffer()),
  });
  const rerenderZip = () => { if (route().kind === 'zip') render(); };

  /** Reads the files picked or shared, and compares them with the vault. */
  async function openZips(files) {
    const Z = S.zip = { name: files.map(f => f.name).join(', '), busy: 'Leser ' + files.map(f => f.name).join(', '), kinds: {} };
    rerenderZip();
    try {
      Z.read = await ZI.open(await Promise.all(files.map(async f => ({ name: f.name, data: await f.blob.arrayBuffer() }))), window.JSZip);
      if (Z.read.entries.some(e => /(^|\/)rompakke\.json$/.test(e.path))) throw new Error('Dette er en rompakke med 3D-rom. Den hentes på siden Rom i appen på telefonen, så rommene ikke havner i hvelvet.');
      Z.busy = 'Sammenligner med hvelvet'; if (S.zip === Z) rerenderZip();
      await load(); // notes may have been changed in Obsidian since the app read them
      await compareZip(Z);
    } catch (e) { Z.error = e.message || String(e); }
    Z.busy = null;
    if (S.zip === Z) rerenderZip();
  }
  async function compareZip(Z) {
    dropZipUrls(Z);
    Z.model = await ZI.compare(Z.read, zipVault(), { kinds: Z.kinds, name: Z.name });
  }
  /** Pictures from the zip, shown before they are in the vault. */
  function zipThumb(Z, entry) {
    Z.urls = Z.urls || new Map();
    const im = h('img', { alt: '', loading: 'lazy' });
    if (!Z.urls.has(entry)) Z.urls.set(entry, entry.bytes().then(b => URL.createObjectURL(new Blob([b], { type: M.ext(entry.path) === 'svg' ? 'image/svg+xml' : '' }))));
    Z.urls.get(entry).then(u => { im.src = u; }).catch(() => {});
    return im;
  }
  function dropZipUrls(Z) { if (Z && Z.urls) for (const p of Z.urls.values()) p.then(u => URL.revokeObjectURL(u)).catch(() => {}); if (Z) Z.urls = null; }

  /** Zips shared to the app from the files app, mail or the browser. */
  async function receiveZips(list) {
    go('zip');
    S.zip = { busy: 'Henter ' + list.map(z => z.name).join(', ') }; rerenderZip();
    try {
      const files = [];
      for (const z of list) { const r = await fetch(z.url, { cache: 'no-store' }); if (!r.ok) throw new Error('Fikk ikke hentet ' + z.name); files.push({ name: z.name, blob: await r.blob() }); }
      await openZips(files);
    } catch (e) { S.zip = { error: e.message || String(e) }; rerenderZip(); }
  }

  function zipPage() {
    const Z = S.zip || (S.zip = {});
    const page = h('div', { class: 'page impage' }, h('a', { class: 'back', href: '#/' }, icon('back'), 'Eiendeler'), h('h1', { class: 't' }, 'Importer zip'));
    if (Z.running || Z.busy) {
      page.append(h('div', { class: 'box', style: 'padding:16px;display:flex;flex-direction:column;gap:10px', role: 'status' },
        h('p', { style: 'margin:0;font:600 17px/1.3 var(--serif)' }, Z.busy || 'Importerer ' + (Z.at + 1) + ' av ' + Z.of),
        Z.running ? h('div', { class: 'impmeter' }, h('span', { style: 'width:' + Math.round(100 * Z.at / Math.max(1, Z.of)) + '%' })) : null,
        Z.running ? h('p', { class: 'soft', style: 'margin:0;font-size:13px' }, Z.msg || ' ') : null));
      return page;
    }
    if (Z.done) return page.append(zipDone(Z)), page;
    const pick = h('input', { type: 'file', multiple: true, accept: '.zip,application/zip,application/x-zip-compressed,application/octet-stream', style: 'display:none', onchange: e => {
      const files = [...e.target.files]; if (files.length) openZips(files.map(f => ({ name: f.name, blob: f })));
    } });
    if (!Z.model) page.append(h('p', { class: 'hint' }, 'Alle slags zip-filer kan brukes: en backup eller eksport herfra, en Obsidian-mappe, løse notater, eller mapper med bilder og kvitteringer. Du ser hva som er nytt og hva du har fra før, og bestemmer før noe lagres.'));
    if (Z.error) page.append(h('div', { class: 'box', role: 'alert', style: 'padding:14px' }, Z.error));
    page.append(pick, h('div', {}, h('button', { class: 'btn' + (Z.model ? '' : ' primary'), onclick: () => pick.click() }, icon('import', 16), Z.model ? 'Velg en annen fil' : 'Velg zip-fil')));
    if (!Z.model) return page;

    const mod = Z.model, all = mod.things, things = all.filter(t => t.kind !== 'files');
    const clash = things.filter(t => t.state === 'clash'), fresh = all.filter(t => t.state === 'new' || t.kind === 'files'), equal = things.filter(t => t.state === 'same');
    const files = mod.files.filter(f => f.state !== 'same');
    const parts = [fresh.length && count(fresh.length, 'ny', 'nye'), clash.length && count(clash.length, 'finnes fra før med forskjeller', 'finnes fra før med forskjeller'),
      equal.length && count(equal.length, 'er helt lik og hoppes over', 'er helt like og hoppes over')].filter(Boolean);
    page.append(h('p', { class: 'impsum' }, h('strong', {}, Z.name), ': ', parts.length ? parts.join(', ') + '.' : files.length ? count(files.length, 'fil', 'filer') + ', ingen notater.' : 'ingenting nytt å hente.'));
    if (mod.unsafe) page.append(h('p', { class: 'soft', style: 'margin:0;font-size:13px' }, count(mod.unsafe, 'fil', 'filer') + ' med ugyldig plassering er utelatt.'));

    const btn = h('button', { class: 'btn primary', onclick: () => runZip(Z) });
    const sync = () => { const n = ZI.plan(mod, zipVault()).steps.length; btn.textContent = n ? 'Importer ' + n : 'Ingenting valgt'; btn.disabled = !n; };
    page.append(h('div', { class: 'impbar' }, h('span', { style: 'flex:1' }), btn));

    if (clash.length) {
      page.append(h('h2', { class: 'sec' }, 'Finnes fra før'));
      if (clash.length > 1) page.append(h('div', { class: 'zall' }, h('span', { class: 'soft' }, 'Samme valg for alle:'),
        ZCHOICES.map(([k, label]) => h('button', { class: 'chip', onclick: () => { clash.forEach(t => { t.choice = k; }); render(); } }, label))));
      for (const t of clash) page.append(clashCard(Z, t, sync));
    }
    if (fresh.length) {
      page.append(h('h2', { class: 'sec' }, 'Nye'));
      const list = h('div', { class: 'box implist' });
      for (const t of fresh) {
        const pic = (t.files || []).find(e => M.isImage(e.path));
        list.append(h('div', { class: 'row improw znew' },
          h('label', {}, h('input', { type: 'checkbox', checked: t.choice === 'add', disabled: t.kind === 'files', 'aria-label': 'Ta med ' + t.name, onchange: e => { t.choice = e.target.checked ? 'add' : 'skip'; sync(); } }),
            h('span', { class: 'zpic' }, pic ? zipThumb(Z, pic) : icon(t.kind === 'book' ? 'book' : 'photo', 18)),
            h('span', { class: 'imt' }, h('span', { class: 'imn' }, t.name), h('span', { class: 'imm' }, [t.guessed ? null : KIND_NAMES[t.kind], t.made ? 'laget av mappen' : null, t.files && t.files.length ? count(t.files.length, 'fil', 'filer') : null].filter(Boolean).join(', ')))),
          t.guessed ? h('select', { class: 'input zkind', 'aria-label': 'Hva er ' + t.name + '?', onchange: e => rekind(Z, t, e.target.value) },
            ['item', 'book', t.made ? 'files' : 'note'].map(k => h('option', { value: k, selected: t.kind === k }, KIND_NAMES[k]))) : null));
      }
      page.append(list);
    }
    if (files.length) {
      page.append(h('h2', { class: 'sec' }, 'Andre filer'));
      const list = h('div', { class: 'box implist' });
      for (const f of files) {
        const csv = mod.csv.includes(f.entry);
        list.append(h('div', { class: 'row improw znew' },
          h('label', {}, f.state === 'new' ? h('input', { type: 'checkbox', checked: f.choice === 'add', onchange: e => { f.choice = e.target.checked ? 'add' : 'skip'; sync(); } }) : null,
            h('span', { class: 'imt' }, h('span', { class: 'imn' }, M.basename(f.entry.path)), h('span', { class: 'imm' }, f.state === 'clash' ? 'En annen fil har dette navnet' : M.dirname(f.entry.path) || 'Brukes ikke av noe notat'))),
          f.state === 'clash' ? h('select', { class: 'input zkind', 'aria-label': 'Hva skal skje med ' + M.basename(f.entry.path) + '?', onchange: e => { f.choice = e.target.value; sync(); } },
            [['mine', 'Behold min'], ['zip', 'Bruk den fra zip'], ['both', 'Behold begge']].map(([k, l]) => h('option', { value: k, selected: f.choice === k }, l))) : null,
          csv ? h('button', { class: 'btn small', onclick: () => csvFromZip(f) }, 'Les som bokliste') : null));
      }
      page.append(list);
    }
    if (equal.length) page.append(h('details', { class: 'box zsame' }, h('summary', {}, 'Helt like, hoppes over (' + equal.length + ')'), h('p', { class: 'soft' }, equal.map(t => t.name).join(', '))));
    sync();
    return page;
  }

  const ZCHOICES = [['mine', 'Behold min'], ['zip', 'Bruk den fra zip'], ['merge', 'Slå sammen'], ['both', 'Behold begge']];

  /** The user says what an untagged note is; it may then be something the vault has. Other choices are kept. */
  async function rekind(Z, t, kind) {
    Z.kinds[t.path] = kind;
    const old = new Map(Z.model.things.map(x => [x.path, x]));
    try { await compareZip(Z); } catch (e) { Z.error = e.message || String(e); }
    for (const x of Z.model.things) { const o = old.get(x.path); if (o && o.kind === x.kind && o.state === x.state && o.choice) { x.choice = o.choice; x.picks = o.picks; } }
    rerenderZip();
  }

  /** One thing that both have: what differs, side by side, and what to do with it. */
  function clashCard(Z, t, sync) {
    const card = h('section', { class: 'box zclash' }), entryOf = new Map(t.files.map(e => [e.name.toLowerCase(), e]));
    const day = d => d ? M.dateShort(d.toISOString().slice(0, 10)) : '';
    const say = { mine: 'Ingenting endres.', zip: 'Din versjon flyttes til papirkurven.', merge: 'Tomme felt fylles fra zip-filen, og bilder og historikk fra begge beholdes. Der begge har en verdi, gjelder den som er merket. Trykk for å bytte; notatteksten kan beholdes fra begge.', both: 'Den fra zip-filen legges ved siden av, med et tall i navnet.' };
    const name = h('div', { class: 'zhead' }, h('h3', {}, t.match.name),
      h('span', { class: 'soft' }, KIND_NAMES[t.kind] + ', ' + t.why + (t.name.toLowerCase() !== t.match.name.toLowerCase() ? '. I zip-filen: «' + t.name + '»' : '')));
    const show = (d, side) => {
      const v = side === 'mine' ? d.mine : d.theirs, list = M.asList(v);
      if (v === undefined || v === null || !list.length || list.every(x => String(x).trim() === '')) return h('span', { class: 'soft' }, 'Tomt');
      const names = list.map(x => M.linkTarget(x)), isLink = list.every(x => /^!?\[\[/.test(String(x)));
      if (isLink && names.every(M.isImage)) return h('span', { class: 'zpics' }, names.map(n => {
        const e = side === 'zip' && entryOf.get(M.basename(n).toLowerCase()), p = S.idx.resolve(n, t.match.path);
        if (e) return zipThumb(Z, e);
        if (!p) return h('span', { class: 'soft' }, n);
        const im = h('img', { alt: '', loading: 'lazy' }); setSrc(im, p); return im;
      }));
      if (v === true || v === false) return v ? 'Ja' : 'Nei';
      const s = isLink ? names.map(M.basename).join(', ') : d.key === M.K.value ? M.kr(Number(v)) : list.map(x => M.isoDate(x) === x ? M.dateShort(x) : String(x).replace(d.key === '@history' ? /^- / : /^$/, '')).join(d.key === '@history' ? '\n' : ', ');
      return h('span', { class: 'ztext' }, s.length > 400 ? s.slice(0, 400) + ' …' : s);
    };
    const draw = () => {
      card.replaceChildren(name, h('div', { class: 'zpick', role: 'group', 'aria-label': 'Hva skal skje med ' + t.match.name + '?' }, ZCHOICES.map(([k, label]) =>
        h('button', { class: 'chip pick', 'aria-pressed': String(t.choice === k), onclick: () => { t.choice = k; draw(); sync(); const b = [...card.querySelectorAll('.zpick button')][ZCHOICES.findIndex(c => c[0] === k)]; if (b) b.focus({ preventScroll: true }); } }, label))),
        h('p', { class: 'soft zsay' }, (t.choice === 'mine' && !t.gives && t.diff.every(d => d.kind === 'gone') ? 'Zip-filen har ikke noe du mangler. ' : '') + say[t.choice]));
      const grid = h('div', { class: 'zgrid' }, h('div', { class: 'zh' }, 'Hos deg', h('span', {}, day(t.mineDate))), h('div', { class: 'zh' }, 'I zip-filen', h('span', {}, day(t.date))));
      for (const d of t.diff) {
        grid.append(h('div', { class: 'zk' }, d.label));
        const pickable = t.choice === 'merge' && d.kind === 'conflict', chosen = t.picks[d.key] || 'mine';
        const uses = side => t.choice === 'both' ? true : t.choice === 'mine' ? side === 'mine' : t.choice === 'zip' ? side === 'zip'
          : d.kind === 'both' ? true : d.kind === 'add' ? side === 'zip' : d.kind === 'gone' ? side === 'mine' : chosen === side || chosen === 'both';
        for (const side of ['mine', 'zip']) {
          const cls = 'zv' + (uses(side) ? ' on' : '');
          grid.append(pickable ? h('button', { class: cls, 'aria-pressed': String(uses(side)), 'aria-label': d.label + (side === 'mine' ? ', hos deg' : ', i zip-filen'), onclick: () => {
            // the text can be kept from both: tapping the other one too adds it
            if (d.key === '@notes') t.picks[d.key] = chosen === 'both' ? (side === 'mine' ? 'zip' : 'mine') : chosen === side ? side : 'both'; else t.picks[d.key] = side;
            const at = [...grid.querySelectorAll('button')].findIndex(b => b === document.activeElement);
            draw(); sync(); const b = card.querySelectorAll('.zgrid button')[at]; if (b) b.focus({ preventScroll: true });
          } }, show(d, side)) : h('div', { class: cls }, show(d, side)));
        }
      }
      card.append(grid);
    };
    draw();
    return card;
  }

  async function csvFromZip(f) {
    const parsed = BookCsv.books(new TextDecoder().decode(await f.entry.bytes()));
    f.choice = 'skip';
    S.imp = { name: M.basename(f.entry.path), parsed, rows: parsed.books.map(b => { const same = BookCsv.findSame(b, S.books); return { b, same, on: !same }; }), collection: '', covers: S.settings.lookup !== false && !!S.store.lookupBook, running: false, done: null, at: 0, of: 0, msg: '' };
    go('importer');
  }

  async function runZip(Z) {
    if (Z.running) return;
    Z.running = true; Z.at = 0;
    let r = { done: [], failed: [] };
    try {
      const steps = ZI.plan(Z.model, zipVault()).steps;
      Z.of = steps.length; render();
      r = await ZI.run(steps, S.store, (n, s) => { Z.at = n; Z.msg = s.label; rerenderZip(); });
    } catch (e) { r.failed.push({ label: Z.name, error: e.message || String(e) }); }
    dropZipUrls(Z);
    await load();
    S.zip = { done: r, name: Z.name };
    render();
  }

  function zipDone(Z) {
    const { done, failed } = Z.done, n = (...c) => done.filter(s => s.kind !== 'file' && c.includes(s.choice)).length, files = done.filter(s => s.kind === 'file').length;
    const lines = [n('add') && count(n('add'), 'lagt til', 'lagt til'), n('merge') && count(n('merge'), 'slått sammen', 'slått sammen'), n('zip') && count(n('zip'), 'erstattet', 'erstattet'),
      n('both') && count(n('both'), 'lagt ved siden av', 'lagt ved siden av'), files && count(files, 'annen fil', 'andre filer')].filter(Boolean);
    const first = done.filter(s => s.kind === 'item' || s.kind === 'book');
    return h('div', { class: 'box', role: 'status', style: 'padding:16px;display:flex;flex-direction:column;gap:10px' },
      h('p', { style: 'margin:0;font:600 17px/1.3 var(--serif)' }, failed.length ? 'Importen er ferdig, men noe gikk galt' : 'Importen er ferdig'),
      lines.length ? h('p', { class: 'soft', style: 'margin:0;font-size:14px' }, lines.join(', ') + '.') : null,
      done.some(s => s.replace) ? h('p', { class: 'soft', style: 'margin:0;font-size:14px' }, 'De gamle versjonene ligger i papirkurven (.trash) i hvelvet.') : null,
      failed.map(f => h('p', { style: 'margin:0;font-size:14px;color:var(--danger)' }, f.label + ': ' + f.error)),
      first.length ? h('div', { class: 'zlinks' }, first.slice(0, 30).map(s => h('a', { href: s.kind === 'book' ? '#/b/' + s.path.split('/').map(encodeURIComponent).join('/') : itemHref(s.path) }, s.label))) : null,
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('a', { class: 'btn primary', href: '#/', onclick: () => { S.zip = null; } }, 'Til oversikten'),
        h('button', { class: 'btn', onclick: () => { S.zip = null; render(); } }, 'Importer en til')));
  }

  // ------------------------------------------------------------------ import books from CSV

  /** A book list from Libib, Goodreads, StoryGraph or a plain table → one note per book, with covers when online. */
  /** Fields an import brings along; shown on the book when they are there. */
  const BOOK_EXTRA = ['Forlag', 'Sider', 'Serie', 'Emner', 'Lagt til'];

  function importPage() {
    const I = S.imp || (S.imp = { rows: null, name: '', parsed: null, collection: '', covers: S.settings.lookup !== false && !!S.store.lookupBook, running: false, done: null, at: 0, of: 0, msg: '' });
    const page = h('div', { class: 'page impage' });
    const rerender = () => { if (route().kind === 'importer') render(); };
    page.append(h('a', { class: 'back', href: '#/boker' }, icon('back'), 'Bøker'), h('h1', { class: 't' }, 'Importer bøker'),
      h('p', { class: 'hint' }, 'Velg en CSV-fil fra Libib, Goodreads, StoryGraph eller et regneark med tittel og gjerne forfatter og ISBN. Hver bok blir sitt eget notat i Bøker-mappen, med omslag fra Open Library eller Google Books når telefonen er på nett.'));
    const pick = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values', style: 'display:none', onchange: async e => {
      const file = e.target.files[0]; if (!file) return;
      const parsed = BookCsv.books(await file.text());
      I.name = file.name; I.parsed = parsed; I.done = null;
      I.rows = parsed.books.map(b => { const same = BookCsv.findSame(b, S.books); return { b, same, on: !same }; });
      rerender();
    } });
    if (I.running || I.done) return page.append(importProgress(I)), page;
    page.append(pick, h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('button', { class: 'btn' + (I.rows ? '' : ' primary'), onclick: () => pick.click() }, icon('plus', 16), I.rows ? 'Velg en annen fil' : 'Velg CSV-fil')));
    const missing = S.books.filter(b => b.isbn && !b.images.length);
    if (!I.rows) {
      if (missing.length && S.store.lookupBook && S.settings.lookup !== false) page.append(coverCatchUp(I, missing));
      return page;
    }
    const P = I.parsed;
    if (P.error || !I.rows.length) {
      page.append(h('div', { class: 'box', style: 'padding:14px' }, h('p', { style: 'margin:0' }, P.error || 'Fant ingen bøker i ' + I.name + '.'),
        P.skipped.length ? h('p', { class: 'soft', style: 'margin:6px 0 0' }, P.skipped.length + ' rader hoppet over, for eksempel ' + P.skipped.slice(0, 3).map(s => '«' + s.title + '» (' + s.reason.toLowerCase() + ')').join(', ') + '.') : null));
      return page;
    }
    const dup = I.rows.filter(r => r.same).length;
    page.append(h('p', { class: 'impsum' }, h('strong', {}, bookCount(I.rows.length) + ' gjenkjent'), ' i ' + I.name + (P.format !== 'CSV' ? ' (' + P.format + ')' : '') + '.',
      P.skipped.length ? ' ' + P.skipped.length + ' rader er ikke bøker og hoppes over.' : '',
      dup ? ' ' + (dup === 1 ? 'Én finnes' : dup + ' finnes') + ' allerede og er ikke valgt.' : ''));
    // Options: collection and covers.
    const cols = [...new Set([...S.booksOf.keys(), ...S.items.filter(i => i.category === 'Bøker').map(i => i.path)])].filter(p => S.byPath.has(p));
    const canLookup = S.settings.lookup !== false && !!S.store.lookupBook;
    page.append(h('div', { class: 'box impopts' },
      h('label', { class: 'f' }, 'Legg bøkene i',
        h('select', { class: 'input', onchange: e => { I.collection = e.target.value; } },
          h('option', { value: '', selected: !I.collection }, 'Ingen samling, enkeltbøker'),
          cols.map(p => h('option', { value: p, selected: I.collection === p }, S.byPath.get(p).name)))),
      canLookup ? h('label', { class: 'row' }, h('span', {}, 'Hent omslag og manglende info fra nettet'), h('input', { type: 'checkbox', checked: I.covers, style: 'width:20px;height:20px;accent-color:var(--gules)', onchange: e => { I.covers = e.target.checked; } }))
        : h('p', { class: 'soft', style: 'margin:0;font-size:13px' }, 'Oppslag på nett er slått av i Innstillinger, så bøkene importeres uten omslag.')));
    const chosen = () => I.rows.filter(r => r.on).length;
    const go1 = h('button', { class: 'btn primary', onclick: () => runImport(I) }, 'Importer ' + bookCount(chosen()));
    const sync = () => { const n = chosen(); go1.textContent = 'Importer ' + bookCount(n); go1.disabled = !n; };
    const list = h('div', { class: 'box implist' });
    for (const r of I.rows) {
      const b = r.b;
      list.append(h('label', { class: 'row improw' + (r.same ? ' dup' : '') },
        h('input', { type: 'checkbox', checked: r.on, onchange: e => { r.on = e.target.checked; sync(); } }),
        h('span', { class: 'imt' }, h('span', { class: 'imn' }, b.title), h('span', { class: 'imm' }, [b.authors.join(', '), b.year].filter(Boolean).join(', ') || 'Ukjent forfatter')),
        r.same ? h('span', { class: 'flag' }, 'Finnes') : b.read ? h('span', { class: 'flag read' }, 'Lest') : null));
    }
    page.append(h('div', { class: 'impbar' },
      h('button', { class: 'btn small ghost', onclick: () => { I.rows.forEach(r => { r.on = true; }); rerender(); } }, 'Velg alle'),
      h('button', { class: 'btn small ghost', onclick: () => { I.rows.forEach(r => { r.on = false; }); rerender(); } }, 'Velg ingen'),
      h('span', { style: 'flex:1' }), go1), list);
    sync();
    return page;
  }

  function importProgress(I) {
    const wrap = h('div', { class: 'box', style: 'padding:16px;display:flex;flex-direction:column;gap:10px', role: 'status' });
    if (I.running) {
      wrap.append(h('p', { style: 'margin:0;font:600 17px/1.3 var(--serif)' }, (I.mode === 'covers' ? 'Henter omslag: ' : 'Importerer: ') + I.at + ' av ' + I.of),
        h('div', { class: 'impmeter' }, h('span', { style: 'width:' + Math.round(100 * I.at / Math.max(1, I.of)) + '%' })),
        h('p', { class: 'soft', style: 'margin:0;font-size:13px' }, I.msg || ' '));
      return wrap;
    }
    const d = I.done;
    wrap.append(h('p', { style: 'margin:0;font:600 17px/1.3 var(--serif)' }, d.title),
      ...d.lines.map(l => h('p', { class: 'soft', style: 'margin:0;font-size:14px' }, l)),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
        h('a', { class: 'btn primary', href: '#/boker', onclick: () => { S.imp = null; S.bookFilter = I.collectionUsed || null; } }, 'Vis bøkene'),
        h('button', { class: 'btn', onclick: () => { S.imp = null; render(); } }, 'Importer en fil til')));
    return wrap;
  }

  function coverCatchUp(I, missing) {
    return h('div', { class: 'box', style: 'padding:14px;margin-top:6px;display:flex;flex-direction:column;gap:8px' },
      h('p', { style: 'margin:0' }, (missing.length === 1 ? 'Én bok' : missing.length + ' bøker') + ' med ISBN mangler omslag.'),
      h('div', {}, h('button', { class: 'btn small', onclick: () => runCovers(I, missing) }, 'Hent manglende omslag')));
  }

  /** Looks books up a few at a time. The app's bridge answers one lookup at a time, so it gets one. */
  async function lookupMany(list, work, I, look = true) {
    let next = 0, offline = 0;
    const lanes = S.store.kind === 'android' ? 1 : 3;
    const state = { online: true };
    async function lane() {
      while (next < list.length) {
        const i = next++;
        let r = null;
        if (look && state.online && list[i].isbn) {
          try { r = await S.store.lookupBook(list[i].isbn); } catch (_) { r = { ok: false }; }
          if (r && r.ok === false) { if (++offline >= 3) state.online = false; } else offline = 0;
        }
        await work(list[i], r && r.found ? r : null);
        I.at++; render();
      }
    }
    await Promise.all(Array.from({ length: Math.min(lanes, list.length) }, lane));
    return state.online;
  }

  async function saveCover(dataUrl, title, dir, taken) {
    const data = await X.shrink(await (await fetch(dataUrl)).blob(), 800);
    const p = M.newFile(dir, M.safeName(title) + ' (omslag).jpg', taken);
    taken.add(p);
    await S.store.writeBlob(p, await (await fetch(data)).blob());
    return M.basename(p);
  }

  async function runImport(I) {
    const rows = I.rows.filter(r => r.on);
    if (!rows.length || I.running) return;
    const col = I.collection ? S.byPath.get(I.collection) : null;
    const taken = new Set(S.files.map(f => f.p));
    const look = I.covers && S.settings.lookup !== false && !!S.store.lookupBook;
    let covers = 0, written = 0;
    const failed = [];
    Object.assign(I, { running: true, mode: 'import', at: 0, of: rows.length, msg: '', collectionUsed: I.collection });
    render();
    const work = async (b, found) => {
      try {
        I.msg = b.title;
        // A file name cannot hold ":", so "Title: Subtitle" becomes "Title – Subtitle".
        const name = b.title.replace(/\s*:\s+/g, ' – ');
        const path = M.newNote(M.booksIn(S.booksDir, col ? col.name : null), name, taken);
        taken.add(path);
        const images = [];
        if (found && found.cover) { try { images.push(await saveCover(found.cover, name, M.dirname(path), taken)); covers++; } catch (_) {} }
        const authors = b.authors.length ? b.authors : (found ? found.authors || [] : []);
        const year = b.year || (found ? found.year || '' : '');
        const body = [b.description, b.notes ? '## Notater\n\n' + b.notes : ''].filter(Boolean).join('\n\n');
        await S.store.writeText(path, M.bookText(null, {
          authors, year, isbn: b.isbn, read: b.read, readDate: b.readDate, collection: col ? col.name : '', images,
          value: col ? null : b.value, date: col ? '' : b.bought, places: [], body: body ? body + '\n' : '',
          extra: { Forlag: b.publisher, Sider: b.pages ? Number(b.pages) : '', Serie: b.series, Emner: b.subjects, 'Lagt til': b.added },
        }));
        written++;
      } catch (e) { failed.push(b.title + ': ' + (e.message || e)); }
    };
    const list = rows.map(r => r.b);
    const online = await lookupMany(list, work, I, look);
    await load();
    I.running = false;
    I.done = { title: 'Importerte ' + bookCount(written) + (look ? ', ' + covers + ' med omslag' : '') + '.', lines: [
      col ? 'Bøkene ligger i samlingen ' + col.name + '.' : 'Bøkene ligger under Bøker, som enkeltbøker.',
      look && !online ? 'Fikk ikke kontakt med Open Library eller Google Books, så noen bøker mangler omslag. Åpne denne siden igjen når du er på nett og trykk «Hent manglende omslag».' : '',
      failed.length ? 'Kunne ikke skrive ' + failed.length + ': ' + failed.slice(0, 3).join('; ') : '',
    ].filter(Boolean) };
    render();
  }

  async function runCovers(I, missing) {
    if (I.running) return;
    const taken = new Set(S.files.map(f => f.p));
    let covers = 0, filled = 0;
    Object.assign(I, { running: true, mode: 'covers', at: 0, of: missing.length, msg: '', collectionUsed: null });
    render();
    const work = async (b, found) => {
      if (!found) return;
      try {
        I.msg = b.name;
        const images = [];
        if (found.cover) { images.push(await saveCover(found.cover, b.name, M.ownFolder(b.path) || S.filesDir, taken)); covers++; }
        const authors = b.authors.length ? b.authors : found.authors || [];
        const year = b.year || found.year || '';
        if (!images.length && authors === b.authors && year === b.year) return;
        const col = b.collection ? S.byPath.get(b.collection) : null;
        await S.store.writeText(b.path, M.bookText(b, { authors, year, isbn: b.isbn, read: b.read, readDate: b.readDate || '', collection: col ? col.name : (b.collectionLink || ''),
          images, value: b.value, date: b.date || '', places: b.places, body: b.body }));
        filled++;
      } catch (_) {}
    };
    const online = await lookupMany(missing, work, I);
    await load();
    I.running = false;
    I.done = { title: covers + ' av ' + missing.length + ' bøker fikk omslag.', lines: [
      online ? (missing.length - covers ? 'Resten finnes ikke med bilde hos Open Library eller Google Books. Du kan legge til et bilde for hånd på boken.' : '') : 'Fikk ikke kontakt med Open Library eller Google Books. Prøv igjen når du er på nett.',
    ].filter(Boolean) };
    render();
  }

  // ------------------------------------------------------------------ a book opened from the shelf

  /** The shelf stays as it is; the book comes out and opens over it: the cover on the left page, the facts on the right,
      and the description runs on over the next pages, which you turn like in a book. */
  function openSpread(path, holder, order, animate) {
    const b = S.bookByPath.get(path);
    if (!b) { S.spread = null; return; }
    if (S.spread !== path) S.spreadPage = 0;
    S.spread = path;
    if (window.Shelf) Shelf.pick(path, true);
    const old = holder.querySelector('.spread-ov');
    const ov = spreadView(b, holder, order);
    if (old) { old.replaceWith(ov); if (animate !== 'keep') { ov.classList.add('turn'); requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.remove('turn'))); } }
    else {
      holder.append(ov);
      if (animate) { ov.classList.add('wait'); setTimeout(() => ov.classList.remove('wait'), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 430); }
    }
    requestAnimationFrame(() => ov.paginate && ov.paginate());
  }

  function closeSpread() {
    S.spread = null; S.spreadNav = null; S.spreadPage = 0;
    if (window.Shelf) Shelf.pick(null);
    const ov = document.querySelector('.spread-ov');
    if (ov) { ov.classList.add('wait'); setTimeout(() => ov.remove(), 180); }
  }

  function spreadView(b, holder, order) {
    const col = b.collection ? S.byPath.get(b.collection) : null;
    const i = order.indexOf(b.path);
    const toBook = d => { const n = order[(i + d + order.length) % order.length]; if (n && n !== b.path) { S.spreadPage = d < 0 ? -1 : 0; openSpread(n, holder, order, false); } };
    const P = k => { const v = b.props[k]; return Array.isArray(v) ? v.map(String).filter(Boolean).join(', ') : (v === null || v === undefined ? '' : String(v)); };
    const facts = [['Utgitt', b.year], ['Forlag', P('Forlag')], ['Sider', P('Sider')], ['Serie', P('Serie')], ['ISBN', b.isbn], ['Emner', P('Emner')],
      ['Samling', col ? col.name : ''], ['Verdi', !b.collection && b.value !== null ? M.kr(b.value) : ''], ['Lest', b.read && b.readDate ? M.dateLong(b.readDate) : '']].filter(f => f[1]);
    const body = bodyHtml(b);
    const narrow = () => matchMedia('(max-width: 999px)').matches;

    // One flow of text, set in page-wide columns; each spread shows two of them (the first spread: the cover and column one).
    const flow = h('div', { class: 'sp-flow' },
      h('div', { class: 'sp-k' }, (col ? col.name : 'Enkeltbok') + (order.length > 1 ? ', bok ' + (i + 1) + ' av ' + order.length : '')),
      h('h2', { class: 'sp-t', id: 'sp-title' }, b.name),
      b.authors.length ? h('div', { class: 'sp-a' }, b.authors.join(', ')) : null,
      h('label', { class: 'sp-read' }, h('input', { type: 'checkbox', checked: b.read, onchange: async e => { e.target.nextSibling.textContent = e.target.checked ? 'Lest' : 'Ikke lest'; await saveBookQuick(b, { read: e.target.checked, readDate: e.target.checked ? (b.readDate || new Date().toISOString().slice(0, 10)) : '' }); } }), b.read ? 'Lest' : 'Ikke lest'),
      facts.length ? h('dl', { class: 'sp-dl' }, ...facts.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])) : null,
      b.history && b.history.length ? h('div', { class: 'sp-hist' }, h('div', { class: 'sp-k' }, 'Historikk'), historyTimeline(b)) : null,
      body ? h('div', { class: 'sp-body md', html: body }) : h('p', { class: 'sp-none' }, 'Ingen beskrivelse.'));
    const win = h('div', { class: 'sp-win' }, flow);
    const cover = h('div', { class: 'sp-coverpage' },
      h('button', { class: 'sp-coverbtn', 'aria-label': 'Vis omslaget', onclick: () => { const imgs = b.images.filter(x => x.path); if (imgs.length) openImages(imgs.map(x => x.path), 0, b.name); } }, bookCover(b, 'bcover sp-cover')),
      h('p', { class: 'sp-cap' }, [P('Forlag'), b.year].filter(Boolean).join(', ')));
    const numL = h('span', { class: 'sp-num l' }), numR = h('span', { class: 'sp-num r' }), cont = h('span', { class: 'sp-cont' }, 'Bla om');
    const book = h('article', { class: 'sp-book', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sp-title' },
      h('div', { class: 'sp-page sp-l' }), h('div', { class: 'sp-page sp-r' }), cover, win, h('span', { class: 'sp-gutter', 'aria-hidden': 'true' }), numL, numR, cont,
      h('button', { class: 'sp-x', 'aria-label': 'Legg boken tilbake', onclick: closeSpread }, icon('close', 20)));

    let cols = 1, spreads = 1, s = 0, W = 0, busy = false;
    const PAD = 52;
    function paginate() {
      if (narrow()) { flow.removeAttribute('style'); spreads = 1; s = 0; show(); return; }
      W = book.clientWidth / 2;
      Object.assign(flow.style, { width: (W - 2 * PAD) + 'px', columnWidth: (W - 2 * PAD) + 'px', columnGap: 2 * PAD + 'px' });
      cols = Math.max(1, Math.round((flow.scrollWidth + 2 * PAD) / W));
      spreads = 1 + Math.ceil((cols - 1) / 2);
      s = S.spreadPage < 0 ? spreads - 1 : Math.min(S.spreadPage || 0, spreads - 1);
      show();
    }
    function show() {
      S.spreadPage = s;
      if (!narrow()) flow.style.transform = 'translateX(' + (-(2 * s - 1) * W) + 'px)';
      cover.hidden = s !== 0;
      book.classList.toggle('first', s === 0);
      const l = 2 * s - 1, r = 2 * s;           // column numbers shown on the left and right page
      numL.textContent = s > 0 ? String(l + 1) : '';
      numR.textContent = spreads > 1 && r < cols ? String(r + 1) : '';
      cont.hidden = s >= spreads - 1;
      // the text on a hidden page cannot take focus
      flow.querySelectorAll('input,a').forEach(el => { el.tabIndex = s === 0 || narrow() ? 0 : -1; });
    }
    function turn(d) {
      const n = s + d;
      if (n < 0 || n >= spreads || busy) return false;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { s = n; show(); return true; }
      // a blank leaf swings over the gutter; the next pages are there when it lands
      busy = true;
      const leaf = h('div', { class: 'sp-leaf ' + (d > 0 ? 'fwd' : 'back') });
      book.append(leaf);
      requestAnimationFrame(() => requestAnimationFrame(() => leaf.classList.add('go')));
      setTimeout(() => { s = n; show(); }, 210);
      setTimeout(() => { leaf.remove(); busy = false; }, 440);
      return true;
    }
    const forward = () => turn(1) || toBook(1);
    const backward = () => turn(-1) || toBook(-1);
    S.spreadNav = { prev: backward, next: forward, close: closeSpread };
    // a click on the right page turns forward, on the left page back; links, buttons and the cover keep their own clicks
    book.addEventListener('click', e => {
      if (narrow() || e.target.closest('a,button,input,label')) return;
      const r = book.getBoundingClientRect();
      if (e.clientX > r.left + r.width / 2) turn(1); else turn(-1);
    });
    // a swipe sideways turns the page, and past the last page to the next book
    let sx = null;
    book.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') sx = [e.clientX, e.clientY]; });
    book.addEventListener('pointerup', e => { if (!sx) return; const dx = e.clientX - sx[0], dy = e.clientY - sx[1]; sx = null; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? forward : backward)(); });
    new ResizeObserver(() => { if (book.isConnected) paginate(); }).observe(book);
    fillImages(book);
    const edit = h('a', { class: 'sp-edit', href: '#/be/' + b.path.split('/').map(encodeURIComponent).join('/'), onclick: () => { S.spread = null; S.spreadNav = null; } }, icon('edit', 17), 'Rediger');
    const many = order.length > 1;
    const ov = h('div', { class: 'spread-ov' },
      h('div', { class: 'sp-scrim', onclick: closeSpread }),
      book,
      h('div', { class: 'sp-bar' },
        many ? h('button', { class: 'sp-nav', 'aria-label': 'Forrige bok', onclick: () => toBook(-1) }, icon('back', 20)) : null,
        edit, threeButton(b, 'sp-edit'),
        many ? h('button', { class: 'sp-nav', 'aria-label': 'Neste bok', onclick: () => toBook(1) }, h('span', { style: 'display:inline-flex;transform:scaleX(-1)' }, icon('back', 20))) : null));
    ov.paginate = paginate;
    return ov;
  }

  function bookView(b, inPanel) {
    const frag = document.createDocumentFragment();
    const col = b.collection ? S.byPath.get(b.collection) : null;
    frag.append(h('div', { class: 'topbar' },
      inPanel ? h('span', { class: 'soft', style: 'padding-left:8px;font-size:13px' }, col ? col.name : 'Enkeltbok') : h('a', { class: 'back', href: S.giftBook ? '#/' : '#/boker' }, icon('back'), S.giftBook ? 'Gaver' : 'Bøker'),
      h('div', { style: 'display:flex;gap:4px' }, h('a', { class: 'btn small ghost', href: '#/be/' + b.path.split('/').map(encodeURIComponent).join('/'), style: 'font-weight:600;color:var(--gules)' }, 'Rediger'),
        inPanel ? h('a', { class: 'iconbtn bare', href: S.giftBook ? '#/' : '#/boker', 'aria-label': 'Lukk' }, icon('close')) : null)));
    const d = h('div', { class: 'detail' });
    const imgs = b.images.filter(x => x.path);
    d.append(h('div', { class: 'bhead' }, h('button', { class: 'bbig', 'aria-label': 'Vis omslaget', onclick: () => imgs.length && openImages(imgs.map(x => x.path), 0, b.name) }, bookCover(b, 'bcover big')),
      h('div', { style: 'display:flex;flex-direction:column;gap:6px;min-width:0' }, h('h2', { class: 'name' }, b.name),
        b.authors.length ? h('div', { style: 'font:500 18px var(--serif);color:var(--ink2)' }, b.authors.join(', ')) : null,
        b.how ? h('div', {}, howBadge(b)) : null,
        threeButton(b),
        h('label', { class: 'readtoggle' }, h('input', { type: 'checkbox', checked: b.read, onchange: async e => { e.target.nextSibling.textContent = e.target.checked ? 'Lest' : 'Ikke lest'; await saveBookQuick(b, { read: e.target.checked, readDate: e.target.checked ? (b.readDate || new Date().toISOString().slice(0, 10)) : '' }); } }), b.read ? 'Lest' + (b.readDate ? ' ' + M.dateShort(b.readDate) : '') : 'Ikke lest'))));
    d.append(h('dl', { class: 'facts box' },
      h('dt', {}, 'Utgitt'), h('dd', { style: b.year ? null : 'color:var(--soft)' }, b.year || 'Ikke oppgitt'),
      h('dt', {}, 'ISBN'), h('dd', { class: 'num', style: b.isbn ? null : 'color:var(--soft)' }, b.isbn || 'Ikke oppgitt'),
      h('dt', {}, 'Samling'), h('dd', {}, col ? h('a', { href: itemHref(col.path) }, col.name) : (b.collectionLink ? b.collectionLink + ' (finnes ikke)' : 'Enkeltbok')),
      !b.collection && b.value !== null && b.how !== 'brukt' ? [h('dt', {}, 'Verdi'), h('dd', {}, M.kr(b.value))] : null,
      b.date ? [h('dt', {}, b.how === 'gave' ? 'Fikk den' : 'Anskaffet'), h('dd', {}, M.dateLong(b.date))] : null,
      acqFacts(b.collection && b.how === 'brukt' ? Object.assign({}, b, { value: null }) : b),
      ...BOOK_EXTRA.map(k => { const v = b.props[k]; const list = Array.isArray(v) ? v.map(String).filter(Boolean) : (v === null || v === undefined || v === '' ? [] : [String(v)]);
        return list.length ? [h('dt', {}, k), h('dd', {}, k === 'Lagt til' && /^\d{4}-\d\d-\d\d/.test(list[0]) ? M.dateLong(list[0].slice(0, 10)) : list.join(', '))] : null; })));
    const lp = lappCard(b); if (lp) d.append(lp);
    if (b.receipts.length) {
      const box = h('div', { class: 'box' }); for (const r of b.receipts) box.append(fileRow(r));
      d.append(h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, (b.receipts.length > 1 ? 'Kvitteringer' : 'Kvittering') + (b.how === 'brukt' ? ' for kjøpet' : '')), box));
    }
    const og = originalsSection(b); if (og) d.append(og);
    d.append(historySection(b));
    const body = bodyHtml(b);
    d.append(h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Notater'),
      body ? h('div', { class: 'md', html: body }) : h('p', { class: 'placeholder' }, 'Ingen notater ennå.')));
    frag.append(d);
    fillImages(d);
    return frag;
  }

  async function saveBookQuick(b, change) {
    const form = Object.assign({ authors: b.authors, year: b.year, isbn: b.isbn, read: b.read, readDate: b.readDate || '', collection: b.collection ? M.stem(b.collection) : b.collectionLink,
      images: b.images.map(i => i.path ? M.basename(i.path) : i.link), value: b.value, date: b.date || '', places: b.places, body: b.body }, change);
    try { await S.store.writeText(b.path, M.bookText(b, form)); await load(); render(); toast(change.read ? 'Merket som lest' : 'Lagret'); }
    catch (e) { toast(e.message || String(e)); }
  }

  /** Scans an ISBN and opens a new book with it (in [collection] when given), looked up online when that is on. */
  async function scanBook(collection) {
    const r = await S.store.scan();
    if (!r || !r.ok || !r.value) { if (r && r.error) toast(r.error); return; }
    const isbn = M.isbn13(r.value);
    if (!isbn) return toast('Koden ' + r.value + ' er ikke et ISBN-nummer.');
    const have = S.books.find(b => b.isbn === isbn || M.isbn13(b.isbn) === isbn);
    if (have && !await ask('«' + have.name + '» har allerede dette ISBN-nummeret. Legge den inn en gang til?', 'Legg til')) return go('b', have.path);
    S.draft = null; S.newIsbn = isbn; S.autoBookLookup = S.settings.lookup !== false && !!S.store.lookupBook;
    go('nybok', collection || '');
  }

  function startBookDraft(b, collectionArg) {
    return {
      title: b ? b.name : '', authors: b ? b.authors.join(', ') : '', year: b ? b.year : '', isbn: b ? b.isbn : (S.newIsbn || ''),
      read: b ? b.read : false, readDate: b ? (b.readDate || '') : '', collection: b ? (b.collection || '') : (collectionArg && S.byPath.has(collectionArg) ? collectionArg : ''),
      images: b ? b.images.map(i => ({ link: i.link, path: i.path })) : [], value: b && b.value !== null ? String(b.value).replace('.', ',') : '', date: b ? (b.date || '') : '',
      receipts: b ? b.receipts.map(r => ({ link: r.link, path: r.path })) : [], ...acqDraft(b), three: threeDraft(b),
      body: b ? b.notes : '', history: b ? b.history.map(e => Object.assign({}, e)) : [], msg: '', error: null, saving: false,
    };
  }

  /** What is wrong with a book's draft, or null when it can be saved. */
  function bookError(D) {
    if (!D.title.trim()) return 'Gi boken en tittel.';
    if (!D.collection && D.value.trim() !== '' && M.num(D.value) === null) return 'Verdien må være et tall.';
    return acqError(D) || historyError(D);
  }

  /** As storeItem, for a book. */
  async function storeBook(b, D) {
    const title = M.safeName(D.title), value = D.collection || D.value.trim() === '' ? null : M.num(D.value);
    const taken = new Set(S.files.map(f => f.p));
    const col = D.collection ? S.byPath.get(D.collection) : null;
    const home = M.booksIn(S.booksDir, col ? col.name : null);
    // New title or collection: the book's folder moves along with everything in it.
    const plan = b ? M.relocation(b, home, title, [...taken], S.use) : { path: M.newNote(home, title, taken), moves: [] };
    const path = plan.path, dir = M.dirname(path);
    const images = [];
    let n = 0;
    for (const im of D.images) {
      if (!im.blob && !im.dataUrl) { images.push(im.path ? M.basename(im.path) : im.link); continue; }
      n++;
      const data = await X.shrink(im.blob || await (await fetch(im.dataUrl)).blob(), 1600);
      const blob = await (await fetch(data)).blob();
      const p = M.newFile(dir, title + (n > 1 ? ' ' + n : '') + ' (omslag).jpg', taken);
      await S.store.writeBlob(p, blob); taken.add(p); images.push(M.basename(p));
    }
    const three = await storeThree(D, title, dir, taken);
    if (!images.length && three.sides.front) images.push(three.sides.front);   // the straightened front serves as the cover too
    const text = M.bookText(b, { authors: D.authors.split(',').map(x => x.trim()).filter(Boolean), year: D.year, isbn: D.isbn ? (M.isbn13(D.isbn) || D.isbn) : '',
      read: D.read, readDate: D.readDate, collection: col ? col.name : '', images, value, date: col ? '' : D.date, places: b ? b.places : [], body: M.joinHistory(D.body, D.history),
      receipts: col ? (b ? b.receipts.map(r => r.path ? M.basename(r.path) : r.link) : []) : await storeFiles(D.receipts, dir, taken), ...await acqForm(D, dir, taken), three });
    if (b) await relocate(plan); else await openBases(home);
    await S.store.writeText(path, text);
    await suggestionDone(D, path);
    return path;
  }

  function bookEdit(b, inPanel, collectionArg) {
    const key = b ? 'book:' + b.path : 'book:new:' + (collectionArg || '');
    if (!S.draft || S.draft.key !== key) {
      S.draft = Object.assign(startBookDraft(b, collectionArg), { key });
      S.newIsbn = null;
    }
    const D = S.draft;
    const rerender = () => { const f = document.getElementById('bookform'); if (f) f.replaceWith(form()); };
    const lookup = async () => {
      const isbn = M.isbn13(D.isbn);
      if (!isbn) { D.msg = 'Skriv inn et gyldig ISBN (10 eller 13 siffer).'; return rerender(); }
      D.msg = 'Slår opp …'; rerender();
      const r = await S.store.lookupBook(isbn);
      if (!r.ok) D.msg = r.error || 'Oppslaget feilet.';
      else if (!r.found) D.msg = 'Fant ikke ISBN-et hos Open Library eller Google Books. Fyll inn selv.';
      else {
        D.isbn = isbn;
        if (!D.title.trim()) D.title = r.title + (r.subtitle ? ': ' + r.subtitle : '');
        if (!D.authors.trim() && r.authors && r.authors.length) D.authors = r.authors.join(', ');
        if (!D.year && r.year) D.year = r.year;
        if (r.cover && !D.images.length) D.images.push({ dataUrl: r.cover, name: 'omslag.jpg' });
        D.msg = 'Hentet fra ' + r.source + (r.cover ? ', med omslag.' : '.');
      }
      rerender();
    };
    if (S.autoBookLookup && D.isbn) { S.autoBookLookup = false; setTimeout(lookup); }

    function form() {
      const f = h('form', { class: 'form', id: 'bookform', onsubmit: e => { e.preventDefault(); save(); } });
      // cover
      const tiles = h('div', { class: 'imgs' });
      D.images.forEach((im, k) => {
        const t = h('span', { class: 'imgtile bk' + (k === 0 ? ' cover' : '') });
        const x = h('img', { alt: 'Bilde ' + (k + 1) });
        if (im.dataUrl) x.src = im.dataUrl; else if (im.blob) x.src = im.url || (im.url = URL.createObjectURL(im.blob)); else if (im.path) setSrc(x, im.path);
        t.append(x);
        if (k === 0) t.append(h('span', { class: 'cv' }, 'Omslag'));
        t.append(h('button', { type: 'button', class: 'x', 'aria-label': 'Fjern bilde ' + (k + 1), onclick: () => { D.images.splice(k, 1); rerender(); } }, '×'));
        tiles.append(t);
      });
      const pick = h('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none', onchange: e => { for (const file of e.target.files) D.images.push({ blob: file, name: file.name }); rerender(); } });
      const cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: 'display:none', onchange: e => { for (const file of e.target.files) D.images.push({ blob: file, name: 'omslag.jpg' }); rerender(); } });
      tiles.append(h('button', { type: 'button', class: 'addtile bk', 'aria-label': 'Legg til omslag', onclick: () => pick.click() }, icon('plus'), 'Omslag'));
      f.append(h('section', { 'aria-label': 'Omslag', style: 'display:flex;flex-direction:column;gap:8px' }, tiles, pick, cam,
        h('div', { style: 'display:flex;gap:8px' }, h('button', { type: 'button', class: 'btn small', onclick: () => cam.click() }, icon('camera', 16), 'Ta bilde'), h('button', { type: 'button', class: 'btn small', onclick: () => pick.click() }, 'Velg fra galleriet'))));
      // ISBN
      const canLookup = S.settings.lookup !== false && S.store.lookupBook;
      f.append(h('div', { class: 'f' }, h('label', { for: 'b-isbn' }, 'ISBN'),
        h('div', { style: 'display:flex;gap:8px' }, h('input', { id: 'b-isbn', class: 'input num', inputmode: 'numeric', value: D.isbn, placeholder: '978…', oninput: e => { D.isbn = e.target.value.trim(); } }),
          S.store.scan ? h('button', { type: 'button', class: 'btn small', style: 'height:44px', onclick: async () => {
            const r = await S.store.scan();
            if (r && r.ok && r.value) { const i = M.isbn13(r.value); if (!i) { D.msg = 'Koden ' + r.value + ' er ikke et ISBN-nummer.'; return rerender(); } D.isbn = i; rerender(); if (canLookup) lookup(); }
            else if (r && r.error) toast(r.error);
          } }, icon('scan', 16), 'Skann') : null,
          canLookup ? h('button', { type: 'button', class: 'btn small ghost', style: 'height:44px', onclick: lookup }, 'Slå opp') : null),
        D.msg ? h('p', { class: 'hint', role: 'status' }, D.msg) : null));
      f.append(h('label', { class: 'f' }, 'Tittel', h('input', { class: 'input serif', style: 'font-size:19px;font-weight:600', required: true, value: D.title, oninput: e => { D.title = e.target.value; } })));
      f.append(h('div', { class: 'two' },
        h('label', { class: 'f' }, 'Forfatter', h('input', { class: 'input', value: D.authors, placeholder: 'Flere skilles med komma', oninput: e => { D.authors = e.target.value; } })),
        h('label', { class: 'f' }, 'Utgitt', h('input', { class: 'input num', inputmode: 'numeric', value: D.year, placeholder: 'År', oninput: e => { D.year = e.target.value.trim(); } }))));
      const cols = [...new Set([...S.booksOf.keys(), ...S.items.filter(i => i.category === 'Bøker').map(i => i.path), ...(D.collection ? [D.collection] : [])])].filter(p => S.byPath.has(p));
      const others = S.items.filter(i => !cols.includes(i.path)).sort((a, b) => a.name.localeCompare(b.name, 'nb'));
      f.append(h('label', { class: 'f' }, 'Samling',
        h('select', { class: 'input', onchange: e => { D.collection = e.target.value; rerender(); } },
          h('option', { value: '', selected: !D.collection }, 'Ingen, enkeltbok'),
          cols.length ? h('optgroup', { label: 'Samlinger' }, cols.map(p => h('option', { value: p, selected: D.collection === p }, S.byPath.get(p).name))) : null,
          others.length ? h('optgroup', { label: 'Andre eiendeler' }, others.map(i => h('option', { value: i.path, selected: D.collection === i.path }, i.name))) : null)));
      f.append(h('div', { class: 'two' },
        h('label', { class: 'f readrow' }, h('span', {}, 'Lest'), h('input', { type: 'checkbox', checked: D.read, style: 'width:22px;height:22px;accent-color:var(--gules)', onchange: e => { D.read = e.target.checked; if (D.read && !D.readDate) D.readDate = new Date().toISOString().slice(0, 10); rerender(); } })),
        D.read ? h('label', { class: 'f' }, 'Lest dato', h('input', { class: 'input', type: 'date', value: D.readDate, oninput: e => { D.readDate = e.target.value; } })) : h('span')));
      f.append(acqChooser(D, rerender));
      if (!D.collection) {
        f.append(h('div', { class: 'two' },
          h('label', { class: 'f' }, valueLabel(D), h('input', { class: 'input num', inputmode: 'decimal', value: D.value, placeholder: 'Valgfritt', oninput: e => { D.value = e.target.value; } })),
          h('label', { class: 'f' }, D.how === 'gave' ? 'Fikk den' : 'Anskaffet', h('input', { class: 'input', type: 'date', value: D.date, oninput: e => { D.date = e.target.value; } }))));
        if (valueHint(D)) f.append(h('p', { class: 'hint', style: 'margin-top:-6px' }, valueHint(D)));
      } else f.append(h('p', { class: 'hint', style: 'margin-top:-6px' }, 'Verdien og kvitteringen for kjøpet ligger på samlingen.'));
      const af = acqFields(D); if (af) f.append(af);
      if (!D.collection) f.append(attachList(D.receipts, fieldLabel(D.how === 'brukt' ? 'Kvittering for kjøpet (Finn, Vipps, bankutskrift)' : 'Kvittering'), 'Legg til kvittering', rerender));
      if (D.how === 'brukt') f.append(attachList(D.originals, h('span', { style: 'display:flex;justify-content:space-between;gap:8px;align-items:baseline' }, fieldLabel('Original kvittering'), h('span', { class: 'hint' }, 'Fra den som kjøpte den ny')), 'Legg til original kvittering', rerender));
      f.append(lappField(D));
      f.append(threeFields(D, true, rerender));
      f.append(historyEditor(D, rerender));
      f.append(h('label', { class: 'f' }, 'Notater', h('textarea', { class: 'input', rows: 4, placeholder: 'Utgave, tilstand, tanker om boken …', oninput: e => { D.body = e.target.value; } }, D.body)));
      if (D.error) f.append(h('p', { class: 'err', role: 'alert' }, D.error));
      if (b) f.append(h('button', { type: 'button', class: 'btn danger', style: 'align-self:flex-start;height:44px', onclick: async () => {
        if (!await ask('Flytte «' + b.name + '» til papirkurven?', 'Flytt', true)) return;
        try { await S.store.trash(b.path); S.draft = null; await load(); go('boker'); toast('Flyttet til papirkurven (.trash)'); } catch (e) { toast(e.message || String(e)); }
      } }, 'Flytt til papirkurv'));
      return f;
    }

    async function save() {
      if (D.saving) return;
      const bad = bookError(D);
      if (bad) { D.error = bad; return rerender(); }
      D.saving = true; D.error = null; saveBtn.disabled = true; saveBtn.textContent = 'Lagrer …';
      try {
        const path = await storeBook(b, D);
        S.draft = null;
        await load();
        go('b', path);
        toast('Lagret');
      } catch (e) {
        D.saving = false; D.error = e.message || String(e); rerender();
        saveBtn.disabled = false; saveBtn.textContent = 'Lagre';
      }
    }

    const back = b ? bookHref(b.path) : (collectionArg && S.byPath.has(collectionArg) ? itemHref(collectionArg) : '#/boker');
    const saveBtn = h('button', { class: 'btn small primary', onclick: () => save() }, 'Lagre');
    const frag = document.createDocumentFragment();
    frag.append(h('div', { class: 'topbar', style: 'display:grid;grid-template-columns:1fr auto 1fr' },
      h('a', { class: 'btn small ghost', href: back, style: 'justify-self:start', onclick: () => { S.draft = null; } }, 'Avbryt'),
      h('h1', {}, b ? 'Rediger bok' : 'Ny bok'),
      h('span', { style: 'justify-self:end' }, saveBtn)));
    frag.append(form());
    return frag;
  }

  // ------------------------------------------------------------------ statistics

  function statsPage() {
    const rates = S.settings.rates;
    const items = M.counted(S.items, S.books);
    const page = h('div', { class: 'page wide' });
    const total = M.total(items), today = M.totalToday(items, rates);
    page.append(h('h1', { class: 't' }, 'Statistikk'), h('div', {}, h('a', { class: 'btn small', href: '#/forsikring' }, 'Er innboforsikringen stor nok?')));
    page.append(h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Kjøpt for'), h('b', { class: 'num' }, M.kr(Math.round(total)))),
      h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Anslått verdi i dag'), h('b', { class: 'num' }, M.kr(Math.round(today)))),
      h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Eiendeler'), h('b', { class: 'num' }, String(S.items.length))),
      S.books.length ? h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Bøker, lest'), h('b', { class: 'num' }, S.books.length + ', ' + S.books.filter(b => b.read).length)) : null));
    const fmt = v => M.kr(Math.round(v));
    const groups = (title, rows, note) => h('section', { class: 'statsec' }, h('h2', { class: 'sec' }, title),
      R.bars(rows.map(g => ({ name: g.name, value: g.value, sub: g.count + (g.count === 1 ? ' eiendel' : ' eiendeler') + ', i dag ' + fmt(g.today) })), fmt),
      note ? h('p', { class: 'hint' }, note) : null);
    const pts = M.timeline(items, rates);
    page.append(h('section', { class: 'statsec' }, h('h2', { class: 'sec' }, 'Verdi over tid'), R.lineChart(pts, fmt),
      h('p', { class: 'hint' }, 'Kjøpt totalt er summen av alt som var kjøpt på hver dato. Anslått verdi trekker fra verdifallet til da. ' +
        (items.filter(i => !i.date).length ? items.filter(i => !i.date).length + ' eiendeler uten anskaffelsesdato er ikke med.' : ''))));
    const cats = M.byCategory(items, rates);
    page.append(groups('Per kategori', cats, cats.some(c => c.name === 'Uten kategori') ? 'Gi eiendelene en kategori under Rediger for et riktigere verdifall.' : null));
    page.append(groups('Per plassering', M.byPlace(items, rates)));
    const yearRows = [...items.reduce((m, i) => { if (i.date) { const y = i.date.slice(0, 4); m.set(y, (m.get(y) || 0) + (i.value || 0)); } return m; }, new Map())].sort((a, b) => a[0].localeCompare(b[0]));
    if (yearRows.length) page.append(h('section', { class: 'statsec' }, h('h2', { class: 'sec' }, 'Kjøpt per år'), R.bars(yearRows.map(([y, v]) => ({ name: y, value: v })), fmt)));
    return page;
  }

  /** The logo for exports: the one chosen in the settings, or else the app's own coat of arms. */
  async function logoBlob() {
    if (S.settings.logo && S.fileMap.has(S.settings.logo)) { try { return await S.store.readBlob(S.settings.logo); } catch (_) {} }
    try { const r = await fetch('shield.svg'); return r.ok ? await r.blob() : null; } catch (_) { return null; }
  }
  const logoPathFor = () => (S.settings.logo && S.fileMap.has(S.settings.logo)) ? S.settings.logo : 'våpenskjold.svg';

  // ------------------------------------------------------------------ settings and backup

  // ------------------------------------------------------------------ one folder per thing, for what was there before

  /** Everything that still lies outside a folder of its own, and what would move. Nothing is done here. */
  function tidyPlan() {
    const files = S.files.map(f => f.p), out = [];
    for (const x of [...S.items, ...S.books]) {
      let plan, error = null;
      try { plan = M.relocation(x, M.container(x.path), x.name, files, S.use); } catch (e) { error = e.message; }
      if (error) out.push({ x, error }); else if (plan.moves.length) out.push({ x, plan });
    }
    return out.sort((a, b) => a.x.name.localeCompare(b.x.name, 'nb'));
  }
  function tidySection() {
    const list = tidyPlan(), T = S.tidy || (S.tidy = { open: false, at: 0, running: false, msg: '' });
    if (!list.length && !T.msg) return h('p', { class: 'hint' }, 'Hver ting og bok har sin egen mappe, med notatet, bildene, kvitteringen og 3D-filene. Bilder som bare 3D-visningen bruker, ligger i undermappen ' + M.THREE_DIR + '.');
    const can = list.filter(t => t.plan), nFiles = can.reduce((n, t) => n + t.plan.moves.filter(m => !/\.md$/i.test(m[0])).length, 0);
    const say = h('p', { class: 'progress', role: 'status' }, T.msg);
    const run = async () => {
      T.running = true; T.msg = ''; render();
      const failed = []; let done = 0;
      for (const t of can) {
        const st = document.getElementById('tidysay'); if (st) st.textContent = 'Flytter ' + (done + failed.length + 1) + ' av ' + can.length + ': ' + t.x.name;
        try { await relocate(t.plan); done++; } catch (e) { failed.push(t.x.name + ': ' + (e.message || e)); }
        await new Promise(r => setTimeout(r));
      }
      T.running = false; T.open = false;
      T.msg = done + (done === 1 ? ' ting' : ' ting og bøker') + ' er ryddet.' + (failed.length ? ' Kunne ikke flytte ' + failed.length + ': ' + failed.slice(0, 3).join('; ') : '');
      await load(); render();
    };
    say.id = 'tidysay';
    return h('div', { class: 'box tidy', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:10px' },
      h('b', {}, 'Rydd filene i mapper'),
      list.length ? h('span', { class: 'soft', style: 'font-size:14px' }, can.length + (can.length === 1 ? ' ting ryddes' : ' ting og bøker ryddes') + ', og ' + nFiles + (nFiles === 1 ? ' fil' : ' filer') + ' flyttes. Hver får sin egen mappe, og bilder som bare 3D-visningen bruker, legges i undermappen ' + M.THREE_DIR + '. Filer som flere deler, blir liggende. Ingenting slettes, og lenkene virker som før.') : null,
      list.length ? h('details', { open: T.open, ontoggle: e => { T.open = e.target.open; } }, h('summary', { style: 'cursor:pointer;color:var(--gules);min-height:32px' }, 'Se hva som flyttes'),
        h('ul', { style: 'margin:4px 0 0;padding-left:18px;font-size:13px;line-height:1.6;max-height:320px;overflow:auto;overflow-wrap:anywhere' }, list.map(t => h('li', {}, h('b', {}, t.x.name),
          t.error ? h('span', { class: 'warnText' }, ': ' + t.error) : [': til ' + t.plan.folder, h('div', { class: 'soft' }, t.plan.moves.map(m => m[1].slice(t.plan.folder.length + 1)).join(', '))])))) : null,
      can.length ? h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, h('button', { class: 'btn small primary', type: 'button', disabled: T.running, onclick: async () => {
        if (await ask('Rydde filene til ' + can.length + (can.length === 1 ? ' ting' : ' ting og bøker') + '? Ta gjerne en backup først.', 'Flytt')) run();
      } }, T.running ? 'Flytter …' : 'Rydd i mapper'), h('span', { class: 'hint' }, 'Ta gjerne en backup først.')) : null,
      say);
  }

  function settingsPage() {
    const page = h('div', { class: 'page' });
    page.append(h('h1', { class: 't' }, 'Innstillinger'));

    const logoInput = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: async e => {
      const file = e.target.files[0]; if (!file) return;
      const p = '.inventarium/logo.' + (M.ext(file.name) || 'png');
      await S.store.writeBlob(p, file);
      S.settings.logo = p; await saveSettings(); await load(); render(); toast('Logoen er lagret');
    } });
    const nameInput = h('input', { class: 'input', style: 'height:38px;max-width:60%;text-align:right;border-color:transparent', value: S.settings.name || 'Inventarium', 'aria-label': 'Navn på samlingen',
      onchange: async e => { S.settings.name = e.target.value.trim() || 'Inventarium'; await saveSettings(); toast('Navnet er lagret'); render(); } });
    page.append(h('h2', { class: 'sec' }, 'Samling'), h('div', { class: 'box' },
      h('div', { class: 'row', style: 'padding:12px 14px' }, crest(40), h('span', { style: 'flex:1;display:flex;flex-direction:column' }, 'Logo eller våpenskjold', h('span', { class: 'soft', style: 'font-size:13px' }, 'Vises på forsiden av eksporter')),
        h('button', { class: 'btn small', onclick: () => logoInput.click() }, 'Bytt'), logoInput),
      h('label', { class: 'row' }, h('span', {}, 'Navn'), nameInput),
      h('label', { class: 'row' }, h('span', {}, 'Eier'), h('input', { class: 'input', style: 'height:38px;max-width:60%;text-align:right;border-color:transparent', value: S.settings.owner || '', placeholder: 'Ingen', 'aria-label': 'Eier, vises over navnet',
        onchange: async e => { S.settings.owner = e.target.value.trim(); await saveSettings(); toast('Eieren er lagret'); render(); } }))));

    page.append(h('h2', { class: 'sec' }, 'Hvelv'), h('div', { class: 'box' },
      h('button', { class: 'row', onclick: pickVault }, h('span', {}, 'Mappe'), h('span', { class: 'v' }, S.store.info().vault || '', ' ', icon('next', 16))),
      h('div', { class: 'row' }, h('span', {}, 'Eiendeler lagres i'), h('span', { class: 'v' }, S.itemsDir)),
      h('div', { class: 'row' }, h('span', {}, 'Bilder, kvitteringer og 3D-filer'), h('span', { class: 'v' }, 'I tingens egen mappe')),
      h('div', { class: 'row' }, h('span', {}, 'Filer flere ting deler'), h('span', { class: 'v' }, S.filesDir))));
    page.append(tidySection());

    // depreciation rates per category, warranty warnings, barcode lookup
    const usedCats = [...new Set(S.items.map(i => i.category).filter(Boolean))];
    const rateCats = [...new Set([...usedCats, ...M.CATEGORIES.map(c => c[0])])];
    const showAll = S.showAllRates;
    const rateRows = (showAll ? rateCats : rateCats.filter(c => usedCats.includes(c))).concat(['Uten kategori']).map(c => {
      const cur = c === 'Uten kategori' ? (S.settings.rates['Uten kategori'] ?? M.FALLBACK_RATE) : M.rateOf({ category: c }, S.settings.rates);
      return h('label', { class: 'row' }, h('span', {}, c), h('span', { style: 'display:flex;align-items:center;gap:6px' },
        h('input', { class: 'input num', type: 'number', min: '0', max: '100', step: '1', value: String(cur), style: 'width:72px;height:34px;text-align:right', 'aria-label': 'Verdifall per år for ' + c,
          onchange: async e => { const v = Math.min(100, Math.max(0, Number(e.target.value) || 0)); S.settings.rates = Object.assign({}, S.settings.rates, { [c]: v }); await saveSettings(); toast('Lagret'); } }),
        h('span', { class: 'soft nowrap' }, '% i året')));
    });
    page.append(h('h2', { class: 'sec' }, 'Verdifall'), h('div', { class: 'box' }, rateRows,
      h('button', { class: 'row', onclick: () => { S.showAllRates = !showAll; render(); } }, h('span', { style: 'color:var(--gules)' }, showAll ? 'Vis bare kategoriene som er i bruk' : 'Vis alle kategorier'))));
    page.append(h('p', { class: 'hint' }, 'Anslått verdi i dag regnes ut fra kjøpesum og anskaffelsesdato med prosenten per år (avtagende), aldri under 10 % av kjøpesummen. Settes til 0 for ting som holder verdien.'));
    page.append(h('h2', { class: 'sec' }, 'Varsler og strekkoder'), h('div', { class: 'box' },
      h('label', { class: 'row' }, h('span', {}, 'Varsle før garantien går ut'), h('select', { style: 'border:0;background:transparent;color:var(--soft);font-size:14px', onchange: async e => { S.settings.warnDays = Number(e.target.value); await saveSettings(); render(); } },
        [[0, 'Aldri'], [14, '14 dager'], [30, '30 dager'], [60, '60 dager'], [90, '90 dager']].map(([v, t]) => h('option', { value: v, selected: (S.settings.warnDays ?? 60) === v }, t)))),
      h('label', { class: 'row' }, h('span', {}, 'Varsle før noe går ut på dato'), h('select', { style: 'border:0;background:transparent;color:var(--soft);font-size:14px', onchange: async e => { S.settings.bestDays = Number(e.target.value); await saveSettings(); render(); } },
        [[3, '3 dager'], [7, '7 dager'], [14, '14 dager'], [30, '30 dager'], [60, '60 dager']].map(([v, t]) => h('option', { value: v, selected: bestDays() === v }, t)))),
      h('div', { class: 'row' }, h('span', {}, 'Oppslag på nett (strekkoder, bøker, valutakurs)'),
        h('div', { class: 'seg', role: 'radiogroup' }, [[true, 'På'], [false, 'Av']].map(([v, t]) => h('button', { role: 'radio', 'aria-checked': String((S.settings.lookup !== false) === v), 'aria-pressed': String((S.settings.lookup !== false) === v), onclick: async () => { S.settings.lookup = v; await saveSettings(); render(); } }, t))))));
    const lc = longCats();
    page.append(h('h2', { class: 'sec' }, 'Reklamasjonsfrist'), h('div', { class: 'box', style: 'padding:12px 14px;display:flex;flex-direction:column;gap:10px' },
      h('span', {}, '5 år for disse kategoriene, ellers 2 år:'),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, rateCats.filter(c => !M.isConsumable({ category: c })).map(c => h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(lc.includes(c)), onclick: async () => {
        S.settings.longCats = lc.includes(c) ? lc.filter(x => x !== c) : lc.concat(c); await saveSettings(); render();
      } }, lc.includes(c) ? icon('check', 14) : null, c)))));
    page.append(h('p', { class: 'hint' }, 'En ny eiendel med kjøpsdato og tom garanti får reklamasjonsfristen som garantidato når den lagres, så du blir varslet før den går ut. Ting kjøpt brukt får ingen frist av seg selv. Eiendeler som mangler dato for garanti, finner du under «Mangler noe».'));
    page.append(h('p', { class: 'hint' }, (S.store.kind === 'android' ? 'Telefonen varsler også når garantien nærmer seg, og igjen en uke før. ' : '') +
      'Strekkodeoppslaget sender bare koden til UPCitemdb (100 oppslag om dagen, uten konto), og ellers til Open Products Facts og Open Food Facts. Dekningen er best for kjente merker innen elektronikk. For kvitteringer i utenlandsk valuta hentes Norges Banks kurs på kjøpsdatoen; bare valutaen og datoen sendes.'));

    page.append(h('h2', { class: 'sec' }, 'Backup'));
    const B = S.store.backup;
    const status = h('p', { class: 'progress', role: 'status' });
    if (B.native) {
      const c = B.config();
      const seg = (cur, opts, key) => h('div', { class: 'seg', role: 'radiogroup' }, opts.map(([v, t]) => h('button', { role: 'radio', 'aria-checked': String(cur === v), 'aria-pressed': String(cur === v), onclick: () => { B.setConfig({ [key]: v }); render(); } }, t)));
      page.append(h('div', { class: 'box' },
        h('button', { class: 'row', onclick: async () => { const r = await B.pickTarget(); if (r && r.ok) { toast('Backup lagres i ' + r.name); render(); } } }, h('span', {}, 'Lagres i'), h('span', { class: 'v' }, c.target || 'Velg mappe', ' ', icon('next', 16))),
        h('div', { class: 'row' }, h('span', {}, 'Format'), seg(c.format, [['zip', 'Zip-fil'], ['folder', 'Mappe']], 'format')),
        h('label', { class: 'row' }, h('span', {}, 'Automatisk'), h('select', { style: 'border:0;background:transparent;color:var(--soft);font-size:14px', onchange: e => { B.setConfig({ interval: e.target.value }); } },
          [['none', 'Av'], ['daily', 'Daglig'], ['weekly', 'Ukentlig']].map(([v, t]) => h('option', { value: v, selected: c.interval === v }, t)))),
        c.format === 'zip' ? h('label', { class: 'row' }, h('span', {}, 'Behold'), h('select', { style: 'border:0;background:transparent;color:var(--soft);font-size:14px', onchange: e => { B.setConfig({ keep: Number(e.target.value) }); } },
          [3, 5, 10, 20, 50].map(v => h('option', { value: v, selected: c.keep === v }, v + ' siste')))) : null));
      page.append(h('p', { class: 'hint' }, c.last ? 'Siste backup: ' + M.stamp(new Date(c.last)) + '.' : 'Ingen backup er tatt ennå.',
        c.interval !== 'none' ? ' Automatisk backup kjører bare når noe er endret.' : ''));
      page.append(h('div', { class: 'two' },
        h('button', { class: 'btn primary', disabled: !c.target, onclick: async e => { e.target.disabled = true; status.textContent = 'Tar backup …'; const r = await B.run(); status.textContent = r.ok ? 'Backup lagret: ' + r.name + ' (' + r.files + ' filer)' : 'Feil: ' + r.error; e.target.disabled = false; } }, 'Ta backup nå'),
        h('button', { class: 'btn', onclick: async () => {
          if (!await ask('Gjenopprette fra en backup? Filene i backupen skriver over filene med samme navn i hvelvet.' + (c.target ? ' Hvelvet slik det er nå lagres først som en egen backup.' : ''), 'Velg backup')) return;
          status.textContent = 'Gjenoppretter …';
          const r = await B.restore();
          if (r && r.ok) { status.textContent = 'Gjenopprettet ' + r.files + ' filer.'; await load(); render(); } else status.textContent = r && r.error ? 'Feil: ' + r.error : 'Avbrutt.';
        } }, 'Gjenopprett')), status);
    } else {
      page.append(h('p', { class: 'hint' }, 'På datamaskinen lastes backupen ned som en zip-fil med hele hvelvet.'));
      const restoreInput = h('input', { type: 'file', accept: '.zip,application/zip', style: 'display:none', onchange: async e => {
        const file = e.target.files[0]; if (!file) return;
        if (!await ask('Gjenopprette fra «' + file.name + '»? Filene i backupen skriver over filene med samme navn i hvelvet.', 'Gjenopprett')) return;
        status.textContent = 'Gjenoppretter …';
        try { const n = await X.restoreZip(S.store, file); status.textContent = 'Gjenopprettet ' + n + ' filer.'; await load(); render(); } catch (err) { status.textContent = 'Feil: ' + (err.message || err); }
      } });
      page.append(h('div', { class: 'two' },
        h('button', { class: 'btn primary', onclick: async e => {
          e.target.disabled = true;
          try { const r = await X.backupZip(S.store, (a, b) => { status.textContent = 'Pakker ' + a + ' av ' + b + ' filer …'; }); await S.store.save(r.name, 'application/zip', r.blob); localStorage.setItem('inv.lastBackup.' + (S.store.info().vault || ''), String(Date.now())); status.textContent = 'Backup lastet ned: ' + r.name; }
          catch (err) { status.textContent = 'Feil: ' + (err.message || err); }
          e.target.disabled = false;
        } }, 'Last ned backup'),
        h('button', { class: 'btn', onclick: () => restoreInput.click() }, 'Gjenopprett')), restoreInput, status);
    }
    const SH = S.store.share;
    if (SH) {
      const st = SH.state();
      page.append(h('h2', { class: 'sec' }, 'Åpne i nettleser'), h('div', { class: 'box' },
        h('div', { class: 'row' }, h('span', {}, 'Tilgjengelig på Wi-Fi'),
          h('div', { class: 'seg', role: 'radiogroup' }, [[true, 'På'], [false, 'Av']].map(([v, t]) => h('button', { role: 'radio', 'aria-checked': String(st.running === v), 'aria-pressed': String(st.running === v),
            onclick: () => { if (v !== st.running) { if (v) SH.start(); else SH.stop(); } } }, t)))),
        st.running ? h('div', { class: 'row' }, h('span', {}, 'PIN-kode'), h('span', { class: 'v', style: 'font-size:22px;letter-spacing:.12em;color:var(--ink);font-variant-numeric:tabular-nums' }, st.pin.replace(/(\d{3})(\d{3})/, '$1 $2'))) : null,
        st.running ? st.addresses.map((a, i) => h('div', { class: 'row' }, h('span', {}, i === 0 ? 'Adresse' : ''), h('span', { class: 'v', style: 'user-select:all;color:var(--ink)' }, a))) : null,
        st.browsers ? h('button', { class: 'row', onclick: async () => { if (await ask('Logge ut alle nettlesere? De må skrive inn PIN-koden på nytt.', 'Logg ut alle')) { SH.forget(); render(); } } },
          h('span', {}, 'Innloggede nettlesere'), h('span', { class: 'v' }, String(st.browsers), ' · Logg ut alle')) : null));
      page.append(h('p', { class: 'hint' }, st.error ? st.error + ' ' : '',
        st.running
          ? 'Åpne adressen i en nettleser på samme Wi-Fi, og skriv inn PIN-koden. Nettleseren husker innloggingen i 30 dager. Slås av etter en time uten bruk.'
          : 'Gjør inventaret tilgjengelig for en nettleser på samme Wi-Fi, for eksempel på datamaskinen, med PIN-kode. Ingenting går ut på internett.'));
    }
    const as = assistantSection(); if (as) page.append(as);
    if (S.store.kind === 'remote') {
      page.append(h('h2', { class: 'sec' }, 'Tilkobling'), h('div', { class: 'box' },
        h('div', { class: 'row' }, h('span', {}, 'Koblet til telefonen'), h('span', { class: 'v' }, S.store.info().vault || '')),
        h('button', { class: 'row', onclick: async () => { await S.store.logout(); location.hash = ''; location.reload(); } }, h('span', {}, 'Logg ut av denne nettleseren'), icon('next', 16))));
    }

    const U = S.store.update;
    if (U) {
      const c = U.config();
      const ust = h('p', { class: 'progress', role: 'status' });
      const st = S.update && S.update.state;
      if (st === 'downloading') ust.textContent = 'Laster ned versjon ' + S.update.version + ' …';
      else if (st === 'installing' || st === 'confirm') ust.textContent = 'Installerer versjon ' + S.update.version + ' …';
      else if (st === 'error') ust.textContent = 'Feil: ' + S.update.error;
      const yesNo = (cur, key) => h('div', { class: 'seg', role: 'radiogroup' }, [[true, 'På'], [false, 'Av']].map(([v, t]) => h('button', { role: 'radio', 'aria-checked': String(cur === v), 'aria-pressed': String(cur === v), onclick: () => { U.setConfig({ [key]: v }); render(); } }, t)));
      page.append(h('h2', { class: 'sec' }, 'Oppdateringer'), h('div', { class: 'box' },
        h('div', { class: 'row' }, h('span', {}, 'Versjon'), h('span', { class: 'v' }, c.current)),
        h('div', { class: 'row' }, h('span', {}, 'Se etter nye versjoner'), yesNo(c.auto, 'auto')),
        c.auto ? h('div', { class: 'row' }, h('span', {}, 'Installer av seg selv'), yesNo(c.install, 'install')) : null));
      page.append(h('p', { class: 'hint' },
        c.auto ? 'Appen ser etter nye versjoner på GitHub én gang om dagen når telefonen er på nett.' + (c.install ? ' Nye versjoner installeres mens appen er lukket.' : '') : 'Appen bruker ikke nettet.',
        c.last ? ' Sist sjekket ' + M.stamp(new Date(c.last)) + '.' : ''));
      const actions = h('div', { class: 'two' },
        h('button', { class: 'btn', onclick: async e => {
          e.target.disabled = true; ust.textContent = 'Ser etter oppdatering …';
          const r = await U.check();
          if (!r.ok) ust.textContent = 'Feil: ' + r.error;
          else if (r.state === 'available') { ust.textContent = 'Versjon ' + r.version + ' er tilgjengelig.'; render(); return; }
          else ust.textContent = 'Du har nyeste versjon.';
          e.target.disabled = false;
        } }, 'Se etter oppdatering'),
        c.available ? h('button', { class: 'btn primary', onclick: () => installUpdate() }, 'Installer ' + c.available) : null);
      page.append(actions, ust);
    }

    const info = S.store.info();
    page.append(h('p', { class: 'hint', style: 'margin-top:12px' }, 'Inventarium' + (info.version ? ' ' + info.version : '') + '. Slettede eiendeler ligger i mappen .trash i hvelvet.'));
    return page;
  }

  // ------------------------------------------------------------------ start

  /**
   * The 3D views and the corner picker fill the screen and use pinching themselves. A page zoomed in when one opens would
   * show only a corner of it, so while one is open the page's zoom is set back and held at 1. Pictures and PDFs can still be zoomed.
   */
  function holdZoom() {
    const meta = document.querySelector('meta[name=viewport]'), free = meta.content, held = free + ', maximum-scale=1, user-scalable=no';
    new MutationObserver(() => {
      const want = document.querySelector('.overlay.v3,.overlay.g3,.overlay.st') ? held : free;
      if (meta.content !== want) meta.content = want;
    }).observe(document.body, { childList: true });
  }

  async function start() {
    holdZoom();
    let remote = null;
    if (window.__invTestFiles) S.store = window.Stores.MemoryStore(window.__invTestFiles);
    else if (window.InvNative) S.store = window.Stores.AndroidStore();
    else if ((remote = await window.Stores.probeRemote())) S.store = window.Stores.RemoteStore(remote);
    else S.store = window.Stores.BrowserStore();
    window.inv.state = S;
    if (S.store.kind === 'browser') {
      const r = await S.store.restore(false).catch(() => false);
      if (typeof r === 'string') S.reopen = r;
    }
    if (S.store.info().vault || S.store.kind === 'memory') { S.loading = true; render(); await load(); }
    render();
    receiveShared();
    if (route().kind === 'skann') { history.replaceState(null, '', '#/'); render(); if (S.store.scan) scanToFind(); }
    // On the computer: a picture copied from Google Images (or anywhere) pasted into the item form.
    document.addEventListener('paste', e => {
      if (!S.draft || !['e', 'ny'].includes(route().kind)) return;
      const files = [...(e.clipboardData ? e.clipboardData.files : [])].filter(f => /^image\//.test(f.type));
      if (!files.length) return;
      e.preventDefault();
      addPictures(files);
    });
    window.addEventListener('keydown', e => {
      const t = e.target || {};
      if (!S.spreadNav || !document.querySelector('.spread-ov') || document.querySelector('.overlay') || /select|textarea/i.test(t.tagName || '') || (/input/i.test(t.tagName || '') && t.type !== 'checkbox')) return;
      if (e.key === 'Escape') { e.preventDefault(); S.spreadNav.close(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); S.spreadNav.prev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); S.spreadNav.next(); }
    });
    window.addEventListener('hashchange', () => { if (route().kind !== 'boker') { S.spread = null; S.spreadNav = null; } });
    window.addEventListener('hashchange', () => { if (route().kind === 'skann') { history.replaceState(null, '', '#/'); render(); if (S.store.scan) scanToFind(); return; } if (!['e', 'ny', 'be', 'nybok'].includes(route().kind)) S.draft = null; render(); window.scrollTo(0, 0); });
    wide.addEventListener('change', render);
    checkUpdateOnStart();
    document.addEventListener('visibilitychange', async () => {
      // Back in the app: files may have changed in Obsidian meanwhile.
      if (document.visibilityState === 'visible' && !S.draft && (S.store.info().vault)) { await load(); render(); }
    });
  }
  start();
})();
