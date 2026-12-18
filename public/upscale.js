// 4K photo upscale. A small Real-ESRGAN model runs in the browser (WebGPU or WASM)
// with ONNX Runtime Web. Nothing is uploaded. The model and runtime load on first use.

const ORT_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
const MODEL_URL =
  "https://huggingface.co/openpixels-app/browser-models/resolve/ec1d34d7c217d83d825ccaa653a17d6c0dd8339b/realesr_general_x4v3_dn50.onnx";
const CACHE = "fsrm-photo-ai-v1";
const TILE = 256;
const PAD = 16;

let runtimeP = null;
let modelP = null;
let sessionP = null;
let gpuBroken = false;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.crossOrigin = "anonymous";
    s.onload = resolve;
    s.onerror = () => reject(new Error("Could not load the 4K photo tool."));
    document.head.append(s);
  });
}

async function hasGpu() {
  try {
    if (!navigator.gpu) return false;
    return !!(await navigator.gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function getRuntime() {
  if (runtimeP) return runtimeP;
  runtimeP = (async () => {
    const gpu = await hasGpu();
    await loadScript(ORT_BASE + (gpu ? "ort.all.min.js" : "ort.wasm.min.js"));
    const o = self.ort;
    if (!o || !o.InferenceSession) throw new Error("The 4K photo tool did not start.");
    o.env.wasm.wasmPaths = ORT_BASE;
    // Shared memory lets the CPU path use more than one thread.
    if (self.crossOriginIsolated) {
      o.env.wasm.numThreads = Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1));
    }
    return { o, gpu };
  })();
  runtimeP.catch(() => {
    runtimeP = null;
  });
  return runtimeP;
}

async function cachedModel() {
  try {
    const c = await caches.open(CACHE);
    const r = await c.match(MODEL_URL);
    if (r) return new Uint8Array(await r.arrayBuffer());
  } catch {}
  return null;
}

async function fetchModel(onProgress) {
  const hit = await cachedModel();
  if (hit) {
    onProgress(1);
    return hit;
  }
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error("Model download failed (" + res.status + ").");
  const total = Number(res.headers.get("content-length")) || 0;
  let bytes;
  if (res.body && total) {
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onProgress(Math.min(1, got / total));
    }
    bytes = new Uint8Array(got);
    let at = 0;
    for (const part of chunks) {
      bytes.set(part, at);
      at += part.length;
    }
  } else {
    bytes = new Uint8Array(await res.arrayBuffer());
    onProgress(1);
  }
  try {
    const c = await caches.open(CACHE);
    await c.put(MODEL_URL, new Response(bytes));
  } catch {}
  return bytes;
}

async function getSession(rt, onLoad) {
  if (!modelP) {
    modelP = fetchModel((p) => onLoad(p * 0.9));
    modelP.catch(() => {
      modelP = null;
    });
  }
  const bytes = await modelP;
  if (!sessionP) {
    sessionP = (async () => {
      const { o, gpu } = rt;
      const make = (eps) =>
        o.InferenceSession.create(bytes, { executionProviders: eps, graphOptimizationLevel: "all" });
      if (gpu && !gpuBroken) {
        try {
          // NCHW keeps this model's last layer correct on the WebGPU path.
          return { s: await make([{ name: "webgpu", preferredLayout: "NCHW" }]), ep: "webgpu" };
        } catch {}
      }
      return { s: await make(["wasm"]), ep: "wasm" };
    })();
    sessionP.catch(() => {
      sessionP = null;
    });
  }
  return sessionP;
}

// src: canvas with the photo crop to upscale. Returns a canvas 4x the size.
// onProgress(fraction 0..1, phase "load" | "tiles")
export async function aiUpscale(src, onProgress) {
  const report = (frac, phase) => {
    if (onProgress) onProgress(frac, phase);
  };
  const rt = await getRuntime();
  report(0.01, "load");
  const sess = await getSession(rt, (p) => report(0.01 + p * 0.13, "load"));
  const { o } = rt;
  const cw = src.width;
  const ch = src.height;
  const sg = src.getContext("2d", { willReadFrequently: true });
  const out = document.createElement("canvas");
  out.width = cw * 4;
  out.height = ch * 4;
  const og = out.getContext("2d");

  const tiles = [];
  for (let y = 0; y < ch; y += TILE) for (let x = 0; x < cw; x += TILE) tiles.push([x, y]);
  report(0.14, "tiles");

  let done = 0;
  for (const [tx, ty] of tiles) {
    const tw = Math.min(TILE, cw - tx);
    const th = Math.min(TILE, ch - ty);
    const sx = Math.max(0, tx - PAD);
    const sy = Math.max(0, ty - PAD);
    const pw = Math.min(cw, tx + tw + PAD) - sx;
    const ph = Math.min(ch, ty + th + PAD) - sy;

    const px = sg.getImageData(sx, sy, pw, ph).data;
    const n = pw * ph;
    const data = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) {
      data[i] = px[i * 4] / 255;
      data[n + i] = px[i * 4 + 1] / 255;
      data[2 * n + i] = px[i * 4 + 2] / 255;
    }

    const run = (s, ep) => {
      const p = s.run({ [s.inputNames[0]]: new o.Tensor("float32", data, [1, 3, ph, pw]) });
      if (ep !== "webgpu") return p;
      // A stuck GPU job must not stop the photo: give the CPU path a turn instead.
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          gpuBroken = true;
          reject(Object.assign(new Error("GPU timeout"), { gpuTimeout: true }));
        }, 25000);
        p.then(
          (v) => {
            clearTimeout(timer);
            resolve(v);
          },
          (e) => {
            clearTimeout(timer);
            reject(e);
          }
        );
      });
    };
    let active = sess;
    let res;
    try {
      res = await run(active.s, active.ep);
    } catch (e) {
      // A timed-out GPU job still holds the runtime, so do not start a CPU session here.
      if (active.ep === "wasm" || e.gpuTimeout) {
        if (e.gpuTimeout) sessionP = null;
        throw e;
      }
      // The GPU refused this model: switch to the CPU path and try the tile again.
      const bytes = await modelP;
      const s = await o.InferenceSession.create(bytes, {
        executionProviders: ["wasm"],
        graphOptimizationLevel: "all",
      });
      active = { s, ep: "wasm" };
      sessionP = Promise.resolve(active);
      res = await run(active.s, active.ep);
    }
    const outT = res[active.s.outputNames[0]];
    const ow = pw * 4;
    const oh = ph * 4;
    const ox = (tx - sx) * 4;
    const oy = (ty - sy) * 4;
    const w = tw * 4;
    const h = th * 4;
    const img = og.createImageData(w, h);
    const id = img.data;
    const od = outT.data;
    for (let y = 0; y < h; y++) {
      const row = (oy + y) * ow + ox;
      for (let x = 0; x < w; x++) {
        const si = row + x;
        const di = (y * w + x) * 4;
        const r = od[si] * 255;
        const g = od[ow * oh + si] * 255;
        const b = od[2 * ow * oh + si] * 255;
        id[di] = r < 0 ? 0 : r > 255 ? 255 : r;
        id[di + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
        id[di + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
        id[di + 3] = 255;
      }
    }
    og.putImageData(img, tx * 4, ty * 4);
    done++;
    report(0.14 + 0.86 * (done / tiles.length), "tiles");
    // Give the browser a moment to paint the progress text.
    await new Promise((r) => setTimeout(r, 0));
  }
  return out;
}
