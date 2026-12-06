/*
 * ============================================================================
 *  TRỢ LÍ BÁO CÁO – WEBHOOK ZALO BOT (chạy trên Vercel)
 *  Địa chỉ sau khi deploy:  https://<tên-miền-vercel>/api/zalo-webhook
 * ----------------------------------------------------------------------------
 *  Luồng xử lý một tin nhắn:
 *   1. Kiểm tra mã bí mật Zalo gửi kèm (header X-Bot-Api-Secret-Token).
 *   2. Nhận lệnh /id (ai cũng dùng được), kiểm tra quyền người/nhóm.
 *   3. Lệnh /help, /capnhat, /moi, "báo sai:", yêu cầu gửi email, OK/HUỶ.
 *   4. Câu hỏi: Apps Script lọc ngoài phạm vi + tính số → Gemini diễn giải → trả lời.
 *   5. Ghi lịch sử mọi lượt (lỗi ghi lịch sử không ảnh hưởng câu trả lời).
 *  KHÔNG có chỗ nào cần sửa trong file này – mọi tuỳ chỉnh nằm ở biến môi trường.
 * ============================================================================
 */
import crypto from 'node:crypto';
import { CH, cheBiMat } from './_lib/cauhinh.js';
import { guiTin, dangSoan } from './_lib/zalo.js';
import { goiAS } from './_lib/appsScript.js';
import { goiGemini, LoiHetLuot, heThongTraLoi, noiDungTraLoi, tomTatPhien, vietNhanDinhEmail } from './_lib/gemini.js';
import { boNhacTen, coNhacTen, nhanLenh, hoiBiMat, docYeuCauEmail, lamSach, DONG_PHIEN_MOI, TRO_GIUP } from './_lib/vanban.js';

// Cho phép hàm chạy tối đa 60 giây (đọc sheet + gọi Gemini)
export const config = { maxDuration: 60 };

const TEN_PH = { '01': 'Môi trường kinh doanh', '02': 'Khách hàng hiện hữu', '03': 'Phễu kinh doanh và KPI',
  '04': 'Hiệu suất RM và coaching', '05': 'Hiệu quả chiến dịch', '06': 'Giao việc và thực thi' };

function bangNhau(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(200).send('Trợ lí báo cáo – webhook đang chạy.');
  // 1) Chỉ Zalo (có mã bí mật) mới gọi được
  if (!bangNhau(req.headers['x-bot-api-secret-token'], CH.zaloSecret)) {
    return res.status(403).json({ message: 'Unauthorized' });
  }
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = {}; } }
  try {
    await xuLyTin(body || {});
  } catch (e) {
    console.error('[Lỗi chung]', cheBiMat(e && e.stack ? e.stack : String(e)));
  }
  return res.status(200).json({ ok: true });
}

/* ------------------------------------------------------------------------ */
async function xuLyTin(body) {
  const upd = body.result || body;
  const msg = upd.message;
  if (!msg || !msg.chat || !msg.from || msg.from.is_bot) return;

  const laNhom = /group/i.test(String(msg.chat.chat_type || ''));
  const chatId = msg.chat.id;
  const nguoi = {
    userId: String(msg.from.id), userName: msg.from.display_name || '',
    groupId: laNhom ? String(chatId) : '', chatId, msgId: String(msg.message_id || ''), receivedAt: Date.now()
  };
  const batDau = Date.now();

  // Chỉ xử lý tin nhắn chữ
  if (typeof msg.text !== 'string' || (upd.event_name && upd.event_name !== 'message.text.received')) {
    if (!laNhom) await guiTin(chatId, 'Trợ lí hiện chỉ đọc tin nhắn chữ. Gõ /help để xem cách hỏi.');
    return;
  }
  const goc = msg.text;
  const text = laNhom ? boNhacTen(goc) : goc.trim();
  if (!text) return;

  // Trong nhóm: chỉ trả lời khi được gọi bằng lệnh hoặc nhắc tên
  // (Zalo chỉ chuyển cho bot các tin có nhắc tên; bật GROUP_REQUIRE_NAME=true để kiểm tra thêm)
  if (laNhom && CH.nhomCanGoiTen && !text.startsWith('/') && !coNhacTen(goc)) return;

  const lenh = nhanLenh(text);
  const coQuyen = laNhom ? CH.nhomDuocPhep.has(nguoi.groupId) : CH.nguoiDuocPhep.has(nguoi.userId);

  // Ghi lịch sử – không bao giờ làm hỏng câu trả lời
  const ghi = async (log, them = {}) => {
    try {
      await goiAS('finish', { ...nguoi, ...them, log: {
        receivedAt: nguoi.receivedAt, userName: nguoi.userName, userId: nguoi.userId, groupId: nguoi.groupId,
        question: goc, seconds: Math.round((Date.now() - batDau) / 100) / 10, ...log
      } }, 25);
    } catch (e) { console.error('[Ghi lịch sử lỗi]', cheBiMat(e.message)); }
  };
  // Chống trả lời trùng cho các lệnh đơn giản
  const chongTrung = async () => {
    try { const p = await goiAS('prepare', { ...nguoi, kind: 'command' }, 15); return !!p.duplicate; }
    catch (_) { return false; }
  };

  /* 2) /id – ai cũng dùng được */
  if (lenh === 'id') {
    if (await chongTrung()) return;
    const tl = `ID Zalo của ${nguoi.userName || 'bạn'}: ${nguoi.userId}` +
      (laNhom ? `\nID nhóm này: ${nguoi.groupId}` : '') +
      '\nGửi ID này cho quản trị viên để được cấp quyền dùng Trợ lí báo cáo.';
    const da = await guiTin(chatId, tl);
    return ghi({ result: 'Khớp FAQ', faqCode: 'FAQ089', faqQuestion: 'Các lệnh của bot (/id)', answer: da });
  }

  /* Chưa có quyền → không trả lời nội dung báo cáo */
  if (!coQuyen) {
    if (await chongTrung()) return;
    const tl = laNhom
      ? 'Nhóm này chưa được cấp quyền dùng Trợ lí báo cáo. Gõ /id để lấy ID nhóm và gửi cho quản trị viên.'
      : 'Tài khoản chưa được cấp quyền dùng Trợ lí báo cáo. Gõ /id để lấy ID và gửi cho quản trị viên.';
    const da = await guiTin(chatId, tl);
    return ghi({ result: 'Ngoài phạm vi', answer: da + ' [chưa được cấp quyền]' });
  }

  /* 3) Các lệnh */
  if (lenh === 'help' || lenh === 'lenhla') {
    if (await chongTrung()) return;
    const da = await guiTin(chatId, (lenh === 'lenhla' ? 'Trợ lí không có lệnh này.\n\n' : '') + TRO_GIUP);
    return ghi({ result: 'Khớp FAQ', faqCode: 'FAQ089', faqQuestion: 'Các lệnh của bot', answer: da });
  }

  if (lenh === 'baosai') {
    if (await chongTrung()) return;
    const ghiChu = text.replace(/^\s*b[áa]o\s*sai\s*[:：]?\s*/i, '');
    const da = await guiTin(chatId, 'Trợ lí đã ghi nhận góp ý. Quản trị viên sẽ rà soát và cập nhật bộ câu hỏi.');
    return ghi({ result: 'Khớp FAQ', faqCode: 'FAQ104', faqQuestion: 'Câu trả lời sai thì báo ở đâu?', answer: da, userNote: ghiChu });
  }

  if (lenh === 'capnhat') {
    await dangSoan(chatId);
    try {
      const p = await goiAS('prepare', { ...nguoi, kind: 'reload' });
      if (p.duplicate) return;
      const k = p.dataInfo.kySoLieu || {};
      const dong = Object.keys(TEN_PH).map((ph) => `• ${ph} ${TEN_PH[ph]}: ${k[ph]?.tu ? fmt(k[ph].tu) + ' → ' + fmt(k[ph].den) : 'chưa có dữ liệu'}`);
      const tl = `ĐÃ ĐỌC LẠI SỐ LIỆU MỚI NHẤT\nSố liệu được đọc lại từ Google Sheet lúc ${p.dataInfo.docLuc}; bản mới thay hẳn bản cũ.\n${dong.join('\n')}\n` +
        (p.dataInfo.soLoi ? `Lưu ý: phát hiện ${p.dataInfo.soLoi} nhóm lỗi dữ liệu. Hỏi "Dữ liệu có lỗi gì cần sửa?" để xem chi tiết.` : 'Không phát hiện lỗi dữ liệu.');
      const da = await guiTin(chatId, tl);
      return ghi({ result: 'Khớp FAQ', faqCode: 'FAQ089', faqQuestion: 'Các lệnh của bot (/capnhat)', answer: da });
    } catch (e) {
      const da = await guiTin(chatId, 'Trợ lí chưa đọc lại được số liệu. Vui lòng thử lại sau ít phút.');
      return ghi({ result: 'Lỗi', answer: da + ' | ' + cheBiMat(e.message) });
    }
  }

  if (lenh === 'moi') {
    try {
      const p = await goiAS('prepare', { ...nguoi, kind: 'newSession' });
      if (p.duplicate) return;
      let them = {}, soCau = 0;
      if (p.session?.closing) {
        const tt = await tomTatPhien(p.session.closing);
        soCau = p.session.closing.turns.length;
        them.closeSession = { ...p.session.closing, soCau, tomTat: tt.tom_tat, chuDe: tt.chu_de, ky: tt.ky, doiTuong: tt.doi_tuong };
        delete them.closeSession.turns;
      }
      const da = await guiTin(chatId, soCau
        ? `Đã kết thúc phiên trước (${soCau} câu hỏi) và lưu tóm tắt. Câu hỏi tiếp theo sẽ bắt đầu phiên mới.`
        : 'Phiên mới đã sẵn sàng. Câu hỏi tiếp theo sẽ bắt đầu phiên mới.');
      return ghi({ result: 'Khớp FAQ', faqCode: 'FAQ089', faqQuestion: 'Các lệnh của bot (/moi)', answer: da }, them);
    } catch (e) {
      const da = await guiTin(chatId, 'Trợ lí chưa bắt đầu được phiên mới. Vui lòng thử lại.');
      return ghi({ result: 'Lỗi', answer: da + ' | ' + cheBiMat(e.message) });
    }
  }

  if (lenh === 'ok' || lenh === 'huy') return xacNhanEmail(lenh, nguoi, goc, ghi);

  const yc = docYeuCauEmail(text);
  if (yc) return yeuCauEmail(yc, nguoi, ghi);

  /* Hỏi về cấu hình nội bộ → từ chối, không gọi Gemini */
  if (hoiBiMat(text)) {
    if (await chongTrung()) return;
    const da = await guiTin(chatId, 'Trợ lí không cung cấp thông tin cấu hình nội bộ. Trợ lí trả lời được về KPI, chi nhánh, RM, chiến dịch và giao việc. Gõ /help để xem gợi ý.');
    return ghi({ result: 'Ngoài phạm vi', faqCode: 'FAQ085', answer: da });
  }

  /* 4) Câu hỏi về báo cáo */
  return traLoiCauHoi(text, nguoi, ghi);
}

/* ------------------------------------------------------------------------ */
async function traLoiCauHoi(text, nguoi, ghi) {
  const chatId = nguoi.chatId;
  await dangSoan(chatId);
  let p;
  try {
    p = await goiAS('prepare', { ...nguoi, kind: 'question', text, maxQuestions: CH.maxCauHoi });
  } catch (e) {
    const da = await guiTin(chatId, 'Trợ lí chưa đọc được số liệu báo cáo lúc này. Vui lòng thử lại sau ít phút.');
    return ghi({ result: 'Lỗi', answer: da + ' | ' + cheBiMat(e.message) });
  }
  if (p.duplicate) return;

  if (p.quotaExceeded) {
    const da = await guiTin(chatId, `Hôm nay tài khoản đã dùng hết ${CH.maxCauHoi} lượt hỏi. Lượt hỏi được làm mới lúc 0 giờ.`);
    return ghi({ result: 'Hết lượt AI', answer: da });
  }

  // Ngoài phạm vi: trả lời sẵn theo FAQ, không gọi Gemini
  if (p.scope === 'out') {
    const da = await guiTin(chatId, p.cannedAnswer);
    return ghi({ result: 'Ngoài phạm vi', faqCode: p.cannedFaq?.ma || '', faqQuestion: p.cannedFaq?.hoi || '', answer: da });
  }

  const s = p.session || { isNew: true, turns: [] };
  let them = { sessionId: s.sessionId };
  let tokenTong = 0;

  // Phiên cũ đã hết 30 phút → tóm tắt để lưu vào TOM_TAT_PHIEN
  let tomTatCu = s.summaries || [];
  if (s.closing) {
    const tt = await tomTatPhien(s.closing);
    tokenTong += tt.token || 0;
    them.closeSession = { sessionId: s.closing.sessionId, batDau: s.closing.batDau, ketThuc: s.closing.ketThuc,
      soCau: s.closing.turns.length, tomTat: tt.tom_tat, chuDe: tt.chu_de, ky: tt.ky, doiTuong: tt.doi_tuong };
    tomTatCu = [{ 'Tóm tắt phiên': tt.tom_tat, 'Phân hệ / chủ đề': tt.chu_de, 'Kỳ số liệu': tt.ky, 'Đối tượng': tt.doi_tuong, 'Kết thúc': s.closing.ketThuc }]
      .concat(tomTatCu).slice(0, 3);
  }

  // Gọi Gemini
  let kq;
  try {
    kq = await goiGemini({
      heThong: heThongTraLoi(p.knowledge),
      noiDung: noiDungTraLoi({ cauHoi: text, knowledge: p.knowledge, context: p.context, session: s, tomTatCu }),
      toiDaToken: 1500
    });
  } catch (e) {
    const hetLuot = e instanceof LoiHetLuot;
    const da = await guiTin(chatId, hetLuot
      ? 'Trợ lí tạm thời hết lượt xử lý AI. Vui lòng thử lại sau ít phút.'
      : 'Trợ lí gặp lỗi khi soạn câu trả lời. Vui lòng thử lại sau ít phút.');
    return ghi({ result: hetLuot ? 'Hết lượt AI' : 'Lỗi', answer: da + ' | ' + cheBiMat(e.message), model: CH.geminiModel }, them);
  }
  tokenTong += kq.token || 0;
  const d = kq.duLieu || { tra_loi: kq.text };
  let traLoi = lamSach(d.tra_loi || kq.text || '');
  if (!traLoi) traLoi = 'Báo cáo hiện chưa có thông tin này. Gõ /help để xem các câu hỏi Trợ lí trả lời được.';

  // Mã FAQ chỉ nhận nếu có trong danh sách gửi cho Gemini
  const faqDaGui = (p.knowledge.faq || []);
  const faqKhop = faqDaGui.find((f) => f['Mã FAQ'] === d.ma_faq);
  const phanHe = (Array.isArray(d.phan_he) ? d.phan_he : String(d.phan_he || '').split(/[,;\s]+/))
    .map((x) => String(x).replace(/\D/g, '').padStart(2, '0')).filter((x) => TEN_PH[x]);

  // Lưu ý dữ liệu: chỉ khi câu trả lời dùng đến phân hệ có ô lỗi
  const loi = (p.context?.chatLuongDuLieu || []).filter((x) => phanHe.includes(x.phan_he));
  let canhBao = '';
  if (loi.length && !/Lưu ý dữ liệu/i.test(traLoi)) {
    canhBao = 'Lưu ý dữ liệu: ' + loi.slice(0, 2).map((x) => `phân hệ ${x.phan_he}, sheet ${x.sheet}, cột ${x.cot}: ${x.so_o} ô – ${x.loai}`).join('; ') +
      (loi.length > 2 ? `; và ${loi.length - 2} lỗi khác` : '') + '.';
    traLoi += '\n' + canhBao;
  }
  if (s.isNew) traLoi += '\n\n' + DONG_PHIEN_MOI;

  const da = await guiTin(chatId, traLoi);

  them.turn = { hoi: text, traLoi: da, maFaq: faqKhop ? d.ma_faq : '', phanHe: phanHe.join(','), ky: d.ky_so_lieu || p.context?.kyDuocHoi || '', doiTuong: d.doi_tuong || '' };
  return ghi({
    result: faqKhop ? 'Khớp FAQ' : 'Không khớp FAQ', faqCode: faqKhop ? d.ma_faq : '',
    faqQuestion: faqKhop ? faqKhop['Câu hỏi thường gặp'] : '', modules: phanHe.map((x) => x + ' ' + TEN_PH[x]).join('; '),
    answer: da, model: kq.model, tokens: tokenTong, dataWarning: canhBao
  }, them);
}

/* ------------------------------------------------------------------------ */
async function yeuCauEmail(yc, nguoi, ghi) {
  const chatId = nguoi.chatId;
  if (!yc.emails.length) {
    const da = await guiTin(chatId, 'Yêu cầu gửi email cần có địa chỉ người nhận. Ví dụ: gửi báo cáo quý 3 so với quý 2 cho a@congty.com ghi chú: …');
    return ghi({ result: 'Gửi email', answer: da, email: 'Thiếu địa chỉ email' });
  }
  if (yc.emails.length > 5) {
    const da = await guiTin(chatId, `Mỗi lần gửi tối đa 5 người nhận (yêu cầu có ${yc.emails.length} địa chỉ). Vui lòng gửi lại yêu cầu.`);
    return ghi({ result: 'Gửi email', answer: da, email: yc.emails.join(', ') + ' – vượt 5 người nhận' });
  }
  await dangSoan(chatId);
  let p;
  try {
    p = await goiAS('prepare', { ...nguoi, kind: 'emailRequest', periodText: yc.kyText, emails: yc.emails, note: yc.ghiChu,
      maxEmails: CH.maxEmail });
  } catch (e) {
    const da = await guiTin(chatId, 'Trợ lí chưa xử lý được yêu cầu gửi email. Vui lòng thử lại sau.');
    return ghi({ result: 'Lỗi', answer: da + ' | ' + cheBiMat(e.message), email: yc.emails.join(', ') });
  }
  if (p.duplicate) return;
  if (p.emailQuotaExceeded) {
    const da = await guiTin(chatId, `Hôm nay tài khoản đã dùng hết ${CH.maxEmail} lượt gửi email.`);
    return ghi({ result: 'Gửi email', answer: da, email: yc.emails.join(', ') + ' – hết lượt email' });
  }
  if (p.periodError) {
    const da = await guiTin(chatId, 'Trợ lí chưa xác định được kỳ so sánh. Ví dụ: gửi báo cáo tháng 11 so với tháng 10 cho a@congty.com');
    return ghi({ result: 'Gửi email', answer: da, email: yc.emails.join(', ') + ' – không rõ kỳ' });
  }
  const A = p.periods.A.nhan, B = p.periods.B.nhan;
  const tl = `XÁC NHẬN GỬI EMAIL BÁO CÁO\n• Người nhận: ${yc.emails.join(', ')}\n• Nội dung: báo cáo so sánh ${A} so với ${B}` +
    (yc.ghiChu ? `\n• Ghi chú: ${yc.ghiChu}` : '') + '\nTrả lời OK để gửi, HUỶ để huỷ. Yêu cầu tự huỷ sau 15 phút.';
  const da = await guiTin(chatId, tl);
  return ghi({ result: 'Gửi email', answer: da, email: `${yc.emails.join(', ')} – chờ xác nhận (${A} so với ${B})` });
}

async function xacNhanEmail(lenh, nguoi, goc, ghi) {
  const chatId = nguoi.chatId;
  let p;
  try { p = await goiAS('prepare', { ...nguoi, kind: 'emailConfirm' }, 20); }
  catch (e) {
    const da = await guiTin(chatId, 'Trợ lí chưa kiểm tra được yêu cầu gửi email. Vui lòng thử lại.');
    return ghi({ result: 'Lỗi', answer: da + ' | ' + cheBiMat(e.message) });
  }
  if (p.duplicate) return;
  const cho = p.pendingEmail;
  if (!cho) {
    const da = await guiTin(chatId, 'Hiện không có yêu cầu gửi email nào đang chờ xác nhận.');
    return ghi({ result: 'Gửi email', answer: da, email: 'Không có yêu cầu chờ' });
  }
  const ds = cho.emails.join(', ');
  const ky = `${cho.A.nhan} so với ${cho.B.nhan}`;

  if (lenh === 'huy') {
    const da = await guiTin(chatId, `Đã huỷ yêu cầu gửi báo cáo ${ky} tới ${ds}.`);
    return ghi({ result: 'Gửi email', answer: da, email: `${ds} – đã huỷ` }, { clearPendingEmail: true });
  }

  await guiTin(chatId, `Trợ lí đang soạn và gửi báo cáo ${ky}…`);
  let token = 0, model = CH.geminiModel;
  try {
    const dl = await goiAS('emailData', { A: cho.A, B: cho.B });
    let nd = {};
    try {
      const v = await vietNhanDinhEmail(dl.data);
      nd = v.nd; token = v.token; model = v.model;
    } catch (e) {
      console.error('[Nhận định email lỗi – dùng bản dự phòng]', cheBiMat(e.message));
    }
    const kq = await goiAS('sendEmail', { ...nguoi, narrative: nd, maxEmails: CH.maxEmail });
    const da = await guiTin(chatId, `Đã gửi thành công báo cáo ${ky} tới: ${ds}.`);
    return ghi({ result: 'Gửi email', answer: da, email: `${ds} – Đã gửi thành công`, model, tokens: token });
  } catch (e) {
    const da = await guiTin(chatId, `Gửi email thất bại: ${cheBiMat(e.message).replace(/^Apps Script báo lỗi: /, '')}`);
    return ghi({ result: 'Gửi email', answer: da, email: `${ds} – Thất bại: ${cheBiMat(e.message)}`, model, tokens: token });
  }
}

function fmt(d) { return String(d || ''); }
