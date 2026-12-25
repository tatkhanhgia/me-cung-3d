// =============================================================================
// Mê Cung 3D — Game Configuration, 6 Levels, 10 Spray Marks & Seeded PRNG
// =============================================================================

export const LEVELS = [
  {
    id: 1,
    name: 'Mê cung Cổ điển',
    shortDesc: '7×7 · Lưới vuông không vòng lặp, làm quen đánh dấu đường.',
    badge: '7×7',
    type: 'square',
    size: 7,
    braidRatio: 0,
    maxSprays: 8,
    cellSize: 3.6,
    wallHeight: 3.4,
    scoreBase: 1200,
    parSeconds: 35,
  },
  {
    id: 2,
    name: 'Hành lang Ngoằn ngoèo',
    shortDesc: '11×11 · Nhiều ngõ cụt và nhánh rẽ dễ gây mất phương hướng.',
    badge: '11×11',
    type: 'square',
    size: 11,
    braidRatio: 0.05,
    maxSprays: 12,
    cellSize: 3.6,
    wallHeight: 3.4,
    scoreBase: 2200,
    parSeconds: 75,
  },
  {
    id: 3,
    name: 'Mê cung Đồng tâm',
    shortDesc: '5 vòng tròn · Xuất phát từ vòng ngoài, tìm lối thoát ở tâm.',
    badge: 'Tròn 5 vòng',
    type: 'polar',
    rings: 5,
    braidRatio: 0.08,
    maxSprays: 14,
    cellSize: 3.6,
    wallHeight: 3.5,
    scoreBase: 3200,
    parSeconds: 95,
  },
  {
    id: 4,
    name: 'Tổ ong Lục giác',
    shortDesc: '61 ô lục giác · 6 hướng di chuyển, thử thách định hướng 3D.',
    badge: '61 ô Hex',
    type: 'hex',
    radius: 4,
    braidRatio: 0.06,
    maxSprays: 16,
    cellSize: 3.9,
    wallHeight: 3.5,
    scoreBase: 4200,
    parSeconds: 115,
  },
  {
    id: 5,
    name: 'Mê cung Phức hợp',
    shortDesc: '15×15 · Lưới lớn có vòng lặp, rất dễ đi lòng vòng nếu quên xịt.',
    badge: '15×15 Vòng',
    type: 'square',
    size: 15,
    braidRatio: 0.2,
    maxSprays: 20,
    cellSize: 3.6,
    wallHeight: 3.5,
    scoreBase: 5500,
    parSeconds: 165,
  },
  {
    id: 6,
    name: 'Đại Mê cung',
    shortDesc: '19×19 · Mê cung khổng lồ nhiều vòng lặp — thử thách tốc độ tối thượng.',
    badge: '19×19 Vòng',
    type: 'square',
    size: 19,
    braidRatio: 0.25,
    maxSprays: 26,
    cellSize: 3.6,
    wallHeight: 3.6,
    scoreBase: 7500,
    parSeconds: 260,
  },
];

export const ARROW_DIRS = [
  { id: 'right', label: '→ PHẢI', angle: 0 },
  { id: 'left', label: '← TRÁI', angle: Math.PI },
  { id: 'up', label: '↑ THẲNG', angle: -Math.PI / 2 },
];

export const SPRAYS = [
  {
    id: 'check',
    key: '1',
    name: 'Đã kiểm tra',
    color: '#22c55e',
    glow: 'rgba(34, 197, 94, 0.85)',
    svg: '<path d="M5 13l4 4L19 7" stroke="#22c55e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  {
    id: 'arrow',
    key: '2',
    name: 'Mũi tên',
    color: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.9)',
    directional: true,
    svg: '<path d="M5 12h13m-5-5l5 5-5 5" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  {
    id: 'cross',
    key: '3',
    name: 'Ngõ cụt',
    color: '#ef4444',
    glow: 'rgba(239, 68, 68, 0.88)',
    svg: '<path d="M6 6l12 12M18 6L6 18" stroke="#ef4444" stroke-width="3" stroke-linecap="round" fill="none"/>',
  },
  {
    id: 'question',
    key: '4',
    name: 'Chưa rõ',
    color: '#f8fafc',
    glow: 'rgba(248, 250, 252, 0.85)',
    svg: '<path d="M9.2 9a3 3 0 0 1 5.6 1.2c0 1.8-2.3 2.3-2.3 4m0 3.5h.01" stroke="#f8fafc" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  {
    id: 'skull',
    key: '5',
    name: 'Tránh xa',
    color: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.88)',
    svg: '<path d="M12 4c-4.4 0-7.5 3-7.5 6.8 0 2.3 1.2 4.2 3 5.2V19a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-3c1.8-1 3-2.9 3-5.2C19.5 7 16.4 4 12 4Z" fill="#f43f5e"/><circle cx="9.4" cy="11.4" r="1.5" fill="#0f172a"/><circle cx="14.6" cy="11.4" r="1.5" fill="#0f172a"/>',
  },
  {
    id: 'star',
    key: '6',
    name: 'Mốc quan trọng',
    color: '#facc15',
    glow: 'rgba(250, 204, 21, 0.9)',
    svg: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z" fill="#facc15"/>',
  },
  {
    id: 'loop',
    key: '7',
    name: 'Vòng lặp',
    color: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.88)',
    svg: '<path d="M17.5 8.5A6.5 6.5 0 0 0 6.2 9m11.3-.5V4.8m0 3.7h-3.7M6.5 15.5A6.5 6.5 0 0 0 17.8 15m-11.3.5v3.7m0-3.7h3.7" stroke="#fb923c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
  {
    id: 'steps',
    key: '8',
    name: 'Đã đi qua',
    color: '#60a5fa',
    glow: 'rgba(96, 165, 250, 0.88)',
    svg: '<ellipse cx="8.5" cy="9" rx="2.3" ry="3.5" fill="#60a5fa"/><circle cx="8.5" cy="14.8" r="1.5" fill="#60a5fa"/><ellipse cx="15.5" cy="11.5" rx="2.3" ry="3.5" fill="#60a5fa"/><circle cx="15.5" cy="17.3" r="1.5" fill="#60a5fa"/>',
  },
  {
    id: 'home',
    key: '9',
    name: 'Hướng điểm đầu',
    color: '#34d399',
    glow: 'rgba(52, 211, 153, 0.88)',
    svg: '<path d="M4.5 11.5L12 5l7.5 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-4v5H5.5a1 1 0 0 1-1-1Z" fill="#34d399"/>',
  },
  {
    id: 'exit',
    key: '0',
    name: 'Hướng lối thoát',
    color: '#ec4899',
    glow: 'rgba(236, 72, 153, 0.9)',
    svg: '<path d="M10 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h4m4-3l4-4-4-4m4 4H9" stroke="#ec4899" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  },
];

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || '0');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seedStr) {
  let a = hashSeed(seedStr) || 1337;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateRandomSeed() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function formatTime(ms) {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((totalSec * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function computeScore(levelConfig, elapsedMs, spraysUsed, efficiencyPct) {
  const sec = Math.max(1, elapsedMs / 1000);
  const speedRatio = Math.min(2.2, levelConfig.parSeconds / sec);
  const speedBonus = Math.round(levelConfig.scoreBase * 0.65 * speedRatio);
  const spraySaved = Math.max(0, levelConfig.maxSprays - spraysUsed);
  const sprayBonus = spraySaved * 40;
  const effBonus = Math.round(Math.min(100, efficiencyPct) * 6);
  return Math.max(100, levelConfig.scoreBase + speedBonus + sprayBonus + effBonus);
}
