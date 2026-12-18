/* Photo upgrade: crop to the card shape, scale to 3072 x 3840, light tone and sharpen. */

const UPLOAD_FULL_W = 3072;
const UPLOAD_FULL_H = 3840;
// Photos with a card crop up to 4 MP get the extra pixel fix. Larger photos already hold detail.
const PIXEL_FIX_MAX = 4000000;

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function smoothDraw(g, src, sx, sy, sw, sh, dx, dy, dw, dh) {
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
}

// Lanczos3 kernel: a clean, crisp resize filter that keeps true pixel values.
function lanczos3(x) {
  if (x === 0) return 1;
  const ax = x < 0 ? -x : x;
  if (ax >= 3) return 0;
  const px = Math.PI * x;
  return (Math.sin(px) / px) * (Math.sin(px / 3) / (px / 3));
}

// Six sample weights for each output column (or row) when the result is larger than the source.
function buildTaps(srcLen, dstLen) {
  const scale = dstLen / srcLen;
  const starts = new Int32Array(dstLen);
  const wts = new Float32Array(dstLen * 6);
  for (let o = 0; o < dstLen; o++) {
    const u = (o + 0.5) / scale - 0.5;
    const k = Math.floor(u);
    starts[o] = k - 2;
    let sum = 0;
    for (let t = 0; t < 6; t++) {
      const wv = lanczos3(u - (k - 2 + t));
      wts[o * 6 + t] = wv;
      sum += wv;
    }
    const inv = 1 / sum;
    for (let t = 0; t < 6; t++) wts[o * 6 + t] *= inv;
  }
  return { starts, wts, scale };
}

function resampleH(src, sw, sh, dw, taps) {
  const { starts, wts } = taps;
  const tmp = new Float32Array(dw * sh * 3);
  for (let y = 0; y < sh; y++) {
    const srow = y * sw * 4;
    const drow = y * dw * 3;
    for (let x = 0; x < dw; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let s = starts[x];
      const wo = x * 6;
      for (let t = 0; t < 6; t++, s++) {
        const idx = s < 0 ? 0 : s >= sw ? sw - 1 : s;
        const wv = wts[wo + t];
        const p = srow + idx * 4;
        r += src[p] * wv;
        g += src[p + 1] * wv;
        b += src[p + 2] * wv;
      }
      const d = drow + x * 3;
      tmp[d] = r;
      tmp[d + 1] = g;
      tmp[d + 2] = b;
    }
  }
  return tmp;
}

// Keep each pixel near the colours of the 2 x 2 source pixels around it. This stops ringing (halos).
function clampRange(val, src, pa, pb, pc, pd, ch, margin) {
  const a = src[pa + ch];
  const b = src[pb + ch];
  const c = src[pc + ch];
  const d = src[pd + ch];
  let mn = a < b ? a : b;
  if (c < mn) mn = c;
  if (d < mn) mn = d;
  let mx = a > b ? a : b;
  if (c > mx) mx = c;
  if (d > mx) mx = d;
  mn -= margin;
  mx += margin;
  return val < mn ? mn : val > mx ? mx : val;
}

function resampleV(tmp, sw, sh, dh, taps, src, srcW, margin) {
  const { wts, scale } = taps;
  const row = new Float32Array(sw * 3);
  const out = new Uint8ClampedArray(sw * dh * 4);
  const xA = new Int32Array(sw);
  const xB = new Int32Array(sw);
  for (let x = 0; x < sw; x++) {
    const u = (x + 0.5) / (sw / srcW) - 0.5;
    let a = Math.floor(u);
    if (a < 0) a = 0;
    else if (a > srcW - 1) a = srcW - 1;
    xA[x] = a;
    xB[x] = a + 1 < srcW ? a + 1 : srcW - 1;
  }
  for (let oy = 0; oy < dh; oy++) {
    row.fill(0);
    const v = (oy + 0.5) / scale - 0.5;
    const k = Math.floor(v);
    for (let t = 0; t < 6; t++) {
      let sy = k - 2 + t;
      if (sy < 0) sy = 0;
      else if (sy >= sh) sy = sh - 1;
      const wv = wts[oy * 6 + t];
      const sp = sy * sw * 3;
      for (let i = 0, n = sw * 3; i < n; i++) row[i] += tmp[sp + i] * wv;
    }
    let ya = Math.floor(v);
    if (ya < 0) ya = 0;
    else if (ya > sh - 1) ya = sh - 1;
    const yb = ya + 1 < sh ? ya + 1 : sh - 1;
    const rowA = ya * srcW * 4;
    const rowB = yb * srcW * 4;
    const orow = oy * sw * 4;
    for (let x = 0; x < sw; x++) {
      let r = row[x * 3];
      let g = row[x * 3 + 1];
      let b = row[x * 3 + 2];
      if (margin >= 0) {
        const ax = xA[x];
        const bx = xB[x];
        const pa = rowA + ax * 4;
        const pb = rowA + bx * 4;
        const pc = rowB + ax * 4;
        const pd = rowB + bx * 4;
        r = clampRange(r, src, pa, pb, pc, pd, 0, margin);
        g = clampRange(g, src, pa, pb, pc, pd, 1, margin);
        b = clampRange(b, src, pa, pb, pc, pd, 2, margin);
      }
      const o = orow + x * 4;
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = 255;
    }
  }
  return out;
}

function lanczosUpscale(img, x0, y0, cw, ch, margin) {
  const srcCanvas = makeCanvas(cw, ch);
  const sg = srcCanvas.getContext("2d", { willReadFrequently: true });
  sg.drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);
  const src = sg.getImageData(0, 0, cw, ch).data;
  const tmp = resampleH(src, cw, ch, UPLOAD_FULL_W, buildTaps(cw, UPLOAD_FULL_W));
  return resampleV(tmp, UPLOAD_FULL_W, ch, UPLOAD_FULL_H, buildTaps(ch, UPLOAD_FULL_H), src, cw, margin);
}

// Clean unsharp mask on brightness: add back the difference from a small blur.
// Small differences are noise, so the threshold keeps flat areas smooth.
function sharpenPass(px, tw, th, rad, amount, thresh, lim) {
  const n = tw * th;
  const div = rad * 2 + 1;
  const lumaH = new Float32Array(n);
  const row = new Float32Array(tw);
  for (let y = 0; y < th; y++) {
    const off = y * tw;
    for (let x = 0; x < tw; x++) {
      const i = (off + x) * 4;
      row[x] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    }
    let sum = 0;
    for (let x = -rad; x <= rad; x++) sum += row[x < 0 ? 0 : x >= tw ? tw - 1 : x];
    for (let x = 0; x < tw; x++) {
      lumaH[off + x] = sum / div;
      const a = x - rad < 0 ? 0 : x - rad;
      const b = x + rad + 1 >= tw ? tw - 1 : x + rad + 1;
      sum += row[b] - row[a];
    }
  }
  const col = new Float32Array(tw);
  for (let k = -rad; k <= rad; k++) {
    const yy = k < 0 ? 0 : k >= th ? th - 1 : k;
    const off = yy * tw;
    for (let x = 0; x < tw; x++) col[x] += lumaH[off + x];
  }
  for (let y = 0; y < th; y++) {
    const off = y * tw;
    for (let x = 0; x < tw; x++) {
      const i = (off + x) * 4;
      const orig = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const d = orig - col[x] / div;
      if (d > thresh || d < -thresh) {
        const adj = Math.max(-lim, Math.min(lim, amount * (d > 0 ? d - thresh : d + thresh)));
        px[i] = Math.max(0, Math.min(255, px[i] + adj));
        px[i + 1] = Math.max(0, Math.min(255, px[i + 1] + adj));
        px[i + 2] = Math.max(0, Math.min(255, px[i + 2] + adj));
      }
    }
    const yOut = Math.max(0, y - rad);
    const yIn = Math.min(th - 1, y + rad + 1);
    const oo = yOut * tw;
    const ii = yIn * tw;
    for (let x = 0; x < tw; x++) col[x] += lumaH[ii + x] - lumaH[oo + x];
  }
}

// Tones and colour: light auto levels, a vibrance lift (more on dull pixels) and a small contrast bump.
function gradePhoto(px, stretch, vib, dull, contrast) {
  const n = px.length / 4;
  let lo = 0;
  let hi = 255;
  if (stretch > 0) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < px.length; i += 4) {
      hist[Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2])]++;
    }
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= n * 0.004) {
        lo = v;
        break;
      }
    }
    acc = 0;
    for (let v = 255; v >= 0; v--) {
      acc += hist[v];
      if (acc >= n * 0.004) {
        hi = v;
        break;
      }
    }
    if (hi - lo < 24) {
      lo = 0;
      hi = 255;
    }
  }
  const span = hi - lo;
  for (let i = 0; i < px.length; i += 4) {
    let r = px[i];
    let gg = px[i + 1];
    let b = px[i + 2];
    if (stretch > 0 && span > 24) {
      r += ((r - lo) * (255 / span) - r) * stretch;
      gg += ((gg - lo) * (255 / span) - gg) * stretch;
      b += ((b - lo) * (255 / span) - b) * stretch;
    }
    const y = 0.299 * r + 0.587 * gg + 0.114 * b;
    const mx = Math.max(r, gg, b);
    const mn = Math.min(r, gg, b);
    const sat = mx > 0 ? (mx - mn) / mx : 0;
    const k = vib + dull * (1 - sat);
    px[i] = 128 + (y + (r - y) * k - 128) * contrast;
    px[i + 1] = 128 + (y + (gg - y) * k - 128) * contrast;
    px[i + 2] = 128 + (y + (b - y) * k - 128) * contrast;
  }
}

// Light pixel fix for small photos: a crisp Lanczos upscale that keeps true colours,
// then one clean, light sharpen pass and a small tone lift. Every pixel comes from
// the photo. Nothing is redrawn or guessed.
function pixelEnhance(img, x0, y0, cw, ch) {
  const px = lanczosUpscale(img, x0, y0, cw, ch, 4);
  const up = Math.max(UPLOAD_FULL_W / cw, UPLOAD_FULL_H / ch, 1);
  const fine = Math.max(2, Math.min(6, Math.round(up * 0.75)));
  sharpenPass(px, UPLOAD_FULL_W, UPLOAD_FULL_H, fine, 0.85, 3, 26);
  gradePhoto(px, 0.4, 1.08, 0.1, 1.03);
  const out = makeCanvas(UPLOAD_FULL_W, UPLOAD_FULL_H);
  const g = out.getContext("2d");
  const im = g.createImageData(UPLOAD_FULL_W, UPLOAD_FULL_H);
  im.data.set(px);
  g.putImageData(im, 0, 0);
  return out;
}

// Plain high-quality scale for large photos, with light tone, colour and sharpening.
function classicEnhance(img, x0, y0, cw, ch) {
  const out = makeCanvas(UPLOAD_FULL_W, UPLOAD_FULL_H);
  const g = out.getContext("2d", { willReadFrequently: true });
  smoothDraw(g, img, x0, y0, cw, ch, 0, 0, UPLOAD_FULL_W, UPLOAD_FULL_H);

  let data;
  try {
    data = g.getImageData(0, 0, UPLOAD_FULL_W, UPLOAD_FULL_H);
  } catch {
    return out;
  }
  const px = data.data;
  gradePhoto(px, 0.4, 1.08, 0.1, 1.03);

  // One clean sharpen pass. Flat areas stay smooth.
  const up = Math.max(UPLOAD_FULL_W / cw, UPLOAD_FULL_H / ch, 1);
  const rad = Math.max(2, Math.min(12, Math.round(1.3 * up + 1)));
  const thresh = Math.max(2, Math.round(6 / Math.sqrt(up)));
  sharpenPass(px, UPLOAD_FULL_W, UPLOAD_FULL_H, rad, 0.75, thresh, 26);
  g.putImageData(data, 0, 0);
  return out;
}

// Upgrade an uploaded photo to the centre 4:5 part the card shows, up to 3072 x 3840.
// Small photos get the light pixel fix. Larger photos keep their own detail.
function enhancePhoto(img) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return null;
  const ratio = 4 / 5; // card shape
  const cw = Math.min(iw, Math.max(1, Math.round(ih * ratio)));
  const ch = Math.min(ih, Math.max(1, Math.round(iw / ratio)));
  const x0 = Math.round((iw - cw) / 2);
  const y0 = Math.round((ih - ch) / 2);
  if (cw * ch <= PIXEL_FIX_MAX) {
    try {
      return pixelEnhance(img, x0, y0, cw, ch);
    } catch {
      // Fall through to the plain path if the pixel pass cannot run.
    }
  }
  return classicEnhance(img, x0, y0, cw, ch);
}

export { makeCanvas, enhancePhoto };
