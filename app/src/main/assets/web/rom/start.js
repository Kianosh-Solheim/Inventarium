/* Inventarium — runs first in every page of a room package (RoomActivity.kt puts it there).
 *
 * What was saved in the rooms before they came to the app (lagret.json: storage key → what the room keeps there) is laid
 * where the room looks for it, unless the phone has something newer. After that the rooms save on the phone by themselves.
 */
(function () {
  'use strict';
  try {
    const x = new XMLHttpRequest();
    x.open('GET', '/_app/lagret.json', false); x.send();   // before the room's own scripts read it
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
})();
