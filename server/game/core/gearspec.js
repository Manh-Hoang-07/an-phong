'use strict';
/*
 * Thông số tùy chỉnh của trang bị tặng từ trang admin (tặng trực tiếp và mật mã).
 * Dòng vật phẩm: [id, số lượng, phẩm chất, cấp cường hóa, spec]. Mọi trường của spec đều tùy chọn, bỏ trống = như đồ thường:
 *   roll   80–120      chỉ số chính (%)
 *   aff    [[k, 0–100]] dòng phụ tự chọn: loại chỉ số + độ tốt (%) trong khoảng hợp lệ theo cấp món
 *   seal   true        đã khắc ấn
 *   socket id kỹ năng  kỹ năng thường đã khảm
 *   dur    0–100       độ bền (%)
 *   nhiem  1–3         bậc nhiễm đỏ
 * Giá trị luôn nằm trong khoảng mà đồ trong game có thể đạt.
 */
const G = require('../../../shared');
const { fail } = require('./util');

const given = (v) => v !== undefined && v !== null && v !== '';

function intIn(v, min, max, label) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(`${label} phải là số nguyên từ ${min} đến ${max}.`);
  return n;
}

// Kiểm tra spec nhập từ ngoài. Trả bản đã chuẩn hóa, hoặc null nếu không chỉnh gì.
function cleanGearSpec(id, q, raw) {
  if (!given(raw)) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) fail('Thông số trang bị không hợp lệ.');
  const def = G.ITEMS[id];
  const s = {};
  if (given(raw.roll)) s.roll = intIn(raw.roll, 80, 120, `${def.name}: chỉ số chính (%)`);
  if (given(raw.aff)) {
    if (!Array.isArray(raw.aff) || raw.aff.length > G.SEAL_AFFIX_COUNT) fail(`${def.name}: tối đa ${G.SEAL_AFFIX_COUNT} dòng phụ.`);
    const seen = new Set();
    s.aff = raw.aff.map((row) => {
      const [k, pct] = Array.isArray(row) ? row : [];
      if (!Object.prototype.hasOwnProperty.call(G.AFFIXES, k)) fail(`${def.name}: không có dòng phụ "${String(k).slice(0, 20)}".`);
      if (seen.has(k)) fail(`${def.name}: dòng phụ ${G.AFFIXES[k].name} bị trùng.`);
      seen.add(k);
      return [k, intIn(pct, 0, 100, `${def.name}: độ tốt dòng ${G.AFFIXES[k].name} (%)`)];
    });
  }
  if (raw.seal) s.seal = true;
  if (given(raw.socket)) s.socket = String(raw.socket);
  if (given(raw.dur) && Number(raw.dur) !== 100) {
    if (G.durInfinite(def)) fail(`${def.name} không bao giờ hao mòn, không chỉnh độ bền được.`);
    s.dur = intIn(raw.dur, 0, 100, `${def.name}: độ bền (%)`);
  }
  if (given(raw.nhiem) && Number(raw.nhiem) !== 0) {
    if (def.special) fail(`${def.name} là món đặc biệt, không nhiễm được.`);
    s.nhiem = intIn(raw.nhiem, 1, G.NHIEM_MAX, `${def.name}: bậc nhiễm`);
  }
  if (!Object.keys(s).length) return null;
  if (!q) fail(`${def.name}: chọn phẩm chất trước khi chỉnh chi tiết.`);
  if (s.seal && (q < 2 || def.special)) fail(`${def.name}: chỉ khắc ấn được đồ phẩm chất Tốt trở lên, không phải món đặc biệt.`);
  if (s.socket) {
    if (def.grantsSkill) fail(`${def.name} có kỹ năng gắn liền, không đổi được.`);
    const why = G.socketBlock({ id, q }, s.socket);
    if (why) fail(`${def.name}: ${why}`);
  }
  return s;
}

// Áp spec (đã qua cleanGearSpec) lên một món vừa tạo
function applyGearSpec(inst, s) {
  const def = G.ITEMS[inst.id];
  if (s.roll !== undefined) inst.roll = s.roll / 100;
  if (s.aff) inst.aff = s.aff.map(([k, pct]) => [k, G.affixValue(def, k, pct / 100), pct / 100]);
  else if (s.seal) inst.aff = G.rollAffixes(def, inst.q, Math.min(G.SEAL_AFFIX_COUNT, G.QUALITY_AFFIX[inst.q] + 1));
  // Đủ 4 dòng chỉ có được bằng khắc ấn: đóng dấu cho khớp
  if (s.seal || inst.aff.length >= G.SEAL_AFFIX_COUNT) inst.seal = true;
  if (s.socket) inst.socketSkill = s.socket;
  if (s.dur !== undefined) inst.dur = Math.round(G.durMax(def) * s.dur / 100);
  if (s.nhiem) inst.nhiem = s.nhiem;
  return inst;
}

// Thông tin một món để trang admin dựng khung chỉnh và xem trước giá trị
function gearInfo(id) {
  const def = G.ITEMS[id];
  const lv = def.level || 1;
  return {
    id, minQ: def.minQ || 1, special: !!def.special, durInfinite: G.durInfinite(def), grantsSkill: def.grantsSkill || null,
    affixes: Object.keys(G.AFFIXES).map((k) => ({ k, name: G.AFFIXES[k].name, unit: G.statUnit(k), min: G.AFFIXES[k].min(lv), max: G.AFFIXES[k].max(lv) })),
  };
}

module.exports = { cleanGearSpec, applyGearSpec, gearInfo };
