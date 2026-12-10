// DOM HUD (port of Hud.cs)
const $ = id => document.getElementById(id);
export class Hud {
  constructor() {
    this.el = { prompt: $('prompt'), hold: $('holdbar'), holdI: document.querySelector('#holdbar i'), info: $('info'), timer: $('timer'), hp: document.querySelector('#hp i'),
      st: document.querySelector('#st i'), o2: document.querySelector('#o2 i'), o2w: $('o2'), bat: $('bat'), noise: $('noise'), sub: $('psub'), slots: $('slots'), carry: $('carry'), toasts: $('toasts'), title: $('title'), say: $('say'), center: $('center'), lock: $('lockhint') };
    this.sayT = 0; this.titleT = 0; this.centerT = 0; this.sayFull = ''; this.sayShown = 0; this.lastSlots = '';
  }
  show(on) { $('hud').classList.toggle('hide', !on); }
  prompt(t, hold, sub) {
    if (this._p !== t) { this.el.prompt.textContent = t || ''; this._p = t; }
    sub = t ? (sub || '') : ''; if (this._s !== sub) { this.el.sub.textContent = sub; this._s = sub; }
    const h = hold >= 0 && t; this.el.hold.style.display = h ? 'block' : 'none';
    if (h) this.el.holdI.style.width = Math.round(Math.min(1, hold) * 100) + '%';
  }
  info(t) { if (this._i !== t) { this.el.info.textContent = t; this._i = t; } }
  timer(t, low) { if (this._t !== t) { this.el.timer.textContent = t; this._t = t; } this.el.timer.classList.toggle('low', !!low); }
  stats(st, hp, max, o2 = 1, bat = -1, noise = 0, showO2 = false) {
    this.el.st.style.width = Math.round(st * 100) + '%'; this.el.hp.style.width = Math.round(Math.max(0, hp) / max * 100) + '%';
    this.el.o2w.style.display = showO2 ? 'block' : 'none'; this.el.o2.style.width = Math.round(o2 * 100) + '%'; this.el.o2w.classList.toggle('low', o2 < 0.3);
    const bt = bat < 0 ? '손전등 없음' : '손전등 ' + Math.round(bat) + '%'; if (this._b !== bt) { this.el.bat.textContent = bt; this._b = bt; this.el.bat.classList.toggle('low', bat >= 0 && bat < 20); }
    const n = Math.min(1, noise / 14); const ns = (8 + n * 46).toFixed(0); if (this._n !== ns) { this._n = ns; this.el.noise.style.width = this.el.noise.style.height = ns + 'px'; this.el.noise.style.margin = (-ns / 2) + 'px 0 0 ' + (-ns / 2) + 'px'; this.el.noise.style.opacity = n < 0.05 ? 0 : 0.25 + n * 0.6; this.el.noise.style.borderColor = n > 0.7 ? '#ff4a30' : n > 0.35 ? '#e8b020' : '#fff'; }
  }
  slots(n, sel, labels, carry) {
    const key = n + '|' + sel + '|' + labels.join(',');
    if (key !== this.lastSlots) {
      this.lastSlots = key;
      this.el.slots.innerHTML = '';
      for (let i = 0; i < n; i++) {
        const d = document.createElement('div'); if (i === sel) d.className = 'on';
        d.textContent = labels[i] ? (labels[i].length > 4 ? labels[i].slice(0, 4) : labels[i]) : (i + 1);
        if (!labels[i]) d.style.color = '#555';
        this.el.slots.appendChild(d);
      }
    }
    if (this._c !== carry) { this.el.carry.textContent = carry; this._c = carry; }
  }
  toast(t) {
    const d = document.createElement('div'); d.textContent = t; this.el.toasts.appendChild(d);
    setTimeout(() => d.remove(), 4500);
    while (this.el.toasts.children.length > 5) this.el.toasts.firstChild.remove();
  }
  title(big, small, dur = 4) { this.el.title.querySelector('b').textContent = big; this.el.title.querySelector('span').textContent = small || ''; this.el.title.style.opacity = 1; this.titleT = dur; }
  say(who, line, dur) { this.sayWho = who; this.sayFull = line; this.sayShown = 0; this.sayT = dur; this.el.say.style.display = 'block'; }
  center(t, dur, color = '#fff', small = false) { this.el.center.textContent = t; this.el.center.style.color = color; this.el.center.classList.toggle('small', small); this.centerT = dur; }
  lockHint(on) { this.el.lock.style.display = on ? 'block' : 'none'; }
  update(dt) {
    if (this.titleT > 0) { this.titleT -= dt; if (this.titleT <= 0) this.el.title.style.opacity = 0; }
    if (this.centerT > 0) { this.centerT -= dt; if (this.centerT <= 0) this.el.center.textContent = ''; }
    if (this.sayT > 0) {
      this.sayT -= dt;
      const prev = Math.floor(this.sayShown); this.sayShown = Math.min(this.sayFull.length, this.sayShown + dt * 28);
      if (Math.floor(this.sayShown) !== prev) {
        this.el.say.innerHTML = ''; const em = document.createElement('em'); em.textContent = this.sayWho + ': ';
        this.el.say.appendChild(em); this.el.say.appendChild(document.createTextNode(this.sayFull.slice(0, Math.floor(this.sayShown))));
        if (Math.floor(this.sayShown) % 3 === 0 && this.onBlip) this.onBlip();
      }
      if (this.sayT <= 0) this.el.say.style.display = 'none';
    }
  }
}
