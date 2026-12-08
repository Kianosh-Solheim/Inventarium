/* Inventarium — the app's screens: overview (list, table, cards), an item with its gallery, the edit
 * form, export and settings. One page, routed by the address's #hash. Works the same on the phone
 * (inside the app) and on a computer (Chrome or Edge, with the vault folder opened in the browser).
 */
(function () {
  'use strict';
  const M = window.Model;
  const FM = window.Frontmatter;
  const X = window.Exporter;
  const R = window.Report;

  const SETTINGS = '.inventarium/innstillinger.json';
  const S = {
    store: null, files: [], fileMap: new Map(), idx: null, items: [], byPath: new Map(),
    settings: { name: 'Inventarium', logo: null, rates: {}, warnDays: 60, lookup: true }, itemsDir: 'Inventarium', filesDir: 'Filer',
    view: localStorage.getItem('inv.view') || 'list', sort: localStorage.getItem('inv.sort') || 'value-desc',
    place: null, q: '', onlyMissing: false, loading: false, error: null, draft: null,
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
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="m21 17-5-5-8 7"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    left: '<path d="m14 6-6 6 6 6"/>',
    scan: '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M7 9v6M10 9v6M13 9v6M16 9v6"/>',
    chart: '<path d="M4 20h16M7 16v-5M12 16V7M17 16v-8"/>',
    share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/>',
  };
  const icon = (name, size) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); if (size) { s.style.width = size + 'px'; s.style.height = size + 'px'; } s.innerHTML = ICONS[name]; return s; };

  function crest(size) {
    const wrap = h('span', { class: 'crest', style: size ? `width:${size}px;height:${Math.round(size * 1.2)}px` : null });
    if (S.settings.logo && S.fileMap.has(S.settings.logo)) { const im = h('img', { alt: 'Logo' }); setSrc(im, S.settings.logo); wrap.append(im); }
    else wrap.innerHTML = '<svg viewBox="0 0 40 48" width="100%" height="100%" role="img" aria-label="Våpenskjold"><path d="M2 2h36v20c0 13-8 20-18 24C10 42 2 35 2 22z" fill="#1F4A86"/><path d="M2 30 20 14l18 16" fill="none" stroke="#fff" stroke-width="5"/><path d="M2 2h36v20c0 13-8 20-18 24C10 42 2 35 2 22z" fill="none" stroke="#A27F2A" stroke-width="2"/></svg>';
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
    const p = item.images.find(i => i.path);
    if (!p) return h('span', { class: (cls || 'thumb') + ' none', 'aria-hidden': 'true' }, icon('photo', 22));
    const im = h('img', { class: cls || 'thumb', alt: '', loading: 'lazy' }); setSrc(im, p.path); return im;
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
        h('button', { class: 'btn small primary', style: danger ? 'background:#A3352B;border-color:#A3352B' : null, onclick: () => done(true) }, okLabel)));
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
      const items = [];
      let i = 0;
      async function next() {
        while (i < notes.length) {
          const f = notes[i++];
          try { const it = M.item(f.p, await S.store.readText(f.p), S.idx); if (it) items.push(it); } catch (_) {}
        }
      }
      await Promise.all([next(), next(), next(), next()]);
      S.items = items;
      S.byPath = new Map(items.map(x => [x.path, x]));
      S.itemsDir = M.itemsFolder(items, guessItemsDir());
      S.filesDir = M.filesFolder(items, S.itemsDir);
      if (S.fileMap.has(SETTINGS)) {
        try { S.settings = Object.assign({ name: 'Inventarium', logo: null, rates: {}, warnDays: 60, lookup: true }, JSON.parse(await S.store.readText(SETTINGS))); } catch (_) {}
      }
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
      if (document.querySelector('.overlay')) { document.querySelector('.overlay').remove(); return true; }
      if (r.kind === 'home') return false;
      if (r.kind === 'e') go('i', r.arg); else go('');
      return true;
    },
    onNative(name, data) {
      if (name === 'update') onUpdate(data);
      if (name === 'share' && route().kind === 'innstillinger') render();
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

    if (r.kind === 'eksport') { main.classList.add('full'); main.append(exportPage()); }
    else if (r.kind === 'innstillinger') { main.classList.add('full'); main.append(settingsPage()); }
    else if (r.kind === 'statistikk') { main.classList.add('full'); main.append(statsPage()); }
    else if (isWide) {
      main.append(overview(r));
      if (r.kind === 'i' && it) panel.append(h('div', { class: 'pbox' }, itemView(it, true)));
      if (r.kind === 'e' && it) panel.append(h('div', { class: 'pbox' }, editView(it, true)));
      if (r.kind === 'ny') panel.append(h('div', { class: 'pbox' }, editView(null, true)));
    } else {
      if (r.kind === 'i' && it) main.append(itemView(it));
      else if (r.kind === 'e' && it) main.append(editView(it));
      else if (r.kind === 'ny') main.append(editView(null));
      else main.append(overview(r));
    }
    shell.append(main, panel);
    app.append(shell);
    const full = !isWide && (r.kind === 'i' || r.kind === 'e' || r.kind === 'ny');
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
    return h('nav', { class: 'nav', 'aria-label': 'Hovedmeny' },
      a('#/', 'list', 'Eiendeler', r.kind === 'home'), a('#/statistikk', 'chart', 'Statistikk', r.kind === 'statistikk'), a('#/eksport', 'export', 'Eksport', r.kind === 'eksport'), a('#/innstillinger', 'gear', 'Innstillinger', r.kind === 'innstillinger'));
  }

  function side(r) {
    const pl = M.places(S.items);
    const nav = h('nav', { 'aria-label': 'Plasseringer' },
      h('button', { 'aria-current': !S.place && !['eksport', 'innstillinger', 'statistikk'].includes(r.kind) ? 'true' : null, onclick: () => { S.place = null; if (['eksport', 'innstillinger', 'statistikk'].includes(r.kind)) go(''); else render(); } }, h('span', {}, 'Alle'), h('span', { class: 'n' }, String(S.items.length))));
    for (const p of pl) nav.append(h('button', { 'aria-current': S.place === p.name ? 'true' : null, onclick: () => { S.place = p.name; if (['eksport', 'innstillinger', 'statistikk'].includes(r.kind)) go(''); else render(); } }, h('span', {}, p.name), h('span', { class: 'n' }, M.kr(p.value))));
    return h('aside', { class: 'side' },
      h('div', { style: 'display:flex;flex-direction:column;gap:12px' }, crest(48), h('h1', {}, S.settings.name || 'Inventarium'),
        h('div', {}, h('div', { class: 'soft', style: 'font-size:13px' }, 'Samlet verdi, ' + S.items.length + ' eiendeler'), h('div', { class: 'big' }, M.kr(M.total(S.items))),
          h('div', { class: 'soft', style: 'font-size:13px;margin-top:2px' }, 'Anslått i dag ' + M.kr(Math.round(M.totalToday(S.items, S.settings.rates)))))),
      h('a', { class: 'btn primary', href: '#/ny' }, icon('plus', 18), 'Ny eiendel'),
      h('div', {}, h('h2', { class: 'sec', style: 'margin:0 0 6px 2px' }, 'Plasseringer'), nav),
      h('nav', { class: 'tools', 'aria-label': 'Verktøy' },
        h('a', { href: '#/', 'aria-current': r.kind === 'home' || r.kind === 'i' || r.kind === 'e' ? 'page' : null }, 'Eiendeler'),
        h('a', { href: '#/statistikk', 'aria-current': r.kind === 'statistikk' ? 'page' : null }, 'Statistikk'),
        h('a', { href: '#/eksport', 'aria-current': r.kind === 'eksport' ? 'page' : null }, 'Eksport'),
        h('a', { href: '#/innstillinger', 'aria-current': r.kind === 'innstillinger' ? 'page' : null }, 'Innstillinger og backup')),
      h('p', { class: 'soft', style: 'font-size:12px;margin:0' }, 'Hvelv: ' + (S.store.info().vault || '')));
  }

  function shown() {
    const soon = S.onlyWarranty ? new Set(M.warrantySoon(S.items, S.settings.warnDays || 60).map(x => x.item)) : null;
    return S.items.filter(i => (!S.place || i.places.includes(S.place)) && M.matches(i, S.q) && (!S.onlyMissing || missingReceipt(i)) && (!soon || soon.has(i)))
      .sort(M.SORTS[S.sort] || M.SORTS['value-desc']);
  }
  const missingReceipt = i => i.receipts.some(r => !r.path);

  function overview(r) {
    const list = shown();
    const frag = document.createDocumentFragment();
    const pl = M.places(S.items);

    frag.append(h('header', { class: 'head' },
      h('div', { class: 'brand' }, crest(), h('div', { style: 'flex:1;min-width:0' }, h('h1', {}, S.settings.name || 'Inventarium'),
        h('div', { class: 'soft', style: 'font-size:13px' }, S.items.length + ' eiendeler i ' + pl.length + (pl.length === 1 ? ' plassering' : ' plasseringer'))),
        S.store.scan ? h('button', { class: 'iconbtn', 'aria-label': 'Skann strekkode eller QR-etikett', onclick: () => scanToFind() }, icon('scan')) : null,
        h('button', { class: 'iconbtn', 'aria-label': 'Søk', onclick: () => { S.searchOpen = !S.searchOpen; render(); } }, icon('search'))),
      h('div', { class: 'total' }, h('div', {}, h('div', { class: 'soft', style: 'font-size:13px' }, S.place ? 'Verdi i ' + S.place : 'Samlet verdi'), h('div', { class: 'big' }, M.kr(M.total(S.place ? S.items.filter(i => i.places.includes(S.place)) : S.items)))),
        h('a', { class: 'btn primary', href: '#/ny' }, icon('plus', 18), 'Ny'))));

    const search = h('label', { class: 'search', style: wide.matches || S.searchOpen || S.q ? null : 'display:none' }, icon('search', 18), h('span', { class: 'sr' }, 'Søk'),
      h('input', { type: 'search', placeholder: 'Søk i eiendeler', value: S.q, oninput: e => { S.q = e.target.value; refreshList(); } }));
    const chips = h('div', { class: 'chips' },
      h('button', { class: 'chip', 'aria-pressed': String(!S.place), onclick: () => { S.place = null; render(); } }, 'Alle ' + S.items.length),
      pl.map(p => h('button', { class: 'chip', 'aria-pressed': String(S.place === p.name), onclick: () => { S.place = p.name; render(); } }, p.name + ' ' + p.count)));
    const viewToggle = wide.matches
      ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Visning' },
        h('button', { 'aria-pressed': String(S.view === 'list'), onclick: () => setView('list') }, 'Tabell'),
        h('button', { 'aria-pressed': String(S.view === 'cards'), onclick: () => setView('cards') }, 'Kort'))
      : h('button', { class: 'iconbtn bare', 'aria-label': S.view === 'list' ? 'Bytt til kortvisning' : 'Bytt til listevisning', onclick: () => setView(S.view === 'list' ? 'cards' : 'list') }, icon(S.view === 'list' ? 'grid' : 'list'));
    frag.append(h('div', { class: 'filters' }, wide.matches ? search : chips, viewToggle));
    if (!wide.matches) frag.append(h('div', { style: 'padding:0 20px 8px' }, search));
    const sortSel = h('select', { 'aria-label': 'Sortering', onchange: e => { S.sort = e.target.value; localStorage.setItem('inv.sort', S.sort); refreshList(); } },
      Object.entries(M.SORT_NAMES).map(([k, v]) => h('option', { value: k, selected: k === S.sort }, v)));
    frag.append(h('div', { class: 'subbar' }, h('span', { id: 'count' }, countText(list)), sortSel));
    const miss = S.items.filter(missingReceipt).length;
    if (miss) frag.append(h('p', { class: 'notice' }, miss + (miss === 1 ? ' eiendel lenker' : ' eiendeler lenker') + ' til en kvittering som ikke finnes i hvelvet. ',
      h('button', { onclick: () => { S.onlyMissing = !S.onlyMissing; render(); } }, S.onlyMissing ? 'Vis alle' : 'Vis bare disse')));
    const warn = M.warrantySoon(S.items, S.settings.warnDays || 60);
    if (warn.length) frag.append(h('p', { class: 'notice' }, warn.length === 1
      ? 'Garantien for «' + warn[0].item.name + '» går ut ' + whenText(warn[0].days) + '. '
      : warn.length + ' garantier går ut innen ' + (S.settings.warnDays || 60) + ' dager. ',
      warn.length === 1 ? h('a', { href: itemHref(warn[0].item.path) }, 'Vis') : h('button', { onclick: () => { S.onlyWarranty = !S.onlyWarranty; render(); } }, S.onlyWarranty ? 'Vis alle' : 'Vis bare disse')));
    const holder = h('div', { id: 'listholder' });
    holder.append(listBody(list, r));
    frag.append(holder);
    if (!S.items.length) frag.append(h('div', { class: 'empty' }, h('h2', {}, 'Ingen eiendeler ennå'), h('p', {}, 'Eiendeler er notater med taggen Inventarium. Legg til den første.'), h('a', { class: 'btn primary', href: '#/ny' }, 'Ny eiendel')));
    return frag;
  }

  const countText = list => (list.length === S.items.length ? list.length + ' eiendeler' : list.length + ' av ' + S.items.length) + ', ' + M.kr(M.total(list));

  function refreshList() {
    const holder = document.getElementById('listholder'); if (!holder) return render();
    const list = shown();
    holder.innerHTML = ''; holder.append(listBody(list, route()));
    const c = document.getElementById('count'); if (c) c.textContent = countText(list);
  }

  function setView(v) { S.view = v; localStorage.setItem('inv.view', v); render(); }

  function listBody(list, r) {
    const cur = r.arg;
    if (S.view === 'cards') {
      return h('div', { class: 'cards' }, list.map(i => {
        const p = i.images.find(x => x.path);
        const ph = h('span', { class: 'ph' });
        if (p) { const im = h('img', { alt: '', loading: 'lazy' }); setSrc(im, p.path); ph.append(im); }
        else ph.append(h('span', { class: 'soft', style: 'display:flex;flex-direction:column;align-items:center;gap:6px;font-size:12px' }, icon('photo', 26), 'Uten bilde'));
        if (missingReceipt(i)) ph.append(h('span', { class: 'badge warn' }, 'Kvittering mangler'));
        return h('a', { class: 'card', href: itemHref(i.path), 'aria-current': cur === i.path ? 'true' : null }, ph,
          h('span', { class: 'tx' }, h('b', {}, i.name), h('span', {}, h('strong', { class: 'num' }, M.kr(i.value)), h('span', { class: 'soft' }, i.places.join(', ')))));
      }));
    }
    const frag = document.createDocumentFragment();
    frag.append(h('ul', { class: 'list mob' }, list.map(i => h('li', {}, h('a', { href: itemHref(i.path), 'aria-current': cur === i.path ? 'true' : null }, thumb(i),
      h('span', { class: 'nm' }, h('b', {}, i.name), h('span', {}, [i.places.join(', '), M.dateShort(i.date)].filter(Boolean).join(', '))),
      h('span', { class: 'val' }, M.kr(i.value)))))));
    if (wide.matches) {
      const rows = list.map(i => h('tr', { 'aria-current': cur === i.path ? 'true' : null, tabindex: '0', onclick: () => go('i', i.path), onkeydown: e => { if (e.key === 'Enter') go('i', i.path); } },
        h('td', {}, thumb(i)), h('td', { class: 'n' }, i.name), h('td', { class: 'r' }, i.value === null ? '–' : M.kr(i.value, { bare: true, decimals: true })),
        h('td', {}, i.places.join(', ')), h('td', { class: 'num', style: i.date ? null : 'color:var(--soft)' }, i.date ? M.dateShort(i.date) : 'Ikke oppgitt'),
        h('td', {}, i.receipts.length ? (missingReceipt(i) ? h('span', { class: 'badge warn' }, 'Fil mangler') : h('span', { class: 'badge pdf' }, M.isPdf(i.receipts[0].path) ? 'PDF' : 'Bilde')) : h('span', { class: 'soft' }, '–'))));
      frag.append(h('div', { class: 'tablebox' }, h('table', { class: 'inv' },
        h('thead', {}, h('tr', {}, h('th', {}, h('span', { class: 'sr' }, 'Bilde')), h('th', {}, 'Navn'), h('th', { class: 'r' }, 'Verdi (kr)'), h('th', {}, 'Plassering'), h('th', {}, 'Anskaffet'), h('th', {}, 'Kvittering'))),
        h('tbody', {}, rows),
        h('tfoot', {}, h('tr', {}, h('td'), h('td', { class: 'soft' }, list.length + ' eiendeler'), h('td', { class: 'r', style: 'font-weight:600' }, M.kr(M.total(list), { bare: true, decimals: true })), h('td', { colspan: '3' }))))));
    }
    return frag;
  }

  // ------------------------------------------------------------------ one item

  function gallery(it) {
    const imgs = it.images.filter(i => i.path);
    if (!imgs.length) return null;
    let cur = 0;
    const big = h('div', { class: 'big' });
    const main = h('img', { alt: it.name });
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
      h('div', { style: 'display:flex;gap:4px' }, h('a', { class: 'btn small ghost', href: '#/e/' + it.path.split('/').map(encodeURIComponent).join('/'), style: 'font-weight:600;color:var(--azure)' }, 'Rediger'),
        inPanel ? h('a', { class: 'iconbtn bare', href: '#/', 'aria-label': 'Lukk' }, icon('close')) : null)));
    const g = gallery(it); if (g) frag.append(g);
    const d = h('div', { class: 'detail' });
    d.append(h('div', { style: 'display:flex;flex-direction:column;gap:4px' }, h('h2', { class: 'name' }, it.name), h('div', { class: 'value' }, it.value === null ? 'Verdi ikke oppgitt' : M.kr(it.value))));
    const today = M.valueAt(it, S.settings.rates);
    const wd = M.warrantyDays(it);
    d.append(h('dl', { class: 'facts box' },
      h('dt', {}, 'Plassering'), h('dd', {}, it.places.join(', ') || '–'),
      h('dt', {}, 'Anskaffet'), h('dd', { style: it.date ? null : 'color:var(--soft)' }, it.date ? M.dateLong(it.date) : 'Ikke oppgitt'),
      h('dt', {}, 'Kategori'), h('dd', { style: it.category ? null : 'color:var(--soft)' }, it.category || 'Ingen'),
      it.value !== null ? [h('dt', {}, 'Anslått verdi i dag'), h('dd', {}, M.kr(Math.round(today)), h('span', { class: 'soft' }, it.date ? ' (' + M.rateOf(it, S.settings.rates) + ' % i året)' : ' (uten dato)'))] : null,
      it.warranty ? [h('dt', {}, 'Garanti til'), h('dd', { class: wd !== null && wd >= 0 && wd <= (S.settings.warnDays || 60) ? 'warnText' : null }, M.dateLong(it.warranty), h('span', { class: 'soft' }, wd < 0 ? ' (utløpt)' : ' (' + whenText(wd) + ')'))] : null,
      it.barcode ? [h('dt', {}, 'Strekkode'), h('dd', { class: 'num' }, it.barcode)] : null,
      h('dt', {}, 'Tagger'), h('dd', {}, M.asList(it.props[M.K.tags]).join(', '))));
    if (it.receipts.length) {
      const box = h('div', { class: 'box' });
      for (const r of it.receipts) box.append(fileRow(r));
      d.append(h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, it.receipts.length > 1 ? 'Kvitteringer' : 'Kvittering'), box));
    }
    const body = bodyHtml(it);
    d.append(h('section', { style: 'display:flex;flex-direction:column;gap:8px' }, h('h2', { class: 'sec', style: 'margin:0' }, 'Notater'),
      body ? h('div', { class: 'md', html: body }) : h('p', { class: 'placeholder' }, 'Ingen notater ennå.')));
    frag.append(d);
    fillImages(d);
    return frag;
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
    const body = String(it.body || '');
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

  async function openFile(path) {
    if (M.isImage(path)) return openImages([path], 0, M.basename(path));
    if (!M.isPdf(path)) return S.store.openExternally(path);
    S.overlayPath = path;
    const pages = overlay(M.basename(path));
    pages.append(h('p', { style: 'color:#fff' }, 'Åpner …'));
    try {
      const lib = window.pdfjsLib;
      if (!lib) throw new Error('Ingen PDF-leser');
      lib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
      const data = new Uint8Array(await (await S.store.readBlob(path)).arrayBuffer());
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
      pages.append(h('p', { style: 'color:#fff' }, 'Kunne ikke vise PDF-en her.'), h('button', { class: 'btn', onclick: () => S.store.openExternally(path) }, 'Åpne i annen app'));
    }
  }

  // ------------------------------------------------------------------ edit

  function startDraft(it) {
    return {
      path: it ? it.path : null,
      name: it ? it.name : '',
      value: it && it.value !== null ? String(it.value).replace('.', ',') : '',
      date: it ? (it.date || '') : '',
      places: it ? [...it.places] : (S.place ? [S.place] : []),
      images: it ? it.images.map(i => ({ link: i.link, path: i.path })) : [],
      receipts: it ? it.receipts.map(r => ({ link: r.link, path: r.path })) : [],
      body: it ? it.body : '',
      category: it ? it.category : '',
      warranty: it ? (it.warranty || '') : '',
      barcode: it ? it.barcode : (S.newBarcode || ''),
      lookupMsg: '',
      error: null, saving: false,
    };
  }

  function editView(it, inPanel) {
    const key = it ? it.path : '__new';
    if (!S.draft || S.draft.key !== key) S.draft = Object.assign(startDraft(it), { key });
    const D = S.draft;
    const rerender = () => { const r = document.getElementById('editform'); if (r) r.replaceWith(form()); };
    const cancelHref = it ? itemHref(it.path) : '#/';

    function form() {
      const f = h('form', { class: 'form', id: 'editform', onsubmit: e => { e.preventDefault(); save(); } });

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
        h('div', { style: 'display:flex;gap:8px' }, h('button', { type: 'button', class: 'btn small', onclick: () => camera.click() }, icon('camera', 16), 'Ta bilde'), h('button', { type: 'button', class: 'btn small', onclick: () => pickImgs.click() }, 'Velg fra galleriet'))));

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
      f.append(h('div', { class: 'two' },
        h('label', { class: 'f' }, 'Verdi (kr)', h('input', { class: 'input num', inputmode: 'decimal', value: D.value, placeholder: '0', oninput: e => { D.value = e.target.value; } })),
        h('label', { class: 'f' }, 'Anskaffet', h('input', { class: 'input', type: 'date', value: D.date, oninput: e => { D.date = e.target.value; } }))));

      // category and warranty
      const cats = [...new Set([...M.CATEGORIES.map(c => c[0]), ...S.items.map(i => i.category).filter(Boolean), ...Object.keys(S.settings.rates || {})])].filter(c => c !== 'Uten kategori');
      const warrantyBtn = (n, label) => h('button', { type: 'button', class: 'chip', disabled: !D.date, title: D.date ? null : 'Fyll inn Anskaffet først', onclick: () => { D.warranty = M.addYears(D.date, n); rerender(); } }, label);
      f.append(h('div', { class: 'two' },
        h('label', { class: 'f' }, 'Kategori', h('input', { class: 'input', list: 'catlist', value: D.category, placeholder: 'Velg eller skriv', oninput: e => { D.category = e.target.value.trim(); } }),
          h('datalist', { id: 'catlist' }, cats.map(c => h('option', { value: c })))),
        h('label', { class: 'f' }, 'Garanti til', h('input', { class: 'input', type: 'date', value: D.warranty, oninput: e => { D.warranty = e.target.value; } }))));
      f.append(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:-6px' }, h('span', { class: 'hint' }, 'Garanti fra anskaffet:'), warrantyBtn(1, '1 år'), warrantyBtn(2, '2 år'), warrantyBtn(5, '5 år'),
        h('span', { class: 'hint' }, 'Reklamasjonsretten er 2 år, eller 5 år for ting som skal vare lenge.')));

      // places
      const known = [...new Set([...M.places(S.items).map(p => p.name), ...D.places])];
      const chips = h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, known.map(p => {
        const on = D.places.includes(p);
        return h('button', { type: 'button', class: 'chip pick', 'aria-pressed': String(on), onclick: () => { if (on) D.places = D.places.filter(x => x !== p); else D.places.push(p); rerender(); } }, on ? icon('check', 14) : null, p);
      }));
      const newPlace = h('input', { class: 'input', style: 'height:36px;width:180px;font-size:14px;border-radius:18px', placeholder: 'Ny plassering', 'aria-label': 'Ny plassering', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); addPlace(); } } });
      const addPlace = () => { const v = newPlace.value.trim(); if (v && !D.places.includes(v)) D.places.push(v); rerender(); };
      chips.append(h('span', { style: 'display:flex;gap:6px' }, newPlace, h('button', { type: 'button', class: 'chip add', onclick: addPlace }, 'Legg til')));
      f.append(h('fieldset', { style: 'margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:8px' }, h('legend', { style: 'padding:0;margin-bottom:8px;font-size:13px;font-weight:500;color:var(--ink2)' }, 'Plassering'), chips));

      // receipts
      const pickReceipt = h('input', { type: 'file', accept: 'application/pdf,image/*', multiple: true, style: 'display:none', onchange: e => { for (const file of e.target.files) D.receipts.push({ blob: file, name: file.name }); rerender(); } });
      const rec = h('div', { style: 'display:flex;flex-direction:column;gap:6px' }, h('span', { style: 'font-size:13px;font-weight:500;color:var(--ink2)' }, 'Kvittering eller bankutskrift'));
      D.receipts.forEach((r, k) => rec.append(h('div', { class: 'attach' },
        h('span', { class: 'badge ' + (r.path || r.blob ? 'pdf' : 'warn') }, r.blob ? 'Ny' : (r.path ? (M.isPdf(r.path) ? 'PDF' : 'Bilde') : 'Mangler')),
        h('span', { class: 'fn' }, r.blob ? r.name : r.link),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => { D.receipts.splice(k, 1); rerender(); } }, 'Fjern'))));
      rec.append(pickReceipt, h('div', {}, h('button', { type: 'button', class: 'btn small', onclick: () => pickReceipt.click() }, icon('plus', 16), D.receipts.length ? 'Legg til en til' : 'Legg til kvittering')));
      f.append(rec);

      f.append(h('label', { class: 'f' }, 'Notater', h('textarea', { class: 'input', rows: 5, placeholder: 'Serienummer, garanti, tilstand …', oninput: e => { D.body = e.target.value; } }, D.body)));
      if (D.error) f.append(h('p', { class: 'err', role: 'alert' }, D.error));
      if (it) f.append(h('button', { type: 'button', class: 'btn danger', style: 'align-self:flex-start;height:44px', onclick: () => remove(it) }, 'Flytt til papirkurv'));
      return f;
    }

    async function save() {
      if (D.saving) return;
      const name = M.safeName(D.name);
      if (!D.name.trim()) { D.error = 'Gi eiendelen et navn.'; return rerender(); }
      const value = D.value.trim() === '' ? null : M.num(D.value);
      if (D.value.trim() !== '' && value === null) { D.error = 'Verdien må være et tall, for eksempel 1499 eller 1341,88.'; return rerender(); }
      D.saving = true; D.error = null; saveBtn.disabled = true; saveBtn.textContent = 'Lagrer …';
      try {
        const taken = new Set(S.files.map(f => f.p));
        const isTaken = p => taken.has(p);
        const images = [];
        let n = 0;
        for (const im of D.images) {
          if (!im.blob) { images.push(im.path ? M.basename(im.path) : im.link); continue; }
          n++;
          const data = await X.shrink(im.blob, 2000);
          const blob = await (await fetch(data)).blob();
          const p = M.freePath(S.filesDir, name + (D.images.length > 1 ? ' ' + n : '') + '.jpg', isTaken);
          await S.store.writeBlob(p, blob); taken.add(p); images.push(M.basename(p));
        }
        const receipts = [];
        for (const r of D.receipts) {
          if (!r.blob) { receipts.push(r.path ? M.basename(r.path) : r.link); continue; }
          const p = M.freePath(S.filesDir, M.safeName(r.name.replace(/\.[^.]+$/, '')) + '.' + (M.ext(r.name) || 'pdf'), isTaken);
          await S.store.writeBlob(p, r.blob); taken.add(p); receipts.push(M.basename(p));
        }
        let path = it ? it.path : M.freePath(S.itemsDir, name + '.md', isTaken);
        if (it && name !== it.name) {
          if (taken.has(M.join(M.dirname(it.path), name + '.md'))) throw new Error('Det finnes allerede en eiendel som heter ' + name + '.');
          path = await S.store.rename(it.path, name + '.md');
        }
        const text = M.noteText(it, { places: D.places, images, value, date: D.date || null, receipts, body: D.body, category: D.category, warranty: D.warranty || null, barcode: D.barcode });
        if (D.warranty && S.store.askNotifications) S.store.askNotifications();
        S.newBarcode = null;
        await S.store.writeText(path, text);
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

  // ------------------------------------------------------------------ export

  function exportPage() {
    const E = S.exportOpts || (S.exportOpts = { format: 'html', scope: 'all', files: true });
    const page = h('div', { class: 'page' });
    const progress = h('p', { class: 'progress', role: 'status' });
    page.append(h('h1', { class: 't' }, 'Eksport'));
    page.append(h('figure', { class: 'box coverprev', style: 'margin:0' }, crest(56), h('span', { class: 'ttl' }, S.settings.name || 'Inventarium'),
      h('span', { class: 'when' }, 'eksportert ' + M.stamp(new Date())), h('span', { class: 'soft', style: 'font-size:13px' }, selected().length + ' eiendeler, samlet verdi ' + M.kr(M.total(selected()))),
      h('figcaption', { class: 'soft', style: 'margin-top:8px;font-size:12px' }, 'Forside i eksporten. ', h('a', { href: '#/innstillinger' }, 'Endre navn og logo'))));
    const opt = (val, title, text) => h('label', { class: 'opt' }, h('input', { type: 'radio', name: 'fmt', checked: E.format === val, onchange: () => { E.format = val; render(); } }), h('span', {}, h('b', {}, title), text));
    page.append(h('fieldset', { style: 'margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:8px' },
      h('legend', { class: 'sec', style: 'margin:0 0 8px;font-size:13px;font-weight:600;color:var(--soft)' }, 'Format'),
      opt('html', 'Interaktiv nettside (.html)', 'Én fil med søk, filter og kvitteringer. Virker uten nett.'),
      opt('zip', 'Obsidian-hvelv (.zip)', 'Notater, vedlegg og Inventarium.base, klare for Obsidian.'),
      opt('report', 'Forsikringsrapport (PDF)', 'Oversikt med kjøpesum og anslått verdi i dag, og en side per eiendel med bilder og kvitteringer. Velg «Lagre som PDF» i utskriftsvinduet.'),
      opt('labels', 'QR-etiketter (utskrift)', 'Ark med 3 × 8 etiketter på 70 × 37 mm. Skann en etikett i appen for å åpne eiendelen.')));
    const scopes = [['all', 'Alle eiendeler (' + S.items.length + ')']].concat(M.places(S.items).map(p => ['place:' + p.name, p.name + ' (' + p.count + ')']));
    page.append(h('div', { class: 'box' },
      h('label', { class: 'row' }, h('span', {}, 'Utvalg'), h('select', { style: 'border:0;background:transparent;color:var(--soft);font-size:14px;max-width:60%', onchange: e => { E.scope = e.target.value; render(); } }, scopes.map(([v, t]) => h('option', { value: v, selected: E.scope === v }, t)))),
      h('label', { class: 'row' }, h('span', {}, 'Ta med kvitteringer og bilder'), h('input', { type: 'checkbox', checked: E.files, style: 'width:20px;height:20px;accent-color:var(--azure)', onchange: e => { E.files = e.target.checked; } }))));
    const btn = h('button', { class: 'btn primary', style: 'height:50px;border-radius:25px', onclick: async () => {
      btn.disabled = true; progress.textContent = 'Lager eksport …';
      if (E.format === 'report' || E.format === 'labels') {
        try {
          const items = selected();
          const doc = E.format === 'report'
            ? await R.insuranceHtml({ store: S.store, items, settings: S.settings, logoBlob: await logoBlob(), rates: S.settings.rates, renderBody: it => E.files ? bodyForPrint(it) : exportBody(it.body), onProgress: (a, b) => { progress.textContent = 'Henter bilder og kvitteringer: ' + a + ' av ' + b; } })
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
          ? await X.html({ store: S.store, items, settings: S.settings, logoBlob: logo, includeFiles: E.files, renderBody: md => exportBody(md), onProgress: (a, b) => { progress.textContent = 'Henter bilder og kvitteringer: ' + a + ' av ' + b; } })
          : await X.obsidian({ store: S.store, items, allPaths: S.files.map(f => f.p), settings: S.settings, logoBlob: logo, logoPath: S.settings.logo, filesDir: S.filesDir, includeFiles: E.files, embedsOf: embedsOf });
        progress.textContent = 'Lagrer ' + res.name + ' …';
        const r = await S.store.save(res.name, E.format === 'html' ? 'text/html' : 'application/zip', res.blob);
        progress.textContent = r && r.ok ? 'Eksportert: ' + res.name : 'Eksporten ble ikke lagret.';
      } catch (e) { progress.textContent = 'Feil: ' + (e.message || e); }
      btn.disabled = false;
    } }, ({ html: 'Eksporter nettside', zip: 'Eksporter for Obsidian', report: 'Lag forsikringsrapport', labels: 'Skriv ut QR-etiketter' })[E.format]);
    page.append(btn, progress);
    return page;
  }

  function selected() {
    const E = S.exportOpts || { scope: 'all' };
    const list = E.scope.startsWith('place:') ? S.items.filter(i => i.places.includes(E.scope.slice(6))) : S.items;
    return [...list].sort(M.SORTS['value-desc']);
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
    return renderMarkdown(it.body, (target, isEmbed, label) => (isEmbed && known.has(target.toLowerCase())) || isEmbed ? null : escText(label || target)).replace(/<p>\s*<\/p>/g, '').trim();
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
      const it = S.byPath.get(key) || S.items.find(i => i.name === key) || S.items.find(i => i.name.toLowerCase() === key.toLowerCase());
      return it ? go('i', it.path) : toast('Etiketten hører til «' + key + '», som ikke finnes i inventaret lenger.');
    }
    const hit = S.items.find(i => i.barcode && i.barcode === r.value.trim());
    if (hit) return go('i', hit.path);
    if (await ask('Ingen eiendel har strekkoden ' + r.value + '. Lage en ny eiendel med den?', 'Ny eiendel')) {
      S.draft = null; S.newBarcode = r.value.trim(); go('ny');
      S.autoLookup = S.settings.lookup !== false && !!S.store.lookup;
    }
  }

  // ------------------------------------------------------------------ statistics

  function statsPage() {
    const rates = S.settings.rates;
    const items = S.items;
    const page = h('div', { class: 'page wide' });
    const total = M.total(items), today = M.totalToday(items, rates);
    page.append(h('h1', { class: 't' }, 'Statistikk'));
    page.append(h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Kjøpt for'), h('b', { class: 'num' }, M.kr(Math.round(total)))),
      h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Anslått verdi i dag'), h('b', { class: 'num' }, M.kr(Math.round(today)))),
      h('div', { class: 'tile' }, h('span', { class: 'soft' }, 'Eiendeler'), h('b', { class: 'num' }, String(items.length)))));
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

  async function logoBlob() {
    if (!S.settings.logo || !S.fileMap.has(S.settings.logo)) return null;
    try { return await S.store.readBlob(S.settings.logo); } catch (_) { return null; }
  }

  // ------------------------------------------------------------------ settings and backup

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
      h('label', { class: 'row' }, h('span', {}, 'Navn'), nameInput)));

    page.append(h('h2', { class: 'sec' }, 'Hvelv'), h('div', { class: 'box' },
      h('button', { class: 'row', onclick: pickVault }, h('span', {}, 'Mappe'), h('span', { class: 'v' }, S.store.info().vault || '', ' ', icon('next', 16))),
      h('div', { class: 'row' }, h('span', {}, 'Eiendeler lagres i'), h('span', { class: 'v' }, S.itemsDir)),
      h('div', { class: 'row' }, h('span', {}, 'Bilder og kvitteringer i'), h('span', { class: 'v' }, S.filesDir))));

    // depreciation rates per category, warranty warnings, barcode lookup
    const usedCats = [...new Set(S.items.map(i => i.category).filter(Boolean))];
    const rateCats = [...new Set([...usedCats, ...M.CATEGORIES.map(c => c[0])])];
    const showAll = S.showAllRates;
    const rateRows = (showAll ? rateCats : rateCats.filter(c => usedCats.includes(c))).concat(['Uten kategori']).map(c => {
      const cur = c === 'Uten kategori' ? (S.settings.rates['Uten kategori'] ?? M.FALLBACK_RATE) : M.rateOf({ category: c }, S.settings.rates);
      return h('label', { class: 'row' }, h('span', {}, c), h('span', { style: 'display:flex;align-items:center;gap:6px' },
        h('input', { class: 'input num', type: 'number', min: '0', max: '100', step: '1', value: String(cur), style: 'width:72px;height:34px;text-align:right', 'aria-label': 'Verdifall per år for ' + c,
          onchange: async e => { const v = Math.min(100, Math.max(0, Number(e.target.value) || 0)); S.settings.rates = Object.assign({}, S.settings.rates, { [c]: v }); await saveSettings(); toast('Lagret'); } }),
        h('span', { class: 'soft' }, '% i året')));
    });
    page.append(h('h2', { class: 'sec' }, 'Verdifall'), h('div', { class: 'box' }, rateRows,
      h('button', { class: 'row', onclick: () => { S.showAllRates = !showAll; render(); } }, h('span', { style: 'color:var(--azure)' }, showAll ? 'Vis bare kategoriene som er i bruk' : 'Vis alle kategorier'))));
    page.append(h('p', { class: 'hint' }, 'Anslått verdi i dag regnes ut fra kjøpesum og anskaffelsesdato med prosenten per år (avtagende), aldri under 10 % av kjøpesummen. Settes til 0 for ting som holder verdien.'));
    page.append(h('h2', { class: 'sec' }, 'Garantier og strekkoder'), h('div', { class: 'box' },
      h('label', { class: 'row' }, h('span', {}, 'Varsle før garantien går ut'), h('select', { style: 'border:0;background:transparent;color:var(--soft);font-size:14px', onchange: async e => { S.settings.warnDays = Number(e.target.value); await saveSettings(); render(); } },
        [[0, 'Aldri'], [14, '14 dager'], [30, '30 dager'], [60, '60 dager'], [90, '90 dager']].map(([v, t]) => h('option', { value: v, selected: (S.settings.warnDays ?? 60) === v }, t)))),
      h('div', { class: 'row' }, h('span', {}, 'Slå opp navn fra strekkode på nett'),
        h('div', { class: 'seg', role: 'radiogroup' }, [[true, 'På'], [false, 'Av']].map(([v, t]) => h('button', { role: 'radio', 'aria-checked': String((S.settings.lookup !== false) === v), 'aria-pressed': String((S.settings.lookup !== false) === v), onclick: async () => { S.settings.lookup = v; await saveSettings(); render(); } }, t))))));
    page.append(h('p', { class: 'hint' }, (S.store.kind === 'android' ? 'Telefonen varsler også når garantien nærmer seg, og igjen en uke før. ' : '') +
      'Strekkodeoppslaget sender bare koden til UPCitemdb (100 oppslag om dagen, uten konto), og ellers til Open Products Facts. Dekningen er best for kjente merker innen elektronikk.'));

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
          try { const r = await X.backupZip(S.store, (a, b) => { status.textContent = 'Pakker ' + a + ' av ' + b + ' filer …'; }); await S.store.save(r.name, 'application/zip', r.blob); status.textContent = 'Backup lastet ned: ' + r.name; }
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

  async function start() {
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
    window.addEventListener('hashchange', () => { if (route().kind !== 'e' && route().kind !== 'ny') S.draft = null; render(); window.scrollTo(0, 0); });
    wide.addEventListener('change', render);
    checkUpdateOnStart();
    document.addEventListener('visibilitychange', async () => {
      // Back in the app: files may have changed in Obsidian meanwhile.
      if (document.visibilityState === 'visible' && !S.draft && (S.store.info().vault)) { await load(); render(); }
    });
  }
  start();
})();
