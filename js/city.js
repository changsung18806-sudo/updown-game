// Cyberpunk backdrop for the roof casino: neon towers with lit windows, Korean/English neon signs, holo ads,
// flying traffic, rain, lightning. Everything procedural, merged into a few draw calls.
import * as THREE from 'three';
import { G } from './ctx.js';
import { Sfx } from './audio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'); draw(ctx, w, h);
  const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function windowTex(seed, tint) {
  const r = rng(seed);
  const t = canvasTex(64, 64, (c, w, h) => {
    c.fillStyle = '#07060c'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
      const v = r(); if (v < 0.55) continue;
      c.fillStyle = v > 0.97 ? '#ff4fd0' : v > 0.93 ? '#4ff0ff' : tint[Math.floor(r() * tint.length)];
      c.fillRect(x * 8 + 2, y * 4 + 1, 5, 2);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// merge boxes with world-scaled UVs (1 texture repeat = 8m wide, 16m tall)
function boxesGeo(list) {
  const pos = [], uv = [], idx = [];
  for (const b of list) {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d);
    const p = g.attributes.position, u = g.attributes.uv, n = g.attributes.normal, base = pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i) + b.x, p.getY(i) + b.y, p.getZ(i) + b.z);
      const side = Math.abs(n.getX(i)) > 0.5 ? b.d : b.w, top = Math.abs(n.getY(i)) > 0.5;
      uv.push(top ? 0.01 : u.getX(i) * side / 8 + b.uo, top ? 0.01 : u.getY(i) * b.h / 16);
    }
    const ix = g.index; for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const SIGNS = [['노래방', '#ff3fa0'], ['24시', '#40f0ff'], ['PC방', '#80ff60'], ['호텔', '#ff4040'], ['CASINO', '#ffd030'], ['전당포', '#ff7a20'], ['치킨', '#ffe040'],
  ['수리', '#40c0ff'], ['大運', '#ff3060'], ['승강기', '#ff60ff'], ['OPEN', '#40ffb0'], ['해장국', '#ffa040'], ['BAR', '#c060ff'], ['약국', '#40ff80']];
function signTex(text, color, vertical) {
  const w = vertical ? 48 : 32 + text.length * 26, h = vertical ? 30 + text.length * 30 : 44;
  return canvasTex(w, h, (c) => {
    c.fillStyle = 'rgba(8,4,14,0.92)'; c.fillRect(0, 0, w, h);
    c.strokeStyle = color; c.lineWidth = 2; c.strokeRect(3, 3, w - 6, h - 6);
    c.font = '24px Galmuri'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = color;
    if (vertical) [...text].forEach((ch, i) => c.fillText(ch, w / 2, 27 + i * 30)); else c.fillText(text, w / 2, h / 2 + 1);
  });
}
export function buildCity(parent) {
  const root = new THREE.Group(); parent.add(root);
  const r = rng(1337); const disp = [];
  const tints = [['#ffcf80', '#ffe0a0', '#c0d0ff'], ['#80d0ff', '#a0e8ff', '#ffffff'], ['#ff9ad0', '#ffd0f0', '#ffe0a0']];
  const groups = [[], [], []];
  const towers = [];
  for (let k = 0; k < 120; k++) {
    const a = r() * Math.PI * 2, d = 38 + r() * 70;
    const x = Math.cos(a) * d, z = 6 + Math.sin(a) * d;
    const w = 6 + r() * 12, dd = 6 + r() * 12, h = 30 + r() * (d > 70 ? 110 : 70);
    const y = -40 + h / 2;
    groups[k % 3].push({ x, y, z, w, h, d: dd, uo: r() });
    towers.push({ x, z, w, d: dd, top: y + h / 2 });
    if (r() < 0.35) groups[(k + 1) % 3].push({ x, y: y + h / 2 + 3, z, w: w * 0.5, h: 6, d: dd * 0.5, uo: r() });
  }
  groups.forEach((list, gi) => {
    const tex = windowTex(11 + gi, tints[gi]);
    const m = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff }); m.color.setScalar(1.25);
    const mesh = new THREE.Mesh(boxesGeo(list), m); mesh.matrixAutoUpdate = false; root.add(mesh); disp.push(mesh.geometry, m, tex);
  });
  // neon signs on tower faces facing the roof, roof-top billboards, rooftop red beacons
  const signMeshes = [];
  const near = towers.filter(t => Math.hypot(t.x, t.z - 6) < 75).sort(() => r() - 0.5).slice(0, 26);
  near.forEach((t, k) => {
    const [txt, col] = SIGNS[k % SIGNS.length]; const vertical = r() < 0.5 && txt.length <= 4;
    const tex = signTex(txt, col, vertical);
    const sc = vertical ? 0.1 : 0.09;
    const geo = new THREE.PlaneGeometry(tex.image.width * sc, tex.image.height * sc);
    const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true, side: THREE.DoubleSide, fog: false });
    m.color.setScalar(1.6);
    const mesh = new THREE.Mesh(geo, m);
    const to = V(-t.x, 0, 6 - t.z).normalize();
    mesh.position.set(t.x + to.x * (Math.max(t.w, t.d) / 2 + 0.6), Math.min(t.top - 6, 2 + r() * 22), t.z + to.z * (Math.max(t.w, t.d) / 2 + 0.6));
    mesh.lookAt(0, mesh.position.y, 6);
    root.add(mesh); disp.push(geo, m, tex);
    signMeshes.push({ m, base: 1.6, ph: r() * 100, flick: r() < 0.25 });
  });
  // holographic ad planes (scrolling, flickering)
  const holoTex = canvasTex(128, 64, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgba(255,60,200,0.7)'); g.addColorStop(1, 'rgba(40,220,255,0.7)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff'; c.font = '24px Galmuri'; c.textAlign = 'center'; c.fillText('잭팟 x3', w / 2, 28); c.font = '12px Galmuri'; c.fillText('오늘 밤 옥상에서', w / 2, 50);
    c.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < h; y += 2) c.fillRect(0, y, w, 1);
  });
  const holos = [];
  for (let k = 0; k < 3; k++) {
    const m = new THREE.MeshBasicMaterial({ map: holoTex, transparent: true, opacity: 0.75, toneMapped: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), m);
    const a = -Math.PI / 2 + (k - 1) * 0.9; p.position.set(Math.cos(a) * 55, 18 + k * 6, 6 + Math.sin(a) * 55); p.lookAt(0, p.position.y, 6);
    root.add(p); holos.push({ m, ph: k * 2.1 }); disp.push(p.geometry, m);
  }
  disp.push(holoTex);
  // flying traffic: little light pairs moving on lanes
  const carGeo = new THREE.BoxGeometry(1.6, 0.4, 0.7);
  const cars = [];
  const carMats = [0xfff0d0, 0xff3040, 0x40e0ff].map(c => { const m = new THREE.MeshBasicMaterial({ color: c, toneMapped: false, fog: false }); m.color.multiplyScalar(2); disp.push(m); return m; });
  for (let k = 0; k < 26; k++) {
    const lane = k % 4; const mesh = new THREE.Mesh(carGeo, carMats[k % 3]);
    root.add(mesh);
    cars.push({ mesh, r: 34 + lane * 9 + r() * 4, y: 8 + lane * 5 + r() * 2, a: r() * Math.PI * 2, s: (lane % 2 ? 1 : -1) * (0.05 + r() * 0.05) });
  }
  disp.push(carGeo);
  // beacons
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false, fog: false }); disp.push(beaconMat);
  const bGeo = new THREE.SphereGeometry(0.5, 6, 4); disp.push(bGeo);
  for (const t of towers.filter(t => t.top > 25).slice(0, 18)) { const b = new THREE.Mesh(bGeo, beaconMat); b.position.set(t.x, t.top + 0.6, t.z); root.add(b); }
  // rain: line segments that follow the camera
  const N = G.touch ? 500 : 1200, rp = new Float32Array(N * 6), rv = [];
  for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 40, y = Math.random() * 20, z = (Math.random() - 0.5) * 40; rp.set([x, y, z, x + 0.05, y - 0.5, z], i * 6); rv.push(14 + Math.random() * 6); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rm = new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.35, fog: false });
  const rain = new THREE.LineSegments(rg, rm); rain.frustumCulled = false; root.add(rain); disp.push(rg, rm);
  // lightning
  const flash = new THREE.DirectionalLight(0xd8e0ff, 0); flash.position.set(20, 60, -40); root.add(flash);
  let nextBolt = 6 + Math.random() * 10, boltT = 0;
  // purple haze far plane
  const haze = new THREE.Mesh(new THREE.CylinderGeometry(120, 120, 80, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x2a0f3a, side: THREE.BackSide, fog: false, transparent: true, opacity: 0.85 }));
  haze.position.set(0, 0, 6); root.add(haze); disp.push(haze.geometry, haze.material);
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(118, 118, 14, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xff3fa0, side: THREE.BackSide, fog: false, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.set(0, -14, 6); root.add(glow); disp.push(glow.geometry, glow.material);

  return {
    boxes: [],
    update(dt, t) {
      for (const s of signMeshes) { const on = s.flick ? (Math.sin(t * 13 + s.ph) > -0.7 || Math.sin(t * 3 + s.ph) > 0.5 ? 1 : 0.15) : 1; s.m.color.setScalar(s.base * on); }
      for (const h of holos) { h.m.opacity = 0.55 + 0.2 * Math.sin(t * 2 + h.ph) - (Math.random() < 0.02 ? 0.4 : 0); h.m.map.offset.y = (t * 0.05) % 1; }
      for (const c of cars) { c.a += c.s * dt; c.mesh.position.set(Math.cos(c.a) * c.r, c.y + Math.sin(t * 0.5 + c.r) * 0.6, 6 + Math.sin(c.a) * c.r); c.mesh.rotation.y = -c.a + (c.s > 0 ? 0 : Math.PI); }
      const cam = G.camera.position, a = rg.attributes.position;
      for (let i = 0; i < N; i++) {
        let y = a.array[i * 6 + 1] - rv[i] * dt; let x = a.array[i * 6], z = a.array[i * 6 + 2];
        if (y < cam.y - 4 || Math.abs(x - cam.x) > 20 || Math.abs(z - cam.z) > 20) { y = cam.y + 10 + Math.random() * 6; x = cam.x + (Math.random() - 0.5) * 40; z = cam.z + (Math.random() - 0.5) * 40; }
        a.array[i * 6] = x; a.array[i * 6 + 1] = y; a.array[i * 6 + 2] = z; a.array[i * 6 + 3] = x + 0.05; a.array[i * 6 + 4] = y - 0.5; a.array[i * 6 + 5] = z;
      }
      a.needsUpdate = true;
      // no rain inside the lift
      rain.visible = !(G.elevator && G.elevator.inside(cam));
      nextBolt -= dt;
      if (nextBolt <= 0) { nextBolt = 12 + Math.random() * 18; boltT = 0.5; setTimeout(() => Sfx.play('thunder', 0.7, 0.9 + Math.random() * 0.2), 300 + Math.random() * 900); }
      if (boltT > 0) { boltT -= dt; flash.intensity = Math.random() < 0.5 ? 2.5 : 0.2; haze.material.color.set(boltT > 0.1 ? 0x6a50a0 : 0x2a0f3a); } else { flash.intensity = 0; haze.material.color.set(0x2a0f3a); }
    },
    dispose() { for (const d of disp) d.dispose && d.dispose(); },
  };
}
