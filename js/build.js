// Turns a gen.js layout into merged meshes (per material), colliders (BoxWorld), a nav graph and placement spots.
import * as THREE from 'three';
import { C, LH, CEIL, E } from './gen.js';
import { obb } from './boxworld.js';

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const V = (x, y, z) => new THREE.Vector3(x, y, z);

class Buckets {
  constructor() { this.m = new Map(); }
  get(mat) { let b = this.m.get(mat); if (!b) { b = { p: [], n: [], uv: [], idx: [] }; this.m.set(mat, b); } return b; }
  quad(mat, a, b, c, d, n, uvs) {
    if (!mat) return; const B = this.get(mat), o = B.p.length / 3;
    for (const v of [a, b, c, d]) B.p.push(v[0], v[1], v[2]);
    for (let k = 0; k < 4; k++) B.n.push(n[0], n[1], n[2]);
    for (const t of uvs) B.uv.push(t[0], t[1]);
    B.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  /** axis-aligned box; mats = {px,nx,py,ny,pz,nz} (null = skip face). world-scaled UVs (1 repeat / m) */
  box(x0, y0, z0, x1, y1, z1, mats) {
    const q = (m, a, b, c, d, n, uv) => this.quad(m, a, b, c, d, n, uv);
    if (mats.py) q(mats.py, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]);
    if (mats.ny) q(mats.ny, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
    if (mats.pz) q(mats.pz, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    if (mats.nz) q(mats.nz, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], [[-x1, y0], [-x0, y0], [-x0, y1], [-x1, y1]]);
    if (mats.px) q(mats.px, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], [[-z1, y0], [-z0, y0], [-z0, y1], [-z1, y1]]);
    if (mats.nx) q(mats.nx, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], [[z0, y0], [z1, y0], [z1, y1], [z0, y1]]);
  }
  /** box rotated about Y around (cx,cz): half sizes hx (local x), hz, y range; matSide for the 2 long faces (+z / -z local) */
  rbox(cx, cz, hx, hz, y0, y1, yaw, matA, matB, matEnd) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const w = (lx, lz) => [cx + lx * c + lz * s, 0, cz - lx * s + lz * c];
    const P = (lx, y, lz) => { const p = w(lx, lz); p[1] = y; return p; };
    const nZ = [s, 0, c], nX = [c, 0, -s];
    const L = hx * 2;
    this.quad(matA, P(-hx, y0, hz), P(hx, y0, hz), P(hx, y1, hz), P(-hx, y1, hz), nZ, [[0, y0], [L, y0], [L, y1], [0, y1]]);
    this.quad(matB, P(hx, y0, -hz), P(-hx, y0, -hz), P(-hx, y1, -hz), P(hx, y1, -hz), [-nZ[0], 0, -nZ[2]], [[0, y0], [L, y0], [L, y1], [0, y1]]);
    this.quad(matEnd, P(hx, y0, hz), P(hx, y0, -hz), P(hx, y1, -hz), P(hx, y1, hz), nX, [[0, y0], [0.2, y0], [0.2, y1], [0, y1]]);
    this.quad(matEnd, P(-hx, y0, -hz), P(-hx, y0, hz), P(-hx, y1, hz), P(-hx, y1, -hz), [-nX[0], 0, -nX[2]], [[0, y0], [0.2, y0], [0.2, y1], [0, y1]]);
    this.quad(matEnd, P(-hx, y1, hz), P(hx, y1, hz), P(hx, y1, -hz), P(-hx, y1, -hz), [0, 1, 0], [[0, 0], [L, 0], [L, 0.2], [0, 0.2]]);
  }
  meshes(parent) {
    const out = [];
    for (const [mat, B] of this.m) {
      if (!B.idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
      g.setIndex(B.idx); g.computeBoundingSphere(); g.userData.own = true;
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = !mat.transparent; m.matrixAutoUpdate = false;
      parent.add(m); out.push(m);
    }
    return out;
  }
}

export function build(lay, mats, rnd, root) {
  const { W, D, NL, mid, L, rooms } = lay;
  const z0 = lay.z0;
  const cx = i => (i - mid) * C, cz = j => z0 + j * C;            // min corner of cell
  const ctr = (i, j, y = 0) => V(cx(i) + C / 2, y, cz(j) + C / 2);
  const B = new Buckets(), boxes = [];
  const col = (x0, y0, zz0, x1, y1, zz1, flags) => { const b = new THREE.Box3(V(x0, y0, zz0), V(x1, y1, zz1)); if (flags) Object.assign(b, flags); boxes.push(b); return b; };
  // room styles
  for (const r of rooms) {
    if (!r.cells.length) continue;
    const corr = r.kind === 'corridor';
    r.wallMat = corr ? mats.walls[mats.corridorWall % mats.walls.length] : mats.walls[rnd.int(mats.walls.length)];
    r.floorMat = corr ? mats.floors[mats.corridorFloor % mats.floors.length] : mats.floors[rnd.int(mats.floors.length)];
    if (r.kind === 'atrium' || r.kind === 'lobby' || r.kind === 'balcony') { r.wallMat = mats.walls[0]; r.floorMat = mats.floors[0]; }
    if (r.kind === 'stair') { r.wallMat = mats.walls[mats.walls.length - 1]; r.floorMat = mats.floors[mats.floors.length - 1]; }
  }
  const R = (l, i, j) => { if (l < 0 || l >= NL || !lay.inb(i, j)) return null; const id = L[l].room[i][j]; return id >= 0 ? rooms[id] : null; };
  const isHole = (l, i, j) => l < NL && lay.inb(i, j) && L[l].hole[i][j] === 1 && L[l].room[i][j] >= 0;
  const basin = lay.basin;
  const inBasin = (i, j) => basin && i >= basin.x0 && i < basin.x1 && j >= basin.z0 && j < basin.z1;
  const floorY = (l, i, j) => { const r = R(l, i, j); if (!r) return l * LH; if (l === 0 && inBasin(i, j)) return basin.y; return r.floorY; };

  // ---------------- slabs (floors + ceilings), greedy merged
  for (let s = 0; s <= NL; s++) {
    const key = Array.from({ length: W }, () => new Array(D).fill(null));
    for (let i = 0; i < W; i++) for (let j = 0; j < D; j++) {
      const up = s < NL ? R(s, i, j) : null, down = s > 0 ? R(s - 1, i, j) : null;
      const upFloor = up && !isHole(s, i, j);
      const present = upFloor || (down && !(up && isHole(s, i, j)));
      if (!present) continue;
      const top = upFloor ? floorY(s, i, j) : s * LH;
      const topMat = upFloor ? up.floorMat : mats.roof;
      const botMat = down ? (mats.ceil) : null;
      const sunk = upFloor && top < s * LH - 0.01;
      key[i][j] = { top, topMat, botMat, sunk, k: top + '|' + topMat.uuid + '|' + (botMat ? botMat.uuid : '-') };
    }
    const used = Array.from({ length: W }, () => new Uint8Array(D));
    for (let j = 0; j < D; j++) for (let i = 0; i < W; i++) {
      const k = key[i][j]; if (!k || used[i][j]) continue;
      let w = 1; while (i + w < W && key[i + w][j] && !used[i + w][j] && key[i + w][j].k === k.k) w++;
      let d = 1; outer: while (j + d < D) { for (let t = 0; t < w; t++) { const q = key[i + t][j + d]; if (!q || used[i + t][j + d] || q.k !== k.k) break outer; } d++; }
      for (let a = 0; a < w; a++) for (let b = 0; b < d; b++) used[i + a][j + b] = 1;
      const x0 = cx(i), x1 = cx(i + w), zz0 = cz(j), zz1 = cz(j + d);
      const thick = k.sunk ? (s * LH - k.top) + 0.2 : 0.2;
      const yb = k.sunk ? k.top - 0.2 : s * LH - 0.2;
      B.box(x0, yb, zz0, x1, k.top, zz1, { py: k.topMat, ny: k.sunk ? null : k.botMat });
      if (k.sunk && k.botMat) B.box(x0, s * LH - 0.2, zz0, x1, s * LH - 0.2 + 0.001, zz1, { ny: k.botMat });
      col(x0, yb, zz0, x1, k.top, zz1);
    }
  }
  // basin walls (pool)
  if (basin) {
    const x0 = cx(basin.x0), x1 = cx(basin.x1), q0 = cz(basin.z0), q1 = cz(basin.z1), m = mats.basin || mats.walls[1];
    B.box(x0 - 0.01, basin.y, q0, x0, 0, q1, { px: m }); B.box(x1, basin.y, q0, x1 + 0.01, 0, q1, { nx: m });
    B.box(x0, basin.y, q0 - 0.01, x1, 0, q0, { pz: m }); B.box(x0, basin.y, q1, x1, 0, q1 + 0.01, { nz: m });
    // floor slab of the surrounding L0 must not cover the basin: slabs above used floorY so basin cells are at basin.y already
    for (const [a, b, c, d] of [[x0 - 0.2, q0, x0, q1], [x1, q0, x1 + 0.2, q1], [x0, q0 - 0.2, x1, q0], [x0, q1, x1, q1 + 0.2]]) col(a, basin.y, b, c, -0.0, d, { noGround: true });
  }
  // dropped ceilings
  for (const r of rooms) {
    if (!r.cells.length || r.ceil >= r.l * LH + CEIL - 0.01) continue;
    for (const [i, j] of r.cells) {
      if (isHole(r.l, i, j)) continue;
      B.box(cx(i), r.ceil, cz(j), cx(i + 1), r.ceil + 0.08, cz(j + 1), { ny: mats.ceil });
      col(cx(i), r.ceil, cz(j), cx(i + 1), r.ceil + 0.08, cz(j + 1));
    }
  }

  // ---------------- walls / doors / windows / arches / rails on cell edges
  const T = 0.1; // half thickness
  const edgeAt = (l, vertical, i, j) => vertical ? L[l].ex[i][j] : L[l].ez[i][j];
  for (let l = 0; l < NL; l++) {
    const base = l * LH;
    for (const vertical of [true, false]) {
      const I = vertical ? W + 1 : W, J = vertical ? D : D + 1;
      for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) {
        const e = edgeAt(l, vertical, i, j); if (!e) continue;
        const ra = vertical ? R(l, i - 1, j) : R(l, i, j - 1), rb = vertical ? R(l, i, j) : R(l, i, j);
        const ha = vertical ? isHole(l, i - 1, j) : isHole(l, i, j - 1), hb = isHole(l, i, j);
        const fa = ra ? (vertical ? floorY(l, i - 1, j) : floorY(l, i, j - 1)) : base, fb = rb ? floorY(l, i, j) : base;
        const y0 = Math.min(fa, fb, base), yTop = Math.max(ra ? ra.ceil : 0, rb ? rb.ceil : 0, base + CEIL);
        const y1 = (ra && ra.kind === 'atrium') || (rb && rb.kind === 'atrium') ? base + CEIL : yTop;
        const matA = ra ? ra.wallMat : mats.roof, matB = rb ? rb.wallMat : mats.roof; // A = -side, B = +side
        // segment along the edge
        const along0 = vertical ? cz(j) : cx(i), along1 = along0 + C, fixed = vertical ? cx(i) : cz(j);
        const seg = (a0, a1, b0, b1, flags) => {   // wall piece along [a0,a1] at heights [b0,b1]
          if (a1 - a0 < 0.01 || b1 - b0 < 0.01) return;
          if (vertical) { B.box(fixed - T, b0, a0, fixed + T, b1, a1, { nx: matA, px: matB, py: mats.trim, ny: mats.trim, pz: mats.trim, nz: mats.trim }); col(fixed - T, b0, a0, fixed + T, b1, a1, flags); }
          else { B.box(a0, b0, fixed - T, a1, b1, fixed + T, { nz: matA, pz: matB, py: mats.trim, ny: mats.trim, px: mats.trim, nx: mats.trim }); col(a0, b0, fixed - T, a1, b1, fixed + T, flags); }
        };
        const thin = (a0, a1, b0, b1, mat, flags, t = 0.03) => {
          if (vertical) { B.box(fixed - t, b0, a0, fixed + t, b1, a1, { nx: mat, px: mat, py: mat, ny: mat, pz: mat, nz: mat }); return col(fixed - t, b0, a0, fixed + t, b1, a1, flags); }
          B.box(a0, b0, fixed - t, a1, b1, fixed + t, { nx: mat, px: mat, py: mat, ny: mat, pz: mat, nz: mat }); return col(a0, b0, fixed - t, a1, b1, fixed + t, flags);
        };
        const m0 = along0 + C / 2;
        if (e === E.WALL) seg(along0, along1, y0, y1);
        else if (e === E.DOOR) {
          const hw = 0.6, fy = Math.max(fa, fb);
          seg(along0, m0 - hw, y0, y1); seg(m0 + hw, along1, y0, y1); seg(m0 - hw, m0 + hw, fy + 2.3, y1);
          thin(m0 - hw - 0.06, m0 - hw, fy, fy + 2.36, mats.trim, null, T + 0.03); thin(m0 + hw, m0 + hw + 0.06, fy, fy + 2.36, mats.trim, null, T + 0.03);
          thin(m0 - hw, m0 + hw, fy + 2.3, fy + 2.36, mats.trim, null, T + 0.03);
          if (Math.abs(fa - fb) > 0.05) thin(m0 - hw, m0 + hw, Math.min(fa, fb), Math.max(fa, fb), mats.stair, null, T); // threshold riser
        } else if (e === E.ARCH) {
          const hw = 0.9, fy = Math.max(fa, fb), top = Math.min(y1, fy + 3.0);
          seg(along0, m0 - hw, y0, y1); seg(m0 + hw, along1, y0, y1); seg(m0 - hw, m0 + hw, top, y1);
          if (Math.abs(fa - fb) > 0.05) thin(m0 - hw, m0 + hw, Math.min(fa, fb), Math.max(fa, fb), mats.stair, null, T);
        } else if (e === E.WINDOW) {
          const fy = Math.max(fa, fb);
          seg(along0, along1, y0, fy + 0.9); seg(along0, along1, fy + 2.3, y1);
          thin(along0, along1, fy + 0.9, fy + 2.3, mats.glass, { glass: true, noLos: false }, 0.02);
          for (const a of [along0 + 0.05, m0, along1 - 0.05]) thin(a - 0.04, a + 0.04, fy + 0.9, fy + 2.3, mats.rail, null, 0.05);
        } else if (e === E.RAIL) {
          const fy = Math.min(ha ? 99 : fa, hb ? 99 : fb, 99) < 99 ? Math.min(ha ? 99 : fa, hb ? 99 : fb) : base;
          const stairSide = l === 0 && lay.stairs.some(s => s.cells.some(c => (vertical ? (c[0] === i || c[0] === i - 1) : (c[1] === j || c[1] === j - 1)) && (vertical ? c[1] === j : c[0] === i)));
          if (stairSide) {
            // sloped rail along a stair run: posts + invisible tall blocker
            const s = lay.stairs.find(s => s.cells.some(c => (vertical ? c[1] === j && (c[0] === i || c[0] === i - 1) : c[0] === i && (c[1] === j || c[1] === j - 1))));
            const k = s.cells.findIndex(c => vertical ? c[1] === j && (c[0] === i || c[0] === i - 1) : c[0] === i && (c[1] === j || c[1] === j - 1));
            const h0 = k * 1.5, h1 = (k + 1) * 1.5;
            for (const [a, h] of [[along0 + 0.1, h0], [m0, (h0 + h1) / 2], [along1 - 0.1, h1]]) thin(a - 0.03, a + 0.03, 0, h + 1.0, mats.rail, { noLos: true }, 0.03);
            col(vertical ? fixed - 0.05 : along0, 0, vertical ? along0 : fixed - 0.05, vertical ? fixed + 0.05 : along1, LH + 1.2, vertical ? along1 : fixed + 0.05, { noLos: true, invisible: true });
            const dirAlong = (s.dir % 2 === 1) === vertical; // run direction parallel to this edge line
            if (dirAlong) B.rbox(vertical ? fixed : m0, vertical ? m0 : fixed, C / 2 * 1.25, 0.03, 0, 0.05, 0, null, null, null);
          } else {
            const ry = (ha && !hb) ? fb : (hb && !ha) ? fa : Math.max(fa, fb);
            thin(along0, along1, ry + 0.95, ry + 1.02, mats.rail, { noLos: true }, 0.04);
            thin(along0, along1, ry + 0.45, ry + 0.5, mats.rail, { noLos: true }, 0.02);
            for (const a of [along0 + 0.05, m0, along1 - 0.05]) thin(a - 0.03, a + 0.03, ry, ry + 1.0, mats.rail, { noLos: true }, 0.03);
            col(vertical ? fixed - 0.06 : along0, ry, vertical ? along0 : fixed - 0.06, vertical ? fixed + 0.06 : along1, ry + 1.3, vertical ? along1 : fixed + 0.06, { noLos: true, invisible: true });
          }
        }
      }
    }
  }
  // elevator gap fillers (lobby south edge, between the elevator frame and the 4 m opening)
  for (const s of [-1, 1]) { B.box(s < 0 ? -2.0 : 1.62, 0, z0 - T, s < 0 ? -1.62 : 2.0, CEIL, z0 + T, { pz: rooms.find(r => r.kind === 'lobby').wallMat, nz: mats.roof, py: mats.trim }); col(s < 0 ? -2.0 : 1.62, 0, z0 - T, s < 0 ? -1.62 : 2.0, CEIL, z0 + T); }
  B.box(-2, 3.0, z0 - T, 2, CEIL, z0 + T, { pz: rooms.find(r => r.kind === 'lobby').wallMat, ny: mats.trim }); col(-2, 3.0, z0 - T, 2, CEIL, z0 + T);

  // ---------------- octagon corner walls
  for (const d of lay.diags) {
    const r = rooms[d.room]; const i = d.i, j = d.j, base = d.l * LH;
    const ccx = cx(i) + C / 2, ccz = cz(j) + C / 2;
    // diagonal from one corner of the cell to the opposite one, cutting off the room corner
    const dir = (d.k === 0 || d.k === 2) ? [1, -1] : [1, 1];
    const yaw = Math.atan2(-dir[1], dir[0]);
    const hx = Math.SQRT2 * C / 2 + 0.05;
    // which side faces the room interior: normal toward room centre
    const rcx = cx((r.x0 + r.x1) / 2), rcz = cz((r.z0 + r.z1) / 2);
    const nZ = [Math.sin(yaw), Math.cos(yaw)];
    const towardA = (rcx - ccx) * nZ[0] + (rcz - ccz) * nZ[1] > 0;
    B.rbox(ccx, ccz, hx, T, Math.min(r.floorY, base), r.ceil, yaw, towardA ? r.wallMat : mats.dark, towardA ? mats.dark : r.wallMat, mats.trim);
    boxes.push(obb(ccx, ccz, hx, T, Math.min(r.floorY, base), r.ceil, yaw));
    // fill the cut corner so nothing is visible behind: dark floor cap above the slab
    d.center = V(ccx, base, ccz);
  }

  // ---------------- stairs
  for (const s of lay.stairs) {
    const [dx, dz] = DIRS[s.dir];
    const [i0, j0] = s.cells[0];
    const sx = cx(i0), sz = cz(j0);
    const n = 18, run = (C * s.n) / n, rise = LH / n;
    for (let k = 0; k < n; k++) {
      const a = k * run, b = (k + 1) * run, top = (k + 1) * rise;
      let x0, x1, q0, q1;
      if (dx) { x0 = sx + a; x1 = sx + b; q0 = sz + 0.08; q1 = sz + C - 0.08; }
      else { q0 = sz + a; q1 = sz + b; x0 = sx + 0.08; x1 = sx + C - 0.08; }
      B.box(x0, 0, q0, x1, top, q1, { py: mats.stair, px: dx ? mats.stair : mats.trim, nx: dx ? mats.stair : mats.trim, pz: dz ? mats.stair : mats.trim, nz: dz ? mats.stair : mats.trim });
      col(x0, 0, q0, x1, top, q1);
    }
    s.world = { start: V(sx, 0, sz), dir: V(dx, 0, dz) };
  }

  // ---------------- collapsed holes: jagged rim + rubble below
  for (const h of lay.holes) {
    const x = cx(h.i), z = cz(h.j);
    for (let k = 0; k < 7; k++) {
      const a = rnd() * C, w = 0.2 + rnd() * 0.5, side = rnd.int(4);
      const [bx, bz] = side === 0 ? [x + a, z] : side === 1 ? [x + a, z + C] : side === 2 ? [x, z + a] : [x + C, z + a];
      B.box(bx - w / 2, LH - 0.25, bz - w / 2, bx + w / 2, LH + 0.05 * rnd(), bz + w / 2, { py: mats.roof, px: mats.roof, nx: mats.roof, pz: mats.roof, nz: mats.roof, ny: mats.roof });
    }
    for (let k = 0; k < 6; k++) {
      const px = x + 0.3 + rnd() * 1.4, pz = z + 0.3 + rnd() * 1.4, s = 0.2 + rnd() * 0.45, hh = 0.1 + rnd() * 0.35;
      B.box(px - s, 0, pz - s, px + s, hh, pz + s, { py: mats.roof, px: mats.roof, nx: mats.roof, pz: mats.roof, nz: mats.roof });
      col(px - s, 0, pz - s, px + s, hh, pz + s);
    }
  }

  const meshes = B.meshes(root);

  // ---------------- nav graph
  const nid = (l, i, j) => (l * D + j) * W + i;
  const nodes = new Map();
  for (let l = 0; l < NL; l++) for (let i = 0; i < W; i++) for (let j = 0; j < D; j++) {
    if (!lay.walk(l, i, j) || L[l].block[i][j]) continue;
    const r = R(l, i, j); if (r.dead) continue;
    if (l === 0 && lay.stairs.some(s => s.cells.some(c => c[0] === i && c[1] === j))) continue;
    nodes.set(nid(l, i, j), { id: nid(l, i, j), l, i, j, p: ctr(i, j, floorY(l, i, j)), nb: [], room: r.id });
  }
  for (const nd of nodes.values()) {
    for (const [dx, dz] of DIRS) {
      const ni = nd.i + dx, nj = nd.j + dz, o = nodes.get(nid(nd.l, ni, nj)); if (!o) continue;
      const e = lay.getEdge(nd.l, nd.i, nd.j, ni, nj); if (e === E.WALL || e === E.WINDOW || e === E.RAIL) continue;
      if (Math.abs(o.p.y - nd.p.y) > 0.7) continue;
      nd.nb.push(o.id);
    }
  }
  for (const s of lay.stairs) {
    const ids = [];
    const en = nodes.get(nid(0, s.entry[0], s.entry[1])); if (!en) continue;
    s.cells.forEach(([i, j], k) => { const id = 'st' + s.cells[0] + '_' + k; nodes.set(id, { id, l: 0, i, j, p: ctr(i, j, (k + 0.5) * 1.5), nb: [], stair: true }); ids.push(id); });
    const ld = nodes.get(nid(1, s.land[0], s.land[1]));
    const chain = [en.id, ...ids, ld ? ld.id : null].filter(x => x != null);
    for (let k = 0; k + 1 < chain.length; k++) { nodes.get(chain[k]).nb.push(chain[k + 1]); nodes.get(chain[k + 1]).nb.push(chain[k]); }
  }

  // ---------------- placement spots: along walls (facing into the room) and room centres
  const spots = [];
  for (const nd of nodes.values()) {
    if (nd.stair) continue;
    const r = rooms[nd.room]; if (r.kind === 'stair') continue;
    for (const [k, [dx, dz]] of DIRS.entries()) {
      const e = lay.getEdge(nd.l, nd.i, nd.j, nd.i + dx, nd.j + dz);
      if (e !== E.WALL && e !== E.WINDOW) continue;
      // keep clear of doors on the adjacent edges of the same cell
      const yaw = Math.atan2(-dx, -dz); // +Z of the prop faces away from the wall
      spots.push({ node: nd, room: r, wall: true, dir: [dx, dz], yaw, p: nd.p.clone().add(V(dx * (C / 2 - 0.15), 0, dz * (C / 2 - 0.15))) });
    }
    const allOpen = DIRS.every(([dx, dz]) => { const o = nodes.get(nid(nd.l, nd.i + dx, nd.j + dz)); return o && o.room === nd.room; });
    if (allOpen) spots.push({ node: nd, room: r, wall: false, yaw: rnd.int(4) * Math.PI / 2, p: nd.p.clone() });
  }
  return { meshes, boxes, nodes, nid, spots, ctr, cx, cz, floorY, R, isHole, inBasin };
}
