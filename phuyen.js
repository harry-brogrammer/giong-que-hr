// Giọng Phú Yên = model miền Nam (cùng file ONNX với miền Trung, tiền tố "miền nam: ") + lớp quy tắc dưới đây.
// Mỗi quy tắc ghi nguồn. Không có quy tắc nào bịa thêm cho vui.
//   [LXH] Lê Xuân Hoàng (2016), "Sự chuyển đổi một số nguyên âm trong phương ngữ Nam Trung Bộ và hệ quả của nó",
//         Tạp chí Khoa học Trường ĐH Phú Yên số 13, tr. 65–69 (dẫn lại Cadière 1911).
//   [VD]  ViDia2Std: 290 câu bình luận dán nhãn "southern" có dấu hiệu Bình Định–Phú Yên ("xứ nẫu", rầu, thâu, quơ…).
//         Số trong ngoặc là số lần phép thay đó xuất hiện trong 290 câu này.
//   [TCCT] Tạp chí Công Thương, "Chuyện chiều thứ 6: Lạ lùng 'chất' Phú Yên" (2019), tản văn, không phải nghiên cứu.
//
// Hai mức:
//   viết (mặc định): đúng những gì người Phú Yên thật hay viết khi bình luận. Dùng cho chữ hiển thị.
//   đọc  (deep):     thêm các biến âm của [LXH]. Đúng về phát âm nhưng gần như không ai viết ra
//                    (đo trên 290 câu: "Tết→Tớt" 0/25, "năm→nem" 0/11, "lên→lơn" 0/10). Dùng làm chữ cho TTS đọc.

// Từ vựng: chạy trước, trên cả cụm từ. "$" = cuối vế (trước dấu phẩy, dấu câu hoặc hết dòng); "?" = cuối dòng.
export const LEXICON = [
  ["người ta", "nẫu"],      // [VD] 9, [TCCT]
  ["trời ơi", "trầu quơi"], // [VD] ơi→quơi 6, [TCCT] "trầu quâu"
  ["vậy", "dẫy"],           // [VD] 16, [TCCT] "dẫy ngheng", "dẫy á"
  ["về(?!\\s+(?:việc|vấn đề|chính sách|phía|mặt))", "dìa"], // [VD] 87. "Về việc…" (= liên quan tới) thì giữ
  ["vào", "dô"],            // [VD] 8
  ["vô", "dô"],
  ["không", "hông"],        // [VD] 12
  ["chứ", "chớ"],           // [VD] 38
  ["tôi", "tui"],           // [VD] 34
  ["người", "ngừ"],         // [VD] 13
  ["cười", "cừ"],           // [VD] 2
  ["khỏe", "phẻ"],          // [VD] 3
  ["khoẻ", "phẻ"],
  ["xem", "coi"],           // [VD] 9
  ["thật", "thiệt"],        // [VD] 3
  ["nhất", "nhứt"],         // [VD] 2
  ["quê", "quơ"],           // [VD] 44. Ở mức "viết", ê→ơ chỉ áp cho từ người ta thật sự viết ra
  ["ghê", "gơ"],            // [VD] 4
  ["nhé$", "nghen"],        // [VD] nhen 8, nhan 7, nghen 6; [TCCT] "ngheng"
  ["nha$", "nghen"],
  ["nghe$", "nghen"],
  ["à?", "na"],             // [VD] hả→na 4, [TCCT] "dẫy na" = vậy à
  ["hả?", "na"],
];

const TONES = /[̣̀́̃̉]/u;
const TONES_G = new RegExp(TONES.source, "gu");
const ONSET = /^(ngh|ng|gh|gi|kh|nh|ph|th|tr|ch|qu|[bcdđghklmnprstvx])?/;
const VELAR = new Set(["", "c", "k", "g", "gh", "ng", "ngh", "h", "kh", "qu"]);

// Vần (đã bỏ thanh) → vần mới. Trả null nếu không đổi.
function rhyme(r, onset, deep) {
  if (r === "ôi") return "âu";                                   // rồi→rầu, thôi→thâu, tối→tấu   [VD] 250 (khớp câu thật 268/278 = 96%), [TCCT]
  if (!deep) return null;
  if (/^u?ê[nt]?$/.test(r)) return r.replace("ê", "ơ");          // đê mê→đơ mơ, Tết→Tớt          [LXH]
  if (/^ê[mpu]$/.test(r)) return r.replace("ê", "i");            // rêu→riu, bếp→bíp, thêm→thim   [LXH]
  if (/^o?ă/.test(r)) return r.replace("ă", "e");                // căng thẳng→keng thẻng, năm→nem [LXH]
  if (/^[oô][mp]$/.test(r)) return "ơ" + r[1];                   // tôm→tơm, lom khom→lơm khơm    [LXH]
  if (/^u[mp]$/.test(r)) return "ư" + r[1];                      // um tùm→ưm từm                 [LXH]
  if (!VELAR.has(onset)) {                                       // mất âm đệm, trừ sau phụ âm ngạc mềm/thanh hầu [LXH]
    if (r === "uy") return "i";                                  // thủy→thỉ
    if (r === "oe") return "e";                                  // lòe loẹt→lè lẹc
    if (r === "oai") return "oi";                                // loài→lòi
  }
  return null;
}

// Chính tả phụ âm đầu theo nguyên âm mới: căng→keng (không phải "ceng"), kể→cở, gặp→ghẹp.
function spell(onset, r) {
  if (/^[eêi]/.test(r)) return { c: "k", g: "gh", ng: "ngh" }[onset] ?? onset;
  return { k: "c", gh: "g", ngh: "ng" }[onset] ?? onset;
}

// Dấu thanh đặt vào nguyên âm chính của vần mới.
const nucleus = (r) => (/^(oe|uơ)/.test(r) ? 1 : 0);

export function phuYenWord(w, deep = false) {
  if (w.length > 1 && w === w.toUpperCase()) return w;           // AI, HR, KPI: giữ nguyên
  const low = w.toLowerCase(), d = low.normalize("NFD");
  const tone = (d.match(TONES) || [""])[0];
  const base = d.replace(TONES_G, "").normalize("NFC");
  if (/[fjwz]/.test(base)) return w;                             // chữ tiếng Anh
  const onset = base.match(ONSET)[0];
  const r = base.slice(onset.length);
  if (!r || !/^[aăâeêioôơuưy]/.test(r)) return w;
  const nr = rhyme(r, onset, deep);
  if (nr === null) return w;
  const k = nucleus(nr);
  const out = (spell(onset, nr) + nr.slice(0, k + 1) + tone + nr.slice(k + 1)).normalize("NFC");
  return w[0] !== low[0] ? out[0].toUpperCase() + out.slice(1) : out;
}

const RULES = LEXICON.map(([from, to]) => {
  const tail = from.at(-1), f = "$?".includes(tail) ? from.slice(0, -1) : from;
  const look = tail === "$" ? "(?=\\s*[,.!?…]|\\s*$)" : tail === "?" ? "(?=[.!?…\\s]*$)" : "";
  return [new RegExp(`(?<!\\p{L})${f}(?!\\p{L})${look}`, "giu"), to];
});
const keepCase = (m, to) => (m[0] !== m[0].toLowerCase() ? to[0].toUpperCase() + to.slice(1) : to);
const word = (w) => new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, "iu");

// src: câu phổ thông gốc. Model miền Nam viết "vậy" thành "dậy"; chỉ đổi "dậy" khi câu gốc có "vậy" (tránh "ngủ dậy").
export function phuYenLex(text, src = "") {
  let t = text.normalize("NFC");
  if (word("vậy").test(src) && !word("dậy").test(src))
    t = t.replace(new RegExp(word("dậy").source, "giu"), (m) => keepCase(m, "dẫy"));
  for (const [re, to] of RULES) t = t.replace(re, (m) => keepCase(m, to));
  return t;
}

// Âm: chạy sau từ vựng, trên từng âm tiết.
export const phuYenSound = (text, deep = false) => text.replace(/\p{L}+/gu, (w) => phuYenWord(w, deep));
export const phuYen = (text, src = "", { deep = false } = {}) => phuYenSound(phuYenLex(text, src), deep);
