// Elevator, roof casino (slot machine, manager, vending) - ports of Elevator.cs, SlotMachine.cs, ManagerNpc.cs, Vending.cs
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, spawnPart, find, instanced, setEmission, textScreen, boxesOf, rand, clamp, moveTo, lerp, DEG, A } from './assets.js';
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
    this.crt = textScreen(200, 120, { size: 12, scan: true });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.18), new THREE.MeshBasicMaterial({ map: this.crt.tex, toneMapped: false }));
    pl.position.copy(wpos(sa)).add(V(-0.012, 0, 0)); pl.rotation.y = -Math.PI / 2; scene.add(pl); this.crtMesh = pl;
    pl.material.color.setScalar(1.6);
    this.spawns = [0, 1, 2, 3].map(i => wpos(f('Spawn' + i)));
    // LED dot-matrix floor display above the doors (inside, facing the cabin) and outside
    this.led = ledPanel();
    const lm = new THREE.MeshBasicMaterial({ map: this.led.tex, toneMapped: false });
    const li = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), lm); li.position.set(0, 2.62, 1.26); li.rotation.y = Math.PI; scene.add(li);
    const lo = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.2), lm); lo.position.set(0, 2.95, 1.62); scene.add(lo);
    this.ledMeshes = [li, lo]; this.floorText = '1F'; lm.color.setScalar(1.8);
    li.scale.setScalar(1.25);
    // the baked wall notice read mirrored from inside: replace it with a canvas plate facing the cabin
    const sign = f('Sign');
    if (sign) {
      sign.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(sign), c = bb.getCenter(V(0, 0, 0)), sz = bb.getSize(V(0, 0, 0));
      sign.visible = false;
      const cv = document.createElement('canvas'); cv.width = 160; cv.height = 64; const g = cv.getContext('2d');
      g.fillStyle = '#e8e2cc'; g.fillRect(0, 0, 160, 64); g.strokeStyle = '#222'; g.lineWidth = 2; g.strokeRect(2, 2, 156, 60);
      g.fillStyle = '#c02818'; g.fillRect(2, 2, 156, 18);
      g.font = '12px Galmuri'; g.textAlign = 'center'; g.textBaseline = 'top';
      g.fillStyle = '#fff'; g.fillText('화물 승강기 · 정원 4명', 80, 5);
      g.fillStyle = '#1a1a1a'; g.fillText('운행 중 문에 기대지 마시오', 80, 26); g.fillText('UP&DOWN 승강기 정비반', 80, 43);
      const tx = new THREE.CanvasTexture(cv); tx.magFilter = tx.minFilter = THREE.NearestFilter; tx.generateMipmaps = false; tx.colorSpace = THREE.SRGBColorSpace;
      const wide = Math.max(sz.x, sz.z), alongX = sz.x > sz.z;
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide * 0.4), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8 }));
      pm.position.copy(c);
      if (alongX) { const s = c.z > 0 ? -1 : 1; pm.position.z += s * (sz.z / 2 + 0.004); pm.rotation.y = s > 0 ? 0 : Math.PI; }
      else { const s = c.x > 0 ? -1 : 1; pm.position.x += s * (sz.x / 2 + 0.004); pm.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; }
      scene.add(pm); this.signMesh = pm;
    }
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
        return '[E 길게] 1층 카지노로 출발 (밖에 있는 물건은 두고 간다)';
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
    this.led.set(this.floorText, this.streakOn ? this.streakDir : 0, t);
    this.shake = moveTo(this.shake, 0, dt * 0.6);
    this.hum.setVol(moveTo(this.hum.vol, this.streakOn ? 0.55 : 0.08, dt));
  }
}

// amber LED dot-matrix: 5x7 glyphs for R, B, digits, arrows
const GLYPH = { F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], 1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'], 2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'], 4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], 5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'], 7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'], 8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'], U: ['00100', '01110', '10101', '00100', '00100', '00100', '00100'], D: ['00100', '00100', '00100', '00100', '10101', '01110', '00100'] };
function ledPanel() {
  const W = 30, H = 12, S = 4, cv = document.createElement('canvas'); cv.width = W * S; cv.height = H * S;
  const ctx = cv.getContext('2d'); const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  let last = '';
  return { tex, set(text, dir, t) {
    const arrow = dir ? (dir > 0 ? 'D' : 'U') : '', blink = dir ? Math.floor(t * 3) % 2 : 1;
    const key = text + arrow + blink; if (key === last) return; last = key;
    ctx.fillStyle = '#100604'; ctx.fillRect(0, 0, cv.width, cv.height);
    const on = new Set();
    const put = (g, x0) => { const gl = GLYPH[g]; if (!gl) return; gl.forEach((row, y) => [...row].forEach((c, x) => { if (c === '1') on.add((x0 + x) + ',' + (y + 2)); })); };
    if (arrow && blink) put(arrow, 1);
    const chars = String(text).slice(0, 3).split(''); let x = 30 - chars.length * 6 - 1; for (const c of chars) { put(c, x); x += 6; }
    for (let y = 0; y < H; y++) for (let x2 = 0; x2 < W; x2++) { ctx.fillStyle = on.has(x2 + ',' + y) ? '#ffb020' : '#2a1206'; ctx.fillRect(x2 * S + 1, y * S + 1, S - 1, S - 1); }
    tex.needsUpdate = true;
  } };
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
    this.chips = [[], [], [], [], []];
    this.chipAnchors = [0, 1, 2, 3, 4].map(i => f('ChipAnchor' + i));
    this.chipMats = [0, 1, 2, 3, 4].map(i => { let m = null; this.root.traverse(o => { if (o.isMesh && o.material && o.material.name === 'Slot_Bet' + i) m = o.material; }); return m || new THREE.MeshStandardMaterial({ color: 0xcc3333 }); });
    // ticker text plane in front of the screen anchor
    const sa = f('ScreenAnchor');
    this.ticker = textScreen(576, 64, { size: 24, fg: '#ff5a33', bg: '#140604', align: 'center', vcenter: true });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.112), new THREE.MeshBasicMaterial({ map: this.ticker.tex, toneMapped: false }));
    const lp = this.root.worldToLocal(wpos(sa)); pl.position.copy(lp).add(V(0, 0, 0.03)); this.root.add(pl);
    pl.material.color.setScalar(2.2);
    this.top = new THREE.PointLight(0xff9959, 3, 6, 1.4); this.top.position.set(0, 2.2, 0.9); this.root.add(this.top);
    this.spinLoop = Sfx.loop('reel_spin', 0, this.root, 15);
    this.boxes = boxesOf(this.root);
    addInteract(this.lever, V(0.4, 1.0, 0.4), { prompt: () => G.game.leverPrompt(), canUse: () => G.game.canPullLever(), use: () => G.game.pullLever(), offset: V(0, 0.35, 0) });
    for (let i = 0; i < 5; i++) {
      const b = f('BetBtn' + i); if (!b) continue;
      addInteract(b, V(0.2, 0.16, 0.22), { prompt: () => G.game.betPrompt(i), canUse: () => G.game.canBet(), use: () => G.game.bet(i) });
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
    for (let i = 0; i < 5; i++) {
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

// ------------------------------------------------------------------ vending machine (shop with visible products)
function canvasTex(w, h) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return { cv, ctx: cv.getContext('2d'), tex };
}
export class Vending {
  constructor(parent, pos, rotY) {
    const root = this.root = spawn('Vending', parent); root.position.copy(pos); root.rotation.y = rotY;
    root.updateMatrixWorld(true);
    const f = n => find(root, n);
    this.items = []; this.drops = [];
    // the exported body is a solid block that hides the bays: swap it for a hollow shell around the window (collider stays)
    const body = f('VBody'), inset = f('Inset');
    if (body && body.isMesh) {
      const m = body.material, sh = new THREE.Group(); root.add(sh);
      const bx = (x0, y0, z0, x1, y1, z1, mm = m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mm); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); b.castShadow = b.receiveShadow = true; sh.add(b); };
      bx(-0.9, 0, -0.45, 0.9, 2.5, -0.38); bx(-0.9, 0, -0.38, -0.8, 2.5, 0.45); bx(0.7, 0, -0.38, 0.9, 2.5, 0.45);
      bx(-0.8, 0, -0.38, 0.7, 0.62, 0.45); bx(-0.8, 2.32, -0.38, 0.7, 2.5, 0.45);
      const back = new THREE.MeshStandardMaterial({ color: 0x1a1030, emissive: 0x2a0a40, emissiveIntensity: 0.6, roughness: 0.6 });
      bx(-0.8, 0.62, -0.38, 0.7, 2.32, -0.36, back);
      body.visible = false; if (inset) inset.visible = false;
    }
    root.traverse(o => { if (o.isMesh && o.material && o.material.name.startsWith('XV_Glass')) { o.material = o.material.clone(); o.material.opacity = 0.12; o.material.emissiveIntensity = 0.08; o.renderOrder = 2; } });
    R.Shop.forEach((s, i) => {
      const bay = f('Bay' + i), tag = f('Tag' + i); if (!bay) return;
      const holder = new THREE.Group(); bay.add(holder);
      const prod = spawnPart('Common', 'Prod_' + s.id, holder);
      if (prod) {
        // measure unparented (bay empties may carry a scale), then compensate the parent's world scale
        holder.remove(prod); prod.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(prod), sz = b.getSize(V(0, 0, 0)); holder.add(prod);
        holder.updateMatrixWorld(true); const ws = new THREE.Vector3(); holder.getWorldScale(ws);
        const k = 0.34 / Math.max(sz.x, sz.y, sz.z, 0.01); prod.scale.setScalar(k / ws.x);
        const cc = b.getCenter(V(0, 0, 0));
        prod.position.set(-cc.x * k / ws.x, -b.min.y * k / ws.y, -cc.z * k / ws.z); prod.traverse(o => { if (o.isMesh) o.castShadow = false; });
      }
      // price tag
      const ct = canvasTex(96, 32);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.39, 0.13), new THREE.MeshBasicMaterial({ map: ct.tex, toneMapped: false }));
      (tag || bay).add(pl); pl.position.set(0, 0, 0.012);
      if (!tag) pl.position.set(0, -0.06, 0.18);
      const it = { s, i, bay, holder, prod, ct, key: '', spin: Math.random() * 6 };
      this.items.push(it);
      addInteract(bay, V(0.42, 0.4, 0.42), {
        offset: V(0, 0.14, 0),
        prompt: () => G.game.buyPrompt(i), sub: () => G.game.buySub(i),
        use: () => { if (G.game.buy(i)) this.dispense(it); },
      });
    });
    // neon sign
    const sa = f('SignAnchor');
    this.sign = canvasTex(256, 64);
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.375), new THREE.MeshBasicMaterial({ map: this.sign.tex, toneMapped: false, transparent: true }));
    (sa || root).add(sp); sp.position.z += 0.02; if (!sa) sp.position.set(0, 2.7, 0.5);
    this.drawSign(1);
    this.tray = f('Tray') || root;
    const l1 = new THREE.PointLight(0xff3fb0, 4, 5, 1.5); l1.position.set(-0.4, 1.6, 1.0); root.add(l1);
    const l2 = new THREE.PointLight(0x40e8ff, 4, 5, 1.5); l2.position.set(0.4, 1.0, 1.0); root.add(l2);
    const l3 = new THREE.PointLight(0xfff0ff, 3, 2.2, 1.2); l3.position.set(0, 1.5, 0.35); root.add(l3);
    this.lights = [l1, l2];
    this.boxes = boxesOf(root, m => { for (let o = m; o; o = o.parent) if (/^Bay/.test(o.name)) return true; return false; });
    this.buzz = Sfx.loop('neon', 0.15, root, 6);
  }
  drawSign(on) {
    const { ctx, tex, cv } = this.sign; ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '24px Galmuri';
    const glow = (txt, x, y, c) => { ctx.fillStyle = c; ctx.globalAlpha = 0.35 * on; for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) ctx.fillText(txt, x + dx, y + dy); ctx.globalAlpha = on ? 1 : 0.25; ctx.fillText(txt, x, y); ctx.globalAlpha = 1; };
    glow('정비반 매점', 128, 24, '#ff4fc0');
    ctx.font = '12px Galmuri'; glow('24H · 현금만 · 환불 없음', 128, 50, '#50f0ff');
    tex.needsUpdate = true;
  }
  drawTag(it) {
    const s = it.s, own = G.run ? G.run.own[s.id] : 0, sold = own >= s.max;
    const key = s.id + own + (G.run ? G.run.money >= s.price : 1);
    if (key === it.key) return; it.key = key;
    const { ctx, tex } = it.ct;
    ctx.fillStyle = sold ? '#1a1a1a' : '#08060c'; ctx.fillRect(0, 0, 96, 32);
    ctx.strokeStyle = sold ? '#444' : '#ff4fc0'; ctx.strokeRect(0.5, 0.5, 95, 31);
    ctx.textBaseline = 'top'; ctx.textAlign = 'center'; ctx.font = '12px Galmuri';
    ctx.fillStyle = sold ? '#777' : '#f0e8ff'; ctx.fillText(s.name, 48, 3);
    ctx.fillStyle = sold ? '#666' : (G.run && G.run.money < s.price ? '#ff5050' : '#ffd040');
    ctx.fillText(sold ? '보유' : '$' + s.price, 48, 17);
    tex.needsUpdate = true;
  }
  dispense(it) {
    const p = new THREE.Vector3(); it.bay.getWorldPosition(p);
    Sfx.at('vend', p, 1); Sfx.at('clunk', p, 0.6);
    const o = it.prod ? it.prod.clone(true) : null; if (!o) return;
    const s = new THREE.Vector3(); it.prod.getWorldScale(s); o.scale.copy(s);
    G.scene.add(o); o.position.copy(p).add(V(0, 0.1, 0));
    const t = new THREE.Vector3(); this.tray.getWorldPosition(t);
    this.drops.push({ o, from: o.position.clone(), to: t.add(V(0, 0.1, 0)), t: 0 });
    G.fx.burst(p, 0xff60d0, 10, 1.5, 0.5, 0.05, 2, 0.15);
  }
  update(dt, t) {
    for (const it of this.items) {
      this.drawTag(it);
      const sold = G.run && G.run.own[it.s.id] >= it.s.max;
      it.holder.visible = !sold;
      it.holder.rotation.y = Math.sin(t * 0.8 + it.spin) * 0.5;
    }
    this.drops = this.drops.filter(d => {
      d.t += dt; const k = Math.min(1, d.t / 0.5);
      d.o.position.lerpVectors(d.from, d.to, k); d.o.position.y = lerp(d.from.y, d.to.y, k * k);
      d.o.rotation.x += dt * 8;
      if (d.t > 1.4) { G.scene.remove(d.o); return false; }
      return true;
    });
    const fl = Math.random() < 0.01 ? 0.2 : 1;
    if (fl !== this._fl) { this._fl = fl; this.drawSign(fl); }
    this.lights[0].intensity = 4 * fl; this.lights[1].intensity = 4 + Math.sin(t * 2) * 0.6;
  }
}
