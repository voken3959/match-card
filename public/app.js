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
  layout: { badges: "tr", score: "bc", label: "bc" },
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
  return 2 * (cellX(cell) - 40);
}

// True when another part sits in the same row but a different column.
function rowHasOtherColumn(cell) {
  const row = cell[0];
  const col = cell[1];
  return [state.layout.badges, state.layout.score, state.layout.label].some(
    (c) => c[0] === row && c[1] !== col
  );
}

let layoutBoxes = [];

function computeScoreLayout() {
  const m = state.match;
  let scoreStr;
  let label;
  let leftStr = null;
  let rightStr = null;
  if (!m) {
    scoreStr = "0 - 0";
    label = "FULL TIME";
  } else {
    const s = currentSides();
    if (s.leftScore != null && s.rightScore != null) {
      leftStr = String(s.leftScore);
      rightStr = String(s.rightScore);
      scoreStr = `${leftStr} - ${rightStr}`;
    } else {
      scoreStr = "VS";
    }
    label = statusLabel(m);
  }

  const scoreCell = state.layout.score;
  const labelCell = state.layout.label;
  const stacked = scoreCell === labelCell;
  const cx = cellX(scoreCell);
  const cy = cellY(scoreCell) - (stacked ? 70 : 0);

  // Big serif score, shrinks to fit the chosen column.
  const maxW = rowHasOtherColumn(scoreCell) ? 296 : colMaxW(scoreCell);
  let size = 312;
  ctx.font = `400 ${size}px "Playfair Display"`;
  while (size > 100 && ctx.measureText(scoreStr).width > maxW) {
    size -= 6;
    ctx.font = `400 ${size}px "Playfair Display"`;
  }
  const width = ctx.measureText(scoreStr).width;
  const baseline = cy + size * 0.35;
  const box = { x: cx - width / 2, y: cy - size * 0.38, w: width, h: size * 0.76 };

  // Centre of each goal number, so the crests can sit above or below them.
  let leftDigitCx = null;
  let rightDigitCx = null;
  if (leftStr != null) {
    const wL = ctx.measureText(leftStr).width;
    const wR = ctx.measureText(rightStr).width;
    leftDigitCx = box.x + wL / 2;
    rightDigitCx = box.x + width - wR / 2;
  }

  return { scoreStr, label, scoreCell, labelCell, stacked, cx, cy, size, baseline, box, leftDigitCx, rightDigitCx };
}

function computeBadgeLayout(score) {
  const cell = state.layout.badges;
  const cx = cellX(cell);
  const cy = cellY(cell);
  const shared = rowHasOtherColumn(cell);
  const box = shared ? 138 : 164;
  const gap = shared ? 20 : 30;
  // Badges above or below the score: sit each crest over its team's goals.
  const aligned = cell[0] !== score.scoreCell[0] && score.leftDigitCx != null;
  let leftCx;
  let rightCx;

  if (aligned) {
    leftCx = score.leftDigitCx;
    rightCx = score.rightDigitCx;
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

  const leftBox = { x: leftCx - box / 2, y: cy - box / 2, w: box, h: box };
  const rightBox = { x: rightCx - box / 2, y: cy - box / 2, w: box, h: box };
  const pairBox = {
    x: Math.min(leftBox.x, rightBox.x),
    y: cy - box / 2,
    w: Math.max(leftBox.x + box, rightBox.x + box) - Math.min(leftBox.x, rightBox.x),
    h: box,
  };
  return { cell, cx, cy, box, gap, leftCx, rightCx, leftBox, rightBox, pairBox, aligned };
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

function computeLabelLayout(score, badge) {
  const labelCell = score.labelCell;
  const cx0 = cellX(labelCell);
  const cy = cellY(labelCell) + (score.stacked ? 70 : 0);
  let maxW = rowHasOtherColumn(labelCell) ? 296 : colMaxW(labelCell);
  let cx = cx0;

  // Keep the label clear of the crests when they share a row.
  if (badge.cell[0] === labelCell[0]) {
    const pad = 16;
    const blocks = [badge.leftBox, badge.rightBox];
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
    if (!pick || pick[1] - pick[0] < 180) {
      // Not enough room in the chosen column: use the widest free gap in the row.
      const rowSegs = freeSegments(40, W - 40, blocks, pad);
      let widest = null;
      for (const [a, c] of rowSegs) {
        if (!widest || c - a > widest[1] - widest[0]) widest = [a, c];
      }
      if (widest) pick = widest;
    }
    if (pick) {
      cx = (pick[0] + pick[1]) / 2;
      maxW = pick[1] - pick[0];
    }
  }

  // Status label, shrinks to fit the free space.
  let fs = 31;
  let tr = 11.5;
  const labelFont = () => `500 ${fs}px "Montserrat"`;
  const measureLabel = () => {
    ctx.save();
    ctx.font = labelFont();
    const chars = [...score.label];
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const total = widths.reduce((a, b) => a + b, 0) + tr * Math.max(0, chars.length - 1);
    ctx.restore();
    return total;
  };
  let width = measureLabel();
  while (width > maxW && fs > 14) {
    const k = Math.max(0.7, maxW / width);
    fs = Math.max(14, Math.floor(fs * k));
    tr = Math.max(2, tr * k);
    width = measureLabel();
  }
  const baseline = cy + fs * 0.35;
  const box = { x: cx - width / 2, y: cy - fs * 0.6, w: width, h: fs * 1.2 };
  return { label: score.label, cx, cy, fs, tr, baseline, width, box };
}

function drawCrests(badge) {
  if (!state.match) return;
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
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  drawTracked(label.label, label.cx, label.baseline, label.tr, `500 ${label.fs}px "Montserrat"`);
  ctx.restore();
  layoutBoxes.push(label.box);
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
  const score = computeScoreLayout();
  const badge = computeBadgeLayout(score);
  const label = computeLabelLayout(score, badge);
  drawCrests(badge);
  drawScore(score);
  drawLabel(label);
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

function setStatus(kind, message) {
  const el = els.status;
  el.className = "status";
  el.innerHTML = "";
  if (kind === "loading") {
    const sp = document.createElement("span");
    sp.className = "spinner";
    sp.setAttribute("aria-hidden", "true");
    el.append(sp, document.createTextNode(message || "Finding the match…"));
  } else if (kind === "error") {
    el.classList.add("error");
    el.textContent = message || "Something went wrong. Try again.";
  }
}

/* ------------------------------------------------------------------ */
/* Background picker                                                   */
/* ------------------------------------------------------------------ */
function renderBgGrid() {
  els.bgGrid.innerHTML = "";

  const makeTile = (name, selected, fill, onPick, extraClass = "") => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "bg-tile" + (selected ? " selected" : "") + (extraClass ? " " + extraClass : "");
    b.title = name;
    const thumb = document.createElement("span");
    thumb.className = "bg-thumb";
    fill(thumb);
    const cap = document.createElement("span");
    cap.className = "bg-name";
    cap.textContent = name;
    b.append(thumb, cap);
    b.addEventListener("click", onPick);
    els.bgGrid.append(b);
  };

  for (const t of THEMES) {
    makeTile(
      t.name,
      state.bg.type === "theme" && state.bg.id === t.id,
      (el) => {
        const c = document.createElement("canvas");
        c.width = 128;
        c.height = 160;
        drawTheme(c.getContext("2d"), 128, 160, t);
        el.append(c);
      },
      () => chooseBg({ type: "theme", id: t.id })
    );
  }

  for (const p of state.photos) {
    makeTile(
      p.name,
      state.bg.type === "photo" && state.bg.id === p.id,
      (el) => {
        const im = document.createElement("img");
        im.src = p.src;
        im.alt = "";
        el.append(im);
      },
      () => chooseBg({ type: "photo", id: p.id, name: p.name, src: p.src })
    );
  }

  if (state.upload) {
    makeTile(
      "Your photo",
      state.bg.type === "photo" && state.bg.id === "upload",
      (el) => {
        const im = document.createElement("img");
        im.src = state.upload.src;
        im.alt = "";
        el.append(im);
      },
      () => chooseBg({ type: "photo", id: "upload", name: "Your photo", src: state.upload.src })
    );
  }

  const up = document.createElement("button");
  up.type = "button";
  up.className = "bg-tile upload";
  up.title = "Upload your own photo";
  const upThumb = document.createElement("span");
  upThumb.className = "bg-thumb";
  upThumb.textContent = "+";
  const upCap = document.createElement("span");
  upCap.className = "bg-name";
  upCap.textContent = "Upload photo";
  up.append(upThumb, upCap);
  up.addEventListener("click", () => els.fileInput.click());
  els.bgGrid.append(up);
}

async function chooseBg(bg) {
  state.bg = { ...bg };
  state.pan = { x: 0, y: 0 };
  state.zoom = 1;
  els.zoom.value = "100";

  if (bg.type === "photo") {
    state.bgImg = await loadImageSafe(bg.src);
    if (!state.bgImg) setStatus("error", "That photo could not be loaded. Try another file.");
  } else {
    state.bgImg = null;
  }

  els.photoCtl.hidden = state.bg.type !== "photo";
  canvas.classList.toggle("can-drag", state.bg.type === "photo" && !!state.bgImg);
  renderBgGrid();
  render();
}

async function onFile(file) {
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    setStatus("error", "That file is not an image. Choose a JPG or PNG photo.");
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    setStatus("error", "That photo is too large. Use a file under 25 MB.");
    return;
  }
  let src;
  try {
    src = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(new Error("read failed"));
      r.readAsDataURL(file);
    });
  } catch {
    setStatus("error", "Could not read that file. Try another photo.");
    return;
  }
  const img = await loadImageSafe(src);
  if (!img) {
    setStatus("error", "Could not open that image. Try another photo.");
    return;
  }
  state.upload = { src };
  setStatus("ok", "");
  await chooseBg({ type: "photo", id: "upload", name: "Your photo", src });
}

/* ------------------------------------------------------------------ */
/* Match UI                                                            */
/* ------------------------------------------------------------------ */
function updateMatchUI() {
  const m = state.match;
  if (!m) {
    els.matchBox.hidden = true;
    return;
  }
  els.matchBox.hidden = false;
  const hasScore = m.homeScore != null && m.awayScore != null;
  els.matchTitle.textContent = hasScore
    ? `${m.home.name} ${m.homeScore} – ${m.awayScore} ${m.away.name}`
    : `${m.home.name} vs ${m.away.name}`;
  els.matchMeta.textContent = [m.league, fmtDateTime(m.kickoff)].filter(Boolean).join(" · ");

  els.candidates.innerHTML = "";
  if (state.matches.length > 1) {
    state.matches.forEach((cand, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cand" + (i === state.matchIndex ? " active" : "");
      const sc =
        cand.homeScore != null && cand.awayScore != null ? `${cand.homeScore}–${cand.awayScore}` : "vs";
      const extra = cand.statusKind === "live" ? "LIVE" : "";
      b.textContent = [shortDate(cand.kickoff), sc, cand.league || "", extra].filter(Boolean).join(" · ");
      b.title = `${cand.home.name} vs ${cand.away.name}`;
      b.addEventListener("click", () => {
        if (i !== state.matchIndex) selectMatch(i);
      });
      els.candidates.append(b);
    });
  }
}

function updateDownload() {
  els.download.disabled = !state.match;
}

function updateCrestUI() {
  const show =
    crestAltDiffers(state.logos.home, state.logosAlt.home) ||
    crestAltDiffers(state.logos.away, state.logosAlt.away);
  els.crestRow.hidden = !show;
  for (const b of els.crestBtns) {
    b.classList.toggle("active", b.dataset.crest === state.crestMode);
  }
}

async function selectMatch(i) {
  state.matchIndex = i;
  state.match = state.matches[i];
  state.swap = false;
  state.crestMode = "auto";
  state.logos = { home: null, away: null };
  state.logosAlt = { home: null, away: null };
  const token = Symbol("logos");
  state.logoToken = token;

  updateMatchUI();
  updateCrestUI();
  updateDownload();
  render();

  const [homeImg, awayImg, homeAlt, awayAlt] = await Promise.all([
    loadImageSafe(state.match.home.logo),
    loadImageSafe(state.match.away.logo),
    loadImageSafe(state.match.home.logoAlt),
    loadImageSafe(state.match.away.logoAlt),
  ]);
  if (state.logoToken !== token) return;
  state.logos = { home: homeImg, away: awayImg };
  state.logosAlt = { home: homeAlt, away: awayAlt };
  updateCrestUI();
  render();
}

let resolveSeq = 0;

async function resolve(raw) {
  const query = String(raw || "").trim();
  if (!query) {
    setStatus("error", "Paste a match link, or type a fixture like 'Arsenal vs Liverpool'.");
    return;
  }
  const seq = ++resolveSeq;
  setStatus("loading", "Finding the match…");
  els.go.disabled = true;

  try {
    const res = await fetch(`/api/resolve?q=${encodeURIComponent(query)}`);
    let data = {};
    try {
      data = await res.json();
    } catch {}
    if (seq !== resolveSeq) return;
    if (!res.ok) {
      setStatus("error", data.error || "Could not find that match. Check the link and try again.");
      return;
    }
    const matches = Array.isArray(data.matches) ? data.matches : [];
    if (!matches.length) {
      setStatus("error", "No matches found for that input.");
      return;
    }
    state.matches = matches;
    await selectMatch(0);
    if (seq !== resolveSeq) return;
    setStatus("ok", "");
    const url = new URL(location.href);
    url.searchParams.set("q", query);
    history.replaceState(null, "", url);
  } catch {
    if (seq !== resolveSeq) return;
    setStatus("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    if (seq === resolveSeq) els.go.disabled = false;
  }
}

/* ------------------------------------------------------------------ */
/* Download                                                            */
/* ------------------------------------------------------------------ */
function fileName() {
  const m = state.match;
  const clean = (s) =>
    String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  if (m.homeScore != null && m.awayScore != null) {
    return `${clean(m.home.name)}-${m.homeScore}-${m.awayScore}-${clean(m.away.name)}.png`;
  }
  return `${clean(m.home.name)}-vs-${clean(m.away.name)}.png`;
}

function download() {
  if (!state.match) return;
  render();
  canvas.toBlob((blob) => {
    if (!blob) {
      setStatus("error", "Could not make the PNG. Try again.");
      return;
    }
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = fileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
  }, "image/png");
}

/* ------------------------------------------------------------------ */
/* Samples                                                             */
/* ------------------------------------------------------------------ */
const SAMPLES = [
  {
    tag: "SofaScore link",
    label: "Arsenal vs Coventry City",
    q: "https://sofascore.com/football/match/arsenal-coventry-city/lsR#id:16363633",
  },
  { tag: "Type it", label: "Juventus vs Monza", q: "Juventus vs Monza" },
  { tag: "Type it", label: "Barcelona vs Real Madrid", q: "Barcelona vs Real Madrid" },
];

function buildSamples() {
  els.samples.innerHTML = "";
  for (const s of SAMPLES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.title = s.q;
    const tag = document.createElement("span");
    tag.className = "chip-tag";
    tag.textContent = s.tag;
    b.append(tag, document.createTextNode(s.label));
    b.addEventListener("click", () => {
      els.q.value = s.q;
      resolve(s.q);
    });
    els.samples.append(b);
  }
}

/* ------------------------------------------------------------------ */
/* Layout pickers                                                      */
/* ------------------------------------------------------------------ */
function badgeCellBlocked(cell) {
  return cell === state.layout.score || cell === state.layout.label;
}

function ensureBadgesFree() {
  if (!badgeCellBlocked(state.layout.badges)) return;
  const free = CELLS.filter((c) => !badgeCellBlocked(c));
  if (!free.length) return;
  const cur = CELLS.indexOf(state.layout.badges);
  const curCol = cur % 3;
  const curRow = Math.floor(cur / 3);
  let best = free[0];
  let bestD = Infinity;
  for (const c of free) {
    const i = CELLS.indexOf(c);
    const d = Math.abs((i % 3) - curCol) + Math.abs(Math.floor(i / 3) - curRow);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  state.layout.badges = best;
}

function updatePosUI() {
  for (const box of els.posCells) {
    const key = box.dataset.pos;
    for (const b of box.children) {
      const blocked = key === "badges" && badgeCellBlocked(b.dataset.cell);
      b.classList.toggle("active", b.dataset.cell === state.layout[key]);
      b.disabled = blocked;
      b.classList.toggle("blocked", blocked);
      b.title = blocked
        ? `${CELL_NAMES[b.dataset.cell]} — used by another part`
        : CELL_NAMES[b.dataset.cell];
    }
  }
}

function buildPosPickers() {
  for (const box of els.posCells) {
    const key = box.dataset.pos;
    box.innerHTML = "";
    for (const cell of CELLS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pos-cell";
      b.dataset.cell = cell;
      b.title = CELL_NAMES[cell];
      b.setAttribute("aria-label", `${box.getAttribute("aria-label")}: ${CELL_NAMES[cell]}`);
      b.addEventListener("click", () => {
        if (key === "badges" && badgeCellBlocked(cell)) return;
        state.layout[key] = cell;
        if (key !== "badges") ensureBadgesFree();
        updatePosUI();
        render();
      });
      box.append(b);
    }
  }
  updatePosUI();
}

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */
function bindEvents() {
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    resolve(els.q.value);
  });

  els.swapBtn.addEventListener("click", () => {
    if (!state.match) return;
    state.swap = !state.swap;
    render();
  });

  els.download.addEventListener("click", download);

  for (const b of els.crestBtns) {
    b.addEventListener("click", () => {
      state.crestMode = b.dataset.crest;
      updateCrestUI();
      render();
    });
  }

  els.fileInput.addEventListener("change", () => {
    const file = els.fileInput.files && els.fileInput.files[0];
    els.fileInput.value = "";
    if (file) onFile(file);
  });

  els.zoom.addEventListener("input", () => {
    state.zoom = Math.max(1, Number(els.zoom.value) / 100 || 1);
    clampPan();
    render();
  });

  els.resetPhoto.addEventListener("click", () => {
    state.zoom = 1;
    state.pan = { x: 0, y: 0 };
    els.zoom.value = "100";
    clampPan();
    render();
  });
}

let drag = null;

function bindCanvasPan() {
  canvas.addEventListener("pointerdown", (e) => {
    if (state.bg.type !== "photo" || !state.bgImg) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    drag = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX: state.pan.x,
      panY: state.pan.y,
    };
    canvas.classList.add("dragging");
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const rect = canvas.getBoundingClientRect();
    const k = W / (rect.width || W);
    state.pan.x = drag.panX + (e.clientX - drag.startX) * k;
    state.pan.y = drag.panY + (e.clientY - drag.startY) * k;
    clampPan();
    render();
  });

  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    canvas.classList.remove("dragging");
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
}

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */
async function init() {
  await FONTS_READY;
  buildSamples();
  buildPosPickers();
  bindEvents();
  bindCanvasPan();

  try {
    const res = await fetch("/backgrounds/backgrounds.json");
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list)) state.photos = list.filter((p) => p && p.src);
    }
  } catch {}

  els.photoCtl.hidden = true;
  renderBgGrid();
  render();

  const q = new URLSearchParams(location.search).get("q");
  if (q) {
    els.q.value = q;
    resolve(q);
  }
}

init();
