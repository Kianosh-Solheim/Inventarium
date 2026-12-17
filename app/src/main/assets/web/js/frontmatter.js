/* Inventarium — reading and writing the YAML front matter of an Obsidian note.
 *
 * Only the small part of YAML that Obsidian's properties use is understood: `key: value` lines and
 * `key:` followed by `  - item` lines. Every key keeps its original lines until it is changed, so a
 * note that goes through the app comes out the same, apart from what was edited.
 */
(function (root) {
  'use strict';

  /** Splits a note into its front matter lines and its body. */
  function split(text) {
    const t = String(text || '').replace(/^﻿/, '');
    const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(t);
    if (!m) {
      const empty = /^---\r?\n---[ \t]*(?:\r?\n|$)/.exec(t);
      if (empty) return { has: true, lines: [], body: t.slice(empty[0].length) };
      return { has: false, lines: [], body: t };
    }
    return { has: true, lines: m[1].split(/\r?\n/), body: t.slice(m[0].length) };
  }

  /** A scalar as written in YAML → its value (string, number or boolean). */
  function scalar(raw) {
    const s = String(raw).trim();
    if (s === '' || s === '~' || s === 'null') return null;
    if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
      try { return JSON.parse(s); } catch (_) { return s.slice(1, -1); }
    }
    if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) return s.slice(1, -1).replace(/''/g, "'");
    if (s === 'true') return true;
    if (s === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    return s;
  }

  /** A value → YAML text for one scalar. */
  function quote(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    if (typeof v === 'boolean') return v ? 'true' : 'false';
    const s = String(v);
    if (s === '') return '""';
    // Plain when YAML reads it back as the same string; quoted otherwise (wikilinks, colons, leading signs…).
    const plain = /^[^\s\-?:,\[\]{}#&*!|>'"%@`][^:#\n\r]*$/.test(s) && !/\s$/.test(s) &&
      !/^(true|false|null|~|-?\d+(\.\d+)?)$/i.test(s);
    if (plain && !/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    return JSON.stringify(s);
  }

  /** Parses front matter into ordered entries: { key, lines, value }. */
  function parse(text) {
    const sp = split(text);
    const entries = [];
    let cur = null;
    for (const line of sp.lines) {
      const top = /^([^\s#][^:]*?):(?:\s+(.*)|\s*)$/.exec(line);
      if (top && !line.startsWith(' ') && !line.startsWith('-')) {
        cur = { key: top[1].trim(), lines: [line], rest: top[2] !== undefined ? top[2] : '' };
        entries.push(cur);
      } else if (cur) {
        cur.lines.push(line);
      } else {
        entries.push({ key: null, lines: [line], rest: '' });
      }
    }
    for (const e of entries) e.value = e.key === null ? undefined : valueOf(e);
    return { has: sp.has, entries, body: sp.body };
  }

  function valueOf(e) {
    const rest = (e.rest || '').trim();
    if (rest !== '' && rest !== '|' && rest !== '>') {
      if (rest.startsWith('[') && rest.endsWith(']') && !rest.startsWith('[[')) {
        const inner = rest.slice(1, -1).trim();
        return inner === '' ? [] : inner.split(',').map(x => scalar(x));
      }
      return scalar(rest);
    }
    const items = [];
    let block = false;
    for (const l of e.lines.slice(1)) {
      const m = /^\s*-\s?(.*)$/.exec(l);
      if (m) items.push(scalar(m[1]));
      else if (l.trim() !== '') block = true;
    }
    if (items.length) return items;
    if (block) return e.lines.slice(1).map(l => l.replace(/^\s{2}/, '')).join('\n');
    return null;
  }

  /** Lines for one key with a new value. Lists become `  - item` lines. */
  function linesFor(key, value) {
    if (Array.isArray(value)) {
      if (!value.length) return [key + ': []'];
      return [key + ':'].concat(value.map(v => '  - ' + quote(v)));
    }
    const q = quote(value);
    return [q === '' ? key + ':' : key + ': ' + q];
  }

  /** A parsed note → an object of its properties. */
  function props(doc) {
    const o = {};
    for (const e of doc.entries) if (e.key !== null) o[e.key] = e.value;
    return o;
  }

  /**
   * Writes the note back. [changes] maps keys to new values (undefined removes the key); other keys
   * keep their lines exactly. New keys are added at the end, in the order given.
   */
  function stringify(doc, changes, body) {
    const ch = changes || {};
    const out = [];
    const seen = new Set();
    for (const e of doc.entries) {
      if (e.key !== null && Object.prototype.hasOwnProperty.call(ch, e.key)) {
        seen.add(e.key);
        if (ch[e.key] === undefined) continue;
        if (sameValue(e.value, ch[e.key])) { out.push(...e.lines); continue; }
        out.push(...linesFor(e.key, ch[e.key]));
      } else {
        out.push(...e.lines);
      }
    }
    for (const k of Object.keys(ch)) {
      if (seen.has(k) || ch[k] === undefined) continue;
      out.push(...linesFor(k, ch[k]));
    }
    const b = body === undefined ? doc.body : body;
    if (!out.length && !doc.has) return b;
    return '---\n' + out.join('\n') + (out.length ? '\n' : '') + '---\n' + b;
  }

  function sameValue(a, b) {
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      return a.every((x, i) => String(x) === String(b[i]));
    }
    if (a === null || a === undefined) return b === null || b === undefined || b === '';
    return String(a) === String(b);
  }

  const api = { split, parse, props, stringify, scalar, quote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Frontmatter = api;
})(typeof window !== 'undefined' ? window : globalThis);
