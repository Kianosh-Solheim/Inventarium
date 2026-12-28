/* Inventarium — the inventory read from a vault: which notes are items, what their properties mean,
 * how [[links]] find their files. No screen and no storage here, so it can be tested on its own.
 */
(function (root) {
  'use strict';
  const FM = (typeof module !== 'undefined' && module.exports) ? require('./frontmatter.js') : root.Frontmatter;

  const K = {
    place: 'Plassering', photo: 'Photo', images: 'Bilder', value: 'Verdi (kr)',
    date: 'Anskaffelse', receipt: 'Kvittering/Bankutskrift', tags: 'tags',
    category: 'Kategori', warranty: 'Garanti til', barcode: 'Strekkode', carry: 'Følger med meg', home: 'Fast plass',
    author: 'Forfatter', year: 'Utgitt', isbn: 'ISBN', read: 'Lest', readDate: 'Lest dato', collection: 'Samling',
    how: 'Anskaffet som', newPrice: 'Nypris (kr)', seller: 'Kjøpt fra', originals: 'Original kvittering', giver: 'Gave fra', occasion: 'Anledning', lapp: 'Lapp',
    paid: 'Betalt (kr)', origPrice: 'Originalpris',
    models: '3D-modell', wrapKind: '3D innpakningstype', bow: '3D sløyfe', cardFace: '3D kort overflate', paper: '3D papir', bowKind: '3D sløyfetype', folds: '3D brett',
    serial: 'Serienummer', imei: 'IMEI', lentTo: 'Utlånt til', lentDate: 'Utlånt dato', lentDue: 'Tilbake innen',
    count: 'Antall', bestBefore: 'Best før', usedUp: 'Brukt opp',
    vintage: 'Årgang', wineType: 'Vintype', drinkFrom: 'Drikkes fra', drinkTo: 'Drikkes til', food: 'Passer til', serve: 'Servering', wineSource: 'Vininfo fra', minCount: 'Minst',
    goneHow: 'Avhendet', goneDate: 'Avhendet dato', goneTo: 'Avhendet til', goneSum: 'Fikk igjen (kr)',
    care: 'Vedlikehold', docs: 'Dokumenter', insured: 'Egen forsikring',
  };
  /**
   * How a thing came to be owned: bought new (no mark), bought used, or a gift. For a used thing, Verdi (kr) is what
   * was paid for it, Nypris (kr) what it cost new, Kvittering/Bankutskrift the receipts of this purchase (a Finn
   * transaction, a bank statement) and Original kvittering the first owner's receipts. For a gift, Verdi (kr) is what it is
   * worth, Gave fra who gave it, Anledning what it was for ("Jul", or "Jul 2026" when the date does not say). Lapp is a short card of text, on anything.
   */
  const HOW = { brukt: 'Brukt', gave: 'Gave' };
  const HOW_NAMES = { '': 'Kjøpt ny', brukt: 'Kjøpt brukt', gave: 'Gave' };
  function howOf(v) {
    const s = String(v === null || v === undefined ? '' : v).toLowerCase();
    return /brukt|used|second/.test(s) ? 'brukt' : /gave|gift/.test(s) ? 'gave' : '';
  }
  // ------------------------------------------------------------------ gifts: occasion, year, who from

  /** Occasions offered in the form; anything else can be typed. */
  const OCCASIONS = ['Jul', 'Bursdag', 'Konfirmasjon', 'Bryllup', 'Eksamen', 'Innflytting', 'Påske'];
  /** "julen 2026" → { name: 'Jul', year: 2026 }. The same occasion written in different ways gets one name. */
  function parseOccasion(v) {
    let s = plainText(v).replace(/\s+/g, ' '), year = null;
    const m = /^(.*?)[\s,(]*\b((?:19|20)\d{2})\)?$/.exec(s);
    if (m) { s = m[1].trim(); year = Number(m[2]); }
    if (/^(jul|julen|jula|julaften|julegave|julegaver|christmas|xmas)$/i.test(s)) s = 'Jul';
    else if (/^(bursdag|bursdagen|bursdagsgave|fødselsdag|fødselsdagen|birthday)$/i.test(s)) s = 'Bursdag';
    else s = s.charAt(0).toUpperCase() + s.slice(1);
    return { occasion: s, occasionYear: year };
  }
  /** The year a gift was given: the one written with the occasion, else its date's. A Christmas gift from January is last year's. */
  function giftYear(i) {
    if (i.occasionYear) return i.occasionYear;
    if (!i.date) return null;
    const [y, m] = i.date.split('-').map(Number);
    return i.occasion === 'Jul' && m === 1 ? y - 1 : y;
  }
  /** "Filip, Emilie og Teddy" → each of them, so a shared gift is found under every giver. */
  function givers(i) {
    const seen = new Map();
    for (const raw of String(i.giver || '').split(/\s*[,;&+\n]\s*|\s+(?:og|and)\s+/i)) { const n = linkTarget(raw); if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n); }
    return [...seen.values()];
  }
  const isGift = i => i.how === 'gave';
  /** The filter's value for gifts that lack an occasion or a year. */
  const NONE = '\u0001uten';
  const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
  /** Whether a gift fits the filter [f] = { occasion, year, giver }, each left out (null) or a value; [skip] leaves one of them out. */
  function giftFits(i, f, skip) {
    const occ = skip === 'occasion' ? null : f.occasion, year = skip === 'year' ? null : f.year, giver = skip === 'giver' ? null : f.giver;
    return isGift(i) && (!occ || (occ === NONE ? !i.occasion : sameName(i.occasion, occ)))
      && (!year || (year === NONE ? !giftYear(i) : giftYear(i) === year))
      && (!giver || (giver === NONE ? !givers(i).length : givers(i).some(g => sameName(g, giver))));
  }
  /**
   * What can be chosen, with how many gifts each choice gives together with the other choices made:
   * { occasion, year, giver }, each a list of { value, count }. Those without a value come last, as NONE.
   */
  function giftChoices(gifts, f) {
    const of = (kind, valuesOf, order) => {
      const m = new Map(), add = (v, n) => { const k = String(v).toLowerCase(); if (!m.has(k)) m.set(k, { value: v, count: 0 }); m.get(k).count += n; };
      for (const i of gifts) if (giftFits(i, f, kind)) { const vs = valuesOf(i); for (const v of vs.length ? vs : [NONE]) add(v, 1); }
      if (f[kind]) add(f[kind], 0);   // the chosen one stays, so it can be let go again
      return [...m.values()].sort((a, b) => (a.value === NONE) - (b.value === NONE) || order(a, b));
    };
    const byCount = (a, b) => b.count - a.count || String(a.value).localeCompare(String(b.value), 'nb');
    return {
      occasion: of('occasion', i => i.occasion ? [i.occasion] : [], byCount),
      year: of('year', i => giftYear(i) ? [giftYear(i)] : [], (a, b) => b.value - a.value),
      giver: of('giver', givers, byCount),
    };
  }
  /** The occasions there were gifts on, "Jul 2026", "Bursdag 2026" …, newest first: [{ occasion, year, gifts }]. */
  function giftEvents(gifts) {
    const m = new Map();
    for (const i of gifts) if (isGift(i) && i.occasion) {
      const year = giftYear(i), k = i.occasion.toLowerCase() + '|' + year;
      if (!m.has(k)) m.set(k, { occasion: i.occasion, year, gifts: [] });
      m.get(k).gifts.push(i);
    }
    return [...m.values()].sort((a, b) => (b.year || 0) - (a.year || 0) || b.gifts.length - a.gifts.length || a.occasion.localeCompare(b.occasion, 'nb'));
  }
  /** A guess at the occasion of a gift that has none: what the card says, else the date (Christmas). '' without a clue. */
  function guessOccasion(i) {
    if (!isGift(i) || i.occasion) return '';
    const t = i.lapp || '';
    if (/\b(god|gledelig|riktig god) jul\b|julehilsen|merry (christmas|xmas)|happy christmas/i.test(t)) return 'Jul';
    if (/gratulerer med (dagen|bursdagen|fødselsdagen)|happy birthday|(bursdag|fødselsdag)(en)?\b/i.test(t)) return 'Bursdag';
    return /-12-2[45]$/.test(i.date || '') ? 'Jul' : '';
  }
  /** "Jul 2026" for the note; the year only when it is given. */
  const occasionText = (name, year) => { const o = parseOccasion(name); return o.occasion ? o.occasion + (year || o.occasionYear ? ' ' + (year || o.occasionYear) : '') : ''; };

  /**
   * The 3D view's pictures: each slot's property and what it is called in the form. Each holds one photo, straightened
   * so it shows that side and nothing else. The thing (or book) itself, the wrapping it came in, the card with it, and the box it was sent in.
   */
  const SIDES = {
    front: '3D forside', spine: '3D rygg', back: '3D bakside', top: '3D topp',
    wrap: '3D innpakning', wrapSide: '3D innpakning side', wrapRight: '3D innpakning høyre side', wrapBack: '3D innpakning bak', wrapEnd: '3D innpakning ende', wrapTop: '3D innpakning topp', envelope: '3D konvolutt',
    card: '3D kort', cardIn: '3D kort innside', cardBack: '3D kort bakside', cardFoil: '3D kort folie',
    ship: '3D eske', shipBack: '3D eske bak', shipTop: '3D eske over', shipBottom: '3D eske under', shipEnd: '3D eske ende', shipFar: '3D eske bortre ende', shipFlap: '3D eske klaff',
  };
  /** The slots that only a gift has. */
  const GIFT_SIDES = ['wrap', 'wrapSide', 'wrapRight', 'wrapBack', 'wrapEnd', 'wrapTop', 'envelope', 'card', 'cardIn', 'cardBack', 'cardFoil', 'ship', 'shipBack', 'shipTop', 'shipBottom', 'shipEnd', 'shipFar', 'shipFlap'];
  /** The ribbons the form offers, as written in the note. A colour code (#b3141f) works there too, and several: «Rød, hvit og grønn». */
  const BOWS = { 'Rød': '#a80f1e', 'Vinrød': '#a00c1c', 'Gull': '#c39a3b', 'Sølv': '#b4b8bd', 'Grønn': '#1f6b3a', 'Blå': '#23508f', 'Hvit': '#efece4', 'Svart': '#22211f', 'Naturbrun': '#b08a55' };
  function bowColour(name) {
    const s = String(name || '').trim(), key = Object.keys(BOWS).find(k => k.toLowerCase() === s.toLowerCase());
    return key ? BOWS[key] : /^#[0-9a-f]{6}$/i.test(s) ? s : null;
  }
  /** The colours of a ribbon, or null when none is known. */
  function bowColours(names) {
    const list = String(names || '').split(/\s*(?:,|\+|\/|\bog\b)\s*/i).map(bowColour).filter(Boolean);
    return list.length ? list : null;
  }
  /** What a gift's paper is like («Blankt og slitt»): { gloss, worn, foil }, or null for paper drawn plain and even. */
  function paperOf(text) {
    const s = String(text || ''), gloss = /blank/i.test(s), worn = /slitt/i.test(s), foil = /folie/i.test(s);
    return gloss || worn || foil || /matt/i.test(s) ? { gloss: gloss || foil, worn, foil } : null;
  }
  /** The colour of a card's glitter («Rød glitter»), or null when its front is only the picture. */
  function glitterColour(text) {
    const m = /^(.+?)\s*glitter$/i.exec(String(text || '').trim());
    return m ? bowColour(m[1]) : null;
  }
  /** How a sheet of paper has been folded («2 x 4»: across and down), or null. */
  function foldsOf(text) {
    const m = /^(\d)\s*[x×]\s*(\d)$/i.exec(String(text || '').trim()), n = m && [Number(m[1]), Number(m[2])];
    return n && Math.min(...n) > 0 && n[0] * n[1] > 1 ? n : null;
  }
  const MODEL_FILE = /\.(glb|stl|obj)$/i;
  /** The 3D files and pictures of a note: { models: [{link, path}], sides: { front: {link, path}, … }, bag: a gift bag, roll: a rounded parcel, bow: the ribbon's colours, cardFace: what the card's front is made of, paper: what the wrapping paper is like, simpleBow: tied with one ribbon, longBow: long curled ends, twine: jute twine, folds: how a sheet was folded }. */
  function threeOf(props, path, idx) {
    const sides = {};
    for (const [k, key] of Object.entries(SIDES)) { const f = fileLinks(props[key], path, idx)[0]; if (f) sides[k] = f; }
    return { models: fileLinks(props[K.models], path, idx), sides, bag: /^(gave)?pose$/i.test(plainText(props[K.wrapKind])), roll: /^rull$/i.test(plainText(props[K.wrapKind])), bow: plainText(props[K.bow]), cardFace: plainText(props[K.cardFace]), paper: plainText(props[K.paper]), simpleBow: /^enkel$/i.test(plainText(props[K.bowKind])), longBow: /^lange krøller$/i.test(plainText(props[K.bowKind])), twine: /^hyssing$/i.test(plainText(props[K.bowKind])), folds: plainText(props[K.folds]) };
  }
  /** Writes them: [three] = { models: [names], sides: { slot: name }, bag, roll, bow, simpleBow, longBow, twine, folds, paper, cardFace }. The wrapping and card stay only on a gift. */
  function writeThree(ch, three, how) {
    const m = three.models || [];
    ch[K.models] = !m.length ? undefined : m.length === 1 ? wikilink(m[0]) : m.map(wikilink);
    ch[K.folds] = (three.sides || {}).front && foldsOf(three.folds) ? three.folds : undefined;
    const wrapped = how === 'gave' && (three.sides || {}).wrap;
    ch[K.wrapKind] = !wrapped ? undefined : three.bag ? 'Pose' : three.roll ? 'Rull' : undefined;
    ch[K.cardFace] = how === 'gave' && (three.sides || {}).card && three.cardFace ? three.cardFace : undefined;
    ch[K.bow] = wrapped && !three.bag && three.bow ? three.bow : undefined;
    const boxed = wrapped && !three.bag && !three.roll;
    ch[K.paper] = wrapped && three.paper ? three.paper : undefined;
    ch[K.bowKind] = boxed && three.paper && three.bow ? (three.simpleBow ? 'Enkel' : three.longBow ? 'Lange krøller' : three.twine ? 'Hyssing' : undefined) : undefined;
    for (const [k, key] of Object.entries(SIDES)) {
      const name = (three.sides || {})[k];
      ch[key] = name && (how === 'gave' || !GIFT_SIDES.includes(k)) ? wikilink(name) : undefined;
    }
  }
  /** Every file the 3D view uses, for exports. */
  const threeFiles = i => i.three ? [...i.three.models, ...Object.values(i.three.sides)] : [];
  const plainText = v => v === null || v === undefined ? '' : String(Array.isArray(v) ? v.join(', ') : v).trim();
  const fileLinks = (raw, path, idx) => asList(raw).map(r => ({ link: linkTarget(r), path: idx ? idx.resolve(r, path) : null })).filter(x => x.link);

  /** The acquisition fields of a note, shared by items and books. */
  function acquisition(props, path, idx) {
    const how = howOf(props[K.how]);
    return {
      how, newPrice: num(props[K.newPrice]), seller: plainText(props[K.seller]), giver: plainText(props[K.giver]), ...parseOccasion(props[K.occasion]), lapp: plainText(props[K.lapp]),
      originals: fileLinks(props[K.originals], path, idx),
      // what was paid when it differs from the value (free in a bundle), and the price in the receipt's own currency
      paid: num(props[K.paid]), origPrice: plainText(props[K.origPrice]),
    };
  }

  /**
   * Writes the acquisition fields into [ch]. Only the fields that belong to the chosen kind are kept, so a thing
   * changed back to "kjøpt ny" carries no seller or original receipt it no longer has.
   */
  function writeAcquisition(ch, form) {
    const set = (key, v) => { ch[key] = v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length) ? v : undefined; };
    const how = form.how || '';
    set(K.how, HOW[how] || '');
    set(K.newPrice, how && form.newPrice !== null && form.newPrice !== undefined ? form.newPrice : '');
    set(K.seller, how === 'brukt' ? (form.seller || '').trim() : '');
    const orig = how === 'brukt' ? (form.originals || []) : [];
    set(K.originals, orig.length === 1 ? wikilink(orig[0]) : orig.map(wikilink));
    set(K.giver, how === 'gave' ? (form.giver || '').trim() : '');
    if (how !== 'gave') set(K.occasion, '');
    else if ('occasion' in form) set(K.occasion, occasionText(form.occasion, form.occasionYear));
    set(K.lapp, (form.lapp || '').trim());
  }

  /** Writes a loan, or takes it away when [form.lentTo] is empty (the thing came back). */
  function writeLoan(ch, form) {
    const who = (form.lentTo || '').trim();
    ch[K.lentTo] = who || undefined;
    ch[K.lentDate] = who && form.lentDate ? form.lentDate : undefined;
    ch[K.lentDue] = who && form.lentDue ? form.lentDue : undefined;
  }
  /** Days until a lent thing should be back (negative when late), or null. */
  function loanDays(i, at) {
    if (!i.lentTo || !i.lentDue) return null;
    return Math.round((toDate(i.lentDue) - (at || todayDate())) / DAY);
  }

  // ------------------------------------------------------------------ history

  /**
   * A thing's history lives in its note, under a "## Historikk" heading: one list line per event, with a date, or a
   * span of dates, and what happened. "nå" as the end means it is still going on. Readable and editable in Obsidian:
   *
   *   ## Historikk
   *
   *   - 2025-03-01 – 2025-03-20: På reparasjon hos Elkjøp (ny skjerm)
   *   - 2026-11-02 – nå: Lånt ut til Ola
   *   - 2024-06-12: Flyttet til Fantoft
   */
  const HISTORY = 'Historikk';
  const NOW = 'nå';
  const HIST_HEAD = /^(#{1,6})[ \t]+historikk[ \t]*#*[ \t]*$/i;
  const DATE = String.raw`\d{4}(?:-\d{1,2}(?:-\d{1,2})?)?|\d{1,2}\.\d{1,2}\.\d{2,4}`;
  const HIST_LINE = new RegExp(String.raw`^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(?:\*\*)?(${DATE})(?:\s*(?:–|—|-|til)\s*(${DATE}|nå|na|pågår|now|\.\.\.|…))?(?:\*\*)?\s*(?::|–|—|-)?\s*(.*)$`, 'i');
  const LIST = /^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/;

  /** "17.3.2025" → "2025-03-17", "2025-3" → "2025-03"; other forms are kept as they are. */
  function histDate(s) {
    const t = String(s || '').trim();
    let m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/.exec(t);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'); }
    m = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(t);
    if (m) return m[1] + (m[2] ? '-' + m[2].padStart(2, '0') : '') + (m[3] ? '-' + m[3].padStart(2, '0') : '');
    return t;
  }

  /**
   * Splits a note body into its notes and its history: { notes, history: [{ from, to, text }] }. [to] is '' for a
   * single day and NOW for something still going on. The notes are the body with the history section taken out.
   */
  function splitHistory(body) {
    const lines = String(body || '').split(/\r?\n/);
    let start = -1, level = 0;
    for (let k = 0; k < lines.length; k++) { const m = HIST_HEAD.exec(lines[k]); if (m) { start = k; level = m[1].length; break; } }
    if (start < 0) return { notes: String(body || ''), history: [] };
    let end = lines.length;
    for (let k = start + 1; k < lines.length; k++) { const m = /^(#{1,6})\s/.exec(lines[k]); if (m && m[1].length <= level) { end = k; break; } }
    const history = [];
    for (const raw of lines.slice(start + 1, end)) {
      const line = raw.trim();
      if (!line) continue;
      const m = HIST_LINE.exec(line);
      if (m) {
        const to = m[2] ? (/^(nå|na|pågår|now|\.\.\.|…)$/i.test(m[2]) ? NOW : histDate(m[2])) : '';
        history.push({ from: histDate(m[1]), to, text: m[3].trim() });
      } else if (LIST.test(line)) history.push({ from: '', to: '', text: LIST.exec(line)[1].trim() });
      else if (history.length && /^\s/.test(raw)) history[history.length - 1].text += ' ' + line;   // a wrapped line
      else history.push({ from: '', to: '', text: line });
    }
    const before = lines.slice(0, start).join('\n').replace(/\s+$/, '');
    const after = lines.slice(end).join('\n').replace(/^\s+/, '').replace(/\s+$/, '');
    const notes = [before, after].filter(Boolean).join('\n\n');
    return { notes: notes ? notes + '\n' : '', history };
  }

  /** History in time order: dated events oldest first, undated ones last, each as it was written otherwise. */
  function sortHistory(list) {
    return list.map((e, k) => [e, k]).sort(([a, i], [b, j]) => (a.from ? 0 : 1) - (b.from ? 0 : 1) || (a.from || '').localeCompare(b.from || '') || i - j).map(([e]) => e);
  }

  /** One event as its Markdown line. */
  function historyLine(e) {
    const text = String(e.text || '').replace(/\s*\n\s*/g, ' ').trim();
    const from = histDate(e.from);
    if (!from) return '- ' + text;
    const to = e.to === NOW ? NOW : histDate(e.to);
    return '- ' + from + (to && to !== from ? ' – ' + to : '') + (text ? ': ' + text : '');
  }

  /** The body with [history] written as its "## Historikk" section, after the notes; no section when it is empty. */
  function joinHistory(notes, history) {
    const list = sortHistory((history || []).filter(e => (e.from || '').trim() || (e.text || '').trim()));
    const n = String(notes || '').replace(/\s+$/, '');
    if (!list.length) return n ? n + '\n' : '';
    return (n ? n + '\n\n' : '') + '## ' + HISTORY + '\n\n' + list.map(historyLine).join('\n') + '\n';
  }

  /** "1. mars 2025 – 20. mars 2025", "Fra 2. november 2026, pågår", "Mars 2025". */
  function historyWhen(e) {
    const one = d => /^\d{4}-\d{2}-\d{2}$/.test(d) ? dateLong(d) : /^\d{4}-\d{2}$/.test(d) ? MONTHS[Number(d.slice(5)) - 1] + ' ' + d.slice(0, 4) : d;
    if (!e.from) return '';
    if (e.to === NOW) return 'Fra ' + one(e.from) + ', pågår';
    if (e.to && e.to !== e.from) return one(e.from) + ' – ' + one(e.to);
    const s = one(e.from);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** Book notes carry this tag instead of Inventarium, so they stay out of the main list. */
  const BOOK_TAG = 'Bok';

  /** Categories offered in the form, with the yearly loss of value used for "anslått verdi i dag" (percent). */
  const CATEGORIES = [
    ['Elektronikk', 20], ['Data og tilbehør', 25], ['Mobil og nettbrett', 30], ['Lyd og bilde', 20],
    ['Hvitevarer', 10], ['Kjøkkenutstyr', 10], ['Møbler', 10], ['Belysning', 10], ['Klær og sko', 30],
    ['Sport og fritid', 15], ['Verktøy', 10], ['Bøker', 5], ['Kunst og samleobjekter', 0], ['Smykker og klokker', 0],
    ['Mat og drikke', 0], ['Vin og brennevin', 0], ['Forbruksvarer', 0], ['Annet', 15],
  ];
  /** Categories for things that are used up: eaten, drunk or worn out. The short ones are what people write themselves. */
  const USED_UP = /^(mat( og drikke)?|drikke|drikkevarer|dagligvarer|matvarer|vin( og brennevin)?|rødvin|hvitvin|musserende( vin)?|champagne|øl|brennevin|forbruksvarer?|forbruk|batterier?|hygiene|rengjøring)$/i;
  const WINE = /^(vin( og brennevin)?|rødvin|hvitvin|musserende( vin)?|champagne|øl|brennevin)$/i;
  const DEFAULT_RATES = Object.fromEntries(CATEGORIES);
  /** An item without a category loses this much a year. */
  const FALLBACK_RATE = 15;
  /** No item is estimated below this share of what it cost. */
  const FLOOR = 0.1;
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

  function hasTag(props, tag) {
    const want = (tag || TAG).toLowerCase();
    return asList(props[K.tags]).some(t => String(t).replace(/^#/, '').toLowerCase() === want);
  }
  const truthy = v => v === true || /^(true|ja|yes|x|1)$/i.test(String(v === null || v === undefined ? '' : v).trim());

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
    const carry = truthy(props[K.carry]);
    const home = carry && props[K.home] ? String(asList(props[K.home])[0]).trim() : '';
    const places = asList(props[K.place]).map(String).filter(Boolean);
    if (home && !places.includes(home)) places.unshift(home);
    const imgsRaw = asList(props[K.images]).length ? asList(props[K.images]) : asList(props[K.photo]);
    const images = imgsRaw.map(r => ({ link: linkTarget(r), path: idx ? idx.resolve(r, path) : null })).filter(x => x.link);
    const receipts = asList(props[K.receipt]).map(r => ({ link: linkTarget(r), path: idx ? idx.resolve(r, path) : null })).filter(x => x.link);
    const colLink = props[K.collection] ? linkTarget(asList(props[K.collection])[0]) : '';
    const col = colLink && idx ? idx.resolve(colLink, path) : null;
    return {
      path, name: stem(path), doc, props, body: doc.body, ...splitHistory(doc.body),
      // The collection this item is a part of (a painting in its frame, a set): the link, and the note it finds.
      collectionLink: colLink, collection: col && col !== path ? col : null,
      value: num(props[K.value]),
      date: isoDate(props[K.date]),
      places, carry, home,
      category: props[K.category] ? String(asList(props[K.category])[0]).trim() : '',
      warranty: isoDate(props[K.warranty]),
      barcode: props[K.barcode] === null || props[K.barcode] === undefined ? '' : String(props[K.barcode]).trim(),
      ...idsOf(props), ...loanOf(props), ...useOf(props), ...keepOf(props), docs: fileLinks(props[K.docs], path, idx),
      images, receipts, ...acquisition(props, path, idx), three: threeOf(props, path, idx),
    };
  }

  /** Serial numbers and IMEIs (a phone with two SIM slots has two), as written: one, or a list. */
  const codes = v => asList(v).map(x => String(x).trim()).filter(Boolean);
  function idsOf(props) { return { serials: codes(props[K.serial]), imeis: codes(props[K.imei]) }; }
  /** Who has borrowed the thing, since when, and when it should come back. */
  function loanOf(props) {
    return { lentTo: plainText(props[K.lentTo]), lentDate: isoDate(props[K.lentDate]), lentDue: isoDate(props[K.lentDue]) };
  }
  /**
   * What is used up: how many there are, best before and the day the last one went. For wine and the like also the
   * vintage, what kind it is, the years to drink it in, what it goes with, how to serve it, and who says so.
   */
  function useOf(props) {
    const y = k => { const n = num(props[k]); return n !== null && n >= 1000 && n <= 9999 ? Math.trunc(n) : null; };
    return {
      count: num(props[K.count]), minCount: num(props[K.minCount]), bestBefore: isoDate(props[K.bestBefore]), usedUp: isoDate(props[K.usedUp]),
      vintage: y(K.vintage), wineType: plainText(props[K.wineType]), drinkFrom: y(K.drinkFrom), drinkTo: y(K.drinkTo),
      food: asList(props[K.food]).map(String).join(', ').trim(), serve: plainText(props[K.serve]), wineSource: plainText(props[K.wineSource]),
    };
  }
  /**
   * Things that left in another way: sold, given away, lost, stolen or thrown out, when, to whom and what came back for
   * it (the price, or the insurance). And what is said about the thing besides: maintenance and an insurance of its own.
   */
  const GONE = ['Solgt', 'Gitt bort', 'Mistet', 'Stjålet', 'Kastet'];
  function keepOf(props) {
    const how = plainText(props[K.goneHow]), date = isoDate(props[K.goneDate]);
    return {
      goneHow: GONE.find(g => g.toLowerCase() === how.toLowerCase()) || how || (date ? 'Avhendet' : ''), goneDate: date, goneTo: plainText(props[K.goneTo]), goneSum: num(props[K.goneSum]),
      care: asList(props[K.care]).map(x => String(x).trim()).filter(Boolean),
      insured: truthy(props[K.insured]) ? 'Ja' : /^(false|nei|no|0)$/i.test(plainText(props[K.insured])) ? '' : plainText(props[K.insured]),
    };
  }
  /** No longer owned, whichever way it went. */
  const isGone = i => !!(i.usedUp || i.goneHow);
  /** "Solgt 3. januar 2027 til Ola for 500 kr". */
  function goneText(i) {
    return i.goneHow + (i.goneDate ? ' ' + dateLong(i.goneDate) : '') + (i.goneTo ? ' til ' + i.goneTo : '')
      + ((i.goneSum ?? null) !== null ? (i.goneHow === 'Solgt' ? ' for ' : ', fikk igjen ') + kr(i.goneSum) : '');
  }
  /** Something that is used up: by its category, or because the note says how many, best before or used up. */
  const isConsumable = i => USED_UP.test(i.category || '') || (i.count ?? null) !== null || (i.minCount ?? null) !== null || !!i.bestBefore || !!i.usedUp || isWine(i);
  const isWine = i => WINE.test(i.category || '') || !!(i.vintage || i.wineType || i.drinkFrom || i.drinkTo);
  /** "A, B" or "A\nB" typed in a field → the list of codes, without doubles. */
  function splitCodes(text) {
    return [...new Set(String(text || '').split(/[,;\n]+/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  }
  /** An IMEI is 15 digits with a Luhn check digit. */
  function isImei(code) {
    const c = String(code || '').replace(/\D/g, '');
    if (c.length !== 15) return false;
    let sum = 0;
    for (let k = 0; k < 15; k++) { let d = Number(c[k]); if (k % 2) { d *= 2; if (d > 9) d -= 9; } sum += d; }
    return sum % 10 === 0;
  }

  /**
   * One note → a book, or null. A book has the same shape as an item (so totals, value today and the report work
   * on it), plus its own fields. [collection] is the path of the item it belongs to, when its link resolves.
   */
  function book(path, text, idx) {
    const doc = FM.parse(text);
    const props = FM.props(doc);
    if (!hasTag(props, BOOK_TAG) || hasTag(props, TAG)) return null;
    const imgsRaw = asList(props[K.images]).length ? asList(props[K.images]) : asList(props[K.photo]);
    const images = imgsRaw.map(r => ({ link: linkTarget(r), path: idx ? idx.resolve(r, path) : null })).filter(x => x.link);
    const receipts = asList(props[K.receipt]).map(r => ({ link: linkTarget(r), path: idx ? idx.resolve(r, path) : null })).filter(x => x.link);
    const colLink = props[K.collection] ? linkTarget(asList(props[K.collection])[0]) : '';
    const y = props[K.year] === null || props[K.year] === undefined ? '' : String(props[K.year]).trim();
    return {
      kind: 'book', path, name: stem(path), doc, props, body: doc.body, ...splitHistory(doc.body),
      authors: asList(props[K.author]).map(a => linkTarget(a) || String(a)).map(s => s.trim()).filter(Boolean),
      year: /^\d{4}/.test(y) ? y.slice(0, 4) : y,
      isbn: props[K.isbn] === null || props[K.isbn] === undefined ? '' : String(props[K.isbn]).replace(/[^0-9Xx]/g, '').toUpperCase(),
      read: truthy(props[K.read]),
      readDate: isoDate(props[K.readDate]),
      collectionLink: colLink,
      collection: colLink && idx ? idx.resolve(colLink, path) : null,
      value: num(props[K.value]),
      date: isoDate(props[K.date]),
      places: asList(props[K.place]).map(String).filter(Boolean),
      category: props[K.category] ? String(asList(props[K.category])[0]).trim() : 'Bøker',
      warranty: null, barcode: '', serials: [], imeis: [], lentTo: '', lentDate: null, lentDue: null, ...useOf({}), ...keepOf({}), docs: [],
      images, receipts, ...acquisition(props, path, idx), three: threeOf(props, path, idx),
    };
  }

  /** Writes a book back to its note. [form]: title is the file name; the rest are the fields. */
  function bookText(b, form) {
    const doc = b ? b.doc : FM.parse('');
    const had = b ? b.props : {};
    const ch = {};
    const opt = (key, v) => { ch[key] = v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length) ? v : (key in had ? null : undefined); };
    opt(K.author, form.authors.length > 1 || (Array.isArray(had[K.author]) && form.authors.length) ? form.authors : form.authors[0]);
    opt(K.year, form.year && /^\d{4}$/.test(form.year) ? Number(form.year) : form.year);
    opt(K.isbn, form.isbn ? String(form.isbn) : '');
    ch[K.read] = !!form.read;
    opt(K.readDate, form.read ? form.readDate : '');
    opt(K.collection, form.collection ? wikilink(form.collection) : '');
    const imgs = form.images.map(wikilink);
    ch[K.photo] = imgs.length ? imgs[0] : undefined;
    ch[K.images] = imgs.length > 1 || (K.images in had && imgs.length) ? imgs : undefined;
    opt(K.value, form.value);
    opt(K.date, form.date);
    opt(K.place, form.places && form.places.length ? form.places : null);
    if ('receipts' in form) ch[K.receipt] = !form.receipts.length ? undefined : form.receipts.length === 1 ? wikilink(form.receipts[0]) : form.receipts.map(wikilink);
    if ('how' in form) writeAcquisition(ch, form);
    if ('three' in form) writeThree(ch, form.three, form.how);
    // Extra fields from an import (Forlag, Sider, Emner, Serie, Lagt til); empty ones are left out.
    for (const [k, v] of Object.entries(form.extra || {})) if (!(k in ch)) opt(k, v);
    const tags = asList(had[K.tags]).map(String);
    if (!tags.some(t => t.replace(/^#/, '').toLowerCase() === BOOK_TAG.toLowerCase())) tags.push(BOOK_TAG);
    ch[K.tags] = tags;
    return FM.stringify(doc, ch, form.body);
  }

  /** Words to search by for how a thing was acquired: "brukt", "gave", the giver, the seller, the note. */
  const acqText = i => [i.how ? HOW_NAMES[i.how] + ' ' + i.how : '', i.giver, i.how === 'gave' && i.occasion ? occasionText(i.occasion, giftYear(i)) : '', i.seller, i.lapp].filter(Boolean).join(' ');
  /** What was saved by buying used: price new less price paid, or null when either is missing. */
  const saved = i => i.how === 'brukt' && i.newPrice !== null && i.newPrice !== undefined && i.value !== null && i.value !== undefined && i.newPrice > i.value ? i.newPrice - i.value : null;

  /**
   * What the totals add up, so nothing is counted twice. A collection with a price of its own covers its parts and
   * books; a collection without one counts through its parts. Books on their own count when they have a value.
   * [all]: every item, when [items] is a filtered list (to know which collections have a price).
   */
  function counted(items, books, all) {
    const priced = new Map((all || items).map(i => [i.path, i.value !== null && i.value !== undefined]));
    const covered = x => !!x.collection && priced.get(x.collection) === true;
    return items.filter(i => !covered(i)).concat((books || []).filter(b => !covered(b) && b.value !== null && (!b.collection || priced.has(b.collection))));
  }

  /** A collection's value: its own price, else what its parts add up to (null when nothing has a value). */
  function groupValue(col, parts) {
    if (col.value !== null && col.value !== undefined) return col.value;
    const vals = (parts || []).map(p => p.value).filter(v => v !== null && v !== undefined);
    return vals.length ? vals.reduce((s, v) => s + v, 0) : null;
  }

  // ------------------------------------------------------------------ one folder per thing

  /**
   * Every thing and book has a folder of its own, named like it, with its note and the files only it uses:
   *
   *   Inventarium/Bøker/Momo/Momo.md, Momo (omslag).jpg, Momo (3D rygg).jpg …
   *
   * A collection's parts have their folders inside the collection's. Notes from before lie side by side in one folder
   * with their files in another; both are read alike, since links find files by name.
   */
  const folderName = name => safeName(name).replace(/[. ]+$/, '') || 'Uten navn';
  /** The note's own folder, or null when it lies among others. */
  function ownFolder(path) {
    const d = dirname(path);
    return d && basename(d).toLowerCase() === folderName(stem(path)).toLowerCase() ? d : null;
  }
  /** The folder a note's own folder is in (or the note itself, without one). */
  const container = path => { const own = ownFolder(path); return own ? dirname(own) : dirname(path); };
  /** Where the parts of the collection at [path] are kept. */
  const partsFolder = path => ownFolder(path) || join(dirname(path), folderName(stem(path)));
  const notePath = (dir, name) => join(join(dir, folderName(name)), safeName(name) + '.md');
  /** The folder the books of a collection are in, or books on their own. */
  const booksIn = (booksDir, collectionName) => collectionName ? join(booksDir, folderName(collectionName)) : booksDir;

  /** What a note's text links to: [{ target, byPath }]. byPath: the link spells out folders, so moving would break it. */
  function linksIn(text) {
    const out = [];
    for (const m of String(text).matchAll(/\[\[([^\]\n]+)\]\]/g)) out.push(linkTarget(m[1]));
    for (const m of String(text).matchAll(/\]\((<[^>\n]+>|[^)\s]+)/g)) {
      const t = m[1].replace(/^<|>$/g, '');
      if (/^[a-z][a-z0-9+.-]*:/i.test(t)) continue;
      try { out.push(decodeURIComponent(t).split('#')[0]); } catch (_) { out.push(t); }
    }
    return out.filter(Boolean).map(target => ({ target, byPath: target.includes('/') }));
  }
  /**
   * Which notes use each file: { users: Map(file → Set(note)), pinned: Set(files that must stay where they are) }.
   * [notes]: [{ path, text }] of every note in the vault; [others]: the text of canvases and bases, which name full paths.
   */
  function fileUse(notes, idx, others) {
    const users = new Map(), pinned = new Set();
    for (const n of notes) for (const l of linksIn(n.text)) {
      const f = idx.resolve(l.target, n.path);
      if (!f || /\.md$/i.test(f)) continue;
      if (!users.has(f)) users.set(f, new Set());
      users.get(f).add(n.path);
      if (l.byPath) pinned.add(f);
    }
    for (const f of users.keys()) if ((others || []).some(t => t.includes(f))) pinned.add(f);
    return { users, pinned };
  }

  /** The folder inside a thing's own where the pictures that only the 3D view uses are kept, out of the way. */
  const THREE_DIR = '3D-bilder';
  /** The names (lower case) of a note's pictures for the 3D view that it shows nowhere else, so not a front that is its cover too. */
  function threeOnly(props, body) {
    const slots = Object.values(SIDES), names = targets => targets.map(t => basename(t).toLowerCase());
    const rest = Object.entries(props).filter(([k]) => !slots.includes(k)).flatMap(([, v]) => asList(v)).filter(v => typeof v === 'string').map(linkTarget);
    const shown = new Set(names([...rest, ...linksIn(body || '').map(l => l.target)]));
    return new Set(names(slots.flatMap(k => asList(props[k])).map(linkTarget)).filter(n => n && !shown.has(n)));
  }

  /**
   * What must move for [it] to lie in its own folder in [dir] under [name]: { path, folder, from, moves: [[from, to]] },
   * the note last. Along go everything in the folder it had (a collection's parts too) and the files elsewhere that only
   * this note uses. A file shared by several notes, like one receipt for three things, stays. Pictures only for the 3D
   * view go in their own folder inside it.
   */
  function relocation(it, dir, name, files, use) {
    const own = ownFolder(it.path);
    let folder = join(dir, folderName(name));
    if (own && own.toLowerCase() === folder.toLowerCase()) folder = own;   // only capitals changed
    const path = join(folder, safeName(name) + '.md');
    const from = own || (it.parts ? partsFolder(it.path) : null);
    const all = new Set(files), count = new Map(), moves = [], three = threeOnly(it.props, it.body);
    for (const f of files) { const k = basename(f).toLowerCase(); count.set(k, (count.get(k) || 0) + 1); }
    if (path !== it.path && all.has(path)) throw new Error('Det finnes allerede en ting som heter ' + name + ' der.');
    for (const f of files) {
      if (f === it.path) continue;
      let to = null;
      if (from && from !== folder && f.startsWith(from + '/')) to = folder + f.slice(from.length);
      else if (!f.startsWith(folder + '/')) {
        const u = use.users.get(f);
        if (u && u.size === 1 && u.has(it.path) && !use.pinned.has(f) && count.get(basename(f).toLowerCase()) === 1 && !f.startsWith('.')) to = join(folder, basename(f));
      }
      const at = to || f, name3 = basename(f).toLowerCase(), users = use.users.get(f);
      if (three.has(name3) && dirname(at) === folder && count.get(name3) === 1 && !use.pinned.has(f) && users && users.size === 1 && users.has(it.path)) {
        const inner = join(join(folder, THREE_DIR), basename(f));
        if (!all.has(inner)) to = inner;
      }
      if (to && all.has(to)) { if (from && f.startsWith(from + '/')) throw new Error('Det finnes allerede en fil som heter ' + to); to = null; }
      if (to) moves.push([f, to]);
    }
    if (path !== it.path) moves.push([it.path, path]);
    return { path, folder, from: from && from !== folder ? from : null, moves };
  }

  /** A table that lists only the notes lying directly in [dir] (file.folder == "…") made to look in its folders too. */
  function baseWithFolders(text, dir) {
    const d = dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return String(text).replace(new RegExp('file\\.folder\\s*==\\s*(["\'])' + d + '/?\\1', 'g'), (_, q) => 'file.inFolder(' + q + dir + q + ')');
  }

  /** A path in [dir] for a new file whose name no other file in the vault has, since links go by name. */
  function newFile(dir, name, taken) {
    const names = new Set([...taken].map(p => basename(p).toLowerCase()));
    return freePath(dir, name, p => names.has(basename(p).toLowerCase()));
  }
  /** A path for a new note in its own folder: "Bøker/Momo/Momo.md", else "Bøker/Momo 2/Momo 2.md". */
  function newNote(dir, name, taken) {
    let p = notePath(dir, name), n = 1;
    while (taken.has(p)) { n++; p = notePath(dir, safeName(name) + ' ' + n); }
    return p;
  }

  const BOOK_SORTS = {
    title: (a, b) => a.name.localeCompare(b.name, 'nb'),
    author: (a, b) => (lastName(a.authors[0]) || '~').localeCompare(lastName(b.authors[0]) || '~', 'nb') || a.name.localeCompare(b.name, 'nb'),
    year: (a, b) => (a.year || '9999').localeCompare(b.year || '9999') || a.name.localeCompare(b.name, 'nb'),
  };
  function lastName(n) { if (!n) return ''; const p = String(n).trim().split(/\s+/); return p[p.length - 1] + ' ' + p.slice(0, -1).join(' '); }
  function bookMatches(b, q) {
    if (!q) return true;
    const hay = (b.name + ' ' + b.authors.join(' ') + ' ' + b.year + ' ' + b.isbn + ' ' + (b.collectionLink || '') + ' ' + acqText(b) + ' ' + b.body).toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
  }

  /** ISBN-10 → ISBN-13, and a check that a scanned code is an ISBN (978/979). */
  function isbn13(code) {
    const c = String(code || '').replace(/[^0-9Xx]/g, '').toUpperCase();
    if (/^97[89]\d{10}$/.test(c)) return c;
    if (/^\d{9}[\dX]$/.test(c)) {
      const core = '978' + c.slice(0, 9);
      let sum = 0; for (let k = 0; k < 12; k++) sum += Number(core[k]) * (k % 2 ? 3 : 1);
      return core + ((10 - sum % 10) % 10);
    }
    return null;
  }

  /** The folder most items are in, where new items go. */
  function itemsFolder(items, fallback) {
    return mostCommon(items.map(i => container(i.path))) ?? fallback ?? 'Inventarium';
  }

  /** The folder the attachments are in (photos and receipts), where new ones go. */
  function filesFolder(items, itemsDir) {
    const dirs = [];
    for (const i of items) for (const f of [...i.images, ...i.receipts, ...(i.originals || []), ...(i.docs || [])]) if (f.path) dirs.push(dirname(f.path));
    // a thing's own folder is not where shared files go
    const own = new Set(items.map(i => ownFolder(i.path)).filter(Boolean));
    const common = mostCommon(dirs.filter(d => d !== itemsDir && !own.has(d) && !own.has(dirname(d))));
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
    'use-by': (a, b) => useBy(a).localeCompare(useBy(b)) || a.name.localeCompare(b.name, 'nb'),
  };
  /** The day something should be used by, for sorting; last when it has none. */
  const useBy = i => i.bestBefore || (i.drinkTo ? i.drinkTo + '-12-31' : '9999');
  const SORT_NAMES = {
    'value-desc': 'Verdi, høyest først', 'value-asc': 'Verdi, lavest først', 'name': 'Navn, A–Å',
    'date-desc': 'Anskaffet, nyeste først', 'date-asc': 'Anskaffet, eldste først', 'use-by': 'Brukes først',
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

  /**
   * Where an item is, in words. Things you take with you (Følger med meg, like a laptop between home and the
   * reading room) say so, and name their fixed place (Fast plass) when they have one; other things list their places.
   */
  function placeText(i) {
    const ps = i.places || [];
    if (!i.carry) return ps.join(', ');
    const rest = ps.filter(p => p !== i.home);
    const parts = [i.home, ...rest].filter(Boolean);
    return parts.length ? parts.join(', ') + ', følger med meg' : 'Følger med meg';
  }

  function matches(i, q) {
    if (!q) return true;
    const hay = (i.name + ' ' + i.places.join(' ') + (i.carry ? ' følger med meg ' + (i.home || '') : '') + ' ' + (i.category || '') + ' ' + (i.barcode || '') + ' ' + (i.serials || []).join(' ') + ' ' + (i.imeis || []).join(' ') + (i.lentTo ? ' utlånt ' + i.lentTo : '') + ' ' + [i.vintage, i.wineType, i.food, i.usedUp ? 'brukt opp' : '', i.goneHow, i.goneTo, ...(i.care || []), i.insured].filter(Boolean).join(' ') + ' ' + acqText(i) + ' ' + i.body).toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(w => hay.includes(w));
  }

  const USE_KEYS = ['count', 'bestBefore', 'usedUp', 'vintage', 'wineType', 'drinkFrom', 'drinkTo', 'food', 'serve', 'wineSource', 'minCount'];
  const KEEP_KEYS = ['goneHow', 'goneDate', 'goneTo', 'goneSum', 'insured'];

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
    const opt = (key, v) => { ch[key] = v ? v : (key in had ? null : undefined); };
    if ('category' in form) opt(K.category, form.category);
    if ('warranty' in form) opt(K.warranty, form.warranty);
    if ('barcode' in form) opt(K.barcode, form.barcode);
    const list = (key, v) => { const l = v || []; ch[key] = l.length > 1 ? l : l.length ? l[0] : (key in had ? undefined : undefined); };
    if ('serials' in form) list(K.serial, form.serials);
    if ('imeis' in form) list(K.imei, form.imeis);
    if ('lentTo' in form) writeLoan(ch, form);
    for (const k of [...USE_KEYS, ...KEEP_KEYS]) if (k in form) ch[K[k]] = form[k] !== null && form[k] !== undefined && form[k] !== '' ? form[k] : (K[k] in had ? null : undefined);
    if ('carry' in form) {
      // only things that follow you around have a fixed place; it is also one of their places, so filters find it
      ch[K.carry] = form.carry ? true : undefined;
      ch[K.home] = form.carry && form.home ? form.home : undefined;
      if (form.carry && form.home && !form.places.includes(form.home)) ch[K.place] = [form.home, ...form.places];
    }
    if ('care' in form) ch[K.care] = form.care.length ? form.care : undefined;
    if ('docs' in form) ch[K.docs] = !form.docs.length ? undefined : form.docs.length === 1 ? wikilink(form.docs[0]) : form.docs.map(wikilink);
    if ('collection' in form) opt(K.collection, form.collection ? wikilink(form.collection) : '');
    if ('paid' in form) ch[K.paid] = form.paid !== null && form.paid !== undefined ? form.paid : (K.paid in had ? null : undefined);
    if ('origPrice' in form) opt(K.origPrice, form.origPrice);
    ch[K.receipt] = form.receipts.length === 0 ? (K.receipt in had ? undefined : undefined)
      : form.receipts.length === 1 ? wikilink(form.receipts[0]) : form.receipts.map(wikilink);
    if ('how' in form) writeAcquisition(ch, form);
    if ('three' in form) writeThree(ch, form.three, form.how);
    const tags = asList(had[K.tags]).map(String);
    if (!tags.some(t => t.replace(/^#/, '').toLowerCase() === TAG.toLowerCase())) tags.push(TAG);
    ch[K.tags] = tags;
    return FM.stringify(doc, ch, form.body);
  }

  // ------------------------------------------------------------------ value today, warranty, statistics

  const DAY = 86400000;
  const toDate = iso => { const d = isoDate(iso); if (!d) return null; const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd); };
  const todayDate = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };

  /** The yearly loss of value (percent) for an item, from the settings' rates or the defaults. */
  function rateOf(i, rates) {
    const r = Object.assign({}, DEFAULT_RATES, rates || {});
    return i.category && i.category in r ? Number(r[i.category]) : USED_UP.test(i.category || '') ? 0 : (rates && 'Uten kategori' in rates ? Number(rates['Uten kategori']) : FALLBACK_RATE);
  }

  /** What the item is worth on [at] (default today): its price, less [rate]% a year (declining), never below 10 %. */
  function valueAt(i, rates, at) {
    if (i.value === null || i.value === undefined) return null;
    const bought = toDate(i.date);
    if (!bought) return i.value;
    const when = at || todayDate();
    if (when < bought) return 0;
    const years = (when - bought) / (365.25 * DAY);
    const r = Math.min(Math.max(rateOf(i, rates), 0), 100) / 100;
    return Math.max(i.value * Math.pow(1 - r, years), r > 0 ? i.value * FLOOR : i.value);
  }
  const totalToday = (items, rates) => items.reduce((s, i) => s + (valueAt(i, rates) || 0), 0);

  /** Days until the warranty runs out (negative when it has), or null without a warranty date. */
  function warrantyDays(i, at) {
    const w = toDate(i.warranty);
    if (!w) return null;
    return Math.round((w - (at || todayDate())) / DAY);
  }
  /** Items whose warranty runs out within [days] days (and has not run out), soonest first. */
  function warrantySoon(items, days, at) {
    return items.map(i => [i, warrantyDays(i, at)]).filter(([, d]) => d !== null && d >= 0 && d <= days)
      .sort((a, b) => a[1] - b[1]).map(([i, d]) => ({ item: i, days: d }));
  }
  // ------------------------------------------------------------------ things that are used up

  /** Days until best before (negative when it has passed), or null. */
  function bestDays(i, at) { const d = toDate(i.bestBefore); return d ? Math.round((d - (at || todayDate())) / DAY) : null; }
  /** Where a bottle is in its years: 'wait', 'ready', 'last' (this year), 'past', or null when nothing is known. */
  function drinkState(i, at) {
    const y = (at || todayDate()).getFullYear();
    if (!i.drinkFrom && !i.drinkTo) return null;
    if (i.drinkTo && y > i.drinkTo) return 'past';
    if (i.drinkFrom && y < i.drinkFrom) return 'wait';
    return i.drinkTo === y ? 'last' : 'ready';
  }
  /** What should be used soon: best before within [days] days or passed, and bottles in or past their last year. First things first. */
  function useSoon(items, days, at) {
    const now = at || todayDate(), out = [];
    for (const i of items) {
      if (i.usedUp) continue;
      const d = bestDays(i, now), s = drinkState(i, now);
      if (d !== null && d <= days) out.push({ item: i, days: d, by: i.bestBefore });
      else if (s === 'last' || s === 'past') out.push({ item: i, days: null, by: i.drinkTo + '-12-31', state: s });
    }
    return out.sort((a, b) => a.by.localeCompare(b.by) || a.item.name.localeCompare(b.item.name, 'nb'));
  }
  /**
   * One is used: the fields to write. The value is for all there are, so it goes down with them. The last one leaves the
   * price as it was, and marks the thing as used up on [today].
   */
  function useOne(i, today) {
    const n = i.count ?? 1;
    if (n <= 1) return { usedUp: today };
    const left = Math.round((n - 1) * 100) / 100;
    return { count: left, value: i.value === null || i.value === undefined ? null : Math.round(i.value * left / n * 100) / 100 };
  }

  /** "+2 år" from a date: the Norwegian complaint period is 2 years, or 5 for things meant to last. */
  function addYears(iso, n) {
    const d = toDate(iso); if (!d) return null;
    d.setFullYear(d.getFullYear() + n);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  /**
   * The complaint period (reklamasjonsfrist) by Norwegian law: 5 years for things meant to last clearly longer
   * than 2 years (phones, computers, white goods, furniture …), else 2. [longCats]: the categories that get 5 years.
   */
  const LONG_CATS = ['Mobil og nettbrett', 'Data og tilbehør', 'Elektronikk', 'Lyd og bilde', 'Hvitevarer', 'Møbler'];
  function complaintYears(i, longCats) { return (longCats || LONG_CATS).includes(i.category) ? 5 : 2; }
  /**
   * The warranty date an item should get when it has none: purchase date + the complaint period. Only for things
   * bought new or given (a used thing from a private seller has no such right in practice), and only with a date.
   */
  function autoWarranty(i, longCats) {
    if (i.warranty || !i.date || i.how === 'brukt' || isConsumable(i)) return null;
    return addYears(i.date, complaintYears(i, longCats));
  }

  /** Sums by a key: [{ name, count, value, today }], largest value first. */
  function groupBy(items, keyOf, rates) {
    const m = new Map();
    for (const i of items) for (const k of [].concat(keyOf(i))) {
      if (!m.has(k)) m.set(k, { name: k, count: 0, value: 0, today: 0 });
      const e = m.get(k); e.count++; e.value += i.value || 0; e.today += valueAt(i, rates) || 0;
    }
    return [...m.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'nb'));
  }
  const byCategory = (items, rates) => groupBy(items, i => i.category || 'Uten kategori', rates);
  const byPlace = (items, rates) => groupBy(items, i => i.places.length ? i.places : ['Uten plassering'], rates);

  /**
   * Value over time, from the purchase dates: for each month from the first purchase to now, what had been
   * bought so far ("kjøpt") and what it was estimated to be worth then ("anslått"). Items without a date are left out.
   */
  function timeline(items, rates, at) {
    const dated = items.filter(i => i.date && i.value !== null).sort((a, b) => a.date.localeCompare(b.date));
    if (!dated.length) return [];
    const end = at || todayDate();
    const first = toDate(dated[0].date);
    const out = [];
    for (let d = new Date(first.getFullYear(), first.getMonth() + 1, 0); ; d = new Date(d.getFullYear(), d.getMonth() + 2, 0)) {
      const when = d > end ? end : d;
      const owned = dated.filter(i => toDate(i.date) <= when);
      out.push({ date: when, bought: owned.reduce((s, i) => s + i.value, 0), estimated: owned.reduce((s, i) => s + (valueAt(i, rates, when) || 0), 0) });
      if (d >= end) break;
    }
    return out;
  }

  /** What an inventory QR label holds (the item's name, kept short so the code stays easy to scan), and back. */
  const QR_PREFIX = 'inventarium:';
  const qrText = i => QR_PREFIX + i.name;
  const qrPath = text => String(text || '').startsWith(QR_PREFIX) ? String(text).slice(QR_PREFIX.length) : null;

  const api = {
    SIDES, GIFT_SIDES, BOWS, bowColour, bowColours, glitterColour, paperOf, foldsOf, writeThree, MODEL_FILE, threeOf, threeFiles,
    HOW, HOW_NAMES, howOf, acquisition, saved,
    OCCASIONS, parseOccasion, occasionText, giftYear, givers, isGift, NONE, giftFits, giftChoices, giftEvents, guessOccasion,
    HISTORY, NOW, splitHistory, joinHistory, sortHistory, historyLine, historyWhen, histDate,
    BOOK_TAG, book, bookText, counted, groupValue, folderName, ownFolder, container, partsFolder, notePath, booksIn, linksIn, fileUse, THREE_DIR, threeOnly, relocation, baseWithFolders, newFile, newNote, BOOK_SORTS, bookMatches, isbn13, lastName,
    CATEGORIES, DEFAULT_RATES, FALLBACK_RATE, rateOf, valueAt, totalToday, warrantyDays, warrantySoon, addYears,
    byCategory, byPlace, timeline, qrText, qrPath, toDate,
    splitCodes, isImei, loanDays, LONG_CATS, complaintYears, autoWarranty,
    isConsumable, isWine, bestDays, drinkState, useSoon, useOne, USE_KEYS, KEEP_KEYS, GONE, isGone, goneText,
    K, TAG, basename, dirname, stem, ext, isImage, isPdf, join, linkTarget, wikilink, fileIndex, item,
    itemsFolder, filesFolder, kr, dateLong, dateShort, stamp, safeName, freePath, SORTS, SORT_NAMES,
    total, places, matches, noteText, num, isoDate, asList, placeText,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Model = api;
})(typeof window !== 'undefined' ? window : globalThis);
