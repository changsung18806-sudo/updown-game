// Game rules v4: 5 floor concepts, slot reels = map / mob rate / money multiplier, deep loot, shop.
export const Themes = ['house', 'office', 'pool', 'space', 'aero'];
export const ThemeNames = ['폐 아파트', '야근 사무실', '침수 수영장', '버려진 정거장', '하늘섬 아쿠아리움'];
export const ThemeShort = ['아파트', '사무실', '수영장', '정거장', '하늘섬'];
export const ThemeConcept = ['평범한 중력. 위층과 아래층이 계단으로 이어진다.', '평범한 중력. 넓은 층과 유리 회의실, 높은 아트리움.',
  '1층 전체가 물에 잠겼다. 숨을 참고 헤엄쳐라. 위층은 마른 땅.', '저중력. 높이 뛴다. 반응로를 건드리면 정전.', '저중력. 떠 있는 섬들, 비눗방울을 타고 위로. 떨어지면 끝.'];
export const ThemeMobs = [['hunter', 'vacuum'], ['boss', 'hunter'], ['jelly', 'vacuum'], ['drone', 'hunter'], ['fish', 'drone']];
// reels (8 symbols each, must match blender/casino.py REELS)
export const Reel0 = [0, 1, 2, 3, 4, 0, 1, 4];
export const Reel1 = ['few', 'normal', 'normal', 'many', 'many', 'swarm', 'calm', 'hunter'];
export const Reel2 = [1, 1, 1.5, 1.5, 2, 2, 3, 1];
const RATE = { calm: ['고요', 0.35, '몹이 거의 없다.'], few: ['적음', 0.65, '몹이 적다.'], normal: ['보통', 1, '평소대로.'], many: ['많음', 1.5, '몹이 많다.'],
  swarm: ['폭주', 2.2, '몹이 넘쳐난다.'], hunter: ['사냥꾼', 1.1, '눈먼 경비원이 반드시 나온다. 조용히.'] };
export const RateName = k => (RATE[k] || RATE.normal)[0];
export const RateMul = k => (RATE[k] || RATE.normal)[1];
export const RateDesc = k => (RATE[k] || RATE.normal)[2];
export const Quotas = [320, 700, 1200, 1800];
export const FloorsPerQuota = 3;
export const FloorTime = 300;
export const BetPayout = 4;
export const BetChip = q => 20 * (q + 1);
export const Quota = (i) => i < Quotas.length ? Quotas[i] : Quotas[Quotas.length - 1] + (i - Quotas.length + 1) * 700;
export const StartMoney = 60;
export const Gravity = [20, 20, 20, 9, 8];

// shop: 9 bays in the vending machine
export const Shop = [
  { id: 'flashlight', name: '손전등', desc: '없으면 F를 눌러도 아무 일 없다. 배터리 포함.', price: 40, max: 1 },
  { id: 'battery', name: '배터리', desc: '손전등 배터리를 가득 채운다.', price: 15, max: 99, consumable: true },
  { id: 'crowbar', name: '쇠지렛대', desc: '잠긴 금고를 조용히 연다. 휘두르면 더 아프다.', price: 60, max: 1 },
  { id: 'bag', name: '큰 가방', desc: '가방 칸 +1', price: 90, max: 2 },
  { id: 'boots', name: '고무 장화', desc: '이동 +8%, 발소리 절반', price: 80, max: 1 },
  { id: 'vest', name: '방탄 조끼', desc: '최대 체력 +30, 산탄 피해 감소', price: 100, max: 1 },
  { id: 'oxygen', name: '산소통', desc: '물속에서 숨 두 배', price: 45, max: 1 },
  { id: 'ticket', name: '재추첨권', desc: '슬롯 레버를 한 번 더', price: 50, max: 99, consumable: true },
  { id: 'medkit', name: '구급상자', desc: '들고 H: 체력 60 회복 (한 번)', price: 35, max: 3, consumable: true },
];
export const ShopIndex = Object.fromEntries(Shop.map((s, i) => [s.id, i]));

// loot. w: weight 1..3 (3 = two-handed), tags: fragile, noisy, locked(container), alarm, cursed, unknown
const L = (id, name, min, max, w = 1, ...tags) => ({ id, name, min, max, w, heavy: w >= 3, tags });
export const Loot = [
  [L('tv', '브라운관 TV', 60, 95, 3, 'fragile'), L('teddy', '곰인형', 8, 18), L('bottle', '양주', 25, 45, 1, 'fragile'), L('vase', '청자 꽃병', 40, 80, 2, 'fragile'),
    L('phone', '다이얼 전화기', 15, 28), L('frame', '금테 액자', 20, 40, 2), L('cassette', '카세트', 6, 14), L('musicbox', '오르골', 30, 55, 1, 'noisy'),
    L('jewelbox', '보석함', 70, 140, 1), L('doll', '금 간 인형', 90, 160, 1, 'cursed'), L('gramophone', '축음기', 55, 90, 2, 'fragile'), L('safe', '소형 금고', 30, 260, 3, 'unknown')],
  [L('laptop', '노트북', 30, 55), L('mug', '머그컵', 4, 10, 1, 'fragile'), L('trophy', '트로피', 25, 45, 2), L('briefcase', '서류가방', 20, 200, 2, 'unknown'),
    L('stapler', '스테이플러', 5, 12), L('printer', '프린터', 55, 85, 3), L('goldbar', '금괴', 110, 160, 2), L('harddrive', '서버 하드', 80, 130, 1, 'alarm'),
    L('fan', '탁상 선풍기', 12, 24, 2), L('extinguisher', '소화기', 15, 30, 2, 'noisy'), L('globe', '지구본', 30, 55, 2, 'fragile')],
  [L('duck', '고무 오리', 5, 12, 1, 'noisy'), L('goggles', '수경', 8, 16), L('pearl', '진주', 60, 110), L('watch', '방수 시계', 30, 55),
    L('tube', '튜브', 8, 16, 2), L('medal', '금메달', 35, 60), L('statue', '석상', 80, 130, 3), L('clam', '거대 조개', 20, 220, 2, 'unknown'),
    L('divehelm', '잠수 투구', 70, 115, 3), L('whistle', '구조 호루라기', 10, 20, 1, 'noisy')],
  [L('cell', '연료 전지', 25, 45), L('plant', '외계 화분', 35, 65, 2, 'fragile'), L('chip', '데이터 칩', 20, 40), L('helmet', '우주 헬멧', 40, 65, 2),
    L('meteor', '운석', 100, 160, 3), L('food', '우주 식량', 6, 14), L('core', '반응로 코어', 220, 320, 3, 'alarm'), L('robothead', '로봇 머리', 45, 80, 2),
    L('gyro', '자이로스코프', 40, 70, 1, 'fragile')],
  [L('cdplayer', 'CD 플레이어', 25, 45, 1, 'noisy'), L('shell', '무지개 소라', 40, 70), L('dolphin', '유리 돌고래', 70, 120, 2, 'fragile'), L('crystal', '수정 구슬', 60, 100, 1, 'fragile'),
    L('clearphone', '투명 폰', 30, 55), L('fishbowl', '어항', 50, 90, 3, 'fragile'), L('bubblelamp', '버블 램프', 30, 50, 2)],
];
export const LootKit = (theme, id) => ['tv', 'teddy', 'bottle', 'vase', 'phone', 'frame', 'cassette', 'safe', 'laptop', 'mug', 'trophy', 'briefcase', 'stapler', 'printer', 'goldbar',
  'duck', 'goggles', 'pearl', 'watch', 'tube', 'medal', 'statue', 'cell', 'plant', 'chip', 'helmet', 'meteor', 'food'].includes(id) ? 'Kit_' + Themes[theme] : (theme === 4 ? 'Kit_aero' : 'Ext_' + Themes[theme]);
export const TagName = { fragile: '깨지기 쉬움', noisy: '소리 남', alarm: '경보', cursed: '저주', unknown: '감정 필요', order: '주문품 x3', story: '녹음' };
export const LootCount = f => 10 + Math.min(6, f);
export const MobBase = f => Math.min(6, 2 + Math.floor(f / 2));

export function newRun() {
  return { money: StartMoney, quotaIdx: 0, quota: Quota(0), cycleEarned: 0, floorInCycle: 0, floorNum: 0, totalEarned: 0,
    own: Object.fromEntries(Shop.map(s => [s.id, 0])), battery: 0, theme: -1, rate: 'normal', mult: 1, spun: false, bets: [0, 0, 0, 0, 0], deaths: 0, sold: 0, tapeNext: 0, tapes: 0, minMult: 0, b13: 0 };
}
// seeded rng (mulberry32)
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.int = n => Math.floor(f() * n);
  f.range = (a, b) => a + f() * (b - a);
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}
