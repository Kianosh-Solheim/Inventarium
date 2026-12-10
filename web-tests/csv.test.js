// Book lists from CSV, with made-up rows in the layouts people export: Libib, Goodreads and a plain sheet.
const test = require('node:test');
const assert = require('node:assert');
const C = require('../app/src/main/assets/web/js/csv.js');

const LIBIB = '﻿id,item_type,title,creators,first_name,last_name,collection,ean_isbn13,upc_isbn10,description,publisher,publish_date,group,tags,notes,price,length,status,began,completed,added,copies\n' +
  'a1,book,"Havet, og annet",Kari Nordmann,Kari,Nordmann,Mitt bibliotek,9788205000001,,"Første linje.\nAndre ""linje"".",Forlaget,2019-05-02,,"roman, norsk",,"249.00",312,completed,,2024-01-03,2023-04-09,1\n' +
  'a2,movie,En film,Noen,,,Mitt bibliotek,,,,,2001-01-01,,,,,,,,,2023-04-09,1\n' +
  'a3,book,To forfattere,"Per Hansen, Ola Olsen",,,Mitt bibliotek,,0306406152,,,1999-01-01,Serien,,,,,,,,2023-04-09,1\n';

test('Libib: books only, multiline quoted description, ISBN-10 to 13', () => {
  const r = C.books(LIBIB);
  assert.strictEqual(r.format, 'Libib');
  assert.strictEqual(r.books.length, 2);
  assert.deepStrictEqual(r.skipped.map(s => s.title), ['En film']);
  const [a, b] = r.books;
  assert.strictEqual(a.title, 'Havet, og annet');
  assert.deepStrictEqual(a.authors, ['Kari Nordmann']);
  assert.strictEqual(a.description, 'Første linje.\nAndre "linje".');
  assert.strictEqual(a.year, '2019');
  assert.strictEqual(a.value, 249);
  assert.strictEqual(a.read, true);
  assert.strictEqual(a.readDate, '2024-01-03');
  assert.deepStrictEqual(a.subjects, ['roman', 'norsk']);
  assert.strictEqual(a.pages, '312');
  assert.deepStrictEqual(b.authors, ['Per Hansen', 'Ola Olsen']);
  assert.strictEqual(b.isbn, '9780306406157');
  assert.strictEqual(b.series, 'Serien');
});

test('Goodreads: ="ISBN", shelves are not subjects, Last, First author', () => {
  const csv = 'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Publisher,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Exclusive Shelf\n' +
    '1,Et eksempel,Ola Nordmann,"Nordmann, Ola",,="",="9788205000002",0,Forlag,200,2010,2001,2022/03/04,2021/01/01,"filosofi, to-read",read\n';
  const r = C.books(csv);
  assert.strictEqual(r.format, 'Goodreads');
  const b = r.books[0];
  assert.strictEqual(b.isbn, '9788205000002');
  assert.deepStrictEqual(b.subjects, ['filosofi']);
  assert.strictEqual(b.read, true);
  assert.strictEqual(b.readDate, '2022-03-04');
  assert.strictEqual(b.added, '2021-01-01');
});

test('plain sheet with semicolons; a list without book columns is not taken as books', () => {
  const r = C.books('Tittel;Forfatter;Lest\nNoe å lese;Kari Nordmann;ja\n');
  assert.strictEqual(r.books.length, 1);
  assert.strictEqual(r.books[0].read, true);
  const n = C.books('Navn,Pris\nLampe,299\n');
  assert.strictEqual(n.books.length, 0);
  assert.strictEqual(n.skipped.length, 1);
  assert.ok(C.books('Pris\n1\n').error);
});

test('the same book already in the vault is found by ISBN or by title and author', () => {
  const have = [{ name: 'Havet', authors: ['Kari Nordmann'], isbn: '' }, { name: 'Annet', authors: [], isbn: '0306406152' }];
  assert.ok(C.findSame({ title: 'Havet: en roman', authors: ['K. Nordmann'], isbn: '' }, have));
  assert.ok(C.findSame({ title: 'X', authors: [], isbn: '9780306406157' }, have));
  assert.strictEqual(C.findSame({ title: 'Havet', authors: ['Per Hansen'], isbn: '' }, have), null);
});

test('a placeholder year far in the future is left empty', () => {
  const r = C.books('title,author,publish_date\nEn bok,Kari Nordmann,2079-02-01\n');
  assert.strictEqual(r.books[0].year, '');
});
