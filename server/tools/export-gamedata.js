'use strict';
/*
 * Xuất dữ liệu game dùng chung (shared/) ra một file JSON cho app Godot.
 *
 *   node server/tools/export-gamedata.js
 *
 * Ghi ra: D:\Source\AnPhong-App\data\gamedata.json (có thể đổi bằng --out <file>).
 * Nội dung: SKILLS, ITEMS, SCHOOLS, MONSTERS, NPCS, MAPS + bản đồ .txt + constants.
 * Kèm `dataHash` (sha256 của phần dữ liệu, không đổi theo thời gian xuất) để app so với
 * /api/version dataHash. Chỉ đọc shared/, KHÔNG sửa server đang chạy.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const G = require('../../shared');

const ROOT = path.resolve(__dirname, '../..');
const DEFAULT_OUT = path.join(ROOT, '..', 'AnPhong-App', 'data', 'gamedata.json');
const MAPS_DIR = path.join(ROOT, 'shared', 'maps');

const argv = process.argv.slice(2);
function arg(name, fallback) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
}
const OUT = path.resolve(arg('--out', DEFAULT_OUT));

// Sắp xếp khóa để hash ổn định dù thứ tự khai báo trong shared/ đổi.
function stable(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(stable);
  const out = {};
  for (const k of Object.keys(value).sort()) out[k] = stable(value[k]);
  return out;
}

// AWAKENS (biến hình: hệ số, drainPct, cd), WEAPON_TYPES, STAMINA, REGEN: app cần để tính chỉ số / hao hụt đúng như web
const SECTIONS = ['SKILLS', 'ITEMS', 'SCHOOLS', 'MONSTERS', 'NPCS', 'MAPS', 'AWAKENS', 'WEAPON_TYPES', 'STAMINA', 'REGEN'];
const data = {};
for (const key of SECTIONS) {
  const v = G[key];
  if (!v || typeof v !== 'object') throw new Error(`shared/ thiếu ${key}`);
  data[key] = v;
}

// Bản đồ .txt: app đọc trực tiếp từ JSON này, không cần đóng gói thêm file.
// Chỉ lấy các map có định nghĩa trong GameData.MAPS.
const mapTexts = {};
let mapFiles = 0;
for (const id of Object.keys(data.MAPS)) {
  const file = path.join(MAPS_DIR, id + '.txt');
  if (!fs.existsSync(file)) continue;
  mapTexts[id] = fs.readFileSync(file, 'utf8').replace(/\r/g, '');
  mapFiles++;
}
data.MAP_TEXTS = mapTexts;

// Hằng số cần cho app (vật lý, cấp, chỉ số).
data.CONSTANTS = {
  MAX_LEVEL: G.MAX_LEVEL,
  BAG_SIZE: G.BAG_SIZE,
  STORAGE_SIZE: G.STORAGE_SIZE,
  STAT_POINTS_PER_LEVEL: G.STAT_POINTS_PER_LEVEL,
  START_MAP: G.START_MAP,
  TILE: G.TILE,
  DEF_REDUCE_MAX: G.DEF_REDUCE_MAX,
  RANK_ORDER: G.RANK_ORDER,
};

// Bảng cân bằng (shared/balance.js): app dùng để tính chỉ số nhân vật, giá trị nâng cấp, phí, thú, bóng ma.
// Những phần tính ra sẵn theo bộ đồ (UPGRADE_PER_PLUS, STONE_MUL) để app khỏi phải port hàm setStep / gearBudget.
const setLv = (set) => set * 10 - 5;
data.BALANCE = {
  REF: G.REF, KNOB: G.KNOB, GRADE: G.GRADE, FINAL: G.FINAL, EXP_POW: G.EXP_POW,
  BASE_FRAC: G.BASE_FRAC, POINT: G.POINT, GEAR_FRAC: G.GEAR_FRAC, GEAR_CRIT_MUL: G.GEAR_CRIT_MUL,
  UPGRADE_PER_PLUS: Array.from({ length: 10 }, (_, i) => G.upgradePerPlus(setLv(i + 1))),   // theo bộ đồ 1..10
  STONE_MUL: Array.from({ length: 10 }, (_, i) => G.stoneMul(setLv(i + 1))),
  UPGRADE_MAX: G.UPGRADE_MAX, UPGRADE_RATES: G.UPGRADE_RATES, UPGRADE_KILLS: G.UPGRADE_KILLS, UPGRADE_FAIL_FACTOR: G.UPGRADE_FAIL_FACTOR,
  QUALITY_MUL: G.QUALITY_MUL,
  GOLD: G.GOLD, STONE_VALUE: G.STONE_VALUE, STONE_DROP: G.STONE_DROP,
  PET_CURVE: G.PET_CURVE, PET_FRAC: G.PET_FRAC, COMPANION_FRAC: G.COMPANION_FRAC, SHADOW_FRAC: G.SHADOW_FRAC,
  SUMMONS: G.SUMMONS, MOUNTS: G.MOUNTS, SUMMON_SKILLS: G.SUMMON_SKILLS,
  GRADE_RAMP: G.GRADE_RAMP, EVOLUTION_MUL: G.EVOLUTION_MUL, COMPANION_EXP: G.COMPANION_EXP,
  RESET_KILLS: 50, TELEPORT_KILLS: 8,
};
data.CONSTANTS.CRIT_BASE = { normal: 1.6, cung_thu: 1.8, sat_thu_first_after_dash: 2.5 };   // hệ số chí mạng cơ bản; cộng thêm critDmg/100
data.CONSTANTS.CRIT_CAP = 60;
data.CONSTANTS.CRIT_DMG_CAP = 120;
// Giới hạn học kỹ năng, thứ tự ô trang bị (quyết định món nào cho kỹ năng khảm), khảm kỹ năng, Linh Ngọc kiếm được
Object.assign(data.CONSTANTS, {
  SKILL_BASE_CAP: G.SKILL_BASE_CAP, SKILL_EXPAND_MAX: G.SKILL_EXPAND_MAX, SKILL_BASE_CAP_ULT: G.SKILL_BASE_CAP_ULT, SKILL_EXPAND_MAX_ULT: G.SKILL_EXPAND_MAX_ULT,
  SLOTS: G.SLOTS, GEAR_SKILL_KEY: G.GEAR_SKILL_KEY, SOCKET_MIN_Q: G.SOCKET_MIN_Q,
  WEEKLY_KILLS: G.WEEKLY_KILLS, WEEKLY_BOSSES: G.WEEKLY_BOSSES, WEEKLY_NGOC: G.WEEKLY_NGOC, NGOC_MILESTONES: G.NGOC_MILESTONES, DILIGENCE: G.DILIGENCE,
  DAILY_GOLD_KILLS: G.DAILY_GOLD_KILLS, WEEKLY_GOLD_KILLS: G.WEEKLY_GOLD_KILLS,
});

// Bộ kiểm thử vàng: đầu vào (nhân vật + đồ) và chỉ số server tính. App dựng lại calcStats bằng GDScript rồi so khớp các giá trị này.
const SAMPLE_CLASSES = ['kiem_si', 'cung_thu', 'phap_su', 'sat_thu', 'tanker', 'tri_lieu_su', 'trieu_hoi_su', 'kiem_thanh'];
data.GOLDEN = [];
for (const school of SAMPLE_CLASSES) {
  for (const L of [5, 30, 60, 100]) {
    const pl = G.newPlayer('golden'); pl.level = L; pl.school = school;
    pl.points = { str: 10 + L, vit: 10 + L, agi: 5 + Math.floor(L / 2), spi: 5 + Math.floor(L / 3) };
    const wt = G.classWeapon(school);
    for (const slot of G.SLOTS) {
      let best = null;
      for (const [id, d] of Object.entries(G.ITEMS)) {
        if (d.slot !== slot || d.desc || d.fx || (d.level || 1) > L) continue;
        if (slot === 'weapon' && d.wtype !== wt) continue;
        if (!best || d.level > best.level) best = { id, level: d.level };
      }
      pl.equip[slot] = best ? { id: best.id, q: 3, plus: 6, roll: 1, aff: [['critdmg', 10, 0.5]] } : null;
    }
    const st = G.calcStats(pl, { form: false });
    data.GOLDEN.push({ school, level: L, points: pl.points, equip: pl.equip,
      expect: { maxHp: st.maxHp, maxMp: st.maxMp, atk: st.atk, def: st.def, crit: st.crit, critDmg: st.critDmg, skillMul: Math.round(st.skillMul * 1e4) / 1e4, speed: st.speed } });
  }
}

// Hash chỉ tính trên dữ liệu + hằng số (không tính version/time để so sánh được với server).
const dataHash = crypto.createHash('sha256')
  .update(JSON.stringify(stable(data)), 'utf8')
  .digest('hex');

const out = {
  version: 1,
  generatedAt: new Date().toISOString(),
  dataHash,
  ...data,
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out), 'utf8');

const size = fs.statSync(OUT).size;
console.log(`Đã xuất ${OUT}`);
console.log(`  SKILLS=${Object.keys(data.SKILLS).length} ITEMS=${Object.keys(data.ITEMS).length} ` +
  `SCHOOLS=${Object.keys(data.SCHOOLS).length} MONSTERS=${Object.keys(data.MONSTERS).length} ` +
  `NPCS=${Object.keys(data.NPCS).length} MAPS=${Object.keys(data.MAPS).length} (${mapFiles} file .txt)`);
console.log(`  dataHash=${dataHash}`);
console.log(`  kích thước=${(size / 1024).toFixed(1)} KB`);
