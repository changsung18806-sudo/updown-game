// Elevator, roof casino (slot machine, manager, vending) - ports of Elevator.cs, SlotMachine.cs, ManagerNpc.cs, Vending.cs
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, find, instanced, setEmission, textScreen, boxesOf, rand, clamp, moveTo, lerp, DEG, A } from './assets.js';
import { Sfx } from './audio.js';
import * as R from './rules.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const wpos = o => { const v = new THREE.Vector3(); o.getWorldPosition(v); return v; };

/** interactable: {pos(): Vector3, size, prompt(), hold, canUse(), use(), obj} ; box recomputed each frame from obj */
export function addInteract(obj, size, def) {
  const it = Object.assign({ obj, size: size.clone ? size : V(size, size, size), hold: 0, canUse: () => true }, def);
  it.box = new THREE.Box3();
  G.interact.push(it);
  return it;
}
export function removeInteractsUnder(root) {
  G.interact = G.interact.filter(i => { let o = i.obj; while (o) { if (o === root) return false; o = o.parent; } return true; });
}

// ------------------------------------------------------------------ elevator
export class Elevator {
  constructor(scene) {
    this.root = spawn('Elevator', scene);
    const f = n => find(this.root, n);
    this.doorL = f('DoorL'); this.doorR = f('DoorR'); this.needle = f('Needle'); this.button = f('Button');
    this.dl = this.doorL.position.clone(); this.dr = this.doorR.position.clone(); this.btnRest = this.button.position.clone();
    this.needleRest = this.needle.quaternion.clone();
    this.doorOpen = 0; this.doorTarget = 0; this.needleFloor = 0; this.needleShown = 0; this.needleVel = 0;
    this.flicker = 0; this.shake = 0; this.streakOn = false; this.streakY = 0; this.streakDir = -1; this.btnPress = 0; this.lampBlink = false; this.screen = '';
    // fluorescent tube light (shadow-less point; the flashlight carries shadows)
    const la = f('LightAnchor');
    this.tube = new THREE.PointLight(0xdbeaff, 6, 9, 1.4); this.tube.position.copy(wpos(la)).add(V(0, -0.3, 0)); scene.add(this.tube);
    this.tubeMat = instanced(this.root, 'Elev_Tube')[0];
    this.outerMat = instanced(this.root, 'Elev_OuterLamp')[0];
    this.streak = new THREE.PointLight(0xffbf73, 0, 4.5, 1.5); this.streak.position.set(0, 1.4, 2.1); scene.add(this.streak);
    // CRT text on the button panel (panel on +X wall, faces -X into the cabin)
    const sa = f('ScreenAnchor');
    this.crt = textScreen(150, 90, { size: 11, scan: true });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.18), new THREE.MeshBasicMaterial({ map: this.crt.tex, toneMapped: false }));
    pl.position.copy(wpos(sa)).add(V(-0.012, 0, 0)); pl.rotation.y = -Math.PI / 2; scene.add(pl); this.crtMesh = pl;
    pl.material.color.setScalar(1.6);
    this.spawns = [0, 1, 2, 3].map(i => wpos(f('Spawn' + i)));
    // static colliders (not doors / floor decals)
    this.root.updateMatrixWorld(true);
    this.boxes = boxesOf(this.root, m => {
      let o = m; while (o) { if (o === this.doorL || o === this.doorR) return true; o = o.parent; }
      const b = new THREE.Box3().setFromObject(m); return (b.max.y - b.min.y) < 0.08 && b.max.y < 0.1; // flat decals
    });
    this.doorMeshes = [this.doorL, this.doorR];
    addInteract(this.button, V(0.3, 0.3, 0.3), {
      hold: 0, get holdTime() { return G.phase === 'floor' ? 1.2 : 0; },
      canUse: () => !G.riding && G.phase !== 'end',
      prompt: () => {
        if (G.riding) return '운행 중';
        if (G.phase === 'roof') return G.run.spun ? '[E] 출발 — ' + R.ThemeNames[G.run.theme] : '목적지가 없다 (슬롯머신 레버부터)';
        return '[E 길게] 옥상으로 출발 (밖에 있는 물건은 두고 간다)';
      },
      use: () => G.game.pressButton(),
    });
    this.hum = Sfx.loop('hum', 0.08, this.crtMesh, 14);
  }
  spawnPoint(i) { return this.spawns[i % 4].clone(); }
  inside(p) { return p.x > -1.55 && p.x < 1.55 && p.z > -1.42 && p.z < 1.35 && p.y > -0.6 && p.y < 3.2; }
  get doorsClosed() { return this.doorOpen < 0.02; }
  pressButton() { this.btnPress = 1; Sfx.at('button', wpos(this.button), 0.9); }
  setDoors(open) {
    if (open === this.doorTarget > 0.5) return;
    this.doorTarget = open ? 1 : 0;
    Sfx.at(open ? 'door_open' : 'door_close', V(0, 1.4, 1.3), 1);
  }
  doorBoxes() {
    if (this.doorOpen > 0.9) return [];
    return this.doorMeshes.map(d => new THREE.Box3().setFromObject(d));
  }
  update(dt, t) {
    const prev = this.doorOpen;
    this.doorOpen = moveTo(this.doorOpen, this.doorTarget, dt / 1.15);
    const e = this.doorOpen * this.doorOpen * (3 - 2 * this.doorOpen);
    const jud = this.doorOpen !== prev ? Math.sin(t * 60) * 0.004 : 0;
    this.doorL.position.x = this.dl.x + Math.sign(this.dl.x) * (0.86 * e + jud);
    this.doorR.position.x = this.dr.x + Math.sign(this.dr.x) * (0.86 * e + jud);
    if (prev > 0.01 && this.doorOpen <= 0.01) { Sfx.at('clunk', V(0, 1.2, 1.3), 0.9); this.shake = Math.max(this.shake, 0.25); }
    const acc = (this.needleFloor - this.needleShown) * 40 - this.needleVel * 7;
    this.needleVel += acc * dt; this.needleShown += this.needleVel * dt;
    let ang = 90 - 180 * (this.needleShown + 0.5) / 10;
    ang += Math.sin(t * 37) * this.shake * 3;
    this.needle.quaternion.copy(this.needleRest).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -ang * DEG));
    this.btnPress = moveTo(this.btnPress, 0, dt * 3);
    this.button.position.copy(this.btnRest); this.button.position.x += 0.025 * this.btnPress;
    let fl = 1;
    if (this.flicker > 0) {
      this.flicker -= dt;
      fl = Math.random() < 0.35 ? rand(0.05, 0.4) : 1;
      if (Math.random() < 0.08) Sfx.at('buzz', this.tube.position, 0.25, rand(0.9, 1.1));
    } else if (Math.random() < 0.0015) this.flicker = rand(0.08, 0.35);
    this.tube.intensity = 6 * fl;
    if (this.tubeMat) setEmission(this.tubeMat, 0.9, 0.94, 1, 5 * fl);
    if (this.streakOn) {
      this.streakY += dt * 9 * this.streakDir;
      if (this.streakY < -4) this.streakY = 4; if (this.streakY > 4) this.streakY = -4;
      this.streak.position.set(0, 1.4 + this.streakY, 2.1);
      this.streak.intensity = lerp(this.streak.intensity, 6 * clamp(1 - Math.abs(this.streakY) / 3.5, 0, 1), Math.min(1, dt * 12));
    } else this.streak.intensity = moveTo(this.streak.intensity, 0, dt * 8);
    if (this.outerMat) setEmission(this.outerMat, 1, 0.32, 0.06, this.lampBlink ? (t % 0.6 < 0.3 ? 4 : 0.2) : 3);
    this.crt.set(this.screen);
    this.shake = moveTo(this.shake, 0, dt * 0.6);
    this.hum.setVol(moveTo(this.hum.vol, this.streakOn ? 0.55 : 0.08, dt));
  }
}

// ------------------------------------------------------------------ slot machine
export class SlotMachine {
  constructor(parent, pos, rotY) {
    this.root = spawn('SlotMachine', parent); this.root.position.copy(pos); this.root.rotation.y = rotY;
    this.root.updateMatrixWorld(true);
    const f = n => find(this.root, n);
    this.reels = [0, 1, 2].map(i => { const t = f('Reel' + i); return { t, rest: t.quaternion.clone(), angle: 45 * Math.floor(rand(0, 8)), speed: 0, from: 0, to: 0, st: 0, state: 0 }; });
    this.lever = f('Lever'); this.leverRest = this.lever.quaternion.clone(); this.leverT = 0;
    this.bulbs = [];
    this.root.traverse(o => { if (o.isMesh && /^Bulb/.test(o.name)) { o.material = o.material.clone(); this.bulbs.push(o.material); } });
    this.payline = instanced(this.root, 'Slot_PayLine')[0];
    this.spinning = false; this.bulbMode = 0; this.tickerText = '';
    this.chips = [[], [], [], []];
    this.chipAnchors = [0, 1, 2, 3].map(i => f('ChipAnchor' + i));
    this.chipMats = [0, 1, 2, 3].map(i => { let m = null; this.root.traverse(o => { if (o.isMesh && o.material && o.material.name === 'Slot_Bet' + i) m = o.material; }); return m || new THREE.MeshStandardMaterial({ color: 0xcc3333 }); });
    // ticker text plane in front of the screen anchor
    const sa = f('ScreenAnchor');
    this.ticker = textScreen(480, 56, { size: 22, fg: '#ff5a33', bg: '#140604', align: 'center', vcenter: true });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.112), new THREE.MeshBasicMaterial({ map: this.ticker.tex, toneMapped: false }));
    const lp = this.root.worldToLocal(wpos(sa)); pl.position.copy(lp).add(V(0, 0, 0.03)); this.root.add(pl);
    pl.material.color.setScalar(2.2);
    this.top = new THREE.PointLight(0xff9959, 3, 6, 1.4); this.top.position.set(0, 2.2, 0.9); this.root.add(this.top);
    this.spinLoop = Sfx.loop('reel_spin', 0, this.root, 15);
    this.boxes = boxesOf(this.root);
    addInteract(this.lever, V(0.4, 1.0, 0.4), { prompt: () => G.game.leverPrompt(), canUse: () => G.game.canPullLever(), use: () => G.game.pullLever(), offset: V(0, 0.35, 0) });
    for (let i = 0; i < 4; i++) {
      const b = f('BetBtn' + i); if (!b) continue;
      addInteract(b, V(0.26, 0.18, 0.22), { prompt: () => G.game.betPrompt(i), canUse: () => G.game.canBet(), use: () => G.game.bet(i) });
    }
  }
  spin(res, onDone) {
    this.spinning = true; this.leverT = 1;
    const T = [];
    const at = (s, fn) => T.push([s, fn]);
    Sfx.at('lever', this.root.position.clone().add(V(0, 1.2, 0)), 1);
    this.seq = { t: 0, res, stage: 0, onDone };
  }
  flashBulbs(t) { this.bulbMode = Math.max(this.bulbMode, t); }
  showChips(bets, chip) {
    for (let i = 0; i < 4; i++) {
      const want = chip > 0 ? Math.min(10, Math.floor(bets[i] / Math.max(1, chip))) : 0;
      const a = this.chipAnchors[i]; if (!a) continue;
      while (this.chips[i].length < want) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 10), this.chipMats[i]);
        c.position.set(rand(-0.01, 0.01), 0.01 + this.chips[i].length * 0.014, rand(-0.01, 0.01));
        a.add(c); this.chips[i].push(c); Sfx.at('chip', wpos(a), 0.7);
      }
      while (this.chips[i].length > want) a.remove(this.chips[i].pop());
    }
  }
  update(dt, t) {
    // spin sequencing (mirrors SpinCo)
    const s = this.seq;
    if (s) {
      s.t += dt;
      if (s.stage === 0 && s.t > 0.35) { s.stage = 1; G.fovPunch = 8; G.shake(0.35); for (const r of this.reels) { r.state = 1; r.speed = 0; } this.spinLoop.setVol(0.8); s.t = 0; }
      else if (s.stage === 1) { for (const r of this.reels) r.speed = Math.min(1100, r.speed + 2200 * dt); if (s.t > 1.4) { s.stage = 2; s.i = 0; s.t = 0; this._stop(0); } }
      else if (s.stage === 2) {
        const r = this.reels[s.i];
        const dur = s.i === 2 ? 1.6 : 0.9;
        r.st += dt / dur;
        if (r.st >= 1 && r.state === 2) {
          r.state = 0; r.angle = r.to % 360;
          Sfx.at('reel_stop', this.root.position.clone().add(V(0, 1.4, 0)), 1, 1 - s.i * 0.08);
          G.shake(0.25 + s.i * 0.1); this.flashBulbs(0.5); s.wait = s.i === 1 ? 0.6 : 0.35;
        }
        if (r.state === 0) { s.wait -= dt; if (s.wait <= 0) { s.i++; if (s.i < 3) this._stop(s.i); else { s.stage = 3; } } }
      } else if (s.stage === 3) {
        this.spinLoop.setVol(0);
        const mult = R.Reel2[s.res[2]];
        this.flashBulbs(mult >= 2 ? 4 : 1.5);
        Sfx.play(mult >= 3 ? 'jackpot' : 'ding_win', mult >= 3 ? 1 : 0.8);
        this.spinning = false; this.seq = null; s.onDone && s.onDone();
      }
    }
    for (const r of this.reels) {
      if (r.state === 1) r.angle += r.speed * dt;
      else if (r.state === 2) {
        const k = clamp(r.st, 0, 1); const c1 = 1.4, c3 = c1 + 1;
        const e = 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
        r.angle = lerp(r.from, r.to, e);
      }
      r.t.quaternion.copy(r.rest).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), r.angle * DEG));
    }
    this.leverT = moveTo(this.leverT, 0, dt * 1.6);
    this.lever.quaternion.copy(this.leverRest).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.sin(clamp(this.leverT, 0, 1) * Math.PI) * 65 * DEG));
    this.bulbMode = Math.max(0, this.bulbMode - dt);
    this.bulbs.forEach((m, i) => {
      let on;
      if (this.bulbMode > 0) on = (t * 10) % 2 < 1;
      else if (this.spinning) on = (Math.floor(t * 14) + i) % 3 === 0;
      else on = (Math.floor(t * 4) + i) % 4 !== 0;
      setEmission(m, 1, 0.85, 0.55, on ? 3.5 : 0.15);
    });
    if (this.payline) setEmission(this.payline, 1, 0.15, 0.05, this.bulbMode > 0 ? (t % 0.2 < 0.1 ? 6 : 1) : 2.5);
    this.top.intensity = this.bulbMode > 0 ? 6 + 2 * Math.sin(t * 30) : 3;
    this.ticker.set(this.tickerText);
  }
  _stop(i) {
    const r = this.reels[i], res = this.seq.res[i];
    const cur = r.angle;
    const target = Math.ceil((cur + 540 - res * 45) / 360) * 360 + res * 45;
    r.from = cur; r.to = target; r.st = 0; r.state = 2;
    if (i === 2) { Sfx.play('drumroll', 0.7); G.manager && G.manager.face('shock', 1.5); }
  }
}

// ------------------------------------------------------------------ manager (CRT TV head host)
export class Manager {
  constructor(parent, pos, rotY) {
    this.root = spawn('Manager', parent); this.root.position.copy(pos); this.root.rotation.y = rotY;
    const f = n => find(this.root, n);
    this.head = f('Head'); this.armL = f('ArmL'); this.armR = f('ArmR'); this.body = f('Body');
    this.q = {}; for (const k of ['head', 'armL', 'armR', 'body']) if (this[k]) this.q[k] = this[k].quaternion.clone();
    this.faceMesh = null; this.root.traverse(o => { if (o.isMesh && o.material && /^Face_/.test(o.material.name)) this.faceMesh = o; });
    if (!this.faceMesh) { const fo = f('Face'); if (fo) fo.traverse(o => { if (o.isMesh) this.faceMesh = o; }); }
    if (this.faceMesh) { this.faceMesh.material = this.faceMesh.material.clone(); }
    this.faceT = 0; this.gesture = 0;
    this.glow = new THREE.PointLight(0x73ff99, 2, 3, 1.5);
    this.root.updateMatrixWorld(true);
    const hp = this.head ? wpos(this.head) : pos.clone().add(V(0, 2, 0));
    this.glow.position.copy(this.root.worldToLocal(hp)).add(V(0, 0, 0.45)); this.root.add(this.glow);
    this.boxes = boxesOf(this.root);
    this.face('idle', 0);
  }
  face(f, dur) {
    this.faceT = dur;
    const tex = A.tex['Face_' + f];
    if (this.faceMesh && tex) { const m = this.faceMesh.material; m.map = tex; m.emissiveMap = tex; m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 1.4; m.needsUpdate = true; }
    this.glow.color.set(f === 'angry' ? 0xff4d33 : 0x73ff99);
  }
  update(dt, t, target) {
    if (this.faceT > 0) { this.faceT -= dt; if (this.faceT <= 0) this.face('idle', 0); }
    this.glow.intensity = 2 + Math.sin(t * 50) * 0.15 + (Math.random() < 0.01 ? -1.5 : 0);
    if (this.head && target) {
      const hp = wpos(this.head);
      const d = this.root.worldToLocal(target.clone().add(V(0, 1.5, 0))).sub(this.root.worldToLocal(hp.clone()));
      const yawT = clamp(Math.atan2(d.x, d.z), -1.2, 1.2), pitchT = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.5, 0.5);
      const want = this.q.head.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitchT, yawT, Math.sin(t * 0.7) * 0.07, 'YXZ')));
      this.head.quaternion.slerp(want, Math.min(1, dt * 3));
    }
    this.gesture = moveTo(this.gesture, 0, dt * 0.8);
    const gs = Math.sin(this.gesture * Math.PI);
    if (this.armR) this.armR.quaternion.copy(this.q.armR).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-gs * 110 * DEG, 0, -gs * 20 * DEG)));
    if (this.armL) this.armL.quaternion.copy(this.q.armL).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(t * 0.9) * 3 * DEG, 0, 0)));
    if (this.body) this.body.quaternion.copy(this.q.body).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(t * 0.6) * 2 * DEG, 0, Math.sin(t * 0.4) * 1.5 * DEG)));
  }
}

export function buildVending(parent, pos, rotY) {
  const root = spawn('Vending', parent); root.position.copy(pos); root.rotation.y = rotY;
  root.updateMatrixWorld(true);
  for (let i = 0; i < 6; i++) {
    const b = find(root, 'VBtn' + i); if (!b) continue;
    addInteract(b, V(0.1, 0.1, 0.1), { prompt: () => G.game.buyPrompt(i), use: () => G.game.buy(i) });
  }
  const l = new THREE.PointLight(0x80e6ff, 2.5, 5, 1.5); l.position.set(0, 1.3, 0.9); root.add(l);
  return { root, boxes: boxesOf(root) };
}
