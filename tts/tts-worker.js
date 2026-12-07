// Web Worker chạy VieNeu-TTS Phú Yên, để trang không bị đơ lúc máy đọc.
// Tin nhắn vào:  {type:"load", base, ortUrl?, threads?}  |  {type:"speak", id, text, voice?, xunau?, seed?}
//                {type:"cancel", id}  (bỏ mọi yêu cầu có id ≤ id, dừng sau câu đang đọc)
// Tin nhắn ra:   {type:"progress", loaded, total} | {type:"ready", voices} | {type:"chunk", id, index, count, text,
//                samples (Float32Array), sampleRate} | {type:"done", id, seconds} | {type:"error", id?, message}
import { VieNeuWeb } from "./vieneu-web.js";

const ORT_DEFAULT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.wasm.bundle.min.mjs";
let tts = null;
let queue = Promise.resolve();
let cancelUpTo = 0;

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === "cancel") {
    cancelUpTo = Math.max(cancelUpTo, m.id);
  } else if (m.type === "load") {
    queue = queue.then(() => load(m)).catch((err) => self.postMessage({ type: "error", message: String(err?.message || err) }));
  } else if (m.type === "speak") {
    queue = queue.then(() => speak(m)).catch((err) => self.postMessage({ type: "error", id: m.id, message: String(err?.message || err) }));
  }
};

async function load({ base, ortUrl, threads = 1 }) {
  if (tts) return self.postMessage({ type: "ready", voices: Object.keys(tts.voices.voices) });
  const ort = await import(ortUrl || ORT_DEFAULT);
  ort.env.wasm.numThreads = self.crossOriginIsolated ? threads : 1;
  tts = await VieNeuWeb.load({
    ort, base, g2pUrl: new URL("./assets/g2p-vi.json", import.meta.url).href,
    onProgress: (p) => self.postMessage({ type: "progress", ...p }),
  });
  self.postMessage({ type: "ready", voices: Object.keys(tts.voices.voices) });
}

async function speak({ id, text, voice, xunau = true, seed = 1, pause = 0.45 }) {
  if (!tts) throw new Error("Chưa nạp model");
  if (id <= cancelUpTo) return;
  const t0 = performance.now();
  const { splitSentences } = await import("./vieneu-web.js");
  const parts = splitSentences(text);
  const v = tts.voices.voices[voice || tts.voices.default];
  const anchor = Float32Array.from(v.anchor);
  for (let i = 0; i < parts.length; i++) {
    if (id <= cancelUpTo) return;
    const ph = tts.phonemize(parts[i], { xunau });
    const wav = await tts.infer(ph, anchor, { seed: seed + i });
    const gap = i < parts.length - 1 ? Math.round(pause * tts.sampleRate) : 0;
    const samples = new Float32Array(wav.length + gap);
    samples.set(wav);
    self.postMessage({ type: "chunk", id, index: i, count: parts.length, text: parts[i], phonemes: ph,
      samples, sampleRate: tts.sampleRate }, [samples.buffer]);
  }
  self.postMessage({ type: "done", id, seconds: (performance.now() - t0) / 1000 });
}
