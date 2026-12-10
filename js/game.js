// Game flow (port of Game.cs, solo host): menu -> roof casino -> ride -> floor -> ride -> sell / settle -> end
import { showTouch } from './touch.js';
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, find, boxesOf, rand, clamp, moveTo, lerp, DEG, instanced } from './assets.js';
import { Sfx } from './audio.js';
import * as R from './rules.js';
import { Elevator, SlotMachine, Manager, buildVending, removeInteractsUnder } from './world.js';
import { Level, Item } from './level.js';
import { Player, keys, mouse, hit } from './player.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Game {
  constructor() {
    G.game = this;
    G.shakeAmt = 0; G.shake = a => { G.shakeAmt = Math.max(G.shakeAmt, a); };
    G.itemRoot = new THREE.Group(); G.scene.add(G.itemRoot);
    G.elevator = new Elevator(G.scene);
    this.timers = []; this.token = 0; this.floorTime = 0; this.nextItemId = 1; this.allDeadT = 0; this.rideLabel = '';
    this.amb = null; this.roof = null;
    this.ambient = new THREE.AmbientLight(0x12131a, 1); G.scene.add(this.ambient);
    this.hemi = new THREE.HemisphereLight(0x2a3040, 0x0a0806, 0.6); G.scene.add(this.hemi);
    this.pool = []; for (let i = 0; i < 8; i++) { const l = new THREE.PointLight(0xffffff, 0, 9, 1.5); G.scene.add(l); this.pool.push(l); }
    this.menuCrew = null;
    G.player = new Player(G.scene, G.camera);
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
    G.run = R.newRun();
    const E = G.elevator; E.setDoors(false); E.doorOpen = 0; E.needleFloor = 0; E.needleShown = 0; E.screen = '대기 중...'; E.streakOn = false; E.shake = 0;
    G.player.arms.visible = false; G.player.flash.intensity = 0;
    G.camera.position.set(-0.95, 1.55, -1.0); G.camera.rotation.set(-4 * DEG, 20 * DEG + Math.PI, 0, 'YXZ');
    G.camera.fov = 70; G.camera.updateProjectionMatrix();
    // a crewmate waiting in the lift
    this.menuCrew = spawn('Crew', G.scene); this.menuCrew.position.copy(E.spawnPoint(1)); this.menuCrew.position.z += 0.2; this.menuCrew.rotation.y = Math.PI + 0.5;
    G.hud.show(false); showTouch(false); document.getElementById('menu').classList.remove('hide'); document.getElementById('pause').style.display = 'none';
    document.exitPointerLock && document.pointerLockElement && document.exitPointerLock();
    G.retro.fade = 1; G.retro.staticAmt = 0;
    this.run(async () => { await this.frames(1, t => { G.retro.fade = 1 - t; }); G.retro.fade = 0; E.flicker = 1.2; Sfx.play('buzz', 0.6); });
  }
  startGame() {
    document.getElementById('menu').classList.add('hide');
    if (this.menuCrew) { G.scene.remove(this.menuCrew); this.menuCrew = null; }
    G.run = R.newRun();
    const p = G.player; p.resetForRun(); p.arms.visible = true; p.flashOn = false; p.teleport(G.elevator.spawnPoint(2), 0); p.camH = 1.6;
    G.hud.show(true); if (G.touch) { showTouch(true); const fs = document.documentElement.requestFullscreen; if (fs) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); }
    G.phase = 'roof';
    G.elevator.needleFloor = 0;
    this.lock();
    this.run(() => this.arriveRoofIntro(true));
  }
  lock() { if (G.noLock) return; const c = document.getElementById('c'); try { const r = c.requestPointerLock(); if (r && r.catch) r.catch(() => { G.noLock = true; }); } catch (e) { G.noLock = true; } }
  async arriveRoofIntro(first) {
    const E = G.elevator;
    G.retro.fade = 1; E.flicker = 1.5;
    await this.frames(1.2, t => { G.retro.fade = 1 - t / 1.2; }); G.retro.fade = 0;
    await this.wait(0.5);
    Sfx.play('ding', 0.9); E.setDoors(true);
    if (first) {
      await this.wait(1.4);
      this.say('어서 와, 정비반. 레버를 당겨. 오늘 내려갈 층은 저 기계가 정한다.', 'grin');
      await this.wait(4.5);
      this.say('자판기에서 장비를 사도 되고, 버튼에 칩을 걸어도 돼. 맞히면 다섯 배.', 'wink');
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
    const roofM = spawn('Roof', root);
    G.slot = new SlotMachine(root, V(0, 0, 7.5), Math.PI);
    G.manager = new Manager(root, V(1.35, 0, 8.15), -185 * DEG);
    const vend = buildVending(root, V(6.5, 0, 5.5), -135 * DEG);
    // lights: moon (shadows), hanging lamp, neon, vending glow
    const moon = new THREE.DirectionalLight(0x8c9ee6, 0.5);
    moon.position.set(-14, 22, 18); moon.target.position.set(0, 0, 4); moon.castShadow = true;
    moon.shadow.mapSize.set(G.touch ? 512 : 1024, G.touch ? 512 : 1024); Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 60 }); moon.shadow.bias = -0.001;
    root.add(moon); root.add(moon.target);
    const pl = (c, x, y, z, i, d) => { const l = new THREE.PointLight(c, i, d, 1.4); l.position.set(x, y, z); root.add(l); return l; };
    this.roofLamp = pl(0xffd18c, 0, 2.75, 6.2, 14, 11);
    pl(0xff4073, 0, 5.4, -8.6, 30, 18);
    pl(0x66ccff, 6.5, 3.5, 4, 4, 7);
    G.scene.fog = new THREE.FogExp2(0x0f1219, 0.028); G.scene.background = new THREE.Color(0x07090d);
    this.ambient.color.set(0x14161f); this.ambient.intensity = 1; this.hemi.intensity = 0.5;
    root.updateMatrixWorld(true);
    // colliders: roof (skip far skyline / sky bits), machines
    const roofBoxes = boxesOf(roofM, m => { const b = new THREE.Box3().setFromObject(m); const c = b.getCenter(V(0, 0, 0)); return Math.hypot(c.x, c.z) > 30 || b.min.y > 3.2; });
    this.worldBoxes = roofBoxes.concat(G.slot.boxes, G.manager.boxes, vend.boxes);
    this.setBoxes();
    this.amb = Sfx.loop('amb_roof', 0.5);
  }
  setBoxes() { G.boxes = G.elevator.boxes.concat(this.worldBoxes || []); }
  destroyRoof() {
    if (this.amb) { this.amb.stop(); this.amb = null; }
    if (G.slot && G.slot.spinLoop) G.slot.spinLoop.stop();
    if (this.roof) { removeInteractsUnder(this.roof); G.scene.remove(this.roof); this.roof = null; }
    G.slot = null; G.manager = null;
  }
  buildFloor(theme, mod, mult, seed, floorNum, baseId) {
    G.level = new Level(theme, mod, mult, seed, floorNum, baseId);
    const fogC = [0x0d0a08, 0x0a0b0d, 0x081010, 0x05060a][theme];
    G.scene.fog = new THREE.FogExp2(fogC, mod === 'fog' ? 0.16 : 0.055); G.scene.background = new THREE.Color(fogC);
    this.ambient.color.set(mod === 'dark' ? 0x030304 : 0x0d0d10); this.hemi.intensity = mod === 'dark' ? 0.05 : 0.25;
    this.worldBoxes = G.level.boxes; this.setBoxes();
  }
  gravity() { if (G.phase === 'floor' && G.level) { if (G.level.mod === 'lowg') return 6; if (R.Themes[G.level.theme] === 'space') return 10; } return 20; }
  inWater(p) { return G.phase === 'floor' && G.level && G.level.inWater(p); }
  inputAllowed() { return !G.paused && G.phase !== 'menu' && !G.cinematic && (!!document.pointerLockElement || !!G.test || !!G.noLock); }
  groundUnder(p) {
    let g = G.level ? G.level.groundAt(p) : -60;
    for (const b of G.boxes) if (p.x > b.min.x && p.x < b.max.x && p.z > b.min.z && p.z < b.max.z && b.max.y <= p.y + 0.3 && b.max.y > g) g = b.max.y;
    return V(p.x, g < -50 ? 0 : g, p.z);
  }
  /** line of sight against world boxes */
  los(a, b) {
    const d = b.clone().sub(a), len = d.length(); if (len < 1e-4) return true;
    const ray = new THREE.Ray(a, d.clone().divideScalar(len)); const tmp = V(0, 0, 0);
    for (const bx of G.boxes) { if (bx.containsPoint(a)) continue; const h = ray.intersectBox(bx, tmp); if (h && h.distanceTo(a) < len) return false; }
    for (const bx of G.elevator.doorBoxes()) { const h = ray.intersectBox(bx, tmp); if (h && h.distanceTo(a) < len) return false; }
    return true;
  }
  // ---------------------------------------------------------------- per frame
  update(dt, t) {
    if (this.frameWaiters && this.frameWaiters.length) { const w = this.frameWaiters; this.frameWaiters = []; for (const f of w) f(dt); }
    this.tickTimers(dt);
    G.fovPunch = moveTo(G.fovPunch, 0, dt * 12);
    const E = G.elevator;
    if (G.phase === 'menu') {
      G.camera.rotation.set((-4 + Math.sin(t * 0.3) * 1.5) * DEG, (20 + Math.sin(t * 0.21) * 3) * DEG + Math.PI, 0, 'YXZ');
      if (this.menuCrew) { const h = find(this.menuCrew, 'Head'); if (h) h.rotation.y = Math.sin(t * 0.5) * 0.4; }
    } else {
      if (hit('Escape') || hit('KeyP')) this.setPause(!G.paused);
      G.hud.lockHint(!G.paused && !document.pointerLockElement && !G.noLock && G.phase !== 'end');
      if (!G.paused) G.player.update(dt, t);
    }
    if (!G.paused) {
      E.update(dt, t);
      if (G.slot) G.slot.update(dt, t);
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
        // fixed pool of lamp lights follows the player
        const near = G.level.nearestLamps(G.player.pos, this.pool.length);
        this.pool.forEach((l, i) => { const lp = near[i]; if (!lp) { l.intensity = 0; return; } l.position.copy(lp.pos); l.color.copy(G.level.alarm > 0 ? new THREE.Color(1, 0.15, 0.08) : G.level.lampColor); l.intensity = 9 * (lp.f ?? 1); });
      }
      if (this.roofLamp) this.roofLamp.intensity = 14 * (Math.random() < 0.004 ? 0.2 : 1);
    }
    this.updateHud();
    G.hud.update(dt);
  }
  pinfo() {
    const p = G.player;
    return { pos: p.pos.clone(), eye: p.eyePos(), fwd: p.fwd(), alive: !p.dead, inElevator: G.elevator.inside(p.pos) };
  }
  updateHud() {
    const r = G.run, E = G.elevator; if (!r) return;
    const where = G.phase === 'roof' ? '옥상' : (G.level ? 'B' + (r.floorNum + 1) + ' ' + R.ThemeNames[G.level.theme] : '');
    G.hud.info(where + '\n소지금 $' + r.money + '\n할당량 $' + r.cycleEarned + ' / $' + r.quota + '  (' + (R.FloorsPerQuota - r.floorInCycle) + '층 남음)');
    if (G.phase === 'floor' && !G.riding) {
      const s = Math.ceil(this.floorTime);
      G.hud.timer(Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'), this.floorTime < 30);
      if (G.level) G.level.alarm = this.floorTime < 30 ? 1 : 0;
      E.lampBlink = this.floorTime < 30;
    } else { G.hud.timer('', false); E.lampBlink = false; }
    let scr;
    if (G.riding) scr = '운행 중...\n' + this.rideLabel;
    else if (G.phase === 'roof') scr = r.spun ? '목적지\n' + R.ThemeNames[r.theme] + '\n' + R.ModName(r.mod) + ' x' + r.mult : '목적지 미정\n레버를 당겨라';
    else if (G.phase === 'floor') scr = '남은 시간 ' + Math.ceil(this.floorTime) + '초\n물건을 싣고\n버튼을 길게';
    else scr = E.screen.split('\n\n')[0];
    if (G.phase !== 'menu') E.screen = scr + '\n\n할당 ' + r.cycleEarned + '/' + r.quota;
    if (G.slot) {
      G.slot.showChips(r.bets, R.BetChip(r.quotaIdx));
      G.slot.tickerText = G.slot.spinning ? '♪  ♪  ♪' : (r.spun ? R.ThemeNames[r.theme] + ' · ' + R.ModName(r.mod) + ' · x' + r.mult : '칩 $' + R.BetChip(r.quotaIdx) + ' · 레버를 당겨라');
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
    if (G.run.spun) return G.run.up[4] > 0 ? '[E] 다시 돌리기 (재추첨권 ' + G.run.up[4] + '장)' : '이미 정해졌다. 엘리베이터로.';
    return '[E] 레버 당기기';
  }
  canPullLever() { return G.phase === 'roof' && !G.riding && G.slot && !G.slot.spinning && (!G.run.spun || G.run.up[4] > 0); }
  betPrompt(i) {
    const r = G.run;
    if (r.spun || (G.slot && G.slot.spinning)) return R.ThemeNames[i];
    return '[E] ' + R.ThemeNames[i] + '에 칩 걸기 $' + R.BetChip(r.quotaIdx) + '  (적중 시 x' + R.BetPayout + ')  현재 $' + r.bets[i];
  }
  canBet() { return G.phase === 'roof' && !G.run.spun && G.slot && !G.slot.spinning; }
  bet(i) {
    const chip = R.BetChip(G.run.quotaIdx);
    if (G.run.money < chip) { G.hud.toast('돈이 부족하다'); Sfx.play('buzz', 0.4); return; }
    G.run.money -= chip; G.run.bets[i] += chip;
  }
  buyPrompt(i) {
    const lv = G.run.up[i];
    if (i !== 4 && lv >= R.UpMax[i]) return R.UpName[i] + ' (최대)';
    return '[E] ' + R.UpName[i] + ' $' + R.UpCost(i, lv) + ' — ' + R.UpDesc[i] + (i === 4 ? '  (보유 ' + lv + ')' : '  (Lv' + lv + ')');
  }
  buy(i) {
    if (G.phase !== 'roof') return;
    const r = G.run, lv = r.up[i];
    if (i !== 4 && lv >= R.UpMax[i]) return;
    const cost = R.UpCost(i, lv);
    if (r.money < cost) { G.hud.toast('돈이 부족하다 ($' + cost + ')'); Sfx.play('buzz', 0.4); return; }
    r.money -= cost; r.up[i]++;
    G.hud.toast('구매: ' + R.UpName[i]); Sfx.at('vend', V(6.5, 1, 5.5), 1);
    if (i === 3) G.player.hp = G.player.maxHp;
  }
  pullLever() {
    if (!this.canPullLever()) return;
    const r = G.run;
    if (r.spun) r.up[4]--;
    const res = [0, 1, 2].map(() => Math.floor(Math.random() * 8));
    G.slot.spin(res, () => this.spinResult(res));
  }
  spinResult(res) {
    const r = G.run;
    r.theme = R.Reel0[res[0]]; r.mod = R.Reel1[res[1]]; r.mult = R.Reel2[res[2]]; r.spun = true;
    const win = r.bets[r.theme] * R.BetPayout;
    let lost = 0; for (let i = 0; i < 4; i++) if (i !== r.theme) lost += r.bets[i];
    if (win > 0) { r.money += win; G.hud.toast('베팅 적중! +$' + win); Sfx.at('cash', V(0, 1.2, 7.5), 1); }
    else if (lost > 0) G.hud.toast('베팅 실패 -$' + lost);
    r.bets = [0, 0, 0, 0];
    G.hud.title(R.ThemeNames[r.theme] + ' · ' + R.ModName(r.mod) + ' · x' + r.mult, R.ModDesc(r.mod), 4);
    const lines = ['아파트라... 거기 주민들은 아직 이사를 안 갔어.', '야근 사무실. 부장님한테 인사 잘 하고. 뛰지 마. 그분은 발소리를 싫어해.', '수영장. 물 위에 떠 있는 건 건드리지 마.', '정거장. 산소는... 아마 있을 거야.'];
    const extra = r.mult >= 3 ? ' 그리고 잭팟이다. 살아서만 오면 세 배.' : r.mod === 'dark' ? ' 아, 거기 전기세를 안 냈더라.' : r.mod === 'horde' ? ' 오늘은 손님이 많네.' : '';
    this.say(lines[r.theme] + extra, r.mult >= 3 ? 'shock' : (r.mod === 'none' ? 'idle' : 'grin'));
  }
  // ---------------------------------------------------------------- items
  pickup(it) {
    if (it.holder >= 0 || it.gone) return;
    it.holder = 0; G.player.addItem(it); it.hold(G.player.hand, false);
  }
  drop(it, pos, rot) { G.player.removeItem(it); it.place(pos, rot); }
  mobEat(m, it) { m.stash.push(it.id); it.obj.visible = false; it.holder = 1000 + m.id; Sfx.at('slurp', it.obj.position, 1); }
  mobDropStash(m) {
    for (const id of m.stash) {
      const it = G.items.get(id); if (!it) continue;
      const p = this.groundUnder(m.pos.clone().add(V(rand(-1, 1), 0.5, rand(-1, 1))));
      it.gone = false; it.place(p, rand(0, 6.28));
    }
    m.stash = [];
  }
  hurt(amount, from) { G.player.hurt(amount, from, false); }
  shove(origin, dir) {
    Sfx.at('shove', origin.clone().add(dir), 0.8);
    if (!G.level) return;
    for (const m of G.level.mobs) {
      const to = m.pos.clone().add(V(0, 1, 0)).sub(origin);
      if (to.length() < 2.4 && dir.angleTo(to) < 50 * DEG) { m.stunBy(2.5, origin); Sfx.at('bonk', m.pos, 1); G.shake(0.3); }
    }
  }
  noise(pos, radius) { if (G.level) for (const m of G.level.mobs) if (m.type === 'boss' && m.pos.distanceTo(pos) < radius) m.heard = pos.clone(); }
  localDied() { G.run.deaths++; }
  pressButton() {
    if (G.riding || G.cinematic) return;
    if (G.phase === 'roof') {
      if (!G.run.spun) { G.elevator.pressButton(); this.say('레버부터 당겨. 목적지 없이 내려가면 나도 책임 못 져.', 'angry'); return; }
      if (G.slot && G.slot.spinning) return;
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
    this.run(() => this.ride(down, seed, r.theme, r.mod, r.mult, r.floorNum, baseId));
  }
  async ride(down, seed, theme, mod, mult, floorNum, baseId) {
    G.riding = true;
    const E = G.elevator;
    E.pressButton();
    await this.wait(0.3);
    E.setDoors(false);
    while (!E.doorsClosed) await this.frame();
    await this.wait(0.3);
    Sfx.play('lurch', 0.9); G.shake(0.7);
    E.streakOn = true; E.streakDir = down ? 1 : -1;
    const travel = 5.5, fromF = down ? 0 : floorNum + 1, toF = down ? floorNum + 1 : 0;
    let swapped = false, nextRattle = 0;
    await this.frames(travel, (t, dt) => {
      const k = t / travel, s = k * k * (3 - 2 * k);
      const cur = lerp(fromF, toF, s);
      E.needleFloor = cur;
      this.rideLabel = Math.round(cur) === 0 ? 'R' : 'B' + Math.round(cur);
      E.shake = Math.max(E.shake, 0.18 + 0.08 * Math.sin(t * 9));
      if (t >= nextRattle) { nextRattle += 1.1; Sfx.play('rattle', 0.5, rand(0.9, 1.1)); E.shake = 0.5; }
      if (Math.random() < dt * 0.8) E.flicker = 0.25;
      if (!swapped && t > 2.2) { swapped = true; this.swapWorld(down, seed, theme, mod, mult, floorNum, baseId); }
    });
    E.streakOn = false; E.needleFloor = toF;
    Sfx.play('brake', 0.9); G.shake(0.6);
    await this.wait(0.6);
    Sfx.play('ding', 1);
    await this.wait(0.4);
    if (down) {
      this.floorTime = R.FloorTime + 30 * G.run.up[5];
      G.hud.title('B' + (floorNum + 1) + '  ' + R.ThemeNames[theme], R.ModName(mod) + '  ·  가치 x' + (Math.round(R.ModValue(mod) * mult * 10) / 10), 4.5);
    }
    E.setDoors(true);
    if (down) G.fx.dust(V(0, 0.3, 2.2));
    G.riding = false;
    if (!down) await this.arriveRoof();
  }
  swapWorld(down, seed, theme, mod, mult, floorNum, baseId) {
    const E = G.elevator, p = G.player;
    Item.clearAll(it => E.inside(it.holder >= 0 && it.holder < 1000 ? p.pos : it.obj.position) && it.holder < 1000);
    if (down) {
      this.destroyRoof();
      G.phase = 'floor';
      this.buildFloor(theme, mod, mult, seed, floorNum, baseId);
      if (!E.inside(p.pos)) p.teleport(E.spawnPoint(0), 0);
      p.flashOn = true;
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
    let value = 0, count = 0;
    for (const it of [...G.items.values()]) {
      const inHand = it.holder === 0; const pos = inHand ? p.pos : it.obj.position;
      if (E.inside(pos) && it.holder < 1000) { value += it.value; count++; p.removeItem(it); it.remove(); }
    }
    r.floorNum++; r.floorInCycle++;
    r.money += value; r.cycleEarned += value; r.totalEarned += value; r.sold += count; r.spun = false;
    if (value > 0) { Sfx.play('cash', 1); G.hud.title('판매 +$' + value, count + '개 회수  ·  할당량 $' + r.cycleEarned + ' / $' + r.quota, 4); }
    else G.hud.title('빈손', '아무것도 못 가져왔다', 3);
    await this.wait(2.2);
    if (value === 0) this.say('빈손이야? 내가 엘리베이터 전기세를 얼마나 내는지 알아?', 'angry');
    else if (value < 80) this.say('$' + value + '... 고물상은 좋아하겠네.', 'idle');
    else this.say('$' + value + '. 나쁘지 않아. 계속 내려가.', 'wink');
    if (r.floorInCycle >= R.FloorsPerQuota) { await this.wait(4); await this.settle(); }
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
      const bonus = 40 + Math.floor((r.cycleEarned - r.quota) / 5);
      r.quotaIdx++;
      if (r.quotaIdx >= R.Quotas.length) { await this.winScene(); return; }
      r.money += bonus; r.quota = R.Quota(r.quotaIdx, 1); r.cycleEarned = 0; r.floorInCycle = 0;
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
    this.say('축하해. 승진이다. 이제 네가 이 기계를 돌리는 쪽이야.', 'wink');
    G.hud.title('승진!', '할당량 ' + R.Quotas.length + '회 연속 달성', 8);
    Sfx.play('jackpot', 1);
    if (G.slot) G.slot.flashBulbs(10);
    for (let i = 0; i < 12; i++) { G.fx.firework(V(rand(-15, 15), rand(12, 22), rand(8, 30))); Sfx.play('firework', 0.6, rand(0.8, 1.2)); await this.wait(0.6); }
    await this.wait(1);
    await this.frames(1.5, t => { G.retro.fade = t / 1.5; });
    this.summary('승진 통지서', '#ffd959');
  }
  summary(head, color) {
    const r = G.run;
    G.hud.show(false); showTouch(false);
    G.hud.center(head + '\n\n내려간 층 ' + r.floorNum + '  ·  총 판매 $' + r.totalEarned + '\n회수한 물건 ' + r.sold + '개  ·  사망 ' + r.deaths + '회\n\n' + (G.touch ? '(탭하면 메뉴로)' : '(클릭하면 메뉴로)'), 9999, color, true);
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
