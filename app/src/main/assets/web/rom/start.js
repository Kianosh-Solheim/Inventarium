/* Inventarium — runs first in every page of a room package (Rooms.kt puts it there).
 *
 * What was saved in the rooms before they came to the app (lagret.json: storage key → what the room keeps there) is laid
 * where the room looks for it, unless the phone has something newer. After that the rooms save on the phone by themselves.
 */
(function () {
  'use strict';
  try {
    const x = new XMLHttpRequest();
    x.open('GET', new URL('../lagret.json', document.currentScript.src), false); x.send();   // before the room's own scripts read it
    const all = x.status === 200 ? JSON.parse(x.responseText) : {};
    for (const key of Object.keys(all)) {
      let mine = null;
      try { mine = JSON.parse(localStorage.getItem(key)); } catch (_) {}
      if (!mine || (mine.t || 0) < (all[key].t || 0)) localStorage.setItem(key, JSON.stringify(all[key]));
    }
  } catch (e) { console.warn('Lagret innhold ble ikke lest', e); }

  /** The phone's back button: out of a peephole or a place, into the hallway. False when there is nothing to leave. */
  window.__tilbake = () => {
    const open = q => { const e = document.querySelector(q); return !!e && !e.hidden; };
    if (open('#peep')) { document.querySelector('#pX').click(); return true; }
    const H = window.HALL;
    if (H && H.leave && (open('#room') || (H.near && H.near.inside))) { if (!H.busy) H.leave(); return true; }
    return false;
  };

  /**
   * The map can be put away in every room, as in the rooms that have the button themselves (#mapH). A small map button
   * stays in the corner, and the choice holds for all the rooms.
   */
  const KEY = 'kart';
  function mapButtons() {
    const map = document.querySelector('#map');
    if (!map || document.querySelector('#mapH')) return;
    const no = (document.documentElement.lang || '').startsWith('n');
    const css = document.createElement('style');
    css.textContent = '.kartknapp{display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:10px;cursor:pointer;color:#f4ead9;background:rgba(36,26,19,.9)}'
      + '.kartknapp svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}'
      + '.kartknapp:focus-visible{outline:2px solid #ffb95e;outline-offset:2px}'
      + '#map>.kartknapp{position:absolute;left:0;bottom:calc(100% + 8px)}#mapN{bottom:calc(100% + 60px)!important}'
      + '#allV~.kartknapp{left:36px}'   // beside the button for the whole room
      + '#fs~.kartknapp{left:32px;top:8px;bottom:auto;background:rgba(244,234,217,.12)}#fs~#mapN{bottom:calc(100% + 8px)!important}'   // in the row of the floors, as in the Trøndelag house
      + 'body>.kartknapp{position:fixed;z-index:2;width:48px;height:48px;border-radius:50%;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(env(safe-area-inset-bottom,0px) + 16px)}'
      + '.kartknapp[hidden],body.utenkart #map,body.go>.kartknapp,.sc>.kartknapp{display:none!important}';
    document.head.append(css);
    const button = (label, path) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'kartknapp'; b.title = label; b.setAttribute('aria-label', label);
      b.innerHTML = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="' + path + '"/></svg>';
      return b;
    };
    const hide = button(no ? 'Skjul kartet' : 'Hide the map', 'M3.5 6.5L9 12l5.5-5.5');
    const show = button(no ? 'Vis kartet' : 'Show the map', 'M2 4.2L6.7 2.4l4.6 1.8L16 2.4v11.4l-4.7 1.8-4.6-1.8L2 15.6zM6.7 2.4v11.4M11.3 4.2v11.4');
    const set = on => { document.body.classList.toggle('utenkart', !on); show.hidden = on; };
    const choose = on => e => {
      e.stopPropagation(); set(on);
      try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) {}
      const to = e.detail ? document.querySelector('#gl') : on ? hide : show;   // a click goes on walking, a key stays on the button
      if (to) to.focus({ preventScroll: true });
    };
    hide.onclick = choose(false); show.onclick = choose(true);
    map.append(hide); document.body.append(show);
    const kept = () => { try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; } };
    set(kept());
    addEventListener('storage', e => { if (e.key === KEY) set(kept()); });   // chosen in another room, or in the hallway around this one
  }
  // The script runs in the head, before the map is there; the rooms' own scripts come after it.
  document.addEventListener('DOMContentLoaded', mapButtons);
})();
