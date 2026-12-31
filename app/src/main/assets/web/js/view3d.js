/* Inventarium — a thing in 3D: a book or box built from photos of its sides, a gift in its wrapping that can be
 * unwrapped, the card that came with it, and 3D files (GLB, STL, OBJ) from a scanner app or a drawing program.
 *
 * View3D.open(thing): thing = { title, author, book, giver, lapp, load(slot) → Promise<Blob>, sides: {slot: true},
 *   bag: whether the wrapping is a gift bag, roll: whether it is a rounded parcel, bow: the colours of the ribbon and bow or null, photo: Promise-returning function or null, models: [{ name, load }] }. The slots are Model.SIDES.
 *
 * Nothing is stored here; proportions come from the pictures, which Straighten has made flat and true to shape.
 * Three.js is loaded the first time, like in the shelf (shelf.js).
 */
(function () {
  'use strict';
  const BASE = (document.currentScript && document.currentScript.src || '').replace(/js\/view3d\.js.*$/, '');
  let ready = null;
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = BASE + 'lib/three/' + src; s.onload = ok; s.onerror = () => no(new Error('Kunne ikke laste ' + src)); document.head.append(s); });
  function load() {
    if (!ready) {
      ready = (window.THREE ? Promise.resolve() : script('three.min.js')).then(() => window.THREE.OrbitControls ? null : script('OrbitControls.js'));
      ready.catch(() => { ready = null; });
    }
    return ready;
  }
  const LOADERS = { glb: ['GLTFLoader', 'GLTFLoader.js'], stl: ['STLLoader', 'STLLoader.js'], obj: ['OBJLoader', 'OBJLoader.js'] };

  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
    e.append(...kids);
    return e;
  }

  // ------------------------------------------------------------------ pictures

  /** A canvas with [im] on it, turned a quarter clockwise when [upright] and it lies down (a spine photographed flat). */
  function canvasOf(im, upright, max = 2048) {
    const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height, s = Math.min(1, max / Math.max(W, H));
    const lying = upright && W > H, w = Math.round(W * s), h = Math.round(H * s);
    const c = document.createElement('canvas'); c.width = lying ? h : w; c.height = lying ? w : h;
    const x = c.getContext('2d');
    if (lying) { x.translate(h, 0); x.rotate(Math.PI / 2); }
    x.drawImage(im, 0, 0, w, h);
    return c;
  }
  function blank(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
  /** The mean colour of a strip along the left edge of a picture: what the spine or paper beside it looks like. */
  function edgeColour(c) {
    const mean = w => { const s = blank(1, 1, x => x.drawImage(c, 0, 0, Math.max(1, w), c.height, 0, 0, 1, 1)); return [...s.getContext('2d').getImageData(0, 0, 1, 1).data]; };
    let col = mean(c.width * 0.06);
    if (col[3] < 128) col = mean(c.width);   // a cut-out card has nothing by its edge
    return col[3] < 128 ? [239, 233, 220] : col.slice(0, 3);
  }
  const css = c => 'rgb(' + c.join(',') + ')';
  const inkOn = c => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) > 140 ? '#1d1b19' : '#f4efe2';

  /** A plain spine for a book without a photo of it: the cover's colour, with title and author down it. */
  function plainSpine(cover, title, author, ratio) {
    const col = edgeColour(cover), h = 1400, w = Math.max(60, Math.round(h * ratio));
    return blank(w, h, x => {
      x.fillStyle = css(col); x.fillRect(0, 0, w, h);
      x.fillStyle = inkOn(col); x.textBaseline = 'middle'; x.translate(w / 2, 0); x.rotate(Math.PI / 2);
      const put = (t, font, size, from, to, align) => { let s = size; do { x.font = font.replace('X', s + 'px'); s -= 2; } while (s > 12 && x.measureText(t).width > to - from); x.textAlign = align; x.fillText(t, align === 'left' ? from : to, 0, to - from); };
      put(title, '600 X "EB Garamond",Georgia,serif', w * 0.55, h * 0.06, h * (author ? 0.64 : 0.94), 'left');
      if (author) put(author, '500 X Inter,sans-serif', w * 0.3, h * 0.68, h * 0.94, 'right');
    });
  }

  /** The colour that stands out from the paper: the most of any strong colour far from the paper's own. For cords. */
  function accent(c) {
    const n = 48, d = blank(n, n, x => x.drawImage(c, 0, 0, n, n)).getContext('2d').getImageData(0, 0, n, n).data, bins = Array.from({ length: 12 }, () => [0, 0, 0, 0]);
    const hue = (r, g, b) => { const hi = Math.max(r, g, b), lo = Math.min(r, g, b), k = hi - lo || 1; return (hi === r ? (g - b) / k + 6 : hi === g ? (b - r) / k + 2 : (r - g) / k + 4) % 6 * 2; };
    const own = edgeColour(c), ownSat = Math.max(...own) - Math.min(...own), ownHue = hue(...own);
    for (let k = 0; k < d.length; k += 4) {
      const [r, g, b] = [d[k], d[k + 1], d[k + 2]], sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (sat < 90) continue;
      const u = hue(r, g, b), far = Math.abs(u - ownHue);
      if (ownSat > 30 && Math.min(far, 12 - far) < 2) continue;
      const bin = bins[Math.round(u) % 12]; bin[0] += r * sat; bin[1] += g * sat; bin[2] += b * sat; bin[3] += sat;
    }
    const best = bins.reduce((a, b) => b[3] > a[3] ? b : a);
    return best[3] > 1200 ? best.slice(0, 3).map(v => Math.round(v / best[3] * 0.85)) : [196, 164, 120];   // else plain paper twine
  }

  /** The back of a parcel nobody photographed: the paper by the left edge of the front, repeated and mirrored, so a
      ribbon that goes round stays unbroken and what is written on the front is not repeated. */
  function paperBack(front) {
    const n = 5, part = Math.round(front.width * 0.2), w = part * n;
    return blank(w, front.height, x => { for (let k = 0; k < n; k++) { x.save(); if (k % 2) { x.translate((k + 1) * part, 0); x.scale(-1, 1); } else x.translate(k * part, 0); x.drawImage(front, 0, 0, part, front.height, 0, 0, part, front.height); x.restore(); } });
  }

  /** The inside of a card nobody photographed: the note written in the app, on the page it would be on. */
  function writtenInside(text, giver, w, h, sideways) {
    return blank(sideways ? w * 2 : w, sideways ? h : h * 2, (x, W, H) => {
      x.fillStyle = '#fbf8f0'; x.fillRect(0, 0, W, H);
      if (!text) return;
      const left = sideways ? w : 0, top = sideways ? 0 : h, pad = w * 0.12;
      let size = Math.round(w * 0.085), lines = [];
      for (; size > 12; size -= 2) {
        x.font = 'italic 500 ' + size + 'px "EB Garamond",Georgia,serif'; lines = [];
        for (const para of (text + (giver ? '\n\n' + giver : '')).split('\n')) {
          let line = '';
          for (const word of para.split(/\s+/)) { const t = line ? line + ' ' + word : word; if (line && x.measureText(t).width > w - 2 * pad) { lines.push(line); line = word; } else line = t; }
          lines.push(line);
        }
        if (lines.length * size * 1.35 < h - 2 * pad) break;
      }
      x.fillStyle = '#2e2a1e'; x.textBaseline = 'middle'; x.textAlign = 'center';
      lines.forEach((l, k) => x.fillText(l, left + w / 2, top + h / 2 + (k - (lines.length - 1) / 2) * size * 1.35, w - pad));
    });
  }

  // ------------------------------------------------------------------ shapes

  function shapes(T, renderer) {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const texture = c => { const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = aniso; return t; };
    const paint = (c, rough, more) => new T.MeshStandardMaterial(Object.assign({ map: texture(c), roughness: rough }, more));
    const plain = (col, rough, more) => new T.MeshStandardMaterial(Object.assign({ color: new T.Color(col).convertSRGBToLinear(), roughness: rough }, more));
    const shadows = o => { o.traverse(n => { if (n.isMesh) n.castShadow = n.receiveShadow = true; }); return o; };
    const box = (w, h, d, mats, x, y, z) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mats); m.position.set(x, y, z); return m; };

    /** A bound book, standing: boards, spine and a block of pages set in a little from the boards. [soft]: a paperback,
        with a thin cover cut flush with its pages. */
    function book(front, spine, back, soft) {
      const h = 1, w = front.width / front.height, t = Math.max(0.02, Math.min(0.6, spine.width / spine.height));
      const col = css(edgeColour(front)), edge = plain(col, 0.8), inner = plain('#efe9dc', 0.95);
      const b = soft ? 0.0022 : Math.min(0.014, t * 0.16), lip = soft ? 0.0012 : 0.014, g = new T.Group();
      const page = blank(64, 64, (x, W, H) => { x.fillStyle = '#efe6d0'; x.fillRect(0, 0, W, H); for (let k = 0; k < W; k += 2) { x.fillStyle = 'rgba(120,100,70,' + (0.06 + ((k * 37) % 11) / 90) + ')'; x.fillRect(k, 0, 1, H); } });
      const side = paint(page, 0.97), top = paint(blank(64, 64, x => { x.translate(0, 64); x.rotate(-Math.PI / 2); x.drawImage(page, 0, 0); }), 0.97);
      // faces: +x, -x, +y, -y, +z, -z
      g.add(box(w, h, b, [edge, edge, edge, edge, paint(front, 0.55), inner], 0, 0, t / 2 - b / 2));
      g.add(box(w, h, b, [edge, edge, edge, edge, inner, paint(back, 0.55)], 0, 0, -t / 2 + b / 2));
      g.add(box(b, h, t - 2 * b, [inner, paint(spine, 0.6), edge, edge, edge, edge], -w / 2 + b / 2, 0, 0));
      g.add(box(w - b - lip, h - 2 * lip, t - 2 * b, [side, inner, top, top, inner, inner], (b - lip) / 2, 0, 0));
      return { node: shadows(g), w, h, t };
    }

    /** A plain box with photos of its sides; the far side mirrors the near one. The depth comes from the side, else the top. */
    function block(front, spine, back, top) {
      const h = 1, w = front.width / front.height, t = Math.max(0.01, Math.min(3, spine ? spine.width / spine.height : top ? w * top.height / top.width : 0.12));
      const cap = plain(css(edgeColour(front)), 0.7), s = spine ? paint(spine, 0.6) : cap;
      return { node: shadows(box(w, h, t, [s, s, top ? paint(top, 0.6) : cap, cap, paint(front, 0.6), paint(back, 0.6)], 0, 0, 0)), w, h, t, tilt: top ? 0.55 : null };
    }

    /**
     * A sheet of paper that has been folded into [cols] × [rows]. unfold(p) opens it, p from 0 to 1: first sideways,
     * then up and down, until it hangs open with its folds still showing. [pack] is the room it takes in a parcel, on
     * the scale of the open sheet: a box a little lower than that.
     */
    function sheet(front, back, [cols, rows]) {
      const h = 1, w = front.width / front.height, pw = w / cols, ph = h / rows, n = 6, g = new T.Group(), panels = [], bend = h * 0.011;
      const face = paint(front, 0.82), rear = back ? paint(back, 0.82, { side: T.BackSide }) : plain('#eceae4', 0.9, { side: T.BackSide });
      if (rear.map) { rear.map.wrapS = T.RepeatWrapping; rear.map.repeat.x = -1; rear.map.offset.x = 1; }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const geo = new T.PlaneGeometry(1, 1, n, n), uv = geo.attributes.uv, grid = [];
        for (let k = 0; k < uv.count; k++) { const u = uv.getX(k), v = uv.getY(k); grid.push([u, v]); uv.setXY(k, (i + u) / cols, (j + v) / rows); }
        g.add(new T.Mesh(geo, face), new T.Mesh(geo, rear)); panels.push({ geo, grid, i, j });
      }
      const ease = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
      /** Along a strip folded to and fro by the angle a: [how far, how high] at panel k, part q of it. */
      const along = (k, q, size, a) => { const d = k % 2 ? q : 0, far = Math.ceil(k / 2) + (k % 2 ? 0 : q), odd = Math.floor(k / 2) + d; return [size * (far + odd * Math.cos(a)), size * (k % 2 ? q : 0) * Math.sin(a) + size * Math.floor(k / 2) * Math.sin(a)]; };
      const wave = (k, q) => (k % 2 ? 1 - q : q) - 0.5;
      let was = -1;
      function unfold(p) {
        if (p === was) return; was = p;
        const a = (1 - ease(p / 0.45)) * Math.PI, b = (1 - ease((p - 0.4) / 0.6)) * Math.PI, rest = ease((p - 0.55) / 0.45), lo = [9, 9, 9], hi = [-9, -9, -9];
        for (const s of panels) {
          const pos = s.geo.attributes.position;
          s.grid.forEach(([u, v], k) => {
            const [y, up] = along(s.j, v, ph, b), [x, out] = along(s.i, u, pw, a), layer = 0.0016 * (s.j * b + s.i * rows * a) / Math.PI;
            const soft = Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * 0.004 * (((s.i + s.j) % 2) * 2 - 1), at = [x, y, up * (s.i % 2 ? Math.cos(a) : 1) + out + layer + rest * (bend * wave(s.j, v) + bend * 1.3 * wave(s.i, u) + soft)];
            pos.setXYZ(k, ...at); at.forEach((c, d) => { lo[d] = Math.min(lo[d], c); hi[d] = Math.max(hi[d], c); });
          });
          pos.needsUpdate = true;
        }
        for (const s of panels) { s.geo.translate(...lo.map((c, d) => -(c + hi[d]) / 2)); s.geo.computeVertexNormals(); s.geo.computeBoundingSphere(); }
      }
      unfold(1);
      return { node: shadows(g), w, h, t: 0.05, unfold, pack: { w: 0, h: 0.91, t: 0.03 } };
    }

    /** A photo on card, for a gift with no pictures of its sides. */
    function print(photo) {
      const a = photo.width / photo.height, w = a > 1 ? 1 : a, h = a > 1 ? 1 / a : 1, m = 0.05, white = plain('#ffffff', 0.8), g = new T.Group();
      g.add(box(w, h, 0.012, white, 0, 0, 0));
      const p = new T.Mesh(new T.PlaneGeometry(w - m, h - m), paint(photo, 0.7)); p.position.z = 0.0065; g.add(p);
      return { node: shadows(g), w, h, t: 0.012 };
    }

    /**
     * A wrapped parcel round something of size [inner]. The paper is one sheet, hinged as paper is folded: the sides
     * on the back, half the front on each side. open(p) folds it out flat, p from 0 to 1.
     *
     * With a ribbon [bow] (a colour) it lies down with the bow on top, as such a parcel does, and stands up when it is
     * unwrapped; lie(p) is how much it lies. [tag] is the card tied to the bow.
     */
    function parcel(front, sideC, backC, endC, inner, bow, tag, wrapped) {
      if (wrapped && wrapped.paper) return paperParcel(front, sideC, backC, endC, inner, bow, tag, wrapped);
      const h = inner ? inner.h * 1.03 : 1, w = Math.max(h * front.width / front.height, inner ? inner.w * 1.02 : 0);
      const t = Math.max(sideC ? h * sideC.width / sideC.height : endC ? w * endC.height / endC.width : inner ? inner.t * 1.12 : w * 0.3, inner ? inner.t + 0.012 : 0.02);
      const face = texture(front), out = { roughness: 0.38, side: T.FrontSide }, white = plain('#f1ede4', 0.95, { side: T.BackSide });
      const paper = new T.MeshStandardMaterial(Object.assign({ map: face }, out));
      const sideM = sideC ? paint(sideC, 0.38) : paper, backM = paint(backC || paperBack(front), 0.38), endM = endC ? paint(endC, 0.38) : paper;
      const mats = [paper, sideM, backM, endM, white];
      /** One panel of [pw] × [ph] with its corner at the hinge, showing the picture from (u0, v0) to (u1, v1). */
      const panel = (pw, ph, mat, u0, v0, u1, v1) => {
        const geo = new T.PlaneGeometry(pw, ph), uv = geo.attributes.uv;
        for (let k = 0; k < 4; k++) uv.setXY(k, u0 + (u1 - u0) * uv.getX(k), v0 + (v1 - v0) * uv.getY(k));
        const g = new T.Group(); g.add(new T.Mesh(geo, mat), new T.Mesh(geo, white)); return g;
      };
      const g = new T.Group(), e = Math.min(1, t / w), ev = Math.min(1, t / h), hinge = (x, y, z) => { const n = new T.Group(); n.position.set(x, y, z); return n; };
      const back = panel(w, h, backM, 0, 0, 1, 1); back.rotation.y = Math.PI; back.position.z = -t / 2; g.add(back);
      const doors = [-1, 1].map(s => {
        // the side, hinged on the back; seen from outside its picture runs on from the front, mirrored at the fold
        const side = hinge(s * w / 2, 0, -t / 2);
        // (a lying parcel's sides are photographed with the front up, so the same picture is turned half round for the right one)
        const sp = sideC ? (bow && s > 0 ? panel(t, h, sideM, 1, 1, 0, 0) : panel(t, h, sideM, 0, 0, 1, 1)) : s < 0 ? panel(t, h, paper, e, 0, 0, 1) : panel(t, h, paper, 1, 0, 1 - e, 1);
        sp.rotation.y = s * Math.PI / 2; sp.position.z = t / 2; side.add(sp);
        const door = hinge(0, 0, t);
        const dp = panel(w / 2, h, paper, s < 0 ? 0 : 0.5, 0, s < 0 ? 0.5 : 1, 1); dp.position.x = -s * w / 4; door.add(dp);
        side.add(door); g.add(side);
        return { side, door, s };
      });
      const flaps = [-1, 1].map(s => {
        const f = hinge(0, s * h / 2, -t / 2);
        const p = endC ? (s < 0 ? panel(w, t, endM, 0, 0, 1, 1) : panel(w, t, endM, 1, 1, 0, 0)) : s > 0 ? panel(w, t, paper, 0, 1, 1, 1 - ev) : panel(w, t, paper, 0, ev, 1, 0);
        p.rotation.x = -s * Math.PI / 2; p.position.z = t / 2; f.add(p); g.add(f);
        return { f, s };
      });
      shadows(g);
      const tie = bow ? ribbon(w, h, t, bow, tag, boxBands) : null, node = tie ? new T.Group().add(g, tie.node) : g;
      const ease = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
      function open(whole) {
        // the ribbon comes off first
        const p = tie ? Math.max(0, (whole - 0.24) / 0.76) : whole;
        if (tie) tie.loosen(ease(whole / 0.26));
        const a = ease(p / 0.45), b = ease((p - 0.3) / 0.4), gone = ease((p - 0.75) / 0.25);
        doors.forEach(({ side, door, s }) => { door.rotation.y = s * a * Math.PI / 2; side.rotation.y = s * b * Math.PI / 2; });
        flaps.forEach(({ f, s }) => { f.rotation.x = -s * b * Math.PI / 2; });
        g.position.z = -gone * 0.35;
        for (const m of mats) { m.transparent = gone > 0; m.opacity = 1 - gone; m.depthWrite = gone < 0.5; }
        g.visible = gone < 1;
        g.traverse(n => { if (n.isMesh) n.castShadow = gone < 0.4; });
      }
      open(0);
      if (!tie) return { node, w, h, t, open };
      return { node, w, h, t, open, lie: p => 1 - ease((p - 0.72) / 0.28), view: { w, h: t + tie.high, t: h }, travel: { w: w + t, h: t * 1.6, t: h + t }, tilt: 0.42 };
    }

    // ---- paper that looks used: folds, dents, gloss and wear

    /** Even noise in space, -1 to 1, the same every time. */
    const spot = (x, y, z) => { let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1; };
    function noise(x, y, z) {
      const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = v => v * v * (3 - 2 * v), a = f(x - i), b = f(y - j), c = f(z - k), mix = (p, q, t) => p + (q - p) * t;
      const row = (dj, dk) => mix(spot(i, j + dj, k + dk), spot(i + 1, j + dj, k + dk), a);
      return mix(mix(row(0, 0), row(1, 0), b), mix(row(0, 1), row(1, 1), b), c);
    }
    const dice = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

    /** What a glossy thing mirrors: a dim room with a window and two lamps. Made once. */
    let around = null, bright = null;
    function room() {
      return around || (around = surroundings(0x1d1b19, [[3.4, 3, -5, 8, -5, 9, '#fff1dc'], [1.6, 6, 9, 4, 2, 3, '#dfe9ff'], [4, 1.4, 2, 6, -8, 5, '#fff6e8'], [3, 2, -7, 5, 6, 4, '#fff1dc'], [24, 24, 0, -9, 0, 0.16, '#c9b8a0']]));
    }

    /** A brighter room with tall windows, for 3D files with metal and glass: metal shows nothing but what it mirrors. */
    function studio() {
      return bright || (bright = surroundings(0x2c2824, [[2.6, 9, -6, 3, 6, 8, '#fff3e0'], [1.1, 9, 8, 2, 4, 7, '#eaf0ff'], [7, 5, 1, 9, 2, 3.2, '#fff6e8'], [5, 7, 2, 1, -9, 2, '#ffe9cc'], [2.6, 7, 1.2, 0.5, 10, 2, '#ffeacb'], [24, 24, 0, -9, 0, 0.25, '#c9b8a0']]));
    }

    /** What shiny things mirror: a room of one colour with lamps, each [width, height, x, y, z, power, colour]. */
    function surroundings(wall, lamps) {
      const sc = new T.Scene();
      sc.add(new T.Mesh(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({ color: wall, side: T.BackSide })));
      for (const [w, h, x, y, z, power, col] of lamps) { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(power), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); sc.add(m); }
      const pm = new T.PMREMGenerator(renderer), map = pm.fromScene(sc, 0.03).texture; pm.dispose();
      sc.traverse(n => { if (n.geometry) { n.geometry.dispose(); n.material.dispose(); } });
      return map;
    }

    /** The small creases of handled paper, [pw] × [ph] in size, as a normal map. */
    function creases(pw, ph, seed, amount) {
      const W = Math.max(48, Math.round(620 * pw)), H = Math.max(48, Math.round(620 * ph)), rnd = dice(seed), hs = new Float32Array(W * H), k = 1 / 620;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) hs[y * W + x] = noise(x * k * 9, y * k * 9, seed) * 2.6 + noise(x * k * 24, y * k * 24, seed + 9) * 0.8 + noise(x * k * 70, y * k * 70, seed + 17) * 0.12;
      // folds: long faint ones, and short ones that start at the edges
      const fold = (x0, y0, a, long, deep, wide) => {
        const dx = Math.cos(a), dy = Math.sin(a), x1 = x0 + dx * long, y1 = y0 + dy * long, m = wide * 5;
        for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - m)); y < Math.min(H, Math.max(y0, y1) + m); y++) for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - m)); x < Math.min(W, Math.max(x0, x1) + m); x++) {
          const along = (x - x0) * dx + (y - y0) * dy, q = along / long; if (q < 0 || q > 1) continue;
          const off = (y - y0) * dx - (x - x0) * dy + noise(along * 0.05, seed, long) * 2.5; hs[y * W + x] += deep * Math.sin(Math.PI * q) * Math.exp(-Math.abs(off) / wide);
        }
      };
      for (let n = 0; n < 9 * pw * ph; n++) fold(rnd() * W, rnd() * H, rnd() * 6.28, (0.12 + rnd() * 0.3) * 620, (rnd() - 0.5) * 3 * amount, 2.5 + rnd() * 3);
      for (let n = 0; n < 26 * (pw + ph) * amount; n++) {
        const flat = rnd() < pw / (pw + ph), far = rnd() < 0.5, x = flat ? rnd() * W : far ? W : 0, y = flat ? (far ? H : 0) : rnd() * H;
        fold(x, y, (flat ? (far ? -1 : 1) * Math.PI / 2 : far ? Math.PI : 0) + (rnd() - 0.5) * 1.5, 14 + rnd() * 60, (rnd() - 0.35) * 3, 1.4 + rnd() * 1.8);
      }
      const out = blank(W, H, (c) => {
        const im = c.createImageData(W, H), at = (x, y) => hs[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (at(x - 1, y) - at(x + 1, y)) * 0.5, b = (at(x, y + 1) - at(x, y - 1)) * 0.5, l = Math.hypot(a, b, 1), o = (y * W + x) * 4; im.data[o] = (a / l + 1) * 127.5; im.data[o + 1] = (b / l + 1) * 127.5; im.data[o + 2] = (1 / l + 1) * 127.5; im.data[o + 3] = 255; }
        c.putImageData(im, 0, 0);
      });
      const t = new T.CanvasTexture(out); t.anisotropy = aniso; return t;
    }

    /** A picture of paper [ph] high with its edges and corners worn down to the white of the paper. */
    function worn(c, ph, seed) {
      return blank(c.width, c.height, (x, W, H) => {
        x.drawImage(c, 0, 0); const u = H / ph, rnd = dice(seed), pale = a => 'rgba(' + (226 + Math.round(rnd() * 20)) + ',' + (212 + Math.round(rnd() * 20)) + ',' + (200 + Math.round(rnd() * 20)) + ',' + a + ')';
        const fleck = (px, py, r, a, long, turn) => { x.fillStyle = pale(a); x.beginPath(); const n = 9; for (let k = 0; k < n; k++) { const t = k / n * 6.283, q = r * (0.45 + rnd() * 0.8), ex = Math.cos(t) * q * long, ey = Math.sin(t) * q; x.lineTo(px + ex * Math.cos(turn) - ey * Math.sin(turn), py + ex * Math.sin(turn) + ey * Math.cos(turn)); } x.fill(); };
        // rubbed along the folds, in patches
        const edge = (long, put, turn) => { for (let d = 0; d < long; d += 0.0016 * u) { const much = noise(d / u * 11, seed, turn * 5) + 0.35 * noise(d / u * 45, seed, 3) + 0.42 * Math.pow(Math.abs(2 * d / long - 1), 10); if (much > 0 && rnd() < 0.12 + much * 1.2) { const [px, py] = put(d, Math.pow(rnd(), 1.8) * (0.005 + 0.006 * much) * u); fleck(px, py, (0.0006 + rnd() * rnd() * 0.0028) * u, 0.35 + rnd() * 0.55, 1 + rnd() * 2.2, turn); } } };
        edge(W, (d, i) => [d, i], 0); edge(W, (d, i) => [d, H - i], 0); edge(H, (d, i) => [i, d], Math.PI / 2); edge(H, (d, i) => [W - i, d], Math.PI / 2);
        // the corners, worn through
        for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
          const r = (0.008 + rnd() * 0.007) * u, sx = cx ? -1 : 1, sy = cy ? -1 : 1;
          x.fillStyle = 'rgba(60,20,16,.35)'; x.beginPath(); x.arc(cx, cy, r * 1.25, 0, 7); x.fill();
          x.fillStyle = pale(0.95); x.beginPath(); x.moveTo(cx, cy); for (let k = 0; k <= 10; k++) { const t = k / 10 * Math.PI / 2, q = r * (0.7 + rnd() * 0.6); x.lineTo(cx + sx * Math.cos(t) * q, cy + sy * Math.sin(t) * q); } x.fill();
          for (let k = 0; k < 46; k++) { const t = rnd() * 1.571, q = r * (0.9 + Math.pow(rnd(), 2) * 2.4); fleck(cx + sx * Math.cos(t) * q, cy + sy * Math.sin(t) * q, (0.0004 + rnd() * 0.0012) * u, 0.2 + rnd() * 0.5, 1 + rnd() * 2, rnd() * 3); }
        }
      });
    }

    /** The paper itself, showing the picture [c] on a piece [pw] × [ph]: matt, glossy or foil, new or worn. */
    const sheetOf = (c, pw, ph, seed, paper, more) => new T.MeshStandardMaterial(Object.assign({
      color: new T.Color(0.68, 0.68, 0.68), map: texture(paper.worn ? worn(c, ph, seed) : c), normalMap: creases(pw, ph, seed, paper.foil ? 1.6 : paper.worn ? 1 : 0.45), normalScale: new T.Vector2(0.9, 0.9),
      roughness: paper.foil ? 0.42 : paper.gloss ? 0.27 : 0.75, metalness: paper.foil ? 0.55 : 0, envMap: room(), envMapIntensity: paper.foil ? 2.2 : paper.gloss ? 0.9 : 0.3,
    }, more));

    /**
     * A parcel in paper as it is after it has been carried about: the folds are round, the sides a little uneven, the
     * paper creased. [how] = { paper: { gloss, worn }, right: a picture of the right side when it is not the same as
     * the left, top: one of the upper end when it is not the same
     * as the lower, simple: one ribbon round it with a plain bow, long: long curled ends, twine: jute twine with the
     * picture envelope under it }. With an envelope and long ends it lies askew under the ribbon. Opens as
     * [parcel] does; the folds straighten out then.
     */
    function paperParcel(front, sideC, backC, endC, inner, bow, tag, how) {
      const used = how.paper.worn;
      const h = inner ? inner.h * 1.03 : 1, w = Math.max(h * front.width / front.height, inner ? inner.w * 1.02 : 0);
      const t = Math.max(sideC ? h * sideC.width / sideC.height : endC ? w * endC.height / endC.width : inner ? inner.t * 1.12 : w * 0.3, inner ? inner.t + 0.016 : 0.02);
      const e = Math.min(1, t / w), ev = Math.min(1, t / h), cut = (c, x, y, cw, ch, flipX, flipY) => blank(Math.max(8, Math.round(cw)), Math.max(8, Math.round(ch)), (g, W, H) => { g.translate(flipX ? W : 0, flipY ? H : 0); g.scale(flipX ? -1 : 1, flipY ? -1 : 1); g.drawImage(c, x, y, cw, ch, 0, 0, W, H); });
      const FW = front.width, FH = front.height, turned = c => cut(c, 0, 0, c.width, c.height, true, true);
      // without pictures of the sides the front's own runs on round the folds, mirrored
      const left = sideC || cut(front, 0, 0, FW * e, FH, true), right = how.right || (sideC ? (bow ? turned(sideC) : sideC) : cut(front, FW * (1 - e), 0, FW * e, FH, true));
      const top = how.top || endC ? turned(how.top || endC) : cut(front, 0, 0, FW, FH * ev, false, true), bottom = endC || cut(front, 0, FH * (1 - ev), FW, FH * ev, false, true);
      const skin = (c, pw, ph, seed) => sheetOf(c, pw, ph, seed, how.paper, { morphTargets: true, morphNormals: true });
      const faceM = skin(front, w, h, 11), backM = skin(backC || paperBack(front), w, h, 23), leftM = skin(left, t, h, 37), rightM = skin(right, t, h, 41), topM = skin(top, w, t, 53), bottomM = skin(bottom, w, t, 67);
      const white = plain('#cdc8be', 0.95, { side: T.BackSide, morphTargets: true, morphNormals: true }), mats = [faceM, backM, leftM, rightM, topM, bottomM, white], sheets = [];
      const round = Math.min(0.016, t * 0.22), steps = (long, from, to) => {
        // close together at the folds, further apart between them
        const near = [0, 0.2, 0.4, 0.6, 0.8, 1, 1.5, 2.3].map(k => k * round), out = new Set(), n = Math.max(2, Math.round(long / 0.035));
        for (let k = 0; k <= n; k++) { const v = long * k / n; if ((!from || v > near[7] * 1.2) && (!to || v < long - near[7] * 1.2)) out.add(v); }
        if (from) near.forEach(v => v < long / 2 && out.add(v)); if (to) near.forEach(v => v < long / 2 && out.add(long - v)); out.add(0); out.add(long); return [...out].sort((a, b) => a - b);
      };
      /** One panel, its picture from u0 to u1; [free] is the side that is no fold: 'l' or 'r'. */
      const panel = (pw, ph, mat, u0, u1, free) => {
        const xs = steps(pw, free !== 'l', free !== 'r'), ys = steps(ph, true, true), pos = [], uv = [], index = [], n = xs.length;
        ys.forEach((y, j) => xs.forEach((x, i) => { pos.push(x - pw / 2, y - ph / 2, 0); uv.push(u0 + (u1 - u0) * x / pw, y / ph); if (i && j) { const q = j * n + i; index.push(q - n - 1, q - n, q, q - n - 1, q, q - 1); } }));
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(pos.map((v, k) => k % 3 === 2 ? 1 : 0), 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(index);
        const a = new T.Mesh(geo, mat), b = new T.Mesh(geo, white), g = new T.Group().add(a, b); sheets.push(a, b); a.userData.shape = true; return g;
      };
      const g = new T.Group(), hinge = (x, y, z) => { const n = new T.Group(); n.position.set(x, y, z); return n; };
      const back = panel(w, h, backM, 0, 1); back.rotation.y = Math.PI; back.position.z = -t / 2; g.add(back);
      const doors = [-1, 1].map(s => {
        const side = hinge(s * w / 2, 0, -t / 2), sp = panel(t, h, s < 0 ? leftM : rightM, 0, 1); sp.rotation.y = s * Math.PI / 2; sp.position.z = t / 2; side.add(sp);
        const door = hinge(0, 0, t), dp = panel(w / 2, h, faceM, s < 0 ? 0 : 0.5, s < 0 ? 0.5 : 1, s < 0 ? 'r' : 'l'); dp.position.x = -s * w / 4; door.add(dp); side.add(door); g.add(side);
        return { side, door, s };
      });
      const flaps = [-1, 1].map(s => { const f = hinge(0, s * h / 2, -t / 2), p = panel(w, t, s < 0 ? bottomM : topM, 0, 1); p.rotation.x = -s * Math.PI / 2; p.position.z = t / 2; f.add(p); g.add(f); return { f, s }; });

      // ---- how it sits round the thing while it is closed
      const V = (x, y, z) => new T.Vector3(x, y, z), clamp = (v, m) => Math.max(-m, Math.min(m, v)), dent = used ? 1 : 0.5;
      function settle(p, out) {
        const c = V(clamp(p.x, w / 2 - round), clamp(p.y, h / 2 - round), clamp(p.z, t / 2 - round)), d = p.clone().sub(c), n = d.lengthSq() > 1e-12 ? d.normalize() : V(0, 0, 1), q = c.addScaledVector(n, round);
        // near how many folds: more give at the edges, and most at the corners
        const nx = Math.exp(-(w / 2 - Math.abs(p.x)) / 0.03), ny = Math.exp(-(h / 2 - Math.abs(p.y)) / 0.03), nz = Math.exp(-(t / 2 - Math.abs(p.z)) / 0.03), corner = nx * ny * nz, edges = Math.min(1, nx * ny + ny * nz + nx * nz);
        const give = noise(p.x * 5, p.y * 5, p.z * 5 + 3) * 0.0022 + noise(p.x * 17, p.y * 17, p.z * 17 + 8) * (0.0008 + 0.0024 * edges) + noise(p.x * 60, p.y * 60, p.z * 60) * (0.0003 + 0.0012 * edges + 0.004 * corner);
        // the folded-in ends bulge a little
        const bulge = ny * 0.004 * (1 - Math.pow(2 * p.x / w, 2)) * (0.6 + 0.4 * noise(p.x * 8, 1, 4));
        q.addScaledVector(n, give * dent); q.y += Math.sign(p.y) * Math.max(0, bulge) * dent * (Math.abs(n.y) > 0.5 ? 1 : 0);
        return out ? q.addScaledVector(n, out) : q;
      }
      /** Ribbon both ways round it, lying on the paper as that lies. */
      function snug(bw, bh, bt, wide, satins) {
        const n = new T.Group(), many = satins.length, ring = (a, b, put, across, k) => {
          const pts = [], side = (p0, p1) => { for (let i = 0; i < 24; i++) { const q = i / 24, f = 0.5 - 0.5 * Math.cos(Math.PI * q); pts.push(p0.map((v, d) => v + (p1[d] - v) * f)); } };
          const c = [[-a, b], [a, b], [a, -b], [-a, -b]]; c.forEach((p, i) => side(p, c[(i + 1) % 4])); pts.push(pts[0]);
          const off = (k - (many - 1) / 2) * wide;
          n.add(strip(q => ({ p: settle(put(...pts[Math.round(q * (pts.length - 1))]).addScaledVector(across, off), 0.006 + (put === upright ? 0 : 0.0025)), a: across }), wide, pts.length - 1, satins[k]));
        }, upright = (y, z) => V(0, y, z), level = (x, z) => V(x, 0, z);
        satins.forEach((m, k) => { ring(h / 2, t / 2, upright, V(1, 0, 0), k); ring(w / 2, t / 2, level, V(0, 1, 0), k); });
        return n;
      }
      g.updateMatrixWorld(true);
      for (const m of sheets) if (m.userData.shape) {
        const P = m.geometry.attributes.position, back = m.matrixWorld.clone().invert(), move = [], lean = [], eps = 0.0012, at = (x, y) => settle(V(x, y, 0).applyMatrix4(m.matrixWorld)).applyMatrix4(back);
        for (let k = 0; k < P.count; k++) {
          const x = P.getX(k), y = P.getY(k), o = at(x, y), mx = x > 0 ? -eps : eps, my = y > 0 ? -eps : eps, nrm = at(x + mx, y).sub(o).multiplyScalar(Math.sign(mx)).cross(at(x, y + my).sub(o).multiplyScalar(Math.sign(my))).normalize();
          move.push(o.x - x, o.y - y, o.z); lean.push(nrm.x, nrm.y, nrm.z - 1);
        }
        m.geometry.morphTargetsRelative = true; m.geometry.morphAttributes.position = [new T.Float32BufferAttribute(move, 3)]; m.geometry.morphAttributes.normal = [new T.Float32BufferAttribute(lean, 3)];
      }
      sheets.forEach(m => m.updateMorphTargets());
      shadows(g);
      const tie = bow ? (how.twine ? twine(w, h, t, bow, tag, how.envelope, settle) : how.simple ? lace(w, h, t, bow, tag) : how.long ? (how.envelope ? cascade(w, h, t, bow, how.envelope, settle) : spirals(w, h, t, bow, tag, snug)) : curls(w, h, t, bow, tag, snug)) : null, node = tie ? new T.Group().add(g, tie.node) : g;
      const ease = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
      function open(whole) {
        const p = tie ? Math.max(0, (whole - 0.24) / 0.76) : whole;
        if (tie) tie.loosen(ease(whole / 0.26));
        const a = ease(p / 0.45), b = ease((p - 0.3) / 0.4), gone = ease((p - 0.75) / 0.25);
        doors.forEach(({ side, door, s }) => { door.rotation.y = s * a * Math.PI / 2; side.rotation.y = s * b * Math.PI / 2; });
        flaps.forEach(({ f, s }) => { f.rotation.x = -s * b * Math.PI / 2; });
        g.position.z = -gone * 0.35;
        for (const m of sheets) m.morphTargetInfluences[0] = 1 - b * 0.85;
        for (const m of mats) { m.transparent = gone > 0; m.opacity = 1 - gone; m.depthWrite = gone < 0.5; }
        g.visible = gone < 1;
        g.traverse(n => { if (n.isMesh) n.castShadow = gone < 0.4; });
      }
      open(0);
      if (!tie) return { node, w, h, t, open };
      return { node, w, h, t, open, lie: p => 1 - ease((p - 0.72) / 0.28), view: { w, h: t + tie.high, t: h + (tie.long || 0) }, travel: { w: w + t, h: t * 1.6, t: h + t }, tilt: how.simple ? 0.8 : 0.42 };
    }

    /** Shiny ribbon of the kind that is curled with the scissors: round the parcel, and a heap of curls where it is tied. */
    function curls(w, h, t, colours, tag, bands) {
      const list = [].concat(colours), size = Math.min(w, h), wide = size * (list.length > 1 ? 0.055 : 0.07), V = (x, y, z) => new T.Vector3(x, y, z), g = new T.Group(), rnd = dice(19);
      const satins = list.map(colour => {
        const map = texture(blank(64, 128, (x, W, H) => { x.fillStyle = colour; x.fillRect(0, 0, W, H); for (let k = 0; k < W; k++) { x.fillStyle = (rnd() < 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + rnd() * 0.05 + ')'; x.fillRect(k, 0, 1, H); } }));
        map.wrapS = map.wrapT = T.RepeatWrapping;
        return new T.MeshStandardMaterial({ map, roughness: 0.24, metalness: 0.3, side: T.DoubleSide, envMap: room(), envMapIntensity: 2.1 });
      }), mats = [...satins];
      g.add(bands(w, h, t, wide, satins));
      const knot = new T.Group(), many = list.length > 1 ? 24 : 22, away = Math.atan2(-h * 0.29, -w * 0.12), up = V(0, 0, 1); knot.position.z = t / 2 + 0.008; g.add(knot);
      for (let k = 0; k < many; k++) {
        // each length runs out from the knot and rolls up: the outer ones on the paper, the inner ones on top of those
        const low = k < many * 0.6, n = low ? Math.ceil(many * 0.6) : many - Math.ceil(many * 0.6), a = ((k % n) / n + (low ? 0 : 0.5 / n)) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
        if (tag && low && Math.cos(a - away) > 0.75) continue;   // that is where the card hangs
        const out = V(Math.cos(a), Math.sin(a), 0), side = V(-Math.sin(a), Math.cos(a), 0), r = size * (low ? 0.062 + rnd() * 0.028 : 0.07 + rnd() * 0.03), turns = 1.6 + rnd() * 1.5, hand = rnd() < 0.5 ? -1 : 1;
        const reach = size * (low ? 0.17 + rnd() * 0.1 : 0.05 + rnd() * 0.05), base = low ? 0 : size * 0.1, lean = (rnd() - 0.5) * 1.1, tip = (rnd() - 0.5) * 0.5;
        // the curl's own middle line lies across the way out, so it is seen as rings from the side
        const line = side.clone().multiplyScalar(Math.cos(lean)).addScaledVector(out, Math.sin(lean)).multiplyScalar(hand).addScaledVector(up, tip).normalize(), front = up.clone().cross(line).normalize(), top = line.clone().cross(front);
        const start = 0.22, long = wide * (0.22 + rnd() * 0.4);
        knot.add(strip(q => {
          const c = Math.max(0, (q - start) / (1 - start)), s = Math.min(1, q / start), f = -Math.PI / 2 + c * turns * Math.PI * 2, big = r * (1.12 - 0.5 * c);
          const mid = out.clone().multiplyScalar(reach).addScaledVector(up, base + r * 1.02).addScaledVector(line, long * turns * (c - 0.4)).addScaledVector(out, r * 0.5 * Math.sin(c * 5 + k));
          const ring = mid.addScaledVector(front, Math.cos(f) * big).addScaledVector(top, Math.sin(f) * big), arc = V(0, 0, size * 0.02 + Math.sin(Math.PI * s) * size * 0.03);
          const p = s < 1 ? arc.lerp(ring, s * s * (3 - 2 * s)) : ring; p.z = Math.max(p.z, 0.003);
          return { p, a: side.clone().multiplyScalar(hand).lerp(line, s).normalize().multiplyScalar(s < 1 ? 0.45 + 0.55 * s : 1) };
        }, wide * (0.7 + rnd() * 0.35), 72, satins[k % satins.length]));
      }
      if (tag) {
        const a = tag.width / tag.height, th = size * 0.62 / Math.max(1, a), label = flat(tag, null, th * a, th);
        label.position.set(-w * 0.12, -h * 0.29, size * 0.13); label.rotation.set(0.24, 0.1, 0.04); knot.add(label); mats.push(...label.mats);
      }
      shadows(g);
      function loosen(p) {
        g.visible = p < 1; g.position.z = p * size * 0.5; g.scale.setScalar(1 + p * 0.12);
        for (const m of mats) { m.transparent = p > 0; m.opacity = 1 - p; m.depthWrite = p < 0.5; }
        g.traverse(n => { if (n.isMesh) n.castShadow = p < 0.4; });
      }
      return { node: g, loosen, high: size * 0.28 };
    }

    /** One satin ribbon round a parcel, tied by hand: a knot to the left, one loop standing up and the ends lying loose. */
    /** Ribbon both ways and long ends drawn over a blade: loose spirals that lie along the paper, one of them through the hole of the card. */
    function spirals(w, h, t, colours, tag, bands) {
      const V = (x, y, z) => new T.Vector3(x, y, z), g = new T.Group(), size = Math.min(w, h), wide = size * 0.064, rnd = dice(31), up = V(0, 0, 1), knot = new T.Group();
      const satins = satinsOf(colours, rnd, { roughness: 0.27, metalness: 0.25, envMapIntensity: 1.8 }), mats = [...satins], satin = k => satins[k % satins.length];
      g.add(bands(w, h, t, wide, satins)); knot.position.z = t / 2 + 0.006; g.add(knot);
      /** A spiral round the line through [pts] = [x, y, height] in parts of the size, [turns] of it, [r] wide: tight at the knot, open at the end. */
      const curl = (pts, turns, r, k, from) => knot.add(spiral(new T.CatmullRomCurve3(pts.map(p => V(p[0] * size, p[1] * size, p[2] * size)), false, 'centripetal'), turns, r * size, wide, k, from, satin(k), () => 0.004));
      const far = Math.min(1.05, w / size * 0.52);
      curl([[0, 0, 0.012], [0.12, 0.08, 0.02], [0.27, -0.03, 0.012], [0.42, 0.03, 0.012], [far * 0.66, 0.1, 0.012], [far * 0.86, 0.06, 0.012], [far, 0, 0.012]], 3.9, 0.07, 0, 0.6);
      curl([[0, 0, 0.014], [-0.07, 0.11, 0.045], [-0.2, 0.2, 0.05], [-0.36, 0.18, 0.02], [-0.5, 0.25, 0.012], [-0.6, 0.38, 0.012]], 2.9, 0.066, 1, 2.2);
      // the knot: a short piece drawn tight across
      knot.add(strip(q => { const a = (q * 1.3 - 0.15) * Math.PI; return { p: V(-Math.cos(a) * wide * 0.42, -Math.cos(a) * wide * 0.2, 0.002 + Math.sin(a) * wide * 0.42), a: V(-0.4, 1, 0).normalize().multiplyScalar(0.7) }; }, wide, 20, satin(0)));
      if (tag) {
        const a = tag.width / tag.height, th = size * 0.6 / Math.max(1, a), label = flat(tag, null, th * a, th), turn = -0.3, at = V(-0.19 * size, -0.1 * size, size * 0.028), low = th * 0.385;
        label.position.set(at.x + Math.sin(turn) * low, at.y - Math.cos(turn) * low, at.z - size * 0.006); label.rotation.set(0.03, 0.02, turn); knot.add(label); mats.push(...label.mats);
        // the loop that holds it: from the knot over the card's edge, down through the hole and back
        const run = (pts, k) => { const line = new T.CatmullRomCurve3(pts.map(p => V(p[0] * size, p[1] * size, p[2] * size)), false, 'centripetal'); knot.add(strip(q => { const d = line.getTangent(q); let s = V(-d.y, d.x, 0); if (s.lengthSq() < 0.03) s = V(1, 0.3, 0); return { p: line.getPoint(q), a: s.normalize().multiplyScalar(0.62 + 0.38 * Math.sin(Math.PI * q)) }; }, wide, 44, satin(k))); };
        run([[0, 0, 0.02], [-0.06, 0.09, 0.07], [-0.15, 0.13, 0.095], [-0.215, 0.07, 0.085], [-0.205, -0.03, 0.06], [-0.19, -0.095, 0.034], [-0.187, -0.115, 0.012]], 1);
        run([[0, 0, 0.012], [-0.07, -0.025, 0.014], [-0.14, -0.07, 0.01], [-0.185, -0.105, 0.008]], 0);
      }
      shadows(g);
      function loosen(p) {
        g.visible = p < 1; g.position.z = p * size * 0.5; g.scale.setScalar(1 + p * 0.12);
        for (const m of mats) { m.transparent = p > 0; m.opacity = 1 - p; m.depthWrite = p < 0.5; }
        g.traverse(n => { if (n.isMesh) n.castShadow = p < 0.4; });
      }
      return { node: g, loosen, high: size * 0.16 };
    }

    function lace(w, h, t, colours, tag) {
      const V = (x, y, z) => new T.Vector3(x, y, z), g = new T.Group(), wide = Math.min(0.046 * h, w * 0.08), z = t / 2, rnd = dice(5), e = 0.0025;
      const satins = [].concat(colours).map(colour => {
        // threads along it, and a selvedge at each side
        const map = texture(blank(128, 256, (x, W, H) => { x.fillStyle = colour; x.fillRect(0, 0, W, H); for (let k = 0; k < W; k++) { x.fillStyle = (rnd() < 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + rnd() * 0.07 + ')'; x.fillRect(k, 0, 1, H); } x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(0, 0, 4, H); x.fillRect(W - 4, 0, 4, H); }));
        map.wrapS = map.wrapT = T.RepeatWrapping;
        return new T.MeshStandardMaterial({ map, roughness: 0.3, metalness: 0.42, side: T.DoubleSide, envMap: room(), envMapIntensity: 1.7 });
      }), mats = [...satins], satin = k => satins[k % satins.length];
      /** A length of it through [pts] = [x, y, height over the paper, turn of its width, width]. The width lies across the way it runs, tipped by the turn. */
      const run = (pts, k, cut) => {
        const line = new T.CatmullRomCurve3(pts.map(p => V(p[0], p[1], p[2])), false, 'centripetal'), n = pts.length - 1;
        const m = strip(q => {
          const u = q * n, i = Math.min(n - 1, Math.floor(u)), f = u - i, s = f * f * (3 - 2 * f), p = line.getPoint(q), d = line.getTangent(q), tip = pts[i][3] + (pts[i + 1][3] - pts[i][3]) * s, big = pts[i][4] + (pts[i + 1][4] - pts[i][4]) * s;
          let a = V(-d.y, d.x, 0); if (a.lengthSq() < 0.02) a = V(-1, 0, 0); a.normalize(); a = a.applyAxisAngle(d, tip);
          return { p, a: a.multiplyScalar(big) };
        }, wide, Math.max(24, n * 14), satin(k));
        // the end is cut on the skew
        if (cut) { const P = m.geometry.attributes.position, L = P.count - 2, d = line.getTangent(1).multiplyScalar(wide * 0.9 * cut); P.setXYZ(L, P.getX(L) + d.x, P.getY(L) + d.y, P.getZ(L) + d.z); m.geometry.computeVertexNormals(); }
        g.add(m); return m;
      };
      const kx = -w * 0.14, ky = -h * 0.04, up = z + e, W2 = w / 2 + e * 2.4, y0 = -h * 0.006;
      // round it: under the parcel and up both sides, a little slack over the front
      run([[kx, ky, up + 0.022, 0, 0.45], [kx - w * 0.09, ky + h * 0.014, up + 0.006, 0, 0.9], [-w * 0.36, y0 - h * 0.006, up, 0, 1], [-W2 + 0.012, y0, up + 0.003, 0, 1]], 0);
      run([[kx, ky, up + 0.022, 0.2, 0.45], [kx + w * 0.1, ky + h * 0.024, up + 0.02, 0.12, 0.9], [w * 0.16, y0 + h * 0.012, up + 0.026, 0.1, 1], [w * 0.38, y0 + h * 0.012, up + 0.013, 0.04, 1], [W2 - 0.012, y0, up + 0.003, 0, 1]], 0);
      const wrap = [], r = 0.012; for (const s of [-1, 1]) { const c = []; for (let k = 0; k <= 6; k++) { const a = k / 6 * Math.PI / 2; c.push(V(s * (W2 - r + Math.sin(a) * r), y0, up + 0.003 - r + Math.cos(a) * r)); } for (let k = 0; k <= 6; k++) { const a = k / 6 * Math.PI / 2; c.push(V(s * (W2 - r + Math.cos(a) * r), y0, -up + r - Math.sin(a) * r)); } c.push(V(0, y0, -up)); wrap.push(c); }
      wrap.forEach(c => { const m = strip(q => ({ p: c[Math.round(q * (c.length - 1))], a: V(0, 1, 0) }), wide, c.length - 1, satin(0)); g.add(m); });
      // the second turn, lying over the first on the right
      run([[kx, ky, up + 0.026, -0.3, 0.4], [kx + w * 0.07, ky + h * 0.018, up + 0.024, -0.2, 0.7], [w * 0.12, y0 + h * 0.002, up + 0.034, 0.05, 1], [w * 0.36, y0 + h * 0.006, up + 0.02, 0.05, 1], [w * 0.49, y0 + h * 0.001, up + 0.007, 0, 1]], 1);
      // the loop: up, over and down again
      run([[kx, ky, up + 0.026, 0.3, 0.4], [kx - w * 0.02, ky + h * 0.05, up + 0.04, 0.35, 0.8], [kx - w * 0.055, ky + h * 0.12, up + 0.068, 0.2, 1], [kx - w * 0.06, ky + h * 0.178, up + 0.082, -0.1, 1.05], [kx - w * 0.028, ky + h * 0.196, up + 0.062, -0.5, 1.05], [kx - w * 0.004, ky + h * 0.158, up + 0.04, -0.35, 1], [kx - w * 0.004, ky + h * 0.08, up + 0.032, -0.2, 0.95], [kx, ky + h * 0.01, up + 0.03, 0, 0.45]], 1);
      // the ends: two down to the right, two out to the left
      run([[kx, ky, up + 0.028, 0.2, 0.45], [kx + w * 0.045, ky - h * 0.05, up + 0.034, 0.45, 0.85], [kx + w * 0.12, ky - h * 0.115, up + 0.03, 0.3, 1], [kx + w * 0.215, ky - h * 0.182, up + 0.022, 0.12, 1]], 2, 0.7);
      run([[kx, ky, up + 0.02, -0.2, 0.45], [kx + w * 0.02, ky - h * 0.05, up + 0.018, -0.5, 0.8], [kx + w * 0.075, ky - h * 0.14, up + 0.014, -0.35, 1], [kx + w * 0.16, ky - h * 0.218, up + 0.008, -0.1, 1]], 0, 1);
      run([[kx, ky, up + 0.03, -0.1, 0.4], [kx - w * 0.08, ky + h * 0.03, up + 0.032, 0.35, 0.75], [kx - w * 0.19, ky + h * 0.052, up + 0.03, 0.5, 0.8], [kx - w * 0.3, ky + h * 0.072, up + 0.024, 0.55, 0.75]], 1, 1.2);
      run([[kx, ky, up + 0.026, 0.1, 0.4], [kx - w * 0.09, ky + h * 0.018, up + 0.022, -0.3, 0.8], [kx - w * 0.17, ky + h * 0.014, up + 0.026, -0.3, 0.85], [kx - w * 0.27, ky + h * 0.008, up + 0.022, -0.15, 0.85]], 2, 0.8);
      // the knot: a short piece drawn tight across
      const tight = strip(q => { const a = (q * 1.35 - 0.18) * Math.PI; return { p: V(kx - Math.cos(a) * wide * 0.36, ky + wide * 0.1 - Math.cos(a) * wide * 0.12, up + 0.018 + Math.sin(a) * wide * 0.44), a: V(-0.35, 1, 0).normalize().multiplyScalar(0.72 + 0.12 * Math.sin(q * 9)) }; }, wide, 24, satin(0)); g.add(tight);
      if (tag) { const a = tag.width / tag.height, th = Math.min(w, h) * 0.5 / Math.max(1, a), label = flat(tag, null, th * a, th); label.position.set(kx + w * 0.1, ky - h * 0.2, up + 0.05); label.rotation.set(0.12, 0.06, 0.05); g.add(label); mats.push(...label.mats); }
      shadows(g);
      function loosen(p) {
        g.visible = p < 1; g.position.z = p * w * 0.4; g.scale.setScalar(1 + p * 0.1);
        for (const m of mats) { m.transparent = p > 0; m.opacity = 1 - p; m.depthWrite = p < 0.5; }
        g.traverse(n => { if (n.isMesh) n.castShadow = p < 0.4; });
      }
      return { node: g, loosen, high: 0.1 };
    }

    /**
     * A curl of ribbon round [line]: a spiral of [turns] turns, [r] wide, tight where it starts and open at the end.
     * [low] is how far down it may lie at a point.
     */
    function spiral(line, turns, r, wide, k, from, mat, low) {
      const up = new T.Vector3(0, 0, 1);
      return strip(q => {
        const d = line.getTangent(q), side = up.clone().cross(d).normalize(), high = d.clone().cross(side).normalize(), f = from + q * turns * Math.PI * 2, open = Math.min(1, q * 5), big = r * open * (0.85 + 0.3 * Math.sin(q * 9 + k));
        const ray = side.clone().multiplyScalar(Math.cos(f)).addScaledVector(high, Math.sin(f)), p = line.getPoint(q).addScaledVector(up, big * 1.02).addScaledVector(ray, big); p.z = Math.max(p.z, low(p));
        // its width lies along the spiral's own middle, leaning a little the way it runs
        const a = d.clone().multiplyScalar(0.93).addScaledVector(d.clone().cross(ray), -0.37).normalize();
        return { p, a: a.lerp(side, 1 - open).normalize().multiplyScalar(0.5 + 0.5 * open) };
      }, wide, Math.round(turns * 30) + 20, mat);
    }

    /** Ribbon material in each of the colours, with fine threads along it. */
    function satinsOf(colours, rnd, look) {
      return [].concat(colours).map(colour => {
        const map = texture(blank(64, 128, (x, W, H) => { x.fillStyle = colour; x.fillRect(0, 0, W, H); for (let k = 0; k < W; k++) { x.fillStyle = (rnd() < 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + rnd() * 0.05 + ')'; x.fillRect(k, 0, 1, H); } }));
        map.wrapS = map.wrapT = T.RepeatWrapping;
        return new T.MeshStandardMaterial(Object.assign({ map, side: T.DoubleSide, envMap: room() }, look));
      });
    }

    /**
     * Ribbon both ways, crossing right of the middle, with an [envelope] lying askew under it to the left and a heap of
     * long curls that run out to the right and hang over the edges.
     */
    function cascade(w, h, t, colours, envelope, settle) {
      const V = (x, y, z) => new T.Vector3(x, y, z), g = new T.Group(), rnd = dice(57), size = Math.min(w, h), wide = size * 0.075, z = t / 2, kx = 0.07 * w, ky = 0.08 * h;
      const satins = satinsOf(colours, rnd, { roughness: 0.27, metalness: 0.15, envMapIntensity: 0.9 }), satin = k => satins[k % satins.length];
      const a = envelope.width / envelope.height, side = 0.46 * Math.max(w, h), ew = a > 1 ? side : side * a, eh = ew / a, thick = 0.006, turn = 0.4, ex = kx - ew * 0.41, ey = ky - eh * 0.2;
      const face = paint(envelope, 0.88), rest = plain(css(edgeColour(envelope)), 0.9), mats = [...satins, face, rest];
      // it lies flat under the lamp, where white paper would lose what is written on it
      face.color.setScalar(0.74); rest.color.multiplyScalar(0.74);
      const slip = box(ew, eh, thick, [rest, rest, rest, rest, face, rest], ex, ey, z + 0.004 + thick / 2); slip.rotation.z = turn; slip.userData.envelope = true; g.add(slip);
      /** How high things lie at a point of the front: on the envelope, or running down to the paper beside it. */
      const over = (x, y) => {
        const dx = x - ex, dy = y - ey, u = Math.abs(dx * Math.cos(turn) + dy * Math.sin(turn)) - ew / 2, v = Math.abs(dy * Math.cos(turn) - dx * Math.sin(turn)) - eh / 2, off = Math.max(u, v, 0);
        return z + (0.006 + thick) * Math.max(0, 1 - off / 0.05);
      };
      const ring = (A, B, put, across, lift, k) => {
        const pts = [], c = [[-A, B], [A, B], [A, -B], [-A, -B]];
        c.forEach((p, i) => { const e = c[(i + 1) % 4]; for (let n = 0; n < 40; n++) { const f = 0.5 - 0.5 * Math.cos(Math.PI * n / 40); pts.push(p.map((v, d) => v + (e[d] - v) * f)); } }); pts.push(pts[0]);
        g.add(strip(q => { const n = Math.round(q * (pts.length - 1)), p = settle(put(...pts[n]), 0.003 + lift); if (n <= 40) p.z = Math.max(p.z, over(p.x, p.y) + 0.002 + lift); return { p, a: across }; }, wide, pts.length - 1, satin(k)));
      };
      ring(w / 2, t / 2, (x, zz) => V(x, ky, zz), V(0, 1, 0), 0, 0); ring(h / 2, t / 2, (y, zz) => V(kx, y, zz), V(1, 0, 0), 0.002, 1);
      const knot = new T.Group(), run = Math.min(1, (w / 2 - kx) / (1.75 * size)), top = z + 0.008; knot.position.set(kx, ky, top); g.add(knot);
      // on the parcel they lie on it, past its edges they hang
      const low = p => Math.abs(p.x + kx) < w / 2 && Math.abs(p.y + ky) < h / 2 ? over(p.x + kx, p.y + ky) - top + 0.004 : -t * 0.9;
      const curl = (pts, turns, r, k, from) => knot.add(spiral(new T.CatmullRomCurve3(pts.map(p => V(p[0] * size * run, p[1] * size, p[2] * size)), false, 'centripetal'), turns, r * size, wide * 1.2, k, from, satin(k), low));
      curl([[0, 0, 0.02], [0.22, 0.02, 0.05], [0.55, 0.03, 0.03], [0.9, -0.08, 0.02], [1.25, -0.02, 0.02], [1.58, -0.12, 0.02]], 4.4, 0.075, 0, 0.6);
      curl([[0, 0, 0.03], [0.05, 0.22, 0.05], [0.28, 0.33, 0.02], [0.62, 0.36, 0.02], [0.98, 0.34, 0.02], [1.34, 0.26, 0.02], [1.6, 0.2, 0.03]], 4.8, 0.07, 1, 2.1);
      curl([[0, 0, 0.04], [0.3, 0.1, 0.1], [0.62, 0.06, 0.08], [0.88, -0.14, 0.03], [0.96, -0.36, 0.02], [1.02, -0.56, 0], [1.16, -0.7, -0.1]], 3.9, 0.07, 2, 1.2);
      curl([[0, 0, 0.05], [0.4, 0.17, 0.11], [0.95, 0.15, 0.1], [1.42, 0.14, 0.09], [1.72, 0.02, 0.05], [1.86, -0.22, -0.06], [1.95, -0.5, -0.16]], 5.2, 0.072, 3, 3.3);
      curl([[0, 0, 0.03], [0.02, 0.24, 0.06], [0.12, 0.44, 0.06], [0.34, 0.54, 0.03], [0.62, 0.6, -0.02], [0.9, 0.52, 0.02]], 3.4, 0.078, 4, 0.2);
      curl([[0, 0, 0.03], [-0.08, 0.1, 0.05], [-0.2, 0.17, 0.04], [-0.26, 0.05, 0.03], [-0.24, -0.08, 0.02]], 2.1, 0.095, 5, 1.7);
      curl([[0, 0, 0.03], [-0.05, -0.12, 0.05], [-0.16, -0.26, 0.03], [-0.32, -0.32, 0.02]], 1.7, 0.09, 6, 2.6);
      curl([[0, 0, 0.03], [0.09, -0.12, 0.06], [0.2, -0.26, 0.03], [0.1, -0.38, 0.02]], 1.8, 0.095, 7, 0.9);
      curl([[0, 0, 0.06], [0.16, 0.08, 0.13], [0.42, 0.24, 0.1], [0.72, 0.2, 0.09], [1.06, 0.05, 0.07], [1.36, 0.18, 0.05]], 3.8, 0.082, 8, 4.1);
      curl([[0, 0, 0.07], [0.02, 0.05, 0.12], [0.13, 0.02, 0.15], [0.22, -0.08, 0.1]], 1.5, 0.085, 9, 5);
      shadows(g);
      function loosen(p) {
        g.visible = p < 1; g.position.z = p * size * 0.6; g.scale.setScalar(1 + p * 0.1);
        for (const m of mats) { m.transparent = p > 0; m.opacity = 1 - p; m.depthWrite = p < 0.5; }
        g.traverse(n => { if (n.isMesh) n.castShadow = p < 0.4; });
      }
      return { node: g, loosen, high: size * 0.26, long: h * 0.5 };
    }

    /**
     * Jute twine both ways round a parcel, crossing above the middle, tied with one long loop that stands out over the
     * edge, a small one below and an end to the left. An [envelope] is tucked under it, turned a little; without one the
     * card [tag] lies there.
     */
    function twine(w, h, t, colours, tag, envelope, settle) {
      const V = (x, y, z) => new T.Vector3(x, y, z), g = new T.Group(), rnd = dice(43), r = Math.min(0.0135 * w, 0.011 * h), z = t / 2, mats = [], hairs = [], slip = envelope || tag;
      const cords = [].concat(colours).map(colour => {
        // fibres along each strand, light and dark
        const map = texture(blank(64, 256, (x, W, H) => { x.fillStyle = colour; x.fillRect(0, 0, W, H); for (let k = 0; k < 900; k++) { x.fillStyle = (rnd() < 0.55 ? 'rgba(255,236,196,' : 'rgba(58,34,10,') + rnd() * 0.34 + ')'; x.fillRect(rnd() * W, rnd() * H, 1 + rnd(), 14 + rnd() * 60); } }));
        map.wrapS = map.wrapT = T.RepeatWrapping; const m = new T.MeshStandardMaterial({ map, roughness: 0.82 }); mats.push(m); return m;
      });
      /** A length of it along [line]: three strands laid round each other, with loose fibres. */
      const cord = (line, long, k, closed) => {
        const turns = long / (r * 7.5), steps = Math.round(long / (r * 1.1)), frames = line.computeFrenetFrames(steps, closed);
        for (let s = 0; s < 3; s++) {
          const pts = [];
          for (let i = 0; i <= steps; i++) { const a = i / steps * turns * Math.PI * 2 + s * 2.0944; pts.push(line.getPointAt(i / steps).addScaledVector(frames.normals[i], Math.cos(a) * r * 0.52).addScaledVector(frames.binormals[i], Math.sin(a) * r * 0.52)); }
          const geo = new T.TubeGeometry(new T.CatmullRomCurve3(pts), steps * 2, r * 0.56, 6), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i) * long / (r * 30));
          g.add(new T.Mesh(geo, cords[k % cords.length]));
        }
        for (let i = 0; i < long / r * 0.55; i++) {
          const q = Math.floor(rnd() * steps), a = rnd() * 6.283, out = frames.normals[q].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[q], Math.sin(a)), p = line.getPointAt(q / steps).addScaledVector(out, r * 0.7), way = frames.tangents[q].clone().multiplyScalar(rnd() * 2.4 - 1.2).add(out).normalize(), far = r * (1 + rnd() * rnd() * 7);
          const mid = p.clone().addScaledVector(way, far * 0.5), end = mid.clone().addScaledVector(way.add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize(), far * 0.5);
          for (const v of [p, mid, mid, end]) { if (Math.abs(v.x) < w / 2 && Math.abs(v.y) < h / 2 && Math.abs(v.z) < z) v.z = z + 0.002; hairs.push(v.x, v.y, v.z); }
        }
      };
      const kx = -0.015 * w, ky = h * 0.262, thick = slip ? h * 0.006 : 0;
      if (slip) {
        const a = slip.width / slip.height, side = envelope ? 0.94 * w : 0.5 * w, ew = a > 1 ? side : side * a, eh = ew / a, turn = envelope ? 0.57 : 0.1, face = paint(slip, 0.88), rest = plain(css(edgeColour(slip)), 0.9);
        const m = box(ew, eh, thick, [rest, rest, rest, rest, face, rest], kx + 0.085 * w, ky - 0.275 * w, z + thick / 2 + h * 0.004); m.rotation.z = turn; m.userData.envelope = !!envelope; g.add(m); mats.push(face, rest);
      }
      const over = z + thick + h * 0.004 + r;
      /** Once round: over the front through the knot, and straight behind. [a] and [b] are where it goes over the edges. */
      const round = (a, b, k) => {
        const pts = [], far = (p, q, n, d) => { for (let i = 0; i < n; i++) { const f = 0.5 - 0.5 * Math.cos(Math.PI * i / n), v = p.clone().lerp(q, f); pts.push(settle(v, r * 1.05 + (d || 0))); } };
        const A = V(a.x, a.y, z), B = V(b.x, b.y, z), A2 = V(a.x, a.y, -z), B2 = V(b.x, b.y, -z), K = V(kx, ky, over);
        const lift = (from, to) => { for (let i = 1; i < 12; i++) { const f = i / 12, p = from.clone().lerp(to, f), e = slip ? Math.min(1, Math.min(f, 1) * 5) : 0; const q = f < 1 ? settle(V(p.x, p.y, z), r * 1.05) : p; q.z = Math.max(q.z, z + r + (over - z - r) * e); pts.push(q); } };
        pts.push(settle(A, r * 1.05)); lift(A, K); pts.push(K); const back = []; { const keep = pts.splice(0); lift(B, K); back.push(...pts.splice(0).reverse()); pts.push(...keep, ...back); }
        far(B, B2, 8); far(B2, A2, 22, k * r * 1.6); far(A2, A, 8);
        const line = new T.CatmullRomCurve3(pts, true, 'centripetal'); line.arcLengthDivisions = 600; cord(line, line.getLength(), k, true);
      };
      round(V(0, h / 2, 0), V(0.155 * w, -h / 2, 0), 0);
      round(V(-w / 2, ky - 0.01 * w, 0), V(w / 2, ky + 0.012 * w, 0), 1);
      /** Through [pts] = [x, y, height] from the knot, in parts of the width. */
      const run = (pts, k) => { const line = new T.CatmullRomCurve3(pts.map(p => V(kx + p[0] * w, ky + p[1] * w, over + p[2] * w)), false, 'centripetal'); cord(line, line.getLength(), k, false); };
      run([[0, 0, 0.012], [0.07, 0.14, 0.05], [0.118, 0.33, 0.07], [0.098, 0.52, 0.066], [0.1, 0.67, 0.052], [0.16, 0.745, 0.044], [0.255, 0.74, 0.042], [0.315, 0.66, 0.046], [0.3, 0.54, 0.056], [0.215, 0.39, 0.092], [0.14, 0.2, 0.074], [0.03, 0.02, 0.022]], 0);
      run([[0, 0, 0.014], [-0.018, -0.1, 0.03], [0.015, -0.22, 0.03], [0.1, -0.265, 0.034], [0.2, -0.29, 0.02], [0.292, -0.38, 0.008], [0.272, -0.48, 0.004], [0.19, -0.51, 0.004], [0.112, -0.44, 0.012], [0.055, -0.27, 0.05], [0.014, -0.04, 0.026]], 1);
      run([[0, 0, 0.016], [-0.075, -0.075, 0.026], [-0.2, -0.088, 0.02], [-0.35, -0.062, 0.022], [-0.49, -0.066, 0.03], [-0.66, -0.082, 0.038], [-0.7, -0.08, 0.04]], 0);
      // the knot: two turns drawn tight across all of it
      run([[-0.034, -0.03, 0.004], [-0.03, 0.004, 0.04], [0.004, 0.026, 0.052], [0.036, 0.024, 0.034], [0.04, 0.004, 0.004], [0.012, -0.03, 0.03], [-0.018, -0.034, 0.044], [-0.04, -0.014, 0.024], [-0.03, 0.018, 0.006]], 1);
      const fuzz = new T.BufferGeometry(); fuzz.setAttribute('position', new T.Float32BufferAttribute(hairs, 3));
      const thread = new T.LineBasicMaterial({ color: new T.Color([].concat(colours)[0]).convertSRGBToLinear().multiplyScalar(0.8), transparent: true, opacity: 0.55 });
      shadows(g); const lint = new T.LineSegments(fuzz, thread); g.add(lint);
      function loosen(p) {
        g.visible = p < 1; g.position.z = p * w * 0.4; g.scale.setScalar(1 + p * 0.1);
        for (const m of mats) { m.transparent = p > 0; m.opacity = 1 - p; m.depthWrite = p < 0.5; }
        thread.opacity = 0.55 * (1 - p);
        g.traverse(n => { if (n.isMesh) n.castShadow = p < 0.4; });
      }
      return { node: g, loosen, high: 0.1, long: h * 0.3 };
    }

    /** A strip of ribbon [wide] across along a path: at(q) gives the middle and the direction across, q from 0 to 1. */
    function strip(at, wide, steps, mat) {
      const pos = [], uv = [], index = [];
      for (let k = 0; k <= steps; k++) {
        const { p, a } = at(k / steps);
        for (const s of [-0.5, 0.5]) { pos.push(p.x + a.x * wide * s, p.y + a.y * wide * s, p.z + a.z * wide * s); uv.push(s + 0.5, k / steps * 4); }
        if (k) { const n = k * 2; index.push(n - 2, n - 1, n, n - 1, n + 1, n); }
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(index); geo.computeVertexNormals();
      return new T.Mesh(geo, mat);
    }

    /** Ribbon both ways round a box, for [ribbon]. */
    function boxBands(w, h, t, wide, satins) {
      const g = new T.Group(), z = t / 2, e = 0.004, band = (bw, bh, bd, x, y, zz) => g.add(box(bw, bh, bd, satins[0], x, y, zz));
      for (const s of [-1, 1]) { band(wide, h + 2 * e, e, 0, 0, s * (z + e / 2)); band(w + 2 * e, wide, e, 0, 0, s * (z + e)); band(wide, e, t, 0, s * (h / 2 + e / 2), 0); band(e, wide, t, s * (w / 2 + e / 2), 0, 0); }
      return g;
    }

    /**
     * Ribbon round a parcel of [w] × [h] × [t], tied in a curled bow on the front, with the card [tag] on it. [bands]
     * makes the part that goes round. Several [colours] are as many ribbons tied together.
     */
    function ribbon(w, h, t, colours, tag, bands) {
      const wide = Math.min(w, h) * 0.085, V = (x, y, z) => new T.Vector3(x, y, z), g = new T.Group(), z = t / 2, e = 0.004;
      let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      const satins = [].concat(colours).map(colour => {
        const map = texture(blank(128, 512, (x, W, H) => { x.fillStyle = colour; x.fillRect(0, 0, W, H); for (let k = 0; k < 420; k++) { x.fillStyle = 'rgba(255,255,255,' + (0.12 + rnd() * 0.5) + ')'; const r = 0.5 + rnd() * 1.1; x.fillRect(rnd() * W, rnd() * H, r, r); } }));
        map.wrapS = map.wrapT = T.RepeatWrapping;
        return new T.MeshStandardMaterial({ map, roughness: 0.34, metalness: 0.12, side: T.DoubleSide });
      }), mats = [...satins], satin = k => satins[k % satins.length];
      g.add(bands(w, h, t, wide, satins));
      const knot = new T.Group(), size = Math.min(w, h); knot.position.z = z + e; g.add(knot);
      // loops: out from the knot, over and back in, in two layers, each a little different
      for (let k = 0; k < 13; k++) {
        const low = k < 8, a = (low ? k / 8 : (k - 8) / 5 + 0.09) * Math.PI * 2 + rnd() * 0.3, long = size * (low ? 0.31 : 0.22) * (0.85 + rnd() * 0.3), up = low ? 0.5 : 1.05, fat = long * (0.34 + rnd() * 0.12);
        const out = V(Math.cos(a) * Math.cos(up), Math.sin(a) * Math.cos(up), Math.sin(up)), over = V(-Math.cos(a) * Math.sin(up), -Math.sin(a) * Math.sin(up), Math.cos(up)), side = V(-Math.sin(a), Math.cos(a), 0), twist = (rnd() - 0.5) * 0.9;
        knot.add(strip(q => {
          const r = Math.pow(Math.sin(Math.PI * q), 0.75) * long, lift = -Math.sin(2 * Math.PI * q) * fat + fat * 0.3 * Math.sin(Math.PI * q);
          return { p: out.clone().multiplyScalar(r).addScaledVector(over, lift).add(V(0, 0, wide * 0.3)), a: side.clone().addScaledVector(out, twist * Math.sin(Math.PI * q)).normalize() };
        }, wide, 28, satin(k)));
      }
      // the ends, curled with the scissors, hanging out over the edges
      [[0.35, 0.62, 3.2], [2.5, 0.5, 2.6], [-0.75, 0.46, 2.4]].forEach(([a, long, turns], k) => {
        const out = V(Math.cos(a), Math.sin(a), 0), side = V(-Math.sin(a), Math.cos(a), 0), r = size * 0.055;
        knot.add(strip(q => {
          const c = q * turns * Math.PI * 2, d = size * (0.1 + long * q);
          return { p: out.clone().multiplyScalar(d).addScaledVector(side, Math.sin(c) * r).add(V(0, 0, r + wide * 0.35 + Math.cos(c) * r)), a: out.clone().addScaledVector(side, 0.25).normalize() };
        }, wide * 0.8, 90, satin(k)));
      });
      if (tag) {
        const a = tag.width / tag.height, th = size * 0.66 / Math.max(1, a), label = flat(tag, null, th * a, th);
        // tied on by its upper part, resting on the bow and out over the edge nearest the viewer
        label.position.set(-w * 0.1, -h * 0.27, size * 0.17); label.rotation.set(0.2, 0.1, 0.04); knot.add(label); mats.push(...label.mats);
      }
      shadows(g);
      function loosen(p) {
        g.visible = p < 1; g.position.z = p * size * 0.5; g.scale.setScalar(1 + p * 0.12);
        for (const m of mats) { m.transparent = p > 0; m.opacity = 1 - p; m.depthWrite = p < 0.5; }
        g.traverse(n => { if (n.isMesh) n.castShadow = p < 0.4; });
      }
      return { node: g, loosen, high: size * 0.3 };
    }

    /**
     * A long, rounded parcel, as soft or oval things make: one sheet of paper round something of size [inner], folded
     * in at both ends, with a ribbon [bow] once round the middle. The pictures are of the parcel from above and from
     * below. It lies down until it is unwrapped, and opens like a shell, from the front.
     */
    function roll(front, backC, inner, bow, tag, real) {
      const a = front.width / front.height, h = inner ? Math.max(inner.h * 1.22, inner.w * 1.2 / a) : a > 1 ? 1.3 / a : 1, w = h * a;
      const t = inner ? Math.max(h * 0.5, inner.t * 1.32) : h * 0.7, cap = Math.min(0.25, t / 2 / w), N = real ? 110 : 48, M = real ? 44 : 28, white = plain('#f1ede4', 0.95, { side: T.BackSide });
      const paper = real ? sheetOf(front, w, h, 11, real) : paint(front, 0.42), backM = real ? sheetOf(backC || paperBack(front), w, h, 23, real) : paint(backC || paperBack(front), 0.42), mats = [paper, backM, white];
      const ease = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
      const pow = (v, n) => Math.sign(v) * Math.pow(Math.abs(v), n);
      /** The paper at u along the parcel and the angle q from the front round over the top; [out] is a little outside it. */
      const at = (u, q, out) => {
        if (real) {
          // the ends are pressed flat and folded in, so that part has corners; between them it is round, with dents
          const e = 1 - ease(Math.min(u, 1 - u) / 0.2), n = 0.8 - 0.38 * e, y = pow(Math.sin(q), n), z = pow(Math.cos(q), n), x = (u - 0.5) * w, k = real.foil ? 1.7 : 0.5;
          const give = k * h * (noise(x * 5 / h, y * 1.6, z * 1.6 + 5) * 0.022 + noise(x * 13 / h, y * 4, z * 4 + 2) * 0.009 + noise(x * 34 / h, y * 10, z * 10) * 0.003), waist = bow ? 0.03 * h * Math.exp(-Math.pow((u - 0.5) * w / (0.16 * h), 2)) : 0, ry = h / 2 + give - waist + out, rz = t / 2 * (1 - 0.3 * e) + give - waist + out;
          return new T.Vector3(x * (1 - 0.012 * e * Math.abs(y * z)), y * ry, z * rz);
        }
        const end = 1 - ease(Math.min(u, 1 - u) / 0.13), dent = 1 + 0.012 * Math.sin(u * 23 + q * 3) * Math.sin(q * 5 + u * 9) * (1 - end);
        return new T.Vector3((u - 0.5) * w, pow(Math.sin(q), 0.82) * (h / 2 + out) * (1 - end * 0.05) * dent, pow(Math.cos(q), 0.82) * (t / 2 + out) * (1 - end * 0.42) * dent);
      };
      const g = new T.Group(), halves = [1, -1].map(s => {
        const n = new T.Group(); n.position.z = -t / 2;
        const add = (mat, nu, nv, place, uvAt) => {
          const pos = [], uv = [], index = [];
          for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = place(i / nu, j / nv); pos.push(p.x, p.y, p.z + t / 2); uv.push(...uvAt(i / nu, j / nv, p)); }
          for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const c = i * (nv + 1) + j, d = c + nv + 1; index.push(c, d, c + 1, d, d + 1, c + 1); }
          const geo = new T.BufferGeometry();
          geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(index); geo.computeVertexNormals();
          if (real && nu === N) {
            // the same slope on both sides of a seam between two pieces
            const nor = geo.attributes.normal, d = 0.004; let c = 0;
            for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++, c++) { const v = place(i / nu + d, j / nv).sub(place(i / nu - d, j / nv)).cross(place(i / nu, j / nv + d).sub(place(i / nu, j / nv - d))).normalize(); if (v.x * nor.getX(c) + v.y * nor.getY(c) + v.z * nor.getZ(c) < 0) v.negate(); nor.setXYZ(c, v.x, v.y, v.z); }
          }
          n.add(new T.Mesh(geo, mat), new T.Mesh(geo, white));
        };
        const turn = Math.PI / 2;
        // the picture shows the parcel straight on; near the edge, where that would smear it, it follows the paper instead
        const across = (y, j) => 0.5 + (y / h * 0.6 + s * j / 2 * 0.4);
        const way = (from, j) => s > 0 ? from + j * turn : -(from + (1 - j) * turn), far = j => s > 0 ? j : 1 - j;
        add(paper, N, M, (i, j) => at(i, way(0, j), 0), (i, j, p) => [i, across(p.y, far(j))]);
        add(backM, N, M, (i, j) => at(i, way(turn, j), 0), (i, j, p) => [1 - i, across(p.y, 1 - far(j))]);
        // the folded ends, in the paper beside them
        for (const u of [0, 1]) {
          const turned = u ? 1 : -1;
          add(paper, 5, M * 2, (i, j) => { const q = s * (turned * s > 0 ? j : 1 - j) * Math.PI, p = at(u, q, 0); p.y *= 1 - i; p.z *= 1 - i; return p; },
            (i, j, p) => [u ? 1 - cap * (0.5 - p.z / t) : cap * (0.5 - p.z / t), 0.5 + p.y / h]);
        }
        g.add(n); return { n, s };
      });
      const round = (ww, hh, tt, wide, satins) => {
        const n = new T.Group(), many = satins.length, step = wide * 1.02;
        satins.forEach((m, k) => { const x = (k - (many - 1) / 2) * step; n.add(strip(q => ({ p: at(0.5 + x / w, q * Math.PI * 2, real ? 0.014 : 0.01), a: new T.Vector3(1, 0, 0) }), wide, 96, m)); });
        return n;
      };
      shadows(g);
      const tie = bow ? (real ? curls : ribbon)(w, h * 1.1, t * (real ? 0.98 : 1.02), bow, tag, round) : null, node = tie ? new T.Group().add(g, tie.node) : g;
      function open(whole) {
        const p = tie ? Math.max(0, (whole - 0.24) / 0.76) : whole;
        if (tie) tie.loosen(ease(whole / 0.26));
        const wide = ease(p / 0.6), gone = ease((p - 0.6) / 0.4);
        halves.forEach(({ n, s }) => { n.rotation.x = -s * wide * 1.75; });
        g.position.z = -gone * 0.35;
        for (const m of mats) { m.transparent = gone > 0; m.opacity = 1 - gone; m.depthWrite = gone < 0.5; }
        g.visible = gone < 1;
        g.traverse(n => { if (n.isMesh) n.castShadow = gone < 0.4; });
      }
      open(0);
      // [from]: what is in it shows when the paper has begun to part, so a corner never pokes through a rounded side
      return { node, w, h, t, open, from: tie ? 0.3 : 0.08, lie: p => 1 - ease((p - 0.72) / 0.28), view: { w, h: t + (tie ? tie.high : 0), t: h }, travel: { w, h: t * 1.6, t: h + t }, tilt: 0.42 };
    }

    /**
     * Glitter in the colour [hex] over a picture's outline: thousands of small flakes, each lying at its own angle and
     * flashing when it throws a light at the eye. Turning the thing or walking round it makes it sparkle.
     */
    function glitter(m, hex, w, h) {
      const col = new T.Color(hex).convertSRGBToLinear();
      m.roughness = 1;
      m.onBeforeCompile = s => {
        s.uniforms.glCol = { value: col }; s.uniforms.glSize = { value: new T.Vector2(w, h) };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGl;varying vec3 vGlX;varying vec3 vGlY;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGl=uv;vGlX=normalMatrix*vec3(1.,0.,0.);vGlY=normalMatrix*vec3(0.,1.,0.);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec2 vGl; varying vec3 vGlX; varying vec3 vGlY; uniform vec3 glCol; uniform vec2 glSize; vec3 glShine;
          vec4 glHash(vec2 p) { vec4 q = fract(vec4(p.xyxy) * vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
          // one layer of flakes, [n] to the unit: x is how much light it throws back, y its own shade
          vec2 glFlakes(vec2 at, float n, float seed, vec3 X, vec3 Y, vec3 N, vec3 eye) {
            vec2 p = at * n, c = floor(p), best = c; float near = 9.;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = c + vec2(float(i), float(j)); vec2 d = o + glHash(o + seed).xy - p; float l = dot(d, d); if (l < near) { near = l; best = o; } }
            vec4 r = glHash(best + seed + 71.7); float a = r.x * 6.2832, tilt = r.y * .85;
            vec3 f = normalize(N + (X * cos(a) + Y * sin(a)) * tilt), back = reflect(-eye, f); float s = 0.;
            // the lamps of a room, standing still in it
            s += pow(max(dot(back, normalize((viewMatrix * vec4(-.25, .92, .55, 0.)).xyz)), 0.), 90.) * 1.5;
            s += pow(max(dot(back, normalize((viewMatrix * vec4(.7, .35, .75, 0.)).xyz)), 0.), 60.);
            s += pow(max(dot(back, normalize((viewMatrix * vec4(-.75, .1, .7, 0.)).xyz)), 0.), 60.);
            s += pow(max(dot(back, normalize((viewMatrix * vec4(1., .2, -.1, 0.)).xyz)), 0.), 60.);
            s += pow(max(dot(back, normalize((viewMatrix * vec4(-1., .3, -.2, 0.)).xyz)), 0.), 60.);
            s += pow(max(dot(back, normalize((viewMatrix * vec4(.1, .45, -.9, 0.)).xyz)), 0.), 90.);
            s += pow(max(dot(back, normalize((viewMatrix * vec4(.1, -.25, .95, 0.)).xyz)), 0.), 160.) * .7;
            return vec2(s, r.z);
          }`)
          .replace('#include <map_fragment>', `#include <map_fragment>
          { vec3 N = normalize(cross(vGlX, vGlY)), X = normalize(vGlX), Y = normalize(vGlY), eye = normalize(vViewPosition); vec2 at = vGl * glSize;
            vec2 a = glFlakes(at, 230., 3., X, Y, N, eye), b = glFlakes(at, 150., 57., X, Y, N, eye);
            diffuseColor.rgb = glCol * (.3 + .8 * a.y * a.y + .3 * b.y);
            vec3 pale = mix(glCol, vec3(1.), .55);
            glShine = glCol * a.x * 1.5 + pale * smoothstep(.45, 1., a.x) * .9 + mix(pale, vec3(1.), .5) * smoothstep(.5, 1., b.x) * step(.6, b.y) * 1.3; }`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glShine;');
      };
      return m;
    }

    /** A card that is not folded, cut out along the picture's own outline when it has one (a heart, a star), with glitter on its front when the picture says so. */
    function flat(front, back, w, h) {
      const g = new T.Group(), k = 0.0022, cut = { alphaTest: 0.5 }, rest = css(edgeColour(back || front));
      const shape = c => blank(c.width, c.height, x => { x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = back ? rest : css(edgeColour(front)); x.fillRect(0, 0, c.width, c.height); });
      const face = paint(front, 0.85, cut), core = paint(shape(front), 0.9, Object.assign({ side: T.DoubleSide }, cut)), rear = back ? paint(back, 0.9, cut) : null;
      const layer = (m, z, turned) => { const n = new T.Mesh(new T.PlaneGeometry(w, h), m); n.position.z = z; if (turned) n.rotation.y = Math.PI; n.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: m.map, alphaTest: 0.5 }); g.add(n); };
      if (front.glitter) glitter(face, front.glitter, w, h);
      layer(face, k * 2.5); for (let n = -2; n <= 2; n++) layer(core, k * n); if (rear) layer(rear, -k * 2.5, true);
      g.mats = [face, core].concat(rear || []);
      return g;
    }

    /** The same as something to hold: one side, and the other when it is turned round. */
    function tag(front, back) {
      const a = front.width / front.height, h = a > 1 ? 0.8 / a : 0.8, w = h * a, g = shadows(flat(front, back, w, h)), node = new T.Group().add(g);
      const open = p => { g.rotation.y = p * p * (3 - 2 * p) * Math.PI; };
      return { node, w, h, t: 0.02, closed: { w, h }, open, turns: true };
    }

    /**
     * A paper gift bag with cord handles, round something of size [inner], with the card [tag] hung on it. Its mouth is
     * pressed together and the sides fold inwards along a crease, as in a real one. open(p) lets the mouth out and takes
     * the bag away; hold(p) is how high what was in it is by then: up through the mouth, then down where the bag stood.
     */
    function bag(front, sideC, backC, inner, tag, real) {
      const rw = front.width / front.height, rt = sideC ? sideC.width / sideC.height : 0.36;
      const h = inner ? Math.max(inner.h * 1.2, inner.w * 1.08 / rw, inner.t * 1.12 / rt) : 1, w = h * rw, t = h * rt;
      const N = real ? 44 : 14, col = css(edgeColour(front)), white = plain('#f1ede4', 0.95, { side: T.BackSide });
      const paper = real ? sheetOf(front, w, h, 11, real) : paint(front, 0.5), sideM = !sideC ? paper : real ? sheetOf(sideC, t, h, 37, real) : paint(sideC, 0.5), backM = real ? sheetOf(backC || front, w, h, 23, real) : paint(backC || front, 0.5), base = plain(col, 0.7, { side: T.DoubleSide });
      const cord = plain(css(accent(front)), 0.6), mats = [paper, sideM, backM, white, base, cord], g = new T.Group(), sheets = [];
      /** A strip of paper from the floor to the mouth; at(u, v, mouth) places it, and it shows the picture from u0 to u1. */
      const sheet = (mat, u0, u1, at) => {
        const geo = new T.PlaneGeometry(1, 1, real ? 26 : 1, N), uv = geo.attributes.uv, grid = [];
        for (let k = 0; k < uv.count; k++) { grid.push([uv.getX(k), uv.getY(k)]); uv.setX(k, u0 + (u1 - u0) * uv.getX(k)); }
        g.add(new T.Mesh(geo, mat), new T.Mesh(geo, white)); sheets.push({ geo, grid, at });
      };
      const swell = v => { const x = Math.max(0, (v - 0.42) / 0.58); return x * x * (3 - 2 * x) * 0.4 + x * 0.6; };
      const depth = (v, mouth) => t * (1 - swell(v) * (1 - mouth));
      const crease = d => Math.sqrt(Math.max(0, t * t - d * d)) / 2;
      // paper that has been used is not quite flat between its folds
      const soft = (u, v, seed) => real ? h * Math.min(1, 9 * u * (1 - u)) * Math.min(1, v * 8) * (noise(u * 2.6, v * 3.4, seed) * 0.011 + noise(u * 8, v * 10, seed) * 0.004) : 0;
      sheet(paper, 0, 1, (u, v, m) => [(u - 0.5) * w, (v - 0.5) * h, depth(v, m) / 2 + soft(u, v, 3)]);
      sheet(backM, 0, 1, (u, v, m) => [(0.5 - u) * w, (v - 0.5) * h, -depth(v, m) / 2 - soft(u, v, 7)]);
      for (const s of [-1, 1]) for (const k of [0, 1]) {
        // each half runs from an edge to the crease or on from it; across is how far round from the left one is, 0 to 1
        const from = k / 2, pic = sideC ? x => x : s < 0 ? x => rt / rw * (1 - x) : x => 1 - rt / rw * x;
        sheet(sideM, pic(from), pic(from + 0.5), (u, v, m) => { const x = from + u / 2, d = depth(v, m); return [s * (w / 2 - crease(d) * (1 - Math.abs(2 * x - 1))), (v - 0.5) * h, s * (0.5 - x) * d]; });
      }
      const floor = new T.Mesh(new T.PlaneGeometry(w, t), base); floor.rotation.x = -Math.PI / 2; floor.position.y = -h / 2 + 0.002; g.add(floor);
      // two strands twisted round each other, up from inside the mouth and over
      class Strand extends T.Curve {
        constructor(turn) { super(); this.turn = turn; }
        getPoint(q) {
          const r = h * 0.006, a = q * Math.PI * 34 + this.turn, x = 2 * q - 1, up = 1 - Math.pow(Math.abs(x), 3.2);
          return new T.Vector3((x + 0.12 * Math.sin(Math.PI * x)) * w * 0.2 + Math.cos(a) * r, h * (up * 0.23 - 0.045), Math.sin(a) * r);
        }
      }
      const handles = [1, -1].map(s => { const n = new T.Group(); for (const turn of [0, Math.PI]) n.add(new T.Mesh(new T.TubeGeometry(new Strand(turn), 160, h * 0.0066, 6), cord)); n.position.y = h / 2; g.add(n); return { n, s }; });
      let label = null;
      if (tag) {
        const cw = w * 0.25, ch = Math.min(h * 0.5, cw * tag.height / tag.width), face = paint(tag, 0.6), rest = plain(css(edgeColour(tag)), 0.7);
        const m = box(cw, ch, h * 0.004, [rest, rest, rest, rest, face, rest], cw * 0.36, -ch * 0.46, 0); m.rotation.z = -0.03;
        label = new T.Group(); label.add(m); label.position.x = -w * 0.17; g.add(label); label.long = ch; mats.push(face, rest);
      }
      shadows(g);
      const ease = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
      let was = -1;
      function open(p) {
        const mouth = 0.24 + 0.76 * ease(p / 0.26), gone = ease((p - 0.6) / 0.2);
        if (mouth !== was) {
          was = mouth;
          for (const { geo, grid, at } of sheets) { const pos = geo.attributes.position; grid.forEach(([u, v], k) => pos.setXYZ(k, ...at(u, v, mouth))); pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); }
          for (const { n, s } of handles) n.position.z = s * (depth(1, mouth) / 2 - h * 0.012);
          if (label) { const z = v => depth(v, mouth) / 2, low = 1 - label.long / h; label.position.y = h / 2 + h * 0.012; label.position.z = z(1) + h * 0.012; label.rotation.x = -Math.atan2(z(low) - z(1), label.long); }
        }
        g.position.z = -gone * t * 0.8;
        for (const m of mats) { m.transparent = gone > 0; m.opacity = 1 - gone; m.depthWrite = gone < 0.5; }
        g.visible = gone < 1;
        g.traverse(n => { if (n.isMesh) n.castShadow = gone < 0.4; });
      }
      const hold = p => inner ? (inner.h - h) / 2 + h * 1.04 * (ease((p - 0.2) / 0.36) - ease((p - 0.7) / 0.3)) : 0;
      open(0);
      return { node: g, w, h, t, open, hold, view: { w, h: h * 1.18, t }, travel: { w, h: h * 1.04 + (inner ? inner.h : 0), t } };
    }

    /** Where the picture [c] is blue, in white on black, or null when nothing is: that part of a card's foil is glitter. */
    function blueOf(c) {
      const out = blank(c.width, c.height, g => g.drawImage(c, 0, 0)), g = out.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), p = d.data; let any = 0;
      for (let i = 0; i < p.length; i += 4) { const v = Math.max(0, p[i + 2] - Math.max(p[i], p[i + 1])); p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; if (v > 128) any++; }
      if (any < p.length / 4 * 0.0005) return null;
      g.putImageData(d, 0, 0); return out;
    }

    /** A folded card. It opens like a book, or upwards when the inside is taller than two pages side by side. */
    function card(front, inside, back, note) {
      const a = front.width / front.height, h = a > 1 ? 0.8 / a : 0.8, w = h * a, k = 0.004;
      const sideways = !inside || inside.width / inside.height > a;
      const inn = inside || writtenInside(note.lapp, note.giver, 900, Math.round(900 / a), true);
      const white = plain('#f7f4ec', 0.9), it = texture(inn);
      const half = (first) => {
        const geo = new T.PlaneGeometry(w, h), uv = geo.attributes.uv;
        for (let n = 0; n < 4; n++) { const u = uv.getX(n), v = uv.getY(n); if (sideways) uv.setX(n, (first ? 0 : 0.5) + u / 2); else uv.setY(n, (first ? 0.5 : 0) + v / 2); }
        return new T.Mesh(geo, new T.MeshStandardMaterial({ map: it, roughness: 0.9 }));
      };
      const g = new T.Group(), lid = new T.Group(), cx = sideways ? w / 2 : 0, cy = sideways ? 0 : -h / 2;
      // everything is placed from the fold
      g.add(box(w, h, k, white, cx, cy, -k));
      const right = half(false); right.position.set(cx, cy, -k / 2 + 0.0008); g.add(right);
      const bm = new T.Mesh(new T.PlaneGeometry(w, h), back ? paint(back, 0.85) : plain(css(edgeColour(front)), 0.85)); bm.rotation.y = Math.PI; bm.position.set(cx, cy, -k * 1.5 - 0.0008); g.add(bm);
      lid.add(box(w, h, k, white, cx, cy, k));
      const fm = new T.Mesh(new T.PlaneGeometry(w, h), paint(front, 0.85)); fm.position.set(cx, cy, k * 1.5 + 0.0008); lid.add(fm);
      if (front.foil) {
        // gold pressed on: metal only shows what it mirrors, so it glints when the card is turned
        const mask = new T.CanvasTexture(front.foil); mask.anisotropy = aniso;
        const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ color: new T.Color('#e2b765').convertSRGBToLinear(), metalness: 1, roughness: 0.24, alphaMap: mask, bumpMap: mask, bumpScale: 0.0016, transparent: true, envMap: studio(), envMapIntensity: 1.6 }));
        m.position.set(cx, cy, k * 1.5 + 0.0016); lid.add(m);
        const grains = blueOf(front.foil);
        if (grains) {
          const alpha = new T.CanvasTexture(grains); alpha.anisotropy = aniso;
          const n = new T.Mesh(new T.PlaneGeometry(w, h), glitter(new T.MeshStandardMaterial({ alphaMap: alpha, transparent: true }), front.glitter || '#c8922e', w * 1.7, h * 1.7));
          n.position.set(cx, cy, k * 1.5 + 0.0022); lid.add(n);
        }
      }
      const left = half(true); if (sideways) left.rotation.y = Math.PI; else left.rotation.x = Math.PI; left.position.set(cx, cy, k / 2 - 0.0008); lid.add(left);
      g.add(lid);
      const node = new T.Group(); node.add(shadows(g));
      /** [shut] presses it flat, as it lies in its envelope. */
      function open(p, shut) {
        const s = p * p * (3 - 2 * p), ang = 0.12 * (1 - (shut || 0)) + s * 2.72;
        if (sideways) lid.rotation.y = -ang; else lid.rotation.x = -ang;
        g.position.set(sideways ? -w / 2 * (1 - s) : 0, sideways ? 0 : h / 2 * (1 - s), 0);
      }
      open(0);
      return { node, w: sideways ? w * 2 : w, h: sideways ? h : h * 2, t: 0.1, closed: { w, h }, open };
    }

    /**
     * The envelope a card came in, seen from its written side. open(p, card) turns it round, lifts the flap, draws the
     * card out and stands it up where the card is shown; the envelope is gone then.
     */
    function letter(front, card) {
      const a = front.width / front.height, c = card.closed, lying = Math.abs(a - 1) > 0.12 && Math.abs(c.w / c.h - 1) > 0.12 && (a > 1) !== (c.w > c.h);
      const cw = lying ? c.h : c.w, ch = lying ? c.w : c.h, w = Math.max(cw * 1.035, ch * 1.045 * a), h = w / a, d = 0.013, g = new T.Group(), hex = css(edgeColour(front)), rnd = dice(71);
      // plain paper of the envelope's own colour, with the seams of the folded sides
      const paper = (dark, draw) => texture(blank(1024, Math.round(1024 / a), (x, W, H) => {
        x.fillStyle = hex; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(0,0,0,' + dark + ')'; x.fillRect(0, 0, W, H);
        for (let k = 0; k < 2600; k++) { x.fillStyle = (rnd() < 0.5 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + rnd() * 0.022 + ')'; x.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 26, 1 + rnd() * 2); }
        if (draw) draw(x, W, H);
      }));
      const seams = (x, W, H) => {
        for (const s of [0, 1]) for (const [shift, tone] of [[0, 'rgba(60,50,40,.34)'], [2.5, 'rgba(255,255,255,.55)']]) {
          x.strokeStyle = tone; x.lineWidth = 2.2; x.beginPath(); x.moveTo(s ? W : 0, H * 0.985 + shift); x.lineTo(W * (s ? 0.63 : 0.37), H * 0.5 + shift); x.stroke();
        }
      };
      const m = (map, side) => new T.MeshStandardMaterial({ map, roughness: 0.9, side: side || T.FrontSide });
      const face = paint(front, 0.88), inside = m(paper(0.1)), back = m(paper(0.015, seams)), lid = m(paper(0)), lining = m(paper(0.07), T.BackSide), mats = [face, inside, back, lid, lining];
      const cut = (pts, mat, y0) => {
        const geo = new T.ShapeGeometry(pts, 24), P = geo.attributes.position, uv = geo.attributes.uv; for (let k = 0; k < P.count; k++) uv.setXY(k, P.getX(k) / w + 0.5, (P.getY(k) - y0) / h);
        return new T.Mesh(geo, mat);
      };
      const f = new T.Mesh(new T.PlaneGeometry(w, h), face), b = new T.Mesh(new T.PlaneGeometry(w, h), inside); f.position.z = d; b.position.z = d - 0.001; b.rotation.y = Math.PI; g.add(f, b);
      // the sides and the lower part are folded in over the card and leave a notch under the flap
      const body = new T.Shape(); body.moveTo(-w / 2, -h / 2); body.lineTo(w / 2, -h / 2); body.lineTo(w / 2, h / 2); body.lineTo(w * 0.17, h * 0.03); body.quadraticCurveTo(0, -h * 0.02, -w * 0.17, h * 0.03); body.lineTo(-w / 2, h / 2); body.lineTo(-w / 2, -h / 2);
      const bodyM = cut(body, back, -h / 2), bodyIn = cut(body, lining, -h / 2), rear = new T.Group().add(bodyM, bodyIn); rear.rotation.y = Math.PI; rear.position.z = -d; g.add(rear);
      // the flap: a point on a long envelope, cut off straight on a square one
      const flap = new T.Shape(), tip = a > 1.2 ? 0.05 : 0.17, deep = h * (a > 1.2 ? 0.69 : 0.75); flap.moveTo(-w / 2, 0); if (a <= 1.2) flap.lineTo(-w * 0.41, -deep * 0.5); flap.lineTo(-w * tip, -deep * 0.95); flap.quadraticCurveTo(-w * tip * 0.6, -deep, a > 1.2 ? 0 : -w * tip * 0.3, -deep); flap.lineTo(a > 1.2 ? 0 : w * tip * 0.3, -deep); flap.quadraticCurveTo(w * tip * 0.6, -deep, w * tip, -deep * 0.95); if (a <= 1.2) flap.lineTo(w * 0.41, -deep * 0.5); flap.lineTo(w / 2, 0); flap.lineTo(-w / 2, 0);
      const hinge = new T.Group(), turned = new T.Group().add(cut(flap, lid, -h), cut(flap, lining, -h)); turned.rotation.y = Math.PI; hinge.position.set(0, h / 2, -d - 0.002); hinge.add(turned); g.add(hinge);
      const edge = new T.Mesh(new T.ShapeGeometry(flap, 24), new T.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.12, depthWrite: false })); edge.rotation.y = Math.PI; edge.position.set(0, h / 2 - 0.0035, -d - 0.0012); g.add(edge);
      const node = new T.Group().add(shadows(g)); edge.castShadow = false;
      const ease = x => { const q = Math.max(0, Math.min(1, x)); return q * q * (3 - 2 * q); };
      function open(p) {
        const turn = ease((p - 0.1) / 0.24), lift = ease((p - 0.34) / 0.18), out = ease((p - 0.51) / 0.24), up = ease((p - 0.74) / 0.24), gone = ease((p - 0.72) / 0.2);
        node.visible = gone < 1; node.position.set(0, h / 2 - gone * h * 0.25, -gone * 0.12); node.rotation.y = turn * Math.PI;
        // it hangs from the written side, so once it is up the card passes in front of it
        hinge.rotation.x = lift * 3.32; hinge.position.z = (2 * lift - 1) * (d + 0.002); edge.visible = lift < 0.02;
        for (const q of mats) { q.transparent = gone > 0; q.opacity = 1 - gone; q.depthWrite = gone < 0.5; }
        g.traverse(n => { if (n.isMesh && n !== edge) n.castShadow = gone < 0.4; });
        card.open(0, 1 - up); card.node.visible = turn >= 1;
        card.node.rotation.z = lying ? (1 - up) * Math.PI / 2 : 0;
        const from = ch / 2 + h * 0.012 + out * ch * 1.03; card.node.position.set(0, from + (c.h / 2 - from) * up, 0);
      }
      const shut = { w, h, t: 0.1 }, tall = { w: Math.max(w, cw), h: h + ch, t: 0.1 };
      return { node, open, view: p => p < 0.3 ? shut : p < 0.88 ? tall : null };
    }

    /**
     * The cardboard box a parcel was sent in, lying with the address up when [lies], round something of size [pack].
     * Its left end opens: [pics].end folds up from the front, and .flap, with a lip that was tucked in, down from the
     * back. One with the address on its long way up stands and opens at the top. open(p) opens it, draws the box off what is in it and takes it away; hold(p) is how far the contents have
     * come out by then, to the left, and how high they lie on the board.
     */
    function crate(pics, pack, lies) {
      // with the address on its long way up it stands, and opens at the top: the same box, a quarter round
      const tall = !lies && pics.front.width < pics.front.height, quarter = (c, n) => c && blank(n % 2 ? c.height : c.width, n % 2 ? c.width : c.height, (x, W, H) => { x.translate(W / 2, H / 2); x.rotate(n * Math.PI / 2); x.drawImage(c, -c.width / 2, -c.height / 2); });
      if (tall) {
        pics = { front: quarter(pics.front, 3), back: quarter(pics.back, 1), end: quarter(pics.top, 2), far: pics.bottom, bottom: quarter(pics.end, 3), top: quarter(pics.far, 1), flap: pics.flap };
        const seen = pack.view || pack; pack = { w: seen.h, h: seen.w, t: pack.t };
      }
      const { front } = pics, rl = front.width / front.height, sides = pics.top || pics.bottom;
      const rd = pics.end || pics.far ? (pics.end || pics.far).height / (pics.end || pics.far).width : sides ? sides.height / sides.width * rl : 0.27;
      const deep = lies && pack.view ? pack.view.h : pack.t, h = Math.max((lies || !pack.view ? pack.h : pack.view.h) * 1.1, pack.w * 1.1 / rl, deep * 1.06 / rd), l = h * rl, d = h * rd, k = h * 0.011;
      // the paper between the prints, and the brown of the board with its flutes
      const few = blank(48, 48, x => x.drawImage(front, 0, 0, 48, 48)).getContext('2d').getImageData(0, 0, 48, 48).data, tones = [];
      // from the rim, since a large label is not the box
      for (let i = 0; i < few.length; i += 4) { const x = i / 4 % 48, y = Math.floor(i / 192); if (Math.min(x, y, 47 - x, 47 - y) < 4) tones.push([few[i], few[i + 1], few[i + 2]]); }
      tones.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
      const rnd = dice(19), pale = plain(css(tones[Math.round(tones.length * 0.72)]), 0.85), board = (W, H, down) => blank(W, H, x => {
        x.fillStyle = '#b08d63'; x.fillRect(0, 0, W, H);
        for (let n = 0, end = down ? W : H; n < end; n += 9) { x.fillStyle = 'rgba(70,45,20,' + (0.07 + rnd() * 0.06) + ')'; if (down) x.fillRect(n, 0, 4, H); else x.fillRect(0, n, W, 4); }
        for (let n = 0; n < W * H / 260; n++) { x.fillStyle = (rnd() < 0.5 ? 'rgba(255,240,210,' : 'rgba(60,40,20,') + rnd() * 0.1 + ')'; x.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 12, 1 + rnd() * 2); }
      });
      const kraft = paint(board(1024, 512), 0.95), raw = plain('#a98658', 0.95), mats = [pale, kraft, raw];
      // the lamp is strong on what faces up
      const face = c => { if (!c) return pale; const m = paint(c, 0.85, { color: new T.Color(c === front && lies ? '#c4c4c4' : '#e0e0e0') }); mats.push(m); return m; };
      const X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0), Z = new T.Vector3(0, 0, 1), minus = v => v.clone().negate(), g = new T.Group();
      /** Turns [o] so its picture's right and up point these ways, and puts it at a place. */
      const place = (o, right, up, x, y, z) => { o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, right.clone().cross(up))); o.position.set(x, y, z); return o; };
      const wall = (w, high, c, open) => { const e = [pale, pale, pale, pale]; if (open !== undefined) e[open] = raw; return new T.Mesh(new T.BoxGeometry(w, high, k), [...e, face(c), kraft]); };
      const in2 = d - 2 * k;
      g.add(place(wall(l, h, front, 1), X, Y, 0, 0, (d - k) / 2), place(wall(l, h, pics.back, 0), minus(X), Y, 0, 0, (k - d) / 2),
        place(wall(l, in2, pics.top, 0), minus(X), Z, 0, (h - k) / 2, 0), place(wall(l, in2, pics.bottom, 1), X, Z, 0, (k - h) / 2, 0), place(wall(h - 2 * k, in2, pics.far), Y, Z, (l - k) / 2, 0, 0));
      const turn = (x, y, z, ...on) => { const n = new T.Group(); n.position.set(x, y, z); n.add(...on); g.add(n); return n; };
      const outer = turn(-l / 2, 0, d / 2, place(wall(h, d, pics.end), minus(Y), Z, -k / 2, 0, -d / 2));
      // the inner flap may have a cut-out shape, so it is layers and not a box
      const total = pics.flap ? pics.flap.height / pics.flap.width * h : d, part = Math.min(1, in2 / total), leaf = (v0, v1) => {
        const high = (v1 - v0) * total, n = new T.Group(), cut = { alphaTest: 0.5 };
        if (!pics.flap) { n.add(new T.Mesh(new T.BoxGeometry(h - 3 * k, high, k * 0.8), [raw, raw, raw, raw, pale, kraft])); return n; }
        const brown = blank(pics.flap.width, pics.flap.height, x => { x.drawImage(pics.flap, 0, 0); x.globalCompositeOperation = 'source-in'; x.drawImage(board(pics.flap.width, pics.flap.height, true), 0, 0); });
        const a = paint(pics.flap, 0.8, cut), b = paint(brown, 0.95, Object.assign({ side: T.DoubleSide }, cut)); mats.push(a, b);
        for (let q = 0; q < 5; q++) {
          const geo = new T.PlaneGeometry(h - 3 * k, high), uv = geo.attributes.uv; for (let i = 0; i < 4; i++) uv.setY(i, v0 + (v1 - v0) * uv.getY(i));
          const m = new T.Mesh(geo, q === 4 ? a : b); m.position.z = (q / 4 - 0.5) * k * 0.8; m.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: m.material.map, alphaTest: 0.5 }); n.add(m);
        }
        return n;
      };
      const tuck = turn(-l / 2 + k * 0.6, 0, k - d / 2, place(leaf(0, part), minus(Y), Z, 0, 0, part * total / 2)), lip = new T.Group();
      if (part < 1) { const over = total * (1 - part); lip.position.z = part * total; lip.add(place(leaf(part, 1), minus(Y), Z, 0, 0, over / 2)); tuck.add(lip); }
      // and a small one from each long side, folded in behind the others
      const small = [1, -1].map(s => {
        const far = h * 0.2, shape = new T.Shape(), a = in2 / 2; shape.moveTo(-a, 0); shape.lineTo(a, 0); shape.lineTo(a, -far * 0.45); shape.lineTo(a * 0.72, -far); shape.lineTo(-a * 0.72, -far); shape.lineTo(-a, -far * 0.45);
        const geo = new T.ExtrudeGeometry(shape, { depth: k * 0.7, bevelEnabled: false }), n = new T.Mesh(geo, [pale, raw]), in1 = new T.Mesh(new T.ShapeGeometry(shape), raw); in1.rotation.y = Math.PI; in1.position.z = -0.0008;
        const both = new T.Group().add(n, in1);
        return { s, n: turn(-l / 2 + k * 2.2, s * (h / 2 - k), 0, place(both, minus(Z).multiplyScalar(-s), Y.clone().multiplyScalar(s), 0, 0, 0)) };
      });
      shadows(g);
      const at = [lies ? 0 : (h - (pack.stands || pack.h)) / 2, lies ? (d - pack.t) / 2 : 0], way = (l + pack.w) / 2 + d, node = new T.Group().add(g), stand = new T.Group().add(node);
      if (tall) stand.rotation.z = -Math.PI / 2;
      const ease = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); }, slide = p => ease((p - 0.36) / 0.4);
      function open(p) {
        const up = ease(p / 0.2), down = ease((p - 0.13) / 0.2), wide = ease((p - 0.24) / 0.14), gone = ease((p - 0.72) / 0.17);
        node.visible = gone < 1; if (tall) node.position.x = (pack.w - l) / 2; else node.position.set(way * (slide(p) * 0.5 + gone * 0.15), ...at);
        outer.rotation.y = up * 2.55; tuck.rotation.y = -down * 1.55; lip.rotation.y = Math.PI / 2 * (1 - 0.94 * ease((p - 0.1) / 0.16));
        for (const { s, n } of small) n.rotation.z = -s * wide * 2;
        for (const m of mats) { m.transparent = gone > 0; m.opacity = 1 - gone; m.depthWrite = gone < 0.5; }
        g.traverse(n => { if (n.isMesh) n.castShadow = gone < 0.4; });
      }
      const hold = p => { const back = ease((p - 0.74) / 0.26); return tall ? [0, k + (way * slide(p) - k) * (1 - back)] : [-way * 0.5 * slide(p) * (1 - back), k * (1 - back)]; };
      const room = lies;   // it is seen from high up, so its depth takes height too
      open(0);
      const size = (w, high) => Object.assign(lies ? { w, h: high, t: h } : { w, h, t: high }, { room });
      if (tall) return { node: stand, open, hold, lies, w: h, h: l, t: d, travel: { w: h, h: l + pack.w * 1.1, t: d }, tilt: 0.3 };
      return { node, open, hold, lies, w: l, h: lies ? d : h, t: lies ? h : d, travel: size(l + pack.w * 0.9, d * 1.5), room, tilt: lies ? 0.75 : 0.3 };
    }

    /** A 3D file, moved to the middle and scaled to the size of the rest. */
    function model(object) {
      const bb = new T.Box3().setFromObject(object), size = bb.getSize(new T.Vector3()), mid = bb.getCenter(new T.Vector3());
      const s = 1 / (Math.max(size.x, size.y, size.z) || 1), g = new T.Group(), n = new T.Group();
      // plastic, wood and painted reflections have lower metalness and higher roughness than this, and keep their look
      object.traverse(o => { for (const m of [].concat(o.material || [])) if (m.isMeshStandardMaterial && !m.envMap && (m.metalness > 0.5 || m.roughness < 0.2)) { m.envMap = studio(); m.envMapIntensity = m.metalness > 0.5 ? 1.5 : 0.7; } });
      object.position.sub(mid); n.add(object); n.scale.setScalar(s); g.add(n);
      return { node: shadows(g), w: size.x * s, h: size.y * s, t: size.z * s };
    }
    return { book, block, sheet, print, parcel, roll, bag, crate, card, tag, letter, model };
  }

  async function readModel(T, name, blob) {
    const kind = (/\.([^.]+)$/.exec(name) || [])[1].toLowerCase(), [cls, file] = LOADERS[kind] || [];
    if (!cls) throw new Error('Filtypen kan ikke vises i 3D.');
    if (!T[cls]) await script(file);
    const grey = () => new T.MeshStandardMaterial({ color: new T.Color('#b9b4a8').convertSRGBToLinear(), roughness: 0.65, side: T.DoubleSide });
    if (kind === 'glb') {
      const data = await blob.arrayBuffer(), bad = () => new Error('GLB-filen kunne ikke leses.');
      // The loader never answers for a compression it has no decoder for, so the file's own list is read first.
      let head;
      try { head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, new DataView(data).getUint32(12, true)))); } catch (e) { throw bad(); }
      if ((head.extensionsRequired || []).some(x => /draco|basisu|meshopt/i.test(x))) throw new Error('GLB-filen er komprimert på en måte appen ikke kan lese. Eksporter den uten komprimering (Draco, Meshopt, KTX2).');
      const g = await new Promise((ok, no) => new T.GLTFLoader().parse(data, '', ok, no)).catch(() => { throw bad(); });
      return g.scene || g.scenes[0];
    }
    if (kind === 'stl') {
      const geo = new T.STLLoader().parse(await blob.arrayBuffer());
      geo.computeVertexNormals();   // many programs leave the file's own normals empty
      const m = new T.Mesh(geo, grey()), g = new T.Group();
      m.rotation.x = -Math.PI / 2;   // drawing and printing programs have z upwards
      g.add(m); return g;
    }
    const o = new T.OBJLoader().parse(await blob.text());
    o.traverse(n => { if (n.isMesh) n.material = grey(); });
    return o;
  }

  // ------------------------------------------------------------------ the screen

  async function open(thing) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cv = el('canvas', { class: 'v3-canvas', tabindex: '0', role: 'img', 'aria-label': thing.title + ' i 3D. Dra for å snu, eller bruk piltastene.' });
    const msg = el('p', { class: 'v3-msg', role: 'status' }, 'Bygger 3D-visningen …');
    const tabs = el('div', { class: 'v3-tabs', role: 'group', 'aria-label': 'Hva som vises' });
    const act = el('button', { class: 'btn primary', type: 'button' }); act.hidden = true;
    const round = el('button', { class: 'btn', type: 'button', onclick: () => turnRound() }, 'Snu'); round.hidden = true;
    const ov = el('div', { class: 'overlay v3', role: 'dialog', 'aria-label': thing.title + ' i 3D' },
      el('div', { class: 'ob' }, el('span', {}, thing.title), el('button', { class: 'btn small', type: 'button', onclick: () => ov.remove() }, 'Lukk')),
      el('div', { class: 'v3-stage' }, cv, msg), el('div', { class: 'v3-bar' }, el('div', { class: 'v3-acts' }, act, round), tabs));
    ov.addEventListener('keydown', e => { if (e.key === 'Escape') ov.remove(); });
    document.body.append(ov);
    cv.focus({ preventScroll: true });
    const fail = e => { msg.hidden = false; msg.textContent = e && e.message || 'Kunne ikke vises i 3D på denne enheten.'; };

    let renderer;
    try {
      await load();
      if (!ov.isConnected) return;
      renderer = new window.THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    } catch (e) { return fail(null); }
    const T = window.THREE;
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(32, 1, 0.05, 40);
    const sun = new T.DirectionalLight(0xfff6e8, 0.62); sun.position.set(-1.1, 4, 2.4); sun.castShadow = true;
    sun.shadow.mapSize.setScalar(thing.paper ? 2048 : 1024); sun.shadow.radius = 5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.01;
    Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 9 });
    const rim = new T.DirectionalLight(0xdfe8ff, 0.3); rim.position.set(2.5, 1.2, -3);
    const sky = new T.HemisphereLight(0xffffff, 0xcfc6b8, 0.66); scene.add(sky, sun, rim);
    const under = new T.DirectionalLight(0xfffaf2, 0); scene.add(under);   // follows the eye when a thing is seen from below
    const floor = new T.Mesh(new T.PlaneGeometry(12, 12), new T.ShadowMaterial({ opacity: 0.2 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const controls = new T.OrbitControls(camera, cv);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
    const make = shapes(T, renderer);
    let ro = null;

    // ---- what there is to show
    const image = async (slot, upright) => thing.sides[slot] ? canvasOf(await Straighten.image(await thing.load(slot)), upright) : null;
    const optional = p => p.catch(() => null);
    const S = { stage: '', tilt: null, wrapP: 0, wrapTo: 0, cardP: 0, cardTo: 0, outP: 1, boxP: 0, boxTo: 0, spin: 0, turned: false, next: '' };
    let inner = null, parcel = null, crate = null, loose = null, card = null, letter = null, across = false;
    const models = thing.models.map(m => ({ name: m.name, load: m.load, shape: null }));
    let innerModel = null;
    try {
      const [front, spine, back, top, wrap, wrapSide, wrapRight, wrapBack, wrapEnd, wrapTop, envelope, cf, ci, cb, foil, ship, shipBack, shipTop, shipBottom, shipEnd, shipFar, shipFlap, photo] = await Promise.all([
        optional(image('front')), optional(image('spine', true)), optional(image('back')), optional(image('top')), optional(image('wrap')), optional(image('wrapSide', true)), optional(image('wrapRight', true)), optional(image('wrapBack')), optional(image('wrapEnd')), optional(image('wrapTop')), optional(image('envelope')),
        optional(image('card')), optional(image('cardIn')), optional(image('cardBack')), optional(image('cardFoil')),
        ...['ship', 'shipBack', 'shipTop', 'shipBottom', 'shipEnd', 'shipFar', 'shipFlap'].map(k => optional(image(k))),
        thing.photo ? optional(thing.photo().then(Straighten.image).then(i => canvasOf(i))) : null]);
      if (cf) Object.assign(cf, { glitter: thing.glitter, foil });
      if (document.fonts) await Promise.race([Promise.all(['600 40px "EB Garamond"', 'italic 500 40px "EB Garamond"', ...(thing.book ? window.Penguin.FONTS : [])].map(f => document.fonts.load(f, 'aū'))).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
      // a Penguin Classic without pictures of its spine and back gets them in the series' own design
      const penguin = thing.book && !models.length && !(front && spine && back) ? window.Penguin.dress(front || photo, thing) : null;
      const cover = front || penguin && penguin.front || (thing.book ? photo || blank(700, 1000, (x, w, h) => { x.fillStyle = '#7E1820'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4efe2'; x.textAlign = 'center'; x.font = '600 64px "EB Garamond",Georgia,serif'; thing.title.split(/\s+/).reduce((l, t) => { const c = l[l.length - 1]; if (c && (c + ' ' + t).length < 18) l[l.length - 1] = c + ' ' + t; else l.push(t); return l; }, []).slice(0, 8).forEach((t, k) => x.fillText(t, w / 2, 260 + k * 76, w - 80)); }) : null);
      const flat = c => blank(8, 8, x => { x.fillStyle = css(edgeColour(c)); x.fillRect(0, 0, 8, 8); });
      // a book with a 3D file of its own is that model, not one put together from its pictures
      if (thing.book && models.length) try { models[0].shape = make.model(await readModel(T, models[0].name, await models[0].load())); innerModel = models[0]; inner = innerModel.shape; } catch (e) { /* shown from its pictures, and the file's own stage says what is wrong */ }
      if (inner) { /* made from its file */ }
      else if (penguin) inner = make.book(cover, spine || penguin.spine, back || penguin.back, true);
      else if (cover && thing.book) inner = make.book(cover, spine || plainSpine(cover, thing.title, thing.author, Math.max(0.05, Math.min(0.32, (thing.pages || 280) / 2400))), back || flat(cover));
      else if (cover && thing.folds) inner = make.sheet(cover, back, thing.folds);
      else if (cover) inner = make.block(cover, spine, back || flat(cover), top);
      else if (wrap && models.length) { innerModel = models[0]; innerModel.shape = make.model(await readModel(T, innerModel.name, await innerModel.load())); inner = innerModel.shape; }
      else if (wrap && photo) inner = make.print(photo);
      // a book wrapped with its long side across: it lies on its side in the paper, and is stood up once that is off
      across = !!(wrap && inner && thing.book && !thing.bag && !thing.roll && wrap.width > wrap.height && inner.h > inner.w);
      const fits = inner && inner.pack || inner;
      if (wrap) parcel = thing.bag ? make.bag(wrap, wrapSide, wrapBack, fits, cf, thing.paper) : thing.roll ? make.roll(wrap, wrapBack, fits, thing.bow, cf, thing.paper) : make.parcel(wrap, wrapSide, wrapBack, wrapEnd, across ? { w: inner.h, h: inner.w, t: inner.t } : fits, thing.bow, (thing.simpleBow || thing.twine) && ci ? null : cf, { paper: thing.paper, right: wrapRight, top: wrapTop, twine: thing.twine, envelope, simple: thing.simpleBow, long: thing.longBow });
      // both sides and no inside: a card that is not folded
      if (cf && cb && !ci) card = make.tag(cf, cb);
      else if (cf || ci) card = make.card(cf || blank(700, 1000, (x, w, h) => { x.fillStyle = '#f7f4ec'; x.fillRect(0, 0, w, h); }), ci, cb, thing);
      if (card && envelope) letter = make.letter(envelope, card);
      const pack = parcel || inner;
      if (ship && pack) {
        const lies = !!(parcel && parcel.lie), hung = parcel && cf && (thing.bag || thing.roll || thing.bow || envelope) && !((thing.simpleBow || thing.twine) && ci && !envelope);
        let load = pack;
        // a card that does not hang on the parcel lay beside it in the box, unless it has an envelope and came by itself
        if (card && !hung && !envelope) {
          const n = cf && cb && !ci ? make.tag(cf, cb) : make.card(cf || blank(70, 100, (x, w, h) => { x.fillStyle = '#f7f4ec'; x.fillRect(0, 0, w, h); }), ci, cb, thing), gap = pack.w * 0.07, view = pack.view || pack, w = pack.w + gap + n.closed.w;
          n.open(0, 1); n.mats = []; n.node.traverse(o => n.mats.push(...[].concat(o.material || []))); n.node.position.set(-(pack.w + n.closed.w) / 2 - gap, lies ? 0 : (n.closed.h - pack.h) / 2, lies ? 0.012 - pack.t / 2 : 0);
          loose = Object.assign(n, { shift: (n.closed.w + gap) / 2 });
          load = { w, h: Math.max(pack.h, n.closed.h), t: pack.t, stands: pack.h, view: Object.assign({}, view, { w, h: lies ? view.h : Math.max(view.h, n.closed.h) }) };
          loose.view = load.view;
        }
        crate = make.crate({ front: ship, back: shipBack, top: shipTop, bottom: shipBottom, end: shipEnd, far: shipFar, flap: shipFlap }, load, lies);
      }
    } catch (e) { if (!parcel && !card && !inner && !models.length) { fail(e); return end(); } }

    const stages = [];
    if (crate) stages.push(['box', 'Esken']);
    if (parcel) stages.push(['wrap', 'Innpakket']);
    if (inner) stages.push(['inner', thing.book ? 'Boken' : parcel ? 'Gaven' : 'Tingen']);
    if (letter) stages.push(['letter', 'Konvolutten']);
    if (card) stages.push(['card', 'Kortet']);
    const rest = models.filter(m => m !== innerModel);
    const called = name => { const c = (/\(([^()]{2,24})\)\.[^.]+$/.exec(name) || [])[1]; return c && c[0].toUpperCase() + c.slice(1); };   // «Tittel (uten bånd).glb» gives «Uten bånd»
    rest.forEach((m, k) => stages.push(['model' + k, called(m.name) || (rest.length > 1 ? 'Modell ' + (k + 1) : '3D-modell')]));
    if (!stages.length) { fail(new Error('Bildene til 3D-visningen finnes ikke i mappen.')); return end(); }

    const gift = new T.Group(), held = new T.Group(); if (inner) held.add(inner.node); if (parcel) held.add(parcel.node); if (loose) held.add(loose.node); gift.add(held); if (crate) gift.add(crate.node); scene.add(gift);
    if (card) scene.add(card.node); if (letter) scene.add(letter.node);
    const size = () => S.stage === 'letter' ? letter.view(0) : S.stage === 'card' ? letter && letter.view(S.outP) || (S.cardTo ? card : Object.assign({}, card, card.closed)) : S.stage.startsWith('model') ? rest[Number(S.stage.slice(5))].shape || { w: 1, h: 1, t: 1 } : S.stage === 'box' ? crate : S.stage === 'wrap' ? loose && loose.view || parcel.view || parcel : inner;

    // ---- the camera keeps its angle and moves in or out so the thing fits
    let fitTo = 4;
    const midY = o => o.h / 2;
    const away = o => { const tan = Math.tan(camera.fov * Math.PI / 360), across = Math.hypot(o.w, o.t); return Math.max(o.h * 1.22 / 2 / tan, across * 1.16 / 2 / tan / camera.aspect, o.room ? across * 1.02 / 2 / tan : 0) + across * 0.3; };
    function fit() {
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      fitTo = away(size());
      controls.minDistance = fitTo * 0.3; controls.maxDistance = fitTo * 2.2; moving = true;
    }
    let moving = true;
    function look(angle, up) { const d = camera.position.distanceTo(controls.target) || fitTo; camera.position.set(Math.sin(angle) * Math.cos(up), Math.sin(up), Math.cos(angle) * Math.cos(up)).multiplyScalar(d).add(controls.target); }

    async function show(id, first) {
      const was = S.stage;
      S.next = '';
      // the card that lay in the box comes out of it first
      if (id === 'card' && was === 'box' && loose && !still) { await show(parcel ? 'wrap' : 'inner'); S.next = 'card'; return; }
      S.stage = id;
      [...tabs.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
      // on a narrow screen the row of tabs may be wider than the screen
      const on = tabs.querySelector('[aria-pressed=true]'); if (on) tabs.scrollLeft = on.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
      msg.hidden = true;
      const unpacks = x => x === 'box' || x === 'wrap' || x === 'inner';
      gift.visible = unpacks(id);
      if (card) card.node.visible = id === 'card';
      if (letter) { letter.node.visible = false; if (id === 'letter') letter.open(0); }
      rest.forEach((m, k) => { if (m.shape) m.shape.node.visible = id === 'model' + k; });
      if (id.startsWith('model')) {
        const m = rest[Number(id.slice(5))];
        if (!m.shape) {
          msg.hidden = false; msg.textContent = 'Åpner ' + m.name + ' …';
          try { m.shape = make.model(await readModel(T, m.name, await m.load())); scene.add(m.shape.node); }
          catch (e) { if (S.stage === id) fail(e); return; }
          if (S.stage !== id) { m.shape.node.visible = false; return; }
          msg.hidden = true;
        }
      }
      S.wrapTo = id === 'wrap' || id === 'box' && parcel ? 0 : 1; S.boxTo = id === 'box' ? 0 : 1;
      // Only between the box, the wrapped parcel and what is in it is there something to see happen.
      const watch = !still && unpacks(id) && unpacks(was);
      if (!watch) { S.wrapP = S.wrapTo; S.boxP = S.boxTo; }
      // what comes out of a parcel that was turned over shows its front
      S.spin = watch ? (S.spin + (S.turned ? Math.PI : 0)) % (2 * Math.PI) : 0; S.turned = false;
      if (id !== 'card' || letter) S.cardTo = S.cardP = 0;
      // it comes out of its envelope each time it is asked for
      S.outP = id === 'card' && letter && !still ? 0 : 1;
      const opens = id === 'card' && was === 'letter' && !still;
      if (opens) {
        // seen from behind it is not turned first: the envelope and the camera go half a round together, which looks the same
        const v = camera.position.clone().sub(controls.target);
        if (v.z < 0) { S.outP = 0.34; v.x = -v.x; v.z = -v.z; camera.position.copy(controls.target).add(v); }
        S.spin = 0.3 - Math.atan2(v.x, v.z);
      }
      if (letter && id === 'card') letter.open(S.outP);
      // a box with a picture of its top is seen a little from above
      const up = id === 'inner' && inner.tilt || id === 'wrap' && parcel.tilt || id === 'box' && crate.tilt || 0.2; S.tilt = watch || opens ? up : null;
      if (!watch && !opens) { controls.target.set(0, midY(size()), 0); look(id === 'card' ? 0.3 : -0.5, up); }
      fit(); label();
      if (!watch && !opens || first) { const d = camera.position.clone().sub(controls.target).setLength(fitTo * (first && !still ? 1.35 : 1)); camera.position.copy(controls.target).add(d); }
    }
    function label() {
      const text = S.stage === 'box' ? 'Åpne esken' : S.stage === 'wrap' && inner ? 'Pakk opp' : S.stage === 'inner' && parcel ? 'Pakk inn igjen' : S.stage === 'inner' && crate ? 'Legg i esken igjen' : S.stage === 'letter' ? 'Ta ut kortet' : S.stage === 'card' ? (card.turns ? 'Snu kortet' : S.cardTo ? 'Lukk kortet' : 'Åpne kortet') : '';
      act.hidden = !text; act.textContent = text; round.hidden = S.stage === 'card' && !!card.turns;
    }
    /** Shows the other side: the underside of what lies down, the back of what stands. */
    function turnRound() {
      const lies = (S.stage === 'box' || S.stage === 'wrap') && parcel && parcel.lie;
      if (lies) { S.tilt = camera.position.y > controls.target.y ? -0.85 : 0.75; moving = true; }
      S.turned = !S.turned; S.spin = (S.spin + Math.PI) % (2 * Math.PI);   // round as well as over, so what is written there stands the right way up
    }
    function press() {
      if (S.stage === 'box') show(parcel ? 'wrap' : 'inner');
      else if (S.stage === 'wrap' && inner) show('inner');
      else if (S.stage === 'inner' && (parcel || crate)) show(parcel ? 'wrap' : 'box');
      else if (S.stage === 'letter') show('card');
      else if (S.stage === 'card') { if (S.outP < 1) { S.outP = 1; letter.open(1); } S.cardTo = S.cardTo ? 0 : 1; if (still) S.cardP = S.cardTo; if (S.cardTo) look(0, 0.12); fit(); label(); }
    }
    act.addEventListener('click', press);
    if (stages.length > 1) for (const [id, name] of stages) tabs.append(el('button', { type: 'button', 'data-id': id, onclick: () => { if (S.stage !== id || id === 'card' && letter) show(id); } }, name));

    // a press on the parcel or the card does the same as the button; a drag turns it
    let down = null; const ray = new T.Raycaster();
    cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; moving = false; S.spin = 0; });
    cv.addEventListener('wheel', () => { moving = false; }, { passive: true });
    cv.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const r = cv.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
      if (S.stage === 'card' && S.outP < 1 ? ray.intersectObject(letter.node, true).length : S.stage === 'card' && ray.intersectObject(card.node, true).length) return press();
      if (S.stage === 'letter' && ray.intersectObject(letter.node, true).length) return press();
      if (S.stage !== 'wrap' && S.stage !== 'box') return;
      if (loose && S.stage === 'wrap' && ray.intersectObject(loose.node, true).length) return show('card');
      const hit = ray.intersectObject(gift, true)[0];
      // the envelope on the parcel comes closer, still closed
      if (hit) { if (letter && S.stage === 'wrap' && hit.object.userData.envelope) show('letter'); else press(); }
    });
    cv.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const v = camera.position.clone().sub(controls.target); v.applyAxisAngle(new T.Vector3(0, 1, 0), e.key === 'ArrowLeft' ? 0.22 : -0.22); camera.position.copy(controls.target).add(v); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault(); moving = false;
        const v = camera.position.clone().sub(controls.target), a = new T.Spherical().setFromVector3(v); a.phi += e.key === 'ArrowUp' ? -0.2 : 0.2; a.makeSafe(); camera.position.copy(controls.target).add(v.setFromSpherical(a));
      }
      else if (e.key === 'Enter') { e.preventDefault(); press(); }
      else if (e.key === '+' || e.key === '-') { moving = false; const v = camera.position.clone().sub(controls.target); v.multiplyScalar(e.key === '+' ? 0.88 : 1.14).clampLength(controls.minDistance, controls.maxDistance); camera.position.copy(controls.target).add(v); }
    });
    ro = new ResizeObserver(fit); ro.observe(cv);

    const toward = (v, to, step) => v < to ? Math.min(to, v + step) : Math.max(to, v - step);
    function frame(dt) {
      // out of the box before it is unwrapped, and wrapped again before it goes back
      const boxes = crate && S.boxP !== S.boxTo && (S.boxTo === 1 || S.wrapP === S.wrapTo);
      if (boxes) S.boxP = toward(S.boxP, S.boxTo, dt / 3.8);
      else if (S.wrapP !== S.wrapTo) S.wrapP = toward(S.wrapP, S.wrapTo, dt / 2.6);
      if (S.next && S.boxP === 1) show(S.next);
      if (crate) {
        const soft = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
        crate.open(S.boxP); const [out, lift] = crate.hold(S.boxP), gone = !loose ? 1 : parcel ? soft(S.wrapP / 0.2) : soft((S.boxP - 0.8) / 0.2);
        held.position.set(out + (loose ? loose.shift * (1 - gone) : 0), crate.lies ? 0 : lift, crate.lies ? lift : 0); held.visible = S.boxP > 0.05;
        if (loose) { loose.node.visible = gone < 1; for (const m of loose.mats) { m.transparent = gone > 0; m.opacity = 1 - gone; } }
      }
      if (S.cardP !== S.cardTo) S.cardP = toward(S.cardP, S.cardTo, dt / 1.3);
      if (parcel) { parcel.open(S.wrapP); if (inner) inner.node.visible = S.wrapP > (parcel.from || 0); if (inner && parcel.hold) inner.node.position.y = S.wrapP < 1 ? parcel.hold(S.wrapP) : 0; }
      if (inner && inner.unfold) inner.unfold(Math.max(0, (S.wrapP - 0.5) / 0.5));
      if (letter && S.stage === 'card' && S.outP < 1) {
        const was = letter.view(S.outP); S.outP = Math.min(1, S.outP + dt / 3.6); letter.open(S.outP);
        if (letter.view(S.outP) !== was) fit();
      } else if (card) { card.open(S.cardP); card.node.position.y = card.closed.h / 2 + (card.h > card.closed.h ? S.cardP * card.closed.h / 2 : 0); }
      const lie = parcel && parcel.lie ? parcel.lie(S.wrapP) : 0, up = Math.max(0, Math.min(1, (S.wrapP - 0.72) / 0.28)), rise = across ? up * up * (3 - 2 * up) : S.wrapP < 1 ? 0 : 1, stood = parcel && inner ? midY(parcel) + (midY(inner) - midY(parcel)) * rise : midY(parcel || inner || { h: 1 });
      if (across) inner.node.rotation.z = (1 - rise) * Math.PI / 2;
      // over a parcel on the table the lamp stands low behind it, so folds and ribbon stand out
      if (thing.paper) { sun.position.set(-1.1 - 0.9 * lie, 4 - 1.7 * lie, 2.4 - 3.6 * lie); sun.intensity = 0.62 + 0.8 * lie; sky.intensity = 0.66 - 0.36 * lie; }
      gift.rotation.x = -lie * Math.PI / 2; gift.position.y = lie ? stood * Math.sin((1 - lie) * Math.PI / 2) + parcel.t / 2 * Math.cos((1 - lie) * Math.PI / 2) : stood;
      if (S.stage.startsWith('model')) { const s = rest[Number(S.stage.slice(5))].shape; if (s) s.node.position.y = midY(s); }
      const k = Math.min(1, dt * 4), v = camera.position.clone().sub(controls.target);
      if (S.spin) { const a = still ? S.spin : Math.sign(S.spin) * Math.min(Math.abs(S.spin), dt * (0.5 + 3 * Math.abs(Math.sin(S.spin / 2)))); v.applyAxisAngle(new T.Vector3(0, 1, 0), a); S.spin -= a; }
      const busy = S.wrapP > 0.02 && S.wrapP < 0.98 && S.wrapP !== S.wrapTo && !boxes, far = boxes && S.boxP > 0.1 && S.boxP < 0.86 ? crate.travel : busy && parcel.travel && S.wrapP < 0.8 ? parcel.travel : null;
      controls.target.y += (midY(far || size()) - controls.target.y) * k;
      if (moving) {
        const d = v.length(), n = d + ((far ? away(far) : fitTo * (busy && !parcel.travel ? 1.35 : 1)) - d) * k; v.setLength(n);
        if (S.tilt !== null) { const flat = Math.hypot(v.x, v.z), now = Math.atan2(v.y, flat), to = now + (S.tilt - now) * k * 0.6; v.set(v.x / flat * Math.cos(to) * n, Math.sin(to) * n, v.z / flat * Math.cos(to) * n); }
      }
      camera.position.copy(controls.target).add(v);
      under.intensity = 0.85 * Math.min(1, Math.max(0, -v.y / v.length()) * 2.5); under.position.copy(v).setLength(3);
      controls.update(); renderer.render(scene, camera);
    }
    function end() {
      if (ro) ro.disconnect();
      scene.traverse(n => { if (n.geometry) n.geometry.dispose(); for (const m of [].concat(n.material || [])) { for (const key of Object.keys(m)) if (m[key] && m[key].isTexture) m[key].dispose(); m.dispose(); } });
      controls.dispose(); renderer.dispose(); renderer.forceContextLoss();
    }
    await show(stages[0][0], true);
    let last = performance.now();
    (function tick(now) {
      if (!ov.isConnected) return end();
      frame(Math.min(0.05, Math.max(0, (now - last) / 1000))); last = now;
      requestAnimationFrame(tick);
    })(last);
  }

  // [load], [shapes] and the rest are for the gifts laid out together (gifts3d.js).
  window.View3D = { open, load, shapes, canvasOf, blank, el };
})();
