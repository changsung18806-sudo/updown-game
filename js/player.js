// First-person controller v4: BoxWorld collision, swimming + oxygen, wrench/crowbar swing, bought flashlight with battery,
// noise emission (footsteps, landing, swings, noisy loot), carry weight.
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, spawnPart, find, rand, clamp, moveTo, lerp, DEG } from './assets.js';
import { Sfx } from './audio.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const keys = {}; export const mouse = { dx: 0, dy: 0, down: false, clicked: false, wheel: 0 };
const pressed = new Set();
addEventListener('keydown', e => { if (!keys[e.code]) pressed.add(e.code); keys[e.code] = true; if (['Space', 'Tab'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('mousemove', e => { if ((document.pointerLockElement || G.noLock) && !G.touch) { mouse.dx += e.movementX; mouse.dy += e.movementY; } });
document.addEventListener('pointerlockerror', () => { G.noLock = true; });
addEventListener('mousedown', e => { if (e.button === 0) { mouse.down = true; mouse.clicked = true; } });
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
addEventListener('wheel', e => { mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
export const hit = c => pressed.has(c);
export const press = c => pressed.add(c);
export const stick = { x: 0, y: 0 };
export function endFrameInput() { pressed.clear(); mouse.dx = mouse.dy = 0; mouse.clicked = false; mouse.wheel = 0; }

const R0 = 0.3;
function noise1(t) { return Math.sin(t * 1.7) * 0.5 + Math.sin(t * 3.1 + 1.3) * 0.3 + Math.sin(t * 5.3 + 2.1) * 0.2; }

export class Player {
  constructor(scene, camera) {
    this.cam = camera;
    this.pos = V(0, 0, 0); this.vel = V(0, 0, 0); this.yaw = 0; this.pitch = 0; this.roll = 0;
    this.hp = 100; this.stam = 1; this.o2 = 1; this.dead = false; this.crouch = false; this.sprinting = false; this.flashOn = false; this.frozen = false;
    this.grounded = true; this.height = 1.75; this.camH = 1.6; this.swimming = false; this.headUnder = false;
    this.bobT = 0; this.landDip = 0; this.stamWait = 0; this.hurtCd = 0; this.deadT = 0; this.holdT = 0; this.stepT = 0; this.fovKick = 0; this.airT = 0; this.peakY = 0;
    this.swing = { t: -1, cd: 0, hitDone: false }; this.noiseLvl = 0; this.drownT = 0; this.bubbleT = 0;
    this.slot = 0; this.bag = [];
    this.sens = 1.2;
    this.arms = spawn('CrewArms', camera); this.arms.rotation.y = Math.PI; this.arms.position.set(0, -0.02, 0);
    this.arms.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    this.armL = find(this.arms, 'FPArmR'); this.armR = find(this.arms, 'FPArmL');
    if (this.armL) this.qL = this.armL.quaternion.clone(); if (this.armR) this.qR = this.armR.quaternion.clone();
    this.handR = find(this.arms, 'FPArmLHand') || this.arms; this.hand = find(this.arms, 'FPArmRHand') || this.arms;
    this.tools = {};
    for (const n of ['wrench', 'crowbar']) {
      const t = spawnPart('Common', 'Tool_' + n, this.handR); if (!t) continue; t.userData.k = n === 'crowbar' ? 0.62 : 0.8;
      t.position.set(0, -0.05, 0.02); t.rotation.set(Math.PI / 2 - 0.4, 0, 0); t.scale.setScalar(t.userData.k); t.visible = false;
      t.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      this.tools[n] = t;
    }
    this.torch = spawnPart('Common', 'Tool_flashlight', this.arms);
    if (this.torch) { this.torch.position.set(0.24, -0.27, 0.32); this.torch.rotation.set(0, Math.PI, 0); this.torch.visible = false; this.torch.traverse(o => { if (o.isMesh) o.castShadow = false; }); }
    this.flash = new THREE.SpotLight(0xfff0d1, 22, 20, 34 * DEG, 0.75, 1.4);
    this.flash.position.set(-0.2, -0.15, -0.1); this.flash.target.position.set(0.05, -0.4, -6);
    this.flash.castShadow = true; this.flash.shadow.mapSize.set(G.touch ? 256 : 512, G.touch ? 256 : 512); this.flash.shadow.camera.near = 0.2; this.flash.shadow.bias = -0.002;
    camera.add(this.flash); camera.add(this.flash.target);
  }
  get slots() { return 4 + (G.run.own.bag || 0); }
  get maxHp() { return 100 + (G.run.own.vest ? 30 : 0); }
  get held() { return this.bag[this.slot] || null; }
  get hasHeavy() { return this.bag.some(b => b && b.heavy); }
  get weight() { return this.bag.reduce((s, b) => s + (b ? b.w : 0), 0); }
  get bagFull() { this.ensure(); for (let i = 0; i < this.slots; i++) if (!this.bag[i]) return false; return true; }
  ensure() { while (this.bag.length < this.slots) this.bag.push(null); }
  eyePos() { return this.pos.clone().add(V(0, this.camH, 0)); }
  fwd() { const f = new THREE.Vector3(0, 0, -1); return f.applyQuaternion(this.cam.quaternion); }
  teleport(p, yaw) { this.pos.copy(p); this.yaw = yaw; this.pitch = 0; this.vel.set(0, 0, 0); }
  resetForRun() { this.dead = false; this.hp = this.maxHp; this.stam = 1; this.o2 = 1; this.deadT = 0; this.bag = []; this.slot = 0; this.frozen = false; this.vel.set(0, 0, 0); G.retro.staticAmt = 0; this.flashOn = false; }
  makeNoise(r, kind) { this.noiseLvl = Math.max(this.noiseLvl, r); G.game.noise(this.pos.clone().add(V(0, 0.3, 0)), r, kind); }

  update(dt, t) {
    const inputOk = G.game.inputAllowed() && !this.frozen;
    if (this.dead) { this.deadUpdate(dt, t); return; }
    if (inputOk) { this.yaw -= mouse.dx * this.sens * 0.0022; this.pitch = clamp(this.pitch - mouse.dy * this.sens * 0.0022, -85 * DEG, 85 * DEG); }
    let mx = 0, my = 0;
    if (inputOk) { if (keys.KeyW) my += 1; if (keys.KeyS) my -= 1; if (keys.KeyD) mx += 1; if (keys.KeyA) mx -= 1; mx += stick.x; my += stick.y; }
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    const wl = G.level ? G.level.waterLevelAt(this.pos) : -1e9;
    this.swimming = this.pos.y + 0.9 < wl; this.headUnder = this.pos.y + this.camH < wl;
    this.crouch = inputOk && (keys.ControlLeft || keys.KeyC) && !this.swimming;
    const heavy = this.hasHeavy, w = this.weight;
    const wantSprint = inputOk && keys.ShiftLeft && my > 0.1 && !this.crouch && !heavy && !this.swimming;
    if (wantSprint && this.stam > 0.02) { this.sprinting = true; this.stam -= dt * 0.2; this.stamWait = 1; }
    else { this.sprinting = false; if (this.stamWait > 0) this.stamWait -= dt; else this.stam = Math.min(1, this.stam + dt * 0.16); }
    let speed = 3.3 * (G.run.own.boots ? 1.08 : 1) * Math.max(0.58, 1 - 0.035 * w);
    if (this.sprinting) speed *= 1.7; if (this.crouch) speed *= 0.45; if (heavy) speed *= 0.8;
    if (this.swimming) speed *= 0.62;
    const f = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = V(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const wish = f.multiplyScalar(my).add(r.multiplyScalar(mx)).multiplyScalar(speed);
    const accel = (this.grounded || this.swimming ? 14 : 3) * dt * Math.max(1, speed);
    this.vel.x = moveTo(this.vel.x, wish.x, accel); this.vel.z = moveTo(this.vel.z, wish.z, accel);
    let g = G.game.gravity();
    if (this.swimming) {
      // buoyant swimming: Space up, Ctrl down, slow drift
      g = 0; let up = 0; if (inputOk && keys.Space) up += 1; if (inputOk && (keys.ControlLeft || keys.KeyC)) up -= 1;
      if (inputOk && Math.abs(this.pitch) > 0.4 && my > 0.1) up += Math.sin(this.pitch) * my * 1.2;
      this.vel.y = moveTo(this.vel.y, up * 2.4 - 0.35 - (heavy ? 0.8 : 0), dt * 6);
      if (this.pos.y + 1.45 > wl && this.vel.y > 0) this.vel.y = Math.min(this.vel.y, (wl - 1.45 - this.pos.y) * 4 + 0.2);
      this.grounded = false;
      if (inputOk && hit('Space') && this.pos.y + 1.7 > wl) { this.vel.y = 5.2; Sfx.play('splash', 0.6); } // climb out at the surface
    } else if (this.grounded && inputOk && hit('Space') && this.stam > 0.08 && !this.crouch) {
      this.vel.y = Math.sqrt(2 * 1.1 * g) * (heavy ? 0.7 : 1); this.stam -= 0.08; this.grounded = false; Sfx.play('jump', 0.4);
    }
    // bubble lifts (aero)
    if (G.level && G.level.lifts) for (const lf of G.level.lifts) {
      if (Math.hypot(this.pos.x - lf.p.x, this.pos.z - lf.p.z) < lf.r && this.pos.y > lf.y0 - 0.5 && this.pos.y < lf.y1) {
        this.vel.y = Math.min(6, this.vel.y + dt * 26); this.grounded = false; this.inLift = true;
        if (Math.random() < dt * 8) G.fx.burst(this.pos.clone().add(V(rand(-0.5, 0.5), 0, rand(-0.5, 0.5))), 0xc0f4ff, 1, 1.5, 1.2, 3, -2);
      }
    }
    // move + collide
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    G.world.pushOut(this.pos, R0, this.pos.y, this.pos.y + this.height, 0.45, this.vel, G.elevator.doorBoxes());
    const ground = G.world.groundAt(this.pos.x, this.pos.z, R0 * 0.6, this.pos.y + (this.grounded ? 0.45 : 0.05), -1e9);
    if (!this.grounded || this.vel.y > 0) this.vel.y -= g * dt;
    this.pos.y += this.vel.y * dt;
    const ceil = G.world.ceilingAt(this.pos.x, this.pos.z, R0 * 0.6, this.pos.y + 0.5);
    if (this.vel.y > 0 && this.pos.y + this.height > ceil) { this.pos.y = ceil - this.height; this.vel.y = 0; }
    if (!this.grounded) { this.airT += dt; this.peakY = Math.max(this.peakY, this.pos.y); }
    if (this.pos.y <= ground + 0.001 && ground > -1e8) {
      if (!this.grounded || this.vel.y < 0) {
        const vy = this.vel.y, fall = this.peakY - ground;
        if (!this.swimming && vy < -12.5) this.hurt((-vy - 12.5) * 7, this.pos.clone().add(V(0, -1, 0)), true, 'fall');
        if (vy < -4 && !this.swimming) { this.landDip = Math.min(0.2, -vy * 0.016); Sfx.play('land', 0.6); this.makeNoise(G.run.own.boots ? 5 : 9, 'land'); if (fall > 1.2) for (const it of this.bag) if (it && it.tags.has('fragile') && Math.random() < 0.5) it.breakIt(); }
      }
      this.pos.y = this.grounded ? lerp(this.pos.y, ground, Math.min(1, dt * 20)) : ground;
      if (Math.abs(this.pos.y - ground) < 0.02) this.pos.y = ground;
      if (this.vel.y < 0) this.vel.y = 0; this.grounded = true; this.airT = 0; this.peakY = this.pos.y;
    } else if (this.pos.y > ground + 0.06) this.grounded = false;
    this.height = moveTo(this.height, this.crouch ? 1.15 : 1.75, dt * 4);

    // oxygen
    if (this.headUnder) {
      this.o2 -= dt / (G.run.own.oxygen ? 40 : 20);
      this.bubbleT -= dt; if (this.bubbleT <= 0) { this.bubbleT = rand(0.4, 1.2); G.fx.burst(this.eyePos().addScaledVector(this.fwd(), 0.4), 0xd0f8ff, 3, 0.6, 1.2, 3, -3); Sfx.play('bubble', 0.25, rand(0.8, 1.3)); }
      if (this.o2 <= 0) { this.o2 = 0; this.drownT -= dt; if (this.drownT <= 0) { this.drownT = 1; this.hurt(12, this.pos, true, 'drown'); } }
    } else { if (this.o2 < 1 && this.o2 < 0.3) Sfx.play('gasp', 0.5); this.o2 = Math.min(1, this.o2 + dt * 0.5); this.drownT = 0; }

    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.noiseLvl = Math.max(0, this.noiseLvl - dt * 12);
    if (this.grounded && hs > 0.5) {
      this.bobT += dt * hs * 2.1; this.stepT -= dt * hs;
      if (this.stepT <= 0) {
        this.stepT = 1.6;
        const quiet = G.run.own.boots ? 0.5 : 1;
        Sfx.play('step' + (1 + Math.floor(rand(0, 3))), this.crouch ? 0.12 : (this.sprinting ? 0.55 : 0.32), rand(0.9, 1.1));
        this.makeNoise((this.sprinting ? 14 : (this.crouch ? 1.2 : 6.5)) * quiet * (this.hasHeavy ? 1.3 : 1), 'step');
      }
    } else if (this.swimming && hs > 0.5) { this.bobT += dt * 2; if (Math.random() < dt * 1.5) { Sfx.play('swim', 0.3, rand(0.8, 1.2)); this.makeNoise(3, 'swim'); } }
    // noisy / cursed loot
    for (const it of this.bag) if (it) {
      it.noiseT -= dt;
      if (it.tags.has('noisy') && it.noiseT <= 0 && hs > 0.6) { it.noiseT = rand(1.2, 2.2); Sfx.play(it.defId === 'duck' ? 'squeak' : it.defId === 'musicbox' || it.defId === 'cdplayer' ? 'tinkle' : 'rattle', 0.5, rand(0.9, 1.15)); this.makeNoise(10, 'item'); }
      if (it.tags.has('cursed') && it.noiseT <= 0) { it.noiseT = rand(5, 9); Sfx.play('giggle', 0.55, rand(0.9, 1.1)); this.makeNoise(30, 'curse'); G.retro.flash(0x400020, 0.25); }
    }
    this.landDip = moveTo(this.landDip, 0, dt * 0.6);
    const camT = (this.crouch ? 1.05 : 1.6) + Math.sin(this.bobT * 2) * 0.035 * clamp(hs / 4, 0, 1) - this.landDip + (this.swimming ? Math.sin(t * 1.8) * 0.04 : 0);
    this.camH = lerp(this.camH, camT, Math.min(1, dt * 14));
    this.roll = lerp(this.roll, (-mx * 1.6 + Math.sin(this.bobT) * 0.6 * clamp(hs / 4, 0, 1)) * DEG + (this.swimming ? Math.sin(t * 1.1) * 2 * DEG : 0), Math.min(1, dt * 6));
    this.fovKick = lerp(this.fovKick, this.sprinting ? 6 : 0, Math.min(1, dt * 4));
    this.cam.fov = 72 + this.fovKick + G.fovPunch; this.cam.updateProjectionMatrix();
    this.placeCamera(t);

    // flashlight (must be bought; battery drains)
    const own = G.run.own;
    if (inputOk && hit('KeyF')) {
      if (!own.flashlight) { G.hud.toast('손전등이 없다. 옥상 자판기에서 사라.'); Sfx.play('click', 0.3, 0.7); }
      else if (G.run.battery <= 0) { G.hud.toast('배터리가 다 됐다.'); Sfx.play('click', 0.4, 0.8); this.flashOn = false; }
      else { this.flashOn = !this.flashOn; Sfx.play('click', 0.5); }
    }
    if (this.flashOn && own.flashlight) { G.run.battery = Math.max(0, G.run.battery - dt * (100 / 200)); if (G.run.battery <= 0) { this.flashOn = false; G.hud.toast('손전등이 꺼졌다. 배터리 0%'); Sfx.play('click', 0.4, 0.6); } }
    const bat = G.run.battery, flick = bat < 15 ? (Math.random() < 0.08 ? 0.2 : 1) : 1;
    this.flash.intensity = this.flashOn && own.flashlight ? 24 * flick * (bat < 30 ? 0.6 + bat / 75 : 1) : 0;
    if (this.torch) this.torch.visible = !!own.flashlight && !this.held;

    // bag
    if (inputOk) {
      for (let i = 0; i < 6; i++) if (hit('Digit' + (i + 1)) && i < this.slots) this.slot = i;
      if (mouse.wheel < 0) this.slot = (this.slot + this.slots - 1) % this.slots; if (mouse.wheel > 0) this.slot = (this.slot + 1) % this.slots;
      if (hit('KeyG') && this.held) this.dropAt(this.slot, true);
      if (hit('KeyH')) this.useMedkit();
    }
    this.ensure();
    for (let i = this.slots; i < this.bag.length; i++) if (this.bag[i]) this.dropAt(i);
    this.bag.forEach((it, i) => { if (it) it.hold(this.hand, i === this.slot); });

    // swing (wrench / crowbar)
    const sw = this.swing; sw.cd -= dt;
    const tool = own.crowbar ? 'crowbar' : 'wrench';
    for (const [n, o] of Object.entries(this.tools)) o.visible = n === tool && !heavy;
    if (inputOk && mouse.clicked && sw.cd <= 0 && !heavy && !this.swimming) {
      sw.t = 0; sw.cd = own.crowbar ? 0.62 : 0.7; sw.hitDone = false; Sfx.play('whoosh', 0.55, rand(0.9, 1.1));
      this.makeNoise(4, 'swing');
    }
    if (sw.t >= 0) {
      sw.t += dt;
      if (!sw.hitDone && sw.t > 0.16) { sw.hitDone = true; G.game.melee(this.eyePos(), this.fwd(), own.crowbar ? 2 : 1); }
      if (sw.t > 0.55) sw.t = -1;
    }
    this.animateArms(hs, t);
    this.interact(inputOk, dt);
    this.hurtCd -= dt;
    G.hud.stats(this.stam, this.hp, this.maxHp, this.o2, own.flashlight ? G.run.battery : -1, this.noiseLvl, this.headUnder || this.o2 < 1);
    if (this.pos.y < -35) this.hurt(999, this.pos, true, 'fall');
  }
  useMedkit() {
    if (!G.run.own.medkit) { G.hud.toast('구급상자가 없다'); return; }
    if (this.hp >= this.maxHp) { G.hud.toast('다치지 않았다'); return; }
    G.run.own.medkit--; this.hp = Math.min(this.maxHp, this.hp + 60); Sfx.play('heal', 0.8); G.retro.flash(0x40ff80, 0.25); G.hud.toast('치료했다 (+60)  남은 구급상자 ' + G.run.own.medkit);
  }
  placeCamera(t) {
    G.shakeAmt = moveTo(G.shakeAmt, 0, 1 / 60 * 1.2);
    const sh = G.shakeAmt + (G.elevator.inside(this.pos) ? G.elevator.shake : 0);
    const k = t * 25;
    this.cam.position.set(this.pos.x, this.pos.y + this.camH, this.pos.z);
    const right = V(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    this.cam.position.addScaledVector(right, noise1(k) * sh * 0.06).add(V(0, noise1(k + 40) * sh * 0.06, 0));
    this.cam.rotation.set(this.pitch + noise1(k + 7) * sh * 2 * DEG + G.camKick, this.yaw + Math.PI, this.roll + noise1(k + 3) * sh * 2.5 * DEG, 'YXZ');
    G.camKick = moveTo(G.camKick || 0, 0, 1 / 60 * 0.5);
  }
  animateArms(hs, t) {
    const sw = Math.sin(this.bobT) * 6 * clamp(hs / 4, 0, 1) * DEG;
    const held = !!this.held, heavy = held && this.held.heavy;
    const q = (x, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
    // swing curve: wind up (raise + back), strike (down + across), recover
    let sx = 0, sz = 0, sy = 0;
    const st = this.swing.t;
    if (st >= 0) {
      if (st < 0.1) { const k = st / 0.1; sx = -38 * k; sz = 14 * k; }
      else if (st < 0.24) { const k = (st - 0.1) / 0.14; sx = lerp(-38, 28, k * k); sz = lerp(14, -22, k); sy = lerp(0, 12, k); }
      else { const k = (st - 0.24) / 0.31; sx = lerp(28, 0, k); sz = lerp(-22, 0, k); sy = lerp(12, 0, k); }
    }
    const sw2 = this.swimming ? Math.sin(t * 3) * 20 * DEG : 0;
    if (this.armR) this.armR.quaternion.copy(this.qR).multiply(q((sx + (heavy ? -10 : 0)) * DEG + sw + sw2, sy * DEG, sz * DEG));
    if (this.armL) this.armL.quaternion.copy(this.qL).multiply(q(((held ? -18 : 0) + (heavy ? -10 : 0)) * DEG - sw - sw2, 0, heavy ? -12 * DEG : 0));
    this.arms.position.set(0, -0.02 - (heavy ? 0.03 : 0), 0);
  }
  interact(inputOk, dt) {
    const ray = new THREE.Ray(this.cam.position.clone(), this.fwd());
    let best = null, bd = 2.4, bestItem = null; const tmp = new THREE.Vector3();
    for (const it of G.items.values()) {
      if (it.holder >= 0 || !it.obj.visible || it.hidden || it.obj.parent !== G.itemRoot) continue;
      const h = ray.intersectBox(it.box(), tmp); if (!h) continue;
      const d = h.distanceTo(ray.origin); if (d < bd && G.game.los(ray.origin, h.clone().addScaledVector(ray.direction, -0.15))) { bd = d; bestItem = it; best = null; }
    }
    for (const ia of G.interact) {
      const p = new THREE.Vector3(); ia.obj.getWorldPosition(p); if (ia.offset) p.add(ia.offset);
      ia.box.setFromCenterAndSize(p, ia.size);
      const h = ray.intersectBox(ia.box, tmp); if (!h) continue;
      const d = h.distanceTo(ray.origin); if (d < bd) { bd = d; best = ia; bestItem = null; }
    }
    let prompt = '', hold = -1, sub = '';
    if (bestItem) {
      const full = this.bagFull || (bestItem.heavy && this.hasHeavy);
      const tags = [...bestItem.tags].map(k => G.R.TagName[k]).filter(Boolean);
      if (bestItem.broken) tags.unshift('깨짐');
      prompt = full ? bestItem.label + '  (가방이 가득 찼다)' : '[E] ' + bestItem.label + '  $' + bestItem.shownValue;
      sub = ['무게 ' + '■'.repeat(bestItem.w) + (bestItem.heavy ? ' 양손' : ''), ...tags].join('  ·  ');
      if (!full && inputOk && hit('KeyE')) G.game.pickup(bestItem);
    } else if (best && best.canUse()) {
      prompt = best.prompt(); sub = best.sub ? best.sub() : '';
      const ht = best.holdTime || 0;
      if (ht > 0) {
        if (inputOk && keys.KeyE) { this.holdT += dt; if (best.onHold) best.onHold(this.holdT); if (this.holdT >= ht) { this.holdT = 0; best.use(); } } else this.holdT = 0;
        hold = this.holdT / ht;
      } else if (inputOk && hit('KeyE')) best.use();
    } else if (best) { prompt = best.prompt(); sub = best.sub ? best.sub() : ''; }
    if (!best || !(best.holdTime > 0)) this.holdT = 0;
    G.hud.prompt(prompt, hold, sub);
    const n = this.slots; const labels = []; let total = 0, unknown = 0;
    for (let i = 0; i < n; i++) { const b = this.bag[i]; labels.push(b ? b.label : ''); if (b) { if (b.tags.has('unknown')) unknown++; else total += b.value; } }
    const wt = this.weight;
    G.hud.slots(n, this.slot, labels, this.bag.some(Boolean) ? '들고 있는 가치 $' + total + (unknown ? ' + ?' : '') + '  ·  무게 ' + wt + (this.held ? '  ·  손: ' + this.held.label : '') : '');
  }
  addItem(it) {
    if (this.bag.includes(it)) return;
    this.ensure();
    if (!this.bag[this.slot]) this.bag[this.slot] = it;
    else { const fi = this.bag.indexOf(null); if (fi < 0 || fi >= this.slots) return; this.bag[fi] = it; }
    Sfx.play(it.heavy ? 'pickup_heavy' : 'pickup', 0.7);
  }
  removeItem(it) { const i = this.bag.indexOf(it); if (i >= 0) this.bag[i] = null; }
  dropAt(i, manual) {
    const it = this.bag[i]; if (!it) return;
    const f = V(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let dist = 0.7;
    const from = this.pos.clone().add(V(0, 0.8, 0));
    while (dist > 0 && !G.game.los(from, from.clone().addScaledVector(f, dist + 0.2))) dist -= 0.1;
    const p = from.clone().addScaledVector(f, Math.max(0, dist)); p.y = this.pos.y + 0.6;
    G.game.drop(it, G.game.groundUnder(p), this.yaw + rand(-0.7, 0.7));
    Sfx.play('drop', 0.6);
    this.makeNoise(it.heavy ? 9 : 5, 'drop');
    if (manual && it.tags.has('fragile') && !this.crouch && Math.random() < 0.35) it.breakIt();
  }
  dropAll() {
    for (let i = this.bag.length - 1; i >= 0; i--) {
      const it = this.bag[i]; if (!it) continue;
      const p = this.pos.clone().add(V(rand(-0.5, 0.5), 0.5, rand(-0.5, 0.5)));
      G.game.drop(it, G.game.groundUnder(p), rand(0, 6.28));
    }
  }
  hurt(amount, from, ignoreCd, kind) {
    if (this.dead || (!ignoreCd && this.hurtCd > 0)) return;
    this.hurtCd = 0.5; this.hp -= amount;
    const away = this.pos.clone().sub(from); away.y = 0;
    if (away.lengthSq() > 0.01 && kind !== 'drown' && kind !== 'fall') { this.vel.addScaledVector(away.normalize(), Math.min(10, amount * 0.14)); if (!this.swimming) { this.vel.y = 2.5; this.grounded = false; } }
    G.shake(kind === 'shot' ? 1.6 : 0.8); G.camKick = (kind === 'shot' ? 0.12 : 0.05);
    G.retro.damage = 1; G.retro.flash(0x990000, kind === 'shot' ? 0.8 : 0.5);
    Sfx.play('hurt', 0.9, rand(0.9, 1.1));
    if (this.held && this.held.tags.has('fragile') && Math.random() < 0.6) this.held.breakIt();
    if (this.hp <= 0) this.die(kind);
  }
  die(kind) {
    if (this.dead) return;
    this.dead = true; this.hp = 0; this.deadT = 0;
    this.dropAll(); this.flash.intensity = 0;
    Sfx.play('death', 1);
    G.hud.center({ shot: '사살됨', drown: '익사', fall: '추락사' }[kind] || '사망', 3, '#e62619');
    G.game.localDied(kind);
  }
  deadUpdate(dt, t) {
    this.deadT += dt;
    const k = clamp(this.deadT / 0.8, 0, 1);
    this.camH = lerp(this.camH, 0.25, k);
    this.vel.y -= G.game.gravity() * dt * (this.swimming ? 0.1 : 1); this.vel.x *= 0.9; this.vel.z *= 0.9;
    this.pos.addScaledVector(this.vel, dt); G.world.pushOut(this.pos, R0, this.pos.y, this.pos.y + 1, 0.3, this.vel);
    const gr = G.world.groundAt(this.pos.x, this.pos.z, 0.2, this.pos.y + 0.3, -60); if (this.pos.y < gr) { this.pos.y = gr; this.vel.y = 0; }
    this.cam.position.set(this.pos.x, this.pos.y + this.camH, this.pos.z);
    this.cam.rotation.set(lerp(this.pitch, -10 * DEG, k), this.yaw + Math.PI, lerp(this.roll, 80 * DEG, k), 'YXZ');
    G.retro.staticAmt = clamp((this.deadT - 1.5) * 0.15, 0, 1) * 0.35;
    G.hud.prompt(this.deadT > 3 ? '엘리베이터가 옥상에 돌아가면 다시 살아난다' : '', -1);
    G.hud.stats(0, 0, this.maxHp, 1, -1, 0, false);
    this.arms.visible = false;
  }
  revive(p, yaw) {
    this.dead = false; this.hp = this.maxHp; this.stam = 1; this.o2 = 1; this.deadT = 0; this.camH = 1.6; this.roll = 0;
    this.teleport(p, yaw); G.retro.staticAmt = 0; this.arms.visible = true;
  }
}
