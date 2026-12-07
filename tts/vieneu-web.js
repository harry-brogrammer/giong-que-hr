// VieNeu-TTS v3 Turbo (Phú Yên) chạy bằng ONNX Runtime Web. Chép lại vòng sinh của
// vieneu/_v3_turbo_engine/onnx_runtime_lite.py (OnnxV3LiteEngine), khác hai chỗ:
// - Không có graph prefill: prompt được đưa qua decode_step từng token (int8 động theo cả chuỗi lệch 33% so với
//   fp32, từng token chỉ lệch 8%), và chỉ phải nạp trọng số khung chính một lần.
// - Giọng mẫu là "anchor" 768 chiều tính sẵn (scripts/build_web_assets.py), không cần speaker encoder.
import { ByteBPE } from "./bpe.js";
import { VietG2P } from "./g2p-vi.js";

const REP_WINDOW = 64;
const MAX_FRAMES_PER_PHONE = 2.0, FRAME_CAP_SLACK = 24, SINGLE_WORD_MAX_FRAMES = 13,
  SYLLABLE_CAP_PER_EXTRA = 5, SYLLABLE_CAP_MAX_SYL = 4, SINGLE_WORD_MAX_PHONES = 24;

// ── tiện ích ──────────────────────────────────────────────────────────────────
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function f16ToF32(u16) {
  const out = new Float32Array(u16.length);
  const table = new Float32Array(65536);
  for (let h = 0; h < 65536; h++) {
    const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
    table[h] = e === 0 ? s * 2 ** -14 * (f / 1024) : e === 31 ? (f ? NaN : s * Infinity) : s * 2 ** (e - 15) * (1 + f / 1024);
  }
  for (let i = 0; i < u16.length; i++) out[i] = table[u16[i]];
  return out;
}

const IPA_VOWELS = new Set("aeiouyæɐɑɒɔəɘɛɜɤɯɵøœʉʊʌɪɨɚɝᵻᵿ");

// Chép đúng vieneu_utils.core_utils.syllable_count
function syllableCount(ph) {
  let total = 0;
  for (const tok of ph.replace(/<\|emotion_\d+\|>|<\/?en>/g, "").split(/\s+/).filter(Boolean)) {
    let groups = 0, inV = false, consonantSeen = true;
    for (const ch of tok) {
      if (IPA_VOWELS.has(ch)) {
        if (!inV && consonantSeen) groups++;
        inV = true; consonantSeen = false;
      } else if ("ːˈˌ".includes(ch) || /\d/.test(ch)) {
        if ("ˈˌ".includes(ch) && groups > 0) { inV = false; consonantSeen = true; }
        else inV = false;
      } else { inV = false; consonantSeen = true; }
    }
    if (/\p{L}/u.test(tok)) total += Math.max(1, groups);
  }
  return total;
}

function maxExpectedFrames(ph) {
  const stripped = ph.replace(/<\|emotion_\d+\|>|<\/?en>/g, "");
  let cap = FRAME_CAP_SLACK + Math.ceil(MAX_FRAMES_PER_PHONE * stripped.length);
  const syl = Math.max(1, syllableCount(ph));
  if (syl <= SYLLABLE_CAP_MAX_SYL && stripped.length <= SINGLE_WORD_MAX_PHONES * syl) {
    cap = Math.min(cap, SINGLE_WORD_MAX_FRAMES + SYLLABLE_CAP_PER_EXTRA * (syl - 1));
  }
  return cap;
}

// Tách đoạn thành câu (giữ dấu), gộp câu quá ngắn vào câu sau cho máy đọc liền mạch.
export function splitSentences(text, maxChars = 220) {
  const raw = text.replace(/\s+/g, " ").trim().match(/[^.!?…\n]+[.!?…]*|[.!?…]+/g) || [];
  const out = [];
  let buf = "";
  for (const s0 of raw) {
    const s = s0.trim();
    if (!s) continue;
    if (buf && (buf + " " + s).length > maxChars) { out.push(buf); buf = s; }
    else buf = buf ? `${buf} ${s}` : s;
    if (buf.split(" ").length >= 4) { out.push(buf); buf = ""; }
  }
  if (buf) out.push(buf);
  return out;
}

async function fetchBytes(url, onBytes) {
  const cache = typeof caches !== "undefined" ? await caches.open("vieneu-phuyen-v1").catch(() => null) : null;
  let resp = cache ? await cache.match(url) : null;
  if (!resp) {
    resp = await fetch(url);
    if (!resp.ok) throw new Error(`Không tải được ${url}: HTTP ${resp.status}`);
    if (cache) await cache.put(url, resp.clone()).catch(() => {});
  }
  const total = +resp.headers.get("content-length") || 0;
  if (!resp.body || !onBytes) {
    const buf = new Uint8Array(await resp.arrayBuffer());
    onBytes?.(buf.length, total || buf.length);
    return buf;
  }
  const reader = resp.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onBytes(got, total);
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  return buf;
}

// ── engine ────────────────────────────────────────────────────────────────────
export class VieNeuWeb {
  static async load({ ort, base, g2pUrl, onProgress = () => {}, sessionOptions = {} }) {
    const b = base.endsWith("/") ? base : base + "/";
    const cfg = await (await fetch(b + "config.json")).json();
    const F = cfg.files;
    const names = [F.backbone, F.backbone_data, F.acoustic, F.codec, F.codec_data, F.text_emb, F.audio_emb, F.tokenizer,
      F.audio_heads];
    const got = Object.fromEntries(names.map((n) => [n, 0]));
    const tot = Object.fromEntries(names.map((n) => [n, 0]));
    const report = () => {
      const g = Object.values(got).reduce((a, x) => a + x, 0), t = Object.values(tot).reduce((a, x) => a + x, 0);
      onProgress({ loaded: g, total: t });
    };
    const bytes = await Promise.all(names.map((n) => fetchBytes(b + n, (g, t) => { got[n] = g; tot[n] = t; report(); })));
    const by = Object.fromEntries(names.map((n, i) => [n, bytes[i]]));

    const opt = { executionProviders: ["wasm"], graphOptimizationLevel: "all", ...sessionOptions };
    const backbone = await ort.InferenceSession.create(by[F.backbone], {
      ...opt, externalData: [{ path: F.backbone_data, data: by[F.backbone_data] }] });
    const acoustic = await ort.InferenceSession.create(by[F.acoustic], opt);
    const codec = await ort.InferenceSession.create(by[F.codec], {
      ...opt, externalData: [{ path: F.codec_data, data: by[F.codec_data] }] });
    // logits âm thanh bằng ONNX (wasm SIMD) thay vì vòng lặp JS; bảng fp16 dùng chung bytes đã tải
    const audioHeads = await ort.InferenceSession.create(by[F.audio_heads], {
      ...opt, externalData: [{ path: F.audio_emb, data: by[F.audio_emb] }] });
    const tokenizer = new ByteBPE(JSON.parse(new TextDecoder().decode(by[F.tokenizer])));
    const textEmb = new Float32Array(by[F.text_emb].buffer, by[F.text_emb].byteOffset, by[F.text_emb].byteLength / 4);
    const a16 = by[F.audio_emb];
    const audioEmb = f16ToF32(new Uint16Array(a16.buffer, a16.byteOffset, a16.byteLength / 2));
    const voices = await (await fetch(b + "voices.json")).json();
    const g2p = await VietG2P.load(g2pUrl || new URL("./assets/g2p-vi.json", import.meta.url).href);
    return new VieNeuWeb({ ort, cfg, backbone, acoustic, codec, audioHeads, tokenizer, textEmb, audioEmb, voices, g2p });
  }

  constructor(o) {
    Object.assign(this, o);
    const c = this.cfg;
    this.H = c.hidden_size;
    this.L = c.num_hidden_layers;
    this.nVq = c.n_vq;
    this.Va = c.audio_vocab_size;
    this.Vt = c.text_vocab_size;
    this.Lloc = c.local_num_hidden_layers;
    this.nHloc = c.local_num_attention_heads;
    this.hdLoc = this.H / this.nHloc;
  }

  get sampleRate() { return this.cfg.sample_rate; }

  // ── phép tính nhỏ ───────────────────────────────────────────────────────────
  textRow(id) { return this.textEmb.subarray(id * this.H, (id + 1) * this.H); }
  audioRow(ch, code) { const o = (ch * this.Va + code) * this.H; return this.audioEmb.subarray(o, o + this.H); }

  logits(vec, table, rows) {
    const H = this.H, out = new Float32Array(rows);
    for (let r = 0; r < rows; r++) {
      let s = 0;
      const o = r * H;
      for (let k = 0; k < H; k++) s += vec[k] * table[o + k];
      out[r] = s;
    }
    return out;
  }

  sample(logits, { temperature, topK, topP, repPen }, prev, rand) {
    if (repPen !== 1 && prev && prev.size) {
      for (const i of prev.keys()) {
        const v = logits[i];
        logits[i] = v < 0 ? v * repPen : v / repPen;
      }
    }
    if (!(temperature > 0)) {
      let bi = 0;
      for (let i = 1; i < logits.length; i++) if (logits[i] > logits[bi]) bi = i;
      return bi;
    }
    // top-k bằng chèn có thứ tự (k nhỏ), khỏi sort cả 1024 phần tử
    const K = topK > 0 && topK < logits.length ? topK : logits.length;
    const cand = [];
    for (let i = 0; i < logits.length; i++) {
      const v = logits[i];
      if (cand.length === K && v <= logits[cand[K - 1]]) continue;
      let j = cand.length < K ? cand.length : K - 1;
      while (j > 0 && logits[cand[j - 1]] < v) { if (j < K) cand[j] = cand[j - 1]; j--; }
      cand[j] = i;
    }
    const mx = logits[cand[0]] / temperature;
    let p = cand.map((i) => Math.exp(logits[i] / temperature - mx));
    let sum = p.reduce((a, x) => a + x, 0);
    p = p.map((x) => x / sum);
    if (topP > 0 && topP < 1) {
      let cum = 0;
      p = p.map((x) => { const keep = cum < topP; cum += x; return keep ? x : 0; });
      sum = p.reduce((a, x) => a + x, 0);
      p = p.map((x) => x / sum);
    }
    let r = rand(), acc = 0;
    for (let i = 0; i < cand.length; i++) { acc += p[i]; if (r < acc) return cand[i]; }
    return cand[cand.length - 1];
  }

  // ── backbone: một token qua decode_step ─────────────────────────────────────
  async step(emb, pos, past) {
    const { ort } = this;
    const feed = {
      inputs_embeds: new ort.Tensor("float32", emb, [1, 1, this.H]),
      position_ids: new ort.Tensor("int64", BigInt64Array.from([BigInt(pos)]), [1, 1]),
      ...past,
    };
    const out = await this.backbone.run(feed);
    const next = {};
    for (let i = 0; i < this.L; i++) {
      next[`past_k_${i}`] = out[`present_k_${i}`];
      next[`past_v_${i}`] = out[`present_v_${i}`];
    }
    for (const t of Object.values(past)) t.dispose?.();
    return { h: out.hidden.data, past: next };
  }

  emptyPast(L, heads, dim, prefix = "past") {
    const p = {};
    for (let i = 0; i < L; i++) {
      p[`${prefix}_k_${i}`] = new this.ort.Tensor("float32", new Float32Array(0), [1, heads, 0, dim]);
      p[`${prefix}_v_${i}`] = new this.ort.Tensor("float32", new Float32Array(0), [1, heads, 0, dim]);
    }
    return p;
  }

  async acousticFrame(h, sp, hist, rand) {
    const { ort, H } = this;
    const tok = new Float32Array(2 * H);
    tok.set(h, 0);
    tok.set(this.textRow(this.cfg.speech_generation_start_token_id), H);
    let out = await this.acoustic.run({
      token_emb: new ort.Tensor("float32", tok, [1, 2, H]),
      position_ids: new ort.Tensor("int64", BigInt64Array.from([0n, 1n]), [1, 2]),
      ...this.emptyPast(this.Lloc, this.nHloc, this.hdLoc),
    });
    const hid = out.hidden.data;
    const slot0 = hid.slice(0, H);
    const pick = async (ch, vec) => {
      const r = await this.audioHeads.run({
        hidden: new ort.Tensor("float32", Float32Array.from(vec), [1, H]),
        ch: new ort.Tensor("int64", BigInt64Array.from([BigInt(ch)]), [1]),
      });
      const lg = r.logits.data;
      const code = this.sample(lg, sp, hist?.[ch].counts, rand);
      hist?.[ch].add(code);
      return code;
    };
    const codes = [await pick(0, hid.subarray(H, 2 * H))];
    let pastK = out.present_k_0, pastV = out.present_v_0;
    for (let ch = 1; ch < this.nVq; ch++) {
      const emb = Float32Array.from(this.audioRow(ch - 1, codes[ch - 1]));
      out = await this.acoustic.run({
        token_emb: new ort.Tensor("float32", emb, [1, 1, H]),
        position_ids: new ort.Tensor("int64", BigInt64Array.from([BigInt(ch + 1)]), [1, 1]),
        past_k_0: pastK, past_v_0: pastV,
      });
      pastK.dispose?.(); pastV.dispose?.();
      pastK = out.present_k_0; pastV = out.present_v_0;
      codes.push(await pick(ch, out.hidden.data));
    }
    pastK.dispose?.(); pastV.dispose?.();
    const tl = this.logits(slot0, this.textEmb, this.Vt);
    let am = 0;
    for (let i = 1; i < tl.length; i++) if (tl[i] > tl[am]) am = i;
    return { codes, eos: am === this.cfg.speech_generation_end_token_id };
  }

  // ── tổng hợp một chuỗi phoneme ──────────────────────────────────────────────
  async infer(phonemes, anchor, {
    temperature = 0.8, topK = 25, topP = 0.95, repetitionPenalty = 1.2, maxNewFrames = 300, seed = 1,
    onFrame = null,
  } = {}) {
    const { H, cfg } = this;
    const rand = mulberry32(seed);
    const sp = { temperature, topK, topP, repPen: repetitionPenalty };
    const maxFrames = Math.min(maxNewFrames, maxExpectedFrames(phonemes));
    const ids = [cfg.default_style_token_id, cfg.text_prompt_start_token_id, ...this.tokenizer.encode(phonemes),
      cfg.text_prompt_end_token_id];

    let past = this.emptyPast(this.L, cfg.kv_heads, cfg.head_dim);
    let h = null;
    const emb = new Float32Array(H);
    for (let t = 0; t < ids.length; t++) {
      const row = this.textRow(ids[t]);
      for (let k = 0; k < H; k++) emb[k] = row[k] + anchor[k];
      ({ h, past } = await this.step(emb.slice(), t, past));
    }
    const hist = repetitionPenalty !== 1 ? Array.from({ length: this.nVq }, () => new RepWindow(REP_WINDOW)) : null;
    const frames = [];
    for (let f = 0; f < maxFrames; f++) {
      const { codes, eos } = await this.acousticFrame(h, sp, hist, rand);
      frames.push(codes);
      onFrame?.(f + 1, maxFrames);
      if (eos) break;
      const sg = this.textRow(cfg.speech_generation_start_token_id);
      for (let k = 0; k < H; k++) emb[k] = sg[k] + anchor[k];
      for (let ch = 0; ch < this.nVq; ch++) {
        const r = this.audioRow(ch, codes[ch]);
        for (let k = 0; k < H; k++) emb[k] += r[k];
      }
      ({ h, past } = await this.step(emb.slice(), ids.length + f, past));
    }
    for (const t of Object.values(past)) t.dispose?.();
    return this.decodeCodes(frames);
  }

  async decodeCodes(frames) {
    if (!frames.length) return new Float32Array(0);
    const T = frames.length, n = this.nVq;
    const flat = new Int32Array(T * n);
    frames.forEach((c, t) => flat.set(c, t * n));
    const out = await this.codec.run({
      audio_codes: new this.ort.Tensor("int32", flat, [1, T, n]),
      audio_code_lengths: new this.ort.Tensor("int32", Int32Array.from([T]), [1]),
    });
    const a = out.audio, [, C, S] = a.dims;
    const wav = new Float32Array(S);
    for (let c = 0; c < C; c++) for (let i = 0; i < S; i++) wav[i] += a.data[c * S + i] / C;
    return wav;
  }

  // ── chữ → âm thanh ──────────────────────────────────────────────────────────
  phonemize(text, { xunau = true } = {}) {
    return this.g2p.phonemize(text, { xunau });
  }

  async speak(text, { voice, xunau = true, pause = 0.45, onChunk = null, ...gen } = {}) {
    const v = this.voices.voices[voice || this.voices.default];
    if (!v) throw new Error(`Không có giọng ${voice}`);
    const anchor = Float32Array.from(v.anchor);
    const parts = splitSentences(text);
    const wavs = [];
    for (let i = 0; i < parts.length; i++) {
      const ph = this.phonemize(parts[i], { xunau });
      const w = await this.infer(ph, anchor, gen);
      wavs.push(w);
      onChunk?.({ index: i, count: parts.length, text: parts[i], phonemes: ph, samples: w.length });
    }
    const gap = Math.round(pause * this.sampleRate);
    const total = wavs.reduce((a, w) => a + w.length, 0) + gap * Math.max(0, wavs.length - 1);
    const out = new Float32Array(total);
    let o = 0;
    wavs.forEach((w, i) => { out.set(w, o); o += w.length + (i < wavs.length - 1 ? gap : 0); });
    return out;
  }
}

class RepWindow {
  constructor(window) { this.window = window; this.counts = new Map(); this.order = []; }
  add(code) {
    this.counts.set(code, (this.counts.get(code) || 0) + 1);
    this.order.push(code);
    if (this.order.length > this.window) {
      const old = this.order.shift();
      const c = this.counts.get(old);
      if (c <= 1) this.counts.delete(old); else this.counts.set(old, c - 1);
    }
  }
}

export function wavBlob(samples, sr) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}
