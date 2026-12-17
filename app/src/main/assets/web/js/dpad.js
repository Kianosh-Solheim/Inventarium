/*
 * Navigation with a D-pad (a keypad phone, a game controller) or the arrow keys.
 *
 * Android sends the D-pad to the page as the arrow keys and Enter, so this is plain web code. An arrow moves the
 * focus to the nearest thing that can be pressed in that direction, and Enter presses it. Where there is nothing to
 * move to in that direction (a long note, the end of a list), the page scrolls instead. The look of the app is the
 * same; the only addition is a clear ring around the focused element while the D-pad is in use.
 */
(function () {
  'use strict';
  const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]';
  const TEXT_TYPES = /^(text|search|email|url|tel|password|number)$/;
  const root = document.documentElement;

  // The ring shows while keys are used, and goes away with the first touch or mouse press.
  const keyMode = on => root.classList.toggle('dpad', on);
  window.addEventListener('pointerdown', () => keyMode(false), true);

  /** Where the user may move now: the open dialog when there is one, otherwise the whole page. */
  function scope() {
    const ov = document.querySelectorAll('.overlay');
    if (ov.length) return ov[ov.length - 1];
    return document.querySelector('.spread-ov:not(.wait)') || document.body;
  }

  /** The box an element is seen in: a check box hidden in its label counts as the label. */
  function boxOf(el) {
    let r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) {
      const label = el.closest('label');
      if (!label) return null;
      r = label.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return null;
    }
    return r;
  }

  function usable(el) {
    if (el.disabled || el.tabIndex < 0 || el.closest('[inert],[hidden],[aria-hidden="true"]')) return false;
    if (el.tagName === 'INPUT' && (el.type === 'hidden' || el.type === 'file')) return false;
    const st = getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none' && !el.closest('.wait');
  }

  function candidates() {
    const out = [];
    for (const el of scope().querySelectorAll(FOCUSABLE)) {
      if (!usable(el)) continue;
      const r = boxOf(el);
      if (r) out.push({ el, r });
    }
    return out;
  }

  const view = () => ({ top: 0, left: 0, bottom: innerHeight, right: innerWidth });
  const inView = r => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const gap = (a0, a1, b0, b1) => Math.max(0, b0 - a1, a0 - b1);

  /** The best element from rect r in direction dir, or null. */
  function nearest(from, r, dir, list, loose) {
    let best = null, bestScore = Infinity;
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    for (const c of list) {
      if (c.el === from || (from && (c.el.contains(from) || from.contains(c.el)))) continue;
      const b = c.r, bx = (b.left + b.right) / 2, by = (b.top + b.bottom) / 2;
      let along, across;
      if (dir === 'down') { if (by <= cy + 1 || b.bottom <= r.bottom) continue; along = Math.max(0, b.top - r.bottom); across = gap(r.left, r.right, b.left, b.right); }
      else if (dir === 'up') { if (by >= cy - 1 || b.top >= r.top) continue; along = Math.max(0, r.top - b.bottom); across = gap(r.left, r.right, b.left, b.right); }
      else if (dir === 'right') { if (bx <= cx + 1 || b.right <= r.right) continue; along = Math.max(0, b.left - r.right); across = gap(r.top, r.bottom, b.top, b.bottom); }
      else { if (bx >= cx - 1 || b.left >= r.left) continue; along = Math.max(0, r.left - b.right); across = gap(r.top, r.bottom, b.top, b.bottom); }
      // Sideways moves stay on the same row; up and down prefer what lies straight below or above.
      if ((dir === 'left' || dir === 'right') && across > 0 && (!loose || (dir === 'right' ? b.left < r.right : b.right > r.left))) continue;
      const off = dir === 'up' || dir === 'down' ? Math.abs(bx - cx) : Math.abs(by - cy);
      const score = along + across * 2 + off * 0.05;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  function scroller(el) {
    for (let n = el && el.parentElement; n && n !== document.body; n = n.parentElement) {
      const st = getComputedStyle(n);
      if (/(auto|scroll)/.test(st.overflowY) && n.scrollHeight > n.clientHeight + 2) return n;
    }
    return document.scrollingElement || root;
  }

  function scrollBy(dir, el) {
    if (dir !== 'up' && dir !== 'down') return false;
    const s = scroller(el);
    const before = s.scrollTop;
    const step = Math.round((s === document.scrollingElement ? innerHeight : s.clientHeight) * 0.6) * (dir === 'down' ? 1 : -1);
    s.scrollBy({ top: step, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return s.scrollTop !== before || true;
  }

  function focusOn(el) {
    el.focus({ preventScroll: true });
    const box = el.closest('label') && el.getBoundingClientRect().width < 4 ? el.closest('label') : el;
    box.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  }

  /** Whether an arrow belongs to the field itself (moving the cursor in text, a slider). */
  function fieldKeepsKey(el, dir) {
    const tag = el.tagName;
    if (tag === 'TEXTAREA') {
      const v = el.value, a = el.selectionStart, z = el.selectionEnd;
      if (a !== z) return true;
      if (dir === 'up') return v.lastIndexOf('\n', a - 1) !== -1;
      if (dir === 'down') return v.indexOf('\n', a) !== -1;
      return dir === 'left' ? a > 0 : a < v.length;
    }
    if (tag === 'INPUT') {
      if (el.type === 'range') return dir === 'left' || dir === 'right';
      if (TEXT_TYPES.test(el.type) && el.type !== 'number' && (dir === 'left' || dir === 'right')) {
        let a, z;
        try { a = el.selectionStart; z = el.selectionEnd; } catch (e) { return false; }
        if (a === null) return false;
        if (a !== z) return true;
        return dir === 'left' ? a > 0 : a < el.value.length;
      }
    }
    return false;
  }

  function move(dir) {
    const list = candidates();
    let cur = document.activeElement;
    if (cur && (cur === document.body || !scope().contains(cur) || !usable(cur))) cur = null;
    let r = cur && boxOf(cur);
    // Nothing chosen yet, or the chosen thing has scrolled away: start from the edge of the screen.
    if (!r || !inView(r)) {
      cur = null;
      const v = view();
      r = dir === 'down' ? { top: -1, bottom: -1, left: v.left, right: v.right }
        : dir === 'up' ? { top: v.bottom + 1, bottom: v.bottom + 1, left: v.left, right: v.right }
        : dir === 'right' ? { left: -1, right: -1, top: v.top, bottom: v.bottom }
        : { left: v.right + 1, right: v.right + 1, top: v.top, bottom: v.bottom };
      // From nothing, start where one reads: the first thing on screen (the last, going up).
      const seen = list.filter(c => inView(c.r)).sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
      if (seen.length) { focusOn((dir === 'up' ? seen[seen.length - 1] : seen[0]).el); return true; }
    }
    // Sideways keeps to the row; when the row has nothing more, the nearest thing that way (the side panel).
    const next = nearest(cur, r, dir, list) || (dir === 'left' || dir === 'right' ? nearest(cur, r, dir, list, true) : null);
    // Far below or above, past what the screen shows: scroll there first, so the text between can be read.
    if (next && (dir === 'up' || dir === 'down') && !inView(next.r)) {
      const far = dir === 'down' ? next.r.top - innerHeight : -next.r.bottom;
      if (far > innerHeight * 0.4) return scrollBy(dir, cur || next.el);
    }
    if (next) { focusOn(next.el); return true; }
    return scrollBy(dir, cur);
  }

  /** Enter (the middle of the D-pad) presses what has focus, also where the browser would not. */
  function press(el, e) {
    const tag = el.tagName;
    if (tag === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) { e.preventDefault(); el.click(); return; }
    if (tag === 'SELECT') {
      e.preventDefault();
      try { el.showPicker(); } catch (err) { el.click(); }
      return;
    }
    if (tag === 'INPUT' && /^(date|month|time|datetime-local|color)$/.test(el.type)) {
      e.preventDefault();
      try { el.showPicker(); } catch (err) { el.click(); }
      return;
    }
    // Elements made pressable with tabindex and a click handler (the photo on an item page).
    if (el.dataset.press !== undefined) { e.preventDefault(); el.click(); }
  }

  // The app draws a page anew after most presses, and the focused button goes with the old page. Find the same
  // button on the new page, so the ring stays where it was.
  const keyOf = el => [el.tagName, el.getAttribute('aria-label'), el.getAttribute('href'), el.getAttribute('placeholder'), el.name, (el.textContent || '').trim().slice(0, 80)].join('\u0001');
  let last = null;
  // When a dialog or an open book closes, the ring goes back to what opened it.
  let outer = null;
  document.addEventListener('focusin', e => {
    const t = e.target;
    if (!t || t.nodeType !== 1) return;
    last = { key: keyOf(t), page: location.hash };
    if (!t.closest('.overlay,.spread-ov')) outer = t;
  });
  window.addEventListener('hashchange', () => { last = null; outer = null; });
  let pending = false;
  new MutationObserver(() => {
    if (pending || !last || !root.classList.contains('dpad')) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const a = document.activeElement;
      if (!last || (a && a !== document.body) || last.page !== location.hash) return;
      const same = [...scope().querySelectorAll(FOCUSABLE)].find(el => usable(el) && keyOf(el) === last.key);
      if (same) same.focus({ preventScroll: true });
      else if (outer && outer.isConnected && scope().contains(outer) && usable(outer)) outer.focus({ preventScroll: true });
    });
  }).observe(document.body, { childList: true, subtree: true });

  window.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    const t = document.activeElement || document.body;
    if (e.key === 'Enter' && t !== document.body) { keyMode(true); press(t, e); return; }
    const dir = ARROWS[e.key];
    if (!dir || e.shiftKey) return;
    // The open book turns its pages with left and right.
    if ((dir === 'left' || dir === 'right') && document.querySelector('.spread-ov') && !document.querySelector('.overlay')) return;
    if (t !== document.body && fieldKeepsKey(t, dir)) return;
    keyMode(true);
    if (move(dir)) e.preventDefault();
  });
})();
