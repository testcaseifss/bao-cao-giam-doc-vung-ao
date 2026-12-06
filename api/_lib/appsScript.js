/*
 * GỌI GOOGLE APPS SCRIPT (Web App) – mọi lần gọi đều kèm mã bí mật APPS_SCRIPT_SECRET
 */
import { CH, cheBiMat } from './cauhinh.js';

export async function goiAS(action, duLieu = {}, giayCho = 50) {
  if (!CH.asUrl) throw new Error('Chưa khai báo APPS_SCRIPT_URL');
  const ctrl = new AbortController();
  const hen = setTimeout(() => ctrl.abort(), giayCho * 1000);
  try {
    // Apps Script trả về chuyển hướng 302 → fetch tự đi theo và lấy kết quả
    const r = await fetch(CH.asUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...duLieu, action, secret: CH.asSecret }),
      redirect: 'follow',
      signal: ctrl.signal
    });
    const text = await r.text();
    let j;
    try { j = JSON.parse(text); } catch (_) {
      throw new Error('Apps Script trả về không phải JSON (kiểm tra quyền truy cập Web App): ' + text.slice(0, 120));
    }
    if (!j.ok) throw new Error('Apps Script báo lỗi: ' + (j.loi || 'không rõ'));
    return j;
  } catch (e) {
    console.error('[AppsScript]', action, cheBiMat(e.message));
    throw e;
  } finally {
    clearTimeout(hen);
  }
}
