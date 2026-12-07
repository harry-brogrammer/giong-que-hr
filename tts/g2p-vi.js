// G2P tiếng Việt chạy trong trình duyệt, bám theo sea-g2p (Python/Rust) mà VieNeu-TTS dùng lúc train.
// Bảng âm tiết (assets/g2p-vi.json) sinh bằng scripts/build_web_g2p.py từ chính sea-g2p; phần chuẩn hoá số,
// dấu câu ở đây viết lại theo hành vi đo được của sea-g2p (xem web/test/g2p_diff.mjs).

const TONE_MARKS = { "̀": 1, "́": 2, "̉": 3, "̃": 4, "̣": 5 };
const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const EN_MARK = "§";   // tiền tố cho chữ cái đọc kiểu tiếng Anh (tương ứng <en>…</en> của sea-g2p)

export class VietG2P {
  constructor(pack) {
    this.syl = pack.syl;
    this.en = pack.en || {};
    this.letters = pack.letters || {};
    this.vnLetters = pack.vnLetters || {};
    this.abbr = pack.abbr || {};
    this.xunau = pack.xunau || {};
  }

  // Viết tắt in hoa → chữ đọc được, theo từ điển viết tắt của sea-g2p (HR → hát rờ, AI → <en>a i</en>)
  expandAbbr(tok) {
    const v = this.abbr[tok] ?? [...tok.toLowerCase()].map((c) => this.vnLetters[c] || c).join(" ");
    return v.replace(/<en>(.*?)<\/en>/g, (_, x) => x.split(" ").map((c) => EN_MARK + c).join(" "));
  }

  static async load(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Không tải được ${url}: ${r.status}`);
    return new VietG2P(await r.json());
  }

  // ── âm tiết ────────────────────────────────────────────────────────────────
  syllable(word) {
    const d = word.normalize("NFD");
    let tone = 0, base = "";
    for (const ch of d) {
      if (ch in TONE_MARKS) tone = TONE_MARKS[ch];
      else base += ch;
    }
    const row = this.syl[base.normalize("NFC")];
    return row ? row[tone] : null;
  }

  word(w) {
    if (w.startsWith(EN_MARK)) return this.letters[w.slice(1).toLowerCase()] || "";
    const lw = w.toLowerCase();
    const v = this.syllable(lw);
    if (v) return v;
    if (lw in this.en) return this.en[lw];
    // từ lạ: đọc từng chữ cái
    const out = [];
    for (const ch of lw) {
      if (this.letters[ch]) out.push(this.letters[ch]);
      else {
        const s = this.syllable(ch);
        if (s) out.push(s);
      }
    }
    return out.join(" ");
  }

  // ── chuẩn hoá chữ ──────────────────────────────────────────────────────────
  static readInt(str) {
    const s = str.replace(/^0+(?=\d)/, "");
    if (str.length > 1 && str[0] === "0") return [...str].map((c) => DIGITS[+c]).join(" ");
    const n = s.length;
    if (n > 15) return [...s].map((c) => DIGITS[+c]).join(" ");
    const groups = [];
    for (let i = n; i > 0; i -= 3) groups.unshift(s.slice(Math.max(0, i - 3), i));
    const units = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ"];
    const parts = [];
    groups.forEach((g, gi) => {
      const v = +g;
      const unit = units[groups.length - 1 - gi];
      if (v === 0) return;
      const full = gi > 0;   // nhóm sau nhóm đầu: đọc đủ "không trăm", "lẻ"
      parts.push(VietG2P.read3(g.padStart(full ? 3 : g.length, "0"), full) + (unit ? " " + unit : ""));
    });
    return parts.length ? parts.join(" ") : "không";
  }

  static read3(g, full) {
    const v = +g;
    const h = Math.floor(v / 100), t = Math.floor((v % 100) / 10), u = v % 10;
    const out = [];
    if (g.length === 3 && (h > 0 || full)) out.push(DIGITS[h], "trăm");
    if (t === 0) {
      if (u && out.length) out.push("lẻ");
      if (u) out.push(DIGITS[u]);
    } else if (t === 1) {
      out.push("mười");
      if (u === 5) out.push("lăm");
      else if (u) out.push(DIGITS[u]);
    } else {
      out.push(DIGITS[t], "mươi");
      if (u === 1) out.push("mốt");
      else if (u === 5) out.push("lăm");
      else if (u) out.push(DIGITS[u]);
    }
    return out.join(" ");
  }

  static readNumber(tok) {
    // 1.500.000 | 2,5 | 15000
    if (/^\d{1,3}(\.\d{3})+$/.test(tok)) return VietG2P.readInt(tok.replace(/\./g, ""));
    const m = tok.match(/^(\d+),(\d+)$/);
    if (m) return `${VietG2P.readInt(m[1])} phẩy ${VietG2P.readInt(m[2])}`;
    return VietG2P.readInt(tok);
  }

  normalize(text) {
    let t = text.normalize("NFC");
    t = t.replace(/[\r\n]+/g, " ");
    // ngày tháng, giờ
    t = t.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_, d, m, y) =>
      `ngày ${VietG2P.readInt(d)} tháng ${VietG2P.readInt(m)} năm ${VietG2P.readInt(y)}`);
    t = t.replace(/\b(ngày|mồng|mùng)\s+(\d{1,2})\/(\d{1,2})\b/gi, (_, w, d, m) => `${w} ${VietG2P.readInt(d)} tháng ${VietG2P.readInt(m)}`);
    t = t.replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, mm) => `${VietG2P.readInt(String(+h))} giờ ${VietG2P.readInt(String(+mm))} phút`);
    t = t.replace(/\b(\d{1,2})h(\d{2})\b/g, (_, h, mm) => `${VietG2P.readInt(String(+h))} giờ ${VietG2P.readInt(String(+mm))} phút`);
    t = t.replace(/\b(\d{1,2})h\b/g, (_, h) => `${VietG2P.readInt(h)} giờ`);
    t = t.replace(/\b(\d+)\/(\d+)\b/g, (_, a, b) => `${VietG2P.readInt(a)} trên ${VietG2P.readInt(b)}`);
    t = t.replace(/(\d+(?:[.,]\d+)*)\s*%/g, (_, n) => `${VietG2P.readNumber(n)} phần trăm`);
    t = t.replace(/\b(\d+)\s*tr\b/gi, (_, n) => `${VietG2P.readInt(n)} triệu`);
    t = t.replace(/\b(\d+)\s*k\b/gi, (_, n) => `${VietG2P.readInt(n)} ca`);
    t = t.replace(/#(\d+)/g, (_, n) => [...n].map((c) => DIGITS[+c]).join(" "));
    // chữ dính số: T2 → tê hai, A4 → a bốn, x2 → ích hai
    t = t.replace(/\b([A-Za-z])(\d+)\b/g, (_, l, n) => `${this.vnLetters[l.toLowerCase()] || l} ${VietG2P.readNumber(n)}`);
    t = t.replace(/\b[A-Z]{2,}\b/g, (a) => this.expandAbbr(a));
    t = t.replace(/(\p{L})-(\d)/gu, "$1 $2");
    t = t.replace(/(\p{L})-(\p{L})/gu, "$1 $2");
    const UNITS = { kg: "ki lô gam", km: "ki lô mét", cm: "xen ti mét", mm: "mi li mét", ml: "mi li lít" };
    t = t.replace(/(\d)\s*(kg|km|cm|mm|ml)\b/gi, (_, d, u) => `${d} ${UNITS[u.toLowerCase()]}`);
    t = t.replace(/\d+(?:[.,]\d+)*/g, (n) => ` ${VietG2P.readNumber(n)} `);
    return t.replace(/\s+/g, " ").trim();
  }

  // ── câu → phoneme ──────────────────────────────────────────────────────────
  // Dấu câu: , ; : ( ) " - — → "," ; … ! ? . giữ dạng kết câu; nhiều dấu liền nhau gộp một.
  // xunau: đè phoneme theo bảng xunau_safe (ngã → hỏi ở nẫu, bữa, dẫy… và vài cụm "dữ lắm", "trễ rầu")
  phonemize(text, { xunau = false } = {}) {
    const norm = this.normalize(text);
    const toks = norm.match(/§?[\p{L}\p{M}]+|[.,!?;:…()"“”'‘’\-–—]/gu) || [];
    const out = [];
    let words = 0;
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i];
      if (/^§?[\p{L}\p{M}]+$/u.test(tk)) {
        let ph = null;
        if (xunau) {
          const two = i + 1 < toks.length ? `${tk} ${toks[i + 1]}`.toLowerCase() : null;
          if (two && this.xunau[two]) { ph = this.xunau[two]; i++; }
          else ph = this.xunau[tk.toLowerCase()] ?? null;
        }
        ph ??= this.word(tk);
        if (ph) { out.push({ w: ph }); words += ph.split(" ").length; }
        continue;
      }
      let p = tk;
      if (p === "…") p = ".";
      else if (/[;:()\-–—]/.test(p)) p = ",";
      else if (/['‘’"“”]/.test(p)) continue;
      if (!out.length) continue;
      const last = out[out.length - 1];
      if (last.p) {
        if (p !== ",") last.p = p;   // dấu kết câu thắng dấu phẩy
      } else out.push({ p });
    }
    while (out.length && out[out.length - 1].p === "," && out.length > 1) out.pop();
    // punc_norm: câu < 5 tiếng → ép kết bằng "."; câu dài thiếu dấu kết → thêm "."
    const last = out[out.length - 1];
    if (words < 5) {
      if (last && last.p) last.p = ".";
      else out.push({ p: "." });
    } else if (!last || !last.p) out.push({ p: "." });
    let s = "";
    for (const o of out) {
      if (o.w) s += (s ? " " : "") + o.w;
      else s += o.p;
    }
    return s;
  }
}
