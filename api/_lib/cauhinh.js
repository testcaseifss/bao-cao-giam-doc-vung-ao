/*
 * CẤU HÌNH CHUNG – đọc từ Environment Variables của Vercel.
 * ⚠️ Không viết token/khoá vào file này. Mọi giá trị bí mật đặt trong
 *    Vercel → Project → Settings → Environment Variables.
 */

// Tách danh sách "id1, id2 ,id3" thành Set
function tachDanhSach(s) {
  return new Set(String(s || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean));
}

export const CH = {
  zaloToken: process.env.ZALO_BOT_TOKEN || '',
  zaloSecret: process.env.ZALO_WEBHOOK_SECRET || '',
  asUrl: process.env.APPS_SCRIPT_URL || '',
  asSecret: process.env.APPS_SCRIPT_SECRET || '',
  geminiKey: process.env.GEMINI_API_KEY || '',
  // ⬅️ Đổi model bằng biến GEMINI_MODEL, không cần sửa code
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  nguoiDuocPhep: tachDanhSach(process.env.ALLOWED_USER_IDS),
  nhomDuocPhep: tachDanhSach(process.env.ALLOWED_GROUP_IDS),
  tenBot: process.env.BOT_NAME || 'Trợ lí báo cáo',
  nhomCanGoiTen: String(process.env.GROUP_REQUIRE_NAME || 'false').toLowerCase() === 'true',
  maxCauHoi: Number(process.env.MAX_QUESTIONS_PER_DAY || 30),
  maxEmail: Number(process.env.MAX_EMAILS_PER_DAY || 5),
  adminKey: process.env.ADMIN_KEY || '',
  linkBaoCao: process.env.REPORT_URL || 'https://bao-cao-giam-doc-vung-ao.vercel.app/'
};

// Thiếu biến nào thì báo (dùng ở trang kiểm tra)
export function bienConThieu() {
  const can = ['ZALO_BOT_TOKEN', 'ZALO_WEBHOOK_SECRET', 'APPS_SCRIPT_URL', 'APPS_SCRIPT_SECRET', 'GEMINI_API_KEY'];
  return can.filter((k) => !process.env[k]);
}

// Che mọi giá trị bí mật nếu lỡ xuất hiện trong nội dung gửi ra ngoài
export function cheBiMat(s) {
  let t = String(s || '');
  [CH.zaloToken, CH.zaloSecret, CH.asSecret, CH.geminiKey, CH.adminKey, CH.asUrl]
    .filter((x) => x && x.length >= 8)
    .forEach((x) => { t = t.split(x).join('***'); });
  return t;
}
