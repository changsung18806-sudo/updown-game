// Run-down urban dressing for indoor floors: neon signs (that also light the room), sagging cables with string
// lights, wall AC units and pipes, trash/cardboard clutter, wet puddles and soft light cones under lamps.
import * as THREE from 'three';
import { C } from './gen.js';
import { E } from './gen.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const NEON = [0x30f0ff, 0xff3aa8, 0xffb030, 0x7aff5a, 0xb070ff, 0xff4a3a];
const WORDS = ['24시', 'OPEN', '노래방', '세탁', 'HOTEL', 'BAR', '약국', '만화방', '수리', '국수', '당구', 'PC', '전당포', '사우나', '→', '출구', 'NO.7', '여관', '복권', '라멘'];

function neonTex(text, col) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96; const g = c.getContext('2d');
  const css = '#' + col.toString(16).padStart(6, '0');
  g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, 256, 96);
  g.font = (text.length > 4 ? 44 : 60) + 'px Galmuri'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = css; g.shadowBlur = 16; g.fillStyle = css; g.fillText(text, 128, 50);
  g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(text, 128, 50);
  g.strokeStyle = css; g.lineWidth = 4; g.shadowBlur = 12; g.strokeRect(10, 10, 236, 76);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let coneTex = null;
function getConeTex() {
  if (coneTex) return coneTex;
  const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 64); coneTex = new THREE.CanvasTexture(c); return coneTex;
}

export function urbanize(L) {
  const lay = L.lay, rnd = L.rng, root = new THREE.Group(); L.root.add(root);
  const own = [], upd = [];
  const g = geo => { geo.userData.own = true; return geo; };
  const mid = lay.mid, z0 = lay.z0;
  const cx = i => (i - mid) * C, cz = j => z0 + j * C;
  // ---- wall slots: inner faces of WALL edges
  const slots = [];
  for (let l = 0; l < lay.L.length; l++) {
    const Lv = lay.L[l];
    const room = (i, j) => (i >= 0 && j >= 0 && i < lay.W && j < lay.D && !Lv.hole[i][j]) ? Lv.room[i][j] : -1;
    for (let i = 0; i <= lay.W; i++) for (let j = 0; j < lay.D; j++) if (Lv.ex[i][j] === E.WALL) {
      const a = room(i - 1, j), b = room(i, j);
      if (b >= 0) slots.push({ p: V(cx(i) + 0.13, 0, cz(j) + C / 2), n: V(1, 0, 0), r: lay.rooms[b] });
      if (a >= 0) slots.push({ p: V(cx(i) - 0.13, 0, cz(j) + C / 2), n: V(-1, 0, 0), r: lay.rooms[a] });
    }
    for (let i = 0; i < lay.W; i++) for (let j = 0; j <= lay.D; j++) if (Lv.ez[i][j] === E.WALL) {
      const a = room(i, j - 1), b = room(i, j);
      if (b >= 0) slots.push({ p: V(cx(i) + C / 2, 0, cz(j) + 0.13), n: V(0, 0, 1), r: lay.rooms[b] });
      if (a >= 0) slots.push({ p: V(cx(i) + C / 2, 0, cz(j) - 0.13), n: V(0, 0, -1), r: lay.rooms[a] });
    }
  }
  for (const s of slots) { s.p.y = s.r.floorY; s.ceil = s.r.kind === 'atrium' ? s.r.l * 4.5 + 4.3 : s.r.ceil; }
  const usable = slots.filter(s => s.r.kind !== 'stair' && s.p.z > 1.9);
  const take = () => usable.length ? usable.splice(Math.floor(rnd() * usable.length), 1)[0] : null;
  const face = (o, n) => { o.rotation.y = Math.atan2(n.x, n.z); };

  // ---- neon signs (+ a coloured light source in the lamp pool)
  const nNeon = Math.min(16, Math.round(lay.rooms.length * 0.6));
  for (let k = 0; k < nNeon; k++) {
    const s = take(); if (!s) break;
    const col = NEON[Math.floor(rnd() * NEON.length)], word = WORDS[Math.floor(rnd() * WORDS.length)];
    const tex = neonTex(word, col); own.push(tex);
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false, fog: true }); m.color.setScalar(3.2); own.push(m);
    const w = 1.3 + rnd() * 0.5;
    const pl = new THREE.Mesh(g(new THREE.PlaneGeometry(w, w * 0.375)), m);
    const y = Math.min(s.ceil - 0.5, s.p.y + 2.3 + rnd() * 0.5);
    pl.position.copy(s.p).addScaledVector(s.n, 0.05); pl.position.y = y; face(pl, s.n); root.add(pl);
    const back = new THREE.Mesh(g(new THREE.BoxGeometry(w + 0.08, w * 0.375 + 0.08, 0.05)), new THREE.MeshStandardMaterial({ color: 0x0c0c10, roughness: 0.6 }));
    back.position.copy(s.p).addScaledVector(s.n, 0.02); back.position.y = y; face(back, s.n); root.add(back);
    const lamp = { pos: s.p.clone().addScaledVector(s.n, 0.8).setY(y - 0.2), mats: [], phase: rnd() * 100, f: 1, room: s.r.id, l: s.r.l, color: new THREE.Color(col), k: 0.45, neon: m };
    L.lamps.push(lamp);
    if (rnd() < 0.3) upd.push((dt, t) => { const on = Math.sin(t * 17 + lamp.phase) > -0.7 || Math.sin(t * 2.3 + lamp.phase) > 0.5; m.color.setScalar(on ? 3.2 : 0.4); });
  }
  // ---- AC units and pipes on walls
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a8f8c, roughness: 0.55, metalness: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.7, metalness: 0.3 });
  const rust = new THREE.MeshStandardMaterial({ color: 0x6a3a22, roughness: 0.8, metalness: 0.3 });
  for (let k = 0; k < 10; k++) {
    const s = take(); if (!s) break;
    const grp = new THREE.Group(); grp.position.copy(s.p); face(grp, s.n); root.add(grp);
    if (rnd() < 0.55) {
      const y = Math.min(s.ceil - 0.6, s.p.y + 2.5) - s.p.y;
      const box = new THREE.Mesh(g(new THREE.BoxGeometry(0.9, 0.6, 0.35)), metal); box.position.set(0, y, 0.18); grp.add(box);
      const fan = new THREE.Mesh(g(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 14)), dark); fan.rotation.x = Math.PI / 2; fan.position.set(0.15, y, 0.36); grp.add(fan);
      const blade = new THREE.Mesh(g(new THREE.BoxGeometry(0.4, 0.05, 0.01)), metal); blade.position.set(0.15, y, 0.375); grp.add(blade);
      upd.push(dt => { blade.rotation.z += dt * 9; });
      const drip = new THREE.Mesh(g(new THREE.CylinderGeometry(0.015, 0.015, y - 0.2, 5)), dark); drip.position.set(-0.35, (y - 0.2) / 2, 0.08); grp.add(drip);
      box.castShadow = true;
    } else {
      const h = s.ceil - s.p.y;
      for (const [x, r, mm] of [[-0.25, 0.06, rust], [-0.08, 0.04, dark], [0.12, 0.08, metal]]) {
        const p = new THREE.Mesh(g(new THREE.CylinderGeometry(r, r, h, 8)), mm); p.position.set(x, h / 2, r + 0.02); grp.add(p);
        const ring = new THREE.Mesh(g(new THREE.TorusGeometry(r + 0.01, 0.012, 4, 10)), dark); ring.rotation.x = Math.PI / 2; ring.position.set(x, 1.2 + rnd(), r + 0.02); grp.add(ring);
      }
    }
  }
  // ---- clutter: trash bags, cardboard, cans along walls
  const bagM = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.35, metalness: 0.1 });
  const cardM = new THREE.MeshStandardMaterial({ color: 0x9a7448, roughness: 0.95 });
  const canM = new THREE.MeshStandardMaterial({ color: 0xb03030, roughness: 0.4, metalness: 0.7 });
  const bagG = g(new THREE.SphereGeometry(0.32, 9, 7)), boxG = g(new THREE.BoxGeometry(0.5, 0.36, 0.42)), canG = g(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 8));
  for (let k = 0; k < 28; k++) {
    const s = take(); if (!s) break;
    const along = V(s.n.z, 0, -s.n.x);
    const base = s.p.clone().addScaledVector(s.n, 0.35).addScaledVector(along, (rnd() - 0.5) * 1.2);
    const n = 1 + Math.floor(rnd() * 3);
    for (let q = 0; q < n; q++) {
      const kind = rnd(); let o;
      if (kind < 0.45) { o = new THREE.Mesh(bagG, bagM); o.scale.set(1 + rnd() * 0.3, 0.7 + rnd() * 0.3, 1); o.position.y = 0.2; }
      else if (kind < 0.85) { o = new THREE.Mesh(boxG, cardM); o.position.y = 0.18; o.rotation.y = rnd() * 3; if (rnd() < 0.3) { o.rotation.z = 0.3; } }
      else { o = new THREE.Mesh(canG, canM); o.position.y = 0.035; o.rotation.z = Math.PI / 2; o.rotation.y = rnd() * 6; }
      o.position.add(base).addScaledVector(along, (q - n / 2) * 0.45); o.castShadow = true; o.receiveShadow = true; root.add(o);
    }
  }
  // ---- sagging cables with string lights between opposite walls of a room
  const cableM = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.6 });
  const bulbM = new THREE.MeshBasicMaterial({ color: 0xffc070, toneMapped: false }); bulbM.color.multiplyScalar(2.5);
  const bulbG = g(new THREE.SphereGeometry(0.035, 6, 4));
  let cables = 0;
  for (let t = 0; t < 120 && cables < 9; t++) {
    const a = slots[Math.floor(rnd() * slots.length)], b = slots[Math.floor(rnd() * slots.length)];
    if (!a || !b || a === b || a.r !== b.r || a.r.kind === 'stair') continue;
    if (a.n.dot(b.n) > -0.5) continue;
    const d = a.p.distanceTo(b.p); if (d < 3 || d > 11) continue;
    const y = Math.min(a.ceil, b.ceil) - 0.35;
    const p0 = a.p.clone().setY(y), p1 = b.p.clone().setY(y), sag = 0.3 + d * 0.05;
    const pts = []; for (let q = 0; q <= 16; q++) { const u = q / 16; const p = p0.clone().lerp(p1, u); p.y -= Math.sin(u * Math.PI) * sag; pts.push(p); }
    const curve = new THREE.CatmullRomCurve3(pts);
    root.add(new THREE.Mesh(g(new THREE.TubeGeometry(curve, 20, 0.012, 4, false)), cableM));
    if (rnd() < 0.6) for (let q = 1; q < 12; q++) { const bb = new THREE.Mesh(bulbG, bulbM); bb.position.copy(curve.getPoint(q / 12)).add(V(0, -0.05, 0)); root.add(bb); }
    cables++;
  }
  // ---- puddles (wet floor reflecting the neon)
  if (L.tname !== 'pool' && L.tname !== 'space') {
    const wet = new THREE.MeshStandardMaterial({ color: 0x0a0c0e, roughness: 0.04, metalness: 0.9, transparent: true, opacity: 0.85, depthWrite: false });
    const nodes = [...L.nodes.values()].filter(n => !n.stair && !n.blocked);
    for (let k = 0; k < 12 && nodes.length; k++) {
      const nd = nodes[Math.floor(rnd() * nodes.length)];
      const pd = new THREE.Mesh(g(new THREE.CircleGeometry(0.5 + rnd() * 0.8, 14)), wet);
      pd.rotation.x = -Math.PI / 2; pd.scale.set(1, 0.5 + rnd() * 0.6, 1); pd.position.copy(nd.p).add(V(rnd() - 0.5, 0.012, rnd() - 0.5)); pd.renderOrder = 1; root.add(pd);
    }
  }
  // ---- soft light cones under ceiling lamps
  const ct = getConeTex();
  for (const lp of L.lamps) {
    if (lp.under || lp.neon) continue;
    const h = 2.6;
    const cm = new THREE.MeshBasicMaterial({ map: ct, color: (L.lampColor || new THREE.Color(1, 1, 1)).clone().multiplyScalar(0.1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true });
    own.push(cm);
    const cone = new THREE.Mesh(g(new THREE.CylinderGeometry(0.15, 1.3, h, 16, 1, true)), cm);
    cone.position.copy(lp.pos).add(V(0, -h / 2 - 0.05, 0)); root.add(cone);
    lp.cone = cm;
  }
  upd.push(() => { for (const lp of L.lamps) if (lp.cone) lp.cone.opacity = lp.f; });
  L.updaters.push((dt, t) => { for (const u of upd) u(dt, t); });
  return { root, dispose() { for (const o of own) o.dispose && o.dispose(); } };
}
