// First-person controller (port of Player.cs) with AABB collision against G.boxes.
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, find, rand, clamp, moveTo, lerp, DEG } from './assets.js';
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
    this.hp = 100; this.stam = 1; this.dead = false; this.crouch = false; this.sprinting = false; this.flashOn = true; this.frozen = false;
    this.grounded = true; this.height = 1.75; this.camH = 1.6;
    this.bobT = 0; this.landDip = 0; this.stamWait = 0; this.shoveCd = 0; this.shoveAnim = 0; this.hurtCd = 0; this.deadT = 0; this.holdT = 0; this.stepT = 0; this.fovKick = 0;
    this.slot = 0; this.bag = [];
    this.sens = 1.2;
    // viewmodel + flashlight hang off the camera
    this.arms = spawn('CrewArms', camera); this.arms.rotation.y = Math.PI; this.arms.position.set(0, -0.02, 0);
    this.arms.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    this.armL = find(this.arms, 'FPArmL'); this.armR = find(this.arms, 'FPArmR');
    if (this.armL) this.qL = this.armL.quaternion.clone(); if (this.armR) this.qR = this.armR.quaternion.clone();
    this.hand = find(this.arms, 'FPArmRHand') || this.arms;
    this.flash = new THREE.SpotLight(0xfff0d1, 22, 20, 34 * DEG, 0.75, 1.4);
    this.flash.position.set(0.18, -0.15, -0.1); this.flash.target.position.set(0.1, -0.4, -6);
    this.flash.castShadow = true; this.flash.shadow.mapSize.set(G.touch ? 256 : 512, G.touch ? 256 : 512); this.flash.shadow.camera.near = 0.2; this.flash.shadow.bias = -0.002;
    camera.add(this.flash); camera.add(this.flash.target);
  }
  get slots() { return 4 + G.run.up[1]; }
  get maxHp() { return 100 + 25 * G.run.up[3]; }
  get held() { return this.bag[this.slot] || null; }
  get hasHeavy() { return this.bag.some(b => b && b.heavy); }
  get bagFull() { this.ensure(); for (let i = 0; i < this.slots; i++) if (!this.bag[i]) return false; return true; }
  ensure() { while (this.bag.length < this.slots) this.bag.push(null); }
  eyePos() { return this.pos.clone().add(V(0, this.camH, 0)); }
  fwd() { const f = new THREE.Vector3(0, 0, -1); return f.applyQuaternion(this.cam.quaternion); }
  teleport(p, yaw) { this.pos.copy(p); this.yaw = yaw; this.pitch = 0; this.vel.set(0, 0, 0); }
  resetForRun() { this.dead = false; this.hp = this.maxHp; this.stam = 1; this.deadT = 0; this.bag = []; this.slot = 0; this.frozen = false; this.vel.set(0, 0, 0); G.retro.staticAmt = 0; }

  // ---------------------------------------------------------------- collision
  collide() {
    const boxes = G.boxes.concat(G.elevator.doorBoxes());
    const feet = this.pos.y, head = feet + this.height;
    for (let it = 0; it < 3; it++) {
      for (const b of boxes) {
        if (b.max.y <= feet + 0.45 || b.min.y >= head) continue;
        const cx = clamp(this.pos.x, b.min.x, b.max.x), cz = clamp(this.pos.z, b.min.z, b.max.z);
        let dx = this.pos.x - cx, dz = this.pos.z - cz; const d2 = dx * dx + dz * dz;
        if (d2 >= R0 * R0) continue;
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = R0 - d; this.pos.x += dx / d * push; this.pos.z += dz / d * push; const n = V(dx / d, 0, dz / d); const vn = this.vel.dot(n); if (vn < 0) this.vel.addScaledVector(n, -vn); }
        else { // centre inside the box: push out along the shallowest side
          const opts = [[b.min.x - R0 - this.pos.x, 0], [b.max.x + R0 - this.pos.x, 0], [0, b.min.z - R0 - this.pos.z], [0, b.max.z + R0 - this.pos.z]];
          opts.sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]));
          this.pos.x += opts[0][0]; this.pos.z += opts[0][1];
        }
      }
    }
  }
  groundAt(maxStep) {
    let g = G.level ? G.level.groundAt(this.pos) : -60;
    const r = R0 * 0.6, feet = this.pos.y;
    for (const b of G.boxes) {
      if (b.max.y > feet + maxStep) continue;
      if (this.pos.x + r < b.min.x || this.pos.x - r > b.max.x || this.pos.z + r < b.min.z || this.pos.z - r > b.max.z) continue;
      if (b.max.y > g) g = b.max.y;
    }
    return g;
  }
  ceilingAt() {
    let c = 1e9; const feet = this.pos.y, r = R0 * 0.6;
    for (const b of G.boxes) {
      if (b.min.y < feet + 0.5) continue;
      if (this.pos.x + r < b.min.x || this.pos.x - r > b.max.x || this.pos.z + r < b.min.z || this.pos.z - r > b.max.z) continue;
      if (b.min.y < c) c = b.min.y;
    }
    return c;
  }

  // ---------------------------------------------------------------- update
  update(dt, t) {
    const inputOk = G.game.inputAllowed() && !this.frozen;
    if (this.dead) { this.deadUpdate(dt, t); return; }
    if (inputOk) { this.yaw -= mouse.dx * this.sens * 0.0022 * 1.0; this.pitch = clamp(this.pitch - mouse.dy * this.sens * 0.0022, -85 * DEG, 85 * DEG); }
    let mx = 0, my = 0;
    if (inputOk) { if (keys.KeyW) my += 1; if (keys.KeyS) my -= 1; if (keys.KeyD) mx += 1; if (keys.KeyA) mx -= 1; mx += stick.x; my += stick.y; }
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    this.crouch = inputOk && (keys.ControlLeft || keys.KeyC);
    const heavy = this.hasHeavy;
    const wantSprint = inputOk && keys.ShiftLeft && my > 0.1 && !this.crouch && !heavy;
    if (wantSprint && this.stam > 0.02) { this.sprinting = true; this.stam -= dt * 0.2; this.stamWait = 1; }
    else { this.sprinting = false; if (this.stamWait > 0) this.stamWait -= dt; else this.stam = Math.min(1, this.stam + dt * 0.16); }
    let speed = 3.3 * (1 + 0.1 * G.run.up[2]);
    if (this.sprinting) speed *= 1.75; if (this.crouch) speed *= 0.5; if (heavy) speed *= 0.72;
    if (G.game.inWater(this.pos)) speed *= 0.55;
    const f = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = V(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const wish = f.multiplyScalar(my).add(r.multiplyScalar(mx)).multiplyScalar(speed);
    const accel = (this.grounded ? 14 : 3) * dt * Math.max(1, speed);
    this.vel.x = moveTo(this.vel.x, wish.x, accel); this.vel.z = moveTo(this.vel.z, wish.z, accel);
    const g = G.game.gravity();
    if (this.grounded && inputOk && hit('Space') && this.stam > 0.08 && !this.crouch) {
      this.vel.y = Math.sqrt(2 * 1.1 * g) * (heavy ? 0.75 : 1); this.stam -= 0.08; this.grounded = false; Sfx.play('jump', 0.4);
    }
    // move
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    this.collide();
    const ground = this.groundAt(this.grounded ? 0.45 : 0.05);
    if (!this.grounded || this.vel.y > 0) this.vel.y -= g * dt;
    this.pos.y += this.vel.y * dt;
    const ceil = this.ceilingAt();
    if (this.vel.y > 0 && this.pos.y + this.height > ceil) { this.pos.y = ceil - this.height; this.vel.y = 0; }
    if (this.pos.y <= ground + 0.001) {
      if (!this.grounded || this.vel.y < 0) {
        const vy = this.vel.y;
        if (vy < -12) this.hurt((-vy - 12) * 6, this.pos.clone().add(V(0, -1, 0)), false);
        if (vy < -4) { this.landDip = Math.min(0.18, -vy * 0.015); Sfx.play('land', 0.6); }
      }
      this.pos.y = this.grounded ? lerp(this.pos.y, ground, Math.min(1, dt * 20)) : ground;
      if (Math.abs(this.pos.y - ground) < 0.02) this.pos.y = ground;
      this.vel.y = 0; this.grounded = true;
    } else if (this.pos.y > ground + 0.06) this.grounded = false;
    this.height = moveTo(this.height, this.crouch ? 1.15 : 1.75, dt * 4);

    const hs = Math.hypot(this.vel.x, this.vel.z);
    if (this.grounded && hs > 0.5) {
      this.bobT += dt * hs * 2.1; this.stepT -= dt * hs;
      if (this.stepT <= 0) { this.stepT = 1.6; Sfx.play('step' + (1 + Math.floor(rand(0, 3))), this.crouch ? 0.15 : (this.sprinting ? 0.55 : 0.35), rand(0.9, 1.1)); G.game.noise(this.pos, this.sprinting ? 12 : (this.crouch ? 2 : 6)); }
    }
    this.landDip = moveTo(this.landDip, 0, dt * 0.6);
    const camT = (this.crouch ? 1.05 : 1.6) + Math.sin(this.bobT * 2) * 0.035 * clamp(hs / 4, 0, 1) - this.landDip;
    this.camH = lerp(this.camH, camT, Math.min(1, dt * 14));
    this.roll = lerp(this.roll, (-mx * 1.6 + Math.sin(this.bobT) * 0.6 * clamp(hs / 4, 0, 1)) * DEG, Math.min(1, dt * 6));
    this.fovKick = lerp(this.fovKick, this.sprinting ? 6 : 0, Math.min(1, dt * 4));
    this.cam.fov = 72 + this.fovKick + G.fovPunch; this.cam.updateProjectionMatrix();
    this.placeCamera(t);

    if (inputOk && hit('KeyF')) { this.flashOn = !this.flashOn; Sfx.play('click', 0.5); }
    this.flash.intensity = this.flashOn ? 22 + 10 * G.run.up[0] : 0;
    this.flash.distance = 20 + 6 * G.run.up[0];

    if (inputOk) {
      for (let i = 0; i < 6; i++) if (hit('Digit' + (i + 1)) && i < this.slots) this.slot = i;
      if (mouse.wheel < 0) this.slot = (this.slot + this.slots - 1) % this.slots; if (mouse.wheel > 0) this.slot = (this.slot + 1) % this.slots;
      if (hit('KeyG') && this.held) this.dropAt(this.slot);
    }
    this.ensure();
    for (let i = this.slots; i < this.bag.length; i++) if (this.bag[i]) this.dropAt(i);
    this.bag.forEach((it, i) => { if (it) it.hold(this.hand, i === this.slot); });

    this.shoveCd -= dt; this.shoveAnim = moveTo(this.shoveAnim, 0, dt * 4);
    if (inputOk && mouse.clicked && this.shoveCd <= 0 && !this.held) {
      this.shoveCd = 0.7; this.shoveAnim = 1; Sfx.play('whoosh', 0.6);
      G.game.shove(this.eyePos(), this.fwd());
    }
    this.animateArms(hs);
    this.interact(inputOk, dt);
    this.hurtCd -= dt;
    G.hud.stats(this.stam, this.hp, this.maxHp);
    if (this.pos.y < -40) this.hurt(999, this.pos, true);
  }
  placeCamera(t) {
    G.shakeAmt = moveTo(G.shakeAmt, 0, 1 / 60 * 1.2);
    const sh = G.shakeAmt + (G.elevator.inside(this.pos) ? G.elevator.shake : 0);
    const k = t * 25;
    this.cam.position.set(this.pos.x, this.pos.y + this.camH, this.pos.z);
    const right = V(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    this.cam.position.addScaledVector(right, noise1(k) * sh * 0.06).add(V(0, noise1(k + 40) * sh * 0.06, 0));
    this.cam.rotation.set(this.pitch + noise1(k + 7) * sh * 2 * DEG, this.yaw + Math.PI, this.roll + noise1(k + 3) * sh * 2.5 * DEG, 'YXZ');
  }
  animateArms(hs) {
    const sw = Math.sin(this.bobT) * 6 * clamp(hs / 4, 0, 1) * DEG;
    const held = !!this.held, heavy = held && this.held.heavy;
    const q = (x, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, 0, z));
    if (this.armR) this.armR.quaternion.copy(this.qR).multiply(q((-this.shoveAnim * 35 + (held ? -10 : 0)) * DEG + sw));
    if (this.armL) this.armL.quaternion.copy(this.qL).multiply(q((-this.shoveAnim * 30 + (heavy ? -10 : 0)) * DEG - sw, heavy ? -12 * DEG : 0));
    this.arms.position.set(0, -0.02 - (heavy ? 0.03 : 0), -this.shoveAnim * 0.12);
  }
  interact(inputOk, dt) {
    const ray = new THREE.Ray(this.cam.position.clone(), this.fwd());
    let best = null, bd = 2.4, bestItem = null; const tmp = new THREE.Vector3();
    for (const it of G.items.values()) {
      if (it.holder >= 0 || !it.obj.visible || it.obj.parent !== G.itemRoot) continue;
      const h = ray.intersectBox(it.box(), tmp); if (!h) continue;
      const d = h.distanceTo(ray.origin); if (d < bd && G.game.los(ray.origin, h.clone().addScaledVector(ray.direction, -0.15))) { bd = d; bestItem = it; best = null; }
    }
    for (const ia of G.interact) {
      const p = new THREE.Vector3(); ia.obj.getWorldPosition(p); if (ia.offset) p.add(ia.offset);
      ia.box.setFromCenterAndSize(p, ia.size);
      const h = ray.intersectBox(ia.box, tmp); if (!h) continue;
      const d = h.distanceTo(ray.origin); if (d < bd) { bd = d; best = ia; bestItem = null; }
    }
    let prompt = '', hold = -1;
    if (bestItem) {
      const full = this.bagFull || (bestItem.heavy && this.hasHeavy);
      prompt = full ? bestItem.label + '  (가방이 가득 찼다)' : '[E] ' + bestItem.label + '  $' + bestItem.value + (bestItem.heavy ? '  · 무거움' : '');
      if (!full && inputOk && hit('KeyE')) G.game.pickup(bestItem);
    } else if (best && best.canUse()) {
      prompt = best.prompt();
      const ht = best.holdTime || 0;
      if (ht > 0) {
        if (inputOk && keys.KeyE) { this.holdT += dt; if (this.holdT >= ht) { this.holdT = 0; best.use(); } } else this.holdT = 0;
        hold = this.holdT / ht;
      } else if (inputOk && hit('KeyE')) best.use();
    } else if (best) prompt = best.prompt();
    if (!best || !(best.holdTime > 0)) this.holdT = 0;
    G.hud.prompt(prompt, hold);
    const n = this.slots; const labels = []; let total = 0;
    for (let i = 0; i < n; i++) { const b = this.bag[i]; labels.push(b ? b.label : ''); if (b) total += b.value; }
    G.hud.slots(n, this.slot, labels, this.bag.some(Boolean) ? '들고 있는 가치 $' + total + (this.held ? '  ·  손: ' + this.held.label : '') : '');
  }
  addItem(it) {
    if (this.bag.includes(it)) return;
    this.ensure();
    if (!this.bag[this.slot]) this.bag[this.slot] = it;
    else { const fi = this.bag.indexOf(null); if (fi < 0 || fi >= this.slots) return; this.bag[fi] = it; }
    Sfx.play(it.heavy ? 'pickup_heavy' : 'pickup', 0.7);
  }
  removeItem(it) { const i = this.bag.indexOf(it); if (i >= 0) this.bag[i] = null; }
  dropAt(i) {
    const it = this.bag[i]; if (!it) return;
    const f = V(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let dist = 0.7;
    const from = this.pos.clone().add(V(0, 0.8, 0));
    while (dist > 0 && !G.game.los(from, from.clone().addScaledVector(f, dist + 0.2))) dist -= 0.1;
    const p = from.clone().addScaledVector(f, Math.max(0, dist)); p.y = this.pos.y + 0.6;
    G.game.drop(it, G.game.groundUnder(p), this.yaw + rand(-0.7, 0.7));
    Sfx.play('drop', 0.6);
  }
  dropAll() {
    for (let i = this.bag.length - 1; i >= 0; i--) {
      const it = this.bag[i]; if (!it) continue;
      const p = this.pos.clone().add(V(rand(-0.5, 0.5), 0.5, rand(-0.5, 0.5)));
      G.game.drop(it, G.game.groundUnder(p), rand(0, 6.28));
    }
  }
  hurt(amount, from, ignoreCd) {
    if (this.dead || (!ignoreCd && this.hurtCd > 0)) return;
    this.hurtCd = 0.5; this.hp -= amount;
    const away = this.pos.clone().sub(from); away.y = 0;
    if (away.lengthSq() > 0.01) { this.vel.addScaledVector(away.normalize(), Math.min(9, amount * 0.15)); this.vel.y = 2.5; this.grounded = false; }
    G.shake(0.8);
    G.retro.damage = 1; G.retro.flash(0x990000, 0.5);
    Sfx.play('hurt', 0.9, rand(0.9, 1.1));
    if (this.hp <= 0) this.die();
  }
  die() {
    if (this.dead) return;
    this.dead = true; this.hp = 0; this.deadT = 0;
    this.dropAll(); this.flash.intensity = 0;
    Sfx.play('death', 1);
    G.hud.center('사망', 3, '#e62619');
    G.game.localDied();
  }
  deadUpdate(dt, t) {
    this.deadT += dt;
    const k = clamp(this.deadT / 0.8, 0, 1);
    this.camH = lerp(this.camH, 0.25, k);
    this.vel.y -= G.game.gravity() * dt; this.vel.x *= 0.9; this.vel.z *= 0.9;
    this.pos.addScaledVector(this.vel, dt); this.collide();
    const gr = this.groundAt(0.3); if (this.pos.y < gr) { this.pos.y = gr; this.vel.y = 0; }
    this.cam.position.set(this.pos.x, this.pos.y + this.camH, this.pos.z);
    this.cam.rotation.set(lerp(this.pitch, -10 * DEG, k), this.yaw + Math.PI, lerp(this.roll, 80 * DEG, k), 'YXZ');
    G.retro.staticAmt = clamp((this.deadT - 1.5) * 0.15, 0, 1) * 0.35;
    G.hud.prompt(this.deadT > 3 ? '엘리베이터가 옥상에 돌아가면 다시 살아난다' : '', -1);
    G.hud.stats(0, 0, this.maxHp);
    this.arms.visible = false;
  }
  revive(p, yaw) {
    this.dead = false; this.hp = this.maxHp; this.stam = 1; this.deadT = 0; this.camH = 1.6; this.roll = 0;
    this.teleport(p, yaw); G.retro.staticAmt = 0; this.arms.visible = true;
  }
}
