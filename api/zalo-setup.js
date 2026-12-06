/*
 * ============================================================================
 *  TRANG KIỂM TRA & ĐĂNG KÝ WEBHOOK (dành cho quản trị viên)
 *  Mở trên trình duyệt:
 *    https://<tên-miền-vercel>/api/zalo-setup?key=<ADMIN_KEY>
 *  Trang này:
 *    • báo thiếu biến môi trường nào
 *    • kiểm tra Bot Token (getMe), Apps Script (ping), Gemini (một câu thử)
 *    • có nút "Đăng ký webhook" – gọi setWebhook với địa chỉ /api/zalo-webhook
 *  Không có ADMIN_KEY đúng thì trang không hiện gì.
 * ============================================================================
 */
import { CH, bienConThieu, cheBiMat } from './_lib/cauhinh.js';
import { goiZalo } from './_lib/zalo.js';
import { goiAS } from './_lib/appsScript.js';
import { goiGemini } from './_lib/gemini.js';

export const config = { maxDuration: 60 };

const e = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export default async function handler(req, res) {
  const key = req.query?.key || '';
  if (!CH.adminKey || key !== CH.adminKey) return res.status(404).send('Not found');

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const webhookUrl = `https://${host}/api/zalo-webhook`;
  const hanhDong = req.query?.action || '';
  const dong = [];
  const them = (ten, ok, chiTiet) => dong.push(`<tr><td>${e(ten)}</td><td style="color:${ok ? '#1e7b34' : '#c0262d'};font-weight:bold">${ok ? 'ĐẠT' : 'CHƯA ĐẠT'}</td><td>${e(cheBiMat(chiTiet))}</td></tr>`);

  const thieu = bienConThieu();
  them('Biến môi trường bắt buộc', !thieu.length, thieu.length ? 'Thiếu: ' + thieu.join(', ') : 'Đủ');
  them('ZALO_WEBHOOK_SECRET dài 8–256 ký tự', CH.zaloSecret.length >= 8 && CH.zaloSecret.length <= 256, `${CH.zaloSecret.length} ký tự`);
  them('Danh sách người được phép', CH.nguoiDuocPhep.size > 0, `${CH.nguoiDuocPhep.size} người · ${CH.nhomDuocPhep.size} nhóm`);

  if (hanhDong === 'setwebhook') {
    const r = await goiZalo('setWebhook', { url: webhookUrl, secret_token: CH.zaloSecret });
    them('Đăng ký webhook', r.ok !== false, JSON.stringify(r.result || r).slice(0, 400));
  }
  if (hanhDong === 'deletewebhook') {
    const r = await goiZalo('deleteWebhook', {});
    them('Huỷ webhook', r.ok !== false, JSON.stringify(r.result || r).slice(0, 300));
  }

  try {
    const me = await goiZalo('getMe', {});
    them('Bot Token (getMe)', me.ok !== false && !!me.result, me.result ? `${me.result.account_name || ''} · id ${me.result.id} · vào nhóm được: ${me.result.can_join_groups}` : JSON.stringify(me).slice(0, 200));
  } catch (err) { them('Bot Token (getMe)', false, err.message); }

  try {
    const w = await goiZalo('getWebhookInfo', {});
    them('Webhook hiện tại', !!(w.result && w.result.url), w.result ? `url: ${w.result.url || '(chưa có)'}` : JSON.stringify(w).slice(0, 200));
  } catch (err) { them('Webhook hiện tại', false, err.message); }

  try {
    const p = await goiAS('ping', {}, 20);
    them('Apps Script (ping)', true, 'Giờ máy chủ: ' + p.gio);
  } catch (err) { them('Apps Script (ping)', false, err.message); }

  try {
    const g = await goiGemini({ heThong: 'Trả lời đúng một từ.', noiDung: 'Hãy trả lời: OK', json: false, toiDaToken: 20, giayCho: 20 });
    them(`Gemini (${CH.geminiModel})`, !!g.text, `Trả lời: ${g.text.trim().slice(0, 40)} · ${g.token} token`);
  } catch (err) { them(`Gemini (${CH.geminiModel})`, false, err.message); }

  const link = (a, t) => `<a style="display:inline-block;margin:6px 8px 6px 0;padding:10px 16px;background:#12284c;color:#fff;border-radius:6px;text-decoration:none" href="?key=${encodeURIComponent(key)}&action=${a}">${t}</a>`;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.status(200).send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kiểm tra Trợ lí báo cáo</title></head><body style="font-family:Arial,sans-serif;max-width:900px;margin:24px auto;padding:0 14px;color:#1d2433">
<h2 style="color:#12284c">Kiểm tra Trợ lí báo cáo</h2>
<p>Địa chỉ webhook sẽ đăng ký: <b>${e(webhookUrl)}</b></p>
${link('setwebhook', 'Đăng ký webhook')} ${link('', 'Kiểm tra lại')} ${link('deletewebhook', 'Huỷ webhook')}
<table cellpadding="8" style="border-collapse:collapse;width:100%;margin-top:14px" border="1">
<tr style="background:#12284c;color:#fff"><th align="left">Hạng mục</th><th>Kết quả</th><th align="left">Chi tiết</th></tr>${dong.join('')}</table>
</body></html>`);
}
