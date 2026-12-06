// lib/report.js — Tính toán dùng chung cho bot Zalo (cùng logic với email tuần WeeklyReport.gs).
// JavaScript thuần: không gọi mạng, không gọi Gemini.

export const MODULE_NAMES = ['01 · Môi trường kinh doanh', '02 · Khách hàng hiện hữu', '03 · Phễu kinh doanh và KPI',
  '04 · Hiệu suất RM và coaching', '05 · Hiệu quả chiến dịch', '06 · Giao việc và thực thi'];

const DONE = new Set(['Hoàn thành', 'Hủy']);
export function num(x) { const n = typeof x === 'number' ? x : parseFloat(String(x ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; }
function sum(rows, f) { return rows.reduce((s, r) => s + (num(typeof f === 'function' ? f(r) : r[f]) || 0), 0); }
function ratioPct(x) { const n = num(x); return n === null ? null : (Math.abs(n) <= 1.5 ? n * 100 : n); }
export function round(x, d = 1) { return x === null || x === undefined || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d; }
function groupBy(rows, f) { const m = {}; rows.forEach(r => { const k = typeof f === 'function' ? f(r) : r[f]; (m[k] = m[k] || []).push(r); }); return m; }

// ---------- Chỉ số chính từng phân hệ ----------
export function moduleMetrics(mods, today) {
  const T = i => mods[i]?.tables || {};
  const M = [];
  const add = (mod, key, label, value, unit = '') => M.push({ mod, key, label, value: round(value, 1), unit });
  const vb = T(0)['Danh muc van ban'] || [], dnm = T(0)['DN moi va cap nhat'] || [], dnt = T(0)['DN tiem nang va du no'] || [];
  add(0, 'vb_p1', 'Văn bản/chính sách ưu tiên P1', vb.filter(r => r['Ưu tiên'] === 'P1').length, 'văn bản');
  add(0, 'dn_moi', 'DN mới/cập nhật hồ sơ', dnm.length, 'DN');
  add(0, 'dn_tn_cao', 'DN tiềm năng đánh giá Cao', dnt.filter(r => r['Đánh giá tiềm năng'] === 'Cao').length, 'DN');
  add(0, 'du_no_tctd', 'Tổng dư nợ DN tiềm năng tại TCTD khác', sum(dnt, 'Tổng dư nợ tại TCTD (tỷ VND)'), 'tỷ');
  const kh = T(1).KH_360 || [], crm1 = T(1).CRM_CO_HOI || [], rm86 = T(1).DM_RM_86 || [];
  add(1, 'kh', 'Khách hàng trong danh mục', kh.length, 'KH');
  add(1, 'casa_q3', 'CASA bình quân Q3', sum(kh, 'casa_q3'), 'tỷ');
  add(1, 'kyc_chua', 'KH chưa hoàn tất KYC', kh.filter(r => r.kyc && r.kyc !== 'Hoàn tất').length, 'KH');
  add(1, 'crm_cohoi', 'Cơ hội bán chéo (CRM)', crm1.length, 'cơ hội');
  add(1, 'rm_thidiem', 'RM thí điểm', rm86.filter(r => String(r.pilot) === '1').length, 'RM');
  const kc = T(2)['09_KPI_CN'] || [];
  const tgt = sum(kc, 'KH_active_muc_tieu'), act = sum(kc, 'Active30');
  add(2, 'co_hoi', 'Cơ hội trong phễu', sum(kc, 'Co_hoi'), 'cơ hội');
  add(2, 'tu_van', 'Đã tư vấn', sum(kc, 'Tu_van'), 'cơ hội');
  add(2, 'chap_thuan', 'Đã chấp thuận', sum(kc, 'Chap_thuan'), 'cơ hội');
  add(2, 'active30', 'KH active 30 ngày', act, 'KH');
  add(2, 'kpi_vung', 'Hoàn thành KPI vùng (Active30 / mục tiêu)', tgt ? act / tgt * 100 : null, '%');
  const pt = T(3)['08_PhanTich_RM'] || [], rc = T(3)['06_RaoCan_40'] || [], kh4 = T(3)['11_KeHoach_RM'] || [];
  add(3, 'rm_coaching', 'RM có ≥2 nhóm năng lực dưới 4', pt.filter(r => (num(r.So_nhom_nang_luc_duoi4) || 0) >= 2).length, 'RM');
  add(3, 'rm_raocan', 'RM có rào cản hệ thống ≥4/5', rc.filter(r => (num(r.Muc_do_rao_can_1_5) || 0) >= 4).length, 'RM');
  add(3, 'kh_chua_bd', 'Kế hoạch hỗ trợ RM chưa bắt đầu', kh4.filter(r => r.Trang_thai === 'Chưa bắt đầu').length, 'kế hoạch');
  const cp = T(4)['08_ChiPhi'] || [], hq = T(4)['09_HieuQua'] || [];
  const aT = sum(hq, 'Active30 thực hiện'), cost = sum(cp, 'Tổng chi phí (triệu)');
  add(4, 'chi_phi', 'Tổng chi phí chiến dịch', cost, 'triệu');
  add(4, 'active_t', 'Active30 nhóm thực hiện', aT, 'KH');
  add(4, 'active_dc', 'Active30 nhóm đối chứng', sum(hq, 'Active30 đối chứng'), 'KH');
  add(4, 'cp_active', 'Chi phí / 1 KH active (nhóm thực hiện)', aT ? cost / aT : null, 'triệu');
  const gv = T(5).GIAO_VIEC || [], bb = T(5).BIEN_BAN_HOP || [];
  const open = gv.filter(r => !DONE.has(r.Trang_thai));
  add(5, 'gv_tong', 'Tổng việc được giao', gv.length, 'việc');
  add(5, 'gv_xong', 'Việc hoàn thành', gv.filter(r => r.Trang_thai === 'Hoàn thành').length, 'việc');
  add(5, 'gv_quahan', 'Việc quá hạn chưa xong', open.filter(r => r.Han_hoan_thanh && r.Han_hoan_thanh < today).length, 'việc');
  add(5, 'gv_cho', 'Việc chờ phối hợp', gv.filter(r => r.Trang_thai === 'Chờ phối hợp').length, 'việc');
  add(5, 'gv_tiendo', 'Tiến độ bình quân', gv.length ? sum(gv, 'Tien_do_pct') / gv.length : null, '%');
  add(5, 'bb', 'Biên bản họp', bb.length, 'biên bản');
  return M;
}

// ---------- Bảng chi nhánh ghép các phân hệ ----------
export function branchMatrix(mods, today) {
  const T = i => mods[i]?.tables || {};
  const by = (rows, f) => groupBy(rows || [], f);
  const kc = by(T(2)['09_KPI_CN'], 'Ma_CN'), kh = by(T(1).KH_360, 'branch_id'), crm = by(T(1).CRM_CO_HOI, 'branch_id');
  const pt = by(T(3)['08_PhanTich_RM'], 'Ma_CN'), rc = by(T(3)['06_RaoCan_40'], 'Ma_CN');
  const cp = by(T(4)['08_ChiPhi'], 'Mã CN'), hq = by(T(4)['09_HieuQua'], 'Mã CN'), gv = by(T(5).GIAO_VIEC, 'Ma_CN');
  const names = {}; (T(2)['09_KPI_CN'] || []).forEach(r => names[r.Ma_CN] = r.Chi_nhanh);
  const ids = [...new Set([...Object.keys(kc), ...Object.keys(kh), ...Object.keys(gv)])].filter(x => /^CN\d+$/.test(x)).sort();
  return ids.map(id => {
    const k = (kc[id] || [])[0] || {}, g = gv[id] || [], open = g.filter(r => !DONE.has(r.Trang_thai));
    const aT = sum(hq[id] || [], 'Active30 thực hiện'), cost = sum(cp[id] || [], 'Tổng chi phí (triệu)');
    const late = open.filter(r => r.Han_hoan_thanh && r.Han_hoan_thanh < today).length;
    return {
      Ma_CN: id, Ten: names[id] || id,
      kpi_pct: round(ratioPct(k.Hoan_thanh_KPI)), active30: num(k.Active30), muc_tieu: num(k.KH_active_muc_tieu),
      tl_chap_thuan_tren_tu_van_pct: round(ratioPct(k.TL_chap_thuan_tren_tuvan)),
      kh: (kh[id] || []).length, casa_q3_ty: round(sum(kh[id] || [], 'casa_q3'), 2), kh_chua_kyc: (kh[id] || []).filter(r => r.kyc && r.kyc !== 'Hoàn tất').length,
      co_hoi_crm: (crm[id] || []).length,
      rm_can_coaching: (pt[id] || []).filter(r => (num(r.So_nhom_nang_luc_duoi4) || 0) >= 2).length,
      rm_rao_can_cao: (rc[id] || []).filter(r => (num(r.Muc_do_rao_can_1_5) || 0) >= 4).length,
      chi_phi_chien_dich_trieu: round(cost), active_chien_dich: aT, chi_phi_moi_kh_active_trieu: aT ? round(cost / aT, 2) : null,
      viec: g.length, viec_xong: g.filter(r => r.Trang_thai === 'Hoàn thành').length, viec_qua_han: late,
      tien_do_viec_pct: g.length ? round(sum(g, 'Tien_do_pct') / g.length) : null,
    };
  });
}

// ---------- Tương quan giữa phân hệ ----------
const CORR_PAIRS = [
  ['kpi_pct', 'viec_qua_han', 'Hoàn thành KPI (03) ↔ Số việc quá hạn (06)'],
  ['kpi_pct', 'tien_do_viec_pct', 'Hoàn thành KPI (03) ↔ Tiến độ giao việc (06)'],
  ['kpi_pct', 'rm_rao_can_cao', 'Hoàn thành KPI (03) ↔ Số RM rào cản cao (04)'],
  ['kpi_pct', 'rm_can_coaching', 'Hoàn thành KPI (03) ↔ Số RM cần coaching (04)'],
  ['kpi_pct', 'kh_chua_kyc', 'Hoàn thành KPI (03) ↔ KH chưa xong KYC (02)'],
  ['chi_phi_chien_dich_trieu', 'active_chien_dich', 'Chi phí chiến dịch ↔ KH active từ chiến dịch (05)'],
  ['casa_q3_ty', 'kpi_pct', 'CASA Q3 (02) ↔ Hoàn thành KPI (03)'],
];
function pearson(xs, ys) {
  const p = xs.map((x, i) => [num(x), num(ys[i])]).filter(([a, b]) => a !== null && b !== null);
  const n = p.length; if (n < 4) return { r: null, n };
  const mx = p.reduce((s, q) => s + q[0], 0) / n, my = p.reduce((s, q) => s + q[1], 0) / n;
  let sxy = 0, sxx = 0, syy = 0; p.forEach(([a, b]) => { sxy += (a - mx) * (b - my); sxx += (a - mx) ** 2; syy += (b - my) ** 2; });
  return { r: sxx && syy ? round(sxy / Math.sqrt(sxx * syy), 2) : null, n };
}
function strength(r) { if (r === null) return 'không đủ dữ liệu'; const a = Math.abs(r); const d = r > 0 ? 'cùng chiều' : 'ngược chiều'; return a >= 0.7 ? 'mạnh, ' + d : a >= 0.4 ? 'vừa, ' + d : 'yếu'; }
export function correlations(branches) {
  return CORR_PAIRS.map(([a, b, label]) => { const { r, n } = pearson(branches.map(x => x[a]), branches.map(x => x[b])); return { cap: label, r, so_cn: n, muc_do: strength(r) }; });
}

// ---------- Việc quá hạn ----------
export function overdueList(mods, today) {
  return ((mods[5]?.tables || {}).GIAO_VIEC || []).filter(r => !DONE.has(r.Trang_thai) && r.Han_hoan_thanh && r.Han_hoan_thanh < today)
    .sort((a, b) => a.Han_hoan_thanh.localeCompare(b.Han_hoan_thanh))
    .map(r => ({ ma: r.Ma_Viec, cn: r.Ma_CN, noi_dung: r.Noi_dung, phu_trach: r.Nguoi_phu_trach, han: r.Han_hoan_thanh, trang_thai: r.Trang_thai, tien_do: r.Tien_do_pct, vuong_mac: r.Vuong_mac || '' }));
}

// ---------- Tra cứu theo mã trong câu hỏi (GV-013, CN01_RM02, DN0013, CH3_00001, BB-GDV-20261109...) ----------
export function extractCodes(text) {
  // Mã = cụm chữ-số liền nhau (có thể nối bằng - hoặc _), có cả chữ lẫn số, dài ≥ 4 ký tự
  const found = String(text || '').match(/[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*/g) || [];
  return [...new Set(found.map(s => s.toUpperCase()).filter(s => s.length >= 4 && /\d/.test(s) && /[A-Z]/.test(s)))].slice(0, 6);
}
export function findRows(mods, codes, { maxTotal = 40 } = {}) {
  // Gom mọi bảng có dòng khớp mã, ưu tiên bảng ít dòng (bảng hồ sơ, KPI, kế hoạch) trước bảng giao dịch nhiều dòng
  const all = [];
  for (const code of codes) {
    mods.forEach((m, i) => Object.entries(m?.tables || {}).forEach(([t, rows]) => {
      const hits = rows.filter(r => Object.values(r).some(v => v !== null && String(v).toUpperCase() === code));
      if (hits.length) all.push({ ma: code, phan_he: MODULE_NAMES[i], bang: t, hits });
    }));
  }
  all.sort((x, y) => x.hits.length - y.hits.length);
  let total = 0;
  return all.map(({ hits, ...h }) => {
    const n = hits.length;
    const take = n > 20 || total >= maxTotal ? [] : hits.slice(0, n <= 5 ? 5 : 3);
    total += take.length;
    return take.length ? { ...h, so_dong: n, dong: take, ...(take.length < n ? { ghi_chu: 'Chỉ trích ' + take.length + '/' + n + ' dòng' } : {}) }
                       : { ...h, so_dong: n, ghi_chu: 'Nhiều dòng, chỉ báo số lượng' };
  });
}

// ---------- Kỳ số liệu thật của từng phân hệ (đọc từ cột ngày trong dữ liệu, không dùng ngày hôm nay) ----------
// [bảng, cột ngày, diễn giải]. Phân hệ không có cấu hình → tự dò cột ngày có nhiều giá trị nhất.
export const AS_OF = [
  [['DN tiem nang va du no', 'Ngày chốt dữ liệu', 'Ngày chốt dư nợ DN tiềm năng'], ['Du lieu thi truong', 'Ngày cắt thống kê', 'Ngày cắt số liệu thị trường'], ['DN moi va cap nhat', 'Ngày nhập vào bảng', 'DN mới nhập vào bảng']],
  [['GIAO_DICH', 'month', 'Tháng giao dịch'], ['CRM_CO_HOI', 'created', 'Ngày tạo cơ hội bán chéo']],
  [['07_HoatDong_RM', 'Ngay_dau_tuan', 'Tuần hoạt động RM'], ['05_CRM_CoHoi', 'Ngay_tao', 'Ngày tạo cơ hội trong phễu']],
  [['04_HoatDong_480', 'Ngay_dau_tuan', 'Tuần hoạt động RM'], ['05_QuanSat_120', 'Ngay_quan_sat', 'Ngày quan sát RM']],
  [['04_HD_RM', 'Ngày đầu tuần', 'Tuần hoạt động chiến dịch'], ['05_CRM_TH3', 'Ngày tạo', 'Ngày tạo cơ hội chiến dịch']],
  [['GIAO_VIEC', 'Ngay_cap_nhat', 'Ngày cập nhật tiến độ việc'], ['BIEN_BAN_HOP', 'Ngay_hop', 'Ngày họp']],
];
const DATE_RE = /^\d{4}-\d{2}(-\d{2})?$/;
function vnDate(x) { const [y, m, d] = String(x).split('-'); return d ? `${d}/${m}/${y}` : `${m}/${y}`; }
export function dataPeriods(mods, today) {
  return mods.map((m, i) => {
    const tables = m?.tables || {};
    let cfg = AS_OF[i];
    if (!cfg) { // tự dò cho báo cáo khác
      cfg = [];
      Object.entries(tables).forEach(([t, rows]) => rows.length && Object.keys(rows[0]).forEach(c => {
        const n = rows.filter(r => DATE_RE.test(String(r[c] ?? ''))).length; if (n >= rows.length * 0.5) cfg.push([t, c, t + ' · ' + c, n]);
      }));
      cfg = cfg.sort((a, b) => b[3] - a[3]).slice(0, 2);
    }
    const cot = cfg.map(([t, c, label]) => {
      const v = (tables[t] || []).map(r => String(r[c] ?? '')).filter(x => DATE_RE.test(x)).sort();
      if (!v.length) return null;
      const past = v.filter(x => x.slice(0, 10) <= today), future = v.length - past.length;
      return { noi_dung: label, tu: vnDate(v[0]), den: vnDate(v[v.length - 1]),
        ...(future ? { ghi_chu: `${future} dòng ghi ngày sau hôm nay (dữ liệu kế hoạch/mô phỏng); số liệu đã xảy ra đến ${past.length ? vnDate(past[past.length - 1]) : 'chưa có'}` } : {}) };
    }).filter(Boolean);
    return { phan_he: MODULE_NAMES[i], ky_so_lieu: cot, file_nguon_sua_luc: m?.dataUpdatedAt || null };
  });
}

// ---------- Gói ngữ cảnh gửi Gemini ----------
export function buildContext(mods, today, weekly, question) {
  const metrics = moduleMetrics(mods, today);
  const branches = branchMatrix(mods, today);
  const prevM = {}; (weekly?.metrics || []).forEach(m => prevM[m.mod + '|' + m.key] = m.value);
  const prevB = {}; (weekly?.branches || []).forEach(b => prevB[b.Ma_CN] = b);
  const codes = extractCodes(question);
  return {
    hom_nay: today,
    ky_so_lieu_tung_phan_he: dataPeriods(mods, today),
    ky_bao_cao_tuan_truoc: weekly?.date || null,
    chi_so: metrics.map(m => {
      const p = weekly ? prevM[m.mod + '|' + m.key] : undefined;
      return { phan_he: MODULE_NAMES[m.mod], chi_so: m.label, hien_tai: m.value, don_vi: m.unit,
        tuan_truoc: p ?? null, thay_doi: p === undefined || p === null || m.value === null ? null : round(m.value - p, 1) };
    }),
    chi_nhanh: branches.map(b => ({ ...b, kpi_pct_tuan_truoc: prevB[b.Ma_CN]?.kpi_pct ?? null, viec_qua_han_tuan_truoc: prevB[b.Ma_CN]?.gv_quahan ?? prevB[b.Ma_CN]?.viec_qua_han ?? null })),
    tuong_quan: correlations(branches),
    viec_qua_han: overdueList(mods, today),
    tra_cuu_theo_ma: codes.length ? findRows(mods, codes) : [],
    canh_bao_du_lieu: mods.flatMap((m, i) => (m?.warnings || []).filter(w => !/timezone/i.test(w)).map(w => MODULE_NAMES[i] + ': ' + w)),
  };
}

// ---------- Cắt câu trả lời theo giới hạn 2000 ký tự của Zalo ----------
export function splitMessage(text, max = 1900) {
  const parts = []; let rest = String(text);
  while (rest.length > max) {
    let cut = rest.lastIndexOf('\n', max);
    if (cut < max * 0.5) cut = max;            // không có chỗ xuống dòng hợp lý thì cắt cứng
    parts.push(rest.slice(0, cut)); rest = rest.slice(cut).replace(/^\n/, '');
  }
  if (rest) parts.push(rest);
  return parts.slice(0, 4);
}

// ---------- Hồ sơ ĐÃ LỌC theo kết quả tra mục lục ----------
// plan = { phan_he:[0..5], khoi:['chi_nhanh','viec_qua_han','tuong_quan','so_sanh','chat_luong'], ma_cn:['CN01'] }
export function buildSelectiveContext(mods, today, weekly, question, plan) {
  const want = new Set(plan.khoi || []);
  const modSet = new Set((plan.phan_he || []).filter(i => i >= 0 && i <= 5));
  const cns = (plan.ma_cn || []).map(s => String(s).toUpperCase());
  const compare = want.has('so_sanh') && weekly;
  const metrics = moduleMetrics(mods, today).filter(m => modSet.has(m.mod));
  const prevM = {}; (weekly?.metrics || []).forEach(m => prevM[m.mod + '|' + m.key] = m.value);
  const ctx = {
    hom_nay: today,
    ky_so_lieu: dataPeriods(mods, today).filter((_, i) => modSet.has(i)).map(p => ({ phan_he: p.phan_he, ky_so_lieu: p.ky_so_lieu })),
    chi_so: metrics.map(m => {
      const o = { phan_he: MODULE_NAMES[m.mod], chi_so: m.label, hien_tai: m.value, don_vi: m.unit };
      if (compare) { const p = prevM[m.mod + '|' + m.key]; o.tuan_truoc = p ?? null; o.thay_doi = p === undefined || p === null || m.value === null ? null : round(m.value - p, 1); }
      return o;
    }),
  };
  if (want.has('chi_nhanh') || cns.length || want.has('tuong_quan')) {
    const prevB = {}; (weekly?.branches || []).forEach(b => prevB[b.Ma_CN] = b);
    let br = branchMatrix(mods, today);
    if (want.has('tuong_quan')) ctx.tuong_quan = correlations(br);
    if (want.has('chi_nhanh') || cns.length) {
      if (cns.length) br = br.filter(b => cns.includes(b.Ma_CN));
      ctx.chi_nhanh = br.map(b => compare ? { ...b, kpi_pct_tuan_truoc: prevB[b.Ma_CN]?.kpi_pct ?? null, viec_qua_han_tuan_truoc: prevB[b.Ma_CN]?.gv_quahan ?? null } : b);
    }
  }
  if (want.has('viec_qua_han')) {
    const od = overdueList(mods, today);
    ctx.so_viec_qua_han = od.length;
    ctx.viec_qua_han = (cns.length ? od.filter(v => cns.includes(v.cn)) : od).slice(0, 12);
  }
  const codes = extractCodes(question).filter(c => !/^CN\d{2}$/.test(c) || !(want.has('chi_nhanh') || cns.length));
  if (codes.length) ctx.tra_cuu_theo_ma = findRows(mods, codes, { maxTotal: 25 });
  // Chất lượng dữ liệu: luôn kèm lỗi của các phân hệ đang dùng (để bot thêm dòng "Lưu ý dữ liệu:"); hỏi riêng về lỗi thì kèm đủ 6 phân hệ
  const dq = qualityIssues(mods, today).filter(x => want.has('chat_luong') || modSet.has(x.mod)).map(x => x.text);
  if (dq.length) ctx.canh_bao_du_lieu = want.has('chat_luong') ? dq : dq.slice(0, 8);
  return ctx;
}

// ---------- Kiểm tra chất lượng dữ liệu khi đọc sheet ----------
// Gồm: cảnh báo Apps Script (#REF!, sai định dạng %, thiếu cột…) + ngày sau hôm nay + số âm vô lý + ô trống ở cột khoá.
const NONNEG = { 1: { KH_360: ['casa_q3', 'revenue_9m'], GIAO_DICH: ['casa_avg', 'tx_count', 'fees_million'] }, 2: { '09_KPI_CN': ['Active30', 'KH_active_muc_tieu', 'Co_hoi', 'Tu_van', 'Chap_thuan'] },
  4: { '08_ChiPhi': ['Tổng chi phí (triệu)'], '09_HieuQua': ['Active30 thực hiện', 'Active30 đối chứng'] }, 5: { GIAO_VIEC: ['Tien_do_pct'] } };
const KEYCOL = { 2: { '09_KPI_CN': 'Ma_CN', '05_CRM_CoHoi': 'Ma_CoHoi' }, 5: { GIAO_VIEC: 'Ma_Viec' }, 1: { KH_360: 'customer_id' } };
export function qualityIssues(mods, today) {
  const out = [];
  mods.forEach((m, i) => {
    const tb = m?.tables || {}, P = MODULE_NAMES[i];
    (m?.warnings || []).filter(w => !/timezone/i.test(w)).forEach(w => out.push({ mod: i, text: `${P}: ${w}` }));
    (AS_OF[i] || []).forEach(([t, c]) => { const n = (tb[t] || []).filter(r => DATE_RE.test(String(r[c] ?? '')) && String(r[c]).slice(0, 10) > today).length;
      if (n) out.push({ mod: i, text: `${P}: sheet ${t}, cột ${c} có ${n} dòng ghi ngày sau hôm nay (kế hoạch/mô phỏng – không tính vào số đã xảy ra)` }); });
    Object.entries(NONNEG[i] || {}).forEach(([t, cols]) => cols.forEach(c => { const n = (tb[t] || []).filter(r => (num(r[c]) ?? 0) < 0).length;
      if (n) out.push({ mod: i, text: `${P}: sheet ${t}, cột ${c} có ${n} ô số âm (không hợp lý)` }); }));
    Object.entries(KEYCOL[i] || {}).forEach(([t, c]) => { const rows = tb[t] || []; const n = rows.filter(r => r[c] === null || r[c] === undefined || String(r[c]).trim() === '').length;
      if (rows.length && n) out.push({ mod: i, text: `${P}: sheet ${t}, cột ${c} có ${n} ô trống (cột bắt buộc)` }); });
  });
  return out;
}
