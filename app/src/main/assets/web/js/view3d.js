/* Inventarium — a thing in 3D: a book or box built from photos of its sides, a gift in its wrapping that can be
 * unwrapped, the card that came with it, and 3D files (GLB, STL, OBJ) from a scanner app or a drawing program.
 *
 * View3D.open(thing): thing = { title, author, book, giver, lapp, load(slot) → Promise<Blob>, sides: {slot: true},
 *   photo: Promise-returning function or null, models: [{ name, load }] }. The slots are Model.SIDES.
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
  function canvasOf(im, upright) {
    const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height, s = Math.min(1, 2048 / Math.max(W, H));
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
    const s = blank(1, 1, x => x.drawImage(c, 0, 0, Math.max(1, c.width * 0.06), c.height, 0, 0, 1, 1));
    return [...s.getContext('2d').getImageData(0, 0, 1, 1).data].slice(0, 3);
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

    /** A plain box with photos of its sides; the far side mirrors the near one. */
    function block(front, spine, back) {
      const h = 1, w = front.width / front.height, t = Math.max(0.01, Math.min(3, spine.width / spine.height));
      const cap = plain(css(edgeColour(front)), 0.7), s = paint(spine, 0.6);
      return { node: shadows(box(w, h, t, [s, s, cap, cap, paint(front, 0.6), paint(back, 0.6)], 0, 0, 0)), w, h, t };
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
     */
    function parcel(front, sideC, backC, inner) {
      const h = inner ? inner.h * 1.03 : 1, w = Math.max(h * front.width / front.height, inner ? inner.w * 1.02 : 0);
      const t = Math.max(sideC ? h * sideC.width / sideC.height : inner ? inner.t * 1.12 : w * 0.3, inner ? inner.t + 0.012 : 0.02);
      const face = texture(front), out = { roughness: 0.38, side: T.FrontSide }, white = plain('#f1ede4', 0.95, { side: T.BackSide });
      const paper = new T.MeshStandardMaterial(Object.assign({ map: face }, out));
      const sideM = sideC ? paint(sideC, 0.38) : paper, backM = paint(backC || paperBack(front), 0.38);
      const mats = [paper, sideM, backM, white];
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
        const sp = sideC ? panel(t, h, sideM, 0, 0, 1, 1) : s < 0 ? panel(t, h, paper, e, 0, 0, 1) : panel(t, h, paper, 1, 0, 1 - e, 1);
        sp.rotation.y = s * Math.PI / 2; sp.position.z = t / 2; side.add(sp);
        const door = hinge(0, 0, t);
        const dp = panel(w / 2, h, paper, s < 0 ? 0 : 0.5, 0, s < 0 ? 0.5 : 1, 1); dp.position.x = -s * w / 4; door.add(dp);
        side.add(door); g.add(side);
        return { side, door, s };
      });
      const flaps = [-1, 1].map(s => {
        const f = hinge(0, s * h / 2, -t / 2);
        const p = s > 0 ? panel(w, t, paper, 0, 1, 1, 1 - ev) : panel(w, t, paper, 0, ev, 1, 0);
        p.rotation.x = -s * Math.PI / 2; p.position.z = t / 2; f.add(p); g.add(f);
        return { f, s };
      });
      shadows(g);
      const ease = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
      function open(p) {
        const a = ease(p / 0.45), b = ease((p - 0.3) / 0.4), gone = ease((p - 0.75) / 0.25);
        doors.forEach(({ side, door, s }) => { door.rotation.y = s * a * Math.PI / 2; side.rotation.y = s * b * Math.PI / 2; });
        flaps.forEach(({ f, s }) => { f.rotation.x = -s * b * Math.PI / 2; });
        g.position.z = -gone * 0.35;
        for (const m of mats) { m.transparent = gone > 0; m.opacity = 1 - gone; m.depthWrite = gone < 0.5; }
        g.visible = gone < 1;
        g.traverse(n => { if (n.isMesh) n.castShadow = gone < 0.4; });
      }
      open(0);
      return { node: g, w, h, t, open };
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
      const bm = new T.Mesh(new T.PlaneGeometry(w, h), back ? paint(back, 0.85) : white); bm.rotation.y = Math.PI; bm.position.set(cx, cy, -k * 1.5 - 0.0008); g.add(bm);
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
    return { book, block, print, parcel, card, model };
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
    const S = { stage: '', wrapP: 0, wrapTo: 0, cardP: 0, cardTo: 0 };
    let inner = null, parcel = null, card = null;
    const models = thing.models.map(m => ({ name: m.name, load: m.load, shape: null }));
    let innerModel = null;
    try {
      const [front, spine, back, wrap, wrapSide, wrapBack, cf, ci, cb, photo] = await Promise.all([
        optional(image('front')), optional(image('spine', true)), optional(image('back')), optional(image('wrap')), optional(image('wrapSide', true)), optional(image('wrapBack')),
        optional(image('card')), optional(image('cardIn')), optional(image('cardBack')),
        thing.photo ? optional(thing.photo().then(Straighten.image).then(i => canvasOf(i))) : null]);
      if (document.fonts) await Promise.race([Promise.all(['600 40px "EB Garamond"', 'italic 500 40px "EB Garamond"'].map(f => document.fonts.load(f))).catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
      const cover = front || (thing.book ? photo || blank(700, 1000, (x, w, h) => { x.fillStyle = '#7E1820'; x.fillRect(0, 0, w, h); x.fillStyle = '#f4efe2'; x.textAlign = 'center'; x.font = '600 64px "EB Garamond",Georgia,serif'; thing.title.split(/\s+/).reduce((l, t) => { const c = l[l.length - 1]; if (c && (c + ' ' + t).length < 18) l[l.length - 1] = c + ' ' + t; else l.push(t); return l; }, []).slice(0, 8).forEach((t, k) => x.fillText(t, w / 2, 260 + k * 76, w - 80)); }) : null);
      const flat = c => blank(8, 8, x => { x.fillStyle = css(edgeColour(c)); x.fillRect(0, 0, 8, 8); });
      if (cover && thing.book) inner = make.book(cover, spine || plainSpine(cover, thing.title, thing.author, Math.max(0.05, Math.min(0.32, (thing.pages || 280) / 2400))), back || flat(cover));
      else if (cover) inner = make.block(cover, spine || blank(120, 1000, (x, w, h) => { x.fillStyle = css(edgeColour(cover)); x.fillRect(0, 0, w, h); }), back || flat(cover));
      else if (wrap && models.length) { innerModel = models[0]; innerModel.shape = make.model(await readModel(T, innerModel.name, await innerModel.load())); inner = innerModel.shape; }
      else if (wrap && photo) inner = make.print(photo);
      if (wrap) parcel = make.parcel(wrap, wrapSide, wrapBack, inner);
      if (cf || ci) card = make.card(cf || blank(700, 1000, (x, w, h) => { x.fillStyle = '#f7f4ec'; x.fillRect(0, 0, w, h); }), ci, cb, thing);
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
    const size = () => S.stage === 'card' ? (S.cardTo ? card : Object.assign({}, card, card.closed)) : S.stage.startsWith('model') ? rest[Number(S.stage.slice(5))].shape || { w: 1, h: 1, t: 1 } : S.stage === 'wrap' ? parcel : inner;

    // ---- the camera keeps its angle and moves in or out so the thing fits
    let fitTo = 4;
    const midY = o => o.h / 2;
    function fit() {
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      const o = size(), tan = Math.tan(camera.fov * Math.PI / 360), across = Math.hypot(o.w, o.t);
      fitTo = Math.max(o.h * 1.22 / 2 / tan, across * 1.16 / 2 / tan / camera.aspect) + across * 0.3;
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
      if (!watch) { controls.target.set(0, midY(size()), 0); look(id === 'card' ? 0.3 : -0.5, 0.2); }
      fit(); label();
      if (!watch || first) { const d = camera.position.clone().sub(controls.target).setLength(fitTo * (first && !still ? 1.35 : 1)); camera.position.copy(controls.target).add(d); }
    }
    function label() {
      const text = S.stage === 'wrap' && inner ? 'Pakk opp' : S.stage === 'inner' && parcel ? 'Pakk inn igjen' : S.stage === 'card' ? (S.cardTo ? 'Lukk kortet' : 'Åpne kortet') : '';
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
      if (parcel) { parcel.open(S.wrapP); if (inner) inner.node.visible = S.wrapP > 0; }
      if (card) { card.open(S.cardP); card.node.position.y = card.closed.h / 2 + (card.h > card.closed.h ? S.cardP * card.closed.h / 2 : 0); }
      gift.position.y = midY(parcel && S.wrapP < 1 ? parcel : inner || { h: 1 });
      if (S.stage.startsWith('model')) { const s = rest[Number(S.stage.slice(5))].shape; if (s) s.node.position.y = midY(s); }
      const k = Math.min(1, dt * 4), v = camera.position.clone().sub(controls.target);
      controls.target.y += (midY(size()) - controls.target.y) * k;
      if (moving) { const d = v.length(), n = d + (fitTo * (S.wrapP > 0.02 && S.wrapP < 0.98 && S.wrapP !== S.wrapTo ? 1.35 : 1) - d) * k; v.setLength(n); }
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

  window.View3D = { open };
})();
