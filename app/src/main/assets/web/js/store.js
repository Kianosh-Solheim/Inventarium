/* Inventarium — where the vault's files are read and written.
 *
 * AndroidStore: the app's own folder access (window.InvNative); files load from /vault/<path>.
 * BrowserStore: Chrome or Edge on a computer, through the File System Access API.
 * RemoteStore:  any browser on the same Wi-Fi as the phone, through the phone's web server (Share.kt),
 *               signed in with the PIN shown on the phone.
 * MemoryStore:  files held in memory, for the tests.
 * All three answer the same calls, so the rest of the page does not know which one it has.
 */
(function (root) {
  'use strict';

  const encodePath = p => String(p).split('/').map(encodeURIComponent).join('/');

  function blobToBase64(blob) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
  }

  function mimeOf(path) {
    const e = (/\.([^./]+)$/.exec(path) || [])[1];
    return ({
      md: 'text/markdown', base: 'text/plain', txt: 'text/plain', json: 'application/json', png: 'image/png',
      jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
      svg: 'image/svg+xml', pdf: 'application/pdf', zip: 'application/zip',
    })[(e || '').toLowerCase()] || 'application/octet-stream';
  }

  /** Downloads a blob in a browser. */
  function download(name, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // ------------------------------------------------------------------ Android

  function AndroidStore() {
    const N = root.InvNative;
    const waiting = {};
    root.invNative = {
      emit(name, data) { const w = waiting[name]; delete waiting[name]; if (w) w(data); else if (root.inv && root.inv.onNative) root.inv.onNative(name, data); },
    };
    const wait = name => new Promise(res => { waiting[name] = res; });
    const check = s => { const o = JSON.parse(s); if (!o.ok) throw new Error(o.error || 'Feil'); return o; };
    const base = 'https://appassets.androidplatform.net/vault/';
    return {
      kind: 'android',
      info() { return JSON.parse(N.info()); },
      async pick() { const p = wait('vault'); N.pickVault(); return p; },
      async list() { return check(N.list()).files; },
      url(path, v) { return base + encodePath(path) + (v ? '?v=' + v : ''); },
      async readText(path) { const r = await fetch(base + encodePath(path), { cache: 'no-store' }); if (!r.ok) throw new Error('Fant ikke ' + path); return r.text(); },
      async readBlob(path) { const r = await fetch(base + encodePath(path), { cache: 'no-store' }); if (!r.ok) throw new Error('Fant ikke ' + path); return r.blob(); },
      async writeText(path, text) { check(N.writeText(path, text)); },
      async writeBlob(path, blob) { check(N.writeBase64(path, await blobToBase64(blob))); },
      async exists(path) { return N.exists(path); },
      async trash(path) { return check(N.trash(path)).path; },
      async rename(path, name) { return check(N.rename(path, name)).path; },
      async move(path, to) { return check(N.move(path, to)).path; },
      async prune(dir) { N.prune(dir); },
      async save(name, mime, blob) { const p = wait('saved'); N.saveFile(name, mime, await blobToBase64(blob)); return p; },
      openExternally(path) { N.openExternally(path); },
      scan: N.scanBarcode ? async () => { const p = wait('barcode'); N.scanBarcode(); return p; } : null,
      async lookup(code) { const p = wait('lookup'); N.lookupBarcode(code); return p; },
      async lookupBook(isbn) { const p = wait('book'); N.lookupBook(isbn); return p; },
      rates: N.exchangeRates ? async (cur, date) => { const p = wait('rates'); N.exchangeRates(cur, date); return p; } : null,
      takeShared: N.takeShared ? () => JSON.parse(N.takeShared()) : null,
      ocr: N.ocr ? async blob => { const p = wait('ocr'); N.ocr(await blobToBase64(blob)); return p; } : null,
      print: N.printHtml ? (html, title) => { N.printHtml(html, title); } : null,
      askNotifications() { if (N.ensureNotifications) N.ensureNotifications(); },
      backup: {
        native: true,
        config() { return JSON.parse(N.backupConfig()); },
        setConfig(c) { check(N.setBackupConfig(JSON.stringify(c))); },
        async pickTarget() { const p = wait('backupTarget'); N.pickBackupTarget(); return p; },
        async run() { const p = wait('backup'); N.backupNow(); return p; },
        async restore() { const p = wait('restore'); N.restore(); return p; },
      },
      // Updates from GitHub releases. Progress arrives through inv.onNative('update', …).
      update: N.updateConfig ? {
        config() { return JSON.parse(N.updateConfig()); },
        setConfig(c) { check(N.setUpdateConfig(JSON.stringify(c))); },
        async check() { const p = wait('updateCheck'); N.checkUpdate(); return p; },
        install() { N.installUpdate(); },
      } : null,
      // The phone's web server, for browsers on the same Wi-Fi. State changes arrive as 'share' events.
      share: N.shareState ? {
        state() { return JSON.parse(N.shareState()); },
        start() { N.shareStart(); },
        stop() { N.shareStop(); },
        forget() { return JSON.parse(N.shareForget()); },
      } : null,
      // The 3D rooms on the phone (Rooms.kt). What happens while a package is read arrives as 'rooms' events.
      rooms: N.roomsState ? {
        state() { return check(N.roomsState()); },
        pick() { N.roomsPick(); },
        open(page) { N.roomsOpen(page); },
        clear() { check(N.roomsClear()); },
        picture(path) { return 'https://appassets.androidplatform.net/rom/' + encodePath(path); },
      } : null,
      // AI assistants: their access keys, and what they have suggested (AssistantAccess.kt).
      assistant: N.assistantState ? {
        async state() { return check(N.assistantState()); },
        async addKey(name) { return check(N.assistantAddKey(name)); },
        async forget(name) { check(N.assistantForget(name)); },
        async decide(id, status, path) { check(N.assistantDecide(id, status, path || '')); },
        async file(name) { const r = await fetch('https://appassets.androidplatform.net/assistant/' + encodeURIComponent(name)); if (!r.ok) throw new Error('Fant ikke filen som fulgte med forslaget'); return r.blob(); },
      } : null,
    };
  }

  // ------------------------------------------------------------------ Chrome / Edge on a computer

  const DB = 'inventarium', OS = 'handles';
  function idb(mode, fn) {
    return new Promise((res, rej) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(OS);
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction(OS, mode);
        const req = fn(tx.objectStore(OS));
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      };
    });
  }

  function BrowserStore() {
    let rootDir = null;
    const urls = new Map();
    const SKIP = new Set(['.trash', '.git', '.obsidian']);

    async function dirOf(path, create) {
      const parts = path.split('/'); parts.pop();
      let d = rootDir;
      for (const p of parts) d = await d.getDirectoryHandle(p, { create: !!create });
      return d;
    }
    async function fileHandle(path, create) {
      const d = await dirOf(path, create);
      return d.getFileHandle(path.split('/').pop(), { create: !!create });
    }
    async function walk(dir, prefix, out) {
      for await (const [name, h] of dir.entries()) {
        const p = prefix ? prefix + '/' + name : name;
        if (h.kind === 'directory') { if (!(prefix === '' && SKIP.has(name))) await walk(h, p, out); }
        else { const f = await h.getFile(); out.push({ p, s: f.size, m: f.lastModified }); }
      }
    }
    async function writeBlob(path, blob) {
      const h = await fileHandle(path, true);
      const w = await h.createWritable();
      await w.write(blob); await w.close();
      const old = urls.get(path); if (old) { URL.revokeObjectURL(old); urls.delete(path); }
    }
    async function exists(path) { try { await fileHandle(path, false); return true; } catch (_) { return false; } }
    async function readBlob(path) { return (await fileHandle(path, false)).getFile(); }

    const supported = typeof root.showDirectoryPicker === 'function';
    return {
      kind: 'browser',
      supported,
      info() { return { platform: 'browser', vault: rootDir ? rootDir.name : null }; },
      /** Opens the folder chosen last time, when the browser still allows it without asking. */
      async restore(ask) {
        if (!supported) return false;
        const h = await idb('readonly', s => s.get('vault')).catch(() => null);
        if (!h) return false;
        let perm = await h.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted' && ask) perm = await h.requestPermission({ mode: 'readwrite' });
        if (perm !== 'granted') return h.name;
        rootDir = h; return true;
      },
      async pick() {
        const h = await root.showDirectoryPicker({ id: 'inventarium', mode: 'readwrite' });
        rootDir = h;
        await idb('readwrite', s => s.put(h, 'vault')).catch(() => {});
        return { ok: true, name: h.name };
      },
      async list() { const out = []; await walk(rootDir, '', out); return out; },
      url(path) { return urls.get(path) || null; },
      async urlAsync(path) {
        if (urls.has(path)) return urls.get(path);
        const u = URL.createObjectURL(await readBlob(path));
        urls.set(path, u); return u;
      },
      async readText(path) { return (await readBlob(path)).text(); },
      readBlob,
      async writeText(path, text) { await writeBlob(path, new Blob([text], { type: 'text/plain' })); },
      writeBlob,
      exists,
      async trash(path) {
        const blob = await readBlob(path);
        const name = path.split('/').pop();
        let target = '.trash/' + name, n = 1;
        while (await exists(target)) { n++; target = '.trash/' + name.replace(/(\.[^.]+)?$/, ' ' + n + '$1'); }
        await writeBlob(target, blob);
        await (await dirOf(path)).removeEntry(name);
        return target;
      },
      async rename(path, newName) {
        const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
        const target = (dir ? dir + '/' : '') + newName;
        if (target === path) return path;
        if (await exists(target)) throw new Error('Det finnes allerede en fil som heter ' + newName);
        await writeBlob(target, await readBlob(path));
        await (await dirOf(path)).removeEntry(path.split('/').pop());
        return target;
      },
      async move(path, to) {
        if (path === to) return path;
        if (await exists(to)) throw new Error('Det finnes allerede en fil som heter ' + to);
        const blob = await readBlob(path);
        await writeBlob(to, blob);
        // the old file goes only when all of it has arrived
        if ((await readBlob(to)).size !== blob.size) throw new Error('Kunne ikke flytte ' + path);
        await (await dirOf(path)).removeEntry(path.split('/').pop());
        const old = urls.get(path); if (old) { URL.revokeObjectURL(old); urls.delete(path); }
        return to;
      },
      /** Removes a folder with nothing in it; the browser refuses when there is something left. */
      async prune(dir) { try { await (await dirOf(dir)).removeEntry(dir.split('/').pop()); } catch (_) {} },
      async save(name, mime, blob) { download(name, blob); return { ok: true }; },
      openExternally(path) { this.urlAsync(path).then(u => root.open(u, '_blank')); },
      lookup: webLookup,
      lookupBook: webBookLookup,
      rates: webRates,
      ocr: (blob, say) => root.Receipt.browserOcr(blob, say),
      backup: { native: false },
    };
  }

  // ------------------------------------------------------------------ a browser talking to the phone

  /** Asks the server that sent the page whether it is the phone. Null when it is not (a plain file or web host). */
  async function probeRemote() {
    if (!/^https?:$/.test(location.protocol)) return null;
    try {
      const r = await fetch('api/session', { cache: 'no-store', credentials: 'same-origin' });
      if (!r.ok) return null;
      const o = await r.json();
      return o && o.inventarium ? o : null;
    } catch (_) { return null; }
  }

  function RemoteStore(session) {
    let S = session;
    const api = async (path, opts) => {
      const r = await fetch('api/' + path, Object.assign({ cache: 'no-store', credentials: 'same-origin' }, opts || {}));
      let o = {}; try { o = await r.json(); } catch (_) {}
      if (r.status === 401 && path !== 'login') { S.authed = false; if (root.inv && root.inv.signedOut) root.inv.signedOut(); }
      if (!r.ok || o.ok === false) throw new Error(o.error || 'Telefonen svarte ' + r.status);
      return o;
    };
    const post = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const get = async path => {
      const r = await fetch('vault/' + encodePath(path), { cache: 'no-store', credentials: 'same-origin' });
      if (!r.ok) throw new Error('Fant ikke ' + path);
      return r;
    };
    async function writeBlob(path, blob) { await api('file?path=' + encodeURIComponent(path), { method: 'PUT', body: blob }); }
    return {
      kind: 'remote',
      get authed() { return !!S.authed; },
      info() { return { platform: 'remote', vault: S.authed ? S.vault : null, version: S.version }; },
      async login(pin) { await post('login', { pin }); S = (await probeRemote()) || S; return S; },
      async logout() { await post('logout', {}).catch(() => {}); S.authed = false; },
      async pick() { throw new Error('Velg mappe i appen på telefonen.'); },
      async list() { return (await api('list')).files; },
      url(path, v) { return 'vault/' + encodePath(path) + (v ? '?v=' + v : ''); },
      async readText(path) { return (await get(path)).text(); },
      async readBlob(path) { return (await get(path)).blob(); },
      async writeText(path, text) { await writeBlob(path, new Blob([text], { type: 'text/plain;charset=utf-8' })); },
      writeBlob,
      async exists(path) { return (await api('exists?path=' + encodeURIComponent(path))).exists; },
      async trash(path) { return (await post('trash', { path })).path; },
      async rename(path, name) { return (await post('rename', { path, name })).path; },
      async move(path, to) { return (await post('move', { path, to })).path; },
      async prune(dir) { await post('prune', { path: dir }).catch(() => {}); },
      async save(name, mime, blob) { download(name, blob); return { ok: true }; },
      openExternally(path) { root.open(this.url(path), '_blank'); },
      async lookup(code) { try { return await api('lookup?code=' + encodeURIComponent(code)); } catch (e) { return { ok: false, error: e.message }; } },
      async lookupBook(isbn) { try { return await api('book?isbn=' + encodeURIComponent(isbn)); } catch (e) { return { ok: false, error: e.message }; } },
      async rates(cur, date) { try { return await api('rates?cur=' + encodeURIComponent(cur) + '&date=' + encodeURIComponent(date)); } catch (e) { return { ok: false, error: e.message }; } },
      // The 3D rooms that lie on the phone; they open in a tab of their own.
      rooms: {
        async load() { this.now = await api('rooms'); },
        state() { return this.now || { rooms: [], size: 0 }; },
        open(page) { root.open('rom/' + encodePath(page), '_blank', 'noopener'); },
        picture(path) { return 'rom/' + encodePath(path); },
      },
      // the phone reads the picture, as in the app
      async ocr(blob) { try { return await api('ocr', { method: 'POST', body: blob }); } catch (e) { return { ok: false, error: e.message }; } },
      assistant: {
        state() { return api('assistant'); },
        addKey(name) { return post('assistant/key', { name }); },
        async forget(name) { await post('assistant/forget', { name }); },
        async decide(id, status, path) { await post('assistant/decide', { id, status, path: path || '' }); },
        async file(name) { const r = await fetch('api/assistant/file?name=' + encodeURIComponent(name), { credentials: 'same-origin' }); if (!r.ok) throw new Error('Fant ikke filen som fulgte med forslaget'); return r.blob(); },
      },
      backup: { native: false },
    };
  }

  /** Looks a barcode up straight from the browser (a computer with the vault folder open). */
  async function webLookup(code) {
    try {
      const r = await fetch('https://api.upcitemdb.com/prod/trial/lookup?upc=' + encodeURIComponent(code));
      if (r.status === 429) return { ok: false, error: 'Dagens grense for oppslag er nådd.' };
      const o = await r.json();
      const it = o.items && o.items[0];
      if (it && it.title) return { ok: true, found: true, name: it.title, brand: it.brand || '', source: 'UPCitemdb' };
    } catch (_) {}
    // the same open register, one for things and one for food and drink
    let reached = false;
    for (const [host, source] of [['openproductsfacts', 'Open Products Facts'], ['openfoodfacts', 'Open Food Facts']]) {
      try {
        const r = await fetch('https://world.' + host + '.org/api/v2/product/' + encodeURIComponent(code) + '.json?fields=product_name,brands');
        const o = await r.json(); reached = true;
        if (o.status === 1 && o.product && o.product.product_name) return { ok: true, found: true, name: o.product.product_name, brand: o.product.brands || '', source };
      } catch (_) {}
    }
    return reached ? { ok: true, found: false } : { ok: false, error: 'Ingen nettforbindelse, eller nettleseren stoppet oppslaget.' };
  }

  /** An ISBN looked up straight from the browser: Open Library, then Google Books. */
  /** Norges Bank's exchange rates, straight from the browser on the computer. */
  async function webRates(cur, date) {
    const end = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? new Date(date + 'T12:00:00Z') : new Date();
    const start = new Date(end.getTime() - 10 * 86400000);
    const d = x => x.toISOString().slice(0, 10);
    try {
      const r = await fetch('https://data.norges-bank.no/api/data/EXR/B.' + encodeURIComponent(cur) + '.NOK.SP?format=csv&locale=en&startPeriod=' + d(start) + '&endPeriod=' + d(end));
      if (r.status === 404) return { ok: true, text: '' };
      if (!r.ok) return { ok: false, error: 'Norges Bank svarte ' + r.status };
      return { ok: true, text: await r.text() };
    } catch (_) { return { ok: false, error: 'Fikk ikke kontakt med Norges Bank' }; }
  }

  async function webBookLookup(isbn) {
    const cover = async url => {
      if (!url) return null;
      try { const r = await fetch(url.replace('http://', 'https://')); if (!r.ok) return null; const b = await r.blob(); if (b.size < 1500 || !/^image\//.test(b.type)) return null; return await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => res(null); f.readAsDataURL(b); }); } catch (_) { return null; }
    };
    let reached = false;
    try {
      const o = await (await fetch('https://openlibrary.org/api/books?bibkeys=ISBN:' + isbn + '&format=json&jscmd=data')).json();
      reached = true;
      const b = o['ISBN:' + isbn];
      if (b && b.title) return { ok: true, found: true, title: b.title, subtitle: b.subtitle || '', authors: (b.authors || []).map(a => a.name).filter(Boolean), year: ((b.publish_date || '').match(/\d{4}/) || [''])[0], cover: await cover(b.cover && (b.cover.large || b.cover.medium)), source: 'Open Library' };
    } catch (_) {}
    try {
      const o = await (await fetch('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn)).json();
      reached = true;
      const v = o.items && o.items[0] && o.items[0].volumeInfo;
      if (v && v.title) return { ok: true, found: true, title: v.title, subtitle: v.subtitle || '', authors: v.authors || [], year: ((v.publishedDate || '').match(/\d{4}/) || [''])[0], cover: await cover(v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)), source: 'Google Books' };
    } catch (_) {}
    return reached ? { ok: true, found: false } : { ok: false, error: 'Ingen nettforbindelse.' };
  }

  // ------------------------------------------------------------------ tests

  function MemoryStore(files) {
    const F = new Map(Object.entries(files || {}).map(([p, v]) => [p, v instanceof Blob ? v : new Blob([v], { type: mimeOf(p) })]));
    const urls = new Map();
    const saved = [];
    return {
      kind: 'memory', files: F, saved, assistant: root.__invAssistant || null, rooms: root.__invRooms || null,
      ocr: (blob, say) => root.Receipt.browserOcr(blob, say),
      lookupBook: webBookLookup,
      info() { return { platform: 'memory', vault: 'Testhvelv' }; },
      async pick() { return { ok: true, name: 'Testhvelv' }; },
      async list() { return [...F.entries()].filter(([p]) => !p.startsWith('.trash/')).map(([p, b]) => ({ p, s: b.size, m: 0 })); },
      url(path) { if (!F.has(path)) return null; if (!urls.has(path)) urls.set(path, URL.createObjectURL(F.get(path))); return urls.get(path); },
      async urlAsync(path) { return this.url(path); },
      async readText(path) { if (!F.has(path)) throw new Error('Fant ikke ' + path); return F.get(path).text(); },
      async readBlob(path) { if (!F.has(path)) throw new Error('Fant ikke ' + path); return F.get(path); },
      async writeText(path, text) { F.set(path, new Blob([text], { type: mimeOf(path) })); urls.delete(path); },
      async writeBlob(path, blob) { F.set(path, blob); urls.delete(path); },
      async exists(path) { return F.has(path); },
      async trash(path) { const t = '.trash/' + path.split('/').pop(); F.set(t, F.get(path)); F.delete(path); return t; },
      async rename(path, name) { const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : ''; F.set(dir + name, F.get(path)); F.delete(path); return dir + name; },
      async move(path, to) { if (F.has(to)) throw new Error('Det finnes allerede en fil som heter ' + to); if (!F.has(path)) throw new Error('Fant ikke ' + path); F.set(to, F.get(path)); F.delete(path); urls.delete(path); return to; },
      async prune() {},
      async save(name, mime, blob) { saved.push({ name, mime, blob }); return { ok: true }; },
      openExternally() {},
      backup: { native: false },
    };
  }

  root.Stores = { AndroidStore, BrowserStore, RemoteStore, probeRemote, MemoryStore, mimeOf, download, blobToBase64 };
})(window);
