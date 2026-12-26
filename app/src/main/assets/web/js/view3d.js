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

    /** A bound book, standing: boards, spine and a block of pages set in a little from the boards. */
    function book(front, spine, back) {
      const h = 1, w = front.width / front.height, t = Math.max(0.02, Math.min(0.6, spine.width / spine.height));
      const col = css(edgeColour(front)), edge = plain(col, 0.8), inner = plain('#efe9dc', 0.95);
      const b = Math.min(0.014, t * 0.16), lip = 0.014, g = new T.Group();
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
    function parcel(front, sideC, backC, endC, inner, bow, tag) {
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
    function roll(front, backC, inner, bow, tag) {
      const a = front.width / front.height, h = inner ? Math.max(inner.h * 1.22, inner.w * 1.2 / a) : a > 1 ? 1.3 / a : 1, w = h * a;
      const t = inner ? Math.max(h * 0.5, inner.t * 1.32) : h * 0.7, cap = Math.min(0.25, t / 2 / w), N = 48, M = 28, white = plain('#f1ede4', 0.95, { side: T.BackSide });
      const paper = paint(front, 0.42), backM = paint(backC || paperBack(front), 0.42), mats = [paper, backM, white];
      const ease = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
      const pow = (v, n) => Math.sign(v) * Math.pow(Math.abs(v), n);
      /** The paper at u along the parcel and the angle q from the front round over the top; [out] is a little outside it. */
      const at = (u, q, out) => {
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
        satins.forEach((m, k) => { const x = (k - (many - 1) / 2) * step; n.add(strip(q => ({ p: at(0.5 + x / w, q * Math.PI * 2, 0.01), a: new T.Vector3(1, 0, 0) }), wide, 96, m)); });
        return n;
      };
      shadows(g);
      const tie = bow ? ribbon(w, h * 1.1, t * 1.02, bow, tag, round) : null, node = tie ? new T.Group().add(g, tie.node) : g;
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
    function bag(front, sideC, backC, inner, tag) {
      const rw = front.width / front.height, rt = sideC ? sideC.width / sideC.height : 0.36;
      const h = inner ? Math.max(inner.h * 1.2, inner.w * 1.08 / rw, inner.t * 1.12 / rt) : 1, w = h * rw, t = h * rt;
      const N = 14, col = css(edgeColour(front)), white = plain('#f1ede4', 0.95, { side: T.BackSide });
      const paper = paint(front, 0.5), sideM = sideC ? paint(sideC, 0.5) : paper, backM = paint(backC || front, 0.5), base = plain(col, 0.7, { side: T.DoubleSide });
      const cord = plain(css(accent(front)), 0.6), mats = [paper, sideM, backM, white, base, cord], g = new T.Group(), sheets = [];
      /** A strip of paper from the floor to the mouth; at(u, v, mouth) places it, and it shows the picture from u0 to u1. */
      const sheet = (mat, u0, u1, at) => {
        const geo = new T.PlaneGeometry(1, 1, 1, N), uv = geo.attributes.uv, grid = [];
        for (let k = 0; k < uv.count; k++) { grid.push([uv.getX(k), uv.getY(k)]); uv.setX(k, u0 + (u1 - u0) * uv.getX(k)); }
        g.add(new T.Mesh(geo, mat), new T.Mesh(geo, white)); sheets.push({ geo, grid, at });
      };
      const swell = v => { const x = Math.max(0, (v - 0.42) / 0.58); return x * x * (3 - 2 * x) * 0.4 + x * 0.6; };
      const depth = (v, mouth) => t * (1 - swell(v) * (1 - mouth));
      const crease = d => Math.sqrt(Math.max(0, t * t - d * d)) / 2;
      sheet(paper, 0, 1, (u, v, m) => [(u - 0.5) * w, (v - 0.5) * h, depth(v, m) / 2]);
      sheet(backM, 0, 1, (u, v, m) => [(0.5 - u) * w, (v - 0.5) * h, -depth(v, m) / 2]);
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
      const left = half(true); if (sideways) left.rotation.y = Math.PI; else left.rotation.x = Math.PI; left.position.set(cx, cy, k / 2 - 0.0008); lid.add(left);
      g.add(lid);
      const node = new T.Group(); node.add(shadows(g));
      function open(p) {
        const s = p * p * (3 - 2 * p), ang = 0.12 + s * 2.72;
        if (sideways) lid.rotation.y = -ang; else lid.rotation.x = -ang;
        g.position.set(sideways ? -w / 2 * (1 - s) : 0, sideways ? 0 : h / 2 * (1 - s), 0);
      }
      open(0);
      return { node, w: sideways ? w * 2 : w, h: sideways ? h : h * 2, t: 0.1, closed: { w, h }, open };
    }

    /** A 3D file, moved to the middle and scaled to the size of the rest. */
    function model(object) {
      const bb = new T.Box3().setFromObject(object), size = bb.getSize(new T.Vector3()), mid = bb.getCenter(new T.Vector3());
      const s = 1 / (Math.max(size.x, size.y, size.z) || 1), g = new T.Group(), n = new T.Group();
      object.position.sub(mid); n.add(object); n.scale.setScalar(s); g.add(n);
      return { node: shadows(g), w: size.x * s, h: size.y * s, t: size.z * s };
    }
    return { book, block, print, parcel, roll, bag, card, tag, model };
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
    const cv = el('canvas', { class: 'v3-canvas', tabindex: '0', role: 'img', 'aria-label': thing.title + ' i 3D. Dra for å snu, eller bruk venstre og høyre piltast.' });
    const msg = el('p', { class: 'v3-msg', role: 'status' }, 'Bygger 3D-visningen …');
    const tabs = el('div', { class: 'v3-tabs', role: 'group', 'aria-label': 'Hva som vises' });
    const act = el('button', { class: 'btn primary', type: 'button' }); act.hidden = true;
    const ov = el('div', { class: 'overlay v3', role: 'dialog', 'aria-label': thing.title + ' i 3D' },
      el('div', { class: 'ob' }, el('span', {}, thing.title), el('button', { class: 'btn small', type: 'button', onclick: () => ov.remove() }, 'Lukk')),
      el('div', { class: 'v3-stage' }, cv, msg), el('div', { class: 'v3-bar' }, act, tabs));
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
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.01;
    Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 9 });
    const rim = new T.DirectionalLight(0xdfe8ff, 0.3); rim.position.set(2.5, 1.2, -3);
    scene.add(new T.HemisphereLight(0xffffff, 0xcfc6b8, 0.66), sun, rim);
    const floor = new T.Mesh(new T.PlaneGeometry(12, 12), new T.ShadowMaterial({ opacity: 0.2 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const controls = new T.OrbitControls(camera, cv);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false; controls.maxPolarAngle = Math.PI * 0.62;
    const make = shapes(T, renderer);
    let ro = null;

    // ---- what there is to show
    const image = async (slot, upright) => thing.sides[slot] ? canvasOf(await Straighten.image(await thing.load(slot)), upright) : null;
    const optional = p => p.catch(() => null);
    const S = { stage: '', tilt: null, wrapP: 0, wrapTo: 0, cardP: 0, cardTo: 0 };
    let inner = null, parcel = null, card = null;
    const models = thing.models.map(m => ({ name: m.name, load: m.load, shape: null }));
    let innerModel = null;
    try {
      const [front, spine, back, top, wrap, wrapSide, wrapBack, wrapEnd, cf, ci, cb, photo] = await Promise.all([
        optional(image('front')), optional(image('spine', true)), optional(image('back')), optional(image('top')), optional(image('wrap')), optional(image('wrapSide', true)), optional(image('wrapBack')), optional(image('wrapEnd')),
        optional(image('card')), optional(image('cardIn')), optional(image('cardBack')),
        thing.photo ? optional(thing.photo().then(Straighten.image).then(i => canvasOf(i))) : null]);
      if (cf) cf.glitter = thing.glitter;
      if (document.fonts) await Promise.race([Promise.all(['600 40px "EB Garamond"', 'italic 500 40px "EB Garamond"'].map(f => document.fonts.load(f))).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
      const cover = front || (thing.book ? photo || blank(700, 1000, (x, w, h) => { x.fillStyle = '#7E1820'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4efe2'; x.textAlign = 'center'; x.font = '600 64px "EB Garamond",Georgia,serif'; thing.title.split(/\s+/).reduce((l, t) => { const c = l[l.length - 1]; if (c && (c + ' ' + t).length < 18) l[l.length - 1] = c + ' ' + t; else l.push(t); return l; }, []).slice(0, 8).forEach((t, k) => x.fillText(t, w / 2, 260 + k * 76, w - 80)); }) : null);
      const flat = c => blank(8, 8, x => { x.fillStyle = css(edgeColour(c)); x.fillRect(0, 0, 8, 8); });
      if (cover && thing.book) inner = make.book(cover, spine || plainSpine(cover, thing.title, thing.author, Math.max(0.05, Math.min(0.32, (thing.pages || 280) / 2400))), back || flat(cover));
      else if (cover) inner = make.block(cover, spine, back || flat(cover), top);
      else if (wrap && models.length) { innerModel = models[0]; innerModel.shape = make.model(await readModel(T, innerModel.name, await innerModel.load())); inner = innerModel.shape; }
      else if (wrap && photo) inner = make.print(photo);
      if (wrap) parcel = thing.bag ? make.bag(wrap, wrapSide, wrapBack, inner, cf) : thing.roll ? make.roll(wrap, wrapBack, inner, thing.bow, cf) : make.parcel(wrap, wrapSide, wrapBack, wrapEnd, inner, thing.bow, cf);
      // both sides and no inside: a card that is not folded
      if (cf && cb && !ci) card = make.tag(cf, cb);
      else if (cf || ci) card = make.card(cf || blank(700, 1000, (x, w, h) => { x.fillStyle = '#f7f4ec'; x.fillRect(0, 0, w, h); }), ci, cb, thing);
    } catch (e) { if (!parcel && !card && !inner && !models.length) { fail(e); return end(); } }

    const stages = [];
    if (parcel) stages.push(['wrap', 'Innpakket']);
    if (inner) stages.push(['inner', thing.book ? 'Boken' : parcel ? 'Gaven' : 'Tingen']);
    if (card) stages.push(['card', 'Kortet']);
    const rest = models.filter(m => m !== innerModel);
    rest.forEach((m, k) => stages.push(['model' + k, rest.length > 1 ? 'Modell ' + (k + 1) : '3D-modell']));
    if (!stages.length) { fail(new Error('Bildene til 3D-visningen finnes ikke i mappen.')); return end(); }

    const gift = new T.Group(); if (inner) gift.add(inner.node); if (parcel) gift.add(parcel.node); scene.add(gift);
    if (card) scene.add(card.node);
    const size = () => S.stage === 'card' ? (S.cardTo ? card : Object.assign({}, card, card.closed)) : S.stage.startsWith('model') ? rest[Number(S.stage.slice(5))].shape || { w: 1, h: 1, t: 1 } : S.stage === 'wrap' ? parcel.view || parcel : inner;

    // ---- the camera keeps its angle and moves in or out so the thing fits
    let fitTo = 4;
    const midY = o => o.h / 2;
    const away = o => { const tan = Math.tan(camera.fov * Math.PI / 360), across = Math.hypot(o.w, o.t); return Math.max(o.h * 1.22 / 2 / tan, across * 1.16 / 2 / tan / camera.aspect) + across * 0.3; };
    function fit() {
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      fitTo = away(size());
      controls.minDistance = fitTo * 0.3; controls.maxDistance = fitTo * 2.2; moving = true;
    }
    let moving = true;
    function look(angle, up) { const d = camera.position.distanceTo(controls.target) || fitTo; camera.position.set(Math.sin(angle) * Math.cos(up), Math.sin(up), Math.cos(angle) * Math.cos(up)).multiplyScalar(d).add(controls.target); }

    async function show(id, first) {
      const was = S.stage; S.stage = id;
      [...tabs.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
      msg.hidden = true;
      gift.visible = id === 'wrap' || id === 'inner';
      if (card) card.node.visible = id === 'card';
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
      S.wrapTo = id === 'wrap' ? 0 : 1;
      // Only from the wrapped parcel to what is in it, and back, is there something to see happen.
      const watch = !still && (id === 'wrap' || id === 'inner') && (was === 'wrap' || was === 'inner');
      if (!watch) S.wrapP = S.wrapTo;
      if (id !== 'card') S.cardTo = S.cardP = 0;
      // a box with a picture of its top is seen a little from above
      const up = id === 'inner' && inner.tilt || id === 'wrap' && parcel.tilt || 0.2; S.tilt = watch ? up : null;
      if (!watch) { controls.target.set(0, midY(size()), 0); look(id === 'card' ? 0.3 : -0.5, up); }
      fit(); label();
      if (!watch || first) { const d = camera.position.clone().sub(controls.target).setLength(fitTo * (first && !still ? 1.35 : 1)); camera.position.copy(controls.target).add(d); }
    }
    function label() {
      const text = S.stage === 'wrap' && inner ? 'Pakk opp' : S.stage === 'inner' && parcel ? 'Pakk inn igjen' : S.stage === 'card' ? (card.turns ? 'Snu kortet' : S.cardTo ? 'Lukk kortet' : 'Åpne kortet') : '';
      act.hidden = !text; act.textContent = text;
    }
    function press() {
      if (S.stage === 'wrap' && inner) show('inner');
      else if (S.stage === 'inner' && parcel) show('wrap');
      else if (S.stage === 'card') { S.cardTo = S.cardTo ? 0 : 1; if (still) S.cardP = S.cardTo; if (S.cardTo) look(0, 0.12); fit(); label(); }
    }
    act.addEventListener('click', press);
    if (stages.length > 1) for (const [id, name] of stages) tabs.append(el('button', { type: 'button', 'data-id': id, onclick: () => { if (S.stage !== id) show(id); } }, name));

    // a press on the parcel or the card does the same as the button; a drag turns it
    let down = null; const ray = new T.Raycaster();
    cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; moving = false; });
    cv.addEventListener('wheel', () => { moving = false; }, { passive: true });
    cv.addEventListener('pointerup', e => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const r = cv.getBoundingClientRect();
      ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
      if ((S.stage === 'wrap' || S.stage === 'card') && ray.intersectObject(S.stage === 'wrap' ? gift : card.node, true).length) press();
    });
    cv.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); const v = camera.position.clone().sub(controls.target); v.applyAxisAngle(new T.Vector3(0, 1, 0), e.key === 'ArrowLeft' ? 0.22 : -0.22); camera.position.copy(controls.target).add(v); }
      else if (e.key === 'Enter') { e.preventDefault(); press(); }
      else if (e.key === '+' || e.key === '-') { moving = false; const v = camera.position.clone().sub(controls.target); v.multiplyScalar(e.key === '+' ? 0.88 : 1.14).clampLength(controls.minDistance, controls.maxDistance); camera.position.copy(controls.target).add(v); }
    });
    ro = new ResizeObserver(fit); ro.observe(cv);

    const toward = (v, to, step) => v < to ? Math.min(to, v + step) : Math.max(to, v - step);
    function frame(dt) {
      if (S.wrapP !== S.wrapTo) S.wrapP = toward(S.wrapP, S.wrapTo, dt / 2.6);
      if (S.cardP !== S.cardTo) S.cardP = toward(S.cardP, S.cardTo, dt / 1.3);
      if (parcel) { parcel.open(S.wrapP); if (inner) inner.node.visible = S.wrapP > (parcel.from || 0); if (inner && parcel.hold) inner.node.position.y = S.wrapP < 1 ? parcel.hold(S.wrapP) : 0; }
      if (card) { card.open(S.cardP); card.node.position.y = card.closed.h / 2 + (card.h > card.closed.h ? S.cardP * card.closed.h / 2 : 0); }
      const lie = parcel && parcel.lie ? parcel.lie(S.wrapP) : 0, stood = midY(parcel && S.wrapP < 1 ? parcel : inner || { h: 1 });
      gift.rotation.x = -lie * Math.PI / 2; gift.position.y = lie ? stood * Math.sin((1 - lie) * Math.PI / 2) + parcel.t / 2 * Math.cos((1 - lie) * Math.PI / 2) : stood;
      if (S.stage.startsWith('model')) { const s = rest[Number(S.stage.slice(5))].shape; if (s) s.node.position.y = midY(s); }
      const k = Math.min(1, dt * 4), v = camera.position.clone().sub(controls.target);
      const busy = S.wrapP > 0.02 && S.wrapP < 0.98 && S.wrapP !== S.wrapTo, far = busy && parcel.travel && S.wrapP < 0.8 ? parcel.travel : null;
      controls.target.y += (midY(far || size()) - controls.target.y) * k;
      if (moving) {
        const d = v.length(), n = d + ((far ? away(far) : fitTo * (busy && !parcel.travel ? 1.35 : 1)) - d) * k; v.setLength(n);
        if (S.tilt !== null) { const flat = Math.hypot(v.x, v.z), now = Math.atan2(v.y, flat), to = now + (S.tilt - now) * k * 0.6; v.set(v.x / flat * Math.cos(to) * n, Math.sin(to) * n, v.z / flat * Math.cos(to) * n); }
      }
      camera.position.copy(controls.target).add(v);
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
