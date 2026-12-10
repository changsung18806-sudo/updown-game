// Spatial hash of collision boxes (AABB, optionally yaw-rotated OBB) + queries used by player, mobs, LOS.
import * as THREE from 'three';

const CS = 4;
export class BoxWorld {
  constructor() { this.cells = new Map(); this.all = []; this.stamp = 1; }
  key(i, j) { return i * 73856093 ^ j * 19349663; }
  /** b: THREE.Box3 (world AABB). For an OBB set b.obb = {cx, cz, hx, hz, c, s} (c,s = cos/sin of yaw). */
  add(b) {
    b._s = 0; this.all.push(b);
    const i0 = Math.floor(b.min.x / CS), i1 = Math.floor(b.max.x / CS), j0 = Math.floor(b.min.z / CS), j1 = Math.floor(b.max.z / CS);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j); let a = this.cells.get(k); if (!a) { a = []; this.cells.set(k, a); } a.push(b);
    }
    return b;
  }
  addAll(list) { for (const b of list) this.add(b); return this; }
  query(minx, minz, maxx, maxz, out = []) {
    const s = ++this.stamp;
    const i0 = Math.floor(minx / CS), i1 = Math.floor(maxx / CS), j0 = Math.floor(minz / CS), j1 = Math.floor(maxz / CS);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const a = this.cells.get(this.key(i, j)); if (!a) continue;
      for (const b of a) { if (b._s === s) continue; b._s = s; if (b.max.x < minx || b.min.x > maxx || b.max.z < minz || b.min.z > maxz) continue; out.push(b); }
    }
    return out;
  }
  near(x, z, r) { return this.query(x - r, z - r, x + r, z + r); }
  /** highest top under (x,z) disc of radius r that is <= maxY */
  groundAt(x, z, r, maxY, base = -1e9) {
    let g = base;
    for (const b of this.near(x, z, r + 0.1)) {
      if (b.max.y > maxY || b.max.y <= g || b.noGround) continue;
      if (b.obb) { if (!discOBB(x, z, r, b.obb)) continue; }
      else if (x + r < b.min.x || x - r > b.max.x || z + r < b.min.z || z - r > b.max.z) continue;
      g = b.max.y;
    }
    return g;
  }
  ceilingAt(x, z, r, minY) {
    let c = 1e9;
    for (const b of this.near(x, z, r + 0.1)) {
      if (b.min.y < minY || b.min.y >= c) continue;
      if (b.obb) { if (!discOBB(x, z, r, b.obb)) continue; }
      else if (x + r < b.min.x || x - r > b.max.x || z + r < b.min.z || z - r > b.max.z) continue;
      c = b.min.y;
    }
    return c;
  }
  /** push a vertical cylinder (pos, radius, feet..head) out of boxes. returns contact normals via cb */
  pushOut(pos, R, feet, head, step, vel, extra) {
    const list = this.near(pos.x, pos.z, R + 0.5); if (extra) for (const b of extra) list.push(b);
    for (let it = 0; it < 3; it++) {
      for (const b of list) {
        if (b.max.y <= feet + step || b.min.y >= head || b.noCollide) continue;
        let px = pos.x, pz = pos.z, lx, lz, hx, hz, o = b.obb;
        if (o) { const dx = px - o.cx, dz = pz - o.cz; lx = dx * o.c + dz * o.s; lz = -dx * o.s + dz * o.c; hx = o.hx; hz = o.hz; }
        else { lx = px; lz = pz; }
        const mnx = o ? -hx : b.min.x, mxx = o ? hx : b.max.x, mnz = o ? -hz : b.min.z, mxz = o ? hz : b.max.z;
        const cx = Math.max(mnx, Math.min(mxx, lx)), cz = Math.max(mnz, Math.min(mxz, lz));
        let dx = lx - cx, dz = lz - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        let nx, nz, push;
        if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; push = R - d; }
        else {
          const opts = [[mnx - R - lx, -1, 0], [mxx + R - lx, 1, 0], [mnz - R - lz, 0, -1], [mxz + R - lz, 0, 1]];
          opts.sort((a, c) => Math.abs(a[0]) - Math.abs(c[0]));
          nx = opts[0][1]; nz = opts[0][2]; push = Math.abs(opts[0][0]);
        }
        if (o) { const wx = nx * o.c - nz * o.s, wz = nx * o.s + nz * o.c; nx = wx; nz = wz; }
        pos.x += nx * push; pos.z += nz * push;
        if (vel) { const vn = vel.x * nx + vel.z * nz; if (vn < 0) { vel.x -= nx * vn; vel.z -= nz * vn; } }
      }
    }
  }
  /** segment test a->b; true if clear. skip(b) optional */
  los(a, b, extra, skip) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz); if (len < 1e-4) return true;
    const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
    const ray = new THREE.Ray(a, dir), tmp = new THREE.Vector3();
    const s = ++this.stamp;
    const test = bx => {
      if (bx.noLos || (skip && skip(bx))) return false;
      if (bx.obb) return rayOBB(a, dir, len, bx);
      if (bx.containsPoint(a)) return false;
      const h = ray.intersectBox(bx, tmp); return !!h && h.distanceTo(a) < len;
    };
    // walk the grid cells along the segment (2D DDA)
    let i = Math.floor(a.x / CS), j = Math.floor(a.z / CS); const ie = Math.floor(b.x / CS), je = Math.floor(b.z / CS);
    const sx = Math.sign(dx), sz = Math.sign(dz);
    const tdx = sx ? CS / Math.abs(dx) : 1e9, tdz = sz ? CS / Math.abs(dz) : 1e9;
    let tmx = sx ? ((sx > 0 ? (i + 1) * CS - a.x : a.x - i * CS) / Math.abs(dx)) : 1e9;
    let tmz = sz ? ((sz > 0 ? (j + 1) * CS - a.z : a.z - j * CS) / Math.abs(dz)) : 1e9;
    for (let n = 0; n < 200; n++) {
      const arr = this.cells.get(this.key(i, j));
      if (arr) for (const bx of arr) { if (bx._s === s) continue; bx._s = s; if (test(bx)) return false; }
      if (i === ie && j === je) break;
      if (tmx < tmz) { tmx += tdx; i += sx; } else { tmz += tdz; j += sz; }
      if (Math.min(tmx, tmz) > 1.0001 + CS / Math.max(1e-6, Math.hypot(dx, dz))) { /* past end */ }
    }
    if (extra) for (const bx of extra) if (test(bx)) return false;
    return true;
  }
  /** distance along ray to first hit (or Infinity) */
  rayDist(a, dir, maxLen) {
    const b = a.clone().addScaledVector(dir, maxLen);
    let lo = 0, hi = maxLen; if (this.los(a, b)) return Infinity;
    for (let k = 0; k < 10; k++) { const m = (lo + hi) / 2; if (this.los(a, a.clone().addScaledVector(dir, m))) lo = m; else hi = m; }
    return lo;
  }
}
function discOBB(x, z, r, o) {
  const dx = x - o.cx, dz = z - o.cz, lx = dx * o.c + dz * o.s, lz = -dx * o.s + dz * o.c;
  return Math.abs(lx) <= o.hx + r && Math.abs(lz) <= o.hz + r;
}
function rayOBB(a, dir, len, b) {
  const o = b.obb; const dx = a.x - o.cx, dz = a.z - o.cz;
  const lx = dx * o.c + dz * o.s, lz = -dx * o.s + dz * o.c;
  const ldx = dir.x * o.c + dir.z * o.s, ldz = -dir.x * o.s + dir.z * o.c;
  const box = new THREE.Box3(new THREE.Vector3(-o.hx, b.min.y, -o.hz), new THREE.Vector3(o.hx, b.max.y, o.hz));
  const la = new THREE.Vector3(lx, a.y, lz);
  if (box.containsPoint(la)) return false;
  const h = new THREE.Ray(la, new THREE.Vector3(ldx, dir.y, ldz)).intersectBox(box, new THREE.Vector3());
  return !!h && h.distanceTo(la) < len;
}
/** make an OBB collider: centre, half sizes along its local x/z, y range, yaw (rotation about Y, three convention) */
export function obb(cx, cz, hx, hz, y0, y1, yaw) {
  const c = Math.cos(yaw), s = -Math.sin(yaw); // matches a mesh with rotation.y = yaw
  const ex = Math.abs(hx * c) + Math.abs(hz * s), ez = Math.abs(hx * s) + Math.abs(hz * c);
  const b = new THREE.Box3(new THREE.Vector3(cx - ex, y0, cz - ez), new THREE.Vector3(cx + ex, y1, cz + ez));
  b.obb = { cx, cz, hx, hz, c, s };
  return b;
}
