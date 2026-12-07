// Tokenizer BPE byte-level tối giản cho tokenizer.json của VieNeu-TTS v3 Turbo (419 token phoneme).
// Đủ cho đúng cấu hình của model này: normalizer NFC, pre-tokenizer Split(regex kiểu GPT-2) + ByteLevel.

const PRETOK = /'s|'t|'re|'ve|'m|'ll|'d|'S|'T|'RE|'VE|'M|'LL|'D|[^\r\n\p{L}\p{N}]?\p{L}+|\p{N}| ?[^\s\p{L}\p{N}]+[\r\n]*|\s*[\r\n]+|\s+(?!\S)|\s+/gu;

function bytesToUnicode() {
  const bs = [];
  for (let i = 33; i <= 126; i++) bs.push(i);
  for (let i = 161; i <= 172; i++) bs.push(i);
  for (let i = 174; i <= 255; i++) bs.push(i);
  const cs = bs.slice();
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) { bs.push(b); cs.push(256 + n); n++; }
  }
  const map = new Array(256);
  bs.forEach((b, i) => { map[b] = String.fromCodePoint(cs[i]); });
  return map;
}

export class ByteBPE {
  constructor(tok) {
    const m = tok.model;
    this.vocab = m.vocab;
    this.ranks = new Map();
    m.merges.forEach((mg, i) => {
      const [a, b] = Array.isArray(mg) ? mg : mg.split(" ");
      this.ranks.set(a + "\u0000" + b, i);
    });
    this.unk = m.unk_token && this.vocab[m.unk_token] !== undefined ? this.vocab[m.unk_token] : this.vocab["<|unk|>"];
    this.byteMap = bytesToUnicode();
    this.enc = new TextEncoder();
    this.cache = new Map();
  }

  bpe(word) {
    if (this.cache.has(word)) return this.cache.get(word);
    let parts = [...word];
    while (parts.length > 1) {
      let best = -1, bestRank = Infinity;
      for (let i = 0; i < parts.length - 1; i++) {
        const r = this.ranks.get(parts[i] + "\u0000" + parts[i + 1]);
        if (r !== undefined && r < bestRank) { bestRank = r; best = i; }
      }
      if (best < 0) break;
      const a = parts[best], b = parts[best + 1];
      const next = [];
      for (let i = 0; i < parts.length; i++) {
        if (i < parts.length - 1 && parts[i] === a && parts[i + 1] === b) { next.push(a + b); i++; }
        else next.push(parts[i]);
      }
      parts = next;
    }
    this.cache.set(word, parts);
    return parts;
  }

  encode(text) {
    const ids = [];
    const norm = text.normalize("NFC");
    for (const m of norm.matchAll(PRETOK)) {
      const bytes = this.enc.encode(m[0]);
      let s = "";
      for (const b of bytes) s += this.byteMap[b];
      for (const p of this.bpe(s)) {
        const id = this.vocab[p];
        ids.push(id === undefined ? this.unk : id);
      }
    }
    return ids;
  }
}
