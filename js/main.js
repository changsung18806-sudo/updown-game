import * as THREE from 'three';
import { G } from './ctx.js';
import { loadAll } from './assets.js';
import { Sfx } from './audio.js';
import { Retro } from './retro.js';
import { Hud } from './hud.js';
import { Game } from './game.js';
import { endFrameInput } from './player.js';
import { isTouch, initTouch } from './touch.js';
const TOUCH = isTouch() || location.hash.includes('touch');
if (TOUCH) initTouch();

const $ = id => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
G.scene = new THREE.Scene();
G.camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.03, 160); G.camera.rotation.order = 'YXZ';
G.scene.add(G.camera);
G.retro = new Retro(renderer);
if (TOUCH) { G.retro.height = 480; G.retro.rt.samples = 2; }
G.hud = new Hud(); G.hud.onBlip = () => Sfx.play('blip', 0.12, 1 + Math.random() * 0.2);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); G.retro.resize(w, h);
}
addEventListener('resize', resize); resize();

// ---- small particle fx (dust, fireworks) as chunky points
G.fx = {
  list: [],
  burst(pos, color, n, speed, life, size, grav = 0, spread = 0.2) {
    if (size >= 1) size *= 0.02;
    const geo = new THREE.BufferGeometry(); const p = new Float32Array(n * 3); const v = [];
    for (let i = 0; i < n; i++) {
      const d = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      p[i * 3] = pos.x + d.x * spread * Math.random(); p[i * 3 + 1] = pos.y + d.y * spread * Math.random(); p[i * 3 + 2] = pos.z + d.z * spread * Math.random();
      v.push(d.multiplyScalar(speed * (0.4 + Math.random() * 0.6)));
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.PointsMaterial({ color, size, transparent: true, opacity: 1, depthWrite: false, fog: true });
    const pts = new THREE.Points(geo, m); pts.frustumCulled = false; G.scene.add(pts);
    this.list.push({ pts, v, life, t: 0, grav });
  },
  // shotgun pellet tracers: segments pairs [a0,b0,a1,b1,...], fade fast
  tracers(pts, color) {
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, toneMapped: false });
    const ln = new THREE.LineSegments(geo, m); ln.frustumCulled = false; G.scene.add(ln);
    this.lines.push({ ln, t: 0, life: 0.18 });
    for (let i = 1; i < pts.length; i += 2) this.burst(pts[i], 0xffc070, 4, 2.5, 0.3, 0.05, 6, 0.05);
  },
  lines: [],
  dust(pos) { this.burst(pos, 0x9a9484, 50, 0.6, 2.5, 0.06, -0.02, 1.2); },
  firework(pos) {
    const c = new THREE.Color().setHSL(Math.random(), 0.8, 0.6);
    this.burst(pos, c, 90, 7, 1.6, 0.35, 4, 0.2);
    const l = new THREE.PointLight(c, 400, 60, 1.2); l.position.copy(pos); G.scene.add(l); setTimeout(() => G.scene.remove(l), 400);
  },
  update(dt) {
    this.lines = this.lines.filter(l => { l.t += dt; l.ln.material.opacity = Math.max(0, 1 - l.t / l.life); if (l.t >= l.life) { G.scene.remove(l.ln); l.ln.geometry.dispose(); l.ln.material.dispose(); return false; } return true; });
    this.list = this.list.filter(f => {
      f.t += dt; const a = f.pts.geometry.attributes.position;
      for (let i = 0; i < f.v.length; i++) { f.v[i].y -= f.grav * dt; f.v[i].multiplyScalar(1 - dt * 0.8); a.array[i * 3] += f.v[i].x * dt; a.array[i * 3 + 1] += f.v[i].y * dt; a.array[i * 3 + 2] += f.v[i].z * dt; }
      a.needsUpdate = true; f.pts.material.opacity = Math.max(0, 1 - f.t / f.life);
      if (f.t >= f.life) { G.scene.remove(f.pts); f.pts.geometry.dispose(); return false; }
      return true;
    });
  },
};

async function boot() {
  const bar = $('loadbar'), txt = $('loadtxt');
  let pm = 0, pa = 0; const upd = () => { bar.style.width = Math.round((pm * 0.7 + pa * 0.3) * 100) + '%'; };
  try { await document.fonts.load('16px Galmuri'); } catch (e) {}
  txt.textContent = '모델';
  await Promise.all([loadAll(p => { pm = p; upd(); }), Sfx.load(p => { pa = p; upd(); })]);
  txt.textContent = '셰이더 준비';
  new Game();
  renderer.compile(G.scene, G.camera);
  $('load').remove();
  let last = performance.now(), t = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!G.paused) t += dt;
    G.time = t;
    G.game.update(dt, t);
    G.fx.update(dt);
    Sfx.listener.pos.copy(G.camera.position); G.camera.getWorldDirection(Sfx.listener.fwd); Sfx.update();
    G.retro.render(G.scene, G.camera, dt, t);
    endFrameInput();
    requestAnimationFrame(frame);
  }
  if (location.hash === '#test') {
    G.test = true;
    window.__step = async (n, dt = 1 / 60) => { for (let i = 0; i < n; i++) { t += dt; G.time = t; G.game.update(dt, t); G.fx.update(dt); Sfx.update(); endFrameInput(); await new Promise(r => setTimeout(r, 0)); } };
    window.__render = () => { G.retro.render(G.scene, G.camera, 1 / 60, t); };
    window.__pick = () => { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(0, 0), G.camera); const h = rc.intersectObjects(G.scene.children, true).filter(x => x.distance > 0.01).slice(0, 5); return h.map(x => { let n = [], o = x.object; while (o) { n.push(o.name); o = o.parent; } return [x.distance.toFixed(2), n.join('<'), x.object.material && x.object.material.name]; }); };
    window.__THREE = THREE;
    window.__ready = true;
    return;
  }
  requestAnimationFrame(frame);
}
// UI wiring
$('bSolo').onclick = () => { Sfx.resume(); Sfx.play('click', 0.6); G.game.startGame(); };
$('bHelp').onclick = () => { $('helptxt').classList.toggle('hide'); Sfx.resume(); Sfx.play('click', 0.5); };
$('bResume').onclick = () => { Sfx.play('click', 0.5); G.game.setPause(false); };
$('bQuit').onclick = () => { Sfx.play('click', 0.5); $('pause').style.display = 'none'; G.game.quitToMenu(); };
$('sens').oninput = e => { G.player.sens = +e.target.value; try { localStorage.setItem('ud_sens', e.target.value); } catch (x) {} };
$('vol').oninput = e => { Sfx.setVol(+e.target.value); try { localStorage.setItem('ud_vol', e.target.value); } catch (x) {} };
canvas.addEventListener('click', () => { Sfx.resume(); if (G.phase !== 'menu' && !G.paused && G.phase !== 'end' && !document.pointerLockElement) G.game.lock(); });
document.addEventListener('pointerlockchange', () => { if (!G.noLock && !document.pointerLockElement && G.phase !== 'menu' && G.phase !== 'end' && !G.paused && G.game) G.game.setPause(true); });
window.__G = G;
boot().then(() => {
  try { const s = localStorage.getItem('ud_sens'); if (s) { G.player.sens = +s; $('sens').value = s; } const v = localStorage.getItem('ud_vol'); if (v) { Sfx.setVol(+v); $('vol').value = v; } } catch (e) {}
}).catch(e => { console.error(e); $('loadtxt').textContent = '불러오기 실패: ' + e.message; });
