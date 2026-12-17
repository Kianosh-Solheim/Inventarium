// Receipt reading, with made-up receipts in the layouts the app meets: an electronics invoice,
// a till slip, an English web-shop invoice and a marketplace order.
const test = require('node:test');
const assert = require('node:assert');
const R = require('../app/src/main/assets/web/js/receipt.js');

test('amounts in Norwegian and English notation, not percentages or article numbers', () => {
  const v = s => R.amounts(s).map(a => a.value);
  assert.deepStrictEqual(v('921132  Hodetelefoner  5 490,00  953,27  1  4 536,73  25,00%'), [5490, 953.27, 4536.73]);
  assert.deepStrictEqual(v('Item  1,982.38 NOK'), [1982.38]);
  assert.deepStrictEqual(v('Total payable  £84.57'), [84.57]);
  assert.deepStrictEqual(v('Lampe  299,-'), [299]);
  assert.deepStrictEqual(v('Betalt beløp  NOK 1618,10'), [1618.1]);
});

test('dates in several forms', () => {
  assert.strictEqual(R.findDate('Dato 17.10.2025').date, '2025-10-17');
  assert.strictEqual(R.findDate('Purchased on 18 Dec, 2022').date, '2022-12-18');
  assert.strictEqual(R.findDate('Order date 17 December 2019').date, '2019-12-17');
  assert.strictEqual(R.findDate('Kjøpt 3. mars 2024').date, '2024-03-03');
  assert.strictEqual(R.findDate('2023-01-19').date, '2023-01-19');
});

test('an electronics invoice with two lines, article numbers and wrapped names', () => {
  const r = R.parse([
    'Ola Nordmann                                   Kvittering',
    '                                               Fakturanummer     9000000001',
    '                                               Dato              17.10.2025',
    '                                               Butikk            1067 Elkjøp Bergen',
    'Artikkel   Beskrivelse                         Pris        Rabatt     Antall   Total       Moms',
    '921132     Trådløse around-ear                 5 490,00    953,27     1        4 536,73    25,00%',
    '           hodetelefoner (sort)',
    '           Inkludert i kampanje, ved kreditering trekkes rabatten fra.',
    '792761     USB-C GaN lader 30W                 299,00      76,63      1        222,37      25,00%',
    'TOTAL                                Sats Enhet          Grunnlag                    Sum',
    'Totalt inkl. mva                     NOK                                             4 759,10',
  ].join('\n'));
  assert.strictEqual(r.store, 'Elkjøp');
  assert.strictEqual(r.date, '2025-10-17');
  assert.strictEqual(r.order, '9000000001');
  assert.strictEqual(r.total, 4759.1);
  assert.deepStrictEqual(r.items.map(i => [i.name, i.price, i.qty]), [['Trådløse around-ear hodetelefoner (sort)', 5490, 1], ['USB-C GaN lader 30W', 299, 1]]);
  assert.strictEqual(R.categoryFor(r.items[0].name), 'Lyd og bilde');
});

test('a till slip without a table header, with a quantity', () => {
  const r = R.parse([
    'POWER NORGE AS',
    'Kvittering nr: 123456',
    'Dato: 03.11.2024 14:22',
    '2 x HDMI-kabel 2m            398,00',
    'Philips Hue lyspære E27      249,00',
    'Rabatt                       -50,00',
    'SUM                          597,00',
    'Bank                         597,00',
  ].join('\n'));
  assert.strictEqual(r.store, 'Power');
  assert.strictEqual(r.date, '2024-11-03');
  assert.strictEqual(r.total, 597);
  assert.deepStrictEqual(r.items.map(i => [i.name, i.price, i.qty]), [['HDMI-kabel 2m', 199, 2], ['Philips Hue lyspære E27', 249, 1]]);
});

test('one thing on a receipt costs what was paid, shipping and tax included', () => {
  const r = R.parse([
    '                                                  Order #1234567890',
    '                                           Purchased on 18 Dec, 2022',
    'SomeShop',
    '1 item · 492.32 NOK',
    '        Plaster bust of a philosopher, hand painted        492.32 NOK',
    '        Qty: 1',
    'Order summary',
    'Item(s) total                                              492.32 NOK',
    'Tax                                                        123.14 NOK',
    'Total                                                      615.46 NOK',
  ].join('\n'));
  assert.strictEqual(r.date, '2022-12-18');
  assert.strictEqual(r.order, '1234567890');
  assert.strictEqual(r.items.length, 1);
  assert.strictEqual(r.items[0].price, 615.46);
  assert.strictEqual(r.items[0].listPrice, 492.32);
  assert.strictEqual(R.categoryFor(r.items[0].name), 'Kunst og samleobjekter');
});

test('a foreign web-shop invoice keeps its currency', () => {
  const r = R.parse([
    'Invoice date / Delivery date      17.03.2026',
    'Invoice #                         NO1234AB',
    'Total payable                     £84.57',
    'Description                                   Qty   Unit price   VAT rate   Unit price   Item subtotal',
    'Desk phone adaptor, Bluetooth                 1     £58.32       25%        £72.90       £72.90',
    'Shipping Charges                                    £9.34                   £11.67       £11.67',
    'Invoice total                                                                            £84.57',
  ].join('\n'));
  assert.strictEqual(r.currency, 'GBP');
  assert.strictEqual(r.items.length, 1);
  assert.strictEqual(r.items[0].name, 'Desk phone adaptor, Bluetooth');
});

test('positioned text pieces become lines with column gaps', () => {
  const t = R.rowsFromPieces([
    { str: 'Lampe', x: 10, y: 100, w: 40, h: 10 }, { str: 'E27', x: 54, y: 101, w: 20, h: 10 },
    { str: '249,00', x: 300, y: 99, w: 40, h: 10 }, { str: 'SUM', x: 10, y: 130, w: 30, h: 10 }, { str: '249,00', x: 300, y: 130, w: 40, h: 10 },
  ]);
  assert.strictEqual(t, 'Lampe E27  249,00\nSUM  249,00');
});

test('a receipt line finds the thing already in the vault', () => {
  const vault = [{ name: 'Sony WH-1000XM6', category: 'Lyd og bilde' }, { name: 'Logitech MX Mechanical trådløst tastatur (Grafitt)' }];
  assert.strictEqual(R.matchItem('Sony WH-1000XM6 trådløse around-ear hodetelefoner (sort)', vault).item.name, 'Sony WH-1000XM6');
  assert.strictEqual(R.matchItem('Philips trimmer', vault), null);
});

test('a web-shop order page with the price under the name, a summary beside the address and a gift card', () => {
  const text = [
    'Order Summary',
    'Order placed 3 March 2026  Order No. 000-1111111-2222222',
    'Dispatch to  Payment method  Order Summary',
    'Ola Nordmann  Amazon Gift Card  Item(s) Subtotal:  £20.83',
    'Storgata 1  Postage & Packing:  £8.33',
    'Oslo 0150  Visa •••• 1234',
    'Total Before VAT:  £29.16',
    'Norway  VAT:  £5.84',
    'Total:  £35.00',
    'Gift Card Amount:  -£10.00',
    'Grand Total:  £25.00',
    'Example brand USB-C cable 2 m braided, fast charging, for phones',
    'and tablets, black',
    'Sold by: Some Seller Ltd',
    'Return window closed on 3 April 2026',
    '£12.50',
    'Pack of 3 Desk Lamp Bulbs | E27 warm white LED bulbs for desk lamps, reading lamps, bedside lamps and',
    'floor lamps, 806 lumen, energy saving',
    'Sold by: Another Seller',
    '£12.50',
    'Back to top',
  ].join('\n');
  const r = R.parse(text);
  assert.strictEqual(r.store, 'Amazon');
  assert.strictEqual(r.date, '2026-03-03');
  assert.strictEqual(r.order, '000-1111111-2222222');
  assert.strictEqual(r.currency, 'GBP');
  assert.strictEqual(r.total, 35);
  assert.deepStrictEqual(r.items.map(i => [i.name, i.price, i.qty]), [
    ['Example brand USB-C cable 2 m braided, fast charging, for phones and tablets, black', 12.5, 1],
    ['Pack of 3 Desk Lamp Bulbs', 12.5, 1]]);
  // one thing on such a page costs the whole total, the gift card included
  const one = R.parse(text.split('\nPack of 3')[0]);
  assert.strictEqual(one.items.length, 1);
  assert.strictEqual(one.items[0].price, 35);
});

test('an invoice with prices without VAT, a bundle discount and a pick-up point in another shop', () => {
  const r = R.parse([
    'Ordrenr  10000001',
    'Dato  04-01-2026',
    'Ola Nordmann  Leveringsadresse  Betaling  VISA',
    'Storgata 1  Meny Sentrum  Selger  online',
    '0150 Oslo  Netto vekt  0,8 kg',
    'Nummer  Beskrivelse  Antall  Pris  Beløp',
    '1000001  Example phone 256 GB – svart  1  8 000,00  8 000,00',
    'IMEI: 000000000000000',
    '1000002  Example watch  1  2 000,00  2 000,00',
    '000019  Bundle Rabatt  1  -2 000,00  -2 000,00',
    '001052  PostNord Post i butikk  1  0,00',
    'Momsgrunnlag  8 000,00',
    'Momsbeløp (25%)  2 000,00',
    'Total beløp (NOK)  10 000,00',
    'Proshop as - Storgata 2 - 0150 Oslo - www.proshop.no - support@proshop.no',
  ].join('\n'));
  assert.strictEqual(r.store, 'Proshop');
  assert.strictEqual(r.date, '2026-01-04');
  assert.strictEqual(r.total, 10000);
  // prices get their VAT; the discount stays off the list prices
  assert.deepStrictEqual(r.items.map(i => [i.name, i.price]), [['Example phone 256 GB – svart', 10000], ['Example watch', 2500]]);
});

test('an American order page reads dollars', () => {
  const r = R.parse([
    'Order placed February 1, 2023  Order # 000-0000000-0000000',
    'Ola Nordmann  Visa •••• 0000  Item(s) Subtotal:  $40.00',
    'Storgata 1  Shipping & Handling:  $10.00',
    'Oslo 0150  Estimated VAT:  $12.50',
    'Norway  Grand Total:  $62.50',
    'Small bronze figurine of an owl',
    'Sold by: Some Seller Inc.',
    '$40.00',
  ].join('\n'));
  assert.strictEqual(r.currency, 'USD');
  assert.strictEqual(r.total, 62.5);
  assert.deepStrictEqual(r.items.map(i => [i.name, i.price, i.listPrice]), [['Small bronze figurine of an owl', 62.5, 40]]);
});

test('a thing that came free with a bundle keeps its list price and says what was paid', () => {
  const r = R.parse([
    'Nummer  Beskrivelse  Antall  Pris  Beløp',
    '1000001  Example phone  1  8 000,00  8 000,00',
    '1000002  Example watch  1  2 000,00  2 000,00',
    '000019  Bundle Rabatt  1  -2 000,00  -2 000,00',
    'Momsgrunnlag  8 000,00',
    'Momsbeløp (25%)  2 000,00',
    'Total beløp (NOK)  10 000,00',
  ].join('\n'));
  assert.deepStrictEqual(r.items.map(i => [i.name, i.price, i.paid]), [['Example phone', 10000, undefined], ['Example watch', 2500, 0]]);
  assert.strictEqual(r.items[1].discount, 'Bundle Rabatt');
});

test("Norges Bank's rates: the purchase day or the bank day before, per one unit", () => {
  const csv = [
    'FREQ;Frequency;BASE_CUR;Base Currency;QUOTE_CUR;Quote Currency;TENOR;Tenor;DECIMALS;CALCULATED;UNIT_MULT;Unit Multiplier;COLLECTION;Collection Indicator;TIME_PERIOD;OBS_VALUE',
    'B;Business;USD;US dollar;NOK;Norwegian krone;SP;Spot;4;false;0;Units;C;ECB concertation time 14:15 CET;2023-02-16;10.2001',
    'B;Business;USD;US dollar;NOK;Norwegian krone;SP;Spot;4;false;0;Units;C;ECB concertation time 14:15 CET;2023-02-17;10.3000',
  ].join('\n');
  assert.deepStrictEqual(R.rateFrom(csv, '2023-02-18'), { date: '2023-02-17', rate: 10.3 });
  assert.deepStrictEqual(R.rateFrom(csv, '2023-02-16'), { date: '2023-02-16', rate: 10.2001 });
  const sek = 'TIME_PERIOD,OBS_VALUE,UNIT_MULT\n2026-01-02,"95.50",2\n';
  assert.deepStrictEqual(R.rateFrom(sek, '2026-01-03'), { date: '2026-01-02', rate: 0.955 });
  assert.strictEqual(R.rateFrom('', '2026-01-03'), null);
});

test('serial numbers and IMEIs go on the thing printed above them', () => {
  // made-up phone invoice: two IMEIs (valid check digits), a serial number, and a case with its own serial
  const r = R.parse([
    'Telefonbutikken AS                              Faktura',
    'Fakturadato 02.11.2026                          Fakturanummer 4400012345',
    'Beskrivelse                                     Antall   Pris',
    'Nordphone 12 256 GB, grønn                      1        8 990,00',
    'IMEI1: 490154203237518',
    'IMEI 2:',
    '35 209900 176148 1',
    'S/N: NP12A00X9931',
    'Deksel til Nordphone 12                         1        299,00',
    'Serienr.: CASE-7781',
    'Totalt inkl. mva                                         9 289,00',
  ].join('\n'));
  assert.strictEqual(r.items.length, 2);
  assert.deepStrictEqual(r.items[0].imeis, ['490154203237518', '352099001761481']);
  assert.deepStrictEqual(r.items[0].serials, ['NP12A00X9931']);
  assert.deepStrictEqual(r.items[1].serials, ['CASE-7781']);
  assert.strictEqual(r.items[1].imeis, undefined);
  assert.deepStrictEqual(r.ids, []);
});

test('a 15-digit number without a valid check digit is no IMEI, and one thing takes a serial printed above it', () => {
  const r = R.parse([
    'Serienummer: SX-55-0192',
    'IMEI: 490154203237519',
    'Hodetelefoner X5          2 490,00',
    'Totalt                    2 490,00',
  ].join('\n'));
  assert.strictEqual(r.items.length, 1);
  assert.deepStrictEqual(r.items[0].serials, ['SX-55-0192']);
  assert.strictEqual(r.items[0].imeis, undefined);
});
