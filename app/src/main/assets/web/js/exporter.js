/* Inventarium — exports: an interactive web page in one HTML file, a zip for Obsidian, and (on a
 * computer) a backup zip of the whole vault.
 */
(function (root) {
  'use strict';
  const M = root.Model;

  const fileStamp = d => { const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); };

  function blobToDataUrl(blob) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  }

  /** A picture made smaller for the export: at most [max] px on its longest side, as JPEG (PNG keeps transparency). */
  async function shrink(blob, max, keepAlpha) {
    try {
      const url = URL.createObjectURL(blob);
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      URL.revokeObjectURL(url);
      const k = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      if (!keepAlpha) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL(keepAlpha ? 'image/png' : 'image/jpeg', 0.84);
    } catch (_) {
      return blobToDataUrl(blob);
    }
  }

  async function fontData() {
    const out = {};
    for (const f of ['eb-garamond-latin-500-normal', 'eb-garamond-latin-600-normal', 'eb-garamond-latin-500-italic', 'inter-latin-400-normal', 'inter-latin-600-normal']) {
      try { const r = await fetch('fonts/' + f + '.woff2'); if (r.ok) out[f] = await blobToDataUrl(await r.blob()); } catch (_) {}
    }
    return out;
  }

  // ------------------------------------------------------------------ interactive web page

  /** A thing's history for the page: when (in words), what, and whether it is still going on; oldest first. */
  const histData = it => M.sortHistory(it.history || []).map(e => ({ when: M.historyWhen(e), text: e.text, now: e.to === M.NOW }));

  /**
   * [ctx]: { store, items, settings, logoBlob, includeFiles, renderBody(md) → html, onProgress(done, total) }
   */
  async function html(ctx) {
    const { store, items } = ctx;
    const now = new Date();
    const data = { title: ctx.settings.name || 'Inventarium', owner: ctx.settings.owner || '', stamp: M.stamp(now), logo: null, items: [] };
    if (ctx.logoBlob) data.logo = await shrink(ctx.logoBlob, 600, true);
    let done = 0;
    for (const it of items) {
      const o = {
        name: it.name, value: it.value, valueText: M.kr(it.value), date: it.date || '', dateText: M.dateLong(it.date),
        places: it.places, placeText: M.placeText(it), images: [], receipts: [], originals: [], docs: [], body: ctx.renderBody(it.notes !== undefined ? it.notes : it.body), history: histData(it),
        how: it.how ? M.HOW_NAMES[it.how] : '', newPriceText: it.newPrice !== null && it.newPrice !== undefined ? M.kr(it.newPrice) : '',
        seller: it.seller || '', giver: it.giver || '', occasion: it.how === 'gave' && it.occasion ? M.occasionText(it.occasion, M.giftYear(it)) : '', lapp: it.lapp || '', used: it.how === 'brukt',
        paidText: it.paid !== null && it.paid !== undefined && it.paid !== it.value ? M.kr(it.paid) : '', origPrice: it.origPrice || '',
        serials: (it.serials || []).join(', '), imeis: (it.imeis || []).join(', '),
        care: (it.care || []).join('; '), insured: it.insured || '',
        use: M.isConsumable(it) ? [['Antall', it.count === null ? '' : String(it.count).replace('.', ',')], ['Best før', it.bestBefore ? M.dateLong(it.bestBefore) : ''], ['Årgang', it.vintage], ['Vintype', it.wineType],
          ['Drikkes', [it.drinkFrom, it.drinkTo].filter(Boolean).join('–')], ['Passer til', it.food], ['Servering', it.serve]].filter(x => x[1]).map(x => [x[0], String(x[1])]) : [],
      };
      if (ctx.includeFiles) {
        for (const im of it.images) if (im.path) {
          try { o.images.push(await shrink(await store.readBlob(im.path), 1400)); } catch (_) {}
        }
        for (const [from, to] of [[it.receipts, o.receipts], [it.originals || [], o.originals], [it.docs || [], o.docs]]) for (const r of from) if (r.path) {
          try {
            const b = await store.readBlob(r.path);
            to.push({ name: M.basename(r.path), kind: M.isPdf(r.path) ? 'pdf' : 'image', data: M.isPdf(r.path) ? await blobToDataUrl(new Blob([b], { type: 'application/pdf' })) : await shrink(b, 1800) });
          } catch (_) {}
        } else to.push({ name: r.link, kind: 'missing', data: null });
      }
      data.items.push(o);
      ctx.onProgress && ctx.onProgress(++done, items.length);
    }
    // Collections of things: a part points to its collection ([of]), a collection to its parts and is worth its own
    // price or what they add up to. On the page the parts are folded into their collection.
    items.forEach((it, k) => {
      const p = it.parent ? items.indexOf(it.parent) : -1;
      if (p < 0) return;
      data.items[k].of = p;
      data.items[k].covered = it.parent.value !== null && it.parent.value !== undefined;
      (data.items[p].parts = data.items[p].parts || []).push(k);
    });
    data.items.forEach((o, k) => {
      if (!o.parts) return;
      o.sum = items[k].value === null;
      o.value = M.groupValue(items[k], o.parts.map(n => items[n]));
      o.valueText = M.kr(o.value);
    });
    // Books: for each collection in the export, the books chosen for it; and the books on their own.
    data.collections = [];
    const bookData = async b => ({
      title: b.name, authors: b.authors, year: b.year || '', isbn: b.isbn || '', read: !!b.read, value: b.collection ? null : b.value,
      cover: ctx.includeFiles && b.images.find(x => x.path) ? await store.readBlob(b.images.find(x => x.path).path).then(x => shrink(x, 500)).catch(() => null) : null,
      body: ctx.renderBody(b.notes !== undefined ? b.notes : b.body), history: histData(b),
    });
    for (const g of ctx.bookGroups || []) {
      if (!g.books.length) continue;
      const k = g.item ? items.indexOf(g.item) : -1;
      const c = { name: g.name, item: k, books: [] };
      for (const b of g.books) c.books.push(await bookData(b));
      if (k >= 0) data.items[k].col = data.collections.length;
      data.collections.push(c);
    }
    const fonts = await fontData();
    const fontCss = Object.entries(fonts).map(([k, u]) => {
      const fam = k.startsWith('inter') ? 'Inter' : 'EB Garamond';
      const w = /-(\d{3})-/.exec(k)[1], st = k.endsWith('italic') ? 'italic' : 'normal';
      return `@font-face{font-family:'${fam}';font-style:${st};font-weight:${w};font-display:swap;src:url(${u}) format('woff2')}`;
    }).join('\n');
    // Replaced with functions, so a "$" in the data is never read as a replacement pattern.
    const page = PAGE
      .replace('/*FONTS*/', () => fontCss)
      .replace('__TITLE__', () => escapeHtml(data.title))
      .replace('/*DATA*/null', () => JSON.stringify(data).replace(/</g, '\\u003c'));
    return { blob: new Blob([page], { type: 'text/html' }), name: M.safeName(data.title) + ' ' + fileStamp(now) + '.html' };
  }

  const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ------------------------------------------------------------------ Obsidian zip

  /** [ctx]: { store, items, allPaths, settings, logoBlob, logoPath, filesDir, includeFiles, embedsOf(item) → paths } */
  async function obsidian(ctx) {
    const { store, items } = ctx;
    const zip = new root.JSZip();
    const now = new Date();
    const added = new Set();
    const add = async p => { if (!p || added.has(p)) return; added.add(p); try { zip.file(p, await store.readBlob(p)); } catch (_) {} };
    for (const it of items) {
      await add(it.path);
      if (ctx.includeFiles) {
        for (const f of [...it.images, ...it.receipts, ...(it.originals || []), ...(it.docs || []), ...M.threeFiles(it)]) await add(f.path);
        for (const p of ctx.embedsOf(it)) await add(p);
      }
    }
    for (const b of ctx.books || []) {
      await add(b.path);
      if (ctx.includeFiles) for (const f of [...b.images, ...b.receipts, ...(b.originals || []), ...M.threeFiles(b)]) await add(f.path);
    }
    if ((ctx.books || []).length && !ctx.allPaths.some(p => /(^|\/)Bøker\.base$/i.test(p))) {
      zip.file(M.join(M.dirname(ctx.booksDir || 'Bøker'), 'Bøker.base'), BOOKS_BASE.replace('__DIR__', () => ctx.booksDir || 'Bøker'));
    }
    const bases = ctx.allPaths.filter(p => /\.base$/i.test(p));
    for (const b of bases) await add(b);
    const title = ctx.settings.name || 'Inventarium';
    const dir = M.dirname(ctx.items.length ? M.container(ctx.items[0].path) : '');
    let logoLine = '';
    if (ctx.logoBlob) {
      const lp = M.join(ctx.filesDir, M.safeName(title) + '-logo.' + (M.ext(ctx.logoPath || '') || 'png'));
      zip.file(lp, ctx.logoBlob); logoLine = '![[' + M.basename(lp) + '|160]]\n\n';
    }
    const total = M.kr(M.total(items));
    const iso = now.toISOString().slice(0, 16);
    const cover = '---\ntags:\n  - Inventarium-eksport\neksportert: ' + iso + '\n---\n' + logoLine +
      (ctx.settings.owner ? ctx.settings.owner + '\n\n' : '') + '# ' + title + '\n\n*Eksportert ' + M.stamp(now) + '*\n\n' + items.length + ' eiendeler, samlet verdi ' + total + '.\n\n' +
      (bases.length ? '![[' + M.basename(bases[0]) + ']]\n' : items.map(i => '- [[' + i.name + ']]').join('\n') + '\n');
    zip.file(M.join(dir, M.safeName(title) + ' - eksport.md'), cover);
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    return { blob, name: M.safeName(title) + ' for Obsidian ' + fileStamp(now) + '.zip' };
  }

  /** An Obsidian Bases view of every book: a table, and covers as cards. */
  const BOOKS_BASE = `filters:
  and:
    - file.inFolder("__DIR__")
    - file.hasTag("Bok")
views:
  - type: table
    name: Alle bøker
    order:
      - file.name
      - Forfatter
      - Utgitt
      - Samling
      - Lest
      - ISBN
    sort:
      - property: Forfatter
        direction: ASC
  - type: cards
    name: Omslag
    image: note.Photo
    cardSize: 140
    imageAspectRatio: 1.5
    imageFit: cover
`;

  // ------------------------------------------------------------------ backup on a computer

  async function backupZip(store, onProgress) {
    const files = await store.list();
    const zip = new root.JSZip();
    let n = 0;
    for (const f of files) {
      zip.file(f.p, await store.readBlob(f.p), f.m ? { date: new Date(f.m) } : undefined);
      onProgress && onProgress(++n, files.length);
    }
    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    return { blob, name: 'Inventarium-backup-' + fileStamp(new Date()) + '.zip', files: files.length };
  }

  async function restoreZip(store, file) {
    const zip = await root.JSZip.loadAsync(file);
    let n = 0;
    for (const e of Object.values(zip.files)) {
      const p = e.name.replace(/\\/g, '/').replace(/^\/+/, '');
      if (e.dir || !p || p.split('/').some(s => s === '..' || s === '')) continue;
      await store.writeBlob(p, await e.async('blob'));
      n++;
    }
    return n;
  }

  // ------------------------------------------------------------------ the exported page

  const PAGE = `<!doctype html>
<html lang="nb">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>__TITLE__</title>
<style>
/*FONTS*/
:root{color-scheme:light dark;--ground:#F1F2F0;--paper:#fff;--ink:#0E1D23;--ink2:#34464D;--soft:#5B6A70;--rule:#D9DDDB;--rule2:#EBEDEC;--field:#C6CCCA;--mute:#E4E7E5;--hover:#F6F7F5;--well:#fff;--gules:#A8202B;--tint:#F8E7E6;--or:#F2C200;--or-ink:#8A6A0E;--line:#0E1D23;--warn:#7A5A00;--warnbg:#FBF0C8;--spine:#7E1820;--book:#A8202B}
@media (prefers-color-scheme:dark){:root{--ground:#0A171C;--paper:#12232A;--ink:#ECEAE3;--ink2:#C6CDCB;--soft:#93A2A6;--rule:#25383E;--rule2:#1B2D33;--field:#364B51;--mute:#1E3137;--hover:#172A31;--well:#fff;--gules:#E0646C;--tint:#3A1D22;--or:#E9C24A;--or-ink:#E9C24A;--line:#E9C24A;--warn:#E9C24A;--warnbg:#33290B;--spine:#6E141B;--book:#9A1E28}}
*{box-sizing:border-box}
body{margin:0;background:var(--ground);color:var(--ink);font:15px/1.45 Inter,system-ui,sans-serif}
.serif{font-family:'EB Garamond',Georgia,serif}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:2px solid var(--gules);outline-offset:2px}
.cover{background:var(--paper);border-top:6px solid var(--or);box-shadow:inset 0 1px 0 var(--line);border-bottom:1px solid var(--rule);padding:40px 24px 28px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:6px}
.cover img{max-width:120px;max-height:140px}
.cover h1{margin:8px 0 0;font:600 44px/1 'EB Garamond',Georgia,serif}
.cover .owner{margin-top:10px;font:500 24px/1.1 'EB Garamond',Georgia,serif;color:var(--or-ink)}
.cover .owner+h1{margin-top:0}
.cover .when{font:italic 500 20px 'EB Garamond',Georgia,serif;color:var(--ink2)}
.cover .sum{color:var(--soft);font-size:14px}
.wrap{max-width:1180px;margin:0 auto;padding:20px 20px 60px}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:12px}
.search{flex:1 1 240px;height:42px;padding:0 16px;border:1px solid var(--field);border-radius:21px;background:var(--paper)}
select{height:42px;border:1px solid var(--field);border-radius:21px;background:var(--paper);padding:0 12px}
.seg{display:flex;padding:3px;border-radius:21px;background:var(--mute)}
.seg button{height:36px;padding:0 14px;border:0;border-radius:18px;background:transparent}
.seg button[aria-pressed=true]{background:var(--paper);font-weight:600}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
.chip{height:34px;padding:0 14px;border-radius:17px;border:1px solid var(--field);background:var(--paper)}
.chip[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:var(--paper)}
.count{color:var(--soft);font-size:13px;margin:0 0 12px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:14px}
.card{display:flex;flex-direction:column;background:var(--paper);border:1px solid var(--rule);border-radius:14px;overflow:hidden;text-align:left;padding:0}
.card .ph{height:160px;background:var(--well);display:flex;align-items:center;justify-content:center;border-bottom:1px solid var(--rule2);position:relative}
.card .ph img{max-width:88%;max-height:88%;object-fit:contain}
.card .nm{padding:10px 12px 4px;font:600 17px/1.15 'EB Garamond',Georgia,serif;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.card .mt{padding:0 12px 12px;display:flex;justify-content:space-between;font-size:13px}
.card .mt b{font-variant-numeric:tabular-nums}
.muted{color:var(--soft)}
table{width:100%;border-collapse:collapse;background:var(--paper);border:1px solid var(--rule);border-radius:14px;overflow:hidden}
th{text-align:left;font-size:12px;color:var(--soft);padding:10px 12px;border-bottom:1px solid var(--rule)}
td{padding:8px 12px;border-bottom:1px solid var(--rule2);vertical-align:middle}
td.n{font:600 17px 'EB Garamond',Georgia,serif}
td.v,th.v{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
tr.row{cursor:pointer}tr.row:hover{background:var(--hover)}
.tablebox{overflow-x:auto}
.places{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;margin:28px 0 0}
.places div{background:var(--paper);border:1px solid var(--rule);border-radius:12px;padding:12px 14px}
.places b{display:block;font:600 18px 'EB Garamond',Georgia,serif}
dialog{border:1px solid var(--rule);background:var(--paper);color:var(--ink);border-radius:16px;padding:0;max-width:760px;width:calc(100% - 24px);max-height:calc(100% - 24px);position:fixed;inset:0;margin:auto;height:fit-content;overflow:auto;overscroll-behavior:contain;z-index:1001}
dialog:not([open]){display:none}
dialog::backdrop{background:rgba(21,25,30,.55)}
.dlgbg{position:fixed;inset:0;background:rgba(21,25,30,.55);z-index:1000}
html.dlgopen,html.dlgopen body{overflow:hidden}
.dlg{display:flex;flex-direction:column}
.dlg .top{display:flex;justify-content:space-between;align-items:center;padding:8px 8px 8px 20px;border-bottom:1px solid var(--rule)}
.close{width:44px;height:44px;border:0;background:transparent;color:var(--ink);font-size:26px;line-height:1}
.gal{background:var(--well);display:flex;flex-direction:column;align-items:center;padding:12px 0}
.gal .big{height:340px;max-width:100%;display:flex;align-items:center;justify-content:center}
.gal .big img{max-height:340px;max-width:100%;object-fit:contain}
.thumbs{display:flex;gap:8px;padding:10px 16px 0;flex-wrap:wrap}
.thumbs button{width:56px;height:56px;padding:0;border:1px solid var(--rule);border-radius:9px;background:var(--well);overflow:hidden}
.thumbs button[aria-current=true]{border:2px solid var(--gules)}
.thumbs img{width:100%;height:100%;object-fit:contain}
.info{padding:18px 20px 22px;display:flex;flex-direction:column;gap:14px}
.info h2{margin:0;font:600 30px/1.1 'EB Garamond',Georgia,serif}
.info .val{font:500 24px 'EB Garamond',Georgia,serif}
dl{margin:0;display:grid;grid-template-columns:120px 1fr;row-gap:8px}
dt{color:var(--soft)}dd{margin:0}
.rc{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--rule);border-radius:12px;background:var(--paper);text-decoration:none;color:inherit}
.rc .tag{width:36px;height:44px;border-radius:6px;background:var(--tint);color:var(--gules);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:600;flex:none}
.rc.missing .tag{background:var(--warnbg);color:var(--warn)}
.lapp{margin:12px 0;padding:12px 16px;background:#FFF8DC;color:#2E2A1E;border-radius:2px;box-shadow:0 6px 14px -8px rgba(0,0,0,.35);transform:rotate(-.6deg)}
.lapp blockquote{margin:0;font-style:italic;font-size:18px;line-height:1.4;white-space:pre-wrap;font-family:'EB Garamond',Georgia,serif}
.lapp figcaption{margin-top:6px;font-size:13px;text-align:right;color:#6B5E3A}
.body{font:18px/1.5 'EB Garamond',Georgia,serif}
.tl{list-style:none;margin:0;padding:0}
.tl li{position:relative;padding:0 0 12px 22px}
.tl li::before{content:'';position:absolute;left:4px;top:6px;bottom:-4px;width:2px;background:var(--rule,#D9DDDB)}
.tl li:last-child::before{display:none}
.tl li::after{content:'';position:absolute;left:0;top:4px;width:6px;height:6px;border-radius:50%;background:#fff;border:2px solid #A8202B}
.tl li.now::after{background:#A8202B}
.tl .w{font-size:13px;font-weight:600}
.tl .w b{margin-left:6px;font-size:11px;padding:1px 7px;border-radius:9px;background:#F8E7E6;color:#A8202B}
.tl .t{font:17px/1.35 'EB Garamond',Georgia,serif}
.body img{max-width:100%}
iframe.pdf{width:100%;height:70vh;border:1px solid var(--rule);border-radius:10px}
.foot{margin-top:40px;color:var(--soft);font-size:12px;text-align:center}
[hidden]{display:none!important}
h2.colh{font:600 26px 'EB Garamond',Georgia,serif;margin:36px 0 12px}
.cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.colcard{display:flex;gap:12px;align-items:center;text-align:left;background:var(--paper);border:1px solid var(--rule);border-radius:14px;padding:12px}
.colcard .stack{display:flex;flex:none}
.colcard .stack span{width:34px;height:50px;margin-right:-14px;border-radius:2px 4px 4px 2px;box-shadow:0 1px 4px rgba(21,25,30,.25)}
.colcard b{display:block;font:600 18px/1.15 'EB Garamond',Georgia,serif}
.back{border:0;background:none;color:var(--gules);font-weight:600;padding:8px 0;margin-bottom:6px}
.bgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:20px 16px}
.bk{display:flex;flex-direction:column;gap:3px;text-align:left;border:0;background:none;padding:0}
.cv{aspect-ratio:2/3;width:100%;border-radius:4px 8px 8px 4px;overflow:hidden;background:linear-gradient(90deg,var(--spine) 0 6%,var(--or) 6% 7.2%,var(--book) 7.2%);color:#fff;display:flex;flex-direction:column;justify-content:space-between;padding:12px 10px 10px 14px;box-shadow:0 4px 12px rgba(21,25,30,.14);margin-bottom:6px}
.cv.img{padding:0;background:var(--well)}.cv img{width:100%;height:100%;object-fit:cover}
.cv .t{font:600 15px/1.15 'EB Garamond',Georgia,serif}.cv .a{font-size:10px;border-top:1px solid #F2C200;padding-top:4px;opacity:.9}
.bk .bt{font:600 15px/1.2 'EB Garamond',Georgia,serif}.bk .ba{font-size:12px;color:var(--soft)}
.lest{font-size:11px;font-weight:600;color:var(--gules)}
.grid.parts{grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}.grid.parts .card .ph{height:110px}
.colbtn{align-self:flex-start;height:40px;padding:0 16px;border-radius:20px;border:1px solid var(--field);background:var(--paper);font-weight:500}
@media (max-width:600px){.cover h1{font-size:36px}.gal .big{height:240px}.gal .big img{max-height:240px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media print{.bar,.chips{display:none}body{background:#fff}.card{break-inside:avoid}}
</style>
</head>
<body>
<header class="cover" id="cover"></header>
<main class="wrap">
  <div class="bar">
    <input class="search" id="q" type="search" placeholder="Søk i eiendeler" aria-label="Søk">
    <select id="sort" aria-label="Sortering">
      <option value="value-desc">Verdi, høyest først</option><option value="value-asc">Verdi, lavest først</option>
      <option value="name">Navn, A–Å</option><option value="date-desc">Anskaffet, nyeste først</option>
    </select>
    <div class="seg" role="group" aria-label="Visning"><button id="vCards" aria-pressed="true">Kort</button><button id="vTable" aria-pressed="false">Tabell</button></div>
  </div>
  <div class="chips" id="chips"></div>
  <p class="count" id="count"></p>
  <div id="list"></div>
  <div class="places" id="places"></div>
  <section id="colsec" hidden><h2 class="colh">Samlinger og bøker</h2><div class="cols" id="cols"></div></section>
  <p class="foot" id="foot"></p>
</main>
<main class="wrap" id="colpage" hidden></main>
<div class="dlgbg" id="dlgbg" hidden></div>
<dialog id="dlg"></dialog>
<script>
const D = /*DATA*/null;
const $ = s => document.querySelector(s);
const el = (t, a, ...k) => { const e = document.createElement(t); for (const x in a || {}) { if (x === 'class') e.className = a[x]; else if (x.startsWith('on')) e.addEventListener(x.slice(2), a[x]); else if (a[x] !== null && a[x] !== undefined) e.setAttribute(x, a[x]); } for (const c of k.flat()) if (c !== null && c !== undefined) e.append(c.nodeType ? c : document.createTextNode(c)); return e; };
const nf = new Intl.NumberFormat('nb-NO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const nf2 = new Intl.NumberFormat('nb-NO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const kr = n => n === null || n === undefined ? '–' : (Number.isInteger(n) ? nf.format(n) : nf2.format(n)) + '\\u00a0kr';
const S = { q: '', place: null, sort: 'value-desc', view: 'cards' };
const TOP = D.items.filter(i => i.of === undefined);
const total = TOP.reduce((s, i) => s + (i.value || 0), 0);
const imgs = i => i.images.length || i.of === undefined ? i.images : D.items[i.of].images;
const rcs = i => i.receipts.length || i.of === undefined ? i.receipts : D.items[i.of].receipts;
const sub = i => i.parts ? i.parts.length + (i.parts.length === 1 ? ' del' : ' deler') : i.of !== undefined ? 'Del av ' + D.items[i.of].name : i.places.join(', ');
const shield = () => { const s = document.createElement('div'); s.innerHTML = '<svg viewBox="0 0 40 48" width="64" height="77" role="img" aria-label="Våpenskjold"><path d="M2 2h36v20c0 13-8 20-18 24C10 42 2 35 2 22z" fill="#DA202C"/><path d="M2 2h36v10H2z" fill="#FFD500"/><path d="M2 2h36v20c0 13-8 20-18 24C10 42 2 35 2 22z" fill="none" stroke="#00181F" stroke-width="2"/></svg>'; return s.firstChild; };
$('#cover').append(D.logo ? el('img', { src: D.logo, alt: '' }) : shield(), D.owner ? el('div', { class: 'owner' }, D.owner) : '', el('h1', {}, D.title), el('div', { class: 'when' }, 'eksportert ' + D.stamp), el('div', { class: 'sum' }, TOP.length + ' eiendeler, samlet verdi ' + kr(total)));
$('#foot').textContent = 'Laget med Inventarium, ' + D.stamp + '.';
const places = {}; for (const i of TOP) for (const p of i.places) { places[p] = places[p] || { n: 0, v: 0 }; places[p].n++; places[p].v += i.value || 0; }
function chips() {
  const c = $('#chips'); c.innerHTML = '';
  c.append(el('button', { class: 'chip', 'aria-pressed': String(!S.place), onclick: () => { S.place = null; draw(); } }, 'Alle ' + TOP.length));
  for (const p of Object.keys(places)) c.append(el('button', { class: 'chip', 'aria-pressed': String(S.place === p), onclick: () => { S.place = p; draw(); } }, p + ' ' + places[p].n));
  const pl = $('#places'); pl.innerHTML = '';
  for (const p of Object.keys(places)) pl.append(el('div', {}, el('span', { class: 'muted' }, p + ', ' + places[p].n + ' eiendeler'), el('b', {}, kr(places[p].v))));
}
const SORT = { 'value-desc': (a, b) => (b.value ?? -1) - (a.value ?? -1), 'value-asc': (a, b) => (a.value ?? 1e15) - (b.value ?? 1e15), name: (a, b) => a.name.localeCompare(b.name, 'nb'), 'date-desc': (a, b) => (b.date || '').localeCompare(a.date || '') };
function shown() {
  const q = S.q.toLowerCase().split(/\\s+/).filter(Boolean);
  return (q.length ? D.items : TOP).filter(i => (!S.place || i.places.includes(S.place)) && q.every(w => (i.name + ' ' + i.places.join(' ') + ' ' + (i.placeText || '')).toLowerCase().includes(w))).sort(SORT[S.sort]);
}
function draw() {
  chips();
  const list = shown(), box = $('#list'); box.innerHTML = '';
  $('#count').textContent = list.length + ' av ' + TOP.length + ' eiendeler, ' + kr(list.reduce((s, i) => s + (i.of !== undefined && (i.covered || list.includes(D.items[i.of])) ? 0 : i.value || 0), 0));
  $('#vCards').setAttribute('aria-pressed', String(S.view === 'cards')); $('#vTable').setAttribute('aria-pressed', String(S.view === 'table'));
  if (S.view === 'cards') {
    const g = el('div', { class: 'grid' });
    for (const i of list) g.append(card(i));
    box.append(g);
  } else {
    const t = el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Navn'), el('th', { class: 'v' }, 'Verdi (kr)'), el('th', {}, 'Plassering'), el('th', {}, 'Anskaffet'))));
    const tb = el('tbody');
    for (const i of list) tb.append(el('tr', { class: 'row', tabindex: '0', onclick: () => open(i), onkeydown: e => { if (e.key === 'Enter') open(i); } }, el('td', { class: 'n' }, i.name, i.parts || i.of !== undefined ? el('span', { class: 'muted', style: 'display:block;font:400 12px Inter,system-ui,sans-serif' }, sub(i)) : ''), el('td', { class: 'v' }, i.value === null ? '–' : (Number.isInteger(i.value) ? nf.format(i.value) : nf2.format(i.value))), el('td', {}, i.places.join(', ')), el('td', {}, i.dateText || '–')));
    t.append(tb); box.append(el('div', { class: 'tablebox' }, t));
  }
}
function card(i, inside) { const im = imgs(i)[0]; return el('button', { class: 'card', onclick: () => open(i) }, el('span', { class: 'ph' }, im ? el('img', { src: im, alt: '' }) : el('span', { class: 'muted' }, 'Uten bilde')), el('span', { class: 'nm' }, i.name), el('span', { class: 'mt' }, el('b', {}, kr(i.value)), el('span', { class: 'muted' }, inside ? i.places.join(', ') : sub(i)))); }
// Detaljvinduet skal alltid legge seg over det du ser på. Nettlesere og filvisere uten <dialog>
// (eller uten showModal) viste det ellers nederst på siden, så da lager vi overlegget selv.
function showDlg() {
  const d = $('#dlg');
  document.documentElement.classList.add('dlgopen');
  if (typeof d.showModal === 'function') { try { if (!d.open) d.showModal(); d.scrollTop = 0; return; } catch (e) { /* faller tilbake */ } }
  d.setAttribute('open', ''); $('#dlgbg').hidden = false; d.scrollTop = 0;
  const f = d.querySelector('.close'); if (f) f.focus();
}
function closeDlg() {
  const d = $('#dlg');
  if (typeof d.close === 'function' && d.open) d.close(); else d.removeAttribute('open');
  $('#dlgbg').hidden = true; document.documentElement.classList.remove('dlgopen');
}
$('#dlg').addEventListener('close', closeDlg);
$('#dlg').addEventListener('click', e => { if (e.target === e.currentTarget) closeDlg(); });
$('#dlgbg').addEventListener('click', closeDlg);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#dlg').hasAttribute('open')) { e.preventDefault(); closeDlg(); } });
function pdfUrl(d) { const b = atob(d.split(',')[1]); const u = new Uint8Array(b.length); for (let k = 0; k < b.length; k++) u[k] = b.charCodeAt(k); return URL.createObjectURL(new Blob([u], { type: 'application/pdf' })); }
function open(i) {
  const d = $('#dlg'); d.innerHTML = '';
  let cur = 0;
  const big = el('div', { class: 'big' });
  const th = el('div', { class: 'thumbs' });
  const pics = imgs(i), recs = rcs(i);
  const show = k => { cur = k; big.innerHTML = ''; if (pics[k]) big.append(el('img', { src: pics[k], alt: i.name + ', bilde ' + (k + 1) })); [...th.children].forEach((b, n) => b.setAttribute('aria-current', String(n === k))); };
  pics.forEach((src, k) => th.append(el('button', { 'aria-label': 'Bilde ' + (k + 1), onclick: () => show(k) }, el('img', { src, alt: '' }))));
  const files = list => {
    const rc = el('div', { style: 'display:flex;flex-direction:column;gap:8px' });
    for (const r of list) {
      if (r.kind === 'missing') { rc.append(el('div', { class: 'rc missing' }, el('span', { class: 'tag' }, 'Mangler'), el('span', {}, r.name))); continue; }
      const view = el('div');
      const a = el('a', { class: 'rc', href: '#', onclick: e => { e.preventDefault(); if (view.childNodes.length) { view.innerHTML = ''; return; } view.append(r.kind === 'pdf' ? el('iframe', { class: 'pdf', src: pdfUrl(r.data), title: r.name }) : el('img', { src: r.data, alt: r.name, style: 'max-width:100%' })); } }, el('span', { class: 'tag' }, r.kind === 'pdf' ? 'PDF' : 'Bilde'), el('span', {}, r.name));
      const dl = el('a', { href: r.data, download: r.name, style: 'font-size:13px' }, 'Last ned');
      rc.append(a, dl, view);
    }
    return rc;
  };
  const rc = files(recs);
  const acq = [];
  for (const [k, v] of i.use || []) acq.push(el('dt', {}, k), el('dd', {}, v));
  if (i.care) acq.push(el('dt', {}, 'Vedlikehold'), el('dd', {}, i.care));
  if (i.insured) acq.push(el('dt', {}, 'Egen forsikring'), el('dd', {}, i.insured));
  if (i.serials) acq.push(el('dt', {}, 'Serienummer'), el('dd', {}, i.serials));
  if (i.imeis) acq.push(el('dt', {}, 'IMEI'), el('dd', {}, i.imeis));
  if (i.how) acq.push(el('dt', {}, 'Anskaffet som'), el('dd', {}, i.how));
  if (i.newPriceText) acq.push(el('dt', {}, 'Nypris'), el('dd', {}, i.newPriceText));
  if (i.seller) acq.push(el('dt', {}, 'Kjøpt fra'), el('dd', {}, i.seller));
  if (i.giver) acq.push(el('dt', {}, 'Gave fra'), el('dd', {}, i.giver));
  if (i.occasion) acq.push(el('dt', {}, 'Anledning'), el('dd', {}, i.occasion));
  if (i.paidText) acq.push(el('dt', {}, 'Betalt'), el('dd', {}, i.paidText));
  if (i.origPrice) acq.push(el('dt', {}, 'Pris på kvitteringen'), el('dd', {}, i.origPrice));
  const body = el('div', { class: 'body' }); body.innerHTML = i.body;
  d.append(el('div', { class: 'dlg' },
    el('div', { class: 'top' }, el('span', { class: 'muted' }, D.title), el('button', { class: 'close', 'aria-label': 'Lukk', onclick: closeDlg }, '×')),
    pics.length ? el('div', { class: 'gal' }, big, pics.length > 1 ? th : '') : '',
    el('div', { class: 'info' }, el('h2', {}, i.name), el('div', { class: 'val' }, kr(i.value)),
      i.parts && i.sum && i.value !== null ? el('div', { class: 'muted', style: 'font-size:13px;margin-top:-10px' }, 'Samlet verdi av ' + sub(i)) : '',
      i.of !== undefined ? el('button', { class: 'colbtn', onclick: () => open(D.items[i.of]) }, 'Del av samlingen ' + D.items[i.of].name + (i.covered ? ', som har en pris for alt' : '')) : '',
      el('dl', {}, el('dt', {}, 'Plassering'), el('dd', {}, i.placeText || i.places.join(', ') || '–'), el('dt', {}, 'Anskaffet'), el('dd', {}, i.dateText || 'Ikke oppgitt'), ...acq),
      i.lapp ? el('figure', { class: 'lapp' }, el('blockquote', {}, i.lapp), i.giver ? el('figcaption', {}, 'Fra ' + i.giver) : '') : '',
      recs && recs.length ? el('div', {}, el('div', { class: 'muted', style: 'font-size:13px;margin-bottom:6px' }, recs !== i.receipts ? 'Kvittering, felles for samlingen' : i.used ? 'Kvittering for kjøpet' : 'Kvittering'), rc) : '',
      i.originals && i.originals.length ? el('div', {}, el('div', { class: 'muted', style: 'font-size:13px;margin-bottom:6px' }, 'Original kvittering (fra første eier)'), files(i.originals)) : '',
      i.docs && i.docs.length ? el('div', {}, el('div', { class: 'muted', style: 'font-size:13px;margin-bottom:6px' }, 'Dokumenter'), files(i.docs)) : '',
      i.parts ? el('div', {}, el('div', { class: 'muted', style: 'font-size:13px;margin-bottom:6px' }, 'Inneholder'), el('div', { class: 'grid parts' }, i.parts.map(n => card(D.items[n], true)))) : '',
      i.col !== undefined ? el('button', { class: 'colbtn', onclick: () => { closeDlg(); location.hash = 'samling-' + i.col; } }, 'Vis bøkene i samlingen (' + COLS[i.col].books.length + ')') : '',
      hist(i.history),
      i.body.trim() ? body : '')));
  if (pics.length) show(0);
  showDlg();
}
const COLS = D.collections || [];
const cover = b => b.cover ? el('span', { class: 'cv img' }, el('img', { src: b.cover, alt: '' })) : el('span', { class: 'cv' }, el('span', { class: 't' }, b.title), el('span', { class: 'a' }, b.authors[0] || ''));
if (COLS.length) {
  $('#colsec').hidden = false;
  COLS.forEach((c, k) => $('#cols').append(el('button', { class: 'colcard', onclick: () => { location.hash = 'samling-' + k; } },
    el('span', { class: 'stack' }, c.books.slice(0, 3).map(b => b.cover ? el('span', { style: 'background:#fff center/cover url(' + b.cover + ')' }) : el('span', { style: 'background:#A8202B' }))),
    el('span', { style: 'margin-left:18px' }, el('b', {}, c.name), el('span', { class: 'muted', style: 'font-size:13px' }, c.books.length + (c.books.length === 1 ? ' bok' : ' bøker') + ', ' + c.books.filter(b => b.read).length + ' lest')))));
}
function hist(list) {
  if (!list || !list.length) return '';
  return el('div', {}, el('div', { class: 'muted', style: 'font-size:13px;margin-bottom:6px' }, 'Historikk'),
    el('ol', { class: 'tl' }, list.map(e => el('li', { class: e.now ? 'now' : '' }, el('div', { class: 'w' }, e.when || 'Uten dato', e.now ? el('b', {}, 'Pågår') : ''), el('div', { class: 't' }, e.text)))));
}
function openBook(b, c) {
  const d = $('#dlg'); d.innerHTML = '';
  const body = el('div', { class: 'body' }); body.innerHTML = b.body || '';
  d.append(el('div', { class: 'dlg' },
    el('div', { class: 'top' }, el('span', { class: 'muted' }, c.name), el('button', { class: 'close', 'aria-label': 'Lukk', onclick: closeDlg }, '×')),
    el('div', { class: 'info', style: 'flex-direction:row;gap:18px;align-items:flex-start' }, el('div', { style: 'width:120px;flex:none' }, cover(b)),
      el('div', { style: 'display:flex;flex-direction:column;gap:10px' }, el('h2', {}, b.title), el('div', { class: 'val' }, b.authors.join(', ')),
        el('dl', {}, el('dt', {}, 'Utgitt'), el('dd', {}, b.year || '–'), el('dt', {}, 'ISBN'), el('dd', {}, b.isbn || '–'), el('dt', {}, 'Lest'), el('dd', {}, b.read ? 'Ja' : 'Nei'),
          b.value !== null && b.value !== undefined ? [el('dt', {}, 'Verdi'), el('dd', {}, kr(b.value))] : null),
        hist(b.history),
        (b.body || '').trim() ? body : ''))));
  showDlg();
}
function colPage() {
  const m = /^#samling-(\\d+)$/.exec(location.hash);
  const c = m ? COLS[Number(m[1])] : null;
  $('main.wrap').hidden = !!c; $('#colpage').hidden = !c; $('#cover').hidden = !!c;
  if (!c) return;
  const p = $('#colpage'); p.innerHTML = '';
  p.append(el('button', { class: 'back', onclick: () => { history.length > 1 ? history.back() : (location.hash = ''); } }, '‹ Tilbake til ' + D.title),
    el('h2', { class: 'colh', style: 'margin-top:4px' }, c.name),
    el('p', { class: 'count' }, c.books.length + (c.books.length === 1 ? ' bok' : ' bøker') + ', ' + c.books.filter(b => b.read).length + ' lest' + (c.item >= 0 ? '' : '')),
    c.item >= 0 ? el('button', { class: 'colbtn', style: 'margin-bottom:18px', onclick: () => open(D.items[c.item]) }, 'Kvittering og detaljer for samlingen') : '',
    el('div', { class: 'bgrid' }, c.books.map(b => el('button', { class: 'bk', onclick: () => openBook(b, c) }, cover(b), el('span', { class: 'bt' }, b.title), el('span', { class: 'ba' }, [b.authors.join(', '), b.year].filter(Boolean).join(', ')), b.read ? el('span', { class: 'lest' }, '✓ Lest') : ''))));
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', colPage);
colPage();
$('#q').addEventListener('input', e => { S.q = e.target.value; draw(); });
$('#sort').addEventListener('change', e => { S.sort = e.target.value; draw(); });
$('#vCards').addEventListener('click', () => { S.view = 'cards'; draw(); });
$('#vTable').addEventListener('click', () => { S.view = 'table'; draw(); });
draw();
</` + `script>
</body>
</html>`;

  root.Exporter = { html, obsidian, backupZip, restoreZip, shrink, fileStamp, fontData, blobToDataUrl };
})(window);
