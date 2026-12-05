// api/zalo.js — Bot Zalo trả lời Sếp dựa trên báo cáo "Giám đốc vùng ảo".
// Zalo gửi tin nhắn tới https://<du-an>.vercel.app/api/zalo → đọc API báo cáo → Gemini viết câu trả lời → gửi lại Zalo.
import { waitUntil } from '@vercel/functions';
import { buildContext, splitMessage } from '../lib/report.js';

const ZALO_API = `https://bot-api.zaloplatforms.com/bot${process.env.ZALO_BOT_TOKEN}`;
const REPORT_API = process.env.REPORT_API_URL; // URL Web App Apps Script (đuôi /exec)
const REPORT_LINK = process.env.REPORT_LINK || 'https://bao-cao-giam-doc-vung-ao.vercel.app/';
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash';
const ALLOWED = (process.env.ALLOWED_USER_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
const CACHE_MS = 5 * 60 * 1000;

// Bộ nhớ tạm trong lúc máy chủ còn "ấm" (mất khi Vercel khởi động lại – không sao)
const cache = { at: 0, mods: null, weekly: null };
const history = new Map(); // chatId → [{role, text}]
const seen = new Map();    // message_id → thời điểm, chống xử lý trùng khi Zalo gửi lại

export default {
  async fetch(request) {
    if (request.method !== 'POST') return new Response('ok');
    // Sai/thiếu mã bí mật: vẫn trả 200 (để lần gửi thử của Zalo không báo lỗi) nhưng KHÔNG xử lý gì
    if (request.headers.get('x-bot-api-secret-token') !== process.env.ZALO_WEBHOOK_SECRET) {
      console.log('IGNORED_NO_SECRET');
      return new Response('ok');
    }
    let body; try { body = await request.json(); } catch { return new Response('ok'); }
    const ev = body?.result ?? body;
    const msg = ev?.message || {};
    if (ev?.event_name && ev.event_name !== 'message.text.received') {
      if (msg.chat?.id) waitUntil(sendText(msg.chat.id, 'Hiện tôi chỉ đọc được tin nhắn chữ. Anh/chị gõ câu hỏi giúp tôi nhé.'));
      return new Response('ok');
    }
    const chatId = msg.chat?.id, userId = String(msg.from?.id ?? ''), text = String(msg.text || '').trim();
    if (!chatId || !text) return new Response('ok');
    if (msg.message_id) { if (seen.has(msg.message_id)) return new Response('ok'); seen.set(msg.message_id, Date.now()); if (seen.size > 500) seen.clear(); }
    if (msg.chat?.chat_type && msg.chat.chat_type !== 'PRIVATE') return new Response('ok'); // chỉ trả lời chat riêng

    waitUntil(handle(chatId, userId, text, msg.from?.display_name).catch(async err => {
      console.error('BOT_ERROR', err);
      await sendText(chatId, 'Xin lỗi, tôi chưa đọc được báo cáo lúc này (' + String(err.message || err).slice(0, 120) + '). Anh/chị thử lại sau ít phút.');
    }));
    return new Response('ok');
  },
};

async function handle(chatId, userId, text, name) {
  const cmd = text.toLowerCase();
  if (cmd === '/id' || cmd === 'id') return sendText(chatId, `ID Zalo của ${name || 'bạn'}: ${userId}`);
  if (ALLOWED.length && !ALLOWED.includes(userId)) {
    console.log('BLOCKED_USER', userId, name);
    return sendText(chatId, 'Đây là trợ lí nội bộ, tài khoản của bạn chưa được cấp quyền. Gửi ID sau cho quản trị viên: ' + userId);
  }
  if (['/start', '/help', 'help', 'hướng dẫn', 'xin chào', 'chào', 'hi', 'hello'].includes(cmd)) return sendText(chatId, HELP);
  if (cmd === '/moi' || cmd === '/new') { history.delete(chatId); return sendText(chatId, 'Đã bắt đầu cuộc trao đổi mới.'); }

  await zalo('sendChatAction', { chat_id: chatId, action: 'typing' });
  const force = cmd === '/capnhat' || /mới nhất|vừa cập nhật|cập nhật lại/.test(cmd);
  const { mods, weekly } = await loadReport(force);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
  const question = cmd === '/capnhat' ? 'Tóm tắt nhanh tình hình mới nhất của báo cáo.' : text;
  const ctx = buildContext(mods, today, weekly, question);
  const past = (history.get(chatId) || []).slice(-6);

  const answer = await gemini(SYSTEM, [
    ...past.map(h => ({ role: h.role, parts: [{ text: h.text }] })),
    { role: 'user', parts: [{ text: `CÂU HỎI: ${question}\n\nDỮ LIỆU BÁO CÁO (JSON):\n${JSON.stringify(ctx)}` }] },
  ]);
  const reply = (answer || 'Tôi chưa tạo được câu trả lời, anh/chị hỏi lại giúp tôi nhé.') + `\n\n📊 Xem đầy đủ: ${REPORT_LINK}`;
  history.set(chatId, [...past, { role: 'user', text: question }, { role: 'model', text: answer || '' }].slice(-6));
  for (const part of splitMessage(reply)) await sendText(chatId, part);
}

// Đọc 6 phân hệ + bản tóm tắt tuần trước (song song), giữ trong 5 phút
async function loadReport(force) {
  if (!force && cache.mods && Date.now() - cache.at < CACHE_MS) return cache;
  if (!REPORT_API) throw new Error('Chưa đặt REPORT_API_URL');
  const get = q => fetch(`${REPORT_API}?module=${q}&_=${Date.now()}`, { cache: 'no-store' }).then(r => r.json());
  const [mods, weekly] = await Promise.all([
    Promise.all([0, 1, 2, 3, 4, 5].map(async i => { const p = await get(i); if (!p.ok) throw new Error(`Phân hệ ${i + 1}: ${p.error}`); return p; })),
    get('weekly').then(p => (p.ok ? p : null)).catch(() => null),
  ]);
  Object.assign(cache, { at: Date.now(), mods, weekly });
  return cache;
}

async function gemini(system, contents) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents, generationConfig: { temperature: 0.2 } }),
  });
  const d = await res.json();
  if (!res.ok) throw new Error('Gemini HTTP ' + res.status + ' ' + (d.error?.message || '').slice(0, 80));
  return (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
}

function sendText(chatId, text) { return zalo('sendMessage', { chat_id: chatId, text: String(text).slice(0, 2000) }); }
async function zalo(method, payload) {
  const res = await fetch(`${ZALO_API}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  if (!res.ok) console.error('ZALO', method, res.status, await res.text());
}

const HELP = `Chào anh/chị, tôi là trợ lí báo cáo Giám đốc vùng ảo. Tôi đọc số liệu mới nhất của 6 phân hệ và trả lời ngay. Ví dụ:
• Tình hình tuần này thế nào?
• Chi nhánh nào KPI thấp nhất, vì sao?
• Có bao nhiêu việc quá hạn? CN01 thì sao?
• Việc GV-013 đến đâu rồi?
• So với tuần trước có gì thay đổi?
• Phễu bán hàng đang nghẽn ở khâu nào?
Lệnh: /capnhat (đọc lại số liệu mới nhất) · /moi (bắt đầu hỏi lại từ đầu)`;

const SYSTEM = `Bạn là trợ lí báo cáo của Giám đốc vùng ngân hàng, trả lời qua Zalo.
Mỗi lượt bạn nhận CÂU HỎI và DỮ LIỆU BÁO CÁO (JSON) đã được hệ thống tính sẵn từ 6 phân hệ: 01 Môi trường kinh doanh, 02 Khách hàng hiện hữu, 03 Phễu kinh doanh và KPI, 04 Hiệu suất RM và coaching, 05 Hiệu quả chiến dịch, 06 Giao việc và thực thi.
Trong JSON: chi_so (chỉ số chính, kèm tuan_truoc/thay_doi nếu có), chi_nhanh (bảng từng chi nhánh), tuong_quan (hệ số r giữa các phân hệ, tính trên các chi nhánh), viec_qua_han, tra_cuu_theo_ma (các dòng dữ liệu khớp mã trong câu hỏi), canh_bao_du_lieu, du_lieu_cap_nhat_luc, ky_bao_cao_tuan_truoc.
QUY TẮC BẮT BUỘC:
1. Chỉ dùng số và thông tin có trong DỮ LIỆU. Không tự tính số mới ngoài phép so sánh đơn giản hai số có sẵn. Không bịa.
2. Thông tin không có trong dữ liệu thì nói thẳng: "Báo cáo hiện chưa có thông tin này" và gợi ý câu hỏi gần nhất có thể trả lời.
3. Câu hỏi so với tuần trước: dùng tuan_truoc/thay_doi; nếu ky_bao_cao_tuan_truoc là null thì nói chưa có kỳ trước để so sánh.
4. Tương quan chỉ là "dấu hiệu" (ít chi nhánh), không kết luận nhân quả.
5. Câu hỏi ngoài phạm vi báo cáo: lịch sự từ chối, nhắc phạm vi.
6. Trả lời tiếng Việt, xưng "tôi", gọi "anh/chị", ngắn gọn kiểu báo cáo cho Sếp: câu đầu là kết luận chính, sau đó 2–6 gạch đầu dòng "•" có số liệu cụ thể (đơn vị, mã chi nhánh/mã việc). Không dùng markdown (**, #, bảng). Tối đa 1.500 ký tự.
7. Nếu thấy điểm đáng lo liên quan trực tiếp (việc quá hạn, KPI thấp...), thêm 1 dòng "Lưu ý:" ngắn.`;
