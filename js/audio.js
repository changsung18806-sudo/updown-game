// WebAudio SFX: one-shots, positional one-shots, loops
import * as THREE from 'three';
const NAMES = ['hum','amb_roof','amb_house','amb_office','amb_pool','amb_space','reel_spin','door_open','door_close','clunk','button','buzz','ding','lurch','rattle','brake',
  'lever','reel_stop','drumroll','jackpot','ding_win','chip','cash','vend','click','blip','pickup','pickup_heavy','drop','step1','step2','step3','land','jump','whoosh','shove',
  'bonk','hurt','death','mob_vacuum','mob_drone','mob_jelly','mob_boss','slurp','creak','boss_hit','zap','charge','alert','alarm','snap','fall','crash','firework',
  'shotgun','pump','whiz','lantern','hunter_grunt','boss_yell','bite','glass','pry','splash','bubble','gasp','swim','squeak','tinkle','giggle','heal',
  'heartbeat','water_rush','rain','amb_aero','neon','amb_city','amb_casino','thunder','hit','clang','siren','sting'];
export const Sfx = {
  ctx: null, master: null, buf: {}, listener: { pos: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, 1) }, vol: 0.8,
  async load(onProgress) {
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = this.vol;
    this.lp = this.ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.master.connect(this.lp); this.lp.connect(this.ctx.destination);
    let done = 0;
    await Promise.all(NAMES.map(async n => {
      try {
        const r = await fetch('audio/' + n + '.mp3');
        const ab = await r.arrayBuffer();
        this.buf[n] = await new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej));
      } catch (e) { console.warn('sfx', n, e); }
      onProgress && onProgress(++done / NAMES.length);
    }));
  },
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume(); },
  setUnder(on) { if (this.lp) this.lp.frequency.setTargetAtTime(on ? 600 : 20000, this.ctx.currentTime, 0.08); },
  setVol(v) { this.vol = v; if (this.master) this.master.gain.value = v; },
  _src(name, vol, pitch, loop) {
    const b = this.buf[name]; if (!b || !this.ctx) return null;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.loop = !!loop; s.playbackRate.value = pitch || 1;
    const g = this.ctx.createGain(); g.gain.value = vol;
    s.connect(g); return { s, g };
  },
  play(name, vol = 1, pitch = 1) {
    const n = this._src(name, vol, pitch); if (!n) return;
    n.g.connect(this.master); n.s.start();
  },
  // positional: distance falloff + stereo pan from the listener
  at(name, pos, vol = 1, pitch = 1, range = 18) {
    const n = this._src(name, vol, pitch); if (!n) return;
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    this._spatial(n.g, p, pos, vol, range);
    if (p) { n.g.connect(p); p.connect(this.master); } else n.g.connect(this.master);
    n.s.start();
  },
  _spatial(g, p, pos, vol, range) {
    const L = this.listener, d = pos.distanceTo(L.pos);
    const k = Math.max(0, 1 - d / range); g.gain.value = vol * k * k;
    if (p) {
      const to = pos.clone().sub(L.pos); to.y = 0; to.normalize();
      const right = new THREE.Vector3(-L.fwd.z, 0, L.fwd.x); // right of a forward vector in three's +Z-forward convention
      p.pan.value = Math.max(-1, Math.min(1, -to.dot(new THREE.Vector3(L.fwd.z, 0, -L.fwd.x)))) * 0.8;
    }
  },
  // loop handle: {setVol, setPitch, setPos, stop}
  loop(name, vol = 0.5, obj = null, range = 14) {
    const n = this._src(name, 1, 1, true); if (!n) return { setVol() {}, setPitch() {}, stop() {}, update() {} };
    const p = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (p) { n.g.connect(p); p.connect(this.master); } else n.g.connect(this.master);
    n.s.start(0, Math.random() * n.s.buffer.duration);
    const h = { vol, obj, range, stopped: false,
      setVol(v) { h.vol = v; }, setPitch(v) { n.s.playbackRate.value = v; },
      stop() { if (!h.stopped) { h.stopped = true; try { n.s.stop(); } catch (e) {} } Sfx.loops.delete(h); },
      update() {
        if (h.obj) { const wp = new THREE.Vector3(); h.obj.getWorldPosition(wp); Sfx._spatial(n.g, p, wp, h.vol, h.range); }
        else n.g.gain.value = h.vol;
      } };
    this.loops.add(h); h.update();
    return h;
  },
  loops: new Set(),
  update() { for (const h of this.loops) h.update(); },
};
