/* Book lists from CSV: Libib, Goodreads, StoryGraph or a plain table with a title column.
   Reads the file, finds out which rows are books, and turns each into the fields of a book note.
   Runs in the app, in the browser on the computer and in the tests (node). */
(function (root) {
  'use strict';

  /** RFC 4180: quoted fields may hold commas, quotes ("") and line breaks. The separator is guessed from the first line. */
  function parse(text) {
    text = String(text || '').replace(/^﻿/, '');
    const first = firstLine(text);
    const count = ch => first.split(ch).length - 1;
    const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
    const rows = [];
    let row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"' && field === '') q = true;
      else if (c === sep) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); if (row.length > 1 || row[0] !== '') rows.push(row); }
    return rows;
  }
  function firstLine(text) {
    let q = false;
    for (let i = 0; i < text.length; i++) { const c = text[i]; if (c === '"') q = !q; else if (!q && (c === '\n' || c === '\r')) return text.slice(0, i); }
    return text;
  }

  const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

  // Column names in the exports people have (Libib, Goodreads, StoryGraph, LibraryThing, Norwegian by hand).
  const COLS = {
    type: ['itemtype', 'type', 'mediatype', 'media', 'kind', 'medium'],
    title: ['title', 'tittel', 'booktitle', 'name', 'navn', 'boktittel'],
    authors: ['creators', 'author', 'authors', 'forfatter', 'forfattere', 'primaryauthor', 'authorlf'],
    more: ['additionalauthors', 'contributors', 'secondaryauthor'],
    first: ['firstname', 'fornavn'], last: ['lastname', 'etternavn'],
    isbn: ['eanisbn13', 'isbn13', 'isbn', 'eanisbn', 'ean', 'upcisbn10', 'isbn10', 'isbnuid'],
    year: ['publishdate', 'yearpublished', 'originalpublicationyear', 'year', 'utgitt', 'published', 'publicationdate', 'publicationyear', 'date', 'ar', 'utgivelsesar'],
    publisher: ['publisher', 'forlag', 'publication'],
    pages: ['length', 'numberofpages', 'pages', 'sider', 'pagecount', 'antallsider'],
    subjects: ['tags', 'subjects', 'emner', 'genres', 'emne', 'sjanger', 'bookshelves'],
    series: ['group', 'series', 'serie'],
    added: ['added', 'dateadded', 'lagttil', 'entrydate'],
    price: ['price', 'pris', 'verdi', 'verdikr', 'purchaseprice'],
    status: ['status', 'readstatus', 'exclusiveshelf', 'lest', 'read'],
    readDate: ['completed', 'dateread', 'lestdato', 'lastdateread', 'datefinished'],
    bought: ['purchasedate', 'acquired', 'anskaffelse', 'kjopt', 'datepurchased'],
    description: ['description', 'beskrivelse', 'summary', 'synopsis', 'omtale'],
    notes: ['notes', 'privatenotes', 'notat', 'notater', 'comments', 'review', 'myreview'],
  };

  /** The first column of each kind that holds anything in this file. */
  function columns(head) {
    const n = head.map(norm);
    const out = {};
    for (const [k, names] of Object.entries(COLS)) {
      for (const name of names) { const i = n.indexOf(name); if (i >= 0 && !Object.values(out).includes(i)) { out[k] = i; break; } }
    }
    return out;
  }

  // Goodreads writes ISBNs as ="0140449132" so spreadsheets keep the zero.
  const clean = s => String(s === undefined || s === null ? '' : s).replace(/^="?|"$/g, '').replace(/\s+/g, ' ').trim();

  function isbn13(code) {
    const c = String(code || '').replace(/[^0-9Xx]/g, '').toUpperCase();
    if (/^97[89]\d{10}$/.test(c)) return c;
    if (/^\d{9}[\dX]$/.test(c)) {
      const core = '978' + c.slice(0, 9);
      let s = 0; for (let i = 0; i < 12; i++) s += Number(core[i]) * (i % 2 ? 3 : 1);
      return core + ((10 - s % 10) % 10);
    }
    return '';
  }

  const SHELVES_NOT_SUBJECTS = /^(to-read|currently-reading|read|did-not-finish|favorites|owned|wishlist)$/i;
  const BOOK_TYPES = /^(book|books|bok|boker|bøker|ebook|e-book|ebok|audiobook|lydbok|hardcover|paperback|innbundet|pocket|tegneserie|comic|graphicnovel|manga)$/i;

  /** Several authors in one cell: "A, B", "A; B", "A & B". A single "Last, First" stays one name. */
  function splitAuthors(s) {
    s = clean(s);
    if (!s) return [];
    if (/^[^,;&]+,\s*[^,;&\s]+(\s+[A-Z]\.?)*$/.test(s) && !/\s/.test(s.split(',')[0].trim())) {
      const [last, first] = s.split(',').map(x => x.trim());
      return [first + ' ' + last];
    }
    return s.split(/\s*(?:;|,|&)\s*/).map(x => x.trim()).filter(Boolean);
  }

  function dateOf(s) {
    s = clean(s);
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return '';
  }
  // A year after next year is a placeholder in the source (Libib has 2079-02-01 for some books): left empty, so the lookup can fill it.
  const yearOf = s => { const y = (clean(s).match(/\b(1[5-9]\d\d|20\d\d)\b/) || [''])[0]; return y && Number(y) <= new Date().getFullYear() + 1 ? y : ''; };

  function money(s) {
    s = clean(s).replace(/[^\d,.-]/g, '');
    if (!s) return null;
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
    const v = Number(s);
    return isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  }

  /**
   * A CSV file → { format, total, books, skipped }. A book is { title, authors[], isbn, year, publisher, pages,
   * subjects[], series, added, value, bought, read, readDate, description, notes }. A row is a book when the file says so
   * (Libib's item_type), when it has an ISBN, or when the file is a book list (an author or ISBN column).
   */
  function books(text) {
    const rows = parse(text);
    if (!rows.length) return { format: '', total: 0, books: [], skipped: [], error: 'Filen er tom.' };
    const head = rows[0];
    const c = columns(head);
    const n = head.map(norm);
    const format = n.includes('itemtype') && n.includes('eanisbn13') ? 'Libib'
      : n.includes('exclusiveshelf') && n.includes('bookshelves') ? 'Goodreads'
      : n.includes('readstatus') && n.includes('isbnuid') ? 'StoryGraph'
      : 'CSV';
    if (c.title === undefined) return { format, total: rows.length - 1, books: [], skipped: [], error: 'Fant ingen kolonne for tittel (title/tittel).' };
    const bookList = c.isbn !== undefined || c.authors !== undefined || c.last !== undefined;
    const out = [], skipped = [];
    const get = (r, k) => c[k] === undefined ? '' : clean(r[c[k]]);
    // Libib has both ean_isbn13 and upc_isbn10, Goodreads ISBN and ISBN13: the first one that holds a valid ISBN wins.
    const isbnCols = COLS.isbn.map(x => n.indexOf(x)).filter(i => i >= 0);
    for (const r of rows.slice(1)) {
      const title = get(r, 'title');
      if (!title) continue;
      const type = get(r, 'type');
      const isbn = isbnCols.map(i => isbn13(clean(r[i]))).find(Boolean) || '';
      const typed = type ? BOOK_TYPES.test(type.replace(/[\s_-]/g, '')) : null;
      if (typed === false) { skipped.push({ title, reason: 'Ikke en bok (' + type + ')' }); continue; }
      if (typed === null && !isbn && !bookList) { skipped.push({ title, reason: 'Ser ikke ut som en bok' }); continue; }
      let authors = splitAuthors(get(r, 'authors'));
      if (!authors.length && (get(r, 'first') || get(r, 'last'))) authors = [(get(r, 'first') + ' ' + get(r, 'last')).trim()];
      for (const a of splitAuthors(get(r, 'more'))) authors.push(a);
      authors = authors.filter((a, i) => authors.findIndex(x => norm(x) === norm(a)) === i);
      const status = get(r, 'status').toLowerCase();
      const readDate = dateOf(get(r, 'readDate'));
      const read = !!readDate || /^(read|completed|finished|lest|ja|yes|true|x|1)$/.test(status);
      const pages = (get(r, 'pages').match(/\d+/) || [''])[0];
      const subjects = format === 'Goodreads' || c.subjects !== undefined && norm(head[c.subjects]) === 'bookshelves'
        ? get(r, 'subjects').split(/\s*,\s*/).filter(s => s && !SHELVES_NOT_SUBJECTS.test(s))
        : get(r, 'subjects').split(/\s*[,;]\s*/).filter(Boolean);
      out.push({
        title, authors, isbn,
        year: yearOf(get(r, 'year')),
        publisher: get(r, 'publisher'),
        pages: pages && pages !== '0' ? pages : '',
        subjects: [...new Set(subjects.map(s => s.replace(/\s{2,}/g, ' ').trim()))],
        series: get(r, 'series'),
        added: dateOf(get(r, 'added')),
        value: money(get(r, 'price')),
        bought: dateOf(get(r, 'bought')),
        read, readDate,
        description: c.description === undefined ? '' : String(r[c.description] || '').replace(/\r\n?/g, '\n').trim(),
        notes: c.notes === undefined ? '' : String(r[c.notes] || '').replace(/\r\n?/g, '\n').trim(),
      });
    }
    return { format, total: rows.length - 1, books: out, skipped };
  }

  /** The same book already in the vault: same ISBN, or same title and first author. */
  const key = (title, author) => norm(String(title || '').split(/[:(]/)[0]) + '|' + norm(String(author || '').split(/\s+/).pop());
  function findSame(book, existing) {
    return existing.find(b => (book.isbn && b.isbn && isbn13(b.isbn) === book.isbn) || key(b.name || b.title, b.authors[0]) === key(book.title, book.authors[0])) || null;
  }

  root.BookCsv = { parse, books, findSame, splitAuthors };
  if (typeof module !== 'undefined') module.exports = root.BookCsv;
})(typeof window !== 'undefined' ? window : globalThis);
