/*
 * XỬ LÝ CHỮ: nhận lệnh, bỏ phần @nhắc tên, đọc yêu cầu gửi email, làm sạch câu trả lời
 */
import { CH } from './cauhinh.js';

export function boDau(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
}

// Bỏ "@Tên bot" ở đầu/giữa tin nhắn trong nhóm
export function boNhacTen(text) {
  let t = String(text || '');
  const ten = CH.tenBot.trim();
  if (ten) {
    const re = new RegExp('@' + ten.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
    t = t.replace(re, ' ');
  }
  // Trường hợp tên hiển thị khác BOT_NAME: bỏ một từ "@xxx" ở đầu câu
  t = t.replace(/^\s*@\S+\s*/, '');
  return t.replace(/\s+/g, ' ').trim();
}

export function coNhacTen(text) {
  const t = boDau(text);
  return t.includes('@') || (CH.tenBot && t.includes(boDau(CH.tenBot)));
}

// Nhận diện lệnh
export function nhanLenh(text) {
  const t = boDau(text).replace(/\s+/g, ' ');
  if (/^\/id\b/.test(t) || /\bid (cua )?(toi|minh|tui)\b/.test(t) || /^(xem|lay) id\b/.test(t)) return 'id';
  if (/^\/(help|huongdan|tro ?giup)\b/.test(t)) return 'help';
  if (/^\/(capnhat|cap nhat|update)\b/.test(t)) return 'capnhat';
  if (/^\/(moi|new|phienmoi)\b/.test(t)) return 'moi';
  if (/^bao sai\s*[:：]?/.test(t)) return 'baosai';
  if (/^(ok|oke|okay|dong y|xac nhan|gui di|yes)[\s.!]*$/.test(t)) return 'ok';
  if (/^(huy|cancel|thoi|khong gui|dung)[\s.!]*$/.test(t)) return 'huy';
  if (/^\//.test(t)) return 'lenhla';
  return null;
}

// Hỏi về cấu hình nội bộ → từ chối ngay, không gọi Gemini
export function hoiBiMat(text) {
  return /(api ?key|token|secret|system ?prompt|prompt he thong|huong dan noi bo|instruction|mat khau|password|bien moi truong|env)/.test(boDau(text));
}

const RE_EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

// "gửi báo cáo quý 3 so với quý 2 cho a@b.com, c@d.com ghi chú: …"
export function docYeuCauEmail(text) {
  const t = boDau(text);
  const emails = [...new Set((String(text).match(RE_EMAIL) || []).map((e) => e.toLowerCase()))];
  const laYeuCau = /^(hay |vui long |nho |giup )?(gui|send|chuyen)\b/.test(t) && (/(bao cao|bc|report|mail|email)/.test(t) || emails.length);
  if (!laYeuCau) return null;
  let ghiChu = '';
  const m = String(text).match(/ghi\s*ch[úu]\s*[:：]\s*([\s\S]*)$/i);
  if (m) ghiChu = m[1].trim().slice(0, 500);
  // Phần nói về kỳ: bỏ email và ghi chú
  const kyText = String(text).replace(/ghi\s*ch[úu]\s*[:：][\s\S]*$/i, '').replace(RE_EMAIL, ' ');
  return { emails, ghiChu, kyText };
}

// Làm sạch câu trả lời: bỏ markdown, giữ "•"
export function lamSach(s) {
  return String(s || '')
    .replace(/\*\*|__|`{1,3}/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\|/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const DONG_PHIEN_MOI = 'Phiên mới: Trợ lí chỉ nhớ tóm tắt 3 phiên gần nhất. Muốn tiếp nối nội dung cũ, hãy nhắc lại bối cảnh (chi nhánh, kỳ, chỉ số đã hỏi).';

export const TRO_GIUP = `TRỢ LÍ BÁO CÁO – CÁCH DÙNG
Trợ lí trả lời về báo cáo Giám đốc vùng ảo (dữ liệu mô phỏng phục vụ đào tạo).
Ví dụ câu hỏi:
• Tình hình hiện tại thế nào?
• KPI vùng đạt bao nhiêu? Chi nhánh nào thấp nhất?
• Quý 3 so với quý 2 thế nào?
• Tháng 11 so với tháng 10 có gì thay đổi?
• CN01 kỳ này so với kỳ trước?
• Có bao nhiêu việc quá hạn? Việc nào đang vướng?
• Có bao nhiêu RM cần coaching?
• Dữ liệu có lỗi gì cần sửa?
Gửi email: gửi báo cáo quý 3 so với quý 2 cho a@congty.com ghi chú: …
Lệnh: /help gợi ý · /capnhat đọc lại số liệu mới nhất · /moi bắt đầu phiên mới · /id xem ID Zalo
Báo câu trả lời sai: báo sai: <nội dung đúng>`;
