// Story + happenings: recorder tapes (12-part mystery), manager story beats, B13 phone calls / ghost stop,
// elevator breakdowns, random in-floor incidents, casino visit events and the two-way finale.
import * as THREE from 'three';
import { G } from './ctx.js';
import { spawn, spawnPart, rand, clamp, lerp } from './assets.js';
import { Sfx } from './audio.js';
import * as R from './rules.js';
import { Item } from './level.js';
import { Mob } from './mob.js';
import { addInteract } from './world.js';
import { keys } from './player.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ------------------------------------------------------------------ script
export const TAPES = [
  ['녹음 1. 1기 정비반 반장 오민수. 오늘부터 이 빌딩 지하 정비를 맡았다.', '지배인 말로는 층이 매일 바뀐다나. 농담이겠지.'],
  ['녹음 2. 농담이 아니었다. 어제 아파트였던 B2가 오늘은 사무실이다.', '숫자판엔 B13까지 있는데, 버튼은 B12까지밖에 없다.'],
  ['녹음 3. 층을 정하는 건 슬롯머신이다.', '그때 레버를 당긴 지배인은... 아직 사람 얼굴이 있었다.'],
  ['녹음 4. 경비원들은 붕대로 눈을 감고 소리만 듣는다.', '가까이서 봤다. 우리랑 똑같은 작업복 단추가 달려 있었다.'],
  ['녹음 5. 할당량을 못 채운 2조가 해고됐다. 엘리베이터째로 떨어졌다.', '다음 날, 아래층 경비원이 딱 두 명 늘었다.'],
  ['녹음 6. 지배인 머리가 점점 네모나진다. 말할 때 화면처럼 줄이 간다.', '본인은 모르는 것 같다.'],
  ['녹음 7. 이건 도둑질이 아니다. 슬롯이 돌 때마다 세상 어딘가 한 곳이 통째로 삼켜진다.', '우리가 줍는 건 거기 살던 사람들 물건이다.'],
  ['녹음 8. B13에 다녀왔다. 거긴 층이 아니다.', '톱니랑 동전이 끝없이 돈다. 슬롯머신의 배 속이었다.'],
  ['녹음 9. 계약서를 읽었다. 할당량은 끝이 없다. 채우면 다음 할당량이 더 커질 뿐.', '기계는 배가 부르지 않는다. 그래서 이 빌딩은 계속 내려간다.'],
  ['녹음 10. 조원들이랑 약속했다. 누가 해고되든, 남은 사람이 계속 내려가서 테이프를 남기자고.', '이걸 들으면 너도 하나 남겨. 다음 조를 위해서.'],
  ['녹음 11. 지배인이 내 녹음을 들었다. 웃으면서 그러더라.', '"다들 언젠가 내 자리로 와." 책상 위에 펜이 놓여 있었다.'],
  ['녹음 12. 이걸 듣는 너. 나는 결국 서명했다.', '미안하다. 지금 네 앞의 그 TV가 나야. ...조심해서 내려가.'],
];
// manager beat after the n-th return (index = floors done - 1), [line if no tape this floor, line if a tape was found]
const BEATS = [
  ['참, 아래서 낡은 녹음테이프 보이면 나한테 줘. 고물이지만 내가 모아.', '테이프를 주웠다고? ...그거 나한테 줘. 들을 필요 없어.'],
  ['숫자판에 B13? 장식이야. 버튼 없는 층은 없는 층이지.', '그 녹음 속 목소리? 퇴사한 직원이야. 말이 많았지.'],
  ['첫 할당량 통과. 기계가 너를 마음에 들어 해.', '테이프 또 들었지? 표정 보면 알아. 화면이 없어도 눈치는 있어.'],
  ['경비원들한테 말 걸지 마. 대답은 샷건으로 해.', '단추? 작업복은 다 똑같이 생겼어. 우연이야.'],
  ['오늘 슬롯 소리가 이상해. 배가 고픈가 봐.', '해고는 회사 방침이야. 나도 마음 아팠어. ...진짜로.'],
  ['내 화면에 줄 가는 거? 노이즈야. 만지지 마.', '내 머리가 어떻게 생겼든 너랑 무슨 상관이야.'],
  ['두 번째 할당량까지 왔네. 예전 반장도 여기까진 왔었지.', '삼켜진 곳들? 손님들이 원해서 판 거야. 계약서에 다 있어.'],
  ['엘리베이터가 혼자 B13에 서도 내리지 마. 절대.', '...B13 얘기는 하지 말자. 기계가 듣는다.'],
  ['할당량이 끝이 없냐고? 회사가 끝이 없으니까.', '승진이 뭐가 나빠? 따뜻하고, 배고프지도 않아. 화면만 좀 깜빡일 뿐이지.'],
  ['슬롯 쪽 너무 오래 쳐다보지 마. 기계도 너를 본다.', '테이프 남기자는 약속? 하하. 다들 그 말 하더라.'],
  ['여기까지 버틴 조는 오랜만이야. 기계가 너희 이름을 외우기 시작했어.', '그 목소리... 그래. 그게 나였어. 오래전 일이야.'],
];
export const MEMOS = [
  '메모: 사무실 부장님 앞에서 뛰지 마라. 뛰면 따라 뛴다. -3조',
  '메모: 수영장 해파리는 손전등을 싫어함. 아마도. -7조',
  '메모: 금 간 인형이 웃으면 바로 엘리베이터로 튀어. 진심임.',
  '메모: B13에 섰을 때 밖에 있던 거, 나랑 똑같이 생겼었다.',
  '메모: 지배인한테 생일 물어보지 마. 화면이 꺼짐.',
  '메모: 동전 소리 = 경비원 집합 신호. 줍고 바로 숨어라.',
  '메모: 하늘섬에서 떨어지면 1층 카지노 천장에서 떨어진다는 소문. 확인한 사람 없음.',
  '메모: 정전 때 비상등 밑이 제일 안전하다. 경비원도 그걸 안다.',
  '메모: 자판기 반값 이벤트는 지배인이 발로 차서 생기는 거임.',
  '메모: 우리 조 막내가 경비원이 됐다. 아직 휘파람 부는 버릇이 남아 있다.',
  '메모: 슬롯 레버를 당길 때 기도하면 확률이 오른다. (아님)',
  '메모: 유령 대원이 주는 금덩이는 진짜다. 유령은 가짜일지도.',
];
const CALLS = [
  '...거기 누구 있어? 이 번호로 전화가 된 건 처음이야.',
  'B13 버튼은 없어. 그래도 엘리베이터는 가끔 거기 서. 문이 열려도 내리지 마.',
  '지배인 말을 다 믿지 마. 그 사람도 예전엔 우리였어.',
  '할당량은 끝나지 않아. 그러니까 서로 버리지 마. 같이 내려가.',
  '테이프를 모아. 열두 개 다 들으면... 기계가 왜 배고픈지 알게 돼.',
];
const CALL_AT = { 1: 0, 4: 1, 6: 2, 8: 3, 10: 4 };   // down-ride floorNum -> call index
const B13_AT = new Set([3, 7]);                    // guaranteed ghost stops on these down rides

const PA = (line, dur) => { Sfx.play('ding', 0.6, 0.8); G.hud.say('사내 방송', line, dur || 3.5 + line.length * 0.06); };

// ------------------------------------------------------------------ helpers
function savedTapes() { try { return new Set(JSON.parse(localStorage.getItem('updown_tapes') || '[]')); } catch (e) { return new Set(); } }
function saveTape(i) { try { const s = savedTapes(); s.add(i); localStorage.setItem('updown_tapes', JSON.stringify([...s])); } catch (e) {} }
let uid = 900000;
function customItem(def, value, pos, mesh) {
  const it = new Item(uid++, G.level ? G.level.theme : 0, def, value, pos, rand(0, 6.28));
  if (mesh) {
    while (it.obj.children.length) it.obj.remove(it.obj.children[0]);
    it.obj.add(mesh);
    const b = new THREE.Box3().setFromObject(mesh); const s = b.getSize(V(0, 0, 0));
    it.size = V(Math.max(0.36, s.x), Math.max(0.3, s.y), Math.max(0.36, s.z)); it.cy = (b.min.y + b.max.y) / 2;
  }
  return it;
}
function halo(color, size) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  sp.scale.setScalar(size); return sp;
}
const GOLD = () => new THREE.MeshStandardMaterial({ color: 0xffc830, metalness: 0.9, roughness: 0.25, emissive: 0x8a5a00, emissiveIntensity: 0.6 });

// far floor spots (away from the lift)
function farSpots(L, minD = 6) {
  if (L.a) return L.a.spots.filter(s => !s.isl.start).map(s => s.p.clone());
  const dist = L.distanceField(L.nodeAt(V(0, 0, 3)));
  const out = [...L.nodes.values()].filter(nd => !nd.stair && !nd.blocked && (dist.get(nd.id) ?? 0) >= minD).map(nd => nd.p.clone());
  return out.length ? out : [...L.nodes.values()].map(nd => nd.p.clone());
}

// ------------------------------------------------------------------ story
export class Story {
  constructor() { G.story = this; this.crt = ''; this.gravity = null; this.updaters = []; this.reset(); }
  reset() { this.crt = ''; this.gravity = null; this.updaters = []; this.ghost = null; this.order = null; this.sale = 1; this.tapeThisFloor = false; }
  update(dt, t) { for (const u of [...this.updaters]) if (u(dt, t) === false) this.updaters.splice(this.updaters.indexOf(u), 1); }
  price(s) { return Math.max(1, Math.round(s.price * this.sale)); }
  get ok() { return G.phase === 'floor' && G.level && !G.riding; }

  // ---------------------------------------------------------------- run start
  async intro() {
    G.hud.title('UP&DOWN 빌딩', '30년 전, 1기 정비반은 지하 13층에서 사라졌다.\n오늘부터 네가 2기다.', 6);
    Sfx.play('sting', 0.4);
  }

  // ---------------------------------------------------------------- floor start: order + tape + scheduled happenings
  onFloorStart() {
    const L = G.level, r = G.run; if (!L) return;
    this.tapeThisFloor = false; this.gravity = null;
    // 1) the manager's order: one loot kind on this floor sells x3
    const kinds = [...new Set([...G.items.values()].filter(it => !it.hidden && it.holder < 0).map(it => it.defId))];
    if (kinds.length) {
      const id = pick(kinds); this.order = id;
      let name = '';
      for (const it of G.items.values()) if (it.defId === id) { it.tags.add('order'); name = it.name; }
      this.orderName = name;
      G.game.run(async () => { await G.game.wait(5.5); if (!this.ok) return; PA('지배인 특별 주문: "' + name + '" 가져오면 세 배로 쳐준다.'); });
    } else this.order = null;
    // 2) the next recorder tape
    {
      const memo = r.tapeNext >= TAPES.length;
      const spots = farSpots(L, 7); const p = pick(spots);
      if (!L.a) p.y = L.groundUnder(p.clone().add(V(0, 1.2, 0)));
      const cas = spawnPart('Ext_house', 'Loot_cassette', null) || new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.12), new THREE.MeshStandardMaterial({ color: 0x222222 }));
      const g = new THREE.Group(); g.add(cas);
      cas.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(0xff8a20); o.material.emissiveIntensity = 0.5; } });
      const h = halo(0xffa040, 0.9); h.position.y = 0.15; g.add(h);
      const it = customItem({ id: 'tape', name: memo ? '낡은 메모' : '녹음테이프 #' + (r.tapeNext + 1), w: 1, heavy: false, tags: ['story'] }, memo ? 15 : 0, p, g);
      it.tapeIdx = memo ? -1 : r.tapeNext;
      this.updaters.push((dt, t) => { if (it.gone || it.holder >= 0) return false; h.material.opacity = 0.55 + Math.sin(t * 4) * 0.35; });
    }
    // 3) happenings
    const n = r.floorNum === 0 ? 1 : (r.floorNum < 6 ? 2 : 3);
    const pool = this.eventPool(L);
    const chosen = shuffle(pool).slice(0, n);
    let at = rand(35, 60);
    for (const ev of chosen) {
      const when = at; at += rand(55, 90);
      G.game.run(async () => { await G.game.wait(when); if (!this.ok || G.level !== L) return; await this['ev_' + ev](L); });
    }
  }
  eventPool(L) {
    const t = L.tname, p = ['golden', 'coins', 'ghost', 'quake', 'patrol', 'sale'];
    if (t !== 'aero') p.push('blackout');
    if (t !== 'space' && t !== 'aero') p.push('gravity');
    return p;
  }
  // ---- events (each is self-contained and checks it is still on this floor)
  async ev_blackout(L) {
    PA('...치직... 전력 공급이 불안정합니다. 직원 여러분은 침착하게...', 3);
    await G.game.wait(1.6); if (G.level !== L) return;
    L.blackout = true; Sfx.play('clunk', 1); G.shake(0.3); G.hud.center('정전', 2, '#ff9a40');
    if (!G.run.own.flashlight) G.hud.toast('손전등이 없다... 비상등만 믿어야 한다.');
    await G.game.wait(25); if (G.level !== L) return;
    L.blackout = false; Sfx.play('buzz', 0.6); G.hud.toast('전기가 돌아왔다.');
  }
  async ev_golden(L) {
    const defs = R.Loot[L.theme].filter(d => d.w < 3);
    const def = pick(defs); const p = pick(farSpots(L, 6)); if (!L.a) p.y = L.groundUnder(p.clone().add(V(0, 1.2, 0)));
    const it = new Item(uid++, L.theme, Object.assign({}, def, { name: '황금 ' + def.name, tags: ['noisy'] }), Math.round(rand(220, 360) * L.mult), p, rand(0, 6.28));
    it.obj.traverse(o => { if (o.isMesh) o.material = GOLD(); });
    const h = halo(0xffe070, 1.4); h.position.y = 0.3; it.obj.add(h);
    PA('황금 손님 이벤트! 이 층 어딘가에 황금 ' + def.name + '이(가) 나타났습니다. ...시끄러워서 다들 알 거예요.');
    Sfx.play('jackpot', 0.5);
    this.updaters.push((dt, t) => { if (it.gone) return false; h.material.opacity = 0.6 + Math.sin(t * 5) * 0.3; if (G.level === L && it.holder < 0 && Math.random() < dt * 0.4) G.game.noise(it.pos, 12, 'gold'); });
  }
  async ev_coins(L) {
    const P = G.player.pos.clone();
    G.hud.center('천장에서 뭔가 쏟아진다!', 2, '#ffd040'); Sfx.play('rattle', 0.9); G.shake(0.4);
    for (let k = 0; k < 6; k++) {
      await G.game.wait(0.25); if (G.level !== L) return;
      const p = P.clone().add(V(rand(-3, 3), 0, rand(-3, 3)));
      if (!L.a) { p.y = L.groundUnder(p.clone().add(V(0, 1.5, 0))); if (p.y < P.y - 2) p.copy(P); } else p.copy(P).add(V(rand(-1, 1), 0, rand(-1, 1)));
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.16, 10), GOLD()); m.position.y = 0.08; m.geometry.userData.own = true;
      customItem({ id: 'coin', name: '동전 주머니', w: 1, heavy: false, tags: [] }, Math.round(rand(10, 22) * L.mult), p, m);
      Sfx.at('chip', p, 0.8, rand(0.9, 1.3)); G.fx.burst(p.clone().add(V(0, 0.4, 0)), 0xffd040, 8, 2, 0.4, 0.05, 6, 0.1);
    }
    G.game.noise(P, 16, 'coins');
    await G.game.wait(1.5); if (G.level === L) PA('...방금 그 소리, 경비실에서도 들렸습니다.');
  }
  async ev_ghost(L) {
    const P = G.player.pos;
    let spot = L.randomNodeNear(P, 10); if (spot.distanceTo(P) < 4) spot = L.randomNodeNear(P, 14);
    if (L.a) spot = P.clone().add(V(rand(-5, 5), 0, rand(-5, 5)));
    const gh = spawn('Crew', L.root); gh.position.copy(spot);
    const mat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    gh.traverse(o => { if (o.isMesh) o.material = mat; });
    Sfx.play('giggle', 0.5, 0.6); G.hud.toast('...누군가 서 있다. 반투명하다.');
    let st = 0, fade = 1;
    const lines = ['날 따라 하지 마... 서명하지 마...', '이건 내가 못 가져간 거야. 너 가져.', '할당량... 할당량...', '경비원 셋째 놈, 그거 우리 조 막내야.'];
    this.updaters.push((dt, t) => {
      if (G.level !== L) return false;
      const d = gh.position.distanceTo(G.player.pos);
      gh.rotation.y = Math.atan2(G.player.pos.x - gh.position.x, G.player.pos.z - gh.position.z);
      gh.position.y = spot.y + 0.1 + Math.sin(t * 2) * 0.08;
      mat.opacity = (0.25 + Math.sin(t * 7) * 0.08) * fade;
      if (st === 0 && d < 4) {
        st = 1; G.hud.say('1기 대원의 유령', pick(lines), 4); Sfx.play('sting', 0.5); G.retro.flash(0x60c0ff, 0.25);
      }
      if (st === 1) { fade -= dt * 0.5; if (fade <= 0) {
        L.root.remove(gh);
        const it = new Item(uid++, L.theme, Object.assign({}, pick(R.Loot[L.theme].filter(x => x.w < 3)), {}), 0, V(spot.x, L.a ? spot.y : L.groundUnder(spot.clone().add(V(0, 1.2, 0))), spot.z), 0);
        it.value = Math.round(rand(90, 160) * L.mult); it.obj.traverse(o => { if (o.isMesh) o.material = GOLD(); }); it.name = '유령의 ' + it.name;
        return false; } }
    });
  }
  async ev_quake(L) {
    PA('지진입니다! 깨지기 쉬운 물건은 꼭 붙드세요!', 2.5);
    await G.game.wait(1); if (G.level !== L) return;
    Sfx.play('thunder', 0.9); G.flickerAll = 3;
    let broke = 0;
    await G.game.frames(3, (t, dt) => {
      G.shake(0.9); if (Math.random() < dt * 6) G.fx.dust(G.player.pos.clone().add(V(rand(-3, 3), 2.6, rand(-3, 3))));
      if (Math.random() < dt * 0.6) for (const it of G.player.bag) if (it && it.tags.has('fragile') && !it.broken && Math.random() < 0.5 && it.breakIt()) broke++;
    });
    G.flickerAll = 0;
    G.game.noise(G.player.pos, 30, 'quake');
    for (const m of L.mobs) m.stun = Math.max(m.stun, 2.5);
    G.hud.toast(broke ? '흔들림에 물건이 깨졌다.' : '몹들도 휘청거렸다. 지금이 기회다.');
  }
  async ev_patrol(L) {
    if (L.mobs.length >= 9) return;
    const type = L.flooded ? 'jelly' : (L.tname === 'aero' ? 'drone' : 'hunter');
    PA(type === 'hunter' ? '경비원 교대 시간입니다. 새 경비원이 순찰을 시작합니다.' : '경고: 이 층에 새 손님이 입장했습니다.');
    Sfx.play('siren', 0.4);
    const p = pick(farSpots(L, 8));
    const m = new Mob(60 + L.mobs.length, type, p, L); L.mobs.push(m);
    G.game.danger(3);
  }
  async ev_gravity(L) {
    PA('...치직... 중력 장치 점검 중입니다. 잠시 몸이 가벼워집니다.', 3);
    await G.game.wait(1.5); if (G.level !== L) return;
    this.gravity = 5; Sfx.play('whoosh', 0.8, 0.6); G.retro.flash(0x8060ff, 0.3); G.hud.center('무중력 고장!', 2, '#b090ff');
    G.player.vel.y += 4;
    await G.game.wait(20); this.gravity = null; if (G.level === L) { G.hud.toast('중력이 돌아왔다. 착지 조심!'); Sfx.play('clunk', 0.7); }
  }
  async ev_sale(L) {
    const kinds = [...new Set([...G.items.values()].filter(it => !it.hidden && it.holder < 0 && !it.tags.has('order') && it.defId !== 'tape' && it.defId !== 'coin').map(it => it.defId))];
    if (!kinds.length) return this.ev_coins(L);
    const id = pick(kinds); let name = '';
    for (const it of G.items.values()) if (it.defId === id) { it.tags.add('order'); name = it.name; }
    PA('긴급 추가 주문! 손님이 "' + name + '"을(를) 찾습니다. 이것도 세 배.');
  }

  // ---------------------------------------------------------------- pickups
  onPickup(it) {
    if (!it.tags.has('story')) return false;
    const r = G.run, idx = it.tapeIdx;
    it.remove();
    if (idx < 0) { r.money += 15; Sfx.play('pickup', 0.6); G.hud.say('낡은 메모', pick(MEMOS), 5); G.hud.toast('메모 사이에 $15가 끼어 있었다'); return true; }
    r.tapeNext = Math.max(r.tapeNext, idx + 1); r.tapes = (r.tapes || 0) + 1; this.tapeThisFloor = true; saveTape(idx);
    Sfx.play('click', 0.7); Sfx.play('blip', 0.5, 0.7);
    G.hud.toast('녹음테이프 ' + (idx + 1) + '/12 재생');
    G.game.run(async () => {
      const [a, b] = TAPES[idx];
      G.hud.say('녹음 · 오민수 반장', a, 5); await G.game.wait(5.2);
      G.hud.say('녹음 · 오민수 반장', b, 5);
    });
    return true;
  }
  saleValue(it) { return it.tags.has('order') ? it.value * 3 : it.value; }

  // ---------------------------------------------------------------- rides
  rideEvent(down, floorNum) {
    if (down && B13_AT.has(floorNum)) return 'b13';
    if (down && CALL_AT[floorNum] !== undefined) return 'call';
    if (floorNum >= 1 && Math.random() < 0.22) return 'stall';
    if (down && floorNum >= 2 && Math.random() < 0.08) return 'b13';
    return null;
  }
  async runRideEvent(ev, down, floorNum) {
    if (ev === 'call') return this.call(CALL_AT[floorNum]);
    if (ev === 'stall') return this.stall();
    if (ev === 'b13') return this.b13();
  }
  async call(i) {
    const E = G.elevator;
    for (let k = 0; k < 3; k++) { this.crt = k % 2 ? '' : '수신 중\nB13'; Sfx.play('blip', 0.7, 1.4); await G.game.wait(0.45); }
    this.crt = '통화 중\nB13 ???'; E.flicker = 0.4;
    G.hud.say('???', CALLS[i], 5.5); await G.game.wait(5.8);
    Sfx.play('click', 0.6); this.crt = '';
  }
  async stall() {
    const E = G.elevator, g = G.game;
    Sfx.play('snap', 0.9); G.shake(1.2); E.flicker = 3; E.streakOn = false;
    G.retro.flash(0xff2010, 0.3);
    const alarm = Sfx.loop('alarm', 0.4);
    this.crt = '고장\n재가동 필요';
    G.hud.center('엘리베이터 고장!', 2.5, '#ff4a30');
    await g.wait(1.2);
    g.say(pick(['아 또 그러네. 버튼 막 눌러봐. 그게 정식 수리법이야.', '진정해. 이 엘리베이터는 아직 한 번도... 음, 두 번밖에 안 떨어졌어.', '거기 갇혔어? 시간은 계속 가는 거 알지?']), 'grin');
    let n = 0; const need = 8; let tt = 0, prev = !!keys.KeyE;
    while (n < need && tt < 9) {
      const dt = await g.frame(); tt += dt;
      const now = !!keys.KeyE; const edge = now && !prev; prev = now;
      if (edge) { n++; E.pressButton(); G.shake(0.3); Sfx.play('button', 0.6, 0.9 + n * 0.05); }
      G.hud.prompt('[E 연타] 재가동  ' + '■'.repeat(n) + '□'.repeat(need - n), -1);
      E.shake = 0.15;
    }
    G.hud.prompt('', -1);
    // small free fall, then the brake catches
    Sfx.play('fall', 0.7); E.streakOn = true; E.streakDir = 3;
    await g.frames(0.9, () => { E.shake = 1.0; G.retro.staticAmt = 0.25; });
    alarm.stop(); G.retro.staticAmt = 0;
    Sfx.play('brake', 1); G.shake(1.3); E.streakOn = true; E.flicker = 0.4; this.crt = '';
    G.hud.toast('다시 움직인다...');
  }
  async b13() {
    const g = G.game, E = G.elevator;
    const prevLabel = g.rideLabel;
    Sfx.play('brake', 0.9); G.shake(0.7); E.streakOn = false;
    g.rideLabel = 'B13'; this.crt = 'B13\n\n\n'; E.needleFloor = 13;
    await g.wait(0.8);
    // hide the current world and build the machine belly outside the doors
    const hidden = []; for (const o of [g.roof, G.level && G.level.root]) if (o && o.visible) { o.visible = false; hidden.push(o); }
    const fog = G.scene.fog, fogC = fog.color.getHex(), fogD = fog.density, bg = G.scene.background;
    fog.color.set(0x140202); fog.density = 0.09; G.scene.background = new THREE.Color(0x050000);
    const root = new THREE.Group(); G.scene.add(root);
    const dark = new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 0.9 });
    const fl = new THREE.Mesh(new THREE.BoxGeometry(14, 0.2, 18), dark); fl.position.set(0, -0.1, 10.7); root.add(fl);
    const gold = new THREE.MeshStandardMaterial({ color: 0xb08020, metalness: 0.9, roughness: 0.35 });
    const gears = [];
    for (let k = 0; k < 7; k++) {
      const gr = new THREE.Mesh(new THREE.TorusGeometry(rand(1.2, 2.6), 0.25, 6, 12), gold);
      gr.position.set(rand(-6, 6), rand(1, 5), rand(8, 18)); gr.rotation.y = rand(-0.5, 0.5); root.add(gr); gears.push([gr, rand(-1, 1)]);
    }
    const coinM = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 10), gold);
    for (let k = 0; k < 40; k++) { const c = coinM.clone(); c.position.set(rand(-5, 5), 0.02, rand(3, 16)); c.rotation.set(rand(-0.3, 0.3), rand(0, 6), 0); root.add(c); }
    const lamp = new THREE.PointLight(0xff2010, 14, 14, 1.3); lamp.position.set(0, 3, 6); root.add(lamp);
    const fig = spawn('Crew', root); fig.position.set(0.2, 0, 8); fig.rotation.y = Math.PI;
    const black = new THREE.MeshBasicMaterial({ color: 0x020101 }); fig.traverse(o => { if (o.isMesh) o.material = black; });
    const eyeM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const x of [-0.06, 0.06]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), eyeM); e.position.set(x, 1.38, -0.17); fig.add(e); }
    const spin = (dt) => { for (const [gr, s] of gears) gr.rotation.z += dt * s; };
    G.cinematic = true;
    Sfx.play('ding', 0.8, 0.6); E.setDoors(true);
    await g.frames(2.6, (t, dt) => spin(dt));
    G.hud.say('???', pick(['...내려오지 말랬잖아.', '...너도 서명할 거야?', '...렌치... 잊지 마...']), 3);
    await g.frames(1.6, (t, dt) => { spin(dt); lamp.intensity = Math.random() < 0.3 ? 2 : 14; });
    fig.position.z = 2.6; lamp.intensity = 20; Sfx.play('sting', 1); G.retro.flash(0xff0000, 0.4); G.shake(1);
    await g.wait(0.35);
    E.setDoors(false); Sfx.play('door_close', 1);
    while (!E.doorsClosed) { const dt = await g.frame(); spin(dt); }
    G.scene.remove(root); root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    fog.color.setHex(fogC); fog.density = fogD; G.scene.background = bg;
    for (const o of hidden) o.visible = true;
    G.cinematic = false; this.crt = '';
    g.rideLabel = prevLabel;
    Sfx.play('lurch', 0.8); E.streakOn = true; G.shake(0.6);
    G.run.b13 = (G.run.b13 || 0) + 1;
  }

  // ---------------------------------------------------------------- casino visit
  async onRoofReturn(value) {
    const r = G.run, g = G.game;
    this.sale = 1;
    await g.wait(4.2);
    const beat = BEATS[Math.min(r.floorNum - 1, BEATS.length - 1)];
    const line = beat && (this.tapeThisFloor ? beat[1] : beat[0]);
    if (G.phase !== 'roof') return;
    if (line) { g.say(line, this.tapeThisFloor ? 'angry' : 'idle'); await g.wait(4 + line.length * 0.06); }
    if (r.floorInCycle >= R.FloorsPerQuota) return;   // settle follows
    if (G.phase !== 'roof' || G.riding) return;
    if (Math.random() < 0.5) {
      const ev = pick(['tax', 'lucky', 'sale', 'tip', 'jackpot']);
      if (ev === 'tax' && r.money > 40) { const t = Math.round(r.money * 0.1); r.money -= t; g.say('세무 조사다. 수수료 10% 떼 간다. $' + t + '. 불만은 기계한테 말해.', 'grin'); Sfx.play('chip', 0.8); }
      else if (ev === 'lucky') { r.own.ticket++; g.say('오늘의 행운 손님! 재추첨권 한 장 공짜. 기계 기분이 좋은가 봐.', 'wink'); Sfx.play('ding_win', 0.6); }
      else if (ev === 'sale') { this.sale = 0.5; g.say('자판기가 고장 나서 이번만 반값이야. 다음 층 가면 원상복구.', 'shock'); if (G.vending) Sfx.play('vend', 0.6); }
      else if (ev === 'tip') { const t = 20 + r.quotaIdx * 15; r.money += t; g.say('바텐더가 팁을 남겼어. $' + t + '. ...이 카지노엔 바텐더가 없는데.', 'shock'); Sfx.play('cash', 0.7); }
      else if (ev === 'jackpot') { g.say('잭팟 데이! 다음 슬롯은 돈 배율 최소 2배 보장.', 'grin'); r.minMult = 2; if (G.slot) G.slot.flashBulbs(3); Sfx.play('jackpot', 0.5); }
    }
  }

}
