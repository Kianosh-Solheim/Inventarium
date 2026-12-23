/* Inventarium — "Rett opp": a photo taken at an angle becomes a flat picture of one side of a thing.
 *
 * The person puts four handles on the corners of the side (a cover, a wrapped front, a card). From them comes the
 * transform that flattens it, and the side's true proportions: a photo at an angle makes the far edge look shorter,
 * so the height and width cannot be read straight off the picture.
 *
 * The arithmetic is plain functions (tested in web-tests/straighten.test.js); the screen is Straighten.open().
 */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ arithmetic

  /**
   * The transform from the flat picture (0..1, 0..1) to the photo, for corners [tl, tr, br, bl] as [x, y].
   * Returns [a, b, c, d, e, f, g, h]: x = (a·u + b·v + c) / (g·u + h·v + 1), and y with d, e, f.
   */
  function transform(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  }
  function apply(t, u, v) {
    const w = t[6] * u + t[7] * v + 1;
    return [(t[0] * u + t[1] * v + t[2]) / w, (t[3] * u + t[4] * v + t[5]) / w];
  }

  /**
   * Width divided by height of the real rectangle seen at the corners [q] in a photo of [W] × [H] pixels.
   *
   * With the lens's focal length known, the rectangle's sides follow from the perspective (Zhang and He, "Whiteboard
   * scanning"). The perspective gives the focal length too when both pairs of sides converge clearly; otherwise the
   * main camera of a phone is assumed, about 0.75 of the photo's long side.
   */
  function aspect(q, W, H) {
    const t = transform(q);
    // The columns of the transform, with the middle of the photo as origin: directions of the two sides.
    const cx = W / 2, cy = H / 2;
    const n2 = [t[0] - cx * t[6], t[3] - cy * t[6], t[6]];
    const n3 = [t[1] - cx * t[7], t[4] - cy * t[7], t[7]];
    const long = Math.max(W, H);
    let f = 0.75 * long;
    if (Math.abs(n2[2]) > 0.08 && Math.abs(n3[2]) > 0.08) {
      const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]);
      if (f2 > 0 && Math.sqrt(f2) > 0.5 * long && Math.sqrt(f2) < 3 * long) f = Math.sqrt(f2);
    }
    const len = n => Math.hypot(n[0] / f, n[1] / f, n[2]);
    return len(n2) / len(n3);
  }

  /** Whether the corners make a convex shape in the right order (not mirrored), so there is a side to flatten. */
  function convex(q) {
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = q[k], [bx, by] = q[(k + 1) % 4], [cx, cy] = q[(k + 2) % 4];
      if ((bx - ax) * (cy - by) - (by - ay) * (cx - bx) < 1) return false;
    }
    return true;
  }

  /** Flattens: [src] is {data, width, height} (RGBA) and [q] the corners in it. Returns RGBA of [w] × [h]. */
  function flatten(src, q, w, h) {
    const t = transform(q), S = src.data, W = src.width, H = src.height;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
      const p = apply(t, (x + 0.5) / w, (y + 0.5) / h);
      const px = Math.max(0, Math.min(W - 1.001, p[0] - 0.5)), py = Math.max(0, Math.min(H - 1.001, p[1] - 0.5));
      const ix = px | 0, iy = py | 0, fx = px - ix, fy = py - iy;
      const i = (iy * W + ix) * 4, r = ix + 1 < W ? 4 : 0, d = iy + 1 < H ? W * 4 : 0;
      for (let c = 0; c < 3; c++) {
        out[o + c] = (S[i + c] * (1 - fx) + S[i + r + c] * fx) * (1 - fy) + (S[i + d + c] * (1 - fx) + S[i + d + r + c] * fx) * fy;
      }
      out[o + 3] = 255;
    }
    return out;
  }

  const api = { transform, apply, aspect, convex, flatten };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.Straighten = api;

  // ------------------------------------------------------------------ the screen

  const LONG = 1600;   // long side of the flat picture, in pixels

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    e.append(...kids);
    return e;
  }

  /** A blob as an <img>, turned the way it was taken. */
  api.image = blob => new Promise((ok, no) => {
    const url = URL.createObjectURL(blob), im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); ok(im); };
    im.onerror = () => { URL.revokeObjectURL(url); no(new Error('Bildet kunne ikke åpnes.')); };
    im.src = url;
  });

  function render(im, q) {
    // The photo at the size where the side is about as large as the result; no larger than it is.
    const side = Math.max(...q.map((p, k) => Math.hypot(p[0] - q[(k + 1) % 4][0], p[1] - q[(k + 1) % 4][1])));
    const W = im.naturalWidth, H = im.naturalHeight, s = Math.min(1, LONG / side, 4000 / Math.max(W, H));
    const c = document.createElement('canvas'); c.width = Math.round(W * s); c.height = Math.round(H * s);
    const x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height);
    const a = Math.max(0.02, Math.min(50, aspect(q, W, H))), long = Math.max(16, Math.min(LONG, Math.round(side * s)));
    const w = Math.max(8, Math.round(a >= 1 ? long : long * a)), h = Math.max(8, Math.round(a >= 1 ? long / a : long));
    const px = flatten(x.getImageData(0, 0, c.width, c.height), q.map(p => [p[0] * s, p[1] * s]), w, h);
    c.width = w; c.height = h;
    x.putImageData(new ImageData(px, w, h), 0, 0);
    return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('Bildet ble for stort.')), 'image/jpeg', 0.88));
  }

  /**
   * Shows [blob] with four handles, and calls onDone(jpegBlob) with the flat picture. [title] says which side it is,
   * [hint] what to mind. Throws when the picture cannot be opened.
   */
  api.open = async function (blob, title, hint, onDone) {
    const im = await api.image(blob);
    const W = im.naturalWidth, H = im.naturalHeight;
    let q = [[0.12, 0.12], [0.88, 0.12], [0.88, 0.88], [0.12, 0.88]].map(([x, y]) => [x * W, y * H]);
    let turn = 0;   // quarter turns clockwise of the picture on screen

    const cv = el('canvas', { class: 'st-photo' });
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); line.setAttribute('class', 'st-line');
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon'); line.append(poly);
    const lens = el('canvas', { class: 'st-lens', width: 240, height: 240 }); lens.hidden = true;
    const names = ['øverst til venstre', 'øverst til høyre', 'nederst til høyre', 'nederst til venstre'];
    const box = el('div', { class: 'st-box' }, cv, line);
    const stage = el('div', { class: 'st-stage' }, box, lens);
    const msg = el('p', { class: 'st-msg', role: 'status' }, hint);
    const done = el('button', { class: 'btn primary', type: 'button', onclick: finish }, 'Bruk bildet');
    const ov = el('div', { class: 'overlay st', role: 'dialog', 'aria-label': 'Rett opp bildet' },
      el('div', { class: 'ob' }, el('span', {}, title), el('button', { class: 'btn small', type: 'button', onclick: () => ov.remove() }, 'Avbryt')),
      stage, msg,
      el('div', { class: 'st-bar' }, el('button', { class: 'btn', type: 'button', onclick: () => { turn = (turn + 1) % 4; q = [q[3], q[0], q[1], q[2]]; layout(); } }, 'Roter'), done));

    // Photo pixels ↔ the turned picture on screen.
    let k = 1, bw = 0, bh = 0;
    const toScreen = ([x, y]) => { const a = x * k, b = y * k; return turn === 0 ? [a, b] : turn === 1 ? [bw - b, a] : turn === 2 ? [bw - a, bh - b] : [b, bh - a]; };
    const toPhoto = (X, Y) => { const [a, b] = turn === 0 ? [X, Y] : turn === 1 ? [Y, bw - X] : turn === 2 ? [bw - X, bh - Y] : [bh - Y, X]; return [Math.max(0, Math.min(W, a / k)), Math.max(0, Math.min(H, b / k))]; };

    const handles = names.map((name, n) => {
      const b = el('button', { class: 'st-h', type: 'button', 'aria-label': 'Hjørnet ' + name });
      let off = null;
      const at = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.focus(); b.setPointerCapture(e.pointerId); const [x, y] = at(e), [hx, hy] = toScreen(q[n]); off = [hx - x, hy - y]; zoom(n, e); });
      b.addEventListener('pointermove', e => { if (!off) return; const [x, y] = at(e); q[n] = toPhoto(x + off[0], y + off[1]); place(); zoom(n, e); });
      const end = () => { off = null; lens.hidden = true; };
      b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
      // The D-pad: Enter takes hold of a corner, the arrows move it, Enter lets go.
      b.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); const on = b.classList.toggle('held'); if (on) zoom(n); else lens.hidden = true; return; }
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!d || !b.classList.contains('held')) return;
        e.preventDefault(); e.stopPropagation();
        const step = e.repeat ? 8 : 2, [x, y] = toScreen(q[n]);
        q[n] = toPhoto(x + d[0] * step, y + d[1] * step); place(); zoom(n);
      });
      b.addEventListener('blur', () => { b.classList.remove('held'); lens.hidden = true; });
      box.append(b);
      return b;
    });

    function place() {
      const s = q.map(toScreen);
      handles.forEach((b, n) => { b.style.left = s[n][0] + 'px'; b.style.top = s[n][1] + 'px'; });
      poly.setAttribute('points', s.map(p => p.join(',')).join(' '));
      const good = convex(q);
      done.disabled = !good; line.classList.toggle('bad', !good);
    }
    function layout() {
      const aw = stage.clientWidth - 40, ah = stage.clientHeight - 40;
      if (aw < 20 || ah < 20) return;
      const [pw, ph] = turn % 2 ? [H, W] : [W, H];
      k = Math.min(aw / pw, ah / ph); bw = pw * k; bh = ph * k;
      box.style.width = bw + 'px'; box.style.height = bh + 'px';
      const r = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(bw * r); cv.height = Math.round(bh * r);
      const x = cv.getContext('2d');
      x.translate(cv.width / 2, cv.height / 2); x.rotate(turn * Math.PI / 2); x.scale(k * r, k * r); x.drawImage(im, -W / 2, -H / 2);
      place();
    }
    /** The corner enlarged, in the half of the screen the finger is not in. */
    function zoom(n, e) {
      lens.hidden = false;
      const [sx, sy] = toScreen(q[n]);
      lens.classList.toggle('right', sx < bw / 2 && sy < bh / 2);
      const x = lens.getContext('2d'), z = Math.max(k * 5, 0.5);
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#15191e'; x.fillRect(0, 0, 240, 240);
      x.translate(120, 120); x.rotate(turn * Math.PI / 2); x.scale(z, z); x.drawImage(im, -q[n][0], -q[n][1]);
      x.setTransform(1, 0, 0, 1, 120, 120); x.lineWidth = 2; x.strokeStyle = '#F2C200';
      x.beginPath();
      const c = toScreen(q[n]);
      for (const o of [q[(n + 1) % 4], q[(n + 3) % 4]]) { const p = toScreen(o), l = Math.hypot(p[0] - c[0], p[1] - c[1]) || 1; x.moveTo(0, 0); x.lineTo((p[0] - c[0]) / l * 200, (p[1] - c[1]) / l * 200); }
      x.stroke();
    }
    async function finish() {
      done.disabled = true; msg.textContent = 'Retter opp …';
      await new Promise(r => setTimeout(r, 30));
      try { const b = await render(im, q); if (!ov.isConnected) return; ov.remove(); onDone(b); }
      catch (e) { msg.textContent = e.message || String(e); done.disabled = false; }
    }

    document.body.append(ov);
    new ResizeObserver(layout).observe(stage);
    layout();
    handles[0].focus({ preventScroll: true });
  };
})(typeof window !== 'undefined' ? window : globalThis);
