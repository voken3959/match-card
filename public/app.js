/* Match Card — draws the score graphic on a 1080 × 1350 canvas. */

const canvas = document.getElementById("card");
const ctx = canvas.getContext("2d");
const W = 1080;
const H = 1350;
const WATERMARK = "match-card-topaz.vercel.app";

const els = {
  form: document.getElementById("resolve-form"),
  q: document.getElementById("q"),
  go: document.getElementById("go"),
  status: document.getElementById("status"),
  samples: document.getElementById("samples"),
  matchBox: document.getElementById("matchBox"),
  matchTitle: document.getElementById("matchTitle"),
  matchMeta: document.getElementById("matchMeta"),
  crestRow: document.getElementById("crestRow"),
  crestBtns: [...document.querySelectorAll("[data-crest]")],
  scorerRow: document.getElementById("scorerRow"),
  scorerBtns: [...document.querySelectorAll("[data-scorers]")],
  scorersPicker: document.getElementById("scorersPicker"),
  posCells: [...document.querySelectorAll(".pos-cells")],
  swapBtn: document.getElementById("swapBtn"),
  candidates: document.getElementById("candidates"),
  bgGrid: document.getElementById("bgGrid"),
  fileInput: document.getElementById("fileInput"),
  photoCtl: document.getElementById("photoCtl"),
  zoom: document.getElementById("zoom"),
  resetPhoto: document.getElementById("resetPhoto"),
  download: document.getElementById("download"),
};

/* ------------------------------------------------------------------ */
/* Built-in gradient themes                                            */
/* ------------------------------------------------------------------ */
const THEMES = [
  {
    id: "night",
    name: "Night",
    top: "#081a24",
    mid: "#0e4832",
    bottom: "#020e0a",
    glows: [
      { x: 0.16, y: 0.06, r: 0.72, c: "255,240,205", a: 0.32 },
      { x: 0.9, y: 0.0, r: 0.55, c: "205,235,255", a: 0.2 },
    ],
    bokeh: [
      { x: 0.72, y: 0.2, r: 0.05, c: "255,236,190", a: 0.35 },
      { x: 0.84, y: 0.11, r: 0.03, c: "255,236,190", a: 0.45 },
      { x: 0.6, y: 0.09, r: 0.026, c: "255,255,255", a: 0.22 },
      { x: 0.34, y: 0.14, r: 0.042, c: "255,236,190", a: 0.18 },
      { x: 0.5, y: 0.24, r: 0.02, c: "255,255,255", a: 0.2 },
    ],
    stripe: 0.06,
    stripeTint: "255,255,255",
  },
  {
    id: "emerald",
    name: "Emerald",
    top: "#053322",
    mid: "#0f6a40",
    bottom: "#02170d",
    glows: [
      { x: 0.78, y: -0.04, r: 0.85, c: "240,255,220", a: 0.36 },
      { x: 0.1, y: 0.18, r: 0.5, c: "180,255,210", a: 0.12 },
    ],
    bokeh: [
      { x: 0.2, y: 0.1, r: 0.04, c: "235,255,225", a: 0.25 },
      { x: 0.66, y: 0.08, r: 0.03, c: "235,255,225", a: 0.3 },
      { x: 0.88, y: 0.2, r: 0.05, c: "235,255,225", a: 0.2 },
    ],
    stripe: 0.075,
    stripeTint: "255,255,255",
  },
  {
    id: "sunset",
    name: "Sunset",
    top: "#3b1505",
    mid: "#a34a17",
    bottom: "#180803",
    glows: [
      { x: 0.26, y: 0.14, r: 0.72, c: "255,196,110", a: 0.6 },
      { x: 0.85, y: 0.02, r: 0.5, c: "255,120,60", a: 0.22 },
    ],
    bokeh: [
      { x: 0.62, y: 0.17, r: 0.05, c: "255,214,150", a: 0.3 },
      { x: 0.78, y: 0.27, r: 0.028, c: "255,214,150", a: 0.35 },
      { x: 0.4, y: 0.3, r: 0.024, c: "255,230,190", a: 0.25 },
    ],
    stripe: 0.05,
    stripeTint: "0,0,0",
  },
  {
    id: "midnight",
    name: "Midnight",
    top: "#0b1230",
    mid: "#1a2b63",
    bottom: "#04060f",
    glows: [
      { x: 0.8, y: 0.05, r: 0.8, c: "150,190,255", a: 0.4 },
      { x: 0.12, y: 0.3, r: 0.55, c: "120,160,255", a: 0.16 },
    ],
    bokeh: [
      { x: 0.7, y: 0.16, r: 0.04, c: "190,215,255", a: 0.3 },
      { x: 0.86, y: 0.24, r: 0.026, c: "190,215,255", a: 0.4 },
      { x: 0.24, y: 0.1, r: 0.035, c: "190,215,255", a: 0.2 },
    ],
    stripe: 0.04,
    stripeTint: "255,255,255",
  },
];

const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */
const state = {
  match: null,
  matches: [],
  matchIndex: 0,
  swap: false,
  logos: { home: null, away: null },
  logosAlt: { home: null, away: null },
  crestMode: "auto",
  layout: { badges: "tr", score: "bc", label: "bc", scorers: "bc" },
  showScorers: false,
  scorers: null,
  logoToken: null,
  bg: { type: "theme", id: "night" },
  bgImg: null,
  photos: [],
  upload: null,
  zoom: 1,
  pan: { x: 0, y: 0 },
};

/* ------------------------------------------------------------------ */
/* Fonts                                                               */
/* ------------------------------------------------------------------ */
const FONTS_READY = Promise.all([
  document.fonts.load('400 300px "Playfair Display"'),
  document.fonts.load('500 31px "Montserrat"'),
  document.fonts.load('600 14px "Montserrat"'),
]).catch(() => {});

/* ------------------------------------------------------------------ */
/* Drawing: background themes                                          */
/* ------------------------------------------------------------------ */
function drawStripes(c, w, h, alpha, tint) {
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const o = off.getContext("2d");
  const n = 12;
  const bw = w / n;
  for (let i = 0; i < n; i += 2) {
    o.fillStyle = `rgba(${tint},${alpha})`;
    o.fillRect(i * bw, 0, bw + 1, h);
  }
  o.globalCompositeOperation = "destination-in";
  const fg = o.createLinearGradient(0, h * 0.22, 0, h);
  fg.addColorStop(0, "rgba(0,0,0,0)");
  fg.addColorStop(0.35, "rgba(0,0,0,0.85)");
  fg.addColorStop(1, "rgba(0,0,0,0.18)");
  o.fillStyle = fg;
  o.fillRect(0, 0, w, h);
  c.drawImage(off, 0, 0);
}

function drawTheme(c, w, h, t) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, t.top);
  g.addColorStop(0.52, t.mid);
  g.addColorStop(1, t.bottom);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);

  for (const gl of t.glows || []) {
    const r = gl.r * w;
    const rg = c.createRadialGradient(gl.x * w, gl.y * h, 0, gl.x * w, gl.y * h, r);
    rg.addColorStop(0, `rgba(${gl.c},${gl.a})`);
    rg.addColorStop(0.45, `rgba(${gl.c},${gl.a * 0.35})`);
    rg.addColorStop(1, `rgba(${gl.c},0)`);
    c.fillStyle = rg;
    c.fillRect(0, 0, w, h);
  }

  for (const b of t.bokeh || []) {
    const r = b.r * w;
    const rg = c.createRadialGradient(b.x * w, b.y * h, 0, b.x * w, b.y * h, r);
    rg.addColorStop(0, `rgba(${b.c},${b.a})`);
    rg.addColorStop(0.65, `rgba(${b.c},${b.a * 0.45})`);
    rg.addColorStop(1, `rgba(${b.c},0)`);
    c.fillStyle = rg;
    c.beginPath();
    c.arc(b.x * w, b.y * h, r, 0, Math.PI * 2);
    c.fill();
  }

  if (t.stripe) drawStripes(c, w, h, t.stripe, t.stripeTint);

  const vg = c.createRadialGradient(w * 0.5, h * 0.42, Math.min(w, h) * 0.25, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.55)");
  c.fillStyle = vg;
  c.fillRect(0, 0, w, h);
}

/* ------------------------------------------------------------------ */
/* Drawing: film grain                                                 */
/* ------------------------------------------------------------------ */
const grain = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 160;
  const g = c.getContext("2d");
  const id = g.createImageData(160, 160);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = Math.floor(Math.random() * 255);
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
    id.data[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  return c;
})();

function drawGrain() {
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.globalCompositeOperation = "overlay";
  ctx.fillStyle = ctx.createPattern(grain, "repeat");
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Drawing: photo background with pan + zoom                           */
/* ------------------------------------------------------------------ */
function clampPan() {
  const img = state.bgImg;
  if (!img) return;
  const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight) * state.zoom;
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const sx = Math.max(0, (dw - W) / 2);
  const sy = Math.max(0, (dh - H) / 2);
  state.pan.x = Math.max(-sx, Math.min(sx, state.pan.x));
  state.pan.y = Math.max(-sy, Math.min(sy, state.pan.y));
}

function drawPhoto() {
  const img = state.bgImg;
  if (!img) return;
  const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight) * state.zoom;
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  clampPan();
  ctx.drawImage(img, (W - dw) / 2 + state.pan.x, (H - dh) / 2 + state.pan.y, dw, dh);
}

/* ------------------------------------------------------------------ */
/* Drawing: overlays, crests, score, label                             */
/* ------------------------------------------------------------------ */
function drawOverlays() {
  // Dark fade under the score.
  const g = ctx.createLinearGradient(0, H * 0.4, 0, H);
  g.addColorStop(0, "rgba(2,6,4,0)");
  g.addColorStop(0.38, "rgba(2,6,4,0.42)");
  g.addColorStop(0.68, "rgba(1,4,3,0.82)");
  g.addColorStop(0.88, "rgba(0,2,1,0.93)");
  g.addColorStop(1, "rgba(0,1,1,0.97)");
  ctx.fillStyle = g;
  ctx.fillRect(0, H * 0.4, W, H * 0.6);

  // Soft shade at the top so crests stay readable.
  const tg = ctx.createLinearGradient(0, 0, 0, H * 0.25);
  tg.addColorStop(0, "rgba(0,0,0,0.34)");
  tg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, W, H * 0.25);

  // Vignette for photo backgrounds.
  if (state.bg.type === "photo") {
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.42, Math.min(W, H) * 0.3, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.42)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawCrest(img, cx, cy, box) {
  if (!img || !img.naturalWidth) return;
  const r = Math.min(box / img.naturalWidth, box / img.naturalHeight);
  const w = img.naturalWidth * r;
  const h = img.naturalHeight * r;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 8;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  ctx.restore();
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

/* ------------------------------------------------------------------ */
/* Crest colour: use the light crest when the normal one is too dark   */
/* ------------------------------------------------------------------ */
const brightCache = new WeakMap();

function logoBrightness(img) {
  if (!img || !img.naturalWidth) return 0;
  if (brightCache.has(img)) return brightCache.get(img);
  const s = 48;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, s, s);
  let data;
  try {
    data = g.getImageData(0, 0, s, s).data;
  } catch {
    return 0;
  }
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 40) continue;
    sum += Math.max(data[i], data[i + 1], data[i + 2]) / 255;
    n++;
  }
  const v = n ? sum / n : 0;
  brightCache.set(img, v);
  return v;
}

const DARK_CREST = 0.42;

function crestFor(logo, logoAlt, mode) {
  if (!logo) return logoAlt || null;
  if (mode === "original") return logo;
  if (mode === "alt") return logoAlt || logo;
  if (!logoAlt) return logo;
  const a = logoBrightness(logo);
  const b = logoBrightness(logoAlt);
  return a < DARK_CREST && b > a + 0.12 ? logoAlt : logo;
}

function crestAltDiffers(logo, logoAlt) {
  if (!logo || !logoAlt) return false;
  return Math.abs(logoBrightness(logo) - logoBrightness(logoAlt)) > 0.08;
}

function currentSides() {
  const m = state.match;
  const homeCrest = crestFor(state.logos.home, state.logosAlt.home, state.crestMode);
  const awayCrest = crestFor(state.logos.away, state.logosAlt.away, state.crestMode);
  return {
    leftTeam: state.swap ? m.away : m.home,
    rightTeam: state.swap ? m.home : m.away,
    leftLogo: state.swap ? awayCrest : homeCrest,
    rightLogo: state.swap ? homeCrest : awayCrest,
    leftScore: state.swap ? m.awayScore : m.homeScore,
    rightScore: state.swap ? m.homeScore : m.awayScore,
  };
}

/* ------------------------------------------------------------------ */
/* Layout: 3 × 3 grid positions for badges, score and status text      */
/* ------------------------------------------------------------------ */
const COL_X = { l: 0.2, c: 0.5, r: 0.8 };
const ROW_Y = { t: 132, m: 675, b: 1206 };
const CELLS = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];
const CELL_NAMES = {
  tl: "Top left", tc: "Top centre", tr: "Top right",
  ml: "Middle left", mc: "Middle centre", mr: "Middle right",
  bl: "Bottom left", bc: "Bottom centre", br: "Bottom right",
};

function cellX(cell) {
  return COL_X[cell[1]] * W;
}

function cellY(cell) {
  return ROW_Y[cell[0]];
}

function colMaxW(cell) {
  if (cell[1] === "c") return W - 160;
  return 2 * Math.min(cellX(cell) - 40, W - 40 - cellX(cell));
}

// True when another part sits in the same row but a different column.
function rowHasOtherColumn(cell) {
  const row = cell[0];
  const col = cell[1];
  const cells = [state.layout.badges, state.layout.score, state.layout.label];
  if (scorersShown()) cells.push(state.layout.scorers);
  return cells.some((c) => c[0] === row && c[1] !== col);
}

let layoutBoxes = [];

function measureLabelWidth(text, fs, tr) {
  ctx.save();
  ctx.font = `500 ${fs}px "Montserrat"`;
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + tr * Math.max(0, chars.length - 1);
  ctx.restore();
  return total;
}

function fitLabel(text, maxW) {
  let fs = 31;
  let tr = 11.5;
  let width = measureLabelWidth(text, fs, tr);
  while (width > maxW && fs > 14) {
    const k = Math.max(0.7, maxW / width);
    fs = Math.max(14, Math.floor(fs * k));
    tr = Math.max(2, tr * k);
    width = measureLabelWidth(text, fs, tr);
  }
  return { fs, tr, width };
}

function fitScore(scoreStr, maxW) {
  let size = 312;
  ctx.font = `400 ${size}px "Playfair Display"`;
  while (size > 100 && ctx.measureText(scoreStr).width > maxW) {
    size -= 6;
    ctx.font = `400 ${size}px "Playfair Display"`;
  }
  return { size, width: ctx.measureText(scoreStr).width };
}

function scorerLines(list) {
  return (list || [])
    .filter((s) => s && s.name)
    .map((s) => {
      const mins = (s.minutes || []).filter(Boolean).join(", ");
      const suffix = s.suffix ? ` (${s.suffix})` : "";
      return `${s.name}${mins ? " " + mins : ""}${suffix}`;
    });
}

function scorersShown() {
  if (!state.match || !state.showScorers || !state.scorers) return false;
  const home = state.scorers.home || [];
  const away = state.scorers.away || [];
  return home.length > 0 || away.length > 0;
}

function fitScorers(left, right, maxW) {
  const gap = 36;
  const colW = Math.max(60, (maxW - gap) / 2);
  let fs = 24;
  const widest = (size) => {
    ctx.save();
    ctx.font = `500 ${size}px "Montserrat"`;
    let w = 0;
    for (const t of left) w = Math.max(w, ctx.measureText(t).width);
    for (const t of right) w = Math.max(w, ctx.measureText(t).width);
    ctx.restore();
    return w;
  };
  while (fs > 11 && widest(fs) > colW) fs -= 1;
  const lines = Math.max(left.length, right.length, 1);
  const lh = Math.round(fs * 1.35);
  return { fs, lh, gap, colW, lines, height: lines * lh };
}

function freeSegments(lo, hi, blocks, pad) {
  let segs = [[lo, hi]];
  for (const b of blocks) {
    const bl = b.x - pad;
    const br = b.x + b.w + pad;
    const next = [];
    for (const [a, c] of segs) {
      if (br <= a || bl >= c) {
        next.push([a, c]);
        continue;
      }
      if (bl > a) next.push([a, Math.min(c, bl)]);
      if (br < c) next.push([Math.max(a, br), c]);
    }
    segs = next;
  }
  return segs.filter(([a, c]) => c - a > 1);
}

function computeLayout() {
  const m = state.match;
  let scoreStr;
  let labelText;
  let leftStr = null;
  let rightStr = null;
  if (!m) {
    scoreStr = "0 - 0";
    labelText = "FULL TIME";
  } else {
    const s = currentSides();
    if (s.leftScore != null && s.rightScore != null) {
      leftStr = String(s.leftScore);
      rightStr = String(s.rightScore);
      scoreStr = `${leftStr} - ${rightStr}`;
    } else {
      scoreStr = "VS";
    }
    labelText = statusLabel(m);
  }

  const scorersOn = scorersShown();
  let leftScorers = [];
  let rightScorers = [];
  if (scorersOn) {
    const home = scorerLines(state.scorers.home);
    const away = scorerLines(state.scorers.away);
    leftScorers = state.swap ? away : home;
    rightScorers = state.swap ? home : away;
  }
  const hasScorers = scorersOn && (leftScorers.length > 0 || rightScorers.length > 0);

  const badgeCell = state.layout.badges;
  const scoreCell = state.layout.score;
  const labelCell = state.layout.label;
  const scorersCell = state.layout.scorers;
  const partsIn = (cell) => ({
    badges: badgeCell === cell,
    score: scoreCell === cell,
    label: labelCell === cell,
    scorers: hasScorers && scorersCell === cell,
  });
  const countParts = (p) =>
    (p.badges ? 1 : 0) + (p.score ? 1 : 0) + (p.label ? 1 : 0) + (p.scorers ? 1 : 0);

  const out = { badge: null, score: null, label: null, scorers: null };

  const makeScore = (cell, cy, size, width) => {
    const cx = cellX(cell);
    const box = { x: cx - width / 2, y: cy - size * 0.38, w: width, h: size * 0.76 };
    let leftDigitCx = null;
    let rightDigitCx = null;
    if (leftStr != null) {
      ctx.font = `400 ${size}px "Playfair Display"`;
      const wL = ctx.measureText(leftStr).width;
      const wR = ctx.measureText(rightStr).width;
      leftDigitCx = box.x + wL / 2;
      rightDigitCx = box.x + width - wR / 2;
    }
    return { cell, cx, cy, size, width, baseline: cy + size * 0.35, box, leftDigitCx, rightDigitCx, scoreStr };
  };

  const makeLabel = (cell, cx, cy, fs, tr, width) => ({
    cell, cx, cy, fs, tr, width, baseline: cy + fs * 0.35,
    box: { x: cx - width / 2, y: cy - fs * 0.6, w: width, h: fs * 1.2 },
    label: labelText,
  });

  const makeBadge = (cell, cy, box, gap, leftCx, rightCx) => ({
    cell, cy, box, gap, leftCx, rightCx,
    leftBox: { x: leftCx - box / 2, y: cy - box / 2, w: box, h: box },
    rightBox: { x: rightCx - box / 2, y: cy - box / 2, w: box, h: box },
  });

  const makeScorers = (cell, cx, cy, maxW, sc) => ({
    cell, cx, cy, maxW, fs: sc.fs, lh: sc.lh, gap: sc.gap, height: sc.height,
    left: leftScorers, right: rightScorers,
    box: { x: cx - maxW / 2, y: cy - sc.height / 2, w: maxW, h: sc.height },
  });

  // Stack all parts of one cell from top to bottom.
  const stackCell = (cell, parts, maxW) => {
    const cx = cellX(cell);
    const cy = cellY(cell);
    const gap = 18;
    const maxH = 370;
    const crestGap = 20;
    const n = countParts(parts);

    let box = parts.badges ? Math.min(164, (maxW - crestGap) / 2) : 0;
    let size = 0;
    let scoreW = 0;
    if (parts.score) {
      const f = fitScore(scoreStr, maxW);
      size = f.size;
      scoreW = f.width;
    }
    const lab = parts.label ? fitLabel(labelText, maxW) : null;
    const sc = parts.scorers ? fitScorers(leftScorers, rightScorers, maxW) : null;

    const heightOf = () =>
      (parts.badges ? box : 0) +
      (parts.score ? size * 0.76 : 0) +
      (parts.label ? lab.fs * 1.2 : 0) +
      (parts.scorers ? sc.height : 0) +
      gap * Math.max(0, n - 1);
    let totalH = heightOf();
    let guard = 0;
    while (totalH > maxH && guard++ < 500) {
      if (parts.score && size > 100) {
        size -= 2;
        ctx.font = `400 ${size}px "Playfair Display"`;
        scoreW = ctx.measureText(scoreStr).width;
      } else if (parts.scorers && sc.fs > 11) {
        sc.fs -= 1;
        sc.lh = Math.round(sc.fs * 1.35);
        sc.height = sc.lines * sc.lh;
      } else if (parts.label && lab.fs > 14) {
        lab.fs -= 1;
        lab.tr = Math.max(2, lab.tr * 0.97);
        lab.width = measureLabelWidth(labelText, lab.fs, lab.tr);
      } else if (parts.badges && box > 60) {
        box -= 2;
      } else {
        break;
      }
      totalH = heightOf();
    }

    let top = cy - totalH / 2;
    top = Math.max(40, Math.min(H - 40 - totalH, top));
    let y = top;
    const badgeCy = parts.badges ? y + box / 2 : 0;
    if (parts.badges) y += box + gap;
    const scoreCy = parts.score ? y + (size * 0.76) / 2 : 0;
    if (parts.score) y += size * 0.76 + gap;
    const labelCy = parts.label ? y + (lab.fs * 1.2) / 2 : 0;
    if (parts.label) y += lab.fs * 1.2 + gap;
    const scorersCy = parts.scorers ? y + sc.height / 2 : 0;

    if (parts.score) out.score = makeScore(cell, scoreCy, size, scoreW);
    if (parts.label) out.label = makeLabel(cell, cx, labelCy, lab.fs, lab.tr, lab.width);
    if (parts.scorers) out.scorers = makeScorers(cell, cx, scorersCy, maxW, sc);

    if (parts.badges) {
      let leftCx;
      let rightCx;
      let bounds = null;
      if (parts.score && out.score && out.score.leftDigitCx != null) {
        bounds = [cx - maxW / 2, cx + maxW / 2];
      } else if (!parts.score && cell[0] !== scoreCell[0] && out.score && out.score.leftDigitCx != null) {
        bounds = [40, W - 40];
      }
      if (bounds && out.score) {
        const minCx = bounds[0] + box / 2;
        const maxCx = bounds[1] - box / 2;
        leftCx = Math.max(minCx, Math.min(maxCx, out.score.leftDigitCx));
        rightCx = Math.max(minCx, Math.min(maxCx, out.score.rightDigitCx));
      } else {
        leftCx = cx - (box + crestGap) / 2;
        rightCx = cx + (box + crestGap) / 2;
      }
      if (rightCx - leftCx < box + 12) {
        const mid = (leftCx + rightCx) / 2;
        leftCx = mid - (box + 12) / 2;
        rightCx = mid + (box + 12) / 2;
      }
      out.badge = makeBadge(cell, badgeCy, box, crestGap, leftCx, rightCx);
    }
  };

  // Keep a single part clear of the crests when they share a row.
  const avoidCrests = (cell, cx0, maxW, minW = 180) => {
    if (!out.badge || out.badge.cell[0] !== cell[0]) return { cx: cx0, maxW };
    const pad = 16;
    const blocks = [out.badge.leftBox, out.badge.rightBox];
    const zoneL = Math.max(40, cx0 - maxW / 2);
    const zoneR = Math.min(W - 40, cx0 + maxW / 2);
    const segs = freeSegments(zoneL, zoneR, blocks, pad);
    let pick = null;
    for (const [a, c] of segs) {
      if (a <= cx0 && cx0 <= c) {
        pick = [a, c];
        break;
      }
    }
    if (!pick && segs.length) {
      let bestD = Infinity;
      for (const [a, c] of segs) {
        const d = cx0 < a ? a - cx0 : cx0 - c;
        if (d < bestD) {
          bestD = d;
          pick = [a, c];
        }
      }
    }
    if (!pick || pick[1] - pick[0] < minW) {
      const rowSegs = freeSegments(40, W - 40, blocks, pad);
      let widest = null;
      for (const [a, c] of rowSegs) {
        if (!widest || c - a > widest[1] - widest[0]) widest = [a, c];
      }
      if (widest) pick = widest;
    }
    if (!pick) return { cx: cx0, maxW };
    return { cx: (pick[0] + pick[1]) / 2, maxW: pick[1] - pick[0] };
  };

  // 1. The score cell. It may also hold the badges, status text and/or scorers.
  {
    const cell = scoreCell;
    const parts = partsIn(cell);
    const maxW = rowHasOtherColumn(cell) ? 296 : colMaxW(cell);
    const cx = cellX(cell);
    const cy = cellY(cell);
    const n = countParts(parts);

    if (n === 1) {
      const f = fitScore(scoreStr, maxW);
      out.score = makeScore(cell, cy, f.size, f.width);
    } else if (n === 2 && parts.label && !parts.badges && !parts.scorers) {
      // Score and status text only: keep the classic stack.
      const f = fitScore(scoreStr, maxW);
      const lab = fitLabel(labelText, maxW);
      let scoreCy = cy - 70;
      let labelCy = cy + 70;
      const top = scoreCy - f.size * 0.38;
      const bottom = labelCy + lab.fs * 0.6;
      if (top < 40) {
        scoreCy += 40 - top;
        labelCy += 40 - top;
      } else if (bottom > H - 40) {
        scoreCy -= bottom - (H - 40);
        labelCy -= bottom - (H - 40);
      }
      out.score = makeScore(cell, scoreCy, f.size, f.width);
      out.label = makeLabel(cell, cx, labelCy, lab.fs, lab.tr, lab.width);
    } else {
      stackCell(cell, parts, maxW);
    }
  }

  // 2. The badge cell, when it is not the score cell.
  if (badgeCell !== scoreCell) {
    const cell = badgeCell;
    const parts = partsIn(cell);
    const shared = rowHasOtherColumn(cell);
    const maxW = shared ? 296 : colMaxW(cell);
    const cx = cellX(cell);
    const cy = cellY(cell);

    if (countParts(parts) === 1) {
      const box = shared ? 138 : 164;
      const gap = shared ? 20 : 30;

      // Badges above or below the score: sit each crest over its team's goals.
      const aligned = cell[0] !== scoreCell[0] && out.score.leftDigitCx != null;
      let leftCx;
      let rightCx;
      if (aligned) {
        leftCx = out.score.leftDigitCx;
        rightCx = out.score.rightDigitCx;
        const minCx = 40 + box / 2;
        const maxCx = W - 40 - box / 2;
        leftCx = Math.max(minCx, Math.min(maxCx, leftCx));
        rightCx = Math.max(minCx, Math.min(maxCx, rightCx));
        if (rightCx - leftCx < box + 12) {
          const mid = (leftCx + rightCx) / 2;
          leftCx = mid - (box + 12) / 2;
          rightCx = mid + (box + 12) / 2;
        }
      } else {
        leftCx = cx - (box + gap) / 2;
        rightCx = cx + (box + gap) / 2;
      }
      out.badge = makeBadge(cell, cy, box, gap, leftCx, rightCx);
    } else {
      stackCell(cell, parts, maxW);
    }
  }

  // 3. The status text cell, when it is not shared with the score or badges.
  if (labelCell !== scoreCell && labelCell !== badgeCell) {
    const cell = labelCell;
    const cx0 = cellX(cell);
    const cy = cellY(cell);
    const maxW = rowHasOtherColumn(cell) ? 296 : colMaxW(cell);
    const parts = partsIn(cell);
    if (countParts(parts) === 1) {
      const spot = avoidCrests(cell, cx0, maxW);
      const lab = fitLabel(labelText, spot.maxW);
      out.label = makeLabel(cell, spot.cx, cy, lab.fs, lab.tr, lab.width);
    } else {
      stackCell(cell, parts, maxW);
    }
  }

  // 4. The scorers cell, when it is not shared with the other parts.
  if (hasScorers && scorersCell !== scoreCell && scorersCell !== badgeCell && scorersCell !== labelCell) {
    const cell = scorersCell;
    const cx0 = cellX(cell);
    const cy = cellY(cell);
    const maxW = rowHasOtherColumn(cell) ? 296 : colMaxW(cell);
    const spot = avoidCrests(cell, cx0, maxW, 420);
    const sc = fitScorers(leftScorers, rightScorers, spot.maxW);
    out.scorers = makeScorers(cell, spot.cx, cy, spot.maxW, sc);
  }

  return out;
}

function drawCrests(badge) {
  if (!state.match || !badge) return;
  const s = currentSides();
  drawCrest(s.rightLogo, badge.rightCx, badge.cy, badge.box);
  drawCrest(s.leftLogo, badge.leftCx, badge.cy, badge.box);
  layoutBoxes.push(badge.leftBox, badge.rightBox);
}

function drawTracked(text, cx, y, tracking, font) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1);
  let x = cx - total / 2;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + tracking;
  }
  ctx.restore();
}

function statusLabel(match) {
  if (!match) return "FULL TIME";
  if (match.statusKind === "upcoming") {
    const t = fmtTime(match.kickoff);
    return t ? `KICK OFF · ${t}` : "KICK OFF";
  }
  return String(match.statusLabel || "FULL TIME").toUpperCase();
}

function drawScore(score) {
  if (!score) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 10;
  ctx.font = `400 ${score.size}px "Playfair Display"`;
  ctx.fillText(score.scoreStr, score.cx, score.baseline);
  ctx.restore();
  layoutBoxes.push(score.box);
}

function drawLabel(label) {
  if (!label) return;
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  drawTracked(label.label, label.cx, label.baseline, label.tr, `500 ${label.fs}px "Montserrat"`);
  ctx.restore();
  layoutBoxes.push(label.box);
}

function drawScorers(scorers) {
  if (!scorers) return;
  const { cx, maxW, fs, lh, gap, left, right } = scorers;
  const totalH = scorers.height;
  const top = scorers.cy - totalH / 2;
  const colW = (maxW - gap) / 2;
  const leftCx = cx - maxW / 2 + colW / 2;
  const rightCx = cx + maxW / 2 - colW / 2;
  ctx.save();
  ctx.font = `500 ${fs}px "Montserrat"`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(255,255,255,0.88)";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  for (let i = 0; i < left.length; i++) {
    ctx.fillText(left[i], leftCx, top + i * lh + fs * 1.02);
  }
  for (let i = 0; i < right.length; i++) {
    ctx.fillText(right[i], rightCx, top + i * lh + fs * 1.02);
  }
  ctx.restore();
  layoutBoxes.push(scorers.box);
}

function drawWatermark() {
  ctx.save();
  ctx.font = '600 16px "Montserrat"';
  const tracking = 2.4;
  const chars = [...WATERMARK];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1);
  const wmH = 16;
  const pad = 40;

  const spots = [
    { x: 54, y: H - 28 },
    { x: W - 54 - total, y: H - 28 },
    { x: 54, y: 64 },
    { x: W - 54 - total, y: 64 },
    { x: 54, y: 675 },
    { x: W - 54 - total, y: 675 },
    { x: (W - total) / 2, y: 675 },
    { x: (W - total) / 2, y: H - 28 },
    { x: (W - total) / 2, y: 64 },
  ];
  const boxAt = (s) => ({ x: s.x, y: s.y - wmH, w: total, h: wmH + 4 });
  const overlap = (a, b) => {
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox <= -pad || oy <= -pad) return 0;
    return Math.max(0, ox + pad) * Math.max(0, oy + pad);
  };

  let best = spots[0];
  let bestArea = Infinity;
  for (const s of spots) {
    const b = boxAt(s);
    let area = 0;
    for (const el of layoutBoxes) area += overlap(b, el);
    if (area === 0) {
      best = s;
      break;
    }
    if (area < bestArea) {
      bestArea = area;
      best = s;
    }
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(255,255,255,0.34)";
  let x = best.x;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, best.y);
    x += widths[i] + tracking;
  }
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#05100b";
  ctx.fillRect(0, 0, W, H);

  if (state.bg.type === "photo" && state.bgImg) {
    drawPhoto();
  } else {
    drawTheme(ctx, W, H, themeById(state.bg.id));
  }

  drawGrain();
  drawOverlays();
  layoutBoxes = [];
  const layout = computeLayout();
  drawCrests(layout.badge);
  drawScore(layout.score);
  drawLabel(layout.label);
  drawScorers(layout.scorers);
  drawWatermark();
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function loadImageSafe(src) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function fmtTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function fmtDateTime(iso) {
  return [fmtDate(iso), fmtTime(iso)].filter(Boolean).join(", ");
}

function shortDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export {
  canvas,
  W,
  els,
  state,
  THEMES,
  FONTS_READY,
  drawTheme,
  loadImageSafe,
  fmtDate,
  fmtTime,
  fmtDateTime,
  shortDate,
  crestAltDiffers,
  clampPan,
  render,
  CELLS,
  CELL_NAMES,
};
