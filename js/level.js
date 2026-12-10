// Procedural floors (port of Level.cs + Item.cs). Grid of 4m cells in front of the elevator.
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawnPart, partNames, find, boxesOf, clamp, rand, DEG } from './assets.js';
import { Sfx } from './audio.js';
import * as R from './rules.js';
import { Mob } from './mob.js';

const T = 4;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ items
export class Item {
  constructor(id, themeIdx, def, value, pos, rotY) {
    this.id = id; this.defId = def.id; this.label = def.name; this.value = value; this.heavy = def.heavy; this.holder = -1; this.gone = false;
    this.obj = spawnPart('Kit_' + R.Themes[themeIdx], 'Loot_' + def.id, null);
    if (!this.obj) { this.obj = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: 0xaa8844 })); this.obj.position.y = 0.15; const g = new THREE.Group(); g.add(this.obj); this.obj = g; }
    this.obj.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const b = new THREE.Box3().setFromObject(this.obj); const s = new THREE.Vector3(); b.getSize(s);
    this.size = V(Math.max(0.3, s.x), Math.max(0.25, s.y), Math.max(0.3, s.z)); this.cy = (b.min.y + b.max.y) / 2;
    this.place(pos, rotY);
    G.items.set(id, this);
  }
  place(pos, rotY) {
    this.holder = -1;
    G.itemRoot.add(this.obj);
    this.obj.position.copy(pos); this.obj.rotation.set(0, rotY, 0); this.obj.scale.setScalar(1);
    this.obj.visible = !this.gone;
  }
  hold(hand, visible) {
    hand.add(this.obj);
    this.obj.position.set(0, this.heavy ? -0.12 : -0.02, this.heavy ? 0.18 : 0.04); this.obj.rotation.set(0, Math.PI, 0);
    this.obj.scale.setScalar(this.heavy ? 0.75 : 0.9);
    this.obj.visible = visible && !this.gone;
  }
  get pos() { const v = new THREE.Vector3(); this.obj.getWorldPosition(v); return v; }
  box() { const p = this.obj.position; return new THREE.Box3().setFromCenterAndSize(V(p.x, p.y + this.cy, p.z), this.size); }
  remove() { this.gone = true; G.items.delete(this.id); if (this.obj.parent) this.obj.parent.remove(this.obj); }
  static clearAll(keep) { for (const it of [...G.items.values()]) if (!keep || !keep(it)) it.remove(); }
}

// ------------------------------------------------------------------ level
export class Level {
  constructor(theme, mod, mult, seed, floorNum, baseId) {
    this.theme = theme; this.mod = mod; this.mult = mult; this.seed = seed; this.floorNum = floorNum;
    this.root = new THREE.Group(); G.scene.add(this.root);
    this.rng = R.rng(seed); this.kit = 'Kit_' + R.Themes[theme];
    this.CW = 7 + Math.min(2, Math.floor(floorNum / 3)) * 2; this.CH = 6 + Math.min(3, Math.floor(floorNum / 2));
    this.midI = (this.CW - 1) >> 1; this.z0 = 1.75;
    this.lamps = []; this.lampMats = []; this.mobs = []; this.alarm = 0; this.boxes = []; this.water = [];
    this.generate(baseId);
  }
  R() { return this.rng(); } RI(n) { return this.rng.int(n); }
  cellCenter(i, j) { return V((i - this.midI) * T, 0, this.z0 + T / 2 + j * T); }
  cellOf(p) { const i = Math.floor((p.x + T / 2) / T) + this.midI, j = Math.floor((p.z - this.z0) / T); return (i >= 0 && j >= 0 && i < this.CW && j < this.CH) ? [i, j] : null; }
  inWater(p) { const c = this.cellOf(p); return !!c && this.water[c[0]][c[1]] && p.y < 0.05; }
  groundAt(p) { const c = this.cellOf(p); return c && this.water[c[0]][c[1]] ? -0.42 : 0; }
  part(name, pos, rotY) {
    const g = spawnPart(this.kit, name, this.root); if (!g) return null;
    g.position.copy(pos); g.rotation.y = rotY; return g;
  }
  generate(baseId) {
    const { CW, CH, midI } = this;
    const grid = () => Array.from({ length: CW }, () => new Array(CH).fill(0));
    this.east = grid(); this.north = grid(); this.water = Array.from({ length: CW }, () => new Array(CH).fill(false));
    const seen = Array.from({ length: CW }, () => new Array(CH).fill(false));
    const stack = [[midI, 0]]; seen[midI][0] = true;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    while (stack.length) {
      const c = stack[stack.length - 1];
      const opts = [];
      for (const d of dirs) { const n = [c[0] + d[0], c[1] + d[1]]; if (n[0] >= 0 && n[1] >= 0 && n[0] < CW && n[1] < CH && !seen[n[0]][n[1]]) opts.push(n); }
      if (!opts.length) { stack.pop(); continue; }
      const nx = opts[this.RI(opts.length)];
      this.setEdge(c, nx, this.R() < 0.45 ? 2 : 1);
      seen[nx[0]][nx[1]] = true; stack.push(nx);
    }
    for (let i = 0; i < CW; i++) for (let j = 0; j < CH; j++) {
      if (i < CW - 1 && this.east[i][j] === 0 && this.R() < 0.15) this.east[i][j] = 1;
      if (j < CH - 1 && this.north[i][j] === 0 && this.R() < 0.15) this.north[i][j] = 1;
    }
    if (midI > 0) this.east[midI - 1][0] = Math.max(this.east[midI - 1][0], 1);
    this.east[midI][0] = Math.max(this.east[midI][0], 1);
    if (R.Themes[this.theme] === 'pool')
      for (let i = 0; i < CW; i++) for (let j = 0; j < CH; j++) if (!(i === midI && j <= 1) && this.R() < 0.22) this.water[i][j] = true;

    const dark = this.mod === 'dark';
    const lampCol = [0xffc780, 0xd9ebff, 0xbfffef, 0xb3d9ff][this.theme];
    this.lampColor = new THREE.Color(lampCol);
    for (let i = 0; i < CW; i++) for (let j = 0; j < CH; j++) {
      const c = this.cellCenter(i, j);
      if (this.water[i][j]) {
        this.part('Water', c, 0);
        // wading floor so you can walk out again
        const b = new THREE.Box3(V(c.x - T / 2, -0.62, c.z - T / 2), V(c.x + T / 2, -0.42, c.z + T / 2)); this.boxes.push(b);
      } else this.part('Floor', c, 0);
      this.part('Ceil', c, 0);
      if (i === 0) this.part('Wall', c.clone().add(V(-T / 2, 0, 0)), 90 * DEG);
      if (j === 0 && i !== midI) this.part('Wall', c.clone().add(V(0, 0, -T / 2)), 0);
      if (i === CW - 1) this.part('Wall', c.clone().add(V(T / 2, 0, 0)), 90 * DEG);
      else if (this.east[i][j] !== 2) this.part(this.east[i][j] === 1 ? 'WallDoor' : 'Wall', c.clone().add(V(T / 2, 0, 0)), 90 * DEG);
      if (j === CH - 1) this.part('Wall', c.clone().add(V(0, 0, T / 2)), 0);
      else if (this.north[i][j] !== 2) this.part(this.north[i][j] === 1 ? 'WallDoor' : 'Wall', c.clone().add(V(0, 0, T / 2)), 0);
      if (this.R() < 0.6 || (i === midI && j === 0)) {
        const lp = this.part('Lamp', c, 0);
        if (lp) {
          lp.updateMatrixWorld(true);
          const an = find(lp, 'LampAnchor'); const p = V(c.x, 2.4, c.z); if (an) an.getWorldPosition(p);
          const mats = [];
          lp.traverse(o => { if (o.isMesh && o.material && o.material.emissiveIntensity > 0.5 && (o.material.emissive.r + o.material.emissive.g + o.material.emissive.b) > 0.1) { o.material = o.material.clone(); mats.push(o.material); this.lampMats.push(o.material); } });
          this.lamps.push({ pos: p, base: 1, mats, phase: this.R() * 100 });
          if (dark) for (const m of mats) m.emissiveIntensity = 0;
        }
      }
    }
    // props in wall spots
    const props = partNames(this.kit, 'Prop_');
    for (let i = 0; i < CW; i++) for (let j = 0; j < CH; j++) {
      if ((i === midI && j === 0) || this.water[i][j]) continue;
      const n = this.RI(3); const used = [];
      for (let k = 0; k < n && props.length; k++) {
        const spot = this.RI(8); if (used.includes(spot)) continue; used.push(spot);
        const s = this.spotFor(i, j, spot); if (!s) continue;
        this.part(props[this.RI(props.length)], this.cellCenter(i, j).add(s.off), s.rot);
      }
    }
    // colliders: everything except floor/ceiling tiles, water surface and tiny bits
    this.root.updateMatrixWorld(true);
    boxesOf(this.root, m => {
      let o = m; while (o.parent && o.parent !== this.root) o = o.parent;
      if (o.name.startsWith('Floor') || o.name.startsWith('Ceil') || o.name.startsWith('Water') || o.name.startsWith('Lamp')) return true;
      return false;
    }, this.boxes);
    for (const b of this.boxes) { if (b.max.y - b.min.y > 1.2 && b.min.y < 0.3 && b.src) b.min.y = Math.min(b.min.y, 0); }

    // loot
    const defs = R.Loot[this.theme]; const count = R.LootCount(this.floorNum); const vm = R.ModValue(this.mod) * this.mult;
    for (let k = 0; k < count; k++) {
      let i, j, tries = 0;
      do { i = this.RI(CW); j = this.RI(CH); tries++; } while (tries < 20 && ((i === midI && j === 0) || this.water[i][j]));
      const def = defs[this.RI(defs.length)];
      const value = Math.round((def.min + this.R() * (def.max - def.min)) * vm);
      const pos = this.cellCenter(i, j).add(V((this.R() - 0.5) * 2.6, 0.0, (this.R() - 0.5) * 2.6));
      pos.y = this.groundUnder(pos);
      const it = new Item(baseId + k, this.theme, def, value, pos, this.R() * Math.PI * 2);
      if (this.mod === 'gold') it.obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.emissive.setRGB(0.5, 0.35, 0.05); o.material.emissiveIntensity = 0.6; } });
    }
    // mobs far from the lift
    const mc = R.MobCount(this.floorNum, this.mod);
    const dist = this.distances(midI, 0);
    const far = [];
    for (let i = 0; i < CW; i++) for (let j = 0; j < CH; j++) if (dist[i][j] >= 3 && !this.water[i][j]) far.push([i, j]);
    if (!far.length) far.push([CW - 1, CH - 1]);
    for (let k = 0; k < mc; k++) {
      const c = far[this.RI(far.length)];
      let type = R.ThemeMobs[this.theme];
      if (this.theme === 0 && k % 2 === 1) type = 'vacuum';
      this.mobs.push(new Mob(k, type, this.cellCenter(c[0], c[1]).add(V((this.R() - 0.5) * 1.5, 0, (this.R() - 0.5) * 1.5)), this));
    }
    this.amb = Sfx.loop('amb_' + R.Themes[this.theme], 0.5);
  }
  groundUnder(p) {
    let g = this.groundAt(p);
    for (const b of this.boxes) if (p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && b.max.y < 1.4 && b.max.y > g) g = b.max.y;
    return g;
  }
  setEdge(a, b, v) {
    if (a[0] === b[0]) this.north[a[0]][Math.min(a[1], b[1])] = v;
    else this.east[Math.min(a[0], b[0])][a[1]] = v;
  }
  passable(i, j, ni, nj) {
    if (ni < 0 || nj < 0 || ni >= this.CW || nj >= this.CH) return false;
    if (ni === i + 1) return this.east[i][j] !== 0;
    if (ni === i - 1) return this.east[ni][j] !== 0;
    if (nj === j + 1) return this.north[i][j] !== 0;
    if (nj === j - 1) return this.north[i][nj] !== 0;
    return false;
  }
  solid(i, j, side) {
    const { CW, CH, midI } = this;
    switch (side) {
      case 0: return i === CW - 1 || this.east[i][j] === 0;
      case 1: return i === 0 || this.east[i - 1][j] === 0;
      case 2: return j === CH - 1 || this.north[i][j] === 0;
      default: return (j === 0 && i !== midI) || (j > 0 && this.north[i][j - 1] === 0);
    }
  }
  spotFor(i, j, spot) {
    const e = T / 2 - 0.75; let off, ok;
    switch (spot) {
      case 0: ok = this.solid(i, j, 0); off = V(e, 0, 0); break;
      case 1: ok = this.solid(i, j, 1); off = V(-e, 0, 0); break;
      case 2: ok = this.solid(i, j, 2); off = V(0, 0, e); break;
      case 3: ok = this.solid(i, j, 3); off = V(0, 0, -e); break;
      case 4: ok = this.solid(i, j, 0) && this.solid(i, j, 2); off = V(e, 0, e); break;
      case 5: ok = this.solid(i, j, 1) && this.solid(i, j, 2); off = V(-e, 0, e); break;
      case 6: ok = this.solid(i, j, 0) && this.solid(i, j, 3); off = V(e, 0, -e); break;
      default: ok = this.solid(i, j, 1) && this.solid(i, j, 3); off = V(-e, 0, -e);
    }
    if (!ok) return null;
    return { off, rot: Math.atan2(-off.x, -off.z) };   // prop front faces away from the wall
  }
  distances(si, sj) {
    const d = Array.from({ length: this.CW }, () => new Array(this.CH).fill(9999));
    const q = [[si, sj]]; d[si][sj] = 0;
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!this.passable(x, y, nx, ny) || d[nx][ny] <= d[x][y] + 1) continue;
        d[nx][ny] = d[x][y] + 1; q.push([nx, ny]);
      }
    }
    return d;
  }
  nextWaypoint(p, target) {
    let tc = this.cellOf(target); if (!tc) tc = [this.midI, 0];
    const c = this.cellOf(p); if (!c) return this.cellCenter(this.midI, 0);
    if (c[0] === tc[0] && c[1] === tc[1]) return target;
    const key = tc[0] + ',' + tc[1];
    if (!this._dcache || this._dkey !== key) { this._dcache = this.distances(tc[0], tc[1]); this._dkey = key; }
    const d = this._dcache;
    let bi = c[0], bj = c[1], best = d[c[0]][c[1]];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = c[0] + dx, nj = c[1] + dy;
      if (this.passable(c[0], c[1], ni, nj) && d[ni][nj] < best) { best = d[ni][nj]; bi = ni; bj = nj; }
    }
    if (bi === c[0] && bj === c[1]) return target;
    const a = this.cellCenter(c[0], c[1]), b = this.cellCenter(bi, bj), mid = a.clone().add(b).multiplyScalar(0.5);
    const flat = V(p.x, 0, p.z);
    return flat.distanceToSquared(mid) > 0.6 && b.clone().sub(a).dot(mid.clone().sub(flat)) > 0 ? mid : b;
  }
  /** nearest lamps to p, for the fixed light pool */
  nearestLamps(p, n) {
    return this.lamps.map(l => [l, l.pos.distanceToSquared(p)]).sort((a, b) => a[1] - b[1]).slice(0, n).map(x => x[0]);
  }
  update(dt, t) {
    for (const l of this.lamps) {
      let f = 1;
      if (this.mod === 'dark') f = 0;
      else if (this.alarm > 0) f = Math.sin(t * 6 + l.phase) > 0 ? 1 : 0.25;
      else if (((Math.floor(l.phase * 79) + Math.floor(t * 8)) % 97) === 0) f = 0.2;
      l.f = f;
      for (const m of l.mats) {
        if (this.mod === 'dark') m.emissiveIntensity = 0;
        else if (this.alarm > 0) { m.emissive.setRGB(1, 0.1, 0.05); m.emissiveIntensity = 3 * (f > 0.5 ? 1 : 0.2); }
        else { m.emissiveIntensity = (m.userData.base || (m.userData.base = m.emissiveIntensity)) * (f > 0.5 ? 1 : 0.2); }
      }
    }
  }
  dispose() {
    if (this.amb) this.amb.stop();
    for (const m of this.mobs) m.dispose();
    G.scene.remove(this.root);
  }
}
