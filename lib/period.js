// lib/period.js — Số liệu THEO KỲ (tuần / tháng / quý / năm), tính bằng code từ các dòng dữ liệu có ngày.
// Không dùng bản chụp cũ, không gọi Gemini. Gemini chỉ diễn giải kết quả.
// Cột ngày dùng cho từng phân hệ theo sheet KY_SO_LIEU của bộ FAQ.
import { MODULE_NAMES, num, round } from './report.js';

const DONE = new Set(['Hoàn thành', 'Hủy']);
const pad2 = n => String(n).padStart(2, '0');
const iso = d => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
const vn = s => { const [y, m, d] = String(s).split('-'); return d ? `${d}/${m}/${y}` : `${m}/${y}`; };

// ---------- Kỳ ----------
function isoWeekStart(y, w) { const jan4 = utc(y, 1, 4); const day = jan4.getUTCDay() || 7; const mon = new Date(jan4); mon.setUTCDate(jan4.getUTCDate() - day + 1 + (w - 1) * 7); return mon; }
function isoWeekOf(dateStr) { const d = new Date(dateStr + 'T00:00:00Z'); const day = d.getUTCDay() || 7; d.setUTCDate(d.getUTCDate() + 4 - day); const y = d.getUTCFullYear(); const w = Math.ceil(((d - utc(y, 1, 1)) / 864e5 + 1) / 7); return { y, w }; }

// code: "2026-11" (tháng) · "2026-Q3" (quý) · "2026-W48" (tuần ISO) · "2026" (năm)
export function periodFromCode(code) {
  const c = String(code || '').trim().toUpperCase();
  let m;
  if ((m = c.match(/^(\d{4})-(\d{1,2})$/)) && +m[2] >= 1 && +m[2] <= 12) {
    const y = +m[1], mo = +m[2];
    return { code: `${y}-${pad2(mo)}`, type: 'M', from: iso(utc(y, mo, 1)), to: iso(utc(y, mo + 1, 0)), label: `tháng ${pad2(mo)}/${y}` };
  }
  if ((m = c.match(/^(\d{4})-Q([1-4])$/))) {
    const y = +m[1], q = +m[2];
    return { code: `${y}-Q${q}`, type: 'Q', from: iso(utc(y, q * 3 - 2, 1)), to: iso(utc(y, q * 3 + 1, 0)), label: `quý ${q}/${y}` };
  }
  if ((m = c.match(/^(\d{4})-W(\d{1,2})$/)) && +m[2] >= 1 && +m[2] <= 53) {
    const y = +m[1], w = +m[2], s = isoWeekStart(y, w), e = new Date(s); e.setUTCDate(s.getUTCDate() + 6);
    return { code: `${y}-W${pad2(w)}`, type: 'W', from: iso(s), to: iso(e), label: `tuần ${w}/${y} (${vn(iso(s)).slice(0, 5)}–${vn(iso(e)).slice(0, 5)})` };
  }
  if ((m = c.match(/^(\d{4})$/))) { const y = +m[1]; return { code: String(y), type: 'Y', from: `${y}-01-01`, to: `${y}-12-31`, label: `năm ${y}` }; }
  return null;
}
// Kỳ liền trước cùng độ dài
export function previousPeriod(p) {
  const [y, rest] = p.code.split('-');
  if (p.type === 'M') { const mo = +rest; return periodFromCode(mo === 1 ? `${+y - 1}-12` : `${y}-${mo - 1}`); }
  if (p.type === 'Q') { const q = +rest.slice(1); return periodFromCode(q === 1 ? `${+y - 1}-Q4` : `${y}-Q${q - 1}`); }
  if (p.type === 'W') { const d = new Date(p.from + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 7); const { y: yy, w } = isoWeekOf(iso(d)); return periodFromCode(`${yy}-W${w}`); }
  return periodFromCode(String(+y - 1));
}

// Đọc kỳ từ câu tiếng Việt (dùng cho dòng "Kỳ so sánh:" của form email và câu trả lời ngắn khi bot hỏi lại kỳ).
// Trả danh sách kỳ theo thứ tự xuất hiện. Không ghi năm → năm hiện tại (nếu kỳ đó chưa bắt đầu thì lấy năm trước).
export function parsePeriodText(text, today) {
  const t = ' ' + String(text || '').toLowerCase().normalize('NFC').replace(/\s+/g, ' ') + ' ';
  const Y = +today.slice(0, 4), M = +today.slice(5, 7), Qn = Math.ceil(M / 3), W = isoWeekOf(today);
  const roman = { i: 1, ii: 2, iii: 3, iv: 4 };
  const found = [];
  const push = (pos, code, explicitYear) => {
    let p = periodFromCode(code);
    if (p && !explicitYear && p.from > today) p = periodFromCode(code.replace(/^\d{4}/, String(+code.slice(0, 4) - 1)));
    if (p) found.push({ pos, p });
  };
  const rules = [
    [/(?:^|[^\p{L}])(?:tháng|thang|t)\s?(\d{1,2})(?:\s?(?:\/|-|năm|nam)\s?(\d{4}))?(?![\p{L}\d])/gu, m => [`${m[2] || Y}-${m[1]}`, !!m[2]]],
    [/(?:^|[^\p{L}])(?:quý|quy|q)\s?(iv|iii|ii|i|[1-4])(?:\s?(?:\/|-|năm|nam)\s?(\d{4}))?(?![\p{L}\d])/gu, m => [`${m[2] || Y}-Q${roman[m[1]] || m[1]}`, !!m[2]]],
    [/(?:^|[^\p{L}])(?:tuần|tuan|w)\s?(\d{1,2})(?:\s?(?:\/|-|năm|nam)\s?(\d{4}))?(?![\p{L}\d])/gu, m => [`${m[2] || Y}-W${m[1]}`, !!m[2]]],
    [/(?:^|[^\p{L}])(?:năm|nam)\s?(\d{4})(?!\d)/gu, m => [m[1], true]],
    [/(?:^|\s)(\d{4}-(?:q[1-4]|w\d{1,2}|\d{1,2}))(?=\s)/gu, m => [m[1], true]],
    [/(?:^|\s)(\d{1,2})\/(\d{4})(?=\s|[,.;])/gu, m => [`${m[2]}-${m[1]}`, true]],
    [/(tháng|thang) (này|nay|hiện tại)/gu, () => [`${Y}-${M}`, true]],
    [/(tháng|thang) (trước|truoc)/gu, () => [M === 1 ? `${Y - 1}-12` : `${Y}-${M - 1}`, true]],
    [/(quý|quy) (này|nay|hiện tại)/gu, () => [`${Y}-Q${Qn}`, true]],
    [/(quý|quy) (trước|truoc)/gu, () => [Qn === 1 ? `${Y - 1}-Q4` : `${Y}-Q${Qn - 1}`, true]],
    [/(tuần|tuan) (này|nay|hiện tại)/gu, () => [`${W.y}-W${W.w}`, true]],
    [/(tuần|tuan) (trước|truoc)/gu, () => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 7); const x = isoWeekOf(iso(d)); return [`${x.y}-W${x.w}`, true]; }],
    [/(năm|nam) (nay|này)/gu, () => [String(Y), true]],
    [/(năm|nam) (trước|truoc|ngoái|ngoai)/gu, () => [String(Y - 1), true]],
  ];
  for (const [re, f] of rules) for (const m of t.matchAll(re)) { const [code, ex] = f(m); push(m.index, code, ex); }
  found.sort((a, b) => a.pos - b.pos);
  const out = []; for (const { p } of found) if (!out.some(x => x.code === p.code)) out.push(p);
  return out;
}

// ---------- Lọc dòng theo kỳ ----------
// Chuẩn hoá giá trị ngày về "yyyy-MM-dd" hoặc "yyyy-MM"
function normDate(v) {
  const s = String(v ?? '').trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})(-\d{2})?/))) return m[0];
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return `${m[3]}-${pad2(m[2])}-${pad2(m[1])}`;
  if ((m = s.match(/^(\d{1,2})\/(\d{4})$/))) return `${m[2]}-${pad2(m[1])}`;
  return '';
}
// Dòng có ngày trong kỳ P (không lấy dòng ghi ngày sau hôm nay – dữ liệu kế hoạch). Cột tháng không lọc được theo tuần.
function inP(v, P, today) {
  const d = normDate(v); if (!d) return false;
  if (d.length === 7) { if (P.type === 'W') return false; return d >= P.from.slice(0, 7) && d <= P.to.slice(0, 7) && d <= today.slice(0, 7); }
  return d >= P.from && d <= P.to && d <= today;
}
const T = (mods, i, t) => mods[i]?.tables?.[t] || [];
const sumF = (rows, f) => rows.reduce((s, r) => s + (num(r[f]) || 0), 0);
const avgF = (rows, f) => { const v = rows.map(r => num(r[f])).filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const cnt = (rows, f, P, today) => rows.filter(r => inP(r[f], P, today)).length;
// Có dòng nào thuộc kỳ trong cột này không (để phân biệt "0" với "chưa có dữ liệu")
const has = (rows, f, P, today) => rows.some(r => inP(r[f], P, today));

// [phân hệ, khoá, nhãn, đơn vị, cột ngày dùng, hàm tính(mods,P,today) → {v, ok}]
const PM = [
  [0, 'dn_moi', 'DN mới/cập nhật hồ sơ nhập trong kỳ', 'DN', 'Ngày nhập vào bảng', (m, P, t) => { const r = T(m, 0, 'DN moi va cap nhat'); return { v: cnt(r, 'Ngày nhập vào bảng', P, t), ok: has(r, 'Ngày nhập vào bảng', P, t) }; }],
  [0, 'vb_p1', 'Văn bản ưu tiên P1 ban hành trong kỳ', 'văn bản', 'Ngày ban hành', (m, P, t) => { const r = T(m, 0, 'Danh muc van ban'); return { v: r.filter(x => x['Ưu tiên'] === 'P1' && inP(x['Ngày ban hành'], P, t)).length, ok: has(r, 'Ngày ban hành', P, t) }; }],
  [0, 'dn_tn_cao', 'DN tiềm năng đánh giá Cao (kỳ chốt cuối trong kỳ)', 'DN', 'Ngày chốt dữ liệu', (m, P, t) => { const r = lastCut(T(m, 0, 'DN tiem nang va du no'), P, t); return { v: r ? r.rows.filter(x => x['Đánh giá tiềm năng'] === 'Cao').length : null, ok: !!r, note: r && `chốt ${vn(r.date)}` }; }],
  [0, 'du_no_tctd', 'Dư nợ DN tiềm năng tại TCTD khác (kỳ chốt cuối trong kỳ)', 'tỷ', 'Ngày chốt dữ liệu', (m, P, t) => { const r = lastCut(T(m, 0, 'DN tiem nang va du no'), P, t); return { v: r ? sumF(r.rows, 'Tổng dư nợ tại TCTD (tỷ VND)') : null, ok: !!r, note: r && `chốt ${vn(r.date)}` }; }],
  [1, 'casa_bq', 'CASA bình quân tháng (tổng khách hàng)', 'theo đơn vị sheet nguồn', 'month', (m, P, t) => monthAvg(T(m, 1, 'GIAO_DICH'), 'casa_avg', P, t)],
  [1, 'tt_ra', 'Thanh toán đi trong kỳ', 'theo đơn vị sheet nguồn', 'month', (m, P, t) => monthSum(T(m, 1, 'GIAO_DICH'), 'payments_out', P, t)],
  [1, 'tt_vao', 'Thanh toán đến trong kỳ', 'theo đơn vị sheet nguồn', 'month', (m, P, t) => monthSum(T(m, 1, 'GIAO_DICH'), 'payments_in', P, t)],
  [1, 'so_gd', 'Số giao dịch trong kỳ', 'giao dịch', 'month', (m, P, t) => monthSum(T(m, 1, 'GIAO_DICH'), 'tx_count', P, t)],
  [1, 'phi', 'Phí thu trong kỳ', 'triệu', 'month', (m, P, t) => monthSum(T(m, 1, 'GIAO_DICH'), 'fees_million', P, t)],
  [1, 'crm_moi', 'Cơ hội bán chéo tạo trong kỳ', 'cơ hội', 'created', (m, P, t) => { const r = T(m, 1, 'CRM_CO_HOI'); return { v: cnt(r, 'created', P, t), ok: has(r, 'created', P, t) }; }],
  [2, 'ch_tao', 'Cơ hội mới tạo trong kỳ', 'cơ hội', 'Ngay_tao', (m, P, t) => ev(m, 'Ngay_tao', P, t)],
  [2, 'ch_tu_van', 'Cơ hội được tư vấn trong kỳ', 'cơ hội', 'Ngay_tu_van', (m, P, t) => ev(m, 'Ngay_tu_van', P, t)],
  [2, 'ch_chap_thuan', 'Cơ hội được chấp thuận trong kỳ', 'cơ hội', 'Ngay_chap_thuan', (m, P, t) => ev(m, 'Ngay_chap_thuan', P, t)],
  [2, 'ch_active', 'KH đạt active 30 ngày trong kỳ', 'KH', 'Ngay_active_30d', (m, P, t) => ev(m, 'Ngay_active_30d', P, t)],
  [2, 'tiep_can', 'Lượt tiếp cận của RM trong kỳ', 'lượt', 'Ngay_dau_tuan', (m, P, t) => wk(T(m, 2, '07_HoatDong_RM'), 'Ngay_dau_tuan', 'Luot_tiep_can', P, t)],
  [2, 'buoi_tu_van', 'Buổi tư vấn của RM trong kỳ', 'buổi', 'Ngay_dau_tuan', (m, P, t) => wk(T(m, 2, '07_HoatDong_RM'), 'Ngay_dau_tuan', 'Buoi_tu_van', P, t)],
  [3, 'rm_co_hoi', 'Cơ hội mới RM tạo trong kỳ (480 dòng hoạt động)', 'cơ hội', 'Ngay_dau_tuan', (m, P, t) => wk(T(m, 3, '04_HoatDong_480'), 'Ngay_dau_tuan', 'Co_hoi_moi', P, t)],
  [3, 'rm_coaching', 'Lần coaching trong kỳ', 'lần', 'Ngay_dau_tuan', (m, P, t) => wk(T(m, 3, '04_HoatDong_480'), 'Ngay_dau_tuan', 'Lan_coaching', P, t)],
  [3, 'rm_sla', 'SLA bình quân của RM', 'ngày', 'Ngay_dau_tuan', (m, P, t) => { const r = T(m, 3, '04_HoatDong_480').filter(x => inP(x.Ngay_dau_tuan, P, t)); return { v: avgF(r, 'SLA_ngay'), ok: r.length > 0 }; }],
  [3, 'qs_diem', 'Điểm quan sát RM bình quân (1–5)', 'điểm', 'Ngay_quan_sat', (m, P, t) => { const r = T(m, 3, '05_QuanSat_120').filter(x => inP(x.Ngay_quan_sat, P, t)); return { v: avgF(r, 'Diem_1_5'), ok: r.length > 0, note: r.length ? `${r.length} lượt quan sát` : '' }; }],
  [4, 'cd_co_hoi', 'Cơ hội chiến dịch tạo trong kỳ', 'cơ hội', 'Ngày tạo', (m, P, t) => { const r = T(m, 4, '05_CRM_TH3'); return { v: cnt(r, 'Ngày tạo', P, t), ok: has(r, 'Ngày tạo', P, t) }; }],
  [4, 'cd_chap_thuan', 'Cơ hội chiến dịch tạo trong kỳ đã được chấp thuận', 'cơ hội', 'Ngày tạo', (m, P, t) => { const r = T(m, 4, '05_CRM_TH3').filter(x => inP(x['Ngày tạo'], P, t)); return { v: sumF(r, 'Đã chấp thuận'), ok: r.length > 0 }; }],
  [4, 'cd_active', 'Active30 từ cơ hội chiến dịch tạo trong kỳ', 'KH', 'Ngày tạo', (m, P, t) => { const r = T(m, 4, '05_CRM_TH3').filter(x => inP(x['Ngày tạo'], P, t)); return { v: sumF(r, 'Active30'), ok: r.length > 0 }; }],
  [4, 'cd_tiep_can', 'Lượt tiếp cận chiến dịch trong kỳ', 'lượt', 'Ngày đầu tuần', (m, P, t) => wk(T(m, 4, '04_HD_RM'), 'Ngày đầu tuần', 'Tiếp cận', P, t)],
  [5, 'gv_giao', 'Việc được giao trong kỳ', 'việc', 'Ngay_giao', (m, P, t) => { const r = T(m, 5, 'GIAO_VIEC'); return { v: cnt(r, 'Ngay_giao', P, t), ok: hasTask(r, P, t) }; }],
  [5, 'gv_den_han', 'Việc đến hạn trong kỳ', 'việc', 'Han_hoan_thanh', (m, P, t) => { const r = T(m, 5, 'GIAO_VIEC'); return { v: r.filter(x => normDate(x.Han_hoan_thanh) >= P.from && normDate(x.Han_hoan_thanh) <= P.to).length, ok: hasTask(r, P, t) }; }],
  [5, 'gv_xong', 'Việc hoàn thành trong kỳ', 'việc', 'Ngay_cap_nhat', (m, P, t) => { const r = T(m, 5, 'GIAO_VIEC'); return { v: r.filter(x => x.Trang_thai === 'Hoàn thành' && inP(x.Ngay_cap_nhat, P, t)).length, ok: hasTask(r, P, t) }; }],
  [5, 'gv_qua_han', 'Việc quá hạn tại ngày cuối kỳ', 'việc', 'Han_hoan_thanh; Ngay_cap_nhat', (m, P, t) => { const r = T(m, 5, 'GIAO_VIEC'); const e = P.to < t ? P.to : t; return { v: overdueAt(r, e).length, ok: hasTask(r, P, t), note: `tính tại ${vn(e)}` }; }],
  [5, 'bb_hop', 'Cuộc họp có biên bản trong kỳ', 'biên bản', 'Ngay_hop', (m, P, t) => { const r = T(m, 5, 'BIEN_BAN_HOP'); return { v: cnt(r, 'Ngay_hop', P, t), ok: true }; }],
];
function lastCut(rows, P, today) {
  const ds = [...new Set(rows.map(r => normDate(r['Ngày chốt dữ liệu'])).filter(d => d && inP(d, P, today)))].sort();
  if (!ds.length) return null; const date = ds[ds.length - 1];
  return { date, rows: rows.filter(r => normDate(r['Ngày chốt dữ liệu']) === date) };
}
function monthSum(rows, f, P, t) { const r = rows.filter(x => inP(x.month, P, t)); return { v: r.length ? sumF(r, f) : null, ok: r.length > 0 }; }
function monthAvg(rows, f, P, t) {
  const by = {}; rows.filter(x => inP(x.month, P, t)).forEach(x => { const k = normDate(x.month).slice(0, 7); by[k] = (by[k] || 0) + (num(x[f]) || 0); });
  const v = Object.values(by); return { v: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, ok: v.length > 0, note: v.length ? `bình quân ${v.length} tháng` : '' };
}
function ev(m, col, P, t) { const r = T(m, 2, '05_CRM_CoHoi'); return { v: cnt(r, col, P, t), ok: has(r, 'Ngay_tao', P, t) || has(r, col, P, t) }; }
function wk(rows, dcol, f, P, t) { const r = rows.filter(x => inP(x[dcol], P, t)); return { v: r.length ? sumF(r, f) : null, ok: r.length > 0, note: r.length ? `${new Set(r.map(x => normDate(x[dcol]))).size} tuần dữ liệu` : '' }; }
function hasTask(r, P, t) { return P.from <= t && r.some(x => normDate(x.Ngay_giao) && normDate(x.Ngay_giao) <= P.to); }
function overdueAt(rows, e) {
  return rows.filter(x => { const h = normDate(x.Han_hoan_thanh), g = normDate(x.Ngay_giao), u = normDate(x.Ngay_cap_nhat);
    if (!h || h >= e || (g && g > e)) return false;
    const closed = DONE.has(x.Trang_thai) && (!u || u <= e); return !closed; });
}

// Số liệu chi nhánh theo kỳ
function branchPeriod(mods, P, t) {
  const by = {};
  const add = (id, k, v) => { if (!/^CN\d+$/.test(String(id || ''))) return; (by[id] = by[id] || { Ma_CN: id })[k] = (by[id][k] || 0) + v; };
  T(mods, 2, '05_CRM_CoHoi').forEach(r => {
    if (inP(r.Ngay_tao, P, t)) add(r.Ma_CN, 'co_hoi_tao', 1);
    if (inP(r.Ngay_chap_thuan, P, t)) add(r.Ma_CN, 'chap_thuan', 1);
    if (inP(r.Ngay_active_30d, P, t)) add(r.Ma_CN, 'active30', 1);
  });
  T(mods, 4, '05_CRM_TH3').forEach(r => { if (inP(r['Ngày tạo'], P, t)) add(r['Mã CN'], 'active30_chien_dich', num(r.Active30) || 0); });
  const e = P.to < t ? P.to : t;
  overdueAt(T(mods, 5, 'GIAO_VIEC'), e).forEach(r => add(r.Ma_CN, 'viec_qua_han_cuoi_ky', 1));
  T(mods, 5, 'GIAO_VIEC').forEach(r => { if (r.Trang_thai === 'Hoàn thành' && inP(r.Ngay_cap_nhat, P, t)) add(r.Ma_CN, 'viec_hoan_thanh', 1); });
  return by;
}

// Số liệu của một kỳ
export function periodSnapshot(mods, P, today, modSet) {
  const rows = PM.filter(([i]) => !modSet || modSet.has(i)).map(([i, key, label, unit, col, f]) => {
    const r = f(mods, P, today);
    return { mod: i, key, phan_he: MODULE_NAMES[i], chi_so: label, don_vi: unit, gia_tri: r.ok ? round(r.v, 2) : null, ...(r.ok ? {} : { ghi_chu: 'chưa có dữ liệu kỳ này' }), ...(r.ok && r.note ? { ghi_chu: r.note } : {}) };
  });
  return { ky: P.label, tu: vn(P.from), den: vn(P.to < today ? P.to : today), chua_ket_thuc: P.to >= today, chi_so: rows, chi_nhanh: branchPeriod(mods, P, today) };
}

const LIMITS = [
  'Hoàn thành KPI (%), CASA bình quân Q3, số RM cần coaching/rào cản, chi phí chiến dịch là số luỹ kế trong sheet nguồn (không có cột ngày) nên không tách theo kỳ.',
  'Phân hệ 02 có số theo tháng (cột month) nên không so được theo tuần.',
];

// So sánh hai kỳ. Mọi chênh lệch do code tính.
export function comparePeriods(mods, A, B, today, modSet) {
  const a = periodSnapshot(mods, A, today, modSet), b = periodSnapshot(mods, B, today, modSet);
  const chi_so = a.chi_so.map((x, k) => {
    const y = b.chi_so[k], va = x.gia_tri, vb = y.gia_tri;
    const o = { phan_he: x.phan_he, chi_so: x.chi_so, don_vi: x.don_vi, ky_a: va, ky_b: vb };
    if (va === null || vb === null) o.ghi_chu = 'chưa có dữ liệu để so sánh' + (va === null && vb === null ? ' ở cả hai kỳ' : va === null ? ` ở ${A.label}` : ` ở ${B.label}`);
    else { o.chenh_lech = round(va - vb, 2); o.thay_doi_pct = vb ? round((va - vb) / Math.abs(vb) * 100, 1) : null; }
    if (x.ghi_chu && va !== null) o.ghi_chu_ky_a = x.ghi_chu;
    if (y.ghi_chu && vb !== null) o.ghi_chu_ky_b = y.ghi_chu;
    return o;
  });
  const ids = [...new Set([...Object.keys(a.chi_nhanh), ...Object.keys(b.chi_nhanh)])].sort();
  const keys = ['co_hoi_tao', 'chap_thuan', 'active30', 'active30_chien_dich', 'viec_hoan_thanh', 'viec_qua_han_cuoi_ky'];
  const chi_nhanh = ids.map(id => {
    const o = { Ma_CN: id };
    keys.forEach(k => { const va = a.chi_nhanh[id]?.[k] || 0, vb = b.chi_nhanh[id]?.[k] || 0; o[k] = { ky_a: va, ky_b: vb, chenh_lech: va - vb }; });
    return o;
  });
  return { ky_a: A.label, ky_b: B.label, ky_a_den: a.den, ky_b_den: b.den,
    ...(a.chua_ket_thuc ? { luu_y_ky_a: `${A.label} chưa kết thúc, số liệu đến ${a.den}` } : {}),
    ...(b.chua_ket_thuc ? { luu_y_ky_b: `${B.label} chưa kết thúc, số liệu đến ${b.den}` } : {}),
    chi_so, chi_nhanh, gioi_han: LIMITS };
}

// Khoảng thời gian có dữ liệu của từng phân hệ (FAQ102)
const COVER = [
  [['DN moi va cap nhat', 'Ngày nhập vào bảng'], ['DN tiem nang va du no', 'Ngày chốt dữ liệu'], ['Danh muc van ban', 'Ngày ban hành']],
  [['GIAO_DICH', 'month'], ['CRM_CO_HOI', 'created']],
  [['05_CRM_CoHoi', 'Ngay_tao'], ['07_HoatDong_RM', 'Ngay_dau_tuan']],
  [['04_HoatDong_480', 'Ngay_dau_tuan'], ['05_QuanSat_120', 'Ngay_quan_sat']],
  [['05_CRM_TH3', 'Ngày tạo'], ['04_HD_RM', 'Ngày đầu tuần']],
  [['GIAO_VIEC', 'Ngay_giao'], ['GIAO_VIEC', 'Ngay_cap_nhat'], ['BIEN_BAN_HOP', 'Ngay_hop']],
];
export function availablePeriods(mods, today) {
  return COVER.map((cols, i) => {
    const v = cols.flatMap(([t, c]) => T(mods, i, t).map(r => normDate(r[c]))).filter(d => d && d.slice(0, d.length) <= today.slice(0, d.length)).sort();
    if (!v.length) return { phan_he: MODULE_NAMES[i], co_du_lieu: false };
    const monthOnly = v.every(d => d.length === 7);
    return { phan_he: MODULE_NAMES[i], tu: vn(v[0]), den: vn(v[v.length - 1]), so_sanh_duoc: monthOnly ? 'tháng, quý, năm' : 'tuần, tháng, quý, năm' };
  });
}
export function coverageText(mods, today) {
  return availablePeriods(mods, today).map(p => p.co_du_lieu === false ? `• ${p.phan_he}: chưa có dữ liệu theo ngày` : `• ${p.phan_he}: ${p.tu} – ${p.den} (so được theo ${p.so_sanh_duoc})`).join('\n');
}
