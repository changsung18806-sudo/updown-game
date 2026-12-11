// Floor = generated layout + props + lamps + loot + containers + mobs (+ water for the pool, islands for aero).
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawnPart, partNames, find, boxesOf, clamp, rand, DEG, setEmission } from './assets.js';
import { Sfx } from './audio.js';
import * as R from './rules.js';
import { Mob } from './mob.js';
import { generate, C, LH } from './gen.js';
import { build } from './build.js';
import { buildAero } from './aero.js';
import { themeMats } from './mats.js';
import { addInteract } from './world.js';
import { urbanize } from './urban.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const WATER_Y = 2.4;

// ------------------------------------------------------------------ items
export class Item {
  constructor(id, themeIdx, def, value, pos, rotY) {
    this.id = id; this.def = def; this.defId = def.id; this.name = def.name; this.value = value; this.w = def.w; this.heavy = def.heavy;
    this.tags = new Set(def.tags); this.holder = -1; this.gone = false; this.broken = false; this.noiseT = rand(0, 1.5); this.alarmed = false; this.hidden = false;
    const kit = R.LootKit(themeIdx, def.id);
    this.obj = spawnPart(kit, 'Loot_' + def.id, null);
    if (!this.obj) { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: 0xaa8844 })); m.position.y = 0.15; g.add(m); this.obj = g; }
    this.obj.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const b = new THREE.Box3().setFromObject(this.obj); const s = new THREE.Vector3(); b.getSize(s);
    this.size = V(Math.max(0.32, s.x), Math.max(0.25, s.y), Math.max(0.32, s.z)); this.cy = (b.min.y + b.max.y) / 2;
    this.vy = 0; this.fallFrom = null;
    this.place(pos, rotY);
    G.items.set(id, this);
  }
  get label() { return (this.broken ? '깨진 ' : '') + this.name; }
  get shownValue() { return this.tags.has('unknown') ? '?' : this.value; }
  place(pos, rotY) {
    this.holder = -1;
    G.itemRoot.add(this.obj);
    this.obj.position.copy(pos); this.obj.rotation.set(0, rotY, 0); this.obj.scale.setScalar(1);
    this.obj.visible = !this.gone && !this.hidden;
  }
  hold(hand, visible) {
    hand.add(this.obj);
    this.obj.position.set(0, this.heavy ? -0.1 : 0.0, this.heavy ? 0.16 : 0.05); this.obj.rotation.set(0, Math.PI, 0);
    this.obj.scale.setScalar(this.heavy ? 0.7 : 0.85);
    this.obj.visible = visible && !this.gone;
  }
  breakIt(by) {
    if (!this.tags.has('fragile') || this.broken) return false;
    this.broken = true; this.value = Math.max(1, Math.round(this.value * 0.25));
    const p = this.pos; Sfx.at('glass', p, 1); G.game.noise(p, 16, 'break');
    if (G.fx) G.fx.burst(p.clone().add(V(0, 0.2, 0)), 0xc8f0ff, 14, 2.5, 0.8, 4, 6);
    this.obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.55); } });
    this.obj.scale.y *= 0.6;
    G.hud.toast(this.name + '이(가) 깨졌다! $' + this.value);
    return true;
  }
  get pos() { const v = new THREE.Vector3(); this.obj.getWorldPosition(v); return v; }
  box() { const p = this.obj.position; return new THREE.Box3().setFromCenterAndSize(V(p.x, p.y + this.cy, p.z), this.size); }
  remove() { this.gone = true; G.items.delete(this.id); if (this.obj.parent) this.obj.parent.remove(this.obj); }
  static clearAll(keep) { for (const it of [...G.items.values()]) if (!keep || !keep(it)) it.remove(); }
}

// theme dressing tables: [prop name, kit, weight, placement ('wall' | 'centre' | 'big'), room kinds]
const DRESS = {
  house: [['Prop_Sofa', 'Kit', 3, 'wall'], ['Prop_Bed', 'Kit', 2, 'wall'], ['Prop_Table', 'Kit', 2, 'centre'], ['Prop_Chair', 'Kit', 2, 'wall'], ['Prop_Fridge', 'Kit', 2, 'wall'], ['Prop_Shelf', 'Kit', 3, 'wall'],
    ['Prop_TVStand', 'Kit', 2, 'wall'], ['Prop_Boxes', 'Kit', 3, 'any'], ['Prop_Washer', 'Ext', 2, 'wall'], ['Prop_Bathtub', 'Ext', 1, 'wall'], ['Prop_Piano', 'Ext', 1, 'wall'], ['Prop_Wardrobe', 'Ext', 2, 'wall'],
    ['Prop_Stove', 'Ext', 2, 'wall'], ['Prop_Clock', 'Ext', 1, 'wall'], ['Prop_Boiler', 'Ext', 1, 'wall'], ['Prop_Bunk', 'Ext', 1, 'wall']],
  office: [['Prop_Desk', 'Kit', 4, 'any'], ['Prop_OfficeChair', 'Kit', 3, 'any'], ['Prop_Cabinet', 'Kit', 2, 'wall'], ['Prop_Cooler', 'Kit', 1, 'wall'], ['Prop_Copier', 'Kit', 1, 'wall'], ['Prop_Plant', 'Kit', 2, 'wall'],
    ['Prop_Partition', 'Kit', 2, 'centre'], ['Prop_ServerRack', 'Ext', 2, 'wall'], ['Prop_DrinkVend', 'Ext', 1, 'wall'], ['Prop_MeetTable', 'Ext', 1, 'big'], ['Prop_Whiteboard', 'Ext', 1, 'wall'],
    ['Prop_FileShelf', 'Ext', 2, 'wall'], ['Prop_Shredder', 'Ext', 1, 'wall'], ['Prop_Cubicle', 'Ext', 3, 'big']],
  pool: [['Prop_Bench', 'Kit', 2, 'wall'], ['Prop_Lockers', 'Kit', 3, 'wall'], ['Prop_Lounger', 'Kit', 2, 'any'], ['Prop_Pillar', 'Kit', 1, 'centre'], ['Prop_Buoy', 'Kit', 1, 'any'],
    ['Prop_Lifeguard', 'Ext', 1, 'wall'], ['Prop_Pump', 'Ext', 1, 'wall'], ['Prop_Shower', 'Ext', 2, 'wall'], ['Prop_Float', 'Ext', 1, 'any'], ['Prop_Slide', 'Ext', 1, 'big'], ['Prop_Diving', 'Ext', 1, 'big']],
  space: [['Prop_Console', 'Kit', 3, 'wall'], ['Prop_Crate', 'Kit', 3, 'any'], ['Prop_Pipes', 'Kit', 2, 'wall'], ['Prop_Server', 'Kit', 2, 'wall'], ['Prop_Tanks', 'Kit', 2, 'wall'], ['Prop_Window', 'Kit', 1, 'wall'],
    ['Prop_Cryo', 'Ext', 2, 'wall'], ['Prop_Terminal', 'Ext', 2, 'wall'], ['Prop_RobotArm', 'Ext', 1, 'centre'], ['Prop_CrateStack', 'Ext', 2, 'any'], ['Prop_Airlock', 'Ext', 1, 'wall']],
};
const footCache = new Map();
function footprint(kit, name) {
  const k = kit + name; if (footCache.has(k)) return footCache.get(k);
  const o = spawnPart(kit, name, null); let s = V(1, 1, 1);
  if (o) { o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(o); s = b.getSize(V(0, 0, 0)); s.minY = b.min.y; s.maxY = b.max.y; }
  footCache.set(k, s); return s;
}

// ------------------------------------------------------------------ level
export class Level {
  constructor(theme, rate, mult, seed, floorNum, baseId) {
    this.theme = theme; this.tname = R.Themes[theme]; this.rate = rate; this.mult = mult; this.seed = seed; this.floorNum = floorNum;
    this.root = new THREE.Group(); G.scene.add(this.root);
    this.rng = R.rng(seed);
    this.lamps = []; this.mobs = []; this.alarm = 0; this.blackout = false; this.boxes = []; this.containers = []; this.updaters = [];
    this.flooded = this.tname === 'pool'; this.liftWater = 0; this.lifts = [];
    if (this.tname === 'aero') this.genAero(); else this.genIndoor();
    this.spawnLoot(baseId);
    this.spawnMobs();
    this.amb = Sfx.loop('amb_' + (this.tname === 'aero' ? 'aero' : this.tname), 0.5);
    if (this.flooded) this.buildWater();
  }
  // -------------------------------------------------------------- indoor
  genIndoor() {
    const rnd = this.rng;
    this.lay = generate(this.tname, rnd);
    this.mats = themeMats(this.tname);
    this.b = build(this.lay, this.mats, rnd, this.root);
    this.boxes.push(...this.b.boxes);
    this.nodes = this.b.nodes;
    this.dress();
    this.placeLamps();
    try { this.urban = urbanize(this); } catch (e) { console.error(e); }
  }
  dress() {
    const rnd = this.rng, tbl = DRESS[this.tname]; const total = tbl.reduce((s, t) => s + t[2], 0);
    const pick = (filter) => { const c = tbl.filter(filter); if (!c.length) return null; let w = c.reduce((s, t) => s + t[2], 0) * rnd(); for (const t of c) { w -= t[2]; if (w <= 0) return t; } return c[0]; };
    const used = new Set(); this.surfaces = [];
    const kitName = t => (t[1] === 'Kit' ? 'Kit_' : 'Ext_') + this.tname;
    const spots = this.b.spots.slice().sort(() => rnd() - 0.5);
    const lobbyId = this.lay.rooms.find(r => r.kind === 'lobby').id;
    for (const s of spots) {
      const key = s.node.id + (s.wall ? ':' + s.dir : ':c');
      if (used.has(key) || used.has(s.node.id + ':c')) continue;
      if (s.room.id === lobbyId && s.node.j <= 1) continue;      // keep the lift mouth clear
      if (s.room.kind === 'corridor' && rnd() < 0.75) continue;
      if (rnd() < (s.wall ? 0.45 : 0.5)) continue;
      const big = s.room.kind === 'hall' || s.room.kind === 'atrium' || s.room.kind === 'lobby';
      const t = pick(t => s.wall ? (t[3] === 'wall' || t[3] === 'any') : (t[3] === 'centre' || t[3] === 'any' || (big && t[3] === 'big')));
      if (!t) continue;
      const kit = kitName(t), fp = footprint(kit, t[0]);
      if (s.wall && Math.max(fp.x, fp.z) > 2.2) continue;
      const o = spawnPart(kit, t[0], this.root); if (!o) continue;
      const p = s.p.clone();
      if (s.wall) { const depth = fp.z; p.x -= s.dir[0] * (depth / 2 - 0.02); p.z -= s.dir[1] * (depth / 2 - 0.02); }
      o.position.copy(p); o.rotation.y = s.yaw + (s.wall ? 0 : 0);
      used.add(key); if (!s.wall) used.add(s.node.id + ':c');
      if (!s.wall && Math.max(fp.x, fp.z) > 1.4) s.node.blocked = true;
      o.updateMatrixWorld(true);
      boxesOf(o, m => { const bb = new THREE.Box3().setFromObject(m); return (bb.max.y - bb.min.y) < 0.03; }, this.boxes);
      const bb = new THREE.Box3().setFromObject(o);
      if (bb.max.y - p.y > 0.5 && bb.max.y - p.y < 1.3) this.surfaces.push({ p: V((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2), room: s.room });
    }
    // pool: ladders out of the basin + slide/diving board at the atrium
    // containers (locked safes) along walls
    const nCont = 2 + rnd.int(3);
    const wallSpots = spots.filter(s => s.wall && !used.has(s.node.id + ':' + s.dir) && s.room.id !== lobbyId && s.room.kind !== 'corridor');
    for (let k = 0; k < nCont && wallSpots.length; k++) {
      const s = wallSpots.splice(rnd.int(wallSpots.length), 1)[0];
      used.add(s.node.id + ':' + s.dir);
      const o = spawnPart('Common', 'Container', this.root); if (!o) break;
      const p = s.p.clone(); p.x -= s.dir[0] * 0.33; p.z -= s.dir[1] * 0.33;
      o.position.copy(p); o.rotation.y = s.yaw; o.updateMatrixWorld(true);
      const door = find(o, 'Door');
      const cont = { obj: o, door, open: 0, opened: false, item: null, p: p.clone(), yaw: s.yaw };
      boxesOf(o, m => { let x = m; while (x) { if (x === door) return true; x = x.parent; } return false; }, this.boxes);
      cont.doorBox = new THREE.Box3(); this.containers.push(cont);
      const lv = this;
      cont.ia = addInteract(o, V(0.8, 0.9, 0.8), {
        offset: V(0, 0.45, 0),
        get holdTime() { return G.run.own.crowbar ? 1.2 : 4.5; },
        canUse: () => !cont.opened,
        prompt: () => cont.opened ? '' : (G.run.own.crowbar ? '[E 길게] 쇠지렛대로 금고 열기' : '[E 길게] 금고를 억지로 열기 (시끄럽다!)'),
        onHold: (t) => { if (!G.run.own.crowbar && Math.floor(t * 2) !== Math.floor((t - 1 / 60) * 2)) { Sfx.at('pry', p, 0.9, rand(0.85, 1.1)); G.game.noise(p, 15, 'pry'); G.shake(0.08); } },
        use: () => lv.openContainer(cont),
      });
    }
  }
  openContainer(c) {
    if (c.opened) return;
    c.opened = true; Sfx.at(G.run.own.crowbar ? 'clunk' : 'pry', c.p, 1); Sfx.at('creak', c.p, 0.7);
    if (c.item) { c.item.hidden = false; c.item.obj.visible = true; }
    G.hud.toast(c.item ? '금고 안에 ' + c.item.label + '!' : '텅 비었다...');
  }
  placeLamps() {
    const rnd = this.rng, lamp = 'Kit_' + this.tname;
    const col = { house: 0xffa860, office: 0xc8e4ff, pool: 0x9ff8ff, space: 0xa8c8ff }[this.tname];
    this.lampColor = new THREE.Color(col);
    for (const r of this.lay.rooms) {
      if (!r.cells.length || r.dead) continue;
      const cells = r.cells.filter(([i, j]) => !this.lay.L[r.l].hole[i][j]);
      if (!cells.length) continue;
      const n = r.kind === 'corridor' ? Math.ceil(cells.length / 3) : Math.max(1, Math.round(cells.length / 7));
      for (let k = 0; k < n; k++) {
        const [i, j] = cells[Math.floor((k + rnd() * 0.8) / n * cells.length) % cells.length];
        const ceil = r.kind === 'atrium' ? r.l * LH + 4.3 : r.ceil;
        const p = this.b.ctr(i, j, 0);
        const lp = spawnPart(lamp, 'Lamp', this.root); if (!lp) continue;
        lp.position.set(p.x, ceil - 3.0, p.z); lp.updateMatrixWorld(true);
        const an = find(lp, 'LampAnchor'); const ap = V(p.x, ceil - 0.6, p.z); if (an) an.getWorldPosition(ap);
        const mats = [];
        lp.traverse(o => { if (o.isMesh && o.material && o.material.emissiveIntensity > 0.5) { o.material = o.material.clone(); mats.push(o.material); } });
        const broken = rnd() < 0.18;
        this.lamps.push({ pos: ap, mats, phase: rnd() * 100, broken, f: 1, room: r.id, l: r.l });
      }
    }
    if (this.flooded) for (const r of this.lay.rooms) if (r.l === 0 && r.cells.length && rnd() < 0.5) {
      const [i, j] = r.cells[rnd.int(r.cells.length)]; const p = this.b.ctr(i, j, 0.3);
      this.lamps.push({ pos: p, mats: [], phase: rnd() * 100, f: 1, room: r.id, l: 0, color: new THREE.Color(0x30e0ff), under: true });
    }
  }
  // -------------------------------------------------------------- aero
  genAero() {
    const rnd = this.rng;
    this.a = buildAero(rnd, this.root);
    this.boxes.push(...this.a.boxes); this.lifts = this.a.lifts; this.nodes = null;
    this.surfaces = [];
    this.lampColor = new THREE.Color(0xe0f8ff);
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.3); sun.position.set(-30, 50, 40); sun.target.position.set(0, 0, 10); sun.castShadow = true;
    sun.shadow.mapSize.set(G.touch ? 512 : 1024, G.touch ? 512 : 1024); Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 140 }); sun.shadow.bias = -0.0015;
    this.root.add(sun); this.root.add(sun.target); this.sun = sun;
    for (const b of this.a.bubbles) this.updaters.push((dt, t) => { b.obj.position.y += b.v * dt; b.obj.position.x += Math.sin(t * 0.5 + b.ph) * dt * 0.3; if (b.obj.position.y > 30) b.obj.position.y = -10; });
    for (const pr of this.a.props) {
      if (pr.kind === 'Turbine') { const hub = find(pr.obj, 'Hub'); if (hub) this.updaters.push((dt) => { hub.rotation.y += dt * 1.2; }); }
      if (pr.kind === 'orb') { const fish = []; pr.obj.traverse(o => { if (/^OrbFish/.test(o.name)) fish.push(o); }); this.updaters.push((dt, t) => fish.forEach((f, k) => { const a = t * 0.4 + k * 1.05; f.position.x = Math.cos(a) * 1.6; f.position.y = Math.sin(a) * 1.6; f.position.z = 5 + Math.sin(t + k) * 0.8; f.rotation.z = a + Math.PI / 2; })); }
    }
  }
  // -------------------------------------------------------------- loot
  spawnLoot(baseId) {
    const rnd = this.rng, defs = R.Loot[this.theme];
    const count = R.LootCount(this.floorNum);
    const vm = this.mult;
    let spots;
    if (this.a) spots = this.a.spots.filter(s => !s.isl.start).map(s => ({ p: s.p, w: 1 + Math.abs(s.isl.y) / 6 }));
    else {
      // weight far / upper / sunken rooms higher; skip lobby
      const dist = this.distanceField(this.nodeAt(V(0, 0, 3)));
      spots = [];
      for (const nd of this.nodes.values()) {
        if (nd.stair || nd.blocked) continue; const r = this.lay.rooms[nd.room]; if (r.kind === 'lobby' || r.kind === 'stair') continue;
        const d = dist.get(nd.id) ?? 0; spots.push({ p: nd.p.clone().add(V((rnd() - 0.5) * 1.2, 0, (rnd() - 0.5) * 1.2)), w: 0.3 + d / 8 + (nd.l ? 0.6 : 0) + (r.floorY < r.l * LH - 0.1 ? 0.6 : 0) });
      }
      for (const s of this.surfaces) spots.push({ p: s.p.clone(), w: 1.2 });
    }
    const pickSpot = () => { let tot = spots.reduce((s, x) => s + x.w, 0) * rnd(); for (let k = 0; k < spots.length; k++) { tot -= spots[k].w; if (tot <= 0) return spots.splice(k, 1)[0]; } return spots.pop(); };
    let id = baseId;
    const mk = (def, p) => {
      const value = Math.round((def.min + rnd() * (def.max - def.min)) * vm);
      return new Item(id++, this.theme, def, value, p, rnd() * Math.PI * 2);
    };
    // containers first: best loot inside
    for (const c of this.containers) {
      const pool = defs.filter(d => d.w < 3).sort((a, b) => b.max - a.max).slice(0, 4);
      const def = pool[rnd.int(pool.length)];
      const p = c.p.clone().add(V(0, 0.08, 0));
      const it = mk(def, p); it.value = Math.round(it.value * 1.4); it.hidden = true; it.obj.visible = false; c.item = it;
    }
    for (let k = 0; k < count && spots.length; k++) {
      const s = pickSpot(); const def = defs[rnd.int(defs.length)];
      const p = s.p.clone(); if (!this.a) p.y = this.groundUnder(p.clone().add(V(0, 1.2, 0)));
      mk(def, p);
    }
    this.nextId = id;
  }
  // -------------------------------------------------------------- mobs
  spawnMobs() {
    const rnd = this.rng;
    const n = Math.max(this.rate === 'calm' ? 1 : 1, Math.round(R.MobBase(this.floorNum) * R.RateMul(this.rate)));
    const types = R.ThemeMobs[this.theme];
    const list = [];
    for (let k = 0; k < n; k++) list.push(k % 3 === 2 ? types[1] : types[0]);
    if (this.rate === 'hunter' && !list.includes('hunter')) list[0] = 'hunter';
    if (this.tname === 'house' && this.floorNum < 1 && this.rate !== 'hunter') { const h = list.indexOf('hunter'); if (h >= 0 && list.filter(x => x === 'hunter').length > 1) list[h] = 'vacuum'; }
    let far;
    if (this.a) far = this.a.spots.filter(s => !s.isl.start).map(s => s.p.clone().add(V(0, 0, 0)));
    else {
      const dist = this.distanceField(this.nodeAt(V(0, 0, 3)));
      far = [...this.nodes.values()].filter(nd => !nd.stair && (dist.get(nd.id) ?? 0) >= 7).map(nd => nd.p.clone());
      if (!far.length) far = [...this.nodes.values()].map(nd => nd.p.clone());
    }
    list.forEach((type, k) => {
      if (this.flooded && type === 'hunter') type = 'jelly';
      const p = far[rnd.int(far.length)].clone();
      if (type === 'fish' || type === 'drone') p.y += 0;
      this.mobs.push(new Mob(k, type, p, this));
    });
  }
  // -------------------------------------------------------------- water (pool)
  buildWater() {
    const W = this.lay.W * C + 4, Dd = this.lay.D * C + 4;
    const geo = new THREE.PlaneGeometry(W, Dd, 1, 1); geo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x2aa0c0, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.2, emissive: 0x0a4a5a, emissiveIntensity: 0.6, side: THREE.DoubleSide, depthWrite: false });
    const top = new THREE.Mesh(geo, this.waterMat); top.position.set(0, WATER_Y, 1.75 + this.lay.D); this.root.add(top); this.waterTop = top;
    // in-lift water (rises when the doors open)
    const lw = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.8).rotateX(-Math.PI / 2), this.waterMat); lw.position.set(0, 0.02, -0.05); lw.visible = false; G.scene.add(lw); this.liftWaterMesh = lw;
  }
  waterLevelAt(p) {
    if (!this.flooded) return -1e9;
    if (G.elevator && G.elevator.inside(p)) return this.liftWater * WATER_Y;
    return p.y < LH - 0.3 ? WATER_Y : -1e9;
  }
  inWater(p) { return p.y < this.waterLevelAt(p); }
  // -------------------------------------------------------------- nav
  nodeAt(p) {
    if (!this.nodes) return null;
    const L0 = this.lay; const i = Math.floor(p.x / C) + L0.mid, j = Math.floor((p.z - L0.z0) / C);
    const l = p.y > LH - 1.0 ? 1 : 0;
    let nd = this.nodes.get(this.b.nid(l, i, j)) || this.nodes.get(this.b.nid(1 - l, i, j));
    if (!nd) for (const s of L0.stairs) s.cells.forEach(([ci, cj], k) => { if (ci === i && cj === j) nd = this.nodes.get('st' + s.cells[0] + '_' + k); });
    if (!nd) { // nearest
      let best = null, bd = 1e9;
      for (const o of this.nodes.values()) { const d = o.p.distanceToSquared(p); if (d < bd) { bd = d; best = o; } }
      nd = best;
    }
    return nd;
  }
  distanceField(target) {
    const d = new Map(); if (!target) return d;
    const q = [target.id]; d.set(target.id, 0);
    for (let h = 0; h < q.length; h++) {
      const id = q[h], nd = this.nodes.get(id), dv = d.get(id);
      for (const nb of nd.nb) { if (d.has(nb)) continue; const o = this.nodes.get(nb); if (o.blocked && o !== target) continue; d.set(nb, dv + 1); q.push(nb); }
    }
    return d;
  }
  nextWaypoint(pos, goal) {
    if (!this.nodes) return goal;
    const tn = this.nodeAt(goal), cn = this.nodeAt(pos);
    if (!tn || !cn) return goal;
    if (tn === cn) return goal;
    if (!this._df || this._dfKey !== tn.id) { this._df = this.distanceField(tn); this._dfKey = tn.id; }
    const df = this._df; let best = cn, bv = df.get(cn.id) ?? 1e9;
    for (const nb of cn.nb) { const v = df.get(nb); if (v != null && v < bv) { bv = v; best = this.nodes.get(nb); } }
    if (best === cn) return goal;
    // aim for the shared edge midpoint first so mobs go through door gaps cleanly
    const mid = cn.p.clone().add(best.p).multiplyScalar(0.5);
    const flat = Math.hypot(pos.x - mid.x, pos.z - mid.z);
    return flat > 0.45 ? mid : best.p.clone();
  }
  randomNodeNear(p, r) {
    if (!this.nodes) return p.clone().add(V(rand(-r, r), 0, rand(-r, r)));
    const arr = [...this.nodes.values()].filter(n => !n.stair && Math.abs(n.p.x - p.x) < r && Math.abs(n.p.z - p.z) < r && Math.abs(n.p.y - p.y) < 6);
    return arr.length ? arr[Math.floor(Math.random() * arr.length)].p.clone() : p.clone();
  }
  randomNode() { if (!this.nodes) return null; const arr = [...this.nodes.values()]; return arr[Math.floor(Math.random() * arr.length)].p.clone(); }
  groundUnder(p) { return G.world ? G.world.groundAt(p.x, p.z, 0.15, p.y + 0.05, -60) : 0; }
  nearestLamps(p, n) {
    return this.lamps.filter(l => !l.broken || l.f > 0).map(l => [l, l.pos.distanceToSquared(p) + (Math.abs(l.pos.y - p.y) > 3 ? 60 : 0)]).sort((a, b) => a[1] - b[1]).slice(0, n).map(x => x[0]);
  }
  update(dt, t) {
    for (const u of this.updaters) u(dt, t);
    for (const l of this.lamps) {
      let f = 1;
      if (this.blackout && !l.under) f = 0;
      else if (this.alarm > 0) f = Math.sin(t * 6 + l.phase) > 0 ? 1 : 0.25;
      else if (l.broken) f = (Math.sin(t * 23 + l.phase) > 0.6 || Math.sin(t * 3.1 + l.phase) > 0.8) ? 0.9 : 0;
      else if (((Math.floor(l.phase * 79) + Math.floor(t * 8)) % 97) === 0) f = 0.2;
      if (G.flickerAll > 0) f *= Math.random() < 0.5 ? 0.1 : 1;
      l.f = f;
      for (const m of l.mats) {
        if (this.alarm > 0 && !this.blackout) { m.emissive.setRGB(1, 0.1, 0.05); m.emissiveIntensity = 3 * f; }
        else { m.emissiveIntensity = (m.userData.base || (m.userData.base = m.emissiveIntensity || 3)) * f; }
      }
    }
    if (this.alarm > 0) this.alarm = Math.max(0, this.alarm - dt);
    for (const c of this.containers) {
      if (c.opened && c.open < 1) { c.open = Math.min(1, c.open + dt * 1.5); if (c.door) c.door.rotation.y = -c.open * 1.9; }
    }
    if (this.flooded) {
      if (this.waterTop) { this.waterTop.position.y = WATER_Y + Math.sin(t * 1.3) * 0.03; this.waterMat.emissiveIntensity = 0.5 + Math.sin(t * 2) * 0.1; }
      if (this.drainLift) this.liftWater = Math.max(0, this.liftWater - dt * 0.5);
      const lw = this.liftWaterMesh; if (lw) { lw.visible = this.liftWater > 0.01; lw.position.y = this.liftWater * WATER_Y; }
    }
  }
  dispose() {
    if (this.amb) this.amb.stop();
    if (this.urban) this.urban.dispose();
    for (const m of this.mobs) m.dispose();
    if (this.liftWaterMesh) G.scene.remove(this.liftWaterMesh);
    G.scene.remove(this.root);
    this.root.traverse(o => { if (o.isMesh && o.geometry && o.geometry.userData.own) o.geometry.dispose(); });
  }
}
