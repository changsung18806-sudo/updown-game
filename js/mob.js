// Floor creatures (port of Mob.cs). vacuum steals loot, mannequin moves when unwatched, boss hunts by noise/sight,
// jelly winds up and zaps, drone locks a beam on you.
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, find, instanced, setEmission, rand, clamp, moveTo, lerp, lerpAngle, DEG } from './assets.js';
import { Sfx } from './audio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const flat = v => V(v.x, 0, v.z);
const fdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Mob {
  constructor(id, type, pos, level) {
    this.id = id; this.type = type; this.level = level;
    this.root = spawn('Mob_' + type, level.root); this.root.position.copy(pos);
    this.state = 0; this.stun = 0; this.cool = 0; this.wind = 0; this.repath = 0; this.goal = null; this.heard = null; this.stash = [];
    this.yaw = rand(0, Math.PI * 2); this.phase = 0; this.speedNow = 0; this.lastPos = pos.clone(); this.lockTarget = -1; this.lockT = 0;
    const f = n => find(this.root, n);
    for (const k of ['LegL', 'LegR', 'ArmL', 'ArmR', 'Body', 'Head']) { const o = f(k); this[k] = o; if (o) o.userData.q = o.quaternion.clone(); }
    const ea = f('EyeAnchor');
    if (type !== 'mannequin') {
      const col = type === 'jelly' ? 0x66ccff : type === 'boss' ? 0xffe666 : 0xff2614;
      if (type === 'drone') {
        this.eye = new THREE.SpotLight(col, 30, 14, 20 * DEG, 0.4, 1.2);
        this.eye.target.position.set(0, -0.6, 3);
      } else this.eye = new THREE.PointLight(col, 2, 3.5, 1.5);
      const host = (type === 'boss' && this.Head) ? this.Head : (ea || this.Body || this.root);
      host.add(this.eye); if (this.eye.target) host.add(this.eye.target);
    }
    if (type === 'drone') {
      const g = new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, 1)]);
      this.beam = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xff3020 })); this.beam.visible = false; this.beam.frustumCulled = false; G.scene.add(this.beam);
    }
    const jm = instanced(this.root, 'M_JellyCore'); this.glowMat = jm[0];
    const snd = { vacuum: 'mob_vacuum', drone: 'mob_drone', jelly: 'mob_jelly', boss: 'mob_boss' }[type];
    if (snd) this.loop = Sfx.loop(snd, 0.6, this.root, 14);
  }
  dispose() { if (this.loop) this.loop.stop(); if (this.beam) G.scene.remove(this.beam); }
  get pos() { return this.root.position; }
  seek(p) { this.goal = p.clone(); }
  wander() {
    if (!this.goal || this.repath <= 0 || fdist(this.goal, this.pos) < 0.5) {
      this.repath = rand(4, 9);
      const L = this.level;
      this.goal = L.cellCenter(Math.floor(rand(0, L.CW)), Math.floor(rand(0, L.CH))).add(V(rand(-1.2, 1.2), 0, rand(-1.2, 1.2)));
    }
  }
  faceTo(p, k) { const d = flat(p).sub(flat(this.pos)); if (d.lengthSq() < 1e-4) return; this.yaw = lerpAngle(this.yaw, Math.atan2(d.x, d.z), clamp(k, 0, 1)); }
  tick(dt, P) {
    const g = G.game;
    if (this.stun > 0) { this.stun -= dt; this.state = 3; if (this.stun <= 0) this.state = 0; this.apply(this.pos.clone()); return; }
    this.cool -= dt; this.repath -= dt;
    const pl = P.alive && !P.inElevator ? P : null;
    const nd = pl ? fdist(pl.pos, this.pos) : 999;
    let pos = this.pos.clone(), speed = 1.4;
    switch (this.type) {
      case 'vacuum': {
        let best = null, bd = 7;
        for (const it of G.items.values()) {
          if (it.holder >= 0 || it.gone || !it.obj.visible) continue;
          if (G.elevator.inside(it.obj.position)) continue;
          const d = fdist(it.obj.position, pos); if (d < bd) { bd = d; best = it; }
        }
        if (best) { this.state = 1; speed = 2.6; this.seek(best.obj.position); if (bd < 0.55) g.mobEat(this, best); }
        else { this.state = 0; this.wander(); }
        if (pl && nd < 0.6 && this.cool <= 0) { g.hurt(8, pos); this.cool = 1.2; }
        break;
      }
      case 'mannequin': {
        let watched = false;
        if (P.alive) {
          const head = pos.clone().add(V(0, 1.2, 0)); const to = head.clone().sub(P.eye);
          if (to.length() < 28 && P.fwd.dot(to.clone().normalize()) > 0.45 && g.los(P.eye, head)) watched = true;
        }
        if (watched || !pl) { this.state = 0; speed = 0; this.goal = null; }
        else {
          this.state = 1; speed = 5.2; this.seek(pl.pos);
          if (nd < 0.85 && this.cool <= 0) { g.hurt(100, pos); this.cool = 2; }
          if (Math.random() < dt * 0.6) Sfx.at('creak', pos, 1);
        }
        break;
      }
      case 'boss': {
        const sees = pl && nd < 10 && g.los(pos.clone().add(V(0, 1.7, 0)), pl.eye);
        if (sees) { if (this.state !== 1) Sfx.at('alert', pos, 0.6); this.state = 1; speed = 4.1; this.seek(pl.pos); this.heard = null; }
        else if (this.heard) { this.state = 1; speed = 3.2; this.seek(this.heard); if (fdist(this.heard, pos) < 1) this.heard = null; }
        else { this.state = 0; speed = 1.3; this.wander(); }
        if (pl && nd < 1.0 && this.cool <= 0) { g.hurt(40, pos); this.cool = 1.6; Sfx.at('boss_hit', pos, 1); }
        break;
      }
      case 'jelly': {
        if (this.state === 2) {
          this.wind -= dt; speed = 0;
          if (this.wind <= 0) {
            Sfx.at('zap', pos, 1);
            if (P.alive && !P.inElevator && P.pos.clone().add(V(0, 1, 0)).distanceTo(pos.clone().add(V(0, 1.5, 0))) < 2.6) g.hurt(35, pos);
            this.state = 0; this.cool = 2.6;
          }
        } else if (pl && nd < 9) {
          this.state = 1; speed = 1.4; this.seek(pl.pos);
          if (nd < 1.9 && this.cool <= 0) { this.state = 2; this.wind = 0.9; Sfx.at('charge', pos, 1); }
        } else { this.state = 0; speed = 0.7; this.wander(); }
        break;
      }
      case 'drone': {
        let seen = null;
        if (pl) {
          const eye = pos.clone().add(V(0, 1.9, 0)); const to = pl.eye.clone().sub(eye);
          const fwd = V(Math.sin(this.yaw), 0, Math.cos(this.yaw));
          if (to.length() < 12 && fwd.angleTo(to) < 28 * DEG && g.los(eye, pl.eye)) seen = pl;
        }
        if (seen) {
          this.state = 2; speed = 0.4;
          if (this.lockTarget !== 0) { this.lockTarget = 0; this.lockT = 0; Sfx.at('alert', pos, 1); }
          this.lockT += dt; this.faceTo(seen.pos, dt * 4);
          if (this.lockT > 1.4 && this.cool <= 0) { g.hurt(30, pos); Sfx.at('zap', pos, 1); this.cool = 2; this.lockT = 0.6; }
        } else {
          this.lockTarget = -1; this.lockT = 0;
          if (pl && nd < 6) { this.state = 1; speed = 1.8; this.seek(pl.pos); }
          else { this.state = 0; speed = 1.6; this.wander(); }
        }
        break;
      }
    }
    if (this.goal && speed > 0) {
      const wp = this.level.nextWaypoint(pos, this.goal);
      const dir = flat(wp).sub(flat(pos));
      if (dir.lengthSq() > 0.01) {
        dir.normalize(); pos.addScaledVector(dir, speed * dt);
        if (this.type !== 'drone' || this.state !== 2) this.faceTo(pos.clone().add(dir), dt * 8);
      } else if (fdist(this.goal, pos) < 0.3) this.goal = null;
    }
    this.apply(pos);
  }
  apply(pos) {
    pos.y = this.level.inWater(pos) ? -0.4 : 0;
    this.root.position.copy(pos); this.root.rotation.y = this.yaw;
  }
  stunBy(t, from) {
    const away = flat(this.pos).sub(flat(from)).normalize();
    if (this.type === 'mannequin') { this.root.position.addScaledVector(away, 0.4); return; }
    this.stun = t; this.state = 3; this.root.position.addScaledVector(away, 0.8);
    if (this.type === 'vacuum') G.game.mobDropStash(this);
  }
  animate(dt, t) {
    const v = this.root.position.clone().sub(this.lastPos).divideScalar(Math.max(dt, 1e-4)); this.lastPos.copy(this.root.position); v.y = 0;
    this.speedNow = lerp(this.speedNow, v.length(), Math.min(1, dt * 8));
    this.phase += dt * (2 + this.speedNow * 2.2);
    const sw = clamp(this.speedNow / 3, 0, 1) * 40 * Math.sin(this.phase) * DEG;
    const rot = (o, x, y = 0, z = 0) => { if (o) o.quaternion.copy(o.userData.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))); };
    if (this.type === 'mannequin') {
      if (this.state === 1) { rot(this.LegL, sw * 1.3); rot(this.LegR, -sw * 1.3); rot(this.ArmL, -70 * DEG, 0, 10 * DEG); rot(this.ArmR, -70 * DEG, 0, -10 * DEG); rot(this.Head, 0, 0, 25 * DEG); }
    } else if (this.type === 'boss') {
      rot(this.LegL, sw); rot(this.LegR, -sw);
      const reach = this.state === 1 ? -60 * DEG : 0;
      rot(this.ArmL, reach - sw * 0.5); rot(this.ArmR, reach + sw * 0.5);
      rot(this.Head, Math.sin(t * 3) * 5 * DEG, Math.sin(t * 1.3) * 25 * DEG);
    } else if (this.type === 'jelly') {
      if (this.Body) { this.Body.position.y = Math.sin(t * 1.6 + this.id) * 0.15; const s = 1 + Math.sin(t * 3) * 0.06 + (this.state === 2 ? 0.2 : 0); this.Body.scale.set(s, 2 - s, s); }
      if (this.glowMat) setEmission(this.glowMat, 1, 0.4, 0.85, this.state === 2 ? 8 * (t % 0.15 < 0.07 ? 1 : 0.3) : 3);
      if (this.eye) this.eye.intensity = this.state === 2 ? 8 : 2;
    } else if (this.type === 'drone') {
      if (this.Body) this.Body.position.y = Math.sin(t * 2 + this.id) * 0.1;
      this.beam.visible = this.state === 2;
      if (this.beam.visible) {
        const a = new THREE.Vector3(); this.eye.getWorldPosition(a);
        const b = G.player ? G.player.eyePos() : a;
        const p = this.beam.geometry.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y - 0.15, b.z); p.needsUpdate = true;
      }
      if (this.eye) this.eye.intensity = this.state === 2 ? 60 : 30;
    } else if (this.type === 'vacuum') {
      if (this.eye) this.eye.intensity = this.state === 1 ? 4 : 1.5;
    }
    if (this.state === 3 && this.Body) rot(this.Body, Math.sin(t * 20) * 6 * DEG, 0, Math.sin(t * 17) * 6 * DEG);
    else if (this.state !== 3 && this.Body && this.type !== 'jelly' && this.type !== 'drone') rot(this.Body, 0);
    if (this.loop) this.loop.setPitch(this.type === 'vacuum' ? (this.state === 1 ? 1.25 : 1) : 1);
  }
}
