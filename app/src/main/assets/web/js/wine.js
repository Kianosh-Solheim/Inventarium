/* Inventarium — a small wine guide that needs no network: from what a bottle is called, its type and its vintage, what
 * it goes with, how to serve it and about when to drink it. The years are common ranges for well stored bottles of that
 * kind, so everything here is an estimate, and what the note itself says always wins. No screen or storage here.
 */
(function (root) {
  'use strict';

  /** Words that say it is one of the better bottles, made to be kept. */
  const FINE = /grand[ -]?cru|1er cru|premier cru|cru class[ée]|class[ée] en 1855|gran selezione|grosses gew[äa]chs/i;

  const F = {
    beef: 'Storfe, lam, vilt og and, modne harde oster',
    light: 'Kylling, kalkun, svin, sopp og pasta, også laks og tunfisk',
    italian: 'Pasta med tomat eller kjøttsaus, pizza, svin og lagrede oster',
    fish: 'Hvit fisk, skalldyr, salater og ferske oster',
    rich: 'Laks, kveite, hummer, kylling i fløtesaus og myke oster',
    sweet: 'Blåmuggost, gåselever, frukt- og nøttekaker',
    bubbles: 'Aperitiff, østers og skalldyr, spekemat og fritert mat',
  };
  const S = {
    full: '16–18 °C. Luft den gjerne en time i karaffel når den er ung',
    old: '16–18 °C. Eldre flasker helles forsiktig av bunnfallet rett før servering',
    medium: '15–16 °C',
    light: '12–14 °C, lett avkjølt',
    white: '8–10 °C',
    oaked: '10–13 °C',
    rose: '8–10 °C',
    bubbles: '6–8 °C',
    sweet: '6–9 °C, i små glass',
    port: '14–16 °C',
    fino: '6–8 °C',
    spirit: 'Romtemperatur, i små mengder',
  };

  /**
   * The kinds, the narrowest first: the first whose words are found is used. [years]: from and to, counted from the
   * vintage; [fine]: the same for the better bottles; [bought]: years it keeps from when it was bought, for wines
   * without a vintage. Neither for what does not change in the bottle.
   */
  const KINDS = [
    // strong and sweet
    { name: 'Portvin, vintage', re: /vintage port|porto vintage|portvin.*vintage/i, not: /late bottled|lbv/i, food: 'Blåmuggost, nøtter og mørk sjokolade', serve: S.port + '. Dekanteres, for den har mye bunnfall', years: [15, 50] },
    { name: 'Portvin', re: /\bport\b|\bporto\b|portvin|\blbv\b|\btawny\b/i, food: 'Blåmuggost, nøtter, karamell og sjokolade', serve: S.port, bought: 3 },
    { name: 'Madeira', re: /madeira/i, food: 'Supper, nøtter, harde oster og kaker', serve: S.port },
    { name: 'Sherry, fino eller manzanilla', re: /\bfino\b|manzanilla/i, food: 'Tapas, skinke, oliven og skalldyr', serve: S.fino, bought: 1 },
    { name: 'Sherry', re: /sherry|jerez|oloroso|amontillado/i, food: 'Supper, nøtter og lagrede oster', serve: '12–14 °C', bought: 3 },
    { name: 'Sauternes og andre søte viner', re: /sauternes|barsac|tokaj|beerenauslese|eiswein|ice ?wine|recioto|dessertvin|søtvin/i, food: F.sweet, serve: S.sweet, years: [5, 30] },
    // bubbles
    { name: 'Champagne', re: /champagne/i, food: F.bubbles, serve: S.bubbles, years: [6, 20], bought: 4 },
    { name: 'Prosecco', re: /prosecco/i, food: F.bubbles, serve: S.bubbles, years: [0, 2], bought: 2 },
    { name: 'Musserende vin', re: /\bcava\b|cr[ée]mant|franciacorta|musserende|spumante|\bsekt\b|sparkling|\bbrut\b|\basti\b/i, food: F.bubbles, serve: S.bubbles, years: [1, 5], bought: 3 },
    { name: 'Rosévin', re: /ros[ée]vin|(?<!\p{L})ros[ée](?!\p{L})|rosado|rosato/iu, food: 'Salater, grillmat, skalldyr og lette retter', serve: S.rose, years: [0, 2], bought: 1 },
    // white, by place and grape
    { name: 'Chablis', re: /chablis/i, food: F.fish, serve: S.white, years: [1, 4], fine: [5, 15] },
    { name: 'Hvit burgund', re: /meursault|montrachet|bourgogne blanc|corton-charlemagne|pouilly-fuiss[ée]|hvit burgund/i, food: F.rich, serve: S.oaked, years: [2, 7], fine: [6, 15] },
    { name: 'Riesling', re: /riesling/i, food: 'Fisk, sushi, svin og krydret asiatisk mat', serve: S.white, years: [1, 10], fine: [5, 20] },
    { name: 'Sauvignon blanc', re: /sauvignon blanc|sancerre|pouilly-fum[ée]/i, food: 'Chèvre, asparges, hvit fisk og skalldyr', serve: S.white, years: [0, 3] },
    { name: 'Chenin blanc', re: /chenin|vouvray|savenni[èe]res/i, food: 'Fisk, svin, kylling og milde karriretter', serve: S.white, years: [1, 12] },
    { name: 'Gewürztraminer', re: /gew[üu]rz/i, food: 'Krydret asiatisk mat og kraftige kitt-oster', serve: S.white, years: [1, 6] },
    { name: 'Chardonnay', re: /chardonnay/i, food: F.rich, serve: S.oaked, years: [1, 5], fine: [3, 10] },
    { name: 'Lett hvitvin', re: /pinot gri(gio|s)|gr[üu]ner|albari[ñn]o|verdejo|vermentino|muscadet|soave|gavi|verdicchio|picpoul|vinho verde/i, food: F.fish, serve: S.white, years: [0, 3] },
    // red, by place
    { name: 'Bordeaux, klassifisert slott', re: /palmer|margaux|latour|lafite|mouton|haut-brion|p[ée]trus|cheval blanc|ausone|l[ée]oville|cos d.estournel|montrose|lynch-bages|pichon|ducru|figeac|ang[ée]lus|pavie|giscours|cantenac|talbot|beychevelle/i, need: /ch[âa]teau|cru class|margaux/i, food: F.beef, serve: S.old, years: [10, 30] },
    { name: 'Bordeaux', re: /bordeaux|m[ée]doc|pauillac|saint-?(julien|est[èe]phe|[ée]milion)|st\.? ?[ée]milion|pomerol|pessac|graves|moulis|listrac|fronsac/i, not: /blanc/i, food: F.beef, serve: S.full, years: [3, 8], fine: [10, 30] },
    { name: 'Beaujolais', re: /beaujolais|gamay|morgon|fleurie|moulin-[àa]-vent|brouilly/i, food: F.light, serve: S.light, years: [1, 5] },
    { name: 'Rød burgund', re: /bourgogne|burgund|gevrey|chambertin|vosne|nuits-saint|pommard|volnay|beaune|chambolle|morey/i, food: 'And, kylling, kalkun, lettere vilt og sopp', serve: S.light, years: [2, 8], fine: [10, 25] },
    { name: 'Barolo eller Barbaresco', re: /barolo|barbaresco|nebbiolo/i, food: 'Vilt, langtidsstekt storfe, trøffel, risotto og lagrede oster', serve: S.full, years: [8, 25] },
    { name: 'Brunello di Montalcino', re: /brunello/i, food: 'Biff, vilt, svinestek og lagrede oster', serve: S.full, years: [8, 25] },
    { name: 'Amarone', re: /amarone/i, food: 'Vilt, langtidsstekt storfe og lagrede oster', serve: S.full, years: [8, 20] },
    { name: 'Chianti', re: /chianti|sangiovese/i, food: F.italian, serve: S.medium, years: [2, 7], fine: [6, 15] },
    { name: 'Rioja, gran reserva', re: /gran reserva/i, food: 'Lam, storfe, vilt og lagrede oster', serve: S.old, years: [10, 25] },
    { name: 'Rioja eller Ribera, reserva', re: /(rioja|ribera|navarra|tempranillo)[^]*reserva|reserva[^]*(rioja|ribera|navarra|tempranillo)/i, food: 'Lam, svin, spekemat og lagrede oster', serve: S.medium, years: [6, 15] },
    { name: 'Rioja, Ribera eller annen tempranillo', re: /rioja|ribera del duero|tempranillo|navarra|crianza/i, food: 'Lam, svin, spekemat og grillmat', serve: S.medium, years: [3, 7] },
    { name: 'Nord-Rhône', re: /hermitage|c[ôo]te-?r[ôo]tie|cornas|saint-joseph/i, food: F.beef, serve: S.full, years: [5, 15] },
    { name: 'Châteauneuf-du-Pape', re: /ch[âa]teauneuf|gigondas/i, food: 'Lam, vilt, gryteretter og grillmat', serve: S.full, years: [5, 15] },
    { name: 'Syrah eller shiraz', re: /syrah|shiraz|c[ôo]tes du rh[ôo]ne/i, food: 'Grillmat, lam, vilt og krydret kjøtt', serve: S.full, years: [2, 8] },
    { name: 'Valpolicella og andre friske italienere', re: /valpolicella|ripasso|barbera|dolcetto|montepulciano/i, food: F.italian, serve: S.medium, years: [1, 5] },
    { name: 'Primitivo, zinfandel eller nero d’Avola', re: /primitivo|zinfandel|nero d.avola|negroamaro/i, food: 'Grillmat, burger, pizza og krydrede gryter', serve: S.medium, years: [1, 5] },
    { name: 'Malbec', re: /malbec|cahors/i, food: 'Biff, grillmat og gryteretter', serve: S.full, years: [2, 8] },
    { name: 'Pinot noir', re: /pinot noir|sp[äa]tburgunder/i, food: 'And, kylling, laks, tunfisk og sopp', serve: S.light, years: [1, 7] },
    { name: 'Cabernet sauvignon', re: /cabernet|napa/i, food: F.beef, serve: S.full, years: [3, 10] },
    { name: 'Merlot', re: /merlot|carmen[èe]re/i, food: 'Kalv, svin, lam, kylling og pasta', serve: S.medium, years: [2, 7] },
    // when only the colour is known
    { name: 'Hvitvin', re: /hvitvin|white wine|vin blanc|\bblanc\b|\bbianco\b/i, food: F.fish, serve: S.white, years: [0, 3] },
    { name: 'Rødvin', re: /rødvin|red wine|vin rouge|\brouge\b|\brosso\b|\btinto\b/i, food: 'Kjøttretter, gryter, pasta og faste oster', serve: S.medium, years: [1, 5] },
    // not wine
    { name: 'Whisky', re: /whisk(e)?y|bourbon|single malt/i, food: 'Mørk sjokolade, røkt laks og lagrede oster', serve: S.spirit + ', gjerne med noen dråper vann' },
    { name: 'Konjakk eller brandy', re: /cognac|konjakk|armagnac|brandy|calvados/i, food: 'Kaffe, mørk sjokolade og nøttekaker', serve: S.spirit },
    { name: 'Akevitt', re: /akevitt|aquavit|akvavit/i, food: 'Ribbe, pinnekjøtt, rakfisk, lutefisk og sild', serve: 'Romtemperatur når den er fatlagret, kald når den er klar' },
    { name: 'Rom, gin, vodka eller likør', re: /\brom\b|\brum\b|\bgin\b|vodka|likør|liqueur|tequila|mezcal/i, food: '', serve: '' },
    { name: 'Øl', re: /(?<!\p{L})øl(?!\p{L})|\bbeer\b|\bipa\b|\bstout\b|\bporter\b|pilsner|\blager\b|\bale\b/iu, food: 'Pizza, grillmat, burger og spekemat', serve: '5–8 °C, mørkt og sterkt øl 10–12 °C' },
  ];

  const year = v => { const m = /(?:^|\D)((?:19|20)\d\d)(?!\d)/.exec(String(v === null || v === undefined ? '' : v)); return m ? Number(m[1]) : null; };

  /**
   * What the guide says about [w] ({ name, type, vintage, bought: "2026-12-25", text }), or null when it does not know
   * the kind: { kind, food, serve, vintage, from, to }. from and to are years, null when it cannot say. The type is
   * asked before the name, and [text] (the notes) only when neither tells.
   */
  function guide(w) {
    const both = [w.type, w.name].filter(Boolean).join(' ');
    const pick = s => s.trim() ? KINDS.find(k => k.re.test(s) && (!k.not || !k.not.test(s)) && (!k.need || k.need.test(s))) : null;
    const plain = k => k && (k.name === 'Rødvin' || k.name === 'Hvitvin');
    let k = pick(both), t = both;
    if (!k || plain(k)) { const deep = pick(both + ' ' + (w.text || '')); if (deep && !(k && plain(deep))) { k = deep; t = both + ' ' + (w.text || ''); } }
    if (!k) return null;
    const vintage = Number(w.vintage) || year(w.name) || null;
    const span = k.fine && FINE.test(t) ? k.fine : k.years;
    let from = null, to = null;
    if (vintage && span) { from = vintage + span[0]; to = vintage + span[1]; }
    else if (!vintage && k.bought && year(w.bought)) to = year(w.bought) + k.bought;
    return { kind: k.name, food: k.food, serve: k.serve, vintage, from, to };
  }

  /** Pages that open a search for the bottle, for what the guide cannot know: this very wine, this very year. */
  function links(w) {
    const v = Number(w.vintage) || year(w.name), name = String(w.name || '').replace(/\s+/g, ' ').trim();
    const q = v && !name.includes(String(v)) ? name + ' ' + v : name;
    const bare = name.replace(/\b(19|20)\d\d\b/g, ' ').replace(/\s+/g, ' ').trim();
    return [
      ['Vinmonopolet', 'https://www.vinmonopolet.no/search?q=' + encodeURIComponent(bare)],
      ['Vivino', 'https://www.vivino.com/search/wines?q=' + encodeURIComponent(q)],
      ['Wine-Searcher', 'https://www.wine-searcher.com/find/' + encodeURIComponent(bare).replace(/%20/g, '+') + (v ? '/' + v : '')],
    ];
  }

  const api = { guide, links, year, KINDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Wine = api;
})(typeof window !== 'undefined' ? window : globalThis);
