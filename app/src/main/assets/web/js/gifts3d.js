/* Inventarium — the gifts of one occasion laid out together in 3D: under the Christmas tree, or beside the birthday
 * cake. A press on a gift tells what it is and who gave it, and from there it can be unwrapped (view3d.js) or opened.
 *
 * Gifts3D.open(events, at): events = [{ kind: 'jul' | 'bursdag' | 'annet', name: "Jul 2026", gifts: [gift] }], at is the one shown first,
 *   gift = { title, giver, book, three: a thing for View3D.open or null, go(): opens the gift's own page }.
 *
 * A gift with photos of its wrapping looks as it did; the others get wrapping paper made here. The tree and the cake are
 * drawn by the code, so nothing is loaded but three.js and the gifts' own pictures.
 */
(function () {
  'use strict';
  const { el, blank, canvasOf } = window.View3D;

  /** Numbers that look random but are the same each time, so a tree stays the same tree. */
  function dice(seed) { let s = seed % 2147483646 + 1; return () => (s = s * 16807 % 2147483647) / 2147483647; }
  const hash = t => { let n = 7; for (const c of String(t)) n = (n * 31 + c.charCodeAt(0)) >>> 0; return n; };

  // ------------------------------------------------------------------ paper for gifts nobody photographed

  const PAPERS = {
    jul: [['#8E1B26', '#F0E3C4', 'stars', 'Gull'], ['#1F4A35', '#E9DDBE', 'trees', 'Rød'], ['#EFE6D2', '#A8202B', 'stripes', 'Rød'], ['#23395B', '#F2F0EA', 'dots', 'Sølv'], ['#C9A24A', '#8E1B26', 'dots', 'Rød']],
    bursdag: [['#2F6F8F', '#F6E3A1', 'dots', 'Gull'], ['#F2C84B', '#C2413A', 'stripes', 'Rød'], ['#D9665B', '#FFF1DC', 'dots', 'Hvit'], ['#5B8C5A', '#F7EFD8', 'stripes', 'Hvit'], ['#F3EBDD', '#2F6F8F', 'stars', 'Blå']],
  };
  function star(x, cx, cy, r, points, inner) { x.beginPath(); for (let k = 0; k < points * 2; k++) { const a = k * Math.PI / points - Math.PI / 2, q = k % 2 ? r * inner : r; x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.closePath(); x.fill(); }
  function paper([ground, ink, kind], w, h) {
    return blank(w, h, x => {
      x.fillStyle = ground; x.fillRect(0, 0, w, h); x.fillStyle = ink;
      if (kind === 'stripes') { x.translate(w / 2, h / 2); x.rotate(0.6); for (let k = -900; k < 900; k += 56) { x.fillRect(k, -900, 14, 1800); x.fillRect(k + 22, -900, 4, 1800); } return; }
      const step = 64;
      for (let r = 0; r * step < h + step; r++) for (let c = 0; c * step < w + step; c++) {
        const cx = c * step + (r % 2 ? step / 2 : 0), cy = r * step + 20;
        if (kind === 'dots') { x.beginPath(); x.arc(cx, cy, 9, 0, 7); x.fill(); }
        else if (kind === 'stars') star(x, cx, cy, (r + c) % 3 ? 9 : 16, 5, 0.42);
        else for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(cx, cy - 22 + k * 10); x.lineTo(cx + 8 + k * 4, cy - 6 + k * 10); x.lineTo(cx - 8 - k * 4, cy - 6 + k * 10); x.fill(); }
      }
    });
  }
  /** The tag on such a gift: "Fra" and who. */
  function label(giver) {
    return blank(420, 250, (x, w, h) => {
      x.fillStyle = '#FBF6EA'; x.fillRect(0, 0, w, h); x.strokeStyle = '#A8202B'; x.lineWidth = 6; x.strokeRect(14, 14, w - 28, h - 28);
      x.fillStyle = '#2E2A1E'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = 'italic 500 44px "EB Garamond",Georgia,serif'; x.fillText('Fra', w / 2, 100);
      let s = 62; do { x.font = 'italic 500 ' + s + 'px "EB Garamond",Georgia,serif'; s -= 3; } while (s > 26 && x.measureText(giver).width > w - 60);
      x.fillText(giver, w / 2, 172, w - 50);
    });
  }

  /** One gift as it lies on the floor: { node, w, h, d }, standing on y = 0 with its front up (or towards the viewer, for a bag). */
  async function parcelOf(T, make, gift, kind, max, nr) {
    const t = gift.three, rnd = dice(hash(gift.title)), pic = async (slot, upright) => {
      if (!t || !t.sides[slot]) return null;
      try { return canvasOf(await Straighten.image(await t.load(slot)), upright, max); } catch (e) { return null; }
    };
    const wrap = await pic('wrap');
    let shape, lies = true;
    if (wrap) {
      const [side, right, back, end, top, envelope, card] = await Promise.all([pic('wrapSide', true), t.paper ? pic('wrapRight', true) : null, t.roll || t.bag ? pic('wrapBack') : null, pic('wrapEnd'), t.paper ? pic('wrapTop') : null, t.twine || t.longBow ? pic('envelope') : null, pic('card')]);
      if (card) card.glitter = t.glitter;
      if (t.bag) { shape = make.bag(wrap, side, back, null, card, t.paper); lies = false; }
      else if (t.roll) shape = make.roll(wrap, back, null, t.bow, card, t.paper);
      else shape = make.parcel(wrap, side, back || wrap, end, null, t.bow, (t.simpleBow || t.twine) && t.sides.cardIn ? null : card, { paper: t.paper, right, top, twine: t.twine, envelope, simple: t.simpleBow, long: t.longBow });
    } else {
      const set = PAPERS[kind] || PAPERS.bursdag, p = set[nr % set.length];
      const ratio = gift.book ? 0.68 : 0.72 + rnd() * 0.5, deep = gift.book ? 0.14 : 0.3 + rnd() * 0.35;
      const front = paper(p, Math.round(512 * ratio), 512);
      shape = make.parcel(front, paper(p, Math.max(32, Math.round(512 * deep)), 512), front, paper(p, front.width, Math.max(32, Math.round(512 * deep))), null, [window.Model.BOWS[p[3]]], gift.giver ? label(gift.giver) : null);
    }
    const g = new T.Group(), turned = new T.Group(), high = lies ? shape.t : shape.h;
    turned.add(shape.node); if (lies) turned.rotation.x = -Math.PI / 2; turned.position.y = high / 2; g.add(turned);
    const s = (lies ? 0.7 : 0.66) * (0.92 + rnd() * 0.16) / Math.max(shape.w, shape.h);
    g.scale.setScalar(s);
    return { node: g, w: shape.w * s, h: high * s, d: (lies ? shape.h : shape.t) * s };
  }

  // ------------------------------------------------------------------ the scenery

  function scenery(T, renderer, kind) {
    const lin = c => new T.Color(c).convertSRGBToLinear();
    const mat = (c, rough, more) => new T.MeshStandardMaterial(Object.assign({ color: lin(c), roughness: rough }, more));
    const tex = c => { const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t; };
    const g = new T.Group(), moves = [], rnd = dice(2412);
    const add = (geo, m, x, y, z, to) => { const n = new T.Mesh(geo, m); n.position.set(x, y, z); n.castShadow = n.receiveShadow = true; (to || g).add(n); return n; };
    const many = (geo, m, list, colours) => {
      const n = new T.InstancedMesh(geo, m, list.length); list.forEach((o, k) => { n.setMatrixAt(k, o); if (colours) n.setColorAt(k, colours[k]); });
      n.castShadow = n.receiveShadow = true; g.add(n); return n;
    };
    const V = (x, y, z) => new T.Vector3(x, y, z), at = (p, q, s) => new T.Matrix4().compose(p, q || new T.Quaternion(), typeof s === 'number' ? V(s, s, s) : s || V(1, 1, 1));
    const glowMap = tex(blank(64, 64, x => { const r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64); }));
    const glow = (points, colour, size, alpha) => {
      const geo = new T.BufferGeometry().setFromPoints(points), m = new T.PointsMaterial({ map: glowMap, color: lin(colour), size, transparent: true, opacity: alpha, depthWrite: false, blending: T.AdditiveBlending });
      g.add(new T.Points(geo, m)); return m;
    };

    /** The floor fades out, so the room has no edge. */
    function floor(draw, size) {
      const c = blank(1024, 1024, (x, w, h) => {
        draw(x, w, h);
        const r = x.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w / 2); r.addColorStop(0, '#000'); r.addColorStop(1, 'rgba(0,0,0,0)');
        x.globalCompositeOperation = 'destination-in'; x.fillStyle = r; x.fillRect(0, 0, w, h);
      });
      const n = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshStandardMaterial({ map: tex(c), roughness: 0.75, transparent: true })); n.rotation.x = -Math.PI / 2; n.receiveShadow = true; g.add(n);
    }
    const boards = (x, w, h) => {
      const rows = 26, bh = h / rows;
      for (let r = 0; r < rows; r++) for (let c = -1; c < 5; c++) {
        const bw = w / 4, bx = c * bw + (r * 0.37 % 1) * bw, l = 27 + rnd() * 8;
        x.fillStyle = 'hsl(' + (24 + rnd() * 5) + ',42%,' + l + '%)'; x.fillRect(bx, r * bh, bw, bh);
        for (let k = 0; k < 5; k++) { x.fillStyle = 'rgba(30,14,6,' + rnd() * 0.16 + ')'; x.fillRect(bx, r * bh + rnd() * bh, bw, 1 + rnd() * 1.5); }
        x.fillStyle = 'rgba(15,7,3,.6)'; x.fillRect(bx, r * bh, bw, 1.6); x.fillRect(bx, r * bh, 1.6, bh);
      }
    };
    const round = (r, h, m, y, steps = 64) => add(new T.CylinderGeometry(r, r, h, steps), m, 0, y + h / 2, 0);

    // ---- the tree: a trunk, branches spiralling up it, each set with twigs of needles
    function tree() {
      const H = 2.75, foot = 0.34, R = 1.02;
      floor(boards, 9);
      const skirt = blank(512, 512, (x, w) => { const ring = (r, c) => { x.fillStyle = c; x.beginPath(); x.arc(w / 2, w / 2, w / 2 * r, 0, 7); x.fill(); }; ring(1, '#C59A3A'); ring(0.955, '#8E1B26'); ring(0.86, '#C59A3A'); ring(0.845, '#8E1B26'); x.fillStyle = '#E8D3A0'; for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; star(x, w / 2 + Math.cos(a) * w * 0.453, w / 2 + Math.sin(a) * w * 0.453, 9, 5, 0.42); } });
      const sk = new T.Mesh(new T.CircleGeometry(1.12, 72), new T.MeshStandardMaterial({ map: tex(skirt), roughness: 0.95 })); sk.rotation.x = -Math.PI / 2; sk.position.y = 0.006; sk.receiveShadow = true; g.add(sk);
      const bark = mat('#4A3020', 0.95);
      add(new T.CylinderGeometry(0.012, 0.062, H - 0.05, 10), bark, 0, (H - 0.05) / 2, 0);
      add(new T.CylinderGeometry(0.13, 0.17, 0.13, 24), mat('#6E1620', 0.6), 0, 0.065, 0);

      // a twig: needles all round a stem along +y, one long
      const pos = [], NEEDLES = 34;
      for (let k = 0; k < NEEDLES; k++) {
        const y = 0.02 + k / NEEDLES * 0.9, a = k * 2.4, long = 0.3 * (1.12 - y * 0.55), out = [Math.cos(a), Math.sin(a)], wide = 0.02;
        pos.push(-out[1] * wide, y, out[0] * wide, out[1] * wide, y, -out[0] * wide, out[0] * long, y + 0.24, out[1] * long);
      }
      pos.push(-0.02, 0, 0, 0.02, 0, 0, 0, 1.12, 0, 0, 0, -0.02, 0, 0, 0.02, 0, 1.12, 0);
      const twig = new T.BufferGeometry(); twig.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); twig.computeVertexNormals();
      const twigs = [], greens = [], tips = [], up = V(0, 1, 0), BRANCHES = 190;
      const green = [lin('#1C4A2B'), lin('#2A6A3A'), lin('#3B7F45')];
      for (let b = 0; b < BRANCHES; b++) {
        const f = b / (BRANCHES - 1), y = foot + (H - foot - 0.16) * (1 - Math.pow(1 - f, 1.25)), v = (y - foot) / (H - foot);
        const a = b * 2.39996 + rnd() * 0.3, long = R * Math.pow(1 - v, 0.86) * (0.8 + rnd() * 0.26) + 0.05, rise = -0.16 + v * 0.75 + (rnd() - 0.5) * 0.16;
        const dir = V(Math.cos(a), 0, Math.sin(a)), across = V(-dir.z, 0, dir.x);
        const bend = q => dir.clone().multiplyScalar(long * q).add(V(0, y + long * (rise * q + 0.16 * q * q), 0));
        const n = Math.max(1, Math.round(long / 0.115));
        for (let k = 0; k <= n; k++) {
          const q = n ? 0.16 + 0.8 * k / n : 0.5, p = bend(q), along = bend(q + 0.05).sub(p).normalize(), size = 0.16 + 0.1 * (1 - v);
          for (const side of k === n ? [0] : [-1, 1]) {
            const d = along.clone().addScaledVector(across, side * (0.75 + rnd() * 0.3)).add(V(0, (rnd() - 0.45) * 0.3, 0)).normalize();
            twigs.push(at(p, new T.Quaternion().setFromUnitVectors(up, d), size * (0.85 + rnd() * 0.35)));
            greens.push(green[0].clone().lerp(green[2], Math.min(1, q * 0.75 + rnd() * 0.25)));
          }
        }
        tips.push({ p: bend(0.98), v, a });
      }
      many(twig, new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: T.DoubleSide }), twigs, greens);

      // baubles hang from the tips, bigger at the bottom
      const balls = [], hues = [], colours = ['#B3202C', '#D2A63C', '#B3202C', '#E9E2D2', '#8E1B26'].map(lin), caps = [];
      tips.forEach(({ p, v }, k) => { if (rnd() > 0.3 || v > 0.93) return; const r = 0.052 - v * 0.02, c = p.clone().add(V(0, -r * 1.15, 0)).multiply(V(0.97, 1, 0.97)); balls.push(at(c, null, r)); caps.push(at(c.clone().add(V(0, r * 1.02, 0)), null, r)); hues.push(colours[balls.length % colours.length]); });
      many(new T.SphereGeometry(1, 24, 18), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22, metalness: 0.1 }), balls, hues);
      many(new T.CylinderGeometry(0.2, 0.24, 0.24, 10), mat('#C9A24A', 0.35), caps);

      // two strings of lights, which twinkle by turns
      const strings = [[], []];
      for (let k = 0; k < 130; k++) { const f = k / 129, v = Math.pow(f, 0.85), a = f * Math.PI * 2 * 8.5, r = (R * Math.pow(1 - v, 0.86) + 0.05) * 0.86; strings[k % 2].push(V(Math.cos(a) * r, foot + 0.02 + (H - foot - 0.2) * v + Math.sin(k * 1.7) * 0.02, Math.sin(a) * r)); }
      for (const [k, s] of strings.entries()) {
        const bulbs = many(new T.SphereGeometry(0.011, 8, 6), new T.MeshBasicMaterial({ color: lin('#FFE9B8') }), s.map(p => at(p))); bulbs.castShadow = false;
        const m = glow(s, '#FFC46B', 0.17, 0.7);
        moves.push(t => { m.opacity = 0.55 + 0.28 * Math.sin(t * 1.3 + k * Math.PI); });
      }
      // the star
      const sh = new T.Shape(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 + Math.PI / 2, r = k % 2 ? 0.062 : 0.15; sh[k ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
      const st = add(new T.ExtrudeGeometry(sh, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.012, bevelSegments: 2 }), mat('#E2B23F', 0.3, { emissive: lin('#7A4E10') }), 0, H + 0.08, -0.009); st.castShadow = false;
      glow([V(0, H + 0.08, 0)], '#FFD27A', 0.75, 0.5);
      return { h: H + 0.22, r: R, clear: h => h > 0.36 ? 1 : 0.92, look: 1.12 };
    }

    // ---- the cake on its stand, with candles that burn
    function cake() {
      floor((x, w, h) => { x.fillStyle = '#E9DCC4'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(168,32,43,.16)'; x.lineWidth = 5; for (const r of [0.3, 0.315]) { x.beginPath(); x.arc(w / 2, h / 2, w * r, 0, 7); x.stroke(); } }, 7);
      const china = mat('#FBF8F2', 0.25), cream = mat('#FFF6E6', 0.6), sponge = mat('#E8B96E', 0.9), berry = mat('#B3202C', 0.3), jam = mat('#8E1B26', 0.25), leaf = mat('#4F7E3F', 0.7, { side: T.DoubleSide });
      const lathe = (pts, m) => add(new T.LatheGeometry(pts.map(([a, b]) => new T.Vector2(a, b)), 72), m, 0, 0, 0);
      lathe([[0, 0], [0.3, 0], [0.31, 0.02], [0.12, 0.07], [0.07, 0.14], [0.09, 0.22], [0.2, 0.25], [0.66, 0.26], [0.7, 0.29], [0.7, 0.3], [0, 0.285]], china);
      const tier = (r, y, h) => {
        round(r * 0.985, h * 0.3, sponge, y); round(r * 0.99, h * 0.07, jam, y + h * 0.3); round(r * 0.985, h * 0.3, sponge, y + h * 0.37);
        // icing over the top and down the side, in uneven drips
        const n = 160, pos = [], idx = [], steps = 9, e = 0.02;
        for (let k = 0; k <= n; k++) {
          const a = k / n * Math.PI * 2, drip = h * (0.36 + 0.13 * Math.sin(a * 9) + 0.09 * Math.sin(a * 14 + 1) + 0.05 * Math.sin(a * 5 + 2));
          for (let s = 0; s <= steps; s++) {
            const q = s / steps, out = s === steps ? 0 : e * Math.min(1, 0.55 + Math.sin(q * Math.PI) * 0.6);
            const [rr, yy] = q < 0.2 ? [r - e + (e + out) * Math.sin(q / 0.2 * Math.PI / 2), y + h + e * Math.cos(q / 0.2 * Math.PI / 2) - e * 0.2] : [r + out, y + h - e * 0.2 - (q - 0.2) / 0.8 * drip];
            pos.push(Math.cos(a) * rr, yy, Math.sin(a) * rr); if (k && s) { const c = k * (steps + 1) + s, d = c - steps - 1; idx.push(c, d, c - 1, d, d - 1, c - 1); }
          }
        }
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        add(geo, mat('#FFF6E6', 0.5, { side: T.DoubleSide }), 0, 0, 0);
        const top = add(new T.CircleGeometry(r - e * 0.6, 72), cream, 0, y + h + e * 0.78, 0); top.rotation.x = -Math.PI / 2;
        // whipped cream round the foot
        const puffs = []; const c = Math.round(r * 46); for (let k = 0; k < c; k++) { const a = k / c * Math.PI * 2; puffs.push(at(V(Math.cos(a) * (r + 0.012), y + 0.024, Math.sin(a) * (r + 0.012)), null, V(0.036, 0.034, 0.036))); }
        many(new T.SphereGeometry(1, 14, 10), cream, puffs);
        return y + h + e * 0.78;
      };
      const y1 = tier(0.54, 0.29, 0.34), y2 = tier(0.34, y1, 0.28);
      // strawberries on the ledge, with their leaves
      const berries = [], leaves = [];
      for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2 + 0.1, p = V(Math.cos(a) * 0.445, y1 + 0.036, Math.sin(a) * 0.445); berries.push(at(p, new T.Quaternion().setFromEuler(new T.Euler(0, 0, 0)), V(0.043, 0.056, 0.043))); leaves.push(at(p.clone().add(V(0, 0.036, 0)), new T.Quaternion().setFromEuler(new T.Euler(0, a, 0)), 0.034)); }
      const bg = new T.SphereGeometry(1, 18, 14), bp = bg.attributes.position; for (let k = 0; k < bp.count; k++) { const s = 0.72 + 0.28 * Math.min(1, bp.getY(k) * 0.6 + 0.62); bp.setX(k, bp.getX(k) * s); bp.setZ(k, bp.getZ(k) * s); } bg.computeVertexNormals();
      many(bg, berry, berries); many(new T.ConeGeometry(1, 0.35, 5), leaf, leaves);
      const seeds = [], shades = [], tints = ['#B3202C', '#E0A92E', '#2F6F8F', '#5B8C5A'].map(lin);
      for (let k = 0; k < 150; k++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.31; seeds.push(at(V(Math.cos(a) * r, y2 + 0.004, Math.sin(a) * r), new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, rnd() * 6)), V(0.004, 0.02, 0.004))); shades.push(tints[k % 4]); }
      many(new T.CylinderGeometry(1, 1, 1, 6), new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), seeds, shades);
      const flames = [], wax = ['#F2C84B', '#D9665B', '#2F6F8F'].map(c => mat(c, 0.5)), wick = mat('#2A2420', 1), N = 7;
      const fl = new T.LatheGeometry([[0, 0], [0.010, 0.010], [0.0145, 0.024], [0.011, 0.042], [0.005, 0.062], [0, 0.078]].map(p => new T.Vector2(...p)), 14), fire = new T.MeshBasicMaterial({ color: lin('#FFD98A') });
      for (let k = 0; k < N; k++) {
        const a = k / N * Math.PI * 2 + 0.2, x = Math.cos(a) * 0.21, z = Math.sin(a) * 0.21;
        add(new T.CylinderGeometry(0.0125, 0.0125, 0.2, 14), wax[k % 3], x, y2 + 0.1, z); add(new T.CylinderGeometry(0.002, 0.002, 0.024, 5), wick, x, y2 + 0.21, z);
        const f = add(fl, fire, x, y2 + 0.212, z); f.castShadow = f.receiveShadow = false; flames.push(f);
      }
      const m = glow(flames.map(f => f.position.clone().add(V(0, 0.035, 0))), '#FFB347', 0.3, 0.6);
      moves.push(t => { flames.forEach((f, k) => { const w = Math.sin(t * 9 + k * 2.1) * 0.5 + Math.sin(t * 14.3 + k) * 0.5; f.scale.set(1 - w * 0.06, 1 + w * 0.12, 1 - w * 0.06); f.rotation.z = Math.sin(t * 2.3 + k) * 0.07; }); m.opacity = 0.55 + 0.08 * Math.sin(t * 8); });
      balloons([[-1.35, 1.75, -1.5, '#B3202C'], [-1.0, 2.05, -1.75, '#F2C84B'], [-1.62, 2.2, -1.8, '#2F6F8F'], [1.3, 1.9, -1.55, '#F2C84B'], [1.62, 1.6, -1.45, '#D9665B'], [1.05, 2.25, -1.85, '#5B8C5A']]);
      return { h: 2.1, r: 0.72, clear: () => 0.8, look: 0.68 };
    }

    /** Balloons on strings that gather at the floor behind the rest. */
    function balloons(list) {
      const geo = new T.SphereGeometry(1, 32, 24), p = geo.attributes.position; for (let k = 0; k < p.count; k++) { const y = p.getY(k), s = y < 0 ? 1 + y * 0.16 : 1; p.setXYZ(k, p.getX(k) * s, y * 1.18, p.getZ(k) * s); } geo.computeVertexNormals();
      for (const [x, y, z, c] of list) {
        const n = new T.Group(), foot = V(Math.sign(x) * 1.25, 0, -1.55), m = mat(c, 0.28); n.position.copy(foot); g.add(n);
        const top = V(x, y, z).sub(foot), b = add(geo, m, top.x, top.y, top.z, n); b.scale.setScalar(0.24); b.castShadow = false;
        add(new T.ConeGeometry(0.026, 0.04, 12), m, top.x, top.y - 0.295, top.z, n);
        const curve = new T.QuadraticBezierCurve3(V(0, 0, 0), V(top.x * 0.2, top.y * 0.6, top.z * 0.2), top.clone().add(V(0, -0.3, 0))), s = add(new T.TubeGeometry(curve, 24, 0.0035, 5), mat('#8A7A5A', 0.9), 0, 0, 0, n); s.castShadow = false;
        moves.push(t => { n.rotation.z = Math.sin(t * 0.6 + x * 3) * 0.018; n.rotation.x = Math.sin(t * 0.47 + x * 2) * 0.014; });
      }
    }
    function party() {
      floor((x, w, h) => { x.fillStyle = '#E9DCC4'; x.fillRect(0, 0, w, h); }, 7);
      balloons([[-1.35, 1.35, -1.5, '#B3202C'], [-1.0, 1.65, -1.75, '#F2C84B'], [1.3, 1.5, -1.55, '#2F6F8F'], [1.62, 1.2, -1.45, '#D9665B']]);
      return { h: 1.7, r: 0, clear: () => 0, look: 0.6 };
    }
    const spec = kind === 'jul' ? tree() : kind === 'bursdag' ? cake() : party();
    return Object.assign(spec, { node: g, move: t => { for (const m of moves) m(t); } });
  }

  /**
   * Where the next gift goes: the free spot nearest the middle and the front. [placed] holds { x, z, r } of those that lie there.
   */
  function spot(placed, r, clear) {
    let best = null;
    for (let ring = clear + (clear ? r * 0.45 : 0); ring < clear + 6; ring += 0.06) {
      if (best && ring > best.cost) break;
      const steps = ring < 0.05 ? 1 : 48;
      for (let k = 0; k < steps; k++) {
        const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) / steps * Math.PI * 2, x = Math.sin(a) * ring, z = Math.cos(a) * ring, cost = ring + Math.abs(a) * 0.38;
        if (best && cost >= best.cost) continue;
        if (placed.every(p => Math.hypot(p.x - x, p.z - z) > p.r + r)) best = { x, z, r, a, cost };
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ the screen

  async function open(events, first) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let ev = events[first || 0], run = 0, scene3 = null, chosen = null;
    const cv = el('canvas', { class: 'v3-canvas', tabindex: '0', role: 'img' });
    const msg = el('p', { class: 'v3-msg', role: 'status' }), cap = el('div', { class: 'g3-cap', 'aria-live': 'polite' }), acts = el('div', { class: 'g3-acts' }), tabs = el('div', { class: 'v3-tabs', role: 'group', 'aria-label': 'Gavene' });
    const title = events.length > 1 ? el('select', { class: 'g3-pick', 'aria-label': 'Anledning', onchange: e => { ev = events[Number(e.target.value)]; build(); } }, ...events.map((e, k) => { const o = el('option', { value: String(k) }, e.name); o.selected = e === ev; return o; })) : el('span', {}, ev.name);
    const ov = el('div', { class: 'overlay v3 g3', role: 'dialog', 'aria-label': 'Gavene i 3D' },
      el('div', { class: 'ob' }, title, el('button', { class: 'btn small', type: 'button', onclick: () => ov.remove() }, 'Lukk')),
      el('div', { class: 'v3-stage' }, cv, msg), el('div', { class: 'v3-bar' }, cap, acts, tabs));
    ov.addEventListener('keydown', e => { if (e.key === 'Escape') ov.remove(); });
    document.body.append(ov); cv.focus({ preventScroll: true });
    const say = t => { msg.hidden = !t; msg.textContent = t || ''; };
    ov.classList.toggle('jul', ev.kind === 'jul');
    say('Finner frem gavene …');

    let renderer;
    try {
      await window.View3D.load();
      if (!ov.isConnected) return;
      renderer = new window.THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    } catch (e) { return say('Kunne ikke vises i 3D på denne enheten.'); }
    const T = window.THREE, make = window.View3D.shapes(T, renderer);
    renderer.outputEncoding = T.sRGBEncoding; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const camera = new T.PerspectiveCamera(32, 1, 0.05, 60), controls = new T.OrbitControls(camera, cv);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false; controls.maxPolarAngle = Math.PI * 0.49;

    function drop(s) { s.scene.traverse(n => { if (n.geometry) n.geometry.dispose(); for (const m of [].concat(n.material || [])) { for (const k of Object.keys(m)) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); } if (n.isInstancedMesh) n.dispose(); }); }
    let user = false;
    /** The camera takes in the tree or cake and every gift. */
    function fit() {
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h || !scene3) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      const tan = Math.tan(camera.fov * Math.PI / 360), s = scene3, d = Math.max(s.place.h * 0.62 / tan, s.reach * 0.98 / tan / camera.aspect) + s.reach * 0.55;
      controls.minDistance = 1; controls.maxDistance = d * 1.8;
      if (!user) { controls.target.set(0, s.place.look, 0); const up = ev.kind === 'jul' ? 0.24 : 0.36; camera.position.set(Math.sin(-0.22) * Math.cos(up), Math.sin(up), Math.cos(-0.22) * Math.cos(up)).multiplyScalar(d).add(controls.target); }
    }

    async function build() {
      const mine = ++run, kind = ev.kind, dark = kind === 'jul';
      if (scene3) { drop(scene3); scene3 = null; }
      user = false; ov.classList.toggle('jul', dark); tabs.replaceChildren(); choose(null);
      cv.setAttribute('aria-label', ev.name + ': ' + ev.gifts.length + (ev.gifts.length === 1 ? ' gave' : ' gaver') + ' i 3D. Dra for å snu, eller bruk venstre og høyre piltast.');
      const scene = new T.Scene(), place = scenery(T, renderer, kind);
      const sun = new T.DirectionalLight(dark ? 0xffe2b8 : 0xfff6e8, dark ? 0.72 : 0.6); sun.position.set(-2.2, 5, 4.2); sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.012; Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 0.5, far: 14 });
      const rim = new T.DirectionalLight(dark ? 0xffb070 : 0xdfe8ff, 0.28); rim.position.set(3, 2, -3.5);
      scene.add(new T.HemisphereLight(dark ? 0xffe6c4 : 0xffffff, dark ? 0x6a4a34 : 0xcfc6b8, dark ? 0.5 : 0.64), sun, rim, place.node);
      const s = scene3 = { scene, place, gifts: [], reach: Math.max(1.5, place.r + 0.7) };
      fit(); renderer.shadowMap.needsUpdate = true;
      const placed = [], max = ev.gifts.length > 14 ? 384 : 640;
      if (document.fonts) await Promise.race([document.fonts.load('italic 500 40px "EB Garamond"').catch(() => {}), new Promise(r => setTimeout(r, 1200))]);
      for (const [k, gift] of ev.gifts.entries()) {
        say(''); cap.replaceChildren(el('span', {}, 'Legger frem gave ' + (k + 1) + ' av ' + ev.gifts.length + ' …'));
        let p = null; try { p = await parcelOf(T, make, gift, kind, max, k); } catch (e) { /* this one is left out of the picture, but stays in the list */ }
        if (run !== mine || !ov.isConnected) return;
        const b = el('button', { type: 'button', 'aria-pressed': 'false', onclick: () => choose(g) }, gift.title), g = { gift, node: p && p.node, b, fall: 0, y: 0 };
        tabs.append(b); s.gifts.push(g);
        if (!p) continue;
        const at = spot(placed, Math.hypot(p.w, p.d) / 2 * 0.86 + 0.015, place.clear(p.h)), rnd = dice(hash(gift.title) + 5);
        placed.push(at); p.node.position.set(at.x, 0.008, at.z); p.node.rotation.y = Math.max(-0.9, Math.min(0.9, at.a * 0.5)) + (rnd() - 0.5) * 0.5;
        if (Math.abs(at.a) > 2) p.node.rotation.y = at.a + (rnd() - 0.5) * 0.4;
        g.fall = still ? 0 : 1; g.at = at; scene.add(p.node);
        s.reach = Math.max(s.reach, Math.abs(at.x) + at.r, Math.abs(at.z) + at.r * 0.6); fit(); renderer.shadowMap.needsUpdate = true;
        await new Promise(r => setTimeout(r, still ? 0 : 90));
        if (run !== mine || !ov.isConnected) return;
      }
      choose(chosen);
    }

    /** Shows which gift is chosen, or how many there are. */
    function choose(g) {
      chosen = g;
      for (const x of scene3 ? scene3.gifts : []) x.b.setAttribute('aria-pressed', String(x === g));
      if (!g) { cap.replaceChildren(el('span', {}, ev.gifts.length + (ev.gifts.length === 1 ? ' gave' : ' gaver') + '. Trykk på en for å se hva den er.')); acts.replaceChildren(); return; }
      g.b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: still ? 'auto' : 'smooth' });
      cap.replaceChildren(el('b', {}, g.gift.title), ...(g.gift.giver ? [el('span', {}, 'Fra ' + g.gift.giver)] : []));
      const see = g.gift.three;
      acts.replaceChildren(...(see ? [el('button', { class: 'btn small primary', type: 'button', onclick: () => window.View3D.open(see) }, see.sides.wrap ? 'Pakk opp' : 'Se i 3D')] : []),
        el('button', { class: 'btn small' + (see ? '' : ' primary'), type: 'button', onclick: () => { ov.remove(); g.gift.go(); } }, 'Åpne siden'));
    }

    let down = null; const ray = new T.Raycaster();
    cv.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    controls.addEventListener('start', () => { user = true; });
    cv.addEventListener('pointerup', e => {
      if (!down || !scene3 || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
      const r = cv.getBoundingClientRect(), nodes = scene3.gifts.filter(g => g.node);
      ray.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), camera);
      const hit = ray.intersectObjects(nodes.map(g => g.node), true)[0];
      let n = hit && hit.object; while (n && !nodes.some(g => g.node === n)) n = n.parent;
      choose(n ? nodes.find(g => g.node === n) : null);
    });
    cv.addEventListener('keydown', e => {
      const v = camera.position.clone().sub(controls.target);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); v.applyAxisAngle(new T.Vector3(0, 1, 0), e.key === 'ArrowLeft' ? 0.22 : -0.22); }
      else if (e.key === '+' || e.key === '-') v.multiplyScalar(e.key === '+' ? 0.88 : 1.14).clampLength(controls.minDistance, controls.maxDistance);
      else return;
      user = true; camera.position.copy(controls.target).add(v);
    });
    const ro = new ResizeObserver(fit); ro.observe(cv);
    let last = performance.now(), time = 0;
    build();
    (function tick(now) {
      if (!ov.isConnected) { run++; ro.disconnect(); if (scene3) drop(scene3); controls.dispose(); renderer.dispose(); renderer.forceContextLoss(); return; }
      requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
      if (!scene3 || [...document.querySelectorAll('.overlay')].pop() !== ov) return;   // a gift is being unwrapped on top
      if (!still) scene3.place.move(time += dt);
      for (const g of scene3.gifts) if (g.node) {
        const was = g.y;
        if (g.fall > 0) { g.fall = Math.max(0, g.fall - dt / 0.45); }
        const lift = g === chosen ? 0.12 : 0; g.lift = still ? lift : (g.lift || 0) + (lift - (g.lift || 0)) * Math.min(1, dt * 9);
        g.y = g.fall * g.fall * 0.7 + (g.lift < 0.0005 ? 0 : g.lift);
        if (g.y !== was) { g.node.position.y = 0.008 + g.y; renderer.shadowMap.needsUpdate = true; }
      }
      controls.update(); renderer.render(scene3.scene, camera);
    })(last);
  }

  window.Gifts3D = { open };
})();
