/* Receipt reading: text out of a PDF or a photo, then the store, date, total and the bought things.
   Everything happens on this device. The same code runs in the app, in the browser on the
   computer and in the tests (node), so phone and PC read a receipt the same way. */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ numbers

  const CUR = '(NOK|kr\\.?|£|€|\\$|USD|EUR|GBP|SEK|DKK)';
  // An amount needs decimals, ",-" or a currency next to it; a bare integer is a quantity or an article number.
  const MONEY = new RegExp('(?:' + CUR + '\\s?)?(-?\\d{1,3}(?:[ \\u00a0.,]\\d{3})+|-?\\d+)(?:([.,])(\\d{2})(?!\\d)|(,-))?(?!\\d|[.,]\\d)(\\s?%)?(?:\\s?' + CUR + ')?', 'gi');

  /** Every amount in a line: [{ value, currency, index, end, text }]. Percentages are left out. */
  function amounts(line) {
    const out = [];
    MONEY.lastIndex = 0;
    let m;
    while ((m = MONEY.exec(line))) {
      if (m[6]) continue;
      const cur = m[1] || m[7] || '';
      const hasDec = !!m[4], dash = !!m[5];
      if (!hasDec && !dash && !cur) continue;
      let int = m[2];
      // "1,982" with no decimals and a currency: thousands. "12,5" never matches (needs 2 decimals).
      const digits = int.replace(/[  .,]/g, '');
      if (!/^-?\d+$/.test(digits)) continue;
      const value = Number(digits) + (hasDec ? Number(m[4]) / 100 : 0) * (digits.startsWith('-') ? -1 : 1);
      if (!isFinite(value)) continue;
      out.push({ value: Math.round(value * 100) / 100, currency: normCur(cur), index: m.index, end: m.index + m[0].length, text: m[0] });
    }
    return out;
  }
  const normCur = c => { c = (c || '').toUpperCase().replace('.', ''); return c === 'KR' ? 'NOK' : c === '£' ? 'GBP' : c === '€' ? 'EUR' : c === '$' ? 'USD' : c; };

  // ------------------------------------------------------------------ dates

  const MONTHS = { jan: 1, januar: 1, january: 1, feb: 2, februar: 2, february: 2, mar: 3, mars: 3, march: 3, apr: 4, april: 4, mai: 5, may: 5, jun: 6, juni: 6, june: 6,
    jul: 7, juli: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oct: 10, oktober: 10, october: 10, nov: 11, november: 11, des: 12, dec: 12, desember: 12, december: 12 };
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => {
    y = Number(y); m = Number(m); d = Number(d);
    if (y < 100) y += 2000;
    if (!(y > 1990 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  };
  const MON = '(jan(?:uar|uary)?|feb(?:ruar|ruary)?|mar(?:s|ch)?|apr(?:il)?|mai|may|jun[ei]?|jul[iy]?|aug(?:ust)?|sept?(?:ember)?|o[ck]t(?:ober)?|nov(?:ember)?|de[cs](?:ember)?)\\.?';
  const DATE_RES = [
    [/\b(\d{4})-(\d{2})-(\d{2})\b/, m => iso(m[1], m[2], m[3])],
    [/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\b/, m => iso(m[3], m[2], m[1])],
    [new RegExp('\\b(\\d{1,2})\\.?\\s+' + MON + ',?\\s+(\\d{4})\\b', 'i'), m => iso(m[3], MONTHS[m[2].toLowerCase().replace('.', '')] || MONTHS[m[2].slice(0, 3).toLowerCase()], m[1])],
    [new RegExp('\\b' + MON + '\\s+(\\d{1,2}),?\\s+(\\d{4})\\b', 'i'), m => iso(m[3], MONTHS[m[1].toLowerCase().replace('.', '')] || MONTHS[m[1].slice(0, 3).toLowerCase()], m[2])],
  ];
  function findDate(s) {
    let best = null;
    for (const [re, f] of DATE_RES) {
      const m = re.exec(s);
      if (m) { const d = f(m); if (d && (!best || m.index < best.index)) best = { date: d, index: m.index }; }
    }
    return best;
  }

  // ------------------------------------------------------------------ the parts of a receipt

  const STORES = ['Elkjøp', 'Power', 'Komplett', 'Proshop', 'NetOnNet', 'Kjell & Company', 'Clas Ohlson', 'Jula', 'Biltema', 'IKEA', 'XXL', 'Intersport', 'Sport 1',
    'Apple', 'Amazon', 'Etsy', 'eBay', 'AliExpress', 'Temu', 'Zalando', 'Boozt', 'Bohus', 'Skeidar', 'Jysk', 'Europris', 'Rusta', 'Søstrene Grene', 'Nille', 'Normal',
    'Princess', 'Kitch\'n', 'Tilbords', 'H&M', 'Cubus', 'Dressmann', 'Lindex', 'Norli', 'Ark', 'Adlibris', 'Platekompaniet', 'Jernia', 'Byggmakker', 'Maxbo', 'Montér',
    'Obs Bygg', 'Coop', 'Rema 1000', 'Kiwi', 'Meny', 'Spar', 'Joker', 'Bunnpris', 'Vinmonopolet', 'Elektroimportøren', 'Mpx', 'Telia', 'Telenor', 'Samsung', 'Logitech',
    'Kremmerhuset', 'Hay', 'Dyson', 'Bergans', 'Fjellsport', 'Outnorth', 'Sportsnett', 'Lefdal', 'Expert', 'Euronics', 'Elprice', 'Dustin', 'Webhallen', 'Inet', 'Cdon', 'Fjellsport'];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const STORE_RE = new RegExp('(^|[^\\p{L}])(' + STORES.map(esc).sort((a, b) => b.length - a.length).join('|') + ')(?=$|[^\\p{L}])', 'iu');

  function findStore(lines) {
    for (const l of lines) {
      const m = /^\s*(?:sold by|selger|solgt av|forhandler|butikk|store|shop)\s*:?\s{1,}(.+)$/i.exec(l);
      if (m) { const k = STORE_RE.exec(m[1]); if (k) return canonical(k[2]); }
    }
    // The shop named most often wins, its web address or e-mail counting extra: a parcel sent to a
    // pick-up point in a grocery store ("Meny Fantoft") does not make the grocery store the seller.
    const all = new RegExp(STORE_RE.source, 'giu');
    const score = new Map();
    let k, firstAt = new Map();
    for (const l of lines) {
      all.lastIndex = 0;
      while ((k = all.exec(l))) {
        const name = canonical(k[2]);
        const web = new RegExp('(www\\.|@|https?://)' + esc(k[2]) + '\\.|' + esc(k[2]) + '\\.(no|com|co\\.uk|se|dk|de)\\b', 'i').test(l);
        score.set(name, (score.get(name) || 0) + (web ? 3 : 1));
        if (!firstAt.has(name)) firstAt.set(name, firstAt.size);
      }
    }
    if (score.size) return [...score.keys()].sort((a, b) => score.get(b) - score.get(a) || firstAt.get(a) - firstAt.get(b))[0];
    for (const l of lines) {
      const m = /^\s*(?:sold by|selger|solgt av|forhandler)\s*:?\s+(.+?)\s*$/i.exec(l);
      if (m) return m[1].split(/\s{2,}/)[0];
    }
    return '';
  }
  const canonical = s => STORES.find(x => x.toLowerCase() === s.toLowerCase()) || s;

  const ORDER_RE = /(fakturanummer|faktura\s*nr\.?|fakturanr\.?|ordrenummer|ordrenr\.?|ordre\s*nr\.?|order\s*(?:number|no\.?|#)|invoice\s*(?:number|no\.?|#)|kvitteringsnr\.?|kvittering\s*nr\.?|bongnr\.?|kjøpsnr\.?|referansenr\.?)\s*[:.#]?\s*#?\s*([A-Z0-9][A-Z0-9-]{3,})/i;
  function findOrder(text) { const m = ORDER_RE.exec(text); return m ? m[2] : ''; }

  const DATE_KEYS = /(kjøpsdato|ordredato|order date|purchased on|purchase date|fakturadato|invoice date|dato|date|kjøpt|paid on|bestilt)/i;
  // When the order was placed beats a plain "Dato", which on an invoice is often the day after.
  const ORDER_DATE_KEYS = /(kjøpsdato|ordredato|bestillingsdato|order date|order placed|purchased on|purchase date)/i;
  function findPurchaseDate(lines) {
    for (const keys of [ORDER_DATE_KEYS, DATE_KEYS]) for (const l of lines) {
      const k = keys.exec(l);
      if (!k) continue;
      const d = findDate(l.slice(k.index));
      if (d) return d.date;
    }
    for (const l of lines) { const d = findDate(l); if (d) return d.date; }
    return '';
  }

  const TOTAL_KEYS = [/totalt?\s+inkl\.?\s*(mva|moms)/i, /total payable/i, /å betale/i, /(invoice|document|order|grand)\s+total/i, /^\s*total\b(?!\s*(eks|excl))/i, /^\s*totalt?\b(?!\s*(eks|excl))/i, /^\s*sum\b/i, /betalt beløp/i, /^\s*beløp\b/i];
  // Where each column of a line starts: a summary printed beside an address ("Norway  Total:  £31.04") is read from its label.
  const columns = l => { const out = [l]; const re = /\s{2,}|\t/g; let m; while ((m = re.exec(l))) out.push(l.slice(m.index + m[0].length)); return out.filter(c => c.trim()); };
  // Paid with a gift card: the card is a way to pay, so the things still cost the full total.
  const GIFT = /^\s*(gift ?card|gavekort)\b/i;
  function findTotal(lines) {
    let found = null;
    for (const re of TOTAL_KEYS) {
      for (const l of lines) {
        const c = columns(l).find(c => re.test(c));
        if (!c) continue;
        const a = amounts(c);
        if (a.length) { found = Object.assign({}, a[a.length - 1]); break; }
      }
      if (found) break;
    }
    if (!found) return null;
    let gift = 0;
    for (const l of lines) for (const c of columns(l)) if (GIFT.test(c)) { const a = amounts(c).pop(); if (a && (a.value < 0 || /-\s*$/.test(c.slice(0, a.index)))) gift += Math.abs(a.value); }
    if (gift) found.value = Math.round((found.value + gift) * 100) / 100;
    return found;
  }

  const VAT_RE = /^(momsbeløp|mva-?beløp|moms|mva|vat|estimated vat|tax)\b(?!\s*grunnlag)/i;
  // The amount VAT is reckoned from, when the receipt names it.
  const BASE_RE = /^(momsgrunnlag|mva-?grunnlag|grunnlag|netto(?!\s*vekt)|total before vat|total eks\.? mva|sum eks\.? mva|excl\.? vat)\b/i;
  function findBase(lines) {
    for (const l of lines) for (const c of columns(l)) {
      if (!BASE_RE.test(c.trim())) continue;
      const a = amounts(c);
      if (a.length) return a[a.length - 1].value;
    }
    return null;
  }
  function findVat(lines) {
    for (const l of lines) for (const c of columns(l)) {
      if (!VAT_RE.test(c.trim())) continue;
      const a = amounts(c);
      if (a.length) return a[a.length - 1].value;
    }
    return 0;
  }

  // Lines that are never a bought thing.
  const NOT_ITEM_START = /^\s*(total|totalt|sum|subtotal|delsum|mva[\wæøå-]*|moms[\wæøå]*|vat|tax|estimated (?:vat|tax)|avgift|frakt|shipping|postage|porto|levering|delivery|pick-?up|hentested|rabatt|discount|kupong|coupon|gavekort|gift ?card|betalt|paid|payment|betaling|kort|card|bank|visa|mastercard|vipps|kontant|veksel|cash|change|saldo|tips|avrunding|rounding|pant|gebyr|fee|beløp|amount|balance|resterende|grunnlag|org|tlf|telefon|phone|faktura|invoice|ordre|order|dato|date|kvittering|receipt|serienr|serienummer|serial|imei\d?)\b/i;
  const NOT_ITEM_ANY = /\b(subtotal|items? total|item\(s\) total|order summary|ordresammendrag|inkl\.? mva|eks\.? mva|excl\.? vat|amount due|grand total|order total|total before|org\.? ?nr)\b/i;
  const NOT_ITEM = { test: s => NOT_ITEM_START.test(s) || NOT_ITEM_ANY.test(s) };
  const HEADER = /\b(beskrivelse|description|varenavn|vare|varer|produkt|product|artikkel|item|items|tittel|title)\b/i;
  const HEADER2 = /\b(pris|price|beløp|total|sum|amount|qty|antall|ant\.?|stk)\b/i;
  const END = /^\s*(total|totalt|sum|subtotal|delsum|order summary|ordresammendrag|å betale|invoice total|document total|mva[\wæøå-]*|moms[\wæøå]*|tax|vat|frakt|shipping charges|shipping)\b/i;
  const CONT_SKIP = /^\s*(inkludert|included|qty|antall|asin|sku|ean|art\.?\s*nr|artikkelnr|transaction|returns?|return window|eligible|serienr|serial|imei|garanti|warranty|height|size|størrelse|farge|colou?r|variant|levert|delivered|dispatched|arriving|sold by|selger|supplied by|condition|tilstand|buy it again|track package|write a product review|view your item)\b/i;
  // A label in a column of its own: "Fantoft Studentboliger, F745  Postage & Packing:  £13.95" is a summary line, not a thing.
  const LABEL_COLUMN = s => s.split(/\s{2,}|\t/).some(c => /:\s*$/.test(c) && NOT_ITEM.test(c.trim()));

  /** The bought things: [{ name, price, qty, total, currency }]. */
  const DISCOUNT = /rabatt|discount|bundle|promotion|kampanje|avslag|savings/i;
  function findItems(lines, discounts) {
    let start = lines.findIndex(l => HEADER.test(l) && HEADER2.test(l) && !amounts(l).length);
    const hadHeader = start >= 0;
    start = hadHeader ? start + 1 : 0;
    const items = [];
    let last = null, cont = 0;
    // Web-shop order pages print the name first and the price alone on a line under it (Amazon):
    // the name lines wait here until such a price comes.
    let pending = [], closed = false;
    for (let i = start; i < lines.length; i++) {
      const raw = lines[i];
      const line = raw.trim();
      if (!line) continue;
      if (END.test(line) && (hadHeader || items.length)) break;
      const am = amounts(raw);
      if (!am.length) {
        if (!last) {
          if (CONT_SKIP.test(line)) closed = true;
          else if (NOT_ITEM.test(line) || (HEADER.test(line) && HEADER2.test(line))) { pending = []; closed = false; }
          else if (/\p{L}{2,}/u.test(line)) { if (closed) pending = []; closed = false; pending.push(line); }
          continue;
        }
        // A second line of a long name, or "Qty: 2" under it.
        if (last) {
          const q = /(?:qty|antall|ant\.?|quantity)\s*:?\s*(\d{1,3})\b/i.exec(line);
          if (q) last.qty = Number(q[1]);
          else if (cont === 0 && !CONT_SKIP.test(line) && !NOT_ITEM.test(line) && last.name.length < 60 && line.length <= 60 && /\p{L}/u.test(line)) {
            last.name = tidy(last.name + ' ' + line.split(/\s{2,}/)[0]);
          }
          cont++;
        }
        continue;
      }
      const head = raw.slice(0, am[0].index);
      if (!/\p{L}/u.test(head) && !/\p{L}{2,}/u.test(raw.slice(am[am.length - 1].end)) && pending.length) {
        // a price on its own line under a name
        let name = tidy(pending.slice(0, 4).join(' '));
        // a long shop title: the part before the first " | " is the name
        const bar = name.indexOf(' | ');
        if (name.length > 80 && bar >= 12) name = name.slice(0, bar);
        pending = []; closed = false;
        const a = am.filter(x => x.value > 0);
        if (a.length && name) items.push({ name, price: a[a.length - 1].value, qty: 1, currency: a[a.length - 1].currency, line: i });
        last = null;
        continue;
      }
      pending = []; closed = false;
      if (discounts && am.every(a => a.value <= 0) && DISCOUNT.test(head) && !GIFT.test(head)) {
        const label = tidy(head.split(/\s{2,}|\t/).map(x => x.trim()).filter(x => /\p{L}/u.test(x)).join(' '));
        discounts.push({ value: am[am.length - 1].value, label, after: items.length - 1 });
        last = null; continue;
      }
      if (NOT_ITEM.test(head) || LABEL_COLUMN(head) || /\b\d+\s+(item|items|varer|vare|produkter?)\b/i.test(raw)) { last = null; continue; }
      let segs = head.split(/\s{2,}|\t/).map(s => s.trim()).filter(Boolean);
      let qty = 1;
      // a leading article number, a trailing quantity column
      if (segs.length > 1 && /^[A-Z0-9][A-Z0-9-]{3,}$/.test(segs[0]) && /\d/.test(segs[0])) segs.shift();
      if (segs.length > 1 && /^\d{1,3}$/.test(segs[segs.length - 1])) qty = Number(segs.pop());
      // an article number glued to the name (text recognition keeps the gap small)
      if (segs.length) segs[0] = segs[0].replace(/^(?=[A-Z0-9-]*\d[A-Z0-9-]*\d)[A-Z0-9-]{6,}\s+(?=\p{L})/u, '');
      let name = segs.join(' ');
      const lead = /^(\d{1,3})\s*(?:x|stk\.?|pcs)\s+(.+)$/i.exec(name);
      if (lead) { qty = Number(lead[1]); name = lead[2]; }
      const mid = raw.slice(am[0].index).replace(/\d[\d .,]*(?:[.,]\d{2})?\s*(%|NOK|kr)?/g, ' ');
      const q2 = /(?:^|\s)(\d{1,3})\s*(?:x|stk)\b/i.exec(mid);
      if (q2) qty = Number(q2[1]);
      name = tidy(name);
      if (!name || !/\p{L}{2,}/u.test(name)) { last = null; continue; }
      const values = am.map(a => a.value).filter(v => v > 0);
      if (!values.length) { last = null; continue; }
      const max = Math.max(...values);
      let price = max;
      if (qty > 1) {
        const unit = values.find(v => Math.abs(v * qty - max) < 0.05 * max + 0.01);
        price = unit !== undefined ? unit : Math.round(max / qty * 100) / 100;
      }
      last = { name, price, qty, currency: am.find(a => a.currency) ? am.find(a => a.currency).currency : '', line: i };
      cont = 0;
      items.push(last);
    }
    return items;
  }
  const tidy = s => s.replace(/\s*\|\s*[A-Z0-9]{8,}\s*$/, '').replace(/\s+/g, ' ').replace(/[\s,;:|-]+$/, '').trim();

  /**
   * Serial numbers and IMEIs printed on the receipt: [{ kind: 'serial'|'imei', value, line }]. An IMEI is 15 digits
   * with a check digit (the label may be on the line above); a serial number follows "Serienr", "S/N", "Serial number".
   */
  const IMEI_LABEL = /\bIMEI\s*\d?\b/i;
  const SERIAL_LABEL = /\b(?:serie\s?n(?:umme)?r\.?|serial(?:\s?(?:number|no\.?|nr\.?|#))?|s\/n|sn(?=\s*[:#]))\s*[:#.]?\s*/i;
  function luhn15(c) {
    if (!/^\d{15}$/.test(c)) return false;
    let sum = 0;
    for (let k = 0; k < 15; k++) { let d = Number(c[k]); if (k % 2) { d *= 2; if (d > 9) d -= 9; } sum += d; }
    return sum % 10 === 0;
  }
  function findIds(lines) {
    const out = [], seen = new Set();
    const add = (kind, value, line) => { const k = kind + ':' + value; if (!seen.has(k)) { seen.add(k); out.push({ kind, value, line }); } };
    const imeisIn = s => (String(s).match(/\d[\d ]{13,20}\d/g) || []).map(x => x.replace(/ /g, '')).filter(luhn15);
    lines.forEach((line, i) => {
      if (IMEI_LABEL.test(line)) {
        let got = imeisIn(line.slice(line.search(IMEI_LABEL)));
        if (!got.length && i + 1 < lines.length) got = imeisIn(lines[i + 1]);
        for (const v of got) add('imei', v, i);
        return;
      }
      const m = SERIAL_LABEL.exec(line);
      if (!m) return;
      let rest = line.slice(m.index + m[0].length);
      if (!rest.trim() && i + 1 < lines.length) rest = lines[i + 1];
      // stop at the next column (two spaces) after the first code, but keep "A, B" lists
      const codes = rest.split(/\s{2,}|\t/)[0].split(/[,;]\s*|\s+/).map(x => x.replace(/[.)]+$/, '')).filter(x => /^[A-Z0-9][A-Z0-9\-\/]{3,30}$/i.test(x) && /\d/.test(x));
      for (const v of codes) add(luhn15(v) ? 'imei' : 'serial', v.toUpperCase(), i);
    });
    return out;
  }
  /** Puts each serial number and IMEI on the thing printed above it (or the only thing); the rest stay loose. */
  function attachIds(items, ids) {
    const loose = [];
    for (const id of ids) {
      let owner = null;
      for (const x of items) if (x.line !== undefined && x.line <= id.line) owner = x;
      if (!owner && items.length === 1) owner = items[0];
      if (!owner) { loose.push(id); continue; }
      const key = id.kind === 'imei' ? 'imeis' : 'serials';
      (owner[key] = owner[key] || []).push(id.value);
    }
    return loose;
  }

  /** Reads receipt text. Returns { store, date, order, currency, total, items, text }. */
  function parse(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const all = lines.join('\n');
    const total = findTotal(lines);
    // the currency named most often; "Valuta NOK" or plain kroner win over a stray symbol from the text recognition
    const count = re => (all.match(re) || []).length;
    const score = { NOK: count(/\bNOK\b|\bkr\b|,-/gi) + 5 * count(/valuta\s+NOK/gi), GBP: count(/£|\bGBP\b/g), EUR: count(/€|\bEUR\b/g), USD: count(/\bUSD\b|US\$|\$\s?\d/g), SEK: count(/\bSEK\b/g), DKK: count(/\bDKK\b/g) };
    let currency = Object.keys(score).reduce((a, b) => score[b] > score[a] ? b : a, 'NOK');
    if (!Object.values(score).some(v => v > 0)) currency = 'NOK';
    const discounts = [];
    const items = findItems(lines, discounts).map(x => Object.assign(x, { currency: x.currency || currency }));
    // Prices without VAT (Proshop): when the lines, the discounts and the VAT add up to the total,
    // every price gets its VAT, so a thing is worth what it cost in the shop.
    const vat = findVat(lines);
    // One thing gets the whole total further down anyway.
    if (total && vat > 0 && items.length > 1) {
      const net = items.reduce((s, x) => s + x.price * x.qty, 0) + discounts.reduce((s, d) => s + d.value, 0);
      const base = findBase(lines);
      if (net > 0 && Math.abs(net + vat - total.value) <= 1 && (base === null || Math.abs(base - net) <= 1)) {
        const f = (net + vat) / net;
        for (const x of items) x.price = Math.round(x.price * f * 100) / 100;
        for (const d of discounts) d.value = Math.round(d.value * f * 100) / 100;
      }
    }
    // A discount keeps the list price as the value, and says what was paid: a discount line right under a thing
    // ("Bundle Rabatt" under the watch that came free) belongs to that thing, any other is shared by price.
    if (items.length > 1 && discounts.length) {
      const loose = [];
      for (const d of discounts) {
        const x = items[d.after];
        if (x && -d.value <= x.price * x.qty + 0.01) { x.paid = Math.round((x.price * x.qty + d.value) * 100) / 100; x.discount = d.label; }
        else loose.push(d);
      }
      const rest = loose.reduce((s, d) => s + d.value, 0);
      const gross = items.reduce((s, x) => s + (x.paid !== undefined ? x.paid : x.price * x.qty), 0);
      if (rest && gross > 0) for (const x of items) {
        const had = x.paid !== undefined ? x.paid : x.price * x.qty;
        x.paid = Math.round(had * (1 + rest / gross) * 100) / 100;
        x.discount = x.discount || loose.map(d => d.label).join(', ');
      }
    }
    // One thing on the receipt: what it cost is what was paid, shipping and tax included.
    if (items.length === 1 && items[0].qty === 1 && total && total.value >= items[0].price * 0.5) { items[0].listPrice = items[0].price; items[0].price = total.value; }
    const loose = attachIds(items, findIds(lines));
    for (const x of items) delete x.line;
    return { store: findStore(lines), date: findPurchaseDate(lines), order: findOrder(all), currency, total: total ? total.value : null, items, ids: loose, text: all };
  }

  // ------------------------------------------------------------------ exchange rates

  /**
   * The rate on [date] (or the last bank day before it) out of Norges Bank's CSV: kroner for one unit.
   * Returns { rate, date } or null. Rates quoted per 100 units (SEK, DKK, JPY) are divided down.
   */
  function rateFrom(csv, date) {
    const rows = String(csv || '').replace(/\r/g, '').split('\n').filter(l => l.trim());
    if (rows.length < 2) return null;
    const sep = rows[0].includes(';') ? ';' : ',';
    const cells = l => l.split(sep).map(c => c.trim().replace(/^"|"$/g, ''));
    const head = cells(rows[0]).map(c => c.toUpperCase());
    const ti = head.indexOf('TIME_PERIOD'), vi = head.indexOf('OBS_VALUE'), mi = head.indexOf('UNIT_MULT');
    if (ti < 0 || vi < 0) return null;
    let best = null;
    for (const l of rows.slice(1)) {
      const c = cells(l);
      const d = c[ti], v = Number(String(c[vi]).replace(',', '.'));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !isFinite(v) || v <= 0) continue;
      if (date && d > date) continue;
      if (!best || d > best.date) best = { date: d, rate: v / Math.pow(10, mi >= 0 ? Number(c[mi]) || 0 : 0) };
    }
    return best;
  }

  // ------------------------------------------------------------------ text out of positioned pieces

  /** Joins positioned text pieces ({str, x, y, w, h}, y downwards) into lines, with a wide gap kept as two spaces. */
  function rowsFromPieces(pieces) {
    const ps = pieces.filter(p => p.str && p.str.trim()).map(p => Object.assign({}, p, { cy: p.y + p.h / 2 }));
    ps.sort((a, b) => a.cy - b.cy || a.x - b.x);
    const rows = [];
    for (const p of ps) {
      const r = rows.find(r => Math.abs(r.cy - p.cy) < Math.max(3, Math.min(r.h, p.h) * 0.5));
      if (r) { r.items.push(p); r.h = Math.max(r.h, p.h); }
      else rows.push({ cy: p.cy, h: p.h, items: [p] });
    }
    rows.sort((a, b) => a.cy - b.cy);
    return rows.map(r => {
      r.items.sort((a, b) => a.x - b.x);
      let s = '', end = null;
      for (const p of r.items) {
        if (end !== null) {
          const gap = p.x - end;
          const ch = Math.max(2, p.h * 0.5);
          s += gap > ch * 1.6 ? '  ' : gap > ch * 0.15 ? ' ' : '';
        }
        s += p.str.trim();
        end = p.x + p.w;
      }
      return s;
    }).join('\n');
  }

  // ------------------------------------------------------------------ guesses that use the vault

  // Long words match inside compounds ("hårtrimmer"); short ones only as whole words, with plural endings.
  const CAT_WORDS = [
    ['Data og tilbehør', 'pc laptop notebook i5 i7 i9 ryzen bærbar macbook chromebook skjerm monitor tastatur keyboard mus mouse webkamera webcam lader charger usb dokking docking ssd harddisk minnepinne router wifi ruter printer skriver kabel hub adapter'],
    ['Mobil og nettbrett', 'iphone ipad pixel mobiltelefon smarttelefon nettbrett tablet galaxy'],
    ['Lyd og bilde', 'wh-1000xm wf-1000xm bose sonos jbl hodetelefon headphone earbuds øreplugg høyttaler speaker soundbar tv projektor kamera camera objektiv mikrofon airpods'],
    ['Hvitevarer', 'oppvaskmaskin vaskemaskin tørketrommel kjøleskap fryser komfyr stekeovn mikrobølgeovn støvsuger'],
    ['Kjøkkenutstyr', 'kaffetrakter kaffemaskin vannkoker brødrister blender airfryer kniv stekepanne kjele gryte servise kjøkkenvekt'],
    ['Møbler', 'sofa stol bord seng madrass hylle kommode skap reol kontorstol'],
    ['Belysning', 'lampe lamp lyspære taklampe leselampe'],
    ['Klær og sko', 'jakke bukse genser skjorte kjole sko støvler sneakers shoes jacket'],
    ['Sport og fritid', 'sykkel ski telt sovepose treningsklokke løpesko ryggsekk kajakk'],
    ['Verktøy', 'drill skrutrekker sag hammer verktøy tool vater multiverktøy'],
    ['Bøker', 'bok book novel roman'],
    ['Smykker og klokker', 'klokke watch ring halskjede armbånd øredobber'],
    ['Kunst og samleobjekter', 'byste bust statue skulptur maleri plakat poster figur'],
    ['Vin og brennevin', 'vin rødvin hvitvin rosévin musserende champagne prosecco whisky cognac akevitt likør øl pilsner'],
    ['Forbruksvarer', 'batteri vaskemiddel oppvaskmiddel såpe sjampo tannkrem toalettpapir tørkepapir'],
    ['Mat og drikke', 'kaffebønner sjokolade krydder hermetikk olivenolje honning syltetøy'],
    ['Elektronikk', 'trimmer barbermaskin hårtørker vekt scale bluetooth'],
  ].map(([c, list]) => [c, new RegExp(list.split(' ').map(w => w.length <= 4 ? '(?<!\\p{L})' + esc(w) + '(?:s|er|en|ene|e)?(?!\\p{L})' : esc(w)).join('|'), 'iu')]);
  /** A category from the name, or from what similar things in the vault already have. */
  function categoryFor(name, vaultItems) {
    const best = matchItem(name, vaultItems || [], 0.35);
    if (best && best.item.category) return best.item.category;
    for (const [c, re] of CAT_WORDS) if (re.test(name)) return c;
    return '';
  }

  const words = s => new Set(String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9æøå]+/).filter(w => w.length > 1 && !STOP.has(w)));
  const STOP = new Set(['og', 'and', 'the', 'for', 'med', 'with', 'til', 'av', 'of', 'i', 'in', 'kvittering', 'sort', 'hvit', 'black', 'white']);
  /** The vault item that looks most like this name, when it is close enough: { item, score }. */
  function matchItem(name, vaultItems, min) {
    const a = words(name);
    if (!a.size) return null;
    let best = null;
    for (const it of vaultItems) {
      const b = words(it.name);
      if (!b.size) continue;
      let both = 0;
      for (const w of a) if (b.has(w)) both++;
      const score = both / Math.min(a.size, b.size);
      if (!best || score > best.score) best = { item: it, score };
    }
    return best && best.score >= (min || 0.6) ? best : null;
  }

  // ------------------------------------------------------------------ reading a file (browser and app)

  async function pdfText(blob, onProgress) {
    const lib = root.pdfjsLib;
    if (!lib) throw new Error('PDF-leseren er ikke lastet.');
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    const pages = [];
    const n = Math.min(doc.numPages, 4);
    for (let k = 1; k <= n; k++) {
      const page = await doc.getPage(k);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const pieces = tc.items.filter(t => t.str !== undefined).map(t => {
        const hgt = Math.hypot(t.transform[2], t.transform[3]) || 10;
        return { str: t.str, x: t.transform[4], y: vp.height - t.transform[5] - hgt, w: t.width, h: hgt };
      });
      pages.push({ text: rowsFromPieces(pieces), page, vp });
    }
    return { doc, pages, n };
  }

  async function pageImage(page) {
    const vp = page.getViewport({ scale: 2.2 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return new Promise(res => c.toBlob(res, 'image/png'));
  }

  /**
   * Text out of a receipt file. ocr(blob) is the store's on-device text recognition for pictures
   * ({ ok, pieces } or { ok: false, error }). Returns { text, how } or throws with a readable message.
   */
  async function readFile(blob, name, ocr, onProgress) {
    const isPdf = /pdf/i.test(blob.type) || /\.pdf$/i.test(name || '');
    const say = t => onProgress && onProgress(t);
    if (isPdf) {
      say('Leser teksten i PDF-en …');
      const r = await pdfText(blob);
      const text = r.pages.map(p => p.text).join('\n');
      if (text.replace(/\s/g, '').length > 40) return { text, how: 'pdf' };
      if (!ocr) throw new Error('PDF-en er et skannet bilde, og tekstgjenkjenning finnes ikke her.');
      const parts = [];
      for (let k = 0; k < r.pages.length; k++) {
        say('Gjenkjenner teksten, side ' + (k + 1) + ' av ' + r.pages.length + ' …');
        const res = await ocr(await pageImage(r.pages[k].page), say);
        if (!res.ok) throw new Error(res.error || 'Tekstgjenkjenningen feilet.');
        parts.push(rowsFromPieces(res.pieces));
      }
      return { text: parts.join('\n'), how: 'ocr' };
    }
    if (!ocr) throw new Error('Tekstgjenkjenning for bilder finnes ikke her.');
    say('Gjenkjenner teksten i bildet …');
    const res = await ocr(blob, say);
    if (!res.ok) throw new Error(res.error || 'Tekstgjenkjenningen feilet.');
    return { text: rowsFromPieces(res.pieces), how: 'ocr' };
  }

  // ------------------------------------------------------------------ text recognition in a browser (computer)

  /* The computer version carries Tesseract in lib/ocr/, wrapped as plain scripts so it also works when
     index.html is opened straight from the disk (file://), where fetch and workers from files are blocked. */
  let tess = null;
  const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Fant ikke ' + src)); document.head.append(s); });
  const b64bytes = b => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  async function browserOcrAvailable() {
    try { await loadScript('lib/ocr/tesseract.min.js'); return !!root.Tesseract; } catch (_) { return false; }
  }
  async function browserOcr(blob, say) {
    try {
      if (!tess) tess = (async () => {
        say && say('Laster tekstgjenkjenningen (første gang tar litt tid) …');
        if (!root.Tesseract) await loadScript('lib/ocr/tesseract.min.js');
        for (const f of ['worker', 'core', 'nor', 'eng']) await loadScript('lib/ocr/' + f + '.js');
        const O = root.__invOcr;
        // The engine goes into the worker's own script: a worker started from file:// may not load other scripts.
        const workerPath = URL.createObjectURL(new Blob([O.core, '\n;\n', O.worker], { type: 'application/javascript' }));
        return root.Tesseract.createWorker([{ code: 'nor', data: b64bytes(O.nor) }, { code: 'eng', data: b64bytes(O.eng) }], 1,
          { workerPath, corePath: 'innebygd.js', workerBlobURL: false, cacheMethod: 'none', gzip: true });
      })();
      const w = await tess;
      const { data } = await w.recognize(blob, {}, { blocks: true });
      const pieces = [];
      for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) for (const wd of l.words || []) {
        pieces.push({ str: wd.text, x: wd.bbox.x0, y: wd.bbox.y0, w: wd.bbox.x1 - wd.bbox.x0, h: Math.max(1, l.bbox.y1 - l.bbox.y0) });
      }
      return { ok: true, pieces };
    } catch (e) {
      tess = null;
      return { ok: false, error: /Fant ikke lib\/ocr/.test(e.message) ? 'Tekstgjenkjenning for bilder følger med PC-versjonen (zip-filen), ikke her.' : (e.message || String(e)) };
    }
  }

  root.Receipt = { amounts, findDate, parse, rateFrom, rowsFromPieces, categoryFor, matchItem, readFile, browserOcr, browserOcrAvailable, STORES };
  if (typeof module !== 'undefined') module.exports = root.Receipt;
})(typeof window !== 'undefined' ? window : globalThis);
