// Floor creatures v4.
//  hunter  눈먼 경비원: blind, hunts by SOUND. Raises a double-barrel shotgun at the last loud noise and fires.
//  boss    부장: chases on sight, investigates noise.      jelly: drifts, winds up and zaps (swims in the flooded pool).
//  drone   spotlight cone, locks on, zaps.                 vacuum: steals loot, bites.     fish (aero): sees you, wiggles, rams.
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, find, instanced, setEmission, rand, clamp, lerp, lerpAngle, DEG } from './assets.js';
import { Sfx } from './audio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const flat = v => V(v.x, 0, v.z);
const fdist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const FLY = { drone: 1, fish: 1 };
const HEAR = { hunter: 1.25, boss: 0.8, jelly: 0.3, drone: 0.5, vacuum: 0.4, fish: 0.4 };
const HP = { hunter: 3, boss: 4, jelly: 2, drone: 2, vacuum: 1, fish: 2 };

export class Mob {
  constructor(id, type, pos, level) {
    this.id = id; this.type = type; this.level = level;
    this.root = spawn('Mob_' + type, level.root); this.root.position.copy(pos);
    this.state = 'patrol'; this.stun = 0; this.cool = rand(1, 3); this.t = 0; this.goal = null; this.repath = 0; this.heard = null; this.heardT = 99; this.heardLoud = 0;
    this.stash = []; this.yaw = rand(0, Math.PI * 2); this.phase = 0; this.speedNow = 0; this.lastPos = pos.clone(); this.vy = 0; this.hp = HP[type] || 2;
    this.aimDir = V(0, 0, 1); this.lockT = 0; this.listen = 0; this.raise = 0; this.charge = null; this.flyY = pos.y + (type === 'fish' ? 0.6 : 0);
    const f = n => find(this.root, n);
    for (const k of ['LegL', 'LegR', 'ArmL', 'ArmR', 'Body', 'Head', 'Tail0', 'Tail1', 'BrushA', 'BrushB']) { const o = f(k); this[k] = o; if (o) o.userData.q = o.quaternion.clone(); }
    this.rotors = []; this.root.traverse(o => { if (/^Rotor\d/.test(o.name)) this.rotors.push(o); });
    this.brushes = []; this.root.traverse(o => { if (/^Brush-?1$/.test(o.name)) this.brushes.push(o); });
    this.tents = []; this.root.traverse(o => { if (/^Tent\d+$/.test(o.name)) { o.userData.q = o.quaternion.clone(); this.tents.push(o); } });
    const ea = f('EyeAnchor');
    if (type === 'hunter') {
      const ln = f('Lantern'); this.lantern = new THREE.PointLight(0xffa040, 3.2, 7, 1.6); (ln || this.root).add(this.lantern);
      this.muzzle = f('Muzzle');
      this.flash = new THREE.PointLight(0xffd080, 0, 14, 1.4); (this.muzzle || this.root).add(this.flash);
      this.hum = Sfx.loop('lantern', 0.35, this.root, 9);
    } else if (type === 'drone' || type === 'fish') {
      const col = type === 'drone' ? 0xff2614 : 0xff4070;
      this.eye = new THREE.SpotLight(col, type === 'drone' ? 30 : 12, 14, (type === 'drone' ? 20 : 30) * DEG, 0.4, 1.2);
      this.eye.target.position.set(0, -0.6, 3);
      (ea || this.Body || this.root).add(this.eye); (ea || this.Body || this.root).add(this.eye.target);
    } else {
      const col = type === 'jelly' ? 0x66ccff : type === 'boss' ? 0xffe666 : 0xff2614;
      this.eye = new THREE.PointLight(col, 2, 3.5, 1.5); (ea || this.Body || this.root).add(this.eye);
    }
    if (type === 'drone') {
      const g = new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(0, 0, 1)]);
      this.beam = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xff3020 })); this.beam.visible = false; this.beam.frustumCulled = false; G.scene.add(this.beam);
    }
    this.glowMat = instanced(this.root, 'M_JellyCore')[0];
    const snd = { vacuum: 'mob_vacuum', drone: 'mob_drone', jelly: 'mob_jelly', boss: 'mob_boss', fish: 'mob_drone' }[type];
    if (snd) this.loop = Sfx.loop(snd, type === 'fish' ? 0.35 : 0.6, this.root, 14);
    if (type === 'jelly' && level.flooded) this.flyY = pos.y + 0.6;
  }
  dispose() { if (this.loop) this.loop.stop(); if (this.hum) this.hum.stop(); if (this.beam) G.scene.remove(this.beam); }
  get pos() { return this.root.position; }
  get head() { return this.pos.clone().add(V(0, this.type === 'vacuum' ? 0.3 : this.type === 'hunter' ? 1.85 : FLY[this.type] ? 1.9 : 1.6, 0)); }
  seek(p) { this.goal = p.clone(); }
  wander(r = 16) {
    if (!this.goal || this.repath <= 0 || fdist(this.goal, this.pos) < 0.6) {
      this.repath = rand(5, 10);
      if (this.level.nodes) this.goal = this.level.randomNodeNear(this.pos, r);
      else { const s = this.level.a.spots[Math.floor(Math.random() * this.level.a.spots.length)]; this.goal = s.p.clone(); this.flyY = s.p.y + rand(0.5, 2.5); }
    }
  }
  faceTo(p, k) { const d = flat(p).sub(flat(this.pos)); if (d.lengthSq() < 1e-4) return; this.yaw = lerpAngle(this.yaw, Math.atan2(d.x, d.z), clamp(k, 0, 1)); }
  hear(p, radius, kind) {
    const d = this.pos.distanceTo(p); const r = radius * (HEAR[this.type] || 0.5);
    if (d > r) return;
    this.heard = p.clone(); this.heardT = 0; this.heardLoud = 1 - d / r; this.heardKind = kind;
  }
  tick(dt, P) {
    const g = G.game; this.t += dt; this.heardT += dt;
    if (this.stun > 0) { this.stun -= dt; this.state = 'stun'; if (this.stun <= 0) { this.state = this.type === 'hunter' ? 'investigate' : 'patrol'; if (P.alive) { this.heard = P.pos.clone(); this.heardT = 0; } } this.apply(this.pos.clone(), dt); return; }
    this.cool -= dt; this.repath -= dt;
    const pl = P.alive && !P.inElevator ? P : null;
    const nd = pl ? this.pos.distanceTo(pl.pos) : 999;
    let pos = this.pos.clone(), speed = 1.4;
    const los = (a, b) => g.los(a, b);
    switch (this.type) {
      case 'hunter': {
        const fresh = this.heard && this.heardT < 0.5;
        if (this.state === 'aim') {
          speed = 0; this.raise = Math.min(1, this.raise + dt * 3);
          if (fresh && this.heard.distanceTo(this.pos) < 14) { this.aimPt.lerp(this.heard.clone().add(V(0, 0.9, 0)), 0.6); const d = this.aimPt.clone().sub(this.head).normalize(); this.aimDir.lerp(d, 0.6).normalize(); }
          this.faceTo(this.pos.clone().add(this.aimDir), dt * 10);
          this.lockT -= dt;
          if (this.lockT <= 0) { this.fire(P); this.state = 'reload'; this.wait = 2.4; }
        } else if (this.state === 'reload') {
          speed = 0; this.wait -= dt; this.raise = Math.max(0, this.raise - dt * 1.2);
          if (this.wait < 1.4 && !this.pumped) { this.pumped = true; Sfx.at('pump', pos, 1, 0.9); }
          if (this.wait <= 0) { this.pumped = false; this.state = fresh ? 'investigate' : 'listen'; this.listen = 2.5; }
        } else if (fresh && this.heard.distanceTo(this.pos) < 11 && los(this.head, this.heard.clone().add(V(0, 0.9, 0))) && this.cool <= 0) {
          this.state = 'aim'; this.lockT = 0.95; this.aimPt = this.heard.clone().add(V(0, 0.9, 0)); this.aimDir = this.aimPt.clone().sub(this.head).normalize();
          Sfx.at('pump', pos, 1.1); Sfx.at('hunter_grunt', pos, 0.9); G.game.onHunterAim(this);
        } else if (this.heard && this.heardT < 8 && fdist(this.heard, pos) > 0.9) {
          this.state = 'investigate'; speed = this.heardLoud > 0.5 ? 3.4 : 2.5; this.seek(this.heard);
        } else if (this.state === 'investigate' || this.state === 'listen') {
          if (this.state === 'investigate') { this.state = 'listen'; this.listen = 3; }
          speed = 0; this.listen -= dt; this.yaw += Math.sin(this.t * 1.7) * dt * 1.5;
          if (this.listen <= 0) { this.state = 'patrol'; this.heard = null; }
        } else { this.state = 'patrol'; speed = 1.25; this.wander(18); }
        this.raise = this.state === 'aim' || this.state === 'reload' ? this.raise : Math.max(0, this.raise - dt * 2);
        if (pl && nd < 1.1 && this.cool <= 0 && this.state !== 'aim') { g.hurt(25, pos, 'bash'); this.cool = 1.4; Sfx.at('bonk', pos, 1); }
        if (this.lantern) this.lantern.intensity = (this.state === 'aim' ? 5 : 3.2) * (0.85 + Math.random() * 0.15);
        break;
      }
      case 'vacuum': {
        let best = null, bd = 7;
        for (const it of G.items.values()) {
          if (it.holder >= 0 || it.gone || it.hidden || !it.obj.visible || it.heavy) continue;
          if (G.elevator.inside(it.obj.position)) continue;
          const d = this.pos.distanceTo(it.obj.position); if (d < bd) { bd = d; best = it; }
        }
        if (best) { this.state = 'chase'; speed = 2.8; this.seek(best.obj.position); if (bd < 0.6) g.mobEat(this, best); }
        else if (pl && nd < 5) { this.state = 'chase'; speed = 2.4; this.seek(pl.pos); }
        else { this.state = 'patrol'; this.wander(); }
        if (pl && nd < 0.7 && this.cool <= 0) { g.hurt(10, pos, 'bite'); this.cool = 1.1; Sfx.at('bite', pos, 1); }
        break;
      }
      case 'boss': {
        const sees = pl && nd < 13 && los(this.head, pl.eye) && this.facing(pl.pos) > -0.2;
        if (sees) { if (this.state !== 'chase') { Sfx.at('alert', pos, 0.8); Sfx.at('boss_yell', pos, 1); G.game.onSpotted(this); } this.state = 'chase'; speed = 4.0; this.seek(pl.pos); this.heard = null; this.lost = 3; }
        else if (this.state === 'chase' && this.lost > 0) { this.lost -= dt; speed = 3.6; if (pl) this.seek(pl.pos); }
        else if (this.heard && this.heardT < 10) { this.state = 'investigate'; speed = 3.0; this.seek(this.heard); if (fdist(this.heard, pos) < 1) this.heard = null; }
        else { this.state = 'patrol'; speed = 1.3; this.wander(); }
        if (pl && nd < 1.15 && this.cool <= 0) { g.hurt(35, pos, 'hit'); this.cool = 1.6; Sfx.at('boss_hit', pos, 1); }
        break;
      }
      case 'jelly': {
        if (this.state === 'wind') {
          this.wind -= dt; speed = 0;
          if (this.wind <= 0) {
            Sfx.at('zap', pos, 1);
            if (P.alive && !P.inElevator && P.pos.clone().add(V(0, 1, 0)).distanceTo(this.head) < 2.8) g.hurt(35, pos, 'zap');
            this.state = 'patrol'; this.cool = 2.6;
          }
        } else if (pl && nd < 10) {
          this.state = 'chase'; speed = 1.6; this.seek(pl.pos);
          if (nd < 2.2 && this.cool <= 0) { this.state = 'wind'; this.wind = 0.9; Sfx.at('charge', pos, 1); }
        } else { this.state = 'patrol'; speed = 0.8; this.wander(); }
        break;
      }
      case 'drone': {
        let seen = null;
        if (pl) {
          const eye = this.head; const to = pl.eye.clone().sub(eye);
          const fwd = V(Math.sin(this.yaw), -0.25, Math.cos(this.yaw)).normalize();
          if (to.length() < 13 && fwd.angleTo(to) < 26 * DEG && los(eye, pl.eye)) seen = pl;
        }
        if (seen) {
          this.state = 'lock'; speed = 0.4;
          if (this.lockT <= 0) { Sfx.at('alert', pos, 1); G.game.onSpotted(this); }
          this.lockT += dt; this.faceTo(seen.pos, dt * 4);
          if (this.lockT > 1.3 && this.cool <= 0) { g.hurt(30, pos, 'zap'); Sfx.at('zap', pos, 1); this.cool = 2; this.lockT = 0.5; }
        } else {
          this.lockT = 0;
          if (this.heard && this.heardT < 6) { this.state = 'investigate'; speed = 2; this.seek(this.heard); }
          else { this.state = 'patrol'; speed = 1.6; this.wander(); this.yaw += dt * 0.4; }
        }
        break;
      }
      case 'fish': {
        if (this.state === 'tell') {
          speed = 0; this.tell -= dt; this.faceTo(pl ? pl.pos : pos, dt * 6);
          if (this.tell <= 0 && pl) { this.state = 'charge'; this.charge = pl.eye.clone().add(V(0, -0.6, 0)).sub(this.head).normalize(); this.chargeT = 1.4; Sfx.at('whoosh', pos, 1, 0.7); }
          else if (this.tell <= 0) this.state = 'patrol';
        } else if (this.state === 'charge') {
          this.chargeT -= dt; pos.addScaledVector(this.charge, 9 * dt); this.flyY = pos.y;
          if (pl && this.head.distanceTo(pl.pos.clone().add(V(0, 1, 0))) < 1.1 && this.cool <= 0) {
            g.hurt(20, pos, 'ram'); this.cool = 2; const kb = this.charge.clone(); kb.y = 0.4; G.player.vel.addScaledVector(kb.normalize(), 9); Sfx.at('bonk', pos, 1);
            this.chargeT = 0;
          }
          if (this.chargeT <= 0) { this.state = 'patrol'; this.cool = Math.max(this.cool, 1.5); }
          this.apply(pos, dt); return;
        } else if (pl && nd < 15 && this.cool <= 0 && los(this.head, pl.eye)) {
          this.state = 'tell'; this.tell = 0.8; Sfx.at('alert', pos, 0.7, 1.4);
        } else { this.state = 'patrol'; speed = 2.2; this.wander(); }
        break;
      }
    }
    // movement
    if (this.goal && speed > 0) {
      const wp = (FLY[this.type] && !this.level.nodes) ? this.goal : this.level.nextWaypoint(pos, this.goal);
      const dir = flat(wp).sub(flat(pos));
      if (dir.lengthSq() > 0.01) {
        dir.normalize(); pos.addScaledVector(dir, speed * dt);
        if (this.type !== 'drone' || this.state !== 'lock') this.faceTo(pos.clone().add(dir), dt * 7);
      } else if (fdist(this.goal, pos) < 0.3) this.goal = null;
      if (FLY[this.type] && !this.level.nodes) this.flyY = lerp(this.flyY, this.goal ? this.goal.y + 0.8 : this.flyY, dt * 0.8);
    }
    this.apply(pos, dt);
  }
  facing(p) { const d = flat(p).sub(flat(this.pos)).normalize(); return d.dot(V(Math.sin(this.yaw), 0, Math.cos(this.yaw))); }
  fire(P) {
    const from = this.muzzle ? this.muzzle.getWorldPosition(V(0, 0, 0)) : this.head;
    Sfx.at('shotgun', from, 1.3, rand(0.95, 1.05), 70); G.game.noise(from, 25, 'shot');
    this.flash.intensity = 40; this.flashT = 0.08;
    if (this.aimPt) this.aimDir = this.aimPt.clone().sub(from).normalize();
    // pellets
    const lines = [];
    for (let k = 0; k < 7; k++) {
      const d = this.aimDir.clone().add(V(rand(-0.06, 0.06), rand(-0.04, 0.04), rand(-0.06, 0.06))).normalize();
      const dist = Math.min(22, G.world.rayDist(from, d, 22));
      lines.push(from.clone(), from.clone().addScaledVector(d, dist));
    }
    G.fx.tracers(lines, 0xffd890);
    const p = G.player;
    if (P.alive && !P.inElevator) {
      const to = p.pos.clone().add(V(0, 1.0, 0)).sub(from); const dist = to.length();
      const ang = to.clone().normalize().angleTo(this.aimDir);
      const tol = Math.atan2(0.55, dist) + 4 * DEG;
      if (ang < tol && dist < 20 && G.game.los(from, p.eyePos().add(V(0, -0.4, 0)))) {
        const dmg = Math.round((dist < 6 ? 75 : 75 - (dist - 6) * 3) * (G.run.own.vest ? 0.6 : 1));
        G.game.hurt(dmg, this.pos, 'shot');
      } else if (dist < 10) { G.shake(0.6); G.retro.flash(0xffe0b0, 0.15); Sfx.play('whiz', 0.7); }
    }
    this.cool = 3.0;
  }
  hit(dmg, from) {
    this.hp -= dmg;
    const away = flat(this.pos).sub(flat(from)).normalize();
    this.stun = this.type === 'hunter' ? 1.6 : 2.2; this.state = 'stun';
    const p = this.pos.clone().addScaledVector(away, 0.6);
    if (!this.level.nodes || G.world.los(this.pos.clone().add(V(0, 0.6, 0)), p.clone().add(V(0, 0.6, 0)))) this.root.position.copy(p);
    if (this.type === 'vacuum') G.game.mobDropStash(this);
    if (this.type === 'hunter') Sfx.at('hunter_grunt', this.pos, 1, 0.8);
    if (this.hp <= 0) { this.stun = 9; this.hp = HP[this.type]; G.hud.toast('기절시켰다! (잠깐)'); }
  }
  apply(pos, dt) {
    if (FLY[this.type]) {
      if (this.level.nodes) { const gy = G.world.groundAt(pos.x, pos.z, 0.2, this.pos.y + 1.0, -50); pos.y = gy; }
      else pos.y = lerp(this.pos.y, this.flyY - 1.5, Math.min(1, dt * 2));
    } else {
      const gy = G.world.groundAt(pos.x, pos.z, 0.2, this.pos.y + 0.7, -50);
      if (this.type === 'jelly' && this.level.flooded) pos.y = lerp(this.pos.y, gy + 0.6 + Math.sin(this.t) * 0.2, Math.min(1, dt * 2));
      else if (gy < this.pos.y - 0.05) { this.vy -= 20 * dt; pos.y = Math.max(gy, this.pos.y + this.vy * dt); if (pos.y <= gy) this.vy = 0; }
      else { pos.y = gy; this.vy = 0; }
    }
    this.root.position.copy(pos); this.root.rotation.y = this.yaw;
  }
  animate(dt, t) {
    const v = this.root.position.clone().sub(this.lastPos).divideScalar(Math.max(dt, 1e-4)); this.lastPos.copy(this.root.position); v.y = 0;
    this.speedNow = lerp(this.speedNow, Math.min(8, v.length()), Math.min(1, dt * 8));
    this.phase += dt * (2 + this.speedNow * 2.4);
    const sw = clamp(this.speedNow / 3, 0, 1) * 38 * Math.sin(this.phase) * DEG;
    const rot = (o, x, y = 0, z = 0) => { if (o) o.quaternion.copy(o.userData.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z))); };
    const st = this.state;
    if (this.type === 'hunter') {
      rot(this.LegL, sw); rot(this.LegR, -sw);
      const r = this.raise;
      rot(this.ArmR, lerp(sw * 0.3 - 0.2, -1.45, r), 0, lerp(0, 0.15, r));
      rot(this.ArmL, lerp(-sw * 0.3 - 0.1, -1.3, r), 0, lerp(0, -0.55, r));
      const listenTilt = st === 'listen' ? Math.sin(t * 2) * 0.5 : 0;
      rot(this.Head, st === 'aim' ? 0.15 : 0.05, listenTilt, st === 'listen' ? 0.35 : 0);
      if (this.Body) rot(this.Body, st === 'aim' ? 0.05 : 0.12 + Math.sin(t * 1.3) * 0.02);
      if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.flash.intensity = 0; }
      if (this.hum) this.hum.setVol(st === 'aim' ? 0.6 : 0.35);
    } else if (this.type === 'boss') {
      rot(this.LegL, sw); rot(this.LegR, -sw);
      const reach = st === 'chase' ? -65 * DEG : 0;
      rot(this.ArmR, reach + sw * 0.5); rot(this.ArmL, -sw * 0.4 + (st === 'chase' ? -0.3 : 0));
      rot(this.Head, Math.sin(t * 3) * 5 * DEG, st === 'chase' ? 0 : Math.sin(t * 1.3) * 25 * DEG);
    } else if (this.type === 'jelly') {
      if (this.Body) { this.Body.position.y = 1.6 + Math.sin(t * 1.6 + this.id) * 0.15; const s = 1 + Math.sin(t * 3) * 0.07 + (st === 'wind' ? 0.2 : 0); this.Body.scale.set(s, 2 - s, s); }
      this.tents.forEach((o, k) => rot(o, Math.sin(t * 2 + k) * 0.25, 0, Math.cos(t * 1.7 + k * 1.3) * 0.25));
      if (this.glowMat) setEmission(this.glowMat, 1, 0.4, 0.85, st === 'wind' ? 8 * (t % 0.15 < 0.07 ? 1 : 0.3) : 3);
      if (this.eye) this.eye.intensity = st === 'wind' ? 8 : 2;
    } else if (this.type === 'drone') {
      if (this.Body) this.Body.position.y = 1.9 + Math.sin(t * 2 + this.id) * 0.1;
      for (const r of this.rotors) r.rotation.z += dt * 40;
      this.beam.visible = st === 'lock';
      if (this.beam.visible) {
        const a = new THREE.Vector3(); this.eye.getWorldPosition(a);
        const b = G.player ? G.player.eyePos() : a;
        const p = this.beam.geometry.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y - 0.15, b.z); p.needsUpdate = true;
      }
      if (this.eye) this.eye.intensity = st === 'lock' ? 60 : 30;
    } else if (this.type === 'vacuum') {
      for (const b of this.brushes) b.rotation.z += dt * 25;
      if (this.eye) this.eye.intensity = st === 'chase' ? 4 : 1.5;
    } else if (this.type === 'fish') {
      const k = st === 'tell' ? 3 : 1;
      if (this.Tail0) rot(this.Tail0, 0, 0, Math.sin(t * 6 * k) * 0.4);
      if (this.Tail1) rot(this.Tail1, 0, 0, Math.sin(t * 6 * k + 1) * 0.5);
      if (this.Body) { this.Body.position.y = 1.5 + Math.sin(t * 1.5 + this.id) * 0.15; this.Body.rotation.z = st === 'tell' ? Math.sin(t * 30) * 0.15 : 0; }
      if (this.eye) this.eye.intensity = st === 'tell' || st === 'charge' ? 40 : 12;
    }
    if (st === 'stun' && this.Body) rot(this.Body, Math.sin(t * 20) * 6 * DEG, 0, Math.sin(t * 17) * 6 * DEG);
    if (this.loop) this.loop.setPitch(this.type === 'vacuum' ? (st === 'chase' ? 1.25 : 1) : 1);
  }
}
