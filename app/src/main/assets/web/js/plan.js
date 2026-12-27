/* Inventarium — what is coming up: maintenance that comes round again, things running low, the shopping list, and
 * whether the home contents insurance is large enough. No screen or storage here, so it can be tested on its own.
 */
(function (root) {
  'use strict';
  const M = (typeof module !== 'undefined' && module.exports) ? require('./model.js') : root.Model;

  const DAY = 86400000;
  const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

  // ------------------------------------------------------------------ maintenance

  /**
   * One line of Vedlikehold: "Avkalke, hver 3. måned, sist 2026-10-01". Warranty in Tools.kt reads the same lines for
   * the notifications.
   */
  const CARE = /^(.+?),?\s+hver(?:t)?\s+(?:(\d{1,3})\.?\s+)?(dag|uke|måned|år)\s*(?:,?\s*sist\s+(\d{4}-\d{2}-\d{2}))?$/i;
  const UNITS = ['dag', 'uke', 'måned', 'år'];

  /** { what, every, unit, last }, or null when the line does not say how often. */
  function parseCare(line) {
    const m = CARE.exec(String(line || '').trim());
    return m && Number(m[2] || 1) > 0 ? { what: m[1].trim(), every: Number(m[2] || 1), unit: m[3].toLowerCase(), last: m[4] || null } : null;
  }
  /** "hver 3. måned", "hvert år". */
  const often = c => (c.unit === 'år' ? 'hvert ' : 'hver ') + (c.every > 1 ? c.every + '. ' : '') + c.unit;
  const careLine = c => c.what.replace(/\s+/g, ' ').trim() + ', ' + often(c) + (c.last ? ', sist ' + c.last : '');

  /** The next date it is due; the last day of a month stays inside the month. Null when it was never done. */
  function careNext(c) {
    const d = M.toDate(c.last);
    if (!d) return null;
    if (c.unit === 'dag' || c.unit === 'uke') return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + c.every * (c.unit === 'uke' ? 7 : 1)));
    const months = c.every * (c.unit === 'år' ? 12 : 1);
    const end = new Date(d.getFullYear(), d.getMonth() + months + 1, 0);
    return iso(new Date(end.getFullYear(), end.getMonth(), Math.min(d.getDate(), end.getDate())));
  }
  /** Everything due within [days] days, soonest first: [{ item, index, care, next, days }]. */
  function careDue(items, days, at) {
    const now = at || today(), out = [];
    for (const item of items) (item.care || []).forEach((line, index) => {
      const care = parseCare(line), next = care && careNext(care);
      if (!next) return;
      const left = Math.round((M.toDate(next) - now) / DAY);
      if (left <= days) out.push({ item, index, care, next, days: left });
    });
    return out.sort((a, b) => a.next.localeCompare(b.next) || a.item.name.localeCompare(b.item.name, 'nb'));
  }

  // ------------------------------------------------------------------ running low, and the shopping list

  /** Things with a minimum (Minst) that are down to it, or used up. */
  const isLow = i => !i.goneHow && i.minCount !== null && i.minCount !== undefined && (!!i.usedUp || i.count !== null && i.count !== undefined && i.count <= i.minCount);

  const TASK = /^(\s*[-*+]\s+)\[( |x|X)\]\s+(.*)$/;
  /** The shopping list is an ordinary note with a checkbox on each line. [{ line, done, text, link }], line being its number. */
  function listOf(text) {
    const out = [];
    String(text || '').split(/\r?\n/).forEach((l, line) => {
      const m = TASK.exec(l); if (!m) return;
      const link = /^\[\[([^\]]+)\]\]/.exec(m[3].trim());
      out.push({ line, done: m[2] !== ' ', text: m[3].trim(), link: link ? M.linkTarget('[[' + link[1] + ']]') : null });
    });
    return out;
  }
  const HEAD = '# Handleliste\n\n';
  function addTo(text, what) {
    const t = String(text || '') || HEAD;
    return t + (t.endsWith('\n') ? '' : '\n') + '- [ ] ' + String(what).replace(/\s+/g, ' ').trim() + '\n';
  }
  /** The line changed, found by its number and what it said, so a note edited elsewhere meanwhile is left alone. */
  function edit(text, entry, fn) {
    const lines = String(text || '').split('\n'), l = lines[entry.line];
    const m = l === undefined ? null : TASK.exec(l.replace(/\r$/, ''));
    if (!m || m[3].trim() !== entry.text) throw new Error('Handlelisten er endret et annet sted. Prøv en gang til.');
    const now = fn(m);
    if (now === null) lines.splice(entry.line, 1); else lines[entry.line] = now;
    return lines.join('\n');
  }
  const setDone = (text, entry, done) => edit(text, entry, m => m[1] + '[' + (done ? 'x' : ' ') + '] ' + m[3]);
  const removeFrom = (text, entry) => edit(text, entry, () => null);
  const clearDone = text => String(text || '').split('\n').filter(l => { const m = TASK.exec(l.replace(/\r$/, '')); return !m || m[2] === ' '; }).join('\n');
  /** The links to a thing that got a new name. */
  const renameIn = (text, from, to) => String(text || '').replace(/\[\[([^\]|#]+)([^\]]*)\]\]/g, (all, name, rest) => name.trim().toLowerCase() === from.toLowerCase() ? '[[' + to + rest + ']]' : all);

  /**
   * [n] more were bought: the fields to write. The value grows by what was paid; without a [price] the new ones cost
   * the same as those before. The date on the oldest ones stays, since they go out first.
   */
  function bought(i, n, price, bestBefore) {
    const left = i.usedUp ? 0 : i.count ?? 1, before = i.usedUp ? 1 : left, val = i.value ?? null;
    // the price of the last one is left on what is used up, see useOne
    const each = val === null || !before ? null : val / Math.max(before, i.usedUp ? i.count ?? 1 : before);
    const add = price ?? (each === null ? null : each * n);
    const sum = add === null ? val : (left && val !== null ? val : 0) + add;
    const dates = [left ? i.bestBefore : null, bestBefore].filter(Boolean).sort();
    return { count: Math.round((left + n) * 100) / 100, usedUp: null, value: sum === null ? null : Math.round(sum * 100) / 100, bestBefore: dates[0] || null };
  }

  // ------------------------------------------------------------------ insurance

  /** What it costs to buy the thing again: its new price when it was bought used or is a gift, else its value. */
  const replaceCost = i => i.how && i.newPrice !== null && i.newPrice !== undefined ? Math.max(i.newPrice, i.value || 0) : i.value ?? null;
  /**
   * The things against the policy { sum, limit }: [need] is what everything costs to buy again, [own] what has an
   * insurance of its own and is kept out of it, [above] the things over the limit for one thing without one.
   * [items]: what counts, without double counting (Model.counted).
   */
  function coverage(items, policy) {
    const p = policy || {}, own = items.filter(i => i.insured), rest = items.filter(i => !i.insured);
    const sum = l => l.reduce((s, i) => s + (replaceCost(i) || 0), 0), need = sum(rest);
    return {
      need, own: sum(own), ownItems: own, unknown: rest.filter(i => replaceCost(i) === null),
      left: p.sum > 0 ? p.sum - need : null,
      above: p.limit > 0 ? rest.filter(i => replaceCost(i) > p.limit).sort((a, b) => replaceCost(b) - replaceCost(a)) : [],
    };
  }

  const api = { parseCare, careLine, careNext, careDue, often, UNITS, isLow, listOf, addTo, setDone, removeFrom, clearDone, renameIn, bought, replaceCost, coverage };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Plan = api;
})(typeof window !== 'undefined' ? window : globalThis);
