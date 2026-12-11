// Game flow v4 (solo): menu -> roof casino (cyberpunk) -> ride -> floor -> ride -> sell / settle -> end
import { showTouch } from './touch.js';
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, find, boxesOf, rand, clamp, moveTo, lerp, DEG } from './assets.js';
import { Sfx } from './audio.js';
import * as R from './rules.js';
import { Elevator, SlotMachine, Manager, Vending, removeInteractsUnder } from './world.js';
import { Level, Item } from './level.js';
import { Player, mouse, hit } from './player.js';
import { BoxWorld } from './boxworld.js';
import { buildCasino } from './casino.js';
import { Story } from './story.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const FOG = { house: [0x1c140e, 0.05], office: [0x0e1622, 0.045], pool: [0x0a2028, 0.05], space: [0x0a0c18, 0.04], aero: [0x7cc4f0, 0.0045] };

export class Game {
  constructor() {
    G.game = this; G.R = R;
    G.shakeAmt = 0; G.shake = a => { G.shakeAmt = Math.max(G.shakeAmt, a); };
    G.camKick = 0; G.hitStop = 0; G.heart = 0;
    G.itemRoot = new THREE.Group(); G.scene.add(G.itemRoot);
    G.elevator = new Elevator(G.scene);
    G.world = new BoxWorld();
    this.timers = []; this.token = 0; this.floorTime = 0; this.nextItemId = 1; this.allDeadT = 0; this.rideLabel = '';
    this.amb = null; this.roof = null; this.under = false; this.heartT = 0; this.dangerT = 0;
    this.ambient = new THREE.AmbientLight(0x12131a, 1); G.scene.add(this.ambient);
    this.hemi = new THREE.HemisphereLight(0x2a3040, 0x0a0806, 0.6); G.scene.add(this.hemi);
    this.pool = []; for (let i = 0; i < 8; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 1.5); G.scene.add(l); this.pool.push(l); }
    this.menuCrew = null;
    G.player = new Player(G.scene, G.camera);
    new Story();
    // floating dust motes around the camera (catch the light, sell the haze)
    { const N = G.touch ? 160 : 320, pos = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) pos[i] = (Math.random() - 0.5) * 12;
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff0d8, size: 0.018, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.motes.frustumCulled = false; G.scene.add(this.motes); }
    this.toMenu();
  }
  // ---------------------------------------------------------------- tiny scheduler (game time, cancelled on quit)
  wait(s) { const tok = this.token; return new Promise((res, rej) => this.timers.push({ t: s, res: () => tok === this.token ? res() : rej('cancel') })); }
  tickTimers(dt) { const due = []; for (const tm of this.timers) { tm.t -= dt; if (tm.t <= 0) due.push(tm); } this.timers = this.timers.filter(t => t.t > 0); for (const d of due) d.res(); }
  run(fn) { fn().catch(e => { if (e !== 'cancel') console.error(e); }); }
  async frames(dur, fn) { const tok = this.token; for (let t = 0; t < dur;) { const dt = await this.frame(); if (tok !== this.token) throw 'cancel'; t += dt; fn(Math.min(t, dur), dt); } }
  frame() { return new Promise(res => (this.frameWaiters || (this.frameWaiters = [])).push(res)); }

  // ---------------------------------------------------------------- menu
  toMenu() {
    this.token++; this.timers = [];
    G.phase = 'menu'; G.cinematic = false; G.riding = false; G.paused = false;
    this.clearWorld(); this.buildRoof();
    G.run = R.newRun(); G.story.reset();
    const E = G.elevator; E.setDoors(false); E.doorOpen = 0; E.needleFloor = 0; E.needleShown = 0; E.screen = '대기 중'; E.streakOn = false; E.shake = 0; E.floorText = '1F';
    G.player.arms.visible = false; G.player.flash.intensity = 0;
    G.camera.position.set(-0.95, 1.55, -1.0); G.camera.rotation.set(-4 * DEG, 20 * DEG + Math.PI, 0, 'YXZ');
    G.camera.fov = 70; G.camera.updateProjectionMatrix();
    this.menuCrew = spawn('Crew', G.scene); this.menuCrew.position.copy(E.spawnPoint(1)); this.menuCrew.position.z += 0.2; this.menuCrew.rotation.y = Math.PI + 0.5;
    G.hud.show(false); showTouch(false); document.getElementById('menu').classList.remove('hide'); document.getElementById('pause').style.display = 'none';
    document.exitPointerLock && document.pointerLockElement && document.exitPointerLock();
    G.retro.fade = 1; G.retro.staticAmt = 0; this.setUnder(false);
    this.run(async () => { await this.frames(1, t => { G.retro.fade = 1 - t; }); G.retro.fade = 0; E.flicker = 1.2; Sfx.play('buzz', 0.6); E.setDoors(true); });
  }
  startGame() {
    document.getElementById('menu').classList.add('hide');
    if (this.menuCrew) { G.scene.remove(this.menuCrew); this.menuCrew = null; }
    G.run = R.newRun(); G.story.reset();
    const p = G.player; p.resetForRun(); p.arms.visible = true; p.flashOn = false; p.teleport(G.elevator.spawnPoint(2), 0); p.camH = 1.6;
    G.hud.show(true); if (G.touch) { showTouch(true); const fs = document.documentElement.requestFullscreen; if (fs) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); }
    G.phase = 'roof';
    G.elevator.needleFloor = 0; G.elevator.setDoors(false);
    this.lock();
    this.run(() => this.arriveRoofIntro(true));
  }
  lock() { if (G.noLock || G.touch) return; const c = document.getElementById('c'); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => { G.noLock = true; }); } catch (e) { G.noLock = true; } }
  async arriveRoofIntro(first) {
    const E = G.elevator;
    G.retro.fade = 1; E.flicker = 1.5;
    await this.frames(1.2, t => { G.retro.fade = 1 - t / 1.2; }); G.retro.fade = 0;
    await this.wait(0.5);
    Sfx.play('ding', 0.9); E.setDoors(true);
    if (first) {
      G.story.intro();
      await this.wait(6.5);
      this.say('어서 와, 정비반. 슬롯 레버를 당겨. 오늘 내려갈 층, 손님 수, 돈 배율은 저 기계가 정한다.', 'grin');
      await this.wait(5.5);
      this.say('손전등도 공짜가 아니야. 자판기에서 사. 아래는 어둡거든. ...그리고 아래서 이상한 소리가 들려도 신경 쓰지 마.', 'wink');
    }
  }
  say(line, face) {
    G.hud.say('지배인', line, 3.5 + line.length * 0.06);
    if (G.manager) { G.manager.face(face, 3); G.manager.gesture = 1; }
  }
  // ---------------------------------------------------------------- worlds
  clearWorld() {
    if (G.level) { G.level.dispose(); G.level = null; }
    this.destroyRoof();
    Item.clearAll(null);
    for (const l of this.pool) l.intensity = 0;
  }
  buildRoof() {
    this.destroyRoof();
    const root = new THREE.Group(); G.scene.add(root); this.roof = root;
    this.casino = buildCasino(root);
    G.slot = new SlotMachine(root, V(0, 0, 7.5), Math.PI);
    G.manager = new Manager(root, V(1.35, 0, 8.15), -185 * DEG);
    G.vending = new Vending(root, V(6.3, 0, 5.3), -135 * DEG);
    const key = new THREE.DirectionalLight(0xffd8a8, 0.35);
    key.position.set(-6, 14, 4); key.target.position.set(0, 0, 8); key.castShadow = true;
    key.shadow.mapSize.set(G.touch ? 512 : 1024, G.touch ? 512 : 1024); Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 }); key.shadow.bias = -0.001;
    root.add(key); root.add(key.target);
    const pl = (c, x, y, z, i, d) => { const l = new THREE.PointLight(c, i, d, 1.4); l.position.set(x, y, z); root.add(l); return l; };
    this.roofLamp = pl(0xffd18c, 0, 2.75, 6.2, 10, 10);
    G.scene.fog = new THREE.FogExp2(0x1c1008, 0.022); G.scene.background = new THREE.Color(0x0c0704);
    this.baseFog = [0x1c1008, 0.022];
    this.ambient.color.set(0x3a2818); this.ambient.intensity = 1; this.hemi.color.set(0xffc890); this.hemi.groundColor.set(0x301008); this.hemi.intensity = 0.5;
    root.updateMatrixWorld(true);
    this.worldBoxes = this.casino.boxes.concat(G.slot.boxes, G.manager.boxes, G.vending.boxes);
    this.setBoxes();
    this.amb = Sfx.loop('amb_casino', 0.5);
  }
  setBoxes() { G.world = new BoxWorld().addAll(G.elevator.boxes.concat(this.worldBoxes || [])); G.boxes = G.world.all; }
  destroyRoof() {
    if (this.amb) { this.amb.stop(); this.amb = null; }
    if (this.rain) { this.rain.stop(); this.rain = null; }
    if (G.slot && G.slot.spinLoop) G.slot.spinLoop.stop();
    if (this.casino) { this.casino.dispose(); this.casino = null; }
    if (this.roof) { removeInteractsUnder(this.roof); G.scene.remove(this.roof); this.roof = null; }
    G.slot = null; G.manager = null; G.vending = null;
  }
  buildFloor(theme, rate, mult, seed, floorNum, baseId) {
    G.level = new Level(theme, rate, mult, seed, floorNum, baseId);
    const tn = R.Themes[theme], [fc, fd] = FOG[tn];
    G.scene.fog = new THREE.FogExp2(fc, fd); G.scene.background = new THREE.Color(tn === 'aero' ? 0x3a9ee0 : fc);
    this.baseFog = [fc, fd];
    if (tn === 'aero') { this.ambient.color.set(0x8ab8e0); this.ambient.intensity = 0.45; this.hemi.color.set(0xbfe8ff); this.hemi.groundColor.set(0x3a6a50); this.hemi.intensity = 0.75; }
    else { this.ambient.color.set(0x0d0d10); this.ambient.intensity = 1; this.hemi.color.set(0x2a3040); this.hemi.groundColor.set(0x0a0806); this.hemi.intensity = 0.22; }
    this.worldBoxes = G.level.boxes; this.setBoxes();
  }
  gravity() { return G.phase === 'floor' && G.level ? (G.story.gravity || R.Gravity[G.level.theme]) : 20; }
  inWater(p) { return G.phase === 'floor' && G.level && G.level.inWater(p); }
  inputAllowed() { return !G.paused && G.phase !== 'menu' && !G.cinematic && (!!document.pointerLockElement || !!G.test || !!G.noLock || !!G.touch); }
  groundUnder(p) {
    const g = G.world.groundAt(p.x, p.z, 0.15, p.y + 0.3, -1e9);
    return V(p.x, g < -50 ? p.y - 0.5 : g, p.z);
  }
  los(a, b) { return G.world.los(a, b, G.elevator.doorBoxes()); }
  setUnder(on) {
    if (on === this.under) return; this.under = on;
    if (on) { G.scene.fog.color.set(0x0b3a44); G.scene.fog.density = 0.11; Sfx.setUnder(true); Sfx.play('splash', 0.4, 0.7); }
    else { if (this.baseFog && G.scene.fog) { G.scene.fog.color.set(this.baseFog[0]); G.scene.fog.density = this.baseFog[1]; } Sfx.setUnder(false); }
    G.retro.water = on ? 1 : 0;
  }
  // ---------------------------------------------------------------- per frame
  update(dt0, t) {
    // hit-stop: freeze the world for a few frames on a solid hit
    let dt = dt0;
    if (G.hitStop > 0) { G.hitStop -= dt0; dt = dt0 * 0.05; }
    if (this.frameWaiters && this.frameWaiters.length) { const w = this.frameWaiters; this.frameWaiters = []; for (const f of w) f(dt); }
    this.tickTimers(dt);
    G.fovPunch = moveTo(G.fovPunch, 0, dt * 12);
    const E = G.elevator;
    if (G.phase === 'menu') {
      G.camera.rotation.set((-4 + Math.sin(t * 0.3) * 1.5) * DEG, (20 + Math.sin(t * 0.21) * 3) * DEG + Math.PI, 0, 'YXZ');
      if (this.menuCrew) { const h = find(this.menuCrew, 'Head'); if (h) h.rotation.y = Math.sin(t * 0.5) * 0.4; }
    } else {
      if (hit('Escape') || hit('KeyP')) this.setPause(!G.paused);
      G.hud.lockHint(!G.paused && !document.pointerLockElement && !G.noLock && !G.touch && G.phase !== 'end');
      if (!G.paused) G.player.update(dt, t);
    }
    if (!G.paused) {
      E.update(dt, t);
      G.story.update(dt, t);
      if (this.motes) { const a = this.motes.geometry.attributes.position, c = G.camera.position; for (let i = 0; i < a.count; i++) { let x = a.array[i * 3] + Math.sin(t * 0.3 + i) * dt * 0.05, y = a.array[i * 3 + 1] + dt * 0.03, z = a.array[i * 3 + 2];
        x = ((x - c.x + 6) % 12 + 12) % 12 + c.x - 6; y = ((y - c.y + 6) % 12 + 12) % 12 + c.y - 6; z = ((z - c.z + 6) % 12 + 12) % 12 + c.z - 6; a.array[i * 3] = x; a.array[i * 3 + 1] = y; a.array[i * 3 + 2] = z; } a.needsUpdate = true; this.motes.visible = G.phase !== 'menu' && !(G.level && G.level.tname === 'aero'); }
      if (G.slot) G.slot.update(dt, t);
      if (G.vending) G.vending.update(dt, t);
      if (this.casino) this.casino.update(dt, t);
      if (G.manager) G.manager.update(dt, t, G.phase === 'menu' ? G.camera.position.clone().add(V(0, -1.5, 0)) : G.player.pos);
      if (G.level) {
        G.level.update(dt, t);
        if (G.phase === 'floor' && !G.riding) {
          const P = this.pinfo();
          for (const m of G.level.mobs) m.tick(dt, P);
          this.floorTime -= dt;
          if (this.floorTime <= 0) { this.floorTime = 0; this.startRide(false, '시간 종료'); }
          else if (!P.alive) { this.allDeadT += dt; if (this.allDeadT > 3) this.startRide(false, '전원 사망'); } else this.allDeadT = 0;
        }
        for (const m of G.level.mobs) m.animate(dt, t);
        const near = G.level.nearestLamps(G.player.pos, this.pool.length);
        const alarmC = new THREE.Color(1, 0.15, 0.08);
        this.pool.forEach((l, i) => { const lp = near[i]; if (!lp) { l.intensity = 0; return; } l.position.copy(lp.pos); l.color.copy(G.level.alarm > 0 && !lp.under ? alarmC : (lp.color || G.level.lampColor)); l.intensity = (lp.under ? 12 : 6.5) * (lp.f ?? 1) * (lp.k ?? 1); });
      }
      if (this.roofLamp) this.roofLamp.intensity = 12 * (Math.random() < 0.004 ? 0.2 : 1);
      // underwater view
      this.setUnder(G.phase !== 'menu' && !!G.player && !G.player.dead && G.player.headUnder);
      // danger: heartbeat while a hunter aims / something hunts you
      this.dangerT = Math.max(0, this.dangerT - dt);
      G.heart = moveTo(G.heart, this.dangerT > 0 ? 1 : 0, dt * 1.5);
      if (G.heart > 0.05) { this.heartT -= dt; if (this.heartT <= 0) { this.heartT = lerp(0.95, 0.5, G.heart); Sfx.play('heartbeat', 0.35 + 0.5 * G.heart); G.retro.pulse = G.heart; } }
      G.retro.heart = G.heart;
    }
    this.updateHud();
    G.hud.update(dt);
  }
  pinfo() {
    const p = G.player;
    return { pos: p.pos.clone(), eye: p.eyePos(), fwd: p.fwd(), alive: !p.dead, inElevator: G.elevator.inside(p.pos) && G.elevator.doorOpen < 0.3 };
  }
  updateHud() {
    const r = G.run, E = G.elevator; if (!r) return;
    const where = G.phase === 'roof' ? '1층 카지노' : (G.level ? 'B' + (r.floorNum + 1) + ' ' + R.ThemeNames[G.level.theme] : '');
    const ord = G.phase === 'floor' && G.story.orderName ? '\n주문: ' + G.story.orderName + ' x3' : '';
    G.hud.info(where + '\n소지금 $' + r.money + '\n할당량 $' + r.cycleEarned + ' / $' + r.quota + '  (' + (R.FloorsPerQuota - r.floorInCycle) + '층 남음)' + ord + '\n녹음테이프 ' + (r.tapes || 0) + '/12');
    if (G.phase === 'floor' && !G.riding) {
      const s = Math.ceil(this.floorTime);
      G.hud.timer(Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'), this.floorTime < 30);
      if (G.level && this.floorTime < 30) G.level.alarm = Math.max(G.level.alarm, 0.2);
      E.lampBlink = this.floorTime < 30;
    } else { G.hud.timer('', false); E.lampBlink = false; }
    let scr;
    if (G.story.crt) scr = G.story.crt;
    else if (G.riding) scr = '운행 중\n' + this.rideLabel;
    else if (G.phase === 'roof') scr = r.spun ? '목적지\n' + R.ThemeShort[r.theme] + '\n몹 ' + R.RateName(r.rate) + ' x' + r.mult : '목적지 미정\n레버를 당겨라';
    else if (G.phase === 'floor') scr = '남은 시간\n' + Math.floor(Math.ceil(this.floorTime) / 60) + ':' + String(Math.ceil(this.floorTime) % 60).padStart(2, '0') + '\n버튼 길게: 귀환';
    else scr = E.screen.split('\n\n')[0];
    if (G.phase !== 'menu') E.screen = scr + '\n\n할당 ' + r.cycleEarned + '/' + r.quota;
    E.floorText = G.riding ? this.rideLabel : (G.phase === 'floor' ? 'B' + (r.floorNum + 1) : '1F');
    if (G.slot) {
      G.slot.showChips(r.bets, R.BetChip(r.quotaIdx));
      G.slot.tickerText = G.slot.spinning ? '♪ ♪ ♪ 돌아간다 ♪ ♪ ♪' : (r.spun ? R.ThemeShort[r.theme] + ' · 몹 ' + R.RateName(r.rate) + ' · 돈 x' + r.mult : '칩 $' + R.BetChip(r.quotaIdx) + ' · 맞히면 x' + R.BetPayout + ' · 레버를 당겨라');
    }
  }
  setPause(on) {
    G.paused = on; document.getElementById('pause').style.display = on ? 'block' : 'none';
    if (on) { if (document.pointerLockElement) document.exitPointerLock(); } else this.lock();
  }
  // ---------------------------------------------------------------- casino
  leverPrompt() {
    if (G.phase !== 'roof') return '';
    if (G.slot && G.slot.spinning) return '돌아가는 중...';
    if (G.run.spun) return G.run.own.ticket > 0 ? '[E] 다시 돌리기 (재추첨권 ' + G.run.own.ticket + '장)' : '정해졌다. 엘리베이터로. (재추첨권은 자판기에서)';
    return '[E] 레버 당기기';
  }
  canPullLever() { return G.phase === 'roof' && !G.riding && G.slot && !G.slot.spinning && (!G.run.spun || G.run.own.ticket > 0); }
  betPrompt(i) {
    const r = G.run;
    if (r.spun || (G.slot && G.slot.spinning)) return R.ThemeShort[i];
    return '[E] ' + R.ThemeShort[i] + '에 칩 $' + R.BetChip(r.quotaIdx) + ' 걸기  (맞히면 x' + R.BetPayout + ')  걸린 돈 $' + r.bets[i];
  }
  canBet() { return G.phase === 'roof' && !G.run.spun && G.slot && !G.slot.spinning; }
  bet(i) {
    const chip = R.BetChip(G.run.quotaIdx);
    if (G.run.money < chip) { G.hud.toast('돈이 부족하다'); Sfx.play('buzz', 0.4); return; }
    G.run.money -= chip; G.run.bets[i] += chip;
  }
  buyPrompt(i) {
    const s = R.Shop[i], n = G.run.own[s.id];
    if (n >= s.max) return s.name + ' (이미 있음)';
    return '[E] ' + s.name + ' 사기  $' + G.story.price(s) + (G.story.sale < 1 ? ' (반값!)' : '') + (n && s.max > 1 ? '  (보유 ' + n + ')' : '');
  }
  buySub(i) { const s = R.Shop[i]; return s.desc + (s.id === 'battery' && G.run.own.flashlight ? '  ·  현재 ' + Math.round(G.run.battery) + '%' : ''); }
  buy(i) {
    if (G.phase !== 'roof') return false;
    const r = G.run, s = R.Shop[i];
    if (r.own[s.id] >= s.max) { Sfx.play('buzz', 0.3); return false; }
    if (s.id === 'battery' && !r.own.flashlight) { G.hud.toast('손전등부터 사야 한다'); Sfx.play('buzz', 0.4); return false; }
    if (s.id === 'battery' && r.battery >= 99) { G.hud.toast('배터리가 이미 가득하다'); Sfx.play('buzz', 0.3); return false; }
    const price = G.story.price(s);
    if (r.money < price) { G.hud.toast('돈이 부족하다 ($' + price + ')'); Sfx.play('buzz', 0.4); return false; }
    r.money -= price;
    if (s.id === 'battery') r.battery = 100; else r.own[s.id]++;
    if (s.id === 'flashlight') r.battery = 100;
    if (s.id === 'vest') G.player.hp = G.player.maxHp;
    G.hud.toast('구매: ' + s.name);
    return true;
  }
  pullLever() {
    if (!this.canPullLever()) return;
    const r = G.run;
    if (r.spun) r.own.ticket--;
    const res = [0, 1, 2].map(() => Math.floor(Math.random() * 8));
    G.slot.spin(res, () => this.spinResult(res));
  }
  spinResult(res) {
    const r = G.run;
    r.theme = R.Reel0[res[0]]; r.rate = R.Reel1[res[1]]; r.mult = R.Reel2[res[2]]; r.spun = true;
    if (r.minMult) { r.mult = Math.max(r.mult, r.minMult); r.minMult = 0; }
    const win = r.bets[r.theme] * R.BetPayout;
    let lost = 0; for (let i = 0; i < 5; i++) if (i !== r.theme) lost += r.bets[i];
    if (win > 0) { r.money += win; G.hud.toast('베팅 적중! +$' + win); Sfx.at('cash', V(0, 1.2, 7.5), 1); G.retro.flash(0xffe070, 0.3); }
    else if (lost > 0) G.hud.toast('베팅 실패 -$' + lost);
    r.bets = [0, 0, 0, 0, 0];
    G.hud.title(R.ThemeShort[r.theme] + ' · 몹 ' + R.RateName(r.rate) + ' · 돈 x' + r.mult, R.ThemeConcept[r.theme] + '  ' + R.RateDesc(r.rate), 5);
    const lines = ['아파트. 주민들은 아직 이사를 안 갔어. 경비 아저씨는 눈이 안 보이는 대신 귀가 아주 밝지.', '야근 사무실. 부장님 눈에 띄지 마.',
      '수영장. 문 열리면 물이 들어온다. 숨 참는 연습은 했지?', '정거장. 몸이 가벼울 거야. 반응로 코어는 비싼 대신 시끄럽고.', '하늘섬 아쿠아리움. 경치는 최고야. 떨어지면 끝이지만.'];
    const extra = r.mult >= 3 ? ' 그리고 잭팟이다. 돈 세 배.' : r.rate === 'swarm' ? ' 오늘은 손님이 넘쳐.' : r.rate === 'hunter' ? ' 사냥꾼이 기다린다. 발소리 조심.' : r.rate === 'calm' ? ' 오늘은 조용하겠네.' : '';
    this.say(lines[r.theme] + extra, r.mult >= 3 ? 'shock' : (r.rate === 'hunter' || r.rate === 'swarm' ? 'grin' : 'idle'));
  }
  // ---------------------------------------------------------------- items
  pickup(it) {
    if (it.holder >= 0 || it.gone || it.hidden) return;
    if (G.story.onPickup(it)) return;
    it.holder = 0; G.player.addItem(it); it.hold(G.player.hand, false);
    if (it.tags.has('alarm') && !it.alarmed && G.level) {
      it.alarmed = true; G.level.alarm = 20; Sfx.play('siren', 0.8); Sfx.play('alarm', 0.6);
      this.noise(it.pos, 70, 'alarm'); G.shake(0.4); G.retro.flash(0xff2010, 0.35);
      if (it.defId === 'core') { G.level.blackout = true; G.hud.center('정전!', 2, '#ff4a30'); G.hud.toast('반응로 코어를 뽑았다. 전기가 나갔다!'); }
      else G.hud.toast('경보가 울린다! 모두가 들었다.');
      this.danger(6);
    }
    if (it.tags.has('cursed') && !it.cursedSeen) { it.cursedSeen = true; Sfx.play('giggle', 0.7); G.hud.toast('저주받은 물건이다... 가끔 웃는다.'); G.retro.flash(0x500030, 0.3); }
  }
  drop(it, pos, rot) { G.player.removeItem(it); it.place(pos, rot); }
  mobEat(m, it) { if (it.hidden || it.holder >= 0) return; m.stash.push(it.id); it.obj.visible = false; it.holder = 1000 + m.id; Sfx.at('slurp', it.obj.position, 1); }
  mobDropStash(m) {
    for (const id of m.stash) {
      const it = G.items.get(id); if (!it) continue;
      const p = this.groundUnder(m.pos.clone().add(V(rand(-1, 1), 0.5, rand(-1, 1))));
      it.gone = false; it.place(p, rand(0, 6.28));
    }
    m.stash = [];
  }
  hurt(amount, from, kind) { G.player.hurt(amount, from, kind === 'shot', kind); if (G.player.dead) this.dangerT = 0; }
  melee(origin, dir, power) {
    if (!G.level) { Sfx.at('whoosh', origin, 0.3); return; }
    let any = false;
    for (const m of G.level.mobs) {
      const to = m.pos.clone().add(V(0, m.type === 'vacuum' ? 0.3 : 1.1, 0)).sub(origin);
      const flatTo = V(to.x, 0, to.z);
      if (to.length() < 2.4 && (flatTo.length() < 0.6 || dir.angleTo(to) < 48 * DEG) && this.los(origin, m.pos.clone().add(V(0, 0.8, 0)))) {
        m.hit(power, origin); any = true;
        const hp = m.pos.clone().add(V(0, m.type === 'vacuum' ? 0.3 : 1.2, 0));
        G.fx.burst(hp, 0xffd060, 14, 4, 0.35, 0.06, 8, 0.1);
        G.fx.burst(hp, 0xffffff, 5, 2, 0.15, 0.12, 0, 0.05);
        Sfx.at('hit', hp, 1, rand(0.9, 1.1)); Sfx.at(m.type === 'drone' || m.type === 'vacuum' ? 'clang' : 'bonk', hp, 0.8);
      }
    }
    if (any) { G.hitStop = 0.07; G.shake(0.45); G.camKick = 0.04; G.fovPunch = -3; this.noise(origin, 9, 'hit'); }
    else {
      // hit a wall?
      const d = G.world.rayDist(origin, dir, 1.6);
      if (d < 1.6) { const p = origin.clone().addScaledVector(dir, d - 0.05); G.fx.burst(p, 0xffc040, 8, 3, 0.25, 0.05, 9, 0.05); Sfx.at('clang', p, 0.6, rand(0.8, 1.2)); G.shake(0.15); this.noise(origin, 8, 'clang'); }
    }
  }
  noise(pos, radius, kind) { if (G.level) for (const m of G.level.mobs) m.hear(pos, radius, kind); }
  danger(s) { this.dangerT = Math.max(this.dangerT, s); }
  onHunterAim(mob) {
    this.danger(3); G.retro.flash(0x401000, 0.2); G.fovPunch = -4;
    const d = mob.pos.distanceTo(G.player.pos);
    if (d < 18 && !this._aimTip) { this._aimTip = true; G.hud.toast('찰칵... 경비원이 소리 난 곳을 겨눈다. 움직이지 마!'); }
  }
  onSpotted(mob) { this.danger(5); Sfx.play('sting', 0.6); G.retro.flash(0x600000, 0.2); G.fovPunch = 5; }
  localDied() { G.run.deaths++; this.dangerT = 0; }
  pressButton() {
    if (G.riding || G.cinematic) return;
    if (G.phase === 'roof') {
      if (!G.run.spun) { G.elevator.pressButton(); this.say('레버부터 당겨. 목적지 없이 내려가면 나도 책임 못 져.', 'angry'); return; }
      if (G.slot && G.slot.spinning) return;
      if (this.busy) { G.hud.toast('정산이 끝나야 출발할 수 있다'); Sfx.play('buzz', 0.3); return; }
      this.startRide(true, null);
    } else if (G.phase === 'floor') this.startRide(false, null);
  }
  // ---------------------------------------------------------------- rides
  startRide(down, reason) {
    if (G.riding) return;
    G.riding = true;
    const seed = Math.floor(Math.random() * 2147483646) + 1;
    const baseId = this.nextItemId; this.nextItemId += 200;
    if (reason) G.hud.toast(reason);
    const r = G.run;
    this.run(() => this.ride(down, seed, r.theme, r.rate, r.mult, r.floorNum, baseId));
  }
  async ride(down, seed, theme, rate, mult, floorNum, baseId) {
    G.riding = true;
    const E = G.elevator;
    E.pressButton();
    await this.wait(0.3);
    E.setDoors(false);
    while (!E.doorsClosed) await this.frame();
    if (G.level && G.level.flooded) { G.level.drainLift = true; }
    await this.wait(0.3);
    Sfx.play('lurch', 0.9); G.shake(0.7);
    E.streakOn = true; E.streakDir = down ? 1 : -1;
    const travel = 5.5, fromF = down ? 0 : floorNum + 1, toF = down ? floorNum + 1 : 0;
    let swapped = false, nextRattle = 0;
    const ev = G.story.rideEvent(down, floorNum); let evDone = !ev;
    const tok = this.token;
    for (let t = 0; t < travel;) {
      const dt = await this.frame(); if (tok !== this.token) throw 'cancel';
      t = Math.min(travel, t + dt);
      const k = t / travel, s = k * k * (3 - 2 * k);
      const cur = lerp(fromF, toF, s);
      E.needleFloor = cur;
      this.rideLabel = Math.round(cur) === 0 ? '1F' : 'B' + Math.round(cur);
      E.shake = Math.max(E.shake, 0.18 + 0.08 * Math.sin(t * 9));
      if (t >= nextRattle) { nextRattle += 1.1; Sfx.play('rattle', 0.5, rand(0.9, 1.1)); E.shake = 0.5; }
      if (Math.random() < dt * 0.8) E.flicker = 0.25;
      if (!evDone && t > 1.3) { evDone = true; await G.story.runRideEvent(ev, down, floorNum); E.streakOn = true; E.streakDir = down ? 1 : -1; }
      if (!swapped && t > 2.2) { swapped = true; this.swapWorld(down, seed, theme, rate, mult, floorNum, baseId); }
    }
    E.streakOn = false; E.needleFloor = toF;
    Sfx.play('brake', 0.9); G.shake(0.6);
    await this.wait(0.6);
    Sfx.play('ding', 1);
    await this.wait(0.4);
    if (down) {
      this.floorTime = R.FloorTime;
      G.hud.title('B' + (floorNum + 1) + '  ' + R.ThemeNames[theme], R.ThemeConcept[theme] + '\n몹 ' + R.RateName(rate) + '  ·  돈 x' + mult, 5);
      G.story.onFloorStart();
    } else G.story.orderName = '';
    E.setDoors(true);
    if (down) G.fx.dust(V(0, 0.3, 2.2));
    if (down && G.level && G.level.flooded) this.run(() => this.floodLift());
    G.riding = false;
    if (!down) await this.arriveRoof();
  }
  async floodLift() {
    const L = G.level; if (!L) return;
    await this.wait(0.35);
    Sfx.play('water_rush', 1); G.shake(1.0); G.retro.flash(0x0b5a6a, 0.3);
    G.hud.center('물이 들어온다!', 2, '#6cf0ff');
    for (let k = 0; k < 8; k++) G.fx.burst(V(rand(-0.9, 0.9), rand(0.3, 2.2), 1.5), 0xc0f4ff, 20, 4, 1.2, 0.08, 6, 0.3);
    await this.frames(2.6, (t, dt) => {
      L.liftWater = clamp(t / 2.6, 0, 1);
      G.player.vel.z -= dt * 3 * (1 - t / 2.6);  // the rush pushes you back
      if (Math.random() < dt * 10) G.fx.burst(V(rand(-0.8, 0.8), L.liftWater * 2.4, 1.3), 0xe0ffff, 6, 2, 0.8, 0.06, 5, 0.2);
    });
    L.liftWater = 1;
  }
  swapWorld(down, seed, theme, rate, mult, floorNum, baseId) {
    const E = G.elevator, p = G.player;
    Item.clearAll(it => E.inside(it.holder >= 0 && it.holder < 1000 ? p.pos : it.obj.position) && it.holder < 1000);
    this.setUnder(false);
    if (down) {
      this.destroyRoof();
      G.phase = 'floor';
      this.buildFloor(theme, rate, mult, seed, floorNum, baseId);
      if (!E.inside(p.pos)) p.teleport(E.spawnPoint(0), 0);
      if (G.run.own.flashlight && G.run.battery > 0 && R.Themes[theme] !== 'aero') p.flashOn = true;
    } else {
      if (G.level) { G.level.dispose(); G.level = null; }
      for (const l of this.pool) l.intensity = 0;
      G.phase = 'roof';
      this.buildRoof();
      if (!p.dead && !E.inside(p.pos)) { p.die(); G.hud.center('남겨졌다...', 3, '#e63326'); }
      p.flashOn = false;
    }
  }
  async arriveRoof() {
    await this.wait(0.2);
    const r = G.run, p = G.player, E = G.elevator;
    if (p.dead) { p.revive(E.spawnPoint(0), 0); G.retro.flash(0xffffff, 0.6); G.hud.toast('부활했다. 회사 복지다.'); }
    let value = 0, count = 0, orders = 0; const unknown = [];
    for (const it of [...G.items.values()]) {
      const inHand = it.holder === 0; const pos = inHand ? p.pos : it.obj.position;
      if (E.inside(pos) && it.holder < 1000) {
        if (it.tags.has('unknown')) unknown.push(it);
        if (it.tags.has('order')) orders++;
        value += G.story.saleValue(it); count++; p.removeItem(it); it.remove();
      }
    }
    if (unknown.length) {
      G.hud.title('감정 중...', unknown.map(u => u.name).join(', '), 2.4); Sfx.play('drumroll', 0.8);
      await this.wait(2.4);
      for (const u of unknown) { G.hud.toast('감정 결과: ' + u.name + ' → $' + u.value + (u.value > 150 ? '  대박!' : u.value < 50 ? '  꽝...' : '')); Sfx.play(u.value > 150 ? 'jackpot' : 'chip', 0.7); if (u.value > 150 && G.slot) G.slot.flashBulbs(2); await this.wait(0.7); }
    }
    r.floorNum++; r.floorInCycle++;
    r.money += value; r.cycleEarned += value; r.totalEarned += value; r.sold += count; r.spun = false;
    if (value > 0) { Sfx.play('cash', 1); G.hud.title('판매 +$' + value, count + '개 회수' + (orders ? '  ·  주문품 ' + orders + '개 x3' : '') + '  ·  할당량 $' + r.cycleEarned + ' / $' + r.quota, 4); }
    else G.hud.title('빈손', '아무것도 못 가져왔다', 3);
    await this.wait(2.2);
    if (value === 0) this.say('빈손이야? 내가 엘리베이터 전기세를 얼마나 내는지 알아?', 'angry');
    else if (value < 100) this.say('$' + value + '... 고물상은 좋아하겠네.', 'idle');
    else this.say('$' + value + '. 나쁘지 않아. 계속 내려가.', 'wink');
    if (r.floorInCycle >= R.FloorsPerQuota) {
      this.busy = true;
      try { await G.story.onRoofReturn(value); await this.wait(1); await this.settle(); } finally { this.busy = false; }
    } else this.run(() => G.story.onRoofReturn(value));
  }
  async settle() {
    const r = G.run;
    this.say('정산 시간이다. 할당량 $' + r.quota + '. 네가 번 돈은... $' + r.cycleEarned + '.', 'idle');
    Sfx.play('drumroll', 0.8);
    await this.wait(3.5);
    const short = r.quota - r.cycleEarned;
    if (short > 0 && r.money >= short * 3) {
      r.money -= short * 3; r.cycleEarned = r.quota;
      this.say('부족하네. 지갑에서 세 배로 메꿔줄게. $' + (short * 3) + '. 이자는 우정 가격이야.', 'grin');
      await this.wait(3.5);
    }
    if (r.cycleEarned >= r.quota) {
      const bonus = 30 + Math.floor((r.cycleEarned - r.quota) / 6);
      r.quotaIdx++;
      r.money += bonus; r.quota = R.Quota(r.quotaIdx); r.cycleEarned = 0; r.floorInCycle = 0;
      G.hud.title('할당량 달성', '보너스 +$' + bonus + '  ·  다음 할당량 $' + r.quota, 4.5);
      Sfx.play('ding_win', 1);
      this.say('회사는 너를 조금 더 살려두기로 했다. 다음 할당량은 $' + r.quota + '.', 'wink');
    } else await this.firedScene();
  }
  async firedScene() {
    G.cinematic = true; G.phase = 'end';
    const p = G.player, E = G.elevator;
    this.say('부족해. 정말 유감이야. ...아니, 사실 별로 유감은 아니고.', 'angry');
    await this.wait(3);
    G.hud.center('해고', 6, '#f2261a');
    const alarm = Sfx.loop('alarm', 0.6);
    if (!p.dead) { p.teleport(E.spawnPoint(0), Math.PI); }
    E.setDoors(false);
    await this.wait(1.5);
    Sfx.play('snap', 1); G.shake(2); E.flicker = 4;
    await this.wait(0.4);
    Sfx.play('fall', 1);
    E.streakOn = true; E.streakDir = 3;
    await this.frames(3.5, t => { E.shake = 1.2; E.needleFloor = lerp(0, 9, t / 3.5); G.retro.staticAmt = clamp(t / 3.5, 0, 1) * 0.8; });
    alarm.stop();
    Sfx.play('crash', 1); G.retro.fade = 1; G.retro.staticAmt = 0; E.streakOn = false;
    await this.wait(1.5);
    this.summary('해고 통지서', '#f24d40');
  }
  async winScene() {
    G.cinematic = true; G.phase = 'end';
    this.say('서명 완료. 축하해, 새 지배인. 이제 네가 이 기계를 돌리는 쪽이야. ...나는 드디어 쉰다.', 'wink');
    G.hud.title('승진 엔딩', '너는 계약서에 서명했다. 머리가 조금 네모나진 것 같다.', 8);
    Sfx.play('jackpot', 1);
    if (G.slot) G.slot.flashBulbs(10);
    for (let i = 0; i < 12; i++) { G.fx.firework(V(rand(-15, 15), rand(12, 22), rand(8, 30))); Sfx.play('firework', 0.6, rand(0.8, 1.2)); await this.wait(0.6); }
    await this.wait(1);
    await this.frames(1.5, t => { G.retro.fade = t / 1.5; });
    this.summary('승진 엔딩: 새 지배인', '#ffd959');
  }
  summary(head, color) {
    const r = G.run;
    G.hud.show(false); showTouch(false);
    G.hud.center(head + '\n\n내려간 층 ' + r.floorNum + '  ·  총 판매 $' + r.totalEarned + '\n회수한 물건 ' + r.sold + '개  ·  사망 ' + r.deaths + '회\n녹음테이프 ' + (r.tapes || 0) + '/12\n\n' + (G.touch ? '(탭하면 메뉴로)' : '(클릭하면 메뉴로)'), 9999, color, true);
    if (document.pointerLockElement) document.exitPointerLock();
    this.run(async () => {
      await this.wait(1.5);
      while (!mouse.clicked && !hit('Space')) await this.frame();
      G.hud.center('', 0.01);
      this.quitToMenu();
    });
  }
  quitToMenu() {
    G.player.bag = []; G.player.dead = false; G.retro.fade = 0; G.retro.staticAmt = 0;
    for (const h of [...Sfx.loops]) if (h !== G.elevator.hum) h.stop();
    this.toMenu();
  }
}
