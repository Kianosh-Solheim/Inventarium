/* Inventarium — pages made for paper: the insurance report (saved as PDF from the print dialog) and the
 * sheet of QR labels. Also the small SVG charts on the statistics page.
 */
(function (root) {
  'use strict';
  const M = root.Model;
  const X = root.Exporter;

  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  async function fontCss() {
    const fonts = await X.fontData();
    return Object.entries(fonts).map(([k, u]) => {
      const fam = k.startsWith('inter') ? 'Inter' : 'EB Garamond';
      const w = /-(\d{3})-/.exec(k)[1], st = k.endsWith('italic') ? 'italic' : 'normal';
      return `@font-face{font-family:'${fam}';font-style:${st};font-weight:${w};src:url(${u}) format('woff2')}`;
    }).join('\n');
  }

  const SHIELD = '<svg viewBox="0 0 40 48" width="100%" height="100%"><path d="M2 2h36v20c0 13-8 20-18 24C10 42 2 35 2 22z" fill="#DA202C"/><path d="M2 2h36v10H2z" fill="#FFD500"/><path d="M2 2h36v20c0 13-8 20-18 24C10 42 2 35 2 22z" fill="none" stroke="#00181F" stroke-width="2"/></svg>';

  /** The pages of a PDF as JPEG data URLs (at most [maxPages]), for printing. */
  async function pdfPages(blob, maxPages, width) {
    const lib = root.pdfjsLib;
    if (!lib) return { pages: [], more: 0 };
    lib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    const out = [];
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      const page = await doc.getPage(n);
      const vp1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: width / vp1.width });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: g, viewport: vp }).promise;
      out.push(c.toDataURL('image/jpeg', 0.8));
    }
    return { pages: out, more: Math.max(0, doc.numPages - maxPages) };
  }

  const PRINT_CSS = `
@page{size:A4;margin:16mm 15mm 18mm}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font:10pt/1.45 Inter,system-ui,sans-serif;color:#0E1D23;background:#fff}
h1,h2,h3{font-family:'EB Garamond',Georgia,serif;font-weight:600;margin:0;line-height:1.15}
.num{font-variant-numeric:tabular-nums}
.soft{color:#5B6A70}
.cover{min-height:250mm;border-top:3mm solid #F2C200;box-shadow:inset 0 .4mm 0 #0E1D23;padding-top:10mm;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:6mm;page-break-after:always}
.cover .crest{width:30mm;height:36mm}
.cover .crest img{width:100%;height:100%;object-fit:contain}
.cover h1{font-size:34pt}
.cover .owner{font-family:'EB Garamond',Georgia,serif;font-size:17pt;font-weight:500;color:#8A6A0E;margin-bottom:-5mm}
.cover .sub{font-family:'EB Garamond',Georgia,serif;font-size:16pt;font-style:italic;color:#5B6A70}
.cover dl{display:grid;grid-template-columns:auto auto;gap:2mm 10mm;margin:6mm 0 0;font-size:11pt}
.cover dt{color:#5B6A70}.cover dd{margin:0;font-weight:600;text-align:right}
.cover .note{max-width:150mm;color:#5B6A70;font-size:9pt;margin-top:10mm}
.cover dl.claim{grid-template-columns:38mm 1fr;margin:0;font-size:11pt;max-width:160mm}.cover dl.claim dd{text-align:left}
.cover .what{max-width:160mm;font-size:10.5pt;border-left:1mm solid #A8202B;padding-left:4mm}.cover .what p{margin:1mm 0 0}
h2.sec{font-size:16pt;margin:0 0 4mm}
table{width:100%;border-collapse:collapse;font-size:8.5pt}
th{text-align:left;font-weight:600;color:#5B6A70;border-bottom:1px solid #0E1D23;padding:1.5mm 2mm}
td{border-bottom:1px solid #D9DDDB;padding:1.5mm 2mm;vertical-align:top}
td.r,th.r{text-align:right}
tfoot td{font-weight:600;border-bottom:0;border-top:1px solid #0E1D23}
tr{page-break-inside:avoid}
.summary{page-break-after:always}
.group{margin-top:6mm}
.item{page-break-before:always}
.item h2{font-size:20pt;margin-bottom:1mm}
.item .val{font-size:13pt;font-weight:600}
.photos{display:flex;gap:3mm;margin:4mm 0}
.photos img{height:62mm;max-width:100%;object-fit:contain;border:1px solid #D9DDDB;border-radius:2mm;background:#F1F2F0}
.photos.many img{height:44mm;max-width:58mm}
.facts{display:grid;grid-template-columns:38mm 1fr;gap:1.5mm 4mm;margin:3mm 0 4mm;font-size:9.5pt}
.facts dt{color:#5B6A70}.facts dd{margin:0}
.notes{font-size:9.5pt}.notes img{max-width:60mm}
.hist{margin:0 0 4mm;page-break-inside:avoid}.hist h3{font-size:10pt;margin:0 0 1.5mm}
.hist ol{list-style:none;margin:0;padding:0 0 0 4mm;border-left:0.6mm solid #D9DDDB;font-size:9.5pt}
.hist li{margin:0 0 1.2mm;position:relative}.hist li::before{content:'';position:absolute;left:-5.4mm;top:1.3mm;width:2mm;height:2mm;border-radius:50%;background:#fff;border:0.5mm solid #A8202B}
.hist li.now::before{background:#A8202B}.hist .w{color:#5B6A70;font-weight:600}
.receipt{page-break-inside:avoid;margin-top:5mm}
.receipt h3{font-size:12pt;margin-bottom:2mm}
.receipt img{display:block;max-width:100%;max-height:230mm;border:1px solid #D9DDDB;margin-bottom:3mm}
.missing{color:#7A5A00}
tr.part td{border-bottom-style:dotted}
footer{margin-top:8mm;color:#5B6A70;font-size:8pt}
.books{page-break-before:always}
.books h2{font-size:18pt;margin-bottom:1mm}
.bg{display:grid;grid-template-columns:repeat(5,1fr);gap:5mm 4mm;margin-top:5mm}
.b{page-break-inside:avoid;font-size:8pt;display:flex;flex-direction:column;gap:.6mm}
.b .c{aspect-ratio:2/3;border-radius:1mm 2mm 2mm 1mm;overflow:hidden;background:linear-gradient(90deg,#7E1820 0 6%,#F2C200 6% 7.2%,#A8202B 7.2%);color:#fff;padding:3mm 2.5mm 2.5mm 3.5mm;display:flex;flex-direction:column;justify-content:space-between;margin-bottom:1.5mm}
.b .c.i{padding:0;background:#fff;border:1px solid #D9DDDB}.b .c img{width:100%;height:100%;object-fit:cover}
.b .c .t{font:600 10pt/1.15 'EB Garamond',Georgia,serif}.b .c .a{font-size:6.5pt;border-top:1px solid #F2C200;padding-top:1mm}
.b b{font:600 10pt/1.15 'EB Garamond',Georgia,serif}
`;

  const ids = i => [...(i.serials || []), ...(i.imeis || []).map(x => 'IMEI ' + x)].join(', ');

  /** What happened, at the top of a claim: the kind of damage, when and where, the police report and the policy. */
  function claimFacts(C) {
    const rows = [
      ['Hendelse', C.kind], ['Dato', C.date ? M.dateLong(C.date) : ''], ['Sted', C.place],
      ['Politianmeldt', C.police ? 'Ja' + (C.policeRef ? ', anmeldelsesnummer ' + C.policeRef : '') : ''],
      ['Forsikringsselskap', C.insurer], ['Polisenummer', C.policy], ['Skadenummer', C.claimRef],
    ].filter(r => r[1]);
    return `<dl class="claim">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${C.text ? `<div class="what"><b>Hva skjedde</b><p>${esc(C.text).replace(/\n/g, '<br>')}</p></div>` : ''}`;
  }

  /**
   * The insurance report: cover, a table of every item (price, value today, warranty, receipt), then a page per
   * item with photos, facts, notes and its receipts. [ctx]: { store, items, settings, logoBlob, rates, renderBody, onProgress }
   */
  async function insuranceHtml(ctx) {
    const { store, items, settings, rates } = ctx;
    const now = new Date();
    // A claim (skademelding): the same pages for the things that were stolen or damaged, with what happened first.
    const C = ctx.claim || null;
    const title = (settings.name || 'Inventarium') + (C ? ' – skademelding' : ' – forsikringsrapport');
    const logo = ctx.logoBlob ? await X.shrink(ctx.logoBlob, 700, true) : null;
    // Collections of things: a part follows its collection, and the totals count nothing twice.
    const inReport = new Set(items);
    const parentOf = i => i.parent && inReport.has(i.parent) ? i.parent : null;
    const partsOf = i => (i.parts || []).filter(p => inReport.has(p));
    const valueOf = i => i.parts ? M.groupValue(i, partsOf(i)) : i.value;
    const counts = M.counted(items, [], items);
    const total = M.total(counts), today = M.totalToday(counts, rates);
    const covered = i => !!parentOf(i) && parentOf(i).value !== null && parentOf(i).value !== undefined;
    const list = [];
    for (const i of items.filter(x => !parentOf(x)).sort((a, b) => (valueOf(b) || 0) - (valueOf(a) || 0) || a.name.localeCompare(b.name, 'nb'))) list.push(i, ...partsOf(i));
    const receiptsOf = i => i.receipts.length || !parentOf(i) ? i.receipts : parentOf(i).receipts;
    const parts = [];

    parts.push(`<section class="cover">
<div class="crest">${logo ? `<img src="${logo}" alt="">` : SHIELD}</div>
${settings.owner ? `<div class="owner">${esc(settings.owner)}</div>` : ''}
<h1>${esc(settings.name || 'Inventarium')}</h1>
<div class="sub">${C ? 'Skademelding' : 'Forsikringsrapport'}, ${esc(M.stamp(now))}</div>
${C ? claimFacts(C) : ''}
<dl class="num">
<dt>${C ? 'Eiendeler i skademeldingen' : 'Eiendeler'}</dt><dd>${items.length}</dd>
<dt>Samlet kjøpesum</dt><dd>${esc(M.kr(total, { decimals: true }))}</dd>
<dt>Anslått verdi i dag</dt><dd>${esc(M.kr(today, { decimals: true }))}</dd>
<dt>Med kvittering</dt><dd>${items.filter(i => receiptsOf(i).some(r => r.path)).length} av ${items.length}</dd>
</dl>
${!C && M.byPlace(counts, rates).length > 1 ? `<table style="max-width:120mm;margin-top:6mm"><thead><tr><th>Plassering</th><th class="r">Eiendeler</th><th class="r">Kjøpesum</th></tr></thead><tbody>${M.byPlace(counts, rates).map(p => `<tr><td>${esc(p.name)}</td><td class="r num">${p.count}</td><td class="r num">${esc(M.kr(p.value, { decimals: true }))}</td></tr>`).join('')}</tbody></table>` : ''}
<p class="note">${C ? 'Kjøpesum er det som ble betalt, ifølge kvitteringene som følger med. ' : ''}Anslått verdi i dag er regnet ut fra kjøpesum, anskaffelsesdato og et fast årlig verdifall per kategori. Den er et anslag, ikke en takst. Kvitteringer og bilder følger etter oversikten.</p>
</section>`);

    parts.push(`<section class="summary"><h2 class="sec">Oversikt</h2>
<table><thead><tr><th>Eiendel</th>${C ? '<th>Serienummer / IMEI</th>' : '<th>Kategori</th><th>Plassering</th>'}<th>Anskaffet</th><th class="r">Kjøpesum</th><th class="r">Anslått i dag</th>${C ? '' : '<th>Garanti til</th>'}<th>Kvittering</th></tr></thead>
<tbody>${list.map(i => {
      const sum = i.parts && i.value === null ? valueOf(i) : null;
      const price = sum !== null ? `<span class="soft">${esc(M.kr(sum, { bare: true, decimals: true }))}</span>` : i.value === null ? '–' : covered(i) ? `<span class="soft">(${esc(M.kr(i.value, { bare: true, decimals: true }))})</span>` : esc(M.kr(i.value, { bare: true, decimals: true }));
      const rs = receiptsOf(i);
      return `<tr${parentOf(i) ? ' class="part"' : ''}><td>${parentOf(i) ? '<span class="soft">↳ </span>' : ''}${esc(i.name)}${partsOf(i).length ? `<div class="soft">Samling, ${partsOf(i).length} ${partsOf(i).length === 1 ? 'del' : 'deler'}${sum !== null ? ', verdien er summen av delene' : ''}</div>` : ''}</td>${C ? `<td class="num">${esc(ids(i) || '–')}</td>` : `<td>${esc(i.category || '–')}</td><td>${esc(M.placeText(i) || '–')}</td>`}<td class="num">${esc(i.date ? M.dateShort(i.date) : '–')}</td><td class="r num">${price}</td><td class="r num">${esc(i.value === null || covered(i) ? '–' : M.kr(M.valueAt(i, rates), { bare: true, decimals: true }))}</td>${C ? '' : `<td class="num">${esc(i.warranty ? M.dateShort(i.warranty) : '–')}</td>`}<td>${rs.length ? (rs.every(r => r.path) ? (rs !== i.receipts ? 'Felles' : 'Ja') : '<span class="missing">Mangler fil</span>') : '–'}</td></tr>`;
    }).join('')}</tbody>
<tfoot><tr><td colspan="${C ? 3 : 4}">${items.length} eiendeler</td><td class="r num">${esc(M.kr(total, { bare: true, decimals: true }))}</td><td class="r num">${esc(M.kr(today, { bare: true, decimals: true }))}</td><td colspan="${C ? 1 : 2}"></td></tr></tfoot></table>
<footer>Beløp i kroner.${list.some(covered) ? ' Beløp i parentes er deler av en samling med egen pris, og er ikke med i summen.' : ''}</footer></section>`);

    const groups = ctx.bookGroups || [];
    const bookPage = async g => {
      const cards = [];
      for (const b of g.books) {
        const p = b.images.find(x => x.path);
        let img = null;
        if (p) { try { img = await X.shrink(await store.readBlob(p.path), 500); } catch (_) {} }
        cards.push(`<div class="b">${img ? `<div class="c i"><img src="${img}" alt=""></div>` : `<div class="c"><span class="t">${esc(b.name)}</span><span class="a">${esc(b.authors[0] || '')}</span></div>`}<b>${esc(b.name)}</b><span class="soft">${esc([b.authors.join(', '), b.year].filter(Boolean).join(', '))}</span>${b.isbn ? `<span class="soft num">ISBN ${esc(b.isbn)}</span>` : ''}${!b.collection && b.value !== null ? `<span class="num">${esc(M.kr(b.value))}</span>` : ''}</div>`);
      }
      const read = g.books.filter(b => b.read).length;
      return `<section class="books"><h2>${esc(g.item ? 'Bøker i ' + g.name : g.name)}</h2><div class="soft">${g.books.length} ${g.books.length === 1 ? 'bok' : 'bøker'}, ${read} lest${g.item ? '. Kjøpesummen og kvitteringen gjelder hele samlingen.' : ''}</div><div class="bg">${cards.join('')}</div></section>`;
    };
    let done = 0;
    for (const i of list) {
      ctx.onProgress && ctx.onProgress(++done, list.length);
      const photos = [];
      const own = i.images.filter(x => x.path);
      for (const im of (own.length || !parentOf(i) ? own : parentOf(i).images.filter(x => x.path)).slice(0, 3)) {
        try { photos.push(await X.shrink(await store.readBlob(im.path), 1000)); } catch (_) {}
      }
      const receipts = [];
      for (const r of [...i.receipts, ...(i.originals || []).map(o => Object.assign({ original: true }, o))]) {
        if (!r.path) { receipts.push(`<div class="receipt"><h3>${esc(r.link)}</h3><p class="missing">Filen finnes ikke i hvelvet.</p></div>`); continue; }
        try {
          const blob = await store.readBlob(r.path);
          if (M.isPdf(r.path)) {
            const p = await pdfPages(blob, 4, 1400);
            receipts.push(`<div class="receipt"><h3>${r.original ? 'Original kvittering: ' : ''}${esc(M.basename(r.path))}</h3>${p.pages.map(u => `<img src="${u}" alt="">`).join('')}${p.more ? `<p class="soft">${p.more} sider til i originalfilen.</p>` : ''}</div>`);
          } else if (M.isImage(r.path)) {
            receipts.push(`<div class="receipt"><h3>${r.original ? 'Original kvittering: ' : ''}${esc(M.basename(r.path))}</h3><img src="${await X.shrink(blob, 1600)}" alt=""></div>`);
          }
        } catch (_) { receipts.push(`<div class="receipt"><h3>${esc(M.basename(r.path))}</h3><p class="missing">Kunne ikke leses.</p></div>`); }
      }
      const wd = M.warrantyDays(i);
      const pv = valueOf(i);
      const paidOther = x => x.paid !== null && x.paid !== undefined && x.paid !== x.value;
      const facts = [
        parentOf(i) ? ['Del av samling', parentOf(i).name + (covered(i) ? ' (prisen gjelder hele samlingen)' : '')] : null,
        partsOf(i).length ? ['Inneholder', partsOf(i).map(p => p.name + (p.value !== null ? ' (' + M.kr(p.value) + ')' : '')).join(', ')] : null,
        [i.how === 'brukt' ? 'Kjøpesum (brukt)' : i.how === 'gave' ? 'Verdi (gave)' : paidOther(i) ? 'Verdi (listepris)' : 'Kjøpesum', pv === null ? 'Ikke oppgitt' : M.kr(pv, { decimals: true }) + (i.parts && i.value === null ? ' (summen av delene)' : '')],
        ...(paidOther(i) ? [['Betalt', M.kr(i.paid, { decimals: true })]] : []),
        ...(i.origPrice ? [['Pris på kvitteringen', i.origPrice]] : []),
        ...(i.how ? [['Anskaffet som', M.HOW_NAMES[i.how]]] : []),
        ...(i.how && i.newPrice !== null && i.newPrice !== undefined ? [['Nypris', M.kr(i.newPrice, { decimals: true })]] : []),
        ...(i.how === 'brukt' && i.seller ? [['Kjøpt fra', i.seller]] : []),
        ...(i.how === 'gave' && i.giver ? [['Gave fra', i.giver]] : []),
        ...(i.how === 'gave' && i.occasion ? [['Anledning', M.occasionText(i.occasion, M.giftYear(i))]] : []),
        ['Anslått verdi i dag', i.value === null ? '–' : M.kr(M.valueAt(i, rates), { decimals: true }) + (i.date ? '' : ' (uten dato, ingen verdifall)')],
        ['Anskaffet', i.date ? M.dateLong(i.date) : 'Ikke oppgitt'],
        ['Kategori', i.category || '–'],
        ['Plassering', M.placeText(i) || '–'],
        ...((i.count ?? null) !== null ? [['Antall', String(i.count).replace('.', ',')]] : []),
        ...(i.vintage ? [['Årgang', String(i.vintage)]] : []),
        ...(i.bestBefore ? [['Best før', M.dateLong(i.bestBefore)]] : []),
        ['Garanti til', i.warranty ? M.dateLong(i.warranty) + (wd !== null && wd < 0 ? ' (utløpt)' : '') : '–'],
        ['Strekkode', i.barcode || '–'],
        ...(i.insured ? [['Egen forsikring', i.insured]] : []),
        ...((i.docs || []).length ? [['Dokumenter', i.docs.map(d => M.basename(d.path || d.link)).join(', ')]] : []),
        ...((i.serials || []).length ? [['Serienummer', i.serials.join(', ')]] : []),
        ...((i.imeis || []).length ? [[i.imeis.length > 1 ? 'IMEI-numre' : 'IMEI', i.imeis.join(', ')]] : []),
        !i.receipts.length && parentOf(i) && parentOf(i).receipts.length ? ['Kvittering', 'Felles for samlingen, se ' + parentOf(i).name] : null,
      ].filter(Boolean);
      const notes = ctx.renderBody ? ctx.renderBody(i) : '';
      const hist = M.sortHistory(i.history || []);
      const histHtml = hist.length ? `<div class="hist"><h3>Historikk</h3><ol>${hist.map(e => `<li${e.to === M.NOW ? ' class="now"' : ''}><span class="w">${esc(M.historyWhen(e) || 'Uten dato')}${e.to === M.NOW ? ' (pågår)' : ''}</span> ${esc(e.text)}</li>`).join('')}</ol></div>` : '';
      parts.push(`<section class="item"><h2>${esc(i.name)}</h2>
${photos.length ? `<div class="photos${photos.length > 1 ? ' many' : ''}">${photos.map(u => `<img src="${u}" alt="">`).join('')}</div>` : ''}
<dl class="facts num">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
${histHtml}
${notes ? `<div class="notes">${notes}</div>` : ''}
${receipts.join('')}</section>`);
      const g = groups.find(x => x.item === i && x.books.length);
      if (g) parts.push(await bookPage(g));
    }
    for (const g of groups) if (!g.item && g.books.length) parts.push(await bookPage(g));

    const css = await fontCss();
    const html = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}\n${PRINT_CSS}</style></head><body>${parts.join('\n')}</body></html>`;
    const p = n => String(n).padStart(2, '0');
    if (C) return { html, title, name: M.safeName('Skademelding ' + [C.kind, C.date].filter(Boolean).join(' ')) };
    return { html, title, name: M.safeName(settings.name || 'Inventarium') + ' forsikringsrapport ' + now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate()) };
  }

  // ------------------------------------------------------------------ QR labels

  /** A QR code as SVG markup (black modules on white, with the quiet zone). */
  function qrSvg(text) {
    const q = root.qrcode(0, 'M');
    root.qrcode.stringToBytes = root.qrcode.stringToBytesFuncs['UTF-8'];
    q.addData(text, 'Byte'); q.make();
    const n = q.getModuleCount(), m = 2;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    return `<svg viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  /** A sheet of labels: 3 × 8 on A4 (70 × 37 mm, a common label sheet), each with the QR code and the name. */
  async function labelsHtml(ctx) {
    const { items, settings } = ctx;
    const css = await fontCss();
    const labels = items.map(i => `<div class="l"><div class="q">${qrSvg(M.qrText(i))}</div><div class="t"><b>${esc(i.name)}</b><span>${esc([i.places.join(', '), i.date ? M.dateShort(i.date) : ''].filter(Boolean).join(' · ') || (settings.name || 'Inventarium'))}</span></div></div>`).join('');
    const html = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><title>QR-etiketter</title><style>${css}
@page{size:A4;margin:0}
*{box-sizing:border-box}
body{margin:0;font:8pt/1.25 Inter,system-ui,sans-serif;color:#0E1D23}
.sheet{display:grid;grid-template-columns:repeat(3,70mm);grid-auto-rows:37mm;padding:0}
.l{display:flex;align-items:center;gap:2.5mm;padding:3mm 3.5mm;overflow:hidden;page-break-inside:avoid}
.q{width:29mm;height:29mm;flex:none}.q svg{width:100%;height:100%}
.t{display:flex;flex-direction:column;gap:1mm;min-width:0}
.t b{font-family:'EB Garamond',Georgia,serif;font-size:10.5pt;font-weight:600;line-height:1.1;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.t span{color:#5B6A70;font-size:7pt}
</style></head><body><div class="sheet">${labels}</div></body></html>`;
    return { html, title: 'QR-etiketter', name: 'Inventarium QR-etiketter' };
  }

  // ------------------------------------------------------------------ charts

  const NS = 'http://www.w3.org/2000/svg';
  const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const SERIES = { bought: 'var(--s1)', estimated: 'var(--s2)' };
  const st = o => Object.entries(o).map(([k, v]) => k + ':' + v).join(';');

  /** Horizontal bars, one hue: rows [{ name, value, sub }]. Labels and values are text, beside the bars. */
  function bars(rows, fmt) {
    const max = Math.max(1, ...rows.map(r => r.value));
    const wrap = document.createElement('div');
    wrap.className = 'bars';
    for (const r of rows) {
      const row = document.createElement('div');
      row.className = 'bar';
      row.title = r.name + ': ' + fmt(r.value) + (r.sub ? ', ' + r.sub : '');
      row.innerHTML = `<span class="bl">${esc(r.name)}</span><span class="bt"><span class="bf" style="width:${Math.max(0.5, 100 * r.value / max)}%"></span></span><span class="bv num">${esc(fmt(r.value))}</span>${r.sub ? `<span class="bs soft">${esc(r.sub)}</span>` : ''}`;
      wrap.append(row);
    }
    return wrap;
  }

  /** Two lines over time: what was bought so far, and what it was estimated to be worth. With a hover readout. */
  function lineChart(points, fmt) {
    const W = 640, H = 240, L = 8, R = 8, T = 16, B = 26;
    const box = document.createElement('div');
    box.className = 'linechart';
    if (points.length < 2) { box.innerHTML = '<p class="soft">For få eiendeler med dato til å vise utviklingen.</p>'; return box; }
    const t0 = +points[0].date, t1 = +points[points.length - 1].date;
    const top = Math.max(...points.map(p => p.bought)) || 1;
    const raw = top / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const stepV = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw);
    const max = Math.ceil(top / stepV) * stepV;
    const x = t => L + (W - L - R) * (t1 === t0 ? 1 : (t - t0) / (t1 - t0));
    const y = v => T + (H - T - B) * (1 - v / max);
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Verdi over tid' });
    // recessive grid: four lines with their values
    for (let v = stepV; v <= max + 1e-9; v += stepV) {
      svg.append(svgEl('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), style: st({ stroke: 'var(--grid)' }), 'stroke-width': 1 }));
      const t = svgEl('text', { x: L, y: y(v) - 4, 'font-size': 10, style: st({ fill: 'var(--soft)' }) }); t.textContent = fmt(v); svg.append(t);
    }
    svg.append(svgEl('line', { x1: L, x2: W - R, y1: y(0), y2: y(0), style: st({ stroke: 'var(--axis)' }), 'stroke-width': 1 }));
    // years along the bottom
    const y0 = new Date(t0).getFullYear(), y1 = new Date(t1).getFullYear();
    const step = Math.max(1, Math.ceil((y1 - y0 + 1) / 7));
    for (let yr = y0 + 1; yr <= y1; yr += step) {
      if (x(+new Date(yr, 0, 1)) < 24 || x(+new Date(yr, 0, 1)) > W - 24) continue;
      const t = svgEl('text', { x: x(+new Date(yr, 0, 1)), y: H - 8, 'font-size': 10, style: st({ fill: 'var(--soft)' }), 'text-anchor': 'middle' }); t.textContent = yr; svg.append(t);
    }
    for (const key of ['bought', 'estimated']) {
      const d = points.map((p, k) => (k ? 'L' : 'M') + x(+p.date).toFixed(1) + ' ' + y(p[key]).toFixed(1)).join('');
      svg.append(svgEl('path', { d, fill: 'none', style: st({ stroke: SERIES[key] }), 'stroke-width': 2, 'stroke-dasharray': key === 'estimated' ? '6 4' : 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    }
    const cross = svgEl('line', { y1: T, y2: H - B, style: st({ stroke: 'var(--soft)' }), 'stroke-width': 1, visibility: 'hidden' });
    const dots = ['bought', 'estimated'].map(key => svgEl('circle', { r: 4, style: st({ fill: SERIES[key], stroke: 'var(--paper)' }), 'stroke-width': 2, visibility: 'hidden' }));
    svg.append(cross, ...dots);
    const tip = document.createElement('div');
    tip.className = 'tip'; tip.hidden = true;
    const legend = document.createElement('div');
    legend.className = 'legend';
    legend.innerHTML = `<span><i style="background:${SERIES.bought}"></i>Kjøpt totalt</span><span><i style="background:${SERIES.estimated}"></i>Anslått verdi</span>`;
    const MONTH = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
    const hit = svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: 'transparent' });
    svg.append(hit);
    const move = e => {
      const r = svg.getBoundingClientRect();
      const px = (e.clientX - r.left) * W / r.width;
      let best = 0;
      points.forEach((p, k) => { if (Math.abs(x(+p.date) - px) < Math.abs(x(+points[best].date) - px)) best = k; });
      const p = points[best], cx = x(+p.date);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      dots[0].setAttribute('cx', cx); dots[0].setAttribute('cy', y(p.bought)); dots[1].setAttribute('cx', cx); dots[1].setAttribute('cy', y(p.estimated));
      dots.forEach(d => d.setAttribute('visibility', 'visible'));
      tip.hidden = false;
      tip.innerHTML = `<b>${MONTH[p.date.getMonth()]} ${p.date.getFullYear()}</b><span><i style="background:${SERIES.bought}"></i>Kjøpt totalt <span class="num">${esc(fmt(p.bought))}</span></span><span><i style="background:${SERIES.estimated}"></i>Anslått verdi <span class="num">${esc(fmt(p.estimated))}</span></span>`;
      const left = cx / W * r.width;
      tip.style.left = Math.min(Math.max(0, left - 90), r.width - 180) + 'px';
    };
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerdown', move);
    hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('visibility', 'hidden')); });
    box.append(legend, svg, tip);
    return box;
  }

  root.Report = { insuranceHtml, labelsHtml, qrSvg, bars, lineChart };
})(window);
