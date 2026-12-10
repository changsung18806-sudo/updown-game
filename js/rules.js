// Pure game rules (port of Rules.cs)
export const Themes = ['house', 'office', 'pool', 'space'];
export const ThemeNames = ['폐 아파트', '야근 사무실', '지하 수영장', '버려진 정거장'];
export const ThemeMobs = ['mannequin', 'boss', 'jelly', 'drone'];
export const Reel0 = [0, 1, 2, 3, 0, 1, 2, 3];
export const Reel1 = ['none', 'dark', 'lowg', 'gold', 'horde', 'fog', 'none', 'gold'];
export const Reel2 = [1, 1, 1.5, 1.5, 2, 2, 3, 1];
const MOD = {
  none: ['평범', '아무 일도 없을 것 같다.', 1],
  dark: ['정전', '불이 전부 나갔다. 손전등만 믿어라. 가치 x1.4', 1.4],
  lowg: ['저중력', '중력이 약하다. 높이 뛴다. 가치 x1.2', 1.2],
  gold: ['황금', '물건이 금빛이다. 가치 x1.8, 몹 +1', 1.8],
  horde: ['몹 파티', '몹이 두 배. 가치 x1.5', 1.5],
  fog: ['짙은 안개', '한 치 앞이 안 보인다. 가치 x1.3', 1.3],
};
export const ModName = m => (MOD[m] || MOD.none)[0];
export const ModDesc = m => (MOD[m] || MOD.none)[1];
export const ModValue = m => (MOD[m] || MOD.none)[2];
export const Quotas = [300, 650, 1100, 1700];
export const FloorsPerQuota = 3;
export const FloorTime = 200;
export const BetPayout = 5;
export const BetChip = q => 20 * (q + 1);
export const QuotaFactor = n => n <= 1 ? 1.2 : 0.55 + 0.25 * n; // web build is solo: tuned so 3 floors need ~2 good trips each
export const Quota = (i, n) => Math.round(Quotas[Math.min(i, Quotas.length - 1)] * QuotaFactor(n) / 10) * 10;
export const UpName = ['배터리 팩', '큰 가방', '안전화', '방탄 조끼', '운명 재추첨권', '엘리베이터 연장'];
export const UpDesc = ['손전등이 더 밝고 멀리', '가방 칸 +1', '이동 속도 +10%', '최대 체력 +25', '슬롯 레버를 한 번 더', '층 제한시간 +30초'];
export const UpPrice = [60, 90, 80, 100, 50, 70];
export const UpMax = [2, 2, 2, 2, 9, 2];
export const UpCost = (id, lv) => id === 4 ? UpPrice[4] : UpPrice[id] * (lv + 1);
const L = (id, name, min, max, heavy = false) => ({ id, name, min, max, heavy });
export const Loot = [
  [L('tv', '브라운관 TV', 40, 70, true), L('safe', '금고', 70, 120, true), L('teddy', '곰인형', 10, 25), L('bottle', '양주', 20, 40),
   L('vase', '청자 꽃병', 25, 55), L('phone', '다이얼 전화기', 15, 30), L('frame', '금테 액자', 20, 45), L('cassette', '카세트', 8, 18)],
  [L('laptop', '노트북', 30, 55), L('mug', '머그컵', 5, 12), L('trophy', '트로피', 25, 45), L('briefcase', '서류가방', 20, 40),
   L('stapler', '스테이플러', 6, 14), L('printer', '프린터', 45, 80, true), L('goldbar', '금괴', 80, 130)],
  [L('duck', '고무 오리', 6, 15), L('goggles', '수경', 8, 18), L('pearl', '진주', 40, 75), L('watch', '방수 시계', 25, 50),
   L('tube', '튜브', 10, 20), L('medal', '금메달', 30, 55), L('statue', '석상', 60, 110, true)],
  [L('cell', '연료 전지', 25, 45), L('plant', '외계 화분', 30, 60), L('chip', '데이터 칩', 20, 40), L('helmet', '우주 헬멧', 35, 60),
   L('meteor', '운석', 80, 140, true), L('food', '우주 식량', 8, 16)],
];
export const LootCount = (f) => 14 + Math.min(10, f * 2);
export function MobCount(f, mod) {
  let n = Math.min(5, 1 + Math.floor(f / 2));
  if (mod === 'horde') n *= 2;
  if (mod === 'gold') n += 1;
  return n;
}
export function newRun() {
  return { money: 80, quotaIdx: 0, quota: Quota(0, 1), cycleEarned: 0, floorInCycle: 0, floorNum: 0, totalEarned: 0,
    up: [0, 0, 0, 0, 0, 0], theme: -1, mod: 'none', mult: 1, spun: false, bets: [0, 0, 0, 0], deaths: 0, sold: 0 };
}
// seeded rng (mulberry32)
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  f.int = n => Math.floor(f() * n);
  return f;
}
