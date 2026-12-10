// "하늘섬 아쿠아리움" floor: floating glossy islands at different heights, glass bridges and stairs, bubble lifts,
// a giant water orb with fish. Low gravity. Falling into the clouds kills you.
import * as THREE from 'three';
import { spawnPart } from './assets.js';
import { obb } from './boxworld.js';
import { kitMat, procMat } from './mats.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildAero(rnd, root) {
  const white = kitMat('Kit_aero', 'Floor') || procMat('glossy', 0xf0f4f8);
  const aqua = kitMat('Kit_aero', 'Edge') || procMat('glossy', 0x30d0c0);
  const glass = new THREE.MeshStandardMaterial({ color: 0xb0f0ff, transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide, emissive: 0x60c8e0, emissiveIntensity: 0.25 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe0e8f0, roughness: 0.2, metalness: 0.9, flatShading: true });
  const under = procMat('glossy', 0xb8d8e8, null, { m: { roughness: 0.4 } });
  const boxes = [], spots = [], lifts = [], props = [];
  const col = (x0, y0, z0, x1, y1, z1, f) => { const b = new THREE.Box3(V(x0, y0, z0), V(x1, y1, z1)); if (f) Object.assign(b, f); boxes.push(b); return b; };
  const islands = [];
  // ---- island layout: start island + rings
  const start = { x: 0, z: 6, y: 0, w: 16, d: 14, shape: 'rect', start: true };
  islands.push(start);
  const tryAdd = (isl) => {
    for (const o of islands) { if (Math.abs(isl.x - o.x) < (isl.w + o.w) / 2 + 5 && Math.abs(isl.z - o.z) < (isl.d + o.d) / 2 + 5) return false; }
    islands.push(isl); return true;
  };
  const heights = [-3, 0, 3, 3, 6, 6, 9, 12];
  for (let t = 0; t < 400 && islands.length < 15; t++) {
    const a = rnd() * Math.PI * 2, r = 18 + rnd() * 34;
    const isl = { x: Math.cos(a) * r, z: 10 + Math.sin(a) * r, y: heights[rnd.int(heights.length)], w: 8 + rnd.int(4) * 2, d: 8 + rnd.int(4) * 2, shape: rnd() < 0.5 ? 'oct' : 'rect' };
    if (isl.z < 0 && Math.abs(isl.x) < 14) continue; // keep the space behind the elevator clear
    tryAdd(isl);
  }
  // central orb island = the biggest non-start
  const orbIsl = islands.slice(1).sort((a, b) => (b.w * b.d) - (a.w * a.d))[0];
  if (orbIsl) { orbIsl.w = Math.max(orbIsl.w, 14); orbIsl.d = Math.max(orbIsl.d, 14); orbIsl.shape = 'oct'; orbIsl.orb = true; }
  // ---- island meshes + colliders
  for (const isl of islands) {
    const { x, z, y, w, d } = isl;
    const g = new THREE.Group(); g.position.set(x, y, z); root.add(g);
    if (isl.shape === 'oct') {
      const r = Math.min(w, d) / 2, cut = r * 0.41;
      const shape = new THREE.Shape();
      const pts = [[-r + cut, -r], [r - cut, -r], [r, -r + cut], [r, r - cut], [r - cut, r], [-r + cut, r], [-r, r - cut], [-r, -r + cut]];
      shape.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) shape.lineTo(p[0], p[1]);
      const top = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false }), [white, aqua]);
      top.rotation.x = Math.PI / 2; top.position.y = 0; g.add(top); top.receiveShadow = true; top.castShadow = true;
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.2, r * 1.1, 8), under); cone.rotation.y = Math.PI / 8; cone.position.y = -0.6 - r * 0.55; g.add(cone);
      isl.w = isl.d = r * 2;
      col(x - r + cut, y - 0.6, z - r, x + r - cut, y, z + r);
      col(x - r, y - 0.6, z - r + cut, x + r, y, z + r - cut);
      boxes.push(obb(x, z, r * 0.92, r * 0.92, y - 0.6, y, Math.PI / 4));
      isl.rIn = r - cut * 0.5;
    } else {
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), [aqua, aqua, white, under, aqua, aqua]); top.position.y = -0.3; g.add(top); top.receiveShadow = true; top.castShadow = true;
      const keel = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(w, d) * 0.45, 0.5, Math.min(w, d) * 0.6, 6), under); keel.position.y = -0.6 - Math.min(w, d) * 0.3; g.add(keel);
      col(x - w / 2, y - 0.6, z - d / 2, x + w / 2, y, z + d / 2);
      isl.rIn = Math.min(w, d) / 2 - 1;
    }
    // trim ring light strip
    const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(isl.w, isl.d) * 0.48, 0.05, 4, 24), new THREE.MeshBasicMaterial({ color: 0x80f0ff })); ring.rotation.x = Math.PI / 2; ring.position.y = -0.62; g.add(ring);
    // spots on top
    const n = Math.floor(isl.w * isl.d / 18);
    for (let k = 0; k < n; k++) spots.push({ p: V(x + (rnd() - 0.5) * (isl.rIn * 1.6), y, z + (rnd() - 0.5) * (isl.rIn * 1.6)), isl, yaw: rnd() * Math.PI * 2 });
  }
  // ---- connections: minimum spanning tree over island centres + a few extra
  const edges = [];
  for (let a = 0; a < islands.length; a++) for (let b = a + 1; b < islands.length; b++) {
    const A = islands[a], Bq = islands[b]; edges.push({ a, b, d: Math.hypot(A.x - Bq.x, A.z - Bq.z) + Math.abs(A.y - Bq.y) * 2 });
  }
  edges.sort((p, q) => p.d - q.d);
  const par = islands.map((_, i) => i), f = x => par[x] === x ? x : (par[x] = f(par[x]));
  const links = [];
  for (const e of edges) { if (f(e.a) !== f(e.b)) { par[f(e.a)] = f(e.b); links.push(e); } else if (rnd() < 0.12 && e.d < 40) links.push(e); }
  for (const e of links) {
    const A = islands[e.a], Bq = islands[e.b];
    const dy = Bq.y - A.y;
    if (Math.abs(dy) >= 6 && rnd() < 0.6) { addLift(A, Bq); continue; }
    addBridge(A, Bq);
  }
  function edgePoint(isl, tx, tz) {
    const dx = tx - isl.x, dz = tz - isl.z, L = Math.hypot(dx, dz) || 1;
    const r = isl.shape === 'oct' ? isl.w / 2 - 0.3 : Math.min(isl.w / 2 / Math.max(1e-3, Math.abs(dx / L)), isl.d / 2 / Math.max(1e-3, Math.abs(dz / L))) - 0.3;
    return V(isl.x + dx / L * r, isl.y, isl.z + dz / L * r);
  }
  function addBridge(A, Bq) {
    const p0 = edgePoint(A, Bq.x, Bq.z), p1 = edgePoint(Bq, A.x, A.z);
    const dx = p1.x - p0.x, dz = p1.z - p0.z, len = Math.hypot(dx, dz); if (len < 0.5) return;
    const yaw = Math.atan2(dx, dz); // local +Z along the bridge
    const steps = Math.max(1, Math.round(Math.abs(p1.y - p0.y) / 0.25));
    const flat = Math.abs(p1.y - p0.y) < 0.01;
    const hw = 1.3;
    const grp = new THREE.Group(); grp.position.copy(p0); grp.rotation.y = yaw; root.add(grp);
    if (flat) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.15, len + 0.6), [chrome, chrome, glass, glass, chrome, chrome]); deck.position.set(0, -0.075, len / 2); grp.add(deck);
      boxes.push(obb(p0.x + dx / 2, p0.z + dz / 2, hw, (len + 0.6) / 2, p0.y - 0.15, p0.y, yaw));
    } else {
      const n = steps, run = len / n, rise = (p1.y - p0.y) / n;
      for (let k = 0; k < n; k++) {
        const top = p0.y + rise * (k + 1) - (rise < 0 ? rise : 0) * 0;
        const yTop = rise > 0 ? p0.y + rise * (k + 1) : p0.y + rise * k;
        const s = new THREE.Mesh(new THREE.BoxGeometry(hw * 2, 0.18, run + 0.02), [chrome, chrome, white, under, chrome, chrome]);
        s.position.set(0, yTop - p0.y - 0.09, run * (k + 0.5)); grp.add(s);
        const c = p0.clone().add(V(dx / len * run * (k + 0.5), 0, dz / len * run * (k + 0.5)));
        boxes.push(obb(c.x, c.z, hw, run / 2 + 0.01, yTop - 0.18 - (rise > 0 ? 0 : 0), yTop, yaw));
        void top;
      }
    }
    // glass rails both sides
    for (const s of [-1, 1]) {
      const yy = (p1.y - p0.y);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, len), glass);
      rail.position.set(s * hw, 0.45 + yy / 2, len / 2); rail.rotation.x = -Math.atan2(yy, len); grp.add(rail);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, Math.hypot(len, yy)), chrome); bar.position.set(s * hw, 0.92 + yy / 2, len / 2); bar.rotation.x = -Math.atan2(yy, len); grp.add(bar);
      const cxw = p0.x + dx / 2 + Math.cos(yaw) * s * hw, czw = p0.z + dz / 2 - Math.sin(yaw) * s * hw;
      boxes.push(Object.assign(obb(cxw, czw, 0.06, len / 2, Math.min(p0.y, p1.y), Math.max(p0.y, p1.y) + 1.3, yaw), { noLos: true, noGround: true }));
    }
    // arch over the middle of long bridges
    if (len > 12 && rnd() < 0.5) { const ar = spawnPart('Kit_aero', 'Arch', grp); if (ar) { ar.position.set(0, (p1.y - p0.y) / 2, len / 2); ar.scale.setScalar(0.75); } }
  }
  function addLift(A, Bq) {
    const lo = A.y < Bq.y ? A : Bq, hi = A.y < Bq.y ? Bq : A;
    // lift column sits at the edge of the low island facing the high one; a short bridge links its top to the high island
    const p = edgePoint(lo, hi.x, hi.z); const back = V(lo.x - p.x, 0, lo.z - p.z).normalize().multiplyScalar(1.4); p.add(back);
    lifts.push({ p: p.clone(), y0: lo.y, y1: hi.y + 1.2, r: 1.1 });
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, hi.y - lo.y + 2, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x9feaff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
    tube.position.set(p.x, (lo.y + hi.y) / 2 + 1, p.z); root.add(tube);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.12, 16), new THREE.MeshStandardMaterial({ color: 0x60e0ff, emissive: 0x30c0ff, emissiveIntensity: 1.5 })); pad.position.set(p.x, lo.y + 0.06, p.z); root.add(pad);
    // landing ledge at the top, attached toward the high island
    const top = V(p.x, hi.y, p.z); const toHi = V(hi.x - p.x, 0, hi.z - p.z); const dist = toHi.length(); toHi.normalize();
    const e = edgePoint(hi, p.x, p.z);
    const fake = { x: p.x, z: p.z, y: hi.y, w: 3, d: 3, shape: 'rect' };
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, 3), [chrome, chrome, white, under, chrome, chrome]); ledge.position.set(top.x + toHi.x * 2.4, hi.y - 0.15, top.z + toHi.z * 2.4); root.add(ledge);
    col(ledge.position.x - 1.5, hi.y - 0.3, ledge.position.z - 1.5, ledge.position.x + 1.5, hi.y, ledge.position.z + 1.5);
    const fakeL = Object.assign({}, fake, { x: ledge.position.x, z: ledge.position.z });
    if (V(e.x - ledge.position.x, 0, e.z - ledge.position.z).length() > 2) addBridge(fakeL, hi);
    void dist;
  }
  // ---- decorations
  if (orbIsl) { const o = spawnPart('Kit_aero', 'Orb', root); if (o) { o.position.set(orbIsl.x, orbIsl.y, orbIsl.z); o.scale.setScalar(1.3); props.push({ obj: o, kind: 'orb' }); col(orbIsl.x - 2.2, orbIsl.y, orbIsl.z - 2.2, orbIsl.x + 2.2, orbIsl.y + 0.6, orbIsl.z + 2.2); col(orbIsl.x - 0.6, orbIsl.y, orbIsl.z - 0.6, orbIsl.x + 0.6, orbIsl.y + 3.5, orbIsl.z + 0.6); } }
  const deco = ['Tree', 'Bench', 'Kiosk', 'Fountain', 'Turbine', 'Tree', 'Bench'];
  for (const isl of islands) {
    if (isl.orb) continue;
    const n = isl.start ? 2 : 1 + rnd.int(3);
    for (let k = 0; k < n; k++) {
      const name = isl.start ? (k === 0 ? 'Fountain' : 'Tree') : deco[rnd.int(deco.length)];
      const a = rnd() * Math.PI * 2, rr = isl.rIn * (name === 'Turbine' ? 0.95 : 0.55 + rnd() * 0.3);
      const px = isl.x + Math.cos(a) * rr, pz = isl.z + Math.sin(a) * rr;
      if (isl.start && pz < 6 && Math.abs(px) < 4) continue;
      const o = spawnPart('Kit_aero', 'Prop_' + name, root); if (!o) continue;
      o.position.set(px, isl.y, pz); o.rotation.y = rnd() * Math.PI * 2; props.push({ obj: o, kind: name });
      o.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(o); if (name === 'Turbine') { bb.min.x = px - 0.3; bb.max.x = px + 0.3; bb.min.z = pz - 0.3; bb.max.z = pz + 0.3; }
      if (name !== 'Tree') boxes.push(bb); else col(px - 0.6, isl.y, pz - 0.6, px + 0.6, isl.y + 1.8, pz + 0.6);
    }
  }
  // clouds below and around + drifting bubbles
  for (let k = 0; k < 26; k++) {
    const c = spawnPart('Kit_aero', 'Prop_Cloud', root); if (!c) continue;
    const a = rnd() * Math.PI * 2, r = 20 + rnd() * 80;
    c.position.set(Math.cos(a) * r, -18 - rnd() * 16 + (k % 4 === 0 ? 30 : 0), 10 + Math.sin(a) * r); c.scale.setScalar(1.5 + rnd() * 2.5);
    c.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  }
  const bubbles = [];
  for (let k = 0; k < 30; k++) {
    const b = spawnPart('Kit_aero', 'Prop_Bubble', root); if (!b) continue;
    b.position.set((rnd() - 0.5) * 90, -5 + rnd() * 30, 10 + (rnd() - 0.5) * 90); b.scale.setScalar(0.4 + rnd() * 1.2);
    b.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    bubbles.push({ obj: b, v: 0.3 + rnd() * 0.8, ph: rnd() * 6 });
  }
  // sky dome
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 128; const ctx = cv.getContext('2d');
  const gr = ctx.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#0838a0'); gr.addColorStop(0.3, '#1a78e0'); gr.addColorStop(0.5, '#5cc0ff'); gr.addColorStop(0.58, '#b8ecff'); gr.addColorStop(0.75, '#3a9ee0'); gr.addColorStop(1, '#1a60b0');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 4, 128);
  const skyTex = new THREE.CanvasTexture(cv); skyTex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 16, 12), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, toneMapped: false }));
  root.add(sky);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(9, 16), new THREE.MeshBasicMaterial({ color: 0xfffbe0, fog: false, toneMapped: false })); sun.position.set(-60, 80, 110); sun.lookAt(0, 0, 0); root.add(sun);
  return { boxes, spots, lifts, props, bubbles, islands, start };
}
