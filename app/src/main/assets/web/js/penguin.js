/* Inventarium — the spine and back of a Penguin Classic or a Little Black Classic, made from its front.
 *
 * Both series follow one template: black, with a white band right round the book. So the colours, the height of the
 * band and what is printed in it are taken from the picture of the front, and the rest is set in type like Penguin's:
 * a geometric sans for the author (Futura there, Jost here) and a Baskerville for the title (Mrs Eaves there).
 *
 *   series(about)       'little' | 'classic' | null: what the note says ([about] is its series, collection, publisher …)
 *   band(pixels, w, h)  where the white band is on a front: { top, bottom, kind } as parts of the height, or null
 *   dress(cover, about) { kind, front, spine, back } as canvases, or null when the book is not one of these
 */
(function (root) {
  'use strict';
  const SERIF = '500 Xpx Baskervville,"EB Garamond",Georgia,serif', SANS = '500 Xpx Jost,Futura,Inter,sans-serif';
  const FONTS = ['500 40px Jost', '500 40px Baskervville'];
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;

  // Series of theirs that look quite different.
  const OTHER = /modern classics|20th|twentieth|clothbound|deluxe|english library|pocket penguins|penguin moderns|vintage/i;
  function series(about) {
    const said = [].concat(about.series || []).filter(Boolean).join(' | ');
    if (/little black classic/i.test(said)) return 'little';
    return /penguin (black )?classic/i.test(said) && !OTHER.test(said) ? 'classic' : null;
  }
  /** The number in the series: «Penguin Little Black Classics, 56», «Little Black Classics #56», «No. 56». */
  function numberOf(about) {
    const m = /little black classics?\W*(?:n[or]\.?|nº|№|#|vol\.?|bind)?\W*(\d{1,3})\b/i.exec([].concat(about.series || []).join(' | '));
    return m ? m[1] : '';
  }
  const isPenguin = about => /penguin/i.test([].concat(about.series || []).join(' ')) || /^(97801[34]|9780241|014|0241)/.test(String(about.isbn || '').replace(/\D/g, ''));

  function band(d, w, h) {
    const rows = [];
    let top = 0;
    for (let k = 0; k < w * h * 4; k += 4) top = Math.max(top, lum(d[k], d[k + 1], d[k + 2]));
    if (top < 110) return null;
    for (let y = 0; y < h; y++) {
      let light = 0, dark = 0, ends = 0;
      for (let x = 0; x < w; x++) {
        const k = (y * w + x) * 4, l = lum(d[k], d[k + 1], d[k + 2]), grey = Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2]) < 60;
        if (l > top * 0.72 && grey) { light++; if (x < w * 0.12 || x >= w * 0.88) ends++; }
        if (l < top * 0.42) dark++;
      }
      rows.push({ white: light > w * 0.6 && ends > w * 0.17, black: dark > w * 0.6 });
    }
    const black = (a, b) => { const r = rows.slice(Math.max(0, Math.round(a)), Math.round(b)); return r.length ? r.filter(x => x.black).length / r.length : 0; };
    for (let y = 0; y < h; y++) {
      if (!rows[y].white) continue;
      let e = y; while (e < h && rows[e].white) e++;
      const high = (e - y) / h, mid = (y + e) / 2 / h;
      if (high > 0.035 && high < 0.17 && mid > 0.38 && mid < 0.86 && black(e + h * 0.02, h * 0.97) > 0.85) {
        const little = black(h * 0.03, y - h * 0.02) > 0.85 && mid < 0.58;
        return { top: y / h, bottom: e / h, kind: little ? 'little' : 'classic' };
      }
      y = e;
    }
    return null;
  }

  /** The bars of an ISBN: 95 modules, 1 for black. Null when it is not a valid ISBN. */
  function bars(isbn) {
    let s = String(isbn || '').replace(/[^0-9X]/gi, '');
    if (s.length === 10) s = '978' + s.slice(0, 9) + '0';
    else if (s.length !== 13 || /X/i.test(s)) return null;
    const sum = [...s.slice(0, 12)].reduce((a, c, k) => a + c * (k % 2 ? 3 : 1), 0), check = String((10 - sum % 10) % 10);
    if (String(isbn).replace(/[^0-9X]/gi, '').length === 13 && s[12] !== check) return null;
    s = s.slice(0, 12) + check;
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const R = L.map(c => [...c].map(b => 1 - b).join('')), G = R.map(c => [...c].reverse().join(''));
    const odd = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][s[0]];
    return { digits: s, code: '101' + [...s.slice(1, 7)].map((c, k) => (odd[k] === 'L' ? L : G)[c]).join('') + '01010' + [...s.slice(7)].map(c => R[c]).join('') + '101' };
  }

  // ------------------------------------------------------------------ drawing

  const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); draw(c.getContext('2d'), c.width, c.height); return c; };
  const pixels = (c, w, h) => canvas(w, h, x => x.drawImage(c, 0, 0, w, h)).getContext('2d').getImageData(0, 0, w, h).data;
  const css = c => 'rgb(' + c.map(Math.round).join(',') + ')';

  /** The middle colour of the pixels that [keep] says yes to. */
  function middle(d, keep, or) {
    const got = [];
    for (let k = 0; k < d.length; k += 4) if (keep(d[k], d[k + 1], d[k + 2], k / 4)) got.push([d[k], d[k + 1], d[k + 2]]);
    if (got.length < 8) return or;
    return [0, 1, 2].map(i => got.map(p => p[i]).sort((a, b) => a - b)[got.length >> 1]);
  }

  /** Only the ink of a picture of print on white: the paper becomes clear, so it can be laid on any white. */
  function inkOf(c, paper, ink) {
    const o = canvas(c.width, c.height, x => x.drawImage(c, 0, 0)), x = o.getContext('2d'), im = x.getImageData(0, 0, o.width, o.height), d = im.data, hi = lum(...paper) * 0.93, lo = lum(...ink);
    for (let k = 0; k < d.length; k += 4) { d[k + 3] = 255 * Math.max(0, Math.min(1, (hi - lum(d[k], d[k + 1], d[k + 2])) / Math.max(1, hi - lo))); ink.forEach((v, i) => { d[k + i] = v; }); }
    x.putImageData(im, 0, 0);
    return o;
  }

  /** What a front is made of: its colours, its band, the bird in the band and the number at its foot. */
  function read(cover, found) {
    const W = 120, H = 200, d = pixels(cover, W, H), row = k => Math.floor(k / W) / H;
    const black = middle(d, (r, g, b, k) => row(k) > found.bottom + 0.03 && lum(r, g, b) < 110, [28, 28, 28]);
    const white = middle(d, (r, g, b, k) => row(k) > found.top + 0.01 && row(k) < found.bottom - 0.01 && lum(r, g, b) > 150, [250, 249, 244]);
    // the author is orange on the covers from 2003, and white on the ones from 2019
    let warm = 0; const fine = pixels(cover, 300, 480);
    const orange = middle(fine, (r, g, b, k) => { const y = Math.floor(k / 300) / 480, is = y > found.bottom + 0.02 && r > 170 && r - b > 90 && g > 60 && g < r * 0.8; if (is) warm++; return is; }, null);
    // the bird: the ink around the middle of the band, between the two words
    const bw = cover.width, y0 = Math.round((found.top + 0.004) * cover.height), bh = Math.round((found.bottom - found.top - 0.008) * cover.height), strip = canvas(bw, bh, x => x.drawImage(cover, 0, y0, bw, bh, 0, 0, bw, bh));
    const p = strip.getContext('2d').getImageData(0, 0, bw, bh).data, cut = (lum(...white) + lum(...black)) / 2;
    const col = x => { let n = 0; for (let y = Math.round(bh * 0.08); y < bh * 0.92; y++) { const k = (y * bw + x) * 4; if (lum(p[k], p[k + 1], p[k + 2]) < cut) n++; } return n; };
    let a = -1, b = -1, most = 0;
    for (let x = Math.round(bw * 0.44); x < bw * 0.58; x++) { const n = col(x); if (n > most) { most = n; a = b = x; } }
    const gap = Math.max(2, Math.round(bw * 0.006)), any = (from, step) => { for (let k = 1; k <= gap; k++) if (col(from + k * step) > 0) return true; return false; };
    let bird = null;
    if (most > bh * 0.2) {
      while (a > bw * 0.4 && any(a, -1)) a--;
      while (b < bw * 0.6 && any(b, 1)) b++;
      if (b - a > bw * 0.02 && b - a < bw * 0.14) bird = canvas(b - a + 5, bh, x => x.drawImage(strip, a - 2, 0, b - a + 5, bh, 0, 0, b - a + 5, bh));
    }
    // «Nº 56», cut out as it is printed, for when the note does not say which number it is
    const nx = Math.round(cover.width * 0.32), nw = Math.round(cover.width * 0.36), ny = Math.round(cover.height * 0.9), nh = Math.round(cover.height * 0.055), foot = canvas(nw, nh, x => x.drawImage(cover, nx, ny, nw, nh, 0, 0, nw, nh)), f = foot.getContext('2d').getImageData(0, 0, nw, nh).data;
    let l = nw, r = 0, t = nh, u = 0, ink = 0;
    for (let k = 0; k < nw * nh; k++) if (lum(f[k * 4], f[k * 4 + 1], f[k * 4 + 2]) > cut) { const x = k % nw, y = Math.floor(k / nw); ink++; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); u = Math.max(u, y); }
    const mark = ink > 12 && r - l > (u - t) * 1.5 && r - l < nw * 0.7 && Math.abs((l + r) / 2 - nw / 2) < nw * 0.12 ? canvas(r - l + 5, u - t + 5, x => x.drawImage(foot, 2 - l, 2 - t)) : null;
    return { mark, black, white, orange: warm > 40 ? orange : null, strip: inkOf(strip, white, black), bird: bird && inkOf(bird, white, black), band: found };
  }

  /** A bird of our own, for a book without a picture. */
  function drawnBird(ink, paper) {
    return canvas(120, 200, x => {
      x.fillStyle = css(paper); x.fillRect(0, 0, 120, 200); x.fillStyle = css(ink);
      const blob = (...a) => { x.beginPath(); x.ellipse(...a, 0, 7); x.fill(); };
      blob(60, 110, 34, 62, 0); blob(58, 44, 19, 21, 0); blob(28, 112, 9, 42, 0.16); blob(92, 112, 9, 42, -0.16);
      x.beginPath(); x.moveTo(44, 34); x.lineTo(16, 47); x.lineTo(44, 51); x.fill();
      blob(47, 175, 15, 6, 0); blob(74, 175, 15, 6, 0);
      x.fillStyle = css(paper); blob(57, 116, 22, 48, 0); blob(53, 41, 3.4, 3.4, 0);
    });
  }

  /** [text] in lines no wider than [w], as large as [size] and as small as it takes to stay within [h]. */
  function lines(x, text, font, size, w, h, lead) {
    for (let s = size; ; s *= 0.94) {
      x.font = font.replace('X', s.toFixed(1));
      const out = [];
      for (const para of text.split('\n')) {
        let line = '';
        for (const word of para.split(/\s+/).filter(Boolean)) { const t = line ? line + ' ' + word : word; if (line && x.measureText(t).width > w) { out.push(line); line = word; } else line = t; }
        if (line) out.push(line);
      }
      if (out.length * s * lead <= h && out.every(l => x.measureText(l).width <= w) || s < size * 0.35) return { out, s, high: out.length * s * lead };
    }
  }
  function write(x, text, font, size, left, top, w, h, { lead = 1.12, align = 'center', at = 0.5, colour }) {
    const l = lines(x, text, font, size, w, h, lead), y = top + (h - l.high) * at;
    x.fillStyle = css(colour); x.textAlign = align; x.textBaseline = 'middle';
    l.out.forEach((t, k) => x.fillText(t, align === 'left' ? left : left + w / 2, y + (k + 0.5) * l.s * lead, w));
    return y + l.high;
  }
  /** One line of text that runs down a spine, from [from] to at most [to]. Returns where it ends. */
  function down(x, text, font, size, mid, from, to, colour, centred) {
    let s = size; x.font = font.replace('X', s);
    const wide = x.measureText(text).width; if (wide > to - from) { s *= (to - from) / wide; x.font = font.replace('X', s.toFixed(1)); }
    const w = Math.min(to - from, x.measureText(text).width), start = centred ? (from + to - w) / 2 : from;
    x.save(); x.translate(mid, start); x.rotate(Math.PI / 2); x.fillStyle = css(colour); x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(text, 0, 0); x.restore();
    return start + w;
  }
  const spaced = (x, text, size, mid, y, gap, colour) => {
    x.font = SANS.replace('X', size); x.fillStyle = css(colour); x.textBaseline = 'middle'; x.textAlign = 'left';
    const w = [...text].reduce((a, c) => a + x.measureText(c).width + gap, -gap); let at = mid - w / 2;
    for (const c of text) { x.fillText(c, at, y); at += x.measureText(c).width + gap; }
  };

  function bandOn(x, W, H, look) {
    const y = look.band.top * H, high = (look.band.bottom - look.band.top) * H;
    x.fillStyle = css(look.white); x.fillRect(0, y, W, high);
    return { y, high };
  }
  function putBird(x, bird, mid, y, high, wide) {
    const k = Math.min(high / bird.height, wide / bird.width), w = bird.width * k, h = bird.height * k;
    x.drawImage(bird, mid - w / 2, y + (high - h) / 2, w, h);
  }

  function frontOf(kind, look, about, number) {
    const H = 1600, W = Math.round(H * (kind === 'little' ? 0.69 : 0.65));
    return canvas(W, H, x => {
      x.fillStyle = css(look.black); x.fillRect(0, 0, W, H);
      const b = bandOn(x, W, H, look), foot = b.y + b.high, pad = W * 0.14;
      spaced(x, 'PENGUIN', H * 0.0135, W * 0.325, b.y + b.high / 2, W * 0.021, look.black); spaced(x, 'CLASSICS', H * 0.0135, W * 0.69, b.y + b.high / 2, W * 0.021, look.black);
      putBird(x, look.bird, W / 2, b.y + b.high * 0.12, b.high * 0.76, W * 0.1);
      if (kind === 'little') {
        write(x, about.author || '', SANS, H * 0.056, pad, H * 0.06, W - 2 * pad, b.y - H * 0.12, { colour: look.white });
        write(x, about.title, SERIF, H * 0.06, pad, foot + H * 0.05, W - 2 * pad, H * 0.86 - foot - H * 0.05, { colour: look.white });
        if (number) spaced(x, 'Nº ' + number, H * 0.02, W / 2, H * 0.925, W * 0.005, look.white);
      } else {
        const end = write(x, (about.author || '').toUpperCase(), SANS, H * 0.032, pad, foot + H * 0.03, W - 2 * pad, H * 0.09, { colour: look.orange || look.white, at: 0 });
        write(x, about.title, SERIF, H * 0.052, pad, end + H * 0.02, W - 2 * pad, H * 0.95 - end - H * 0.02, { colour: look.white, at: 0 });
      }
    });
  }

  function spineOf(kind, look, about, number, ratio) {
    const H = 2000, W = Math.max(40, Math.round(H * ratio));
    return canvas(W, H, x => {
      x.fillStyle = css(look.black); x.fillRect(0, 0, W, H);
      const b = bandOn(x, W, H, look), foot = b.y + b.high, mid = W / 2, name = about.author || '';
      putBird(x, look.bird, mid, b.y + b.high * 0.14, b.high * 0.72, W * 0.74);
      if (kind === 'little') {
        const size = Math.min(W * 0.52, H * 0.036);
        if (name) down(x, name, SANS, size, mid, H * 0.05, b.y - H * 0.03, look.white, true);
        down(x, about.title, SERIF, size * 1.08, mid, foot + H * 0.03, H * 0.9, look.white, true);
        if (number) write(x, number, SANS, Math.min(W * 0.5, H * 0.022), W * 0.08, H * 0.93, W * 0.84, H * 0.04, { colour: look.white });
        else if (look.mark) {
          const m = look.mark, k = Math.min(W * 0.34 / m.height, H * 0.05 / m.width);
          x.save(); x.globalCompositeOperation = 'lighten'; x.translate(mid, H * 0.945); x.rotate(Math.PI / 2); x.drawImage(m, -m.width * k / 2, -m.height * k / 2, m.width * k, m.height * k); x.restore();
        }
      } else {
        const size = Math.min(W * 0.4, H * 0.03);
        const end = name ? down(x, name.toUpperCase(), SANS, size * 0.82, mid, H * 0.04, b.y * 0.46, look.orange || look.white) + H * 0.025 : H * 0.04;
        down(x, about.title, SERIF, size * 1.12, mid, end, b.y - H * 0.03, look.white);
      }
    });
  }

  function backOf(kind, look, about, number, ratio) {
    const H = 1600, W = Math.round(H * ratio);
    return canvas(W, H, x => {
      x.fillStyle = css(look.black); x.fillRect(0, 0, W, H);
      const b = bandOn(x, W, H, look), foot = b.y + b.high, pad = W * 0.11, orange = look.orange || look.white;
      // the words and the bird as they are printed on the front, without the edges of the picture
      if (look.strip) {
        const s = look.strip, in0 = s.width * 0.12, iny = s.height * 0.1;
        x.drawImage(s, in0, iny, s.width - 2 * in0, s.height - 2 * iny, W * 0.12, b.y + b.high * 0.1, W * 0.76, b.high * 0.8);
      } else {
        spaced(x, 'PENGUIN', H * 0.0135, W * 0.325, b.y + b.high / 2, W * 0.021, look.black); spaced(x, 'CLASSICS', H * 0.0135, W * 0.69, b.y + b.high / 2, W * 0.021, look.black);
        putBird(x, look.bird, W / 2, b.y + b.high * 0.12, b.high * 0.76, W * 0.1);
      }
      const code = bars(about.isbn), words = shorten(about.blurb || '', kind === 'little' ? 260 : 620), blurb = words.length > 60 ? words : '', space = b.y - H * 0.12;
      if (blurb && kind === 'little') write(x, blurb, SERIF, H * 0.036, pad, H * 0.06, W - 2 * pad, space, { colour: look.white, lead: 1.3 });
      else if (blurb) {
        const end = write(x, about.title, SERIF, H * 0.036, pad, H * 0.06, W - 2 * pad, H * 0.12, { colour: orange, align: 'left', at: 0 });
        write(x, blurb, SERIF, H * 0.0235, pad, end + H * 0.02, W - 2 * pad, b.y - H * 0.05 - end - H * 0.02, { colour: look.white, lead: 1.35, align: 'left', at: 0 });
      } else {
        write(x, about.title, SERIF, H * 0.046, pad, H * 0.06, W - 2 * pad, space * 0.6, { colour: look.white, at: 1 });
        write(x, about.author || '', SANS, H * 0.027, pad, H * 0.06 + space * 0.66, W - 2 * pad, space * 0.3, { colour: orange, at: 0 });
      }
      const line = kind === 'little' ? 'Little Black Classics' + (number ? '\nNº ' + number : '') : 'Penguin Classics';
      write(x, line, SANS, H * 0.022, pad, H * 0.8, W * 0.36, H * 0.13, { colour: look.white, align: 'left', at: 1, lead: 1.4 });
      if (code) {
        const m = Math.max(2, Math.floor(W * 0.36 / 113)), bw = m * 113, bh = Math.round(bw * 0.62), l = Math.round(W - pad - bw), t = Math.round(H * 0.93 - bh);
        x.fillStyle = css(look.white); x.fillRect(l, t, bw, bh); x.fillStyle = '#151515';
        [...code.code].forEach((c, k) => { if (c === '1') { const long = k < 3 || k > 91 || k > 44 && k < 50; x.fillRect(l + (11 + k) * m, t + bh * 0.08, m, bh * (long ? 0.8 : 0.72)); } });
        x.font = SANS.replace('X', m * 9); x.textBaseline = 'middle'; x.textAlign = 'center';
        const y = t + bh * 0.88; x.fillText(code.digits[0], l + 6 * m, y); x.fillText(code.digits.slice(1, 7), l + 35 * m, y, 40 * m); x.fillText(code.digits.slice(7), l + 81 * m, y, 40 * m);
      }
    });
  }

  /** The start of a description, up to the end of a sentence when there is one, without Markdown. */
  function shorten(text, most) {
    const t = text.replace(/!?\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/^\s*(?:#+|>|[-*])\s+/gm, '').replace(/[*_`]{1,3}/g, '').replace(/\s+/g, ' ').trim();
    if (t.length <= most) return t;
    const cut = t.slice(0, most), end = Math.max(...['. ', '! ', '? '].map(e => cut.lastIndexOf(e)));
    return end >= most * 0.4 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + ' …';
  }

  /**
   * The sides of the book. [cover] is its front, or null; [about] = { title, author, isbn, pages, blurb, series: [] }.
   * A front that does not look like the series (an older edition) gives null, whatever the note says.
   * [thickness](kind): how thick it is as a part of its height; else it follows the number of pages.
   */
  function dress(cover, about, thickness) {
    about = Object.assign({}, about, { title: about.title.normalize('NFC'), author: (about.author || '').normalize('NFC') });   // file names from a Mac hold letters and accents apart
    const said = series(about), found = cover ? band(pixels(cover, 100, 300), 100, 300) : null;
    if (cover && !found) return null;
    const kind = cover ? (said || (found.kind === 'little' || isPenguin(about) ? found.kind : null)) : said;
    if (!kind) return null;
    let look;
    if (cover) look = read(cover, found);
    else look = { black: [30, 31, 31], white: [250, 249, 244], orange: null, strip: null, bird: null, band: kind === 'little' ? { top: 0.425, bottom: 0.527 } : { top: 0.63, bottom: 0.71 } };
    if (!look.bird) look.bird = inkOf(drawnBird(look.black, look.white), look.white, look.black);
    const number = kind === 'little' ? numberOf(about) : '';
    const pages = about.pages || (kind === 'little' ? 64 : 280);
    const thick = thickness ? thickness(kind) : kind === 'little' ? Math.max(0.026, Math.min(0.08, pages / 2100)) : Math.max(0.04, Math.min(0.26, pages / 3300));
    const front = cover || frontOf(kind, look, about, number);
    return { kind, front, spine: spineOf(kind, look, about, number, thick), back: backOf(kind, look, about, number, front.width / front.height) };
  }

  const api = { series, numberOf, isPenguin, band, bars, shorten, dress, FONTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Penguin = api;
})(this);
