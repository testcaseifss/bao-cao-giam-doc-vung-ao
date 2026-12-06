/*
 * GỌI ZALO BOT PLATFORM API
 * Địa chỉ: https://bot-api.zaloplatforms.com/bot<BOT_TOKEN>/<tên hàm>
 */
import { CH, cheBiMat } from './cauhinh.js';

const GOC = 'https://bot-api.zaloplatforms.com/bot';
const GIOI_HAN_KY_TU = 1900; // Zalo cho tối đa 2.000 ký tự mỗi tin, chừa khoảng an toàn

export async function goiZalo(ham, duLieu = {}) {
  const r = await fetch(`${GOC}${CH.zaloToken}/${ham}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(duLieu)
  });
  let j = {};
  try { j = await r.json(); } catch (_) { /* bỏ qua */ }
  if (!r.ok || j.ok === false) {
    console.error('[Zalo]', ham, r.status, cheBiMat(JSON.stringify(j)).slice(0, 300));
  }
  return j;
}

// Chia tin dài thành nhiều tin, cắt theo dòng
export function chiaTin(text) {
  const t = String(text || '').trim();
  if (t.length <= GIOI_HAN_KY_TU) return [t];
  const ra = [];
  let cur = '';
  for (const dong of t.split('\n')) {
    if ((cur + '\n' + dong).length > GIOI_HAN_KY_TU) {
      if (cur) ra.push(cur);
      cur = dong.length > GIOI_HAN_KY_TU ? dong.slice(0, GIOI_HAN_KY_TU) : dong;
    } else {
      cur = cur ? cur + '\n' + dong : dong;
    }
  }
  if (cur) ra.push(cur);
  return ra;
}

// Gửi tin nhắn chữ (luôn gửi vào chat.id: chat riêng hoặc nhóm)
export async function guiTin(chatId, text) {
  const sach = cheBiMat(text);
  for (const phan of chiaTin(sach)) {
    await goiZalo('sendMessage', { chat_id: chatId, text: phan });
  }
  return sach;
}

// Hiện "đang soạn tin…" cho người dùng biết bot đang xử lý
export async function dangSoan(chatId) {
  try { await goiZalo('sendChatAction', { chat_id: chatId, action: 'typing' }); } catch (_) { /* không quan trọng */ }
}
