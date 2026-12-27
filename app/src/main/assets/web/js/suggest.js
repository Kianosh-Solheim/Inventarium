/* Inventarium — suggestions from AI assistants (Suggestions.kt, Assistant.kt): what each one would change, put into
 * the same draft the edit form uses, so an approved suggestion is saved exactly like a form. No screen or storage
 * here, so it can be tested on its own.
 */
(function (root) {
  'use strict';
  const M = (typeof module !== 'undefined' && module.exports) ? require('./model.js') : root.Model;

  const HOW = { new: '', used: 'brukt', gift: 'gave' };
  const text = v => v === null || v === undefined ? '' : String(v);
  const amount = v => text(v).replace('.', ',');
  const commas = v => (v || []).join(', ');
  const kr = s => { const n = s.trim() === '' ? null : M.num(s); return n === null ? s : M.kr(n); };
  const day = s => M.dateLong(s) || s;
  const loan = (D, it) => D.loan || { lentTo: it ? it.lentTo : '', lentDate: it ? it.lentDate : '', lentDue: it ? it.lentDue : '' };
  const lend = (key) => ({ put: (D, v, x) => { D.loan = Object.assign({}, loan(D, x.it), { [key]: text(v) }); }, get: (D, x) => text(loan(D, x.it)[key]) });

  /** A field of the draft that holds text: [to] makes the assistant's value into it, [show] shows it. */
  const plain = (key, label, to, show) => ({ label, put: (D, v) => { D[key] = (to || text)(v); }, get: D => (show || text)(D[key]) });

  /** The assistant's fields (those of Assistant.kt), in the order they are shown. */
  const FIELDS = {
    name: { label: 'Navn', put: (D, v, x) => { D[x.book ? 'title' : 'name'] = text(v); }, get: (D, x) => D[x.book ? 'title' : 'name'] },
    authors: plain('authors', 'Forfatter', commas),
    year: plain('year', 'Utgitt'),
    isbn: plain('isbn', 'ISBN'),
    how: plain('how', 'Anskaffet som', v => HOW[v] || '', v => M.HOW_NAMES[v || '']),
    value: plain('value', 'Verdi', amount, kr),
    new_price: plain('newPrice', 'Nypris', amount, kr),
    acquired: plain('date', 'Anskaffet', text, day),
    seller: plain('seller', 'Kjøpt fra'),
    gift_from: plain('giver', 'Gave fra'),
    occasion: { label: 'Anledning', put: (D, v) => { const o = M.parseOccasion(v); D.occasion = o.occasion; D.occasionYear = text(o.occasionYear); }, get: D => M.occasionText(D.occasion, Number(D.occasionYear) || null) },
    category: plain('category', 'Kategori'),
    places: plain('places', 'Plassering', v => (v || []).slice(), commas),
    warranty_until: plain('warranty', 'Garanti til', text, day),
    barcode: plain('barcode', 'Strekkode'),
    count: plain('count', 'Antall', amount),
    best_before: plain('bestBefore', 'Best før', text, day),
    used_up: plain('usedUp', 'Brukt opp', text, day),
    min_count: plain('minCount', 'Si fra ved', amount),
    gone: plain('goneHow', 'Avhendet'),
    gone_date: plain('goneDate', 'Avhendet dato', text, day),
    gone_to: plain('goneTo', 'Avhendet til'),
    got_back: plain('goneSum', 'Fikk igjen', amount, kr),
    maintenance: plain('care', 'Vedlikehold', v => (v || []).slice(), v => (v || []).join('; ')),
    own_insurance: plain('insured', 'Egen forsikring'),
    vintage: plain('vintage', 'Årgang'),
    wine_type: plain('wineType', 'Vintype'),
    drink_from: plain('drinkFrom', 'Drikkes fra'),
    drink_to: plain('drinkTo', 'Drikkes til'),
    food_pairing: plain('food', 'Passer til'),
    serving: plain('serve', 'Servering'),
    wine_source: plain('wineSource', 'Vininfo fra'),
    serial_numbers: plain('serials', 'Serienummer', commas),
    imeis: plain('imeis', 'IMEI', commas),
    collection: { label: 'Del av', put: (D, v, x) => { D.collection = v ? x.find(v) : ''; }, get: D => D.collection ? M.stem(D.collection) : '' },
    read: plain('read', 'Lest', v => v === true, v => v ? 'Ja' : 'Nei'),
    read_date: plain('readDate', 'Lest dato', text, day),
    lent_to: Object.assign({ label: 'Utlånt til' }, lend('lentTo')),
    lent_date: { label: 'Utlånt dato', put: lend('lentDate').put, get: (D, x) => day(lend('lentDate').get(D, x)) },
    lent_due: { label: 'Tilbake innen', put: lend('lentDue').put, get: (D, x) => day(lend('lentDue').get(D, x)) },
    card: plain('lapp', 'Lapp'),
    note: { label: 'Notat', add: true, put: (D, v) => { D.body = [D.body.replace(/\s+$/, ''), text(v)].filter(Boolean).join('\n\n'); }, get: () => '' },
  };

  /**
   * Puts the suggestion's fields into the draft [D] and returns what changes: [{ label, from, to }], where from is ''
   * for something that was empty. [x]: { it: the item or book as it is now, or null, book, find(id): the path of the
   * collection it names, which throws when it is gone }.
   */
  function apply(D, s, x) {
    const rows = [];
    for (const [k, f] of Object.entries(FIELDS)) {
      if (!s.fields || !(k in s.fields)) continue;
      const from = f.get(D, x);
      f.put(D, s.fields[k], x);
      const to = f.add ? text(s.fields[k]) : f.get(D, x);
      // on something new, only what is filled in is worth showing
      if (from !== to && (x.it || to)) rows.push({ label: f.add && x.it && D.body !== to ? f.label + ', lagt til' : f.label, from: x.it ? from : '', to });
    }
    return rows;
  }

  /**
   * Finds what a suggestion is about among [byPath] (Map path → item or book). It may have moved to its own folder
   * since, so when the path is gone, the only one with the same file name is taken.
   */
  function find(byPath, path) {
    if (byPath.has(path)) return byPath.get(path);
    const name = M.basename(path).toLowerCase();
    const same = [...byPath.values()].filter(i => M.basename(i.path).toLowerCase() === name);
    return same.length === 1 ? same[0] : null;
  }

  const api = { FIELDS, apply, find };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Suggest = api;
})(typeof window !== 'undefined' ? window : globalThis);
