// Phone / tablet controls: left virtual stick moves, right-side drag looks, on-screen buttons map to keys.
import { G } from './ctx.js';
import { keys, mouse, press, stick } from './player.js';
import { Sfx } from './audio.js';

export const isTouch = () => (('ontouchstart' in window) || navigator.maxTouchPoints > 0) && matchMedia('(pointer: coarse)').matches;

export function initTouch() {
  G.touch = true; G.noLock = true;
  document.body.classList.add('touch');
  const ui = document.getElementById('touch');
  const base = document.getElementById('stickBase'), knob = document.getElementById('stickKnob');
  let stickId = null, sx = 0, sy = 0, lookId = null, lx = 0, ly = 0;
  const R = 56;
  const sens = () => (G.player ? G.player.sens : 1.2) * 1.6;
  ui.addEventListener('touchstart', e => {
    Sfx.resume();
    for (const t of e.changedTouches) {
      if (t.target.closest('.tb')) continue;
      if (t.clientX < innerWidth * 0.42 && stickId === null) {
        stickId = t.identifier; document.getElementById('stickHint').style.display = 'none'; sx = t.clientX; sy = t.clientY;
        base.style.left = (sx - R) + 'px'; base.style.top = (sy - R) + 'px'; base.classList.add('on');
        knob.style.transform = 'translate(0px,0px)';
      } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
    }
    e.preventDefault();
  }, { passive: false });
  ui.addEventListener('touchmove', e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) {
        let dx = t.clientX - sx, dy = t.clientY - sy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        stick.x = dx / R; stick.y = -dy / R;
        keys.ShiftLeft = G.sprintToggle || d > R * 0.98 && dy < -R * 0.8;
      } else if (t.identifier === lookId) {
        mouse.dx += (t.clientX - lx) * sens(); mouse.dy += (t.clientY - ly) * sens();
        lx = t.clientX; ly = t.clientY;
      }
    }
    e.preventDefault();
  }, { passive: false });
  const end = e => {
    for (const t of e.changedTouches) {
      if (t.identifier === stickId) { stickId = null; stick.x = stick.y = 0; base.classList.remove('on'); keys.ShiftLeft = !!G.sprintToggle; }
      if (t.identifier === lookId) lookId = null;
    }
  };
  ui.addEventListener('touchend', end); ui.addEventListener('touchcancel', end);
  // buttons
  for (const b of ui.querySelectorAll('.tb')) {
    const code = b.dataset.k;
    b.addEventListener('touchstart', e => {
      e.preventDefault(); e.stopPropagation(); Sfx.resume(); b.classList.add('down');
      if (code === 'Shove') { mouse.clicked = true; return; }
      if (code === 'Sprint') { G.sprintToggle = !G.sprintToggle; keys.ShiftLeft = G.sprintToggle; b.classList.toggle('lit', G.sprintToggle); return; }
      if (code === 'Next') { mouse.wheel += 1; return; }
      if (code === 'Escape') { G.game && G.game.setPause(!G.paused); return; }
      keys[code] = true; press(code);
    }, { passive: false });
    const up = e => { e.preventDefault(); b.classList.remove('down'); if (code !== 'Sprint') keys[code] = false; };
    b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
  }
}
export function showTouch(on) { document.getElementById('touch').classList.toggle('hide', !on); }
