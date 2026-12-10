// 1F casino hall (replaces the rooftop): patterned carpet, damask walls with wood wainscot, marble columns,
// chandeliers, rows of decor slot cabinets, card + roulette tables, a bar, the exchange cage. The lift opens into it.
import * as THREE from 'three';
import { G } from './ctx.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function tex(w, h, draw, rep) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
const noiseFill = (c, w, h, a, r) => { for (let i = 0; i < w * h * 0.25; i++) { c.fillStyle = `rgba(0,0,0,${a * r()})`; c.fillRect(Math.floor(r() * w), Math.floor(r() * h), 1, 1); } };

export const HALL = { x0: -12, x1: 12, z0: 1.7, z1: 19, H: 5.2 };

export function buildCasino(parent) {
  const root = new THREE.Group(); parent.add(root);
  const r = rng(77), disp = [], boxes = [], upd = [];
  const own = o => { if (o.geometry) disp.push(o.geometry); return o; };
  const M = (opt) => { const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.8 }, opt)); disp.push(m); return m; };
  const box = (w, h, d, x, y, z, m, collide = true, ry = 0) => {
    const o = own(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; root.add(o);
    if (collide) { o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); boxes.push(b); }
    return o;
  };
  const cyl = (rt, rb, h, x, y, z, m, seg = 16, collide = true) => {
    const o = own(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m)); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; root.add(o);
    if (collide) boxes.push(new THREE.Box3(V(x - rb, y - h / 2, z - rb), V(x + rb, y + h / 2, z + rb)));
    return o;
  };
  const { x0, x1, z0, z1, H } = HALL, W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;

  // ---- textures
  const carpetT = tex(64, 64, (c, w, h) => {
    c.fillStyle = '#5a0e14'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#a07a20'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(32, 4); c.lineTo(60, 32); c.lineTo(32, 60); c.lineTo(4, 32); c.closePath(); c.stroke();
    c.fillStyle = '#1a3a2a'; c.beginPath(); c.moveTo(32, 18); c.lineTo(46, 32); c.lineTo(32, 46); c.lineTo(18, 32); c.closePath(); c.fill();
    c.fillStyle = '#c89a30'; c.fillRect(30, 30, 4, 4); for (const [x, y] of [[0, 0], [64, 0], [0, 64], [64, 64]]) c.fillRect(x - 3, y - 3, 6, 6);
    noiseFill(c, w, h, 0.35, rng(3));
  }, [W / 2, D / 2]);
  const damaskT = tex(64, 64, (c, w, h) => {
    c.fillStyle = '#3a1418'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#56222a';
    for (const [ox, oy] of [[16, 16], [48, 48]]) { c.beginPath(); c.ellipse(ox, oy, 7, 12, 0, 0, Math.PI * 2); c.fill(); c.fillRect(ox - 1, oy - 16, 2, 32); c.fillRect(ox - 10, oy - 1, 20, 2); }
    noiseFill(c, w, h, 0.25, rng(5));
  }, [W / 1.5, 2]);
  const woodT = tex(64, 64, (c, w, h) => {
    c.fillStyle = '#3a2214'; c.fillRect(0, 0, w, h); const rr = rng(9);
    for (let y = 0; y < h; y++) { c.fillStyle = `rgba(${rr() < 0.5 ? '90,60,30' : '20,10,4'},${0.25 * rr()})`; c.fillRect(0, y, w, 1); }
    c.fillStyle = 'rgba(0,0,0,0.5)'; for (let x = 0; x < w; x += 16) c.fillRect(x, 0, 1, h);
  }, [W / 2, 1]);
  const marbleT = tex(64, 64, (c, w, h) => {
    c.fillStyle = '#e6e0d4'; c.fillRect(0, 0, w, h); const rr = rng(11);
    c.strokeStyle = 'rgba(90,80,70,0.35)'; for (let k = 0; k < 6; k++) { c.beginPath(); let x = rr() * w, y = 0; c.moveTo(x, y); while (y < h) { x += (rr() - 0.5) * 10; y += 6; c.lineTo(x, y); } c.stroke(); }
  });
  const ceilT = tex(64, 64, (c, w, h) => { c.fillStyle = '#20140e'; c.fillRect(0, 0, w, h); c.strokeStyle = '#6a4a1a'; c.lineWidth = 3; c.strokeRect(4, 4, 56, 56); c.strokeStyle = '#120a06'; c.strokeRect(10, 10, 44, 44); }, [W / 4, D / 4]);
  disp.push(carpetT, damaskT, woodT, marbleT, ceilT);
  const carpet = M({ map: carpetT, roughness: 0.95 }), wall = M({ map: damaskT, roughness: 0.9 }), wood = M({ map: woodT, roughness: 0.55 });
  const gold = M({ color: 0xc8a040, metalness: 0.8, roughness: 0.35 }), marble = M({ map: marbleT, roughness: 0.3 }), ceil = M({ map: ceilT, roughness: 0.9 });
  const felt = M({ color: 0x1a5a32, roughness: 1 }), black = M({ color: 0x141214, roughness: 0.6 }), velvet = M({ color: 0x8a1018, roughness: 1 });

  // ---- shell
  box(W, 0.2, D + 4, cx, -0.1, cz - 1, carpet);                 // floor (slab collider)
  const ceilM = own(new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceil)); ceilM.rotation.x = Math.PI / 2; ceilM.position.set(cx, H, cz); root.add(ceilM);
  const wallSeg = (w, x, z, ry) => {   // damask upper + wood wainscot + gold rail
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; root.add(g);
    const up = own(new THREE.Mesh(new THREE.PlaneGeometry(w, H - 1.2), wall)); up.position.set(0, 1.2 + (H - 1.2) / 2, 0); up.receiveShadow = true; g.add(up);
    const lo = own(new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, 0.08), wood)); lo.position.set(0, 0.6, 0.04); lo.receiveShadow = true; g.add(lo);
    const rail = own(new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, 0.12), gold)); rail.position.set(0, 1.22, 0.05); g.add(rail);
    const crown = own(new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, 0.2), gold)); crown.position.set(0, H - 0.09, 0.08); g.add(crown);
  };
  wallSeg(D, x0, cz, Math.PI / 2); wallSeg(D, x1, cz, -Math.PI / 2); wallSeg(W, cx, z1, Math.PI);
  // front wall with the lift opening (|x| < 1.62, y < 3.0)
  wallSeg(-1.62 - x0, (x0 - 1.62) / 2, z0, 0); wallSeg(x1 - 1.62, (x1 + 1.62) / 2, z0, 0);
  const hdr = own(new THREE.Mesh(new THREE.PlaneGeometry(3.24, H - 3.0), wall)); hdr.position.set(0, 3.0 + (H - 3.0) / 2, z0); root.add(hdr);
  for (const [w, x, z, ry] of [[D, x0 - 0.1, cz, 0], [D, x1 + 0.1, cz, 0]]) boxes.push(new THREE.Box3(V(x - 0.1, 0, z0), V(x + 0.1, H, z1)));
  boxes.push(new THREE.Box3(V(x0, 0, z1), V(x1, H, z1 + 0.2)));
  boxes.push(new THREE.Box3(V(x0, 0, z0 - 0.25), V(-1.62, H, z0)), new THREE.Box3(V(1.62, 0, z0 - 0.25), V(x1, H, z0)), new THREE.Box3(V(-1.62, 3.0, z0 - 0.25), V(1.62, H, z0)));
  // lift portal: gold frame + marquee
  box(0.18, 3.1, 0.14, -1.71, 1.55, z0 + 0.07, gold, false); box(0.18, 3.1, 0.14, 1.71, 1.55, z0 + 0.07, gold, false); box(3.6, 0.2, 0.14, 0, 3.1, z0 + 0.07, gold, false);

  // ---- columns
  for (const x of [-6.5, 6.5]) for (const z of [6, 13.5]) {
    cyl(0.42, 0.42, H, x, H / 2, z, marble, 16);
    cyl(0.6, 0.6, 0.3, x, 0.15, z, gold, 16, false); cyl(0.6, 0.5, 0.35, x, H - 0.18, z, gold, 16, false);
  }
  // ---- chandeliers (crystal clusters + warm lights)
  const crystal = M({ color: 0xfff4d8, emissive: 0xffe0a0, emissiveIntensity: 2.2, roughness: 0.1 });
  const lamps = [];
  for (const [x, z] of [[0, 6], [0, 13], [-6.5, 9.8], [6.5, 9.8]]) {
    const g = new THREE.Group(); g.position.set(x, H - 1.1, z); root.add(g);
    const rod = own(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), gold)); rod.position.y = 0.65; g.add(rod);
    const ring = own(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 6, 20), gold)); ring.rotation.x = Math.PI / 2; g.add(ring);
    const ring2 = own(new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 16), gold)); ring2.rotation.x = Math.PI / 2; ring2.position.y = -0.25; g.add(ring2);
    const cg = new THREE.OctahedronGeometry(0.07, 0); disp.push(cg);
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, rr = k % 2 ? 0.55 : 0.32; const c = new THREE.Mesh(cg, crystal); c.position.set(Math.cos(a) * rr, (k % 2 ? -0.12 : -0.38), Math.sin(a) * rr); c.scale.y = 1.8; g.add(c); }
    const l = new THREE.PointLight(0xffd8a0, 16, 14, 1.3); l.position.set(0, -0.4, 0); g.add(l); lamps.push(l);
  }
  // ---- decor slot cabinets along the side walls (own geometry, a handful of draw calls each)
  const cabM = M({ color: 0x5a0a10, roughness: 0.4, metalness: 0.3 });
  const symT = tex(96, 48, (c, w, h) => {
    c.fillStyle = '#f4ecd8'; c.fillRect(0, 0, w, h); c.font = '24px Galmuri'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const sy = [['7', '#c01818'], ['$', '#1a7a2a'], ['★', '#d0a010']]; sy.forEach(([s, col], i) => { c.fillStyle = col; c.fillText(s, 16 + i * 32, 25); });
    c.fillStyle = 'rgba(0,0,0,0.25)'; for (let x = 31; x < w; x += 32) c.fillRect(x, 0, 2, h);
  }); disp.push(symT);
  const screenM = M({ map: symT, emissive: 0xffffff, emissiveMap: symT, emissiveIntensity: 0.9, roughness: 0.3 });
  const topCols = [0xff3050, 0x30d0ff, 0xffc020, 0x60ff80].map(c => M({ color: c, emissive: c, emissiveIntensity: 2.4 }));
  const cabinets = [];
  const cabinet = (x, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; root.add(g);
    const add = (geo, m, px, py, pz, rx = 0) => { const o = own(new THREE.Mesh(geo, m)); o.position.set(px, py, pz); o.rotation.x = rx; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    add(new THREE.BoxGeometry(0.72, 1.0, 0.62), cabM, 0, 0.5, 0);
    add(new THREE.BoxGeometry(0.72, 0.9, 0.5), cabM, 0, 1.45, -0.06);
    add(new THREE.BoxGeometry(0.56, 0.3, 0.02), screenM, 0, 1.45, 0.2);
    add(new THREE.BoxGeometry(0.66, 0.06, 0.3), gold, 0, 1.02, 0.2, -0.3);
    const top = add(new THREE.BoxGeometry(0.72, 0.22, 0.52), topCols[cabinets.length % 4], 0, 2.0, -0.06);
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), gold, 0.42, 1.25, 0.05);
    add(new THREE.CylinderGeometry(0.2, 0.18, 0.5, 10), velvet, 0, 0.25, 0.75);  // stool
    g.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(g.children[0]); b.expandByScalar(0.02); b.max.y = 2.1; boxes.push(b);
    cabinets.push({ top, ph: r() * 10 });
  };
  for (let k = 0; k < 6; k++) { cabinet(x0 + 0.6, 4.5 + k * 1.0 + (k > 2 ? 4.5 : 0), Math.PI / 2); cabinet(x1 - 0.6, 4.5 + k * 1.0 + (k > 2 ? 4.5 : 0), -Math.PI / 2); }
  // ---- card tables (half-moon blackjack) and a roulette table
  const table = (x, z, ry) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; root.add(g);
    const top = own(new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.08, 20, 1, false, -Math.PI / 2, Math.PI), felt)); top.position.y = 0.86; top.castShadow = top.receiveShadow = true; g.add(top);
    const rim = own(new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.07, 6, 20, Math.PI), wood)); rim.rotation.x = Math.PI / 2; rim.rotation.z = Math.PI / 2; rim.position.y = 0.9; g.add(rim);
    const base = own(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 0.82, 10), black)); base.position.y = 0.41; g.add(base);
    const cardM = M({ color: 0xf8f4ea }); const cg = new THREE.BoxGeometry(0.08, 0.005, 0.11); disp.push(cg);
    for (let k = 0; k < 5; k++) { const c = new THREE.Mesh(cg, cardM); const a = -1.2 + k * 0.6; c.position.set(Math.sin(a) * 0.75, 0.905, Math.cos(a) * 0.75); c.rotation.y = a; g.add(c); }
    const chipG = new THREE.CylinderGeometry(0.03, 0.03, 0.06, 10); disp.push(chipG);
    for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(chipG, topCols[k]); c.position.set(-0.3 + k * 0.2, 0.93, 0.25); g.add(c); }
    for (let k = 0; k < 4; k++) { const a = -1.1 + k * 0.73; const s = own(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.62, 10), velvet)); s.position.set(Math.sin(a) * 1.45, 0.31, Math.cos(a) * 1.45); g.add(s); }
    boxes.push(new THREE.Box3(V(x - 1.15, 0, z - 1.15), V(x + 1.15, 0.95, z + 1.15)));
  };
  table(-4.0, 15.5, Math.PI); table(4.0, 15.5, Math.PI);
  // roulette: long table + spinning wheel
  box(2.6, 0.86, 1.2, -4.2, 0.43, 9.8, felt); box(2.7, 0.06, 1.3, -4.2, 0.89, 9.8, wood, false);
  const wheel = new THREE.Group(); wheel.position.set(-5.2, 0.95, 9.8); root.add(wheel);
  const bowl = own(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.36, 0.1, 24), wood)); wheel.add(bowl);
  const wT = tex(64, 64, (c, w, h) => { for (let k = 0; k < 16; k++) { c.fillStyle = k === 0 ? '#1a8a2a' : k % 2 ? '#b01010' : '#101010'; c.beginPath(); c.moveTo(32, 32); c.arc(32, 32, 32, k / 16 * Math.PI * 2, (k + 1) / 16 * Math.PI * 2); c.fill(); } c.fillStyle = '#c8a040'; c.beginPath(); c.arc(32, 32, 9, 0, 7); c.fill(); }); disp.push(wT);
  const face = own(new THREE.Mesh(new THREE.CircleGeometry(0.36, 24), M({ map: wT, roughness: 0.4 }))); face.rotation.x = -Math.PI / 2; face.position.y = 0.055; wheel.add(face);
  const ballM = M({ color: 0xffffff, roughness: 0.2 }); const ball = own(new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), ballM)); wheel.add(ball);
  upd.push((dt, t) => { face.rotation.z += dt * 1.6; const a = -t * 3.1; ball.position.set(Math.cos(a) * 0.3, 0.08, Math.sin(a) * 0.3); });
  // ---- bar along the back wall
  box(7, 1.1, 0.8, 0, 0.55, z1 - 1.9, wood); box(7.2, 0.08, 1.0, 0, 1.12, z1 - 1.9, marble, false);
  box(7, 2.4, 0.4, 0, 2.2, z1 - 0.25, black, false);
  const bottleCols = [0x2a7a3a, 0x8a4a14, 0xd8d0b0, 0x4a2a6a, 0xa01818];
  const bG = new THREE.CylinderGeometry(0.04, 0.045, 0.3, 8); disp.push(bG);
  const bMs = bottleCols.map(c => M({ color: c, emissive: c, emissiveIntensity: 0.5, roughness: 0.15, transparent: true, opacity: 0.85 }));
  for (let row = 0; row < 3; row++) {
    box(6.8, 0.04, 0.3, 0, 1.4 + row * 0.6, z1 - 0.5, gold, false);
    for (let k = 0; k < 22; k++) { const b = new THREE.Mesh(bG, bMs[(k * 7 + row * 3) % 5]); b.position.set(-3.2 + k * 0.3 + r() * 0.05, 1.57 + row * 0.6, z1 - 0.5); root.add(b); }
  }
  const backlight = new THREE.PointLight(0xffa860, 6, 6, 1.5); backlight.position.set(0, 2.2, z1 - 1.2); root.add(backlight);
  for (let k = 0; k < 6; k++) cyl(0.2, 0.16, 0.75, -2.5 + k, 0.38, z1 - 2.7, velvet, 10, false);
  // ---- exchange cage on the left wall
  box(0.6, 1.1, 3, x0 + 0.5, 0.55, 15.5, wood);
  const barsM = M({ color: 0xc8a040, metalness: 0.8, roughness: 0.3 });
  for (let k = 0; k < 12; k++) cyl(0.012, 0.012, 1.4, x0 + 0.75, 1.8, 14.1 + k * 0.25, barsM, 6, false);
  // ---- velvet rope stanchions at the lift mouth
  for (const x of [-2.4, 2.4]) for (const z of [2.6, 4.2]) { cyl(0.04, 0.04, 0.95, x, 0.48, z, gold, 8); cyl(0.14, 0.16, 0.05, x, 0.03, z, gold, 12, false); }
  for (const x of [-2.4, 2.4]) { const rope = own(new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.03, 6, 12, Math.PI), velvet)); rope.position.set(x, 0.95, 3.4); rope.rotation.set(Math.PI, Math.PI / 2, 0); rope.scale.set(1, 0.3, 1); root.add(rope); }
  // ---- neon signs
  const sign = (text, sub, col, w, h, x, y, z, ry) => {
    const t = tex(256, 64, (c, cw, ch) => {
      c.fillStyle = 'rgba(10,4,6,0.9)'; c.fillRect(0, 0, cw, ch); c.strokeStyle = col; c.lineWidth = 3; c.strokeRect(4, 4, cw - 8, ch - 8);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '24px Galmuri'; c.fillStyle = col; c.fillText(text, cw / 2, sub ? 24 : 33);
      if (sub) { c.font = '12px Galmuri'; c.fillStyle = '#f0e0c0'; c.fillText(sub, cw / 2, 48); }
    }); disp.push(t);
    const m = new THREE.MeshBasicMaterial({ map: t, toneMapped: false }); m.color.setScalar(1.5); disp.push(m);
    const o = own(new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)); o.position.set(x, y, z); o.rotation.y = ry; root.add(o); return m;
  };
  const s1 = sign('UP&DOWN 카지노', '정비반 전용 · 24시간', '#ffc840', 5, 1.25, 0, 4.0, z1 - 0.05, Math.PI);
  sign('BAR', null, '#ff50c0', 1.6, 0.4, 0, 3.7, z1 - 0.4, Math.PI);
  sign('환전소', '현금만', '#60ff90', 1.6, 0.4, x0 + 0.05, 2.9, 15.5, Math.PI / 2);
  sign('1F 카지노', null, '#ffc840', 1.6, 0.4, 0, 3.5, z0 + 0.03, 0);
  // warm fill lights at the side rows
  for (const [x, z] of [[x0 + 2, 6.5], [x1 - 2, 6.5], [x0 + 2, 11.5], [x1 - 2, 11.5]]) { const l = new THREE.PointLight(0xff7040, 4, 7, 1.5); l.position.set(x, 2.6, z); root.add(l); }

  root.updateMatrixWorld(true);
  return {
    root, boxes,
    update(dt, t) {
      for (const u of upd) u(dt, t);
      for (const c of cabinets) c.top.material.emissiveIntensity = 1.6 + Math.sin(t * 4 + c.ph) * 0.8;
      for (const l of lamps) l.intensity = 16 * (Math.random() < 0.002 ? 0.4 : 1);
      s1.color.setScalar(Math.random() < 0.006 ? 0.5 : 1.5);
    },
    dispose() { for (const d of disp) d.dispose && d.dispose(); },
  };
}
