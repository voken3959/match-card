/* Match Card — draws the score graphic on a 1080 × 1350 canvas. */
import { LAYOUT_ORDER, buildLayoutItems } from "./layout.js";

const canvas = document.getElementById("card");
const mainCtx = canvas.getContext("2d");
let ctx = mainCtx;
let shadowK = 1;
const W = 1080;
const H = 1350;
const WATERMARK = "fsrm-app.vercel.app";

// Canvas shadows ignore the context scale, so scale them by hand for big exports.
function setShadow(color, blur, oy) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * shadowK;
  ctx.shadowOffsetY = oy * shadowK;
}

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
  logos: { home: null, away: null },
  logosAlt: { home: null, away: null },
  crestMode: "auto",
  showScorers: false,
  scorers: null,
  logoToken: null,
  bg: { type: "theme", id: "night" },
  bgImg: null,
  photos: [],
  upload: null,
  zoom: 1,
  layout: {},
};

/* ------------------------------------------------------------------ */
/* Fonts                                                               */
/* ------------------------------------------------------------------ */
const FONTS_READY = Promise.all([
  document.fonts.load('800 170px "Montserrat"'),
  document.fonts.load('600 26px "Montserrat"'),
  document.fonts.load('600 22px "Montserrat"'),
  document.fonts.load('600 16px "Montserrat"'),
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
  const pat = ctx.createPattern(grain, "repeat");
  // Keep the grain at pixel size in big exports, so it stays fine and soft.
  if (pat && shadowK !== 1 && pat.setTransform && typeof DOMMatrix !== "undefined") {
    pat.setTransform(new DOMMatrix().scale(1 / shadowK));
  }
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Drawing: photo background with zoom                                 */
/* ------------------------------------------------------------------ */
function drawPhoto() {
  const img = state.bgImg;
  if (!img) return;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(W / iw, H / ih) * state.zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Drawing: overlays, crests, score, label                             */
/* ------------------------------------------------------------------ */
function drawOverlays() {
  // Soft shade at the top so the watermark stays readable.
  const tg = ctx.createLinearGradient(0, 0, 0, H * 0.16);
  tg.addColorStop(0, "rgba(0,0,0,0.24)");
  tg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, W, H * 0.16);

  // Vignette for photo backgrounds.
  if (state.bg.type === "photo") {
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.42, Math.min(W, H) * 0.3, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.22)");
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
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  setShadow("rgba(0,0,0,0.55)", 28, 8);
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

/* ------------------------------------------------------------------ */
/* Fixed card format: bottom panel, crests + score, scorers below      */
/* ------------------------------------------------------------------ */
const PANEL = { x: 60, w: 960, r: 30, padTop: 44, padBottom: 28, rowH: 140, gap: 30 };
const CREST_BOX = 160;
const CREST_INSET = 210;
const SCORE_MAX_W = 480;
const SCORE_WEIGHT = 800;

function statusLabel(match) {
  if (!match) return "FULL TIME";
  if (match.statusKind === "upcoming") {
    const t = fmtTime(match.kickoff);
    return t ? `KICK OFF · ${t}` : "KICK OFF";
  }
  return String(match.statusLabel || "FULL TIME").toUpperCase();
}

function shortName(name) {
  const clean = String(name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return parts[0].toUpperCase();
  return `${parts[0][0].toUpperCase()}. ${parts.slice(1).join(" ").toUpperCase()}`;
}

function scorerRows(list) {
  const rows = [];
  for (const s of list || []) {
    if (!s || !s.name) continue;
    const base = shortName(s.name);
    if (!base) continue;
    const name = s.suffix ? `${base} (${s.suffix})` : base;
    const mins = (s.minutes || []).filter(Boolean);
    if (!mins.length) rows.push({ name, minute: "" });
    else for (const minute of mins) rows.push({ name, minute });
  }
  return rows;
}

function scorersShown() {
  if (!state.match || !state.showScorers || !state.scorers) return false;
  const home = state.scorers.home || [];
  const away = state.scorers.away || [];
  return home.length > 0 || away.length > 0;
}

function fitScore(scoreStr) {
  let size = 168;
  ctx.font = `${SCORE_WEIGHT} ${size}px "Montserrat"`;
  while (size > 96 && ctx.measureText(scoreStr).width > SCORE_MAX_W) {
    size -= 4;
    ctx.font = `${SCORE_WEIGHT} ${size}px "Montserrat"`;
  }
  if (scoreStr === "VS") size = Math.min(size, 150);
  ctx.font = `${SCORE_WEIGHT} ${size}px "Montserrat"`;
  return { size, width: ctx.measureText(scoreStr).width };
}

function fitScorers(home, away, fsStart) {
  let fs = fsStart;
  while (fs > 13) {
    ctx.font = `600 ${fs}px "Montserrat"`;
    let nameW = 0;
    let minW = 0;
    for (const r of home.concat(away)) {
      nameW = Math.max(nameW, ctx.measureText(r.name).width);
      minW = Math.max(minW, ctx.measureText(r.minute).width);
    }
    const avail = W / 2 - 18 - (180 + minW + 14);
    if (nameW <= avail) break;
    fs -= 1;
  }
  return fs;
}

function computeLayout() {
  const m = state.match;
  let scoreStr = "0 - 0";
  if (m) {
    scoreStr = m.homeScore != null && m.awayScore != null ? `${m.homeScore} - ${m.awayScore}` : "VS";
  }
  const label = statusLabel(m);
  const homeRows = scorersShown() ? scorerRows(state.scorers.home) : [];
  const awayRows = scorersShown() ? scorerRows(state.scorers.away) : [];
  const rows = Math.max(homeRows.length, awayRows.length);

  let lh = 44;
  let fs = 22;
  if (rows > 4) {
    lh = Math.max(30, Math.floor(200 / rows));
    fs = Math.max(15, Math.min(22, Math.round(lh * 0.55)));
  }
  if (rows) fs = fitScorers(homeRows, awayRows, fs);

  const panelH =
    PANEL.padTop + PANEL.rowH + (rows ? PANEL.gap + rows * lh : 0) + PANEL.padBottom;
  const panel = { x: PANEL.x, y: H - panelH, w: PANEL.w, h: panelH, r: PANEL.r };
  const rowCy = panel.y + PANEL.padTop + PANEL.rowH / 2;

  const f = fitScore(scoreStr);
  const score = {
    str: scoreStr,
    size: f.size,
    width: f.width,
    cx: W / 2,
    baseline: rowCy + f.size * 0.35,
  };
  const badge = {
    cy: rowCy,
    box: CREST_BOX,
    leftCx: CREST_INSET,
    rightCx: W - CREST_INSET,
  };
  const scorers = rows
    ? {
        top: panel.y + PANEL.padTop + PANEL.rowH + PANEL.gap,
        lh,
        fs,
        home: homeRows,
        away: awayRows,
      }
    : null;
  return { panel, score, badge, label, scorers };
}

function buildItems(layout) {
  const home = crestFor(state.logos.home, state.logosAlt.home, state.crestMode);
  const away = crestFor(state.logos.away, state.logosAlt.away, state.crestMode);
  return buildLayoutItems({ state, W, H, ctx, layout, home, away });
}

function getLayoutItems() {
  const layout = computeLayout();
  const items = buildItems(layout);
  return LAYOUT_ORDER.map((id) => items[id]);
}

function withItemTransform(item, fn) {
  if (!item || !item.custom) {
    fn();
    return;
  }
  const prevK = shadowK;
  ctx.save();
  ctx.translate(item.cx, item.cy);
  ctx.scale(item.s, item.s);
  ctx.translate(-item.baseCx, -item.baseCy);
  shadowK = prevK * item.s;
  try {
    fn();
  } finally {
    ctx.restore();
    shadowK = prevK;
  }
}

function drawPanel(panel) {
  const { x, y, w, r } = panel;
  const bottom = H;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, bottom);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, bottom);
  ctx.closePath();
  ctx.fillStyle = "rgba(0,0,0,0.44)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, bottom);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, bottom);
  ctx.stroke();
  ctx.restore();
}

function drawCrests(badge, items) {
  if (!state.match || !badge) return;
  const homeCrest = crestFor(state.logos.home, state.logosAlt.home, state.crestMode);
  const awayCrest = crestFor(state.logos.away, state.logosAlt.away, state.crestMode);
  withItemTransform(items?.home, () => drawCrest(homeCrest, badge.leftCx, badge.cy, badge.box));
  withItemTransform(items?.away, () => drawCrest(awayCrest, badge.rightCx, badge.cy, badge.box));
}

function drawScore(score) {
  if (!score) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  setShadow("rgba(0,0,0,0.5)", 30, 8);
  ctx.font = `${SCORE_WEIGHT} ${score.size}px "Montserrat"`;
  ctx.fillText(score.str, score.cx, score.baseline);
  ctx.restore();
}

function drawTrackedCenter(text, cx, y, tracking, font, fill) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = fill;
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

function drawLabel(text, panel) {
  if (!text || !panel) return;
  ctx.save();
  setShadow("rgba(0,0,0,0.55)", 14, 3);
  drawTrackedCenter(text, W / 2, panel.y + 38, 7, '600 22px "Montserrat"', "rgba(255,255,255,0.94)");
  ctx.restore();
}

// Dark fade along all four edges of the card.
function drawEdgeFade() {
  const dx = W * 0.125;
  const dy = H * 0.11;
  const a = 0.5;
  const fade = (x0, y0, x1, y1, rx, ry, rw, rh) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(0,0,0,${a})`);
    g.addColorStop(0.5, `rgba(0,0,0,${a * 0.42})`);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  };
  ctx.save();
  fade(0, 0, 0, dy, 0, 0, W, dy);
  fade(0, H, 0, H - dy, 0, H - dy, W, dy);
  fade(0, 0, dx, 0, 0, 0, dx, H);
  fade(W, 0, W - dx, 0, W - dx, 0, dx, H);
  ctx.restore();
}

function drawBall(cx, cy, r) {
  ctx.save();
  setShadow("rgba(0,0,0,0.45)", 8, 2);
  ctx.fillStyle = "rgba(255,255,255,0.96)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.fillStyle = "rgba(6,10,8,0.92)";
  ctx.strokeStyle = "rgba(6,10,8,0.92)";
  ctx.lineWidth = Math.max(1.3, r * 0.17);
  ctx.lineCap = "round";
  const inner = r * 0.42;
  const outer = r * 0.9;
  const pts = [];
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    pts.push([cx + Math.cos(a) * inner, cy + Math.sin(a) * inner, a]);
  }
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  for (const [x, y, a] of pts) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
  }
  ctx.restore();
}

function drawScorers(sc) {
  if (!sc) return;
  const { top, lh, fs, home, away } = sc;
  const iconR = Math.max(8, fs * 0.42);
  const leftIconX = 154;
  const rightIconX = W - 154;
  const leftMinX = 180;
  const rightMinX = W - 180;
  const leftNameX = W / 2 - 18;
  const rightNameX = W / 2 + 18;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  setShadow("rgba(0,0,0,0.55)", 10, 2);
  const count = Math.max(home.length, away.length);
  for (let i = 0; i < count; i++) {
    const cy = top + (i + 0.5) * lh;
    const base = cy + fs * 0.35;
    const h = home[i];
    const a = away[i];
    if (h) {
      drawBall(leftIconX, cy, iconR);
      ctx.font = `600 ${fs}px "Montserrat"`;
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255,255,255,0.86)";
      ctx.fillText(h.minute, leftMinX, base);
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.97)";
      ctx.fillText(h.name, leftNameX, base);
    }
    if (a) {
      drawBall(rightIconX, cy, iconR);
      ctx.font = `600 ${fs}px "Montserrat"`;
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255,255,255,0.97)";
      ctx.fillText(a.name, rightNameX, base);
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(255,255,255,0.86)";
      ctx.fillText(a.minute, rightMinX, base);
    }
  }
  ctx.restore();
}

function drawWatermark() {
  if (state.premium) return;
  ctx.save();
  ctx.font = '600 16px "Montserrat"';
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  setShadow("rgba(0,0,0,0.5)", 12, 2);
  const tracking = 2.4;
  let x = 56;
  const y = 66;
  for (const ch of [...WATERMARK]) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + tracking;
  }
  ctx.restore();
}

function drawCard() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "#05100b";
  ctx.fillRect(0, 0, W, H);

  if (state.bg.type === "photo" && state.bgImg) {
    drawPhoto();
  } else {
    drawTheme(ctx, W, H, themeById(state.bg.id));
    drawGrain();
  }

  drawOverlays();
  const layout = computeLayout();
  const items = buildItems(layout);
  drawPanel(layout.panel);
  drawCrests(layout.badge, items);
  withItemTransform(items.score, () => drawScore(layout.score));
  withItemTransform(items.scorers, () => drawScorers(layout.scorers));
  withItemTransform(items.label, () => drawLabel(layout.label, layout.panel));
  drawEdgeFade();
  drawWatermark();
}

let afterRender = null;

function setAfterRender(fn) {
  afterRender = typeof fn === "function" ? fn : null;
}

function render() {
  ctx = mainCtx;
  shadowK = 1;
  drawCard();
  if (afterRender) afterRender();
}

// Draw the card on another canvas at any size. Width sets the scale.
function renderTo(out) {
  const prev = ctx;
  const prevK = shadowK;
  const g = out.getContext("2d");
  const k = out.width / W;
  g.setTransform(k, 0, 0, out.height / H, 0, 0);
  ctx = g;
  shadowK = k;
  try {
    drawCard();
  } finally {
    ctx = prev;
    shadowK = prevK;
  }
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
  H,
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
  getLayoutItems,
  setAfterRender,
  render,
  renderTo,
};
