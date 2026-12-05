// lib/knowledge.js — Bộ tri thức (FAQ) cho bot: đọc từ Google Sheet nếu có, không thì dùng bản gói sẵn knowledge/faq.json.
// Cung cấp: mục lục ngắn cho bước "tra mục lục", và phần tri thức đã lọc cho bước trả lời.
import BUNDLED from '../knowledge/faq.js';

const SHEETS = ['FAQ', 'TU_DIEN_CHI_SO', 'KY_SO_LIEU', 'QUY_TAC_BOT'];
const CACHE_MS = 5 * 60 * 1000;
let cache = { at: 0, kb: null, source: '' };

function bundled() { return BUNDLED; }

// CSV có ngoặc kép, xuống dòng trong ô
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [hdr, ...rest] = rows.filter(r => r.some(c => c.trim() !== ''));
  return (rest || []).map(r => Object.fromEntries((hdr || []).map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

export async function loadKnowledge() {
  if (cache.kb && Date.now() - cache.at < CACHE_MS) return cache;
  const id = process.env.FAQ_SHEET_ID;
  if (id) {
    try {
      const kb = {};
      await Promise.all(SHEETS.map(async s => {
        const r = await fetch(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(s)}`);
        if (!r.ok) throw new Error(`Sheet ${s}: HTTP ${r.status}`);
        kb[s] = parseCSV(await r.text());
      }));
      if (!kb.FAQ?.length || !kb.FAQ[0]['Mã FAQ']) throw new Error('Sheet FAQ thiếu cột "Mã FAQ"');
      cache = { at: Date.now(), kb, source: 'google-sheet' };
      return cache;
    } catch (e) { console.error('KNOWLEDGE_SHEET_ERROR', e.message, '→ dùng bản gói sẵn'); }
  }
  cache = { at: Date.now(), kb: bundled(), source: 'bundled' };
  return cache;
}

// Mục lục ngắn: mỗi dòng "Mã | câu hỏi | cách hỏi khác"
export function faqIndex(kb) {
  return kb.FAQ.map(r => `${r['Mã FAQ']} | ${r['Câu hỏi thường gặp']} | ${r['Cách hỏi khác / từ khoá'] || ''}`).join('\n');
}

const pad = i => String(i + 1).padStart(2, '0');
// Phần tri thức đã lọc theo kết quả tra mục lục
export function selectKnowledge(kb, plan) {
  const ids = new Set(plan.faq || []);
  const mods = new Set((plan.phan_he || []).map(pad));
  const faq = kb.FAQ.filter(r => ids.has(r['Mã FAQ'])).map(r => ({
    ma: r['Mã FAQ'], cau_hoi: r['Câu hỏi thường gặp'], du_lieu_can_dung: r['Dữ liệu cần dùng'],
    cach_tra_loi: r['Cách trả lời (khung)'], vi_du: r[Object.keys(r).find(k => k.startsWith('Ví dụ câu trả lời')) || ''] || '',
    loai: r['Loại câu trả lời'], goi_y_tiep: r['Câu hỏi gợi ý tiếp'],
  }));
  const tu_dien = kb.TU_DIEN_CHI_SO.filter(r => mods.has(String(r['Phân hệ']).padStart(2, '0')));
  const ky = kb.KY_SO_LIEU.filter(r => mods.has(String(r['Phân hệ']).slice(0, 2)));
  const quy_tac = kb.QUY_TAC_BOT.map(r => `${r['Quy tắc']}: ${r['Yêu cầu vận hành bot']}`);
  return { faq_lien_quan: faq, tu_dien_chi_so: tu_dien, cach_noi_ky_so_lieu: ky.map(r => `${r['Phân hệ']}: ${r['Cách bot nói']}`), quy_tac };
}
