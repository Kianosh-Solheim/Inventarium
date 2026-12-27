/* Inventarium — what a known home contents insurance covers, thing by thing. The numbers are read from the terms on
 * the date in READ and are a help, never the insurer's answer. No screen or storage here, so it can be tested alone. */
(function (root) {
  'use strict';
  const M = typeof module !== 'undefined' && module.exports ? require('./model.js') : root.Model;
  const P = typeof module !== 'undefined' && module.exports ? require('./plan.js') : root.Plan;

  const READ = '2026-12-27', NEW_TERMS = '2027-01-01';
  const POLICIES = {
    'lofavor-student': { name: 'LOfavør Innbo, studentmedlem', short: 'LOfavør student', student: true },
    lofavor: { name: 'LOfavør Innbo, vanlig medlem', short: 'LOfavør', student: false },
  };
  const INSURER = 'Fremtind Forsikring (LOfavør)';
  const LINKS = [
    ['Om forsikringen', 'https://www.lofavor.no/forsikring/innboforsikring'],
    ['Vilkår 2026 (PDF)', 'https://www.lofavor.no/doc/Lofavor_Innbo_forsikring_2026.pdf'],
    ['Nytt fra 1. januar 2027', 'https://www.lofavor.no/nye-vilkar'],
  ];

  const iso = d => { const p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const from2027 = at => iso(at) >= NEW_TERMS;

  /**
   * The kinds of things the terms treat differently. [free] years without a deduction for age, then [rate] percent
   * for each year begun; without them the terms have no fixed table. [resale]: paid at what it is worth used.
   * [each]: the limit is read as one for each thing, otherwise as one for all of them together (the careful reading).
   */
  const GROUPS = {
    bike: { name: 'Sykkel og el-sykkel', limit: at => from2027(at) ? 50000 : 40000, each: true, free: 3, rate: 10 },
    jewellery: { name: 'Smykker og gull', limit: () => 350000 },
    wine: { name: 'Vin og brennevin', limit: () => 500000 },
    art: { name: 'Kunst og samleobjekter', limit: () => 500000, resale: true },
    phone: { name: 'Mobiltelefon', limit: () => 350000, each: true, free: 1, rate: 20 },
    electronics: { name: 'Elektronikk', limit: () => 350000, each: true, free: 1, rate: 10 },
    appliance: { name: 'Hvite- og brunevarer', limit: () => 350000, each: true, free: 5, rate: 10 },
    glasses: { name: 'Briller', limit: () => 350000, each: true, free: 1, rate: 10 },
    other: { name: 'Andre ting', limit: () => 350000, each: true },
    vehicle: { name: 'Motorkjøretøy', limit: () => null },
  };

  // \b does not know æ, ø and å
  const word = s => new RegExp('(?<![\\p{L}\\d])(?:' + s + ')(?![\\p{L}\\d])', 'iu');
  const VEHICLE = word('(?:person|el-?|vare)?bil|motorsykkel|(?:el-?)?moped|(?:el-?)?scooter|el-?sparkesykkel|snøscooter');
  const BIKE = word('(?:\\p{L}+-?)?sykkel');
  const GLASSES = word('(?:sol|lese|data|sports)?briller?');
  const PHONE = word('iphone|mobil(?:telefon)?|smarttelefon|telefon');
  const NOT_PHONE = word('nettbrett|ipad|tab|tablet|\\p{L}*deksel|\\p{L}*lader|\\p{L}*kabel|watch|\\p{L}*klokke|airpods|\\p{L}*holder|skjermbeskytter|etui|case|kindle|powerbank|nødlader');

  function groupOf(it) {
    const name = it.name || '', cat = it.category || '';
    if (VEHICLE.test(name)) return 'vehicle';
    if (BIKE.test(name)) return 'bike';
    if (GLASSES.test(name)) return 'glasses';
    if (/^smykker/i.test(cat)) return 'jewellery';
    if (/^kunst/i.test(cat)) return 'art';
    if (M.isWine(it)) return 'wine';
    if (/^mobil/i.test(cat)) return NOT_PHONE.test(name) ? 'electronics' : 'phone';
    if (PHONE.test(name) && !NOT_PHONE.test(name) && /^(elektronikk)?$/i.test(cat)) return 'phone';
    if (/^(hvitevarer|lyd og bilde)$/i.test(cat)) return 'appliance';
    if (/^(elektronikk|data)/i.test(cat)) return 'electronics';
    return 'other';
  }

  /** What is kept back for one claim. Students pay nothing, except for phones. */
  function deductible(group, student, at) {
    if (group === 'phone') return 2000;
    if (student) return 0;
    return group === 'appliance' && from2027(at) ? 2000 : 3000;
  }

  /** The share taken off for age by the table in the terms, in percent, or null when the table has no row or no date. */
  function agePercent(group, date, at) {
    const g = GROUPS[group], d = M.toDate(date);
    if (!g.rate || !d) return null;
    let years = at.getFullYear() - d.getFullYear();
    const birthday = new Date(d.getFullYear() + years, d.getMonth(), d.getDate());
    if (birthday < new Date(at.getFullYear(), at.getMonth(), at.getDate())) years++; // the year begun counts
    return Math.min(80, Math.max(0, years - g.free) * g.rate);
  }

  /**
   * One thing: { group, name, covered, limit, each, deductible, percent, cost, over, payout, small }. [payout] is a rough
   * figure for a thing that is lost altogether, null when it can't be said; [small]: students get nothing under 3 000 kr.
   */
  function forThing(it, key, at) {
    const pol = POLICIES[key]; if (!pol) return null;
    at = at || new Date();
    const group = groupOf(it), g = GROUPS[group], cost = P.replaceCost(it), limit = g.limit(at);
    const r = { group, name: g.name, covered: group !== 'vehicle', limit, each: !!g.each, deductible: deductible(group, pol.student, at), percent: null, cost, over: false, payout: null, small: false, resale: false };
    if (!r.covered) return r;
    r.over = cost !== null && cost > limit;
    r.resale = !!g.resale || it.how === 'brukt';
    r.percent = r.resale ? null : agePercent(group, it.date, at);
    // bought used, or collected: worth what it was bought for, as far as the app knows
    const worth = r.resale ? it.value ?? null : cost;
    if (worth !== null && (r.resale || !g.rate || r.percent !== null)) {
      const loss = Math.min(limit, worth * (1 - (r.percent || 0) / 100));
      r.small = pol.student && loss < 3000;
      r.payout = r.small ? 0 : Math.max(0, Math.round(loss - r.deductible));
    }
    return r;
  }

  /** The things against the limits: a row for each kind there is something of, and the things over their limit. */
  function overview(items, key, at) {
    const pol = POLICIES[key]; if (!pol) return null;
    at = at || new Date();
    const rest = items.filter(i => !i.insured), rows = [];
    for (const [id, g] of Object.entries(GROUPS)) {
      const mine = rest.filter(i => groupOf(i) === id); if (!mine.length) continue;
      const costs = mine.map(i => P.replaceCost(i) || 0), sum = costs.reduce((a, b) => a + b, 0), top = Math.max(...costs), limit = g.limit(at);
      rows.push({ id, name: g.name, count: mine.length, sum, top, limit, each: !!g.each, over: limit !== null && (g.each ? top : sum) > limit, deductible: id === 'vehicle' ? null : deductible(id, pol.student, at) });
    }
    return {
      rows, uncovered: rest.filter(i => groupOf(i) === 'vehicle'),
      above: rest.filter(i => { const l = GROUPS[groupOf(i)].limit(at); return l !== null && P.replaceCost(i) > l; }).sort((a, b) => P.replaceCost(b) - P.replaceCost(a)),
    };
  }

  /** What the terms say besides, as [label, text] in three parts. */
  function terms(key, at) {
    const s = POLICIES[key].student, n = from2027(at || new Date());
    return [
      ['Egenandel per skade', [
        s ? ['Vanlig skade', '0 kr'] : ['Vanlig skade', '3 000 kr'],
        s ? ['Skade under 3 000 kr', 'Ikke utbetalt'] : n ? ['Hvitevarer', '2 000 kr'] : null,
        ['Mobiltelefon', '2 000 kr'], ['Naturskade', '8 000 kr'],
      ].filter(Boolean)],
      ['Grenser utenfor hjemmet, i Norden', [
        ['Uhell med ting du har med deg', '50 000 kr'], ['Stjålet fra butikk, skole og lignende', '40 000 kr'], ['Stjålet fra bil eller båt', '40 000 kr'],
        ['Veske eller annet nappet fra deg', '40 000 kr'], ['Stjålet under flytting', '100 000 kr'], ['Egen bod i fellesareal', '350 000 kr'],
      ]],
      ['Pass på', [
        ['Kontanter og verdipapirer', 'Inntil 30 000 kr'], ['Sykkel over 10 000 kr', 'FG-godkjent lås'],
        ['Smykker og kontanter i bod', 'Ikke dekket'], ['Bokollektiv', 'Bare dine egne ting'], ['Riper og slitasje', 'Ikke dekket'], ['Utenfor Norden', 'Reiseforsikring'],
      ]],
    ];
  }

  const api = { POLICIES, INSURER, LINKS, READ, GROUPS, groupOf, deductible, agePercent, forThing, overview, terms };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Policy = api;
})(typeof window !== 'undefined' ? window : globalThis);
