/* Match Card — draws the score graphic on a 1080 × 1350 canvas. */
import { LAYOUT_ORDER, buildLayoutItems } from "./layout.js";
import { activeFormat, computeCardLayout, isFormatId, usesClubCrest } from "./formats.js";
import { drawEventIcon } from "./card-icons.js";
import { DEFAULT_CUSTOMIZATION, colorWithAlpha, fontFamilyFor, getCustomization } from "./customization.js";

const canvas = document.getElementById("card");
const mainCtx = canvas.getContext("2d");
let ctx = mainCtx;
let shadowK = 1;
const W = 1080;
const H = 1350;
const WATERMARK = "fsrm-app.vercel.app";
const DEFAULT_BG = "#0d1a14";

function customization() {
  return getCustomization(state);
}

function cardFont() {
  return fontFamilyFor(customization().font);
}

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
  clearQuery: document.getElementById("clearQuery"),
  status: document.getElementById("status"),
  matchBox: document.getElementById("matchBox"),
  matchTitle: document.getElementById("matchTitle"),
  matchMeta: document.getElementById("matchMeta"),
  crestRow: document.getElementById("crestRow"),
  crestBtns: [...document.querySelectorAll("[data-crest]")],
  scorerRow: document.getElementById("scorerRow"),
  scorerBtns: [...document.querySelectorAll("[data-scorers]")],
  candidates: document.getElementById("candidates"),
  fileInput: document.getElementById("fileInput"),
  photoCtl: document.getElementById("photoCtl"),
  zoom: document.getElementById("zoom"),
  resetPhoto: document.getElementById("resetPhoto"),
  download: document.getElementById("download"),
};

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
  bg: { type: "none" },
  bgImg: null,
  upload: null,
  zoom: 1,
  format: "classic",
  customization: { ...DEFAULT_CUSTOMIZATION },
  layout: {},
  designLayouts: {},
  leagueLogo: null,
};

/* ------------------------------------------------------------------ */
/* Fonts                                                               */
/* ------------------------------------------------------------------ */
const FONTS_READY = Promise.all([
  document.fonts.load(`700 170px ${fontFamilyFor(DEFAULT_CUSTOMIZATION.font)}`),
  document.fonts.load(`700 22px ${fontFamilyFor(DEFAULT_CUSTOMIZATION.font)}`),
  document.fonts.load(`700 20px ${fontFamilyFor(DEFAULT_CUSTOMIZATION.font)}`),
  document.fonts.load(`400 16px ${fontFamilyFor(DEFAULT_CUSTOMIZATION.font)}`),
  document.fonts.load(`700 170px ${fontFamilyFor("space-grotesk")}`),
  document.fonts.load(`400 16px ${fontFamilyFor("space-grotesk")}`),
  document.fonts.load('700 170px "Barlow Condensed"'),
  document.fonts.load('600 30px "Barlow Condensed"'),
  document.fonts.load('700 30px "Montserrat"'),
  document.fonts.load('800 180px "Montserrat"'),
  document.fonts.load('500 30px "Montserrat"'),
  document.fonts.load('700 28px "PT Serif"'),
]).catch(() => {});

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

// Frosted glass for the Glasshouse panel: draw the same cover photo, blurred,
// inside the panel clip. The blur scales with the export size.
function drawPhotoBlurred() {
  const img = state.bgImg;
  if (!img) return;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(W / iw, H / ih) * state.zoom;
  const dw = iw * scale;
  const dh = ih * scale;
  const k = ctx.getTransform ? Math.abs(ctx.getTransform().a) || 1 : 1;
  ctx.save();
  if ("filter" in ctx) ctx.filter = `blur(${16 * k}px) saturate(1.18)`;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  ctx.restore();
}

// Background behind the new designs when there is no photo.
function drawBase(layout) {
  const c = customization();
  if (!layout.base || c.backgroundColor !== DEFAULT_CUSTOMIZATION.backgroundColor) {
    ctx.fillStyle = c.backgroundColor || DEFAULT_BG;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, layout.base.from);
  g.addColorStop(1, layout.base.to);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/* ------------------------------------------------------------------ */
/* Drawing: overlays, crests, score, label                             */
/* ------------------------------------------------------------------ */
function drawOverlays() {
  const isPhoto = state.bg.type === "photo";
  const photoShade = isPhoto
    ? customization().overlay / DEFAULT_CUSTOMIZATION.overlay
    : 1;
  // Soft shade at the top so the watermark stays readable.
  const tg = ctx.createLinearGradient(0, 0, 0, H * 0.16);
  tg.addColorStop(0, `rgba(0,0,0,${0.24 * photoShade})`);
  tg.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, W, H * 0.16);

  // Vignette for photo backgrounds.
  if (isPhoto) {
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.42, Math.min(W, H) * 0.3, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, `rgba(0,0,0,${0.22 * photoShade})`);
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

const SCORE_WEIGHT = 700;

function statusLabel(match) {
  if (!match) return "FULL TIME";
  if (match.statusKind === "upcoming") {
    const t = fmtTime(match.kickoff);
    return t ? `KICK OFF · ${t}` : "KICK OFF";
  }
  return String(match.statusLabel || "FULL TIME").toUpperCase();
}

function computeLayout() {
  return computeCardLayout({ ctx, state, W, H, label: statusLabel(state.match) });
}

function displayedCrests() {
  const format = activeFormat(state);
  if (state.crestMode === "auto") {
    // Golazo puts the home crest on a red tile, so use its light version there.
    if (format === "golazo") {
      return {
        home: state.logosAlt.home || state.logos.home,
        away: state.logos.away || state.logosAlt.away,
      };
    }
    if (usesClubCrest(format)) {
      return {
        home: state.logos.home || state.logosAlt.home,
        away: state.logos.away || state.logosAlt.away,
      };
    }
  }
  return {
    home: crestFor(state.logos.home, state.logosAlt.home, state.crestMode),
    away: crestFor(state.logos.away, state.logosAlt.away, state.crestMode),
  };
}

function buildItems(layout) {
  const { home, away } = displayedCrests();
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

function roundedRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

// Classic panel: rounded top corners, open at the card's bottom edge.
function panelPath(panel, forStroke) {
  const { x, y, w, h, r } = panel;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h);
  if (!forStroke) ctx.closePath();
}

function drawPanel(panel, format = "classic") {
  if (!panel) return;
  const c = customization();
  ctx.save();
  panelPath(panel, false);
  ctx.fillStyle = c.panelColor === DEFAULT_CUSTOMIZATION.panelColor &&
    c.panelOpacity === DEFAULT_CUSTOMIZATION.panelOpacity
    ? "rgba(0,0,0,0.44)"
    : colorWithAlpha(c.panelColor, c.panelOpacity);
  ctx.fill();
  ctx.strokeStyle = colorWithAlpha(
    c.accentColor === DEFAULT_CUSTOMIZATION.accentColor ? c.textColor : c.accentColor,
    0.92,
  );
  ctx.lineWidth = 2.5;
  panelPath(panel, true);
  ctx.stroke();
  ctx.restore();
}

function drawSplitPanel(panel) {
  if (!panel) return;
  const c = customization();
  const customPanel = c.panelColor !== DEFAULT_CUSTOMIZATION.panelColor ||
    c.panelOpacity !== DEFAULT_CUSTOMIZATION.panelOpacity;
  ctx.save();
  panelPath(panel, false);
  ctx.clip();
  const base = customPanel ? null : ctx.createLinearGradient(0, panel.y, 0, H);
  if (base) {
    base.addColorStop(0, "rgba(12, 19, 34, 0.9)");
    base.addColorStop(1, "rgba(8, 10, 20, 0.96)");
  }
  ctx.fillStyle = customPanel ? colorWithAlpha(c.panelColor, c.panelOpacity) : base;
  ctx.fillRect(panel.x, panel.y, panel.w, panel.h);

  ctx.fillStyle = c.splitHomeColor !== DEFAULT_CUSTOMIZATION.splitHomeColor
    ? colorWithAlpha(c.splitHomeColor, c.panelOpacity)
    : customPanel ? colorWithAlpha(c.accentColor, 0.28) : "rgba(55, 116, 164, 0.28)";
  ctx.beginPath();
  ctx.moveTo(panel.x, panel.y);
  ctx.lineTo(W * 0.54, panel.y);
  ctx.lineTo(W * 0.46, H);
  ctx.lineTo(panel.x, H);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = c.splitAwayColor !== DEFAULT_CUSTOMIZATION.splitAwayColor
    ? colorWithAlpha(c.splitAwayColor, c.panelOpacity)
    : customPanel ? colorWithAlpha(c.accentColor, 0.18) : "rgba(166, 68, 96, 0.28)";
  ctx.beginPath();
  ctx.moveTo(W * 0.54, panel.y);
  ctx.lineTo(panel.x + panel.w, panel.y);
  ctx.lineTo(panel.x + panel.w, H);
  ctx.lineTo(W * 0.46, H);
  ctx.closePath();
  ctx.fill();

  const center = ctx.createLinearGradient(W * 0.43, 0, W * 0.57, 0);
  center.addColorStop(0, "rgba(7, 9, 17, 0)");
  center.addColorStop(0.5, "rgba(7, 9, 17, 0.68)");
  center.addColorStop(1, "rgba(7, 9, 17, 0)");
  ctx.fillStyle = center;
  ctx.fillRect(W * 0.42, panel.y, W * 0.16, panel.h);

  ctx.strokeStyle = "rgba(255,255,255,0.2)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2, panel.y + 24);
  ctx.lineTo(W / 2, H - 24);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = colorWithAlpha(c.textColor, 0.9);
  ctx.lineWidth = 2.5;
  panelPath(panel, true);
  ctx.stroke();
  ctx.restore();
}

// Full Time family: a themed, slanted sheet across the bottom.
function drawWave(wave) {
  if (!wave) return;
  const { topLeft, topRight, style = "fulltime" } = wave;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, topLeft);
  ctx.lineTo(W, topRight);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.clip();
  const c = customization();
  const customPanel = c.panelColor !== DEFAULT_CUSTOMIZATION.panelColor ||
    c.panelOpacity !== DEFAULT_CUSTOMIZATION.panelOpacity;
  const g = ctx.createLinearGradient(0, Math.min(topLeft, topRight), 0, H);
  if (style === "pitchside") {
    g.addColorStop(0, "rgba(61, 133, 92, 0.86)");
    g.addColorStop(0.35, "rgba(28, 91, 61, 0.94)");
    g.addColorStop(1, "rgba(9, 39, 29, 0.98)");
  } else if (style === "spotlight") {
    g.addColorStop(0, "rgba(191, 111, 54, 0.88)");
    g.addColorStop(0.36, "rgba(123, 58, 60, 0.95)");
    g.addColorStop(1, "rgba(39, 20, 43, 0.99)");
  } else if (style === "derby") {
    g.addColorStop(0, "rgba(60, 91, 138, 0.9)");
    g.addColorStop(0.48, "rgba(77, 50, 79, 0.96)");
    g.addColorStop(1, "rgba(36, 24, 42, 0.99)");
  } else {
    g.addColorStop(0, "rgba(112, 94, 196, 0.78)");
    g.addColorStop(0.3, "rgba(70, 54, 148, 0.92)");
    g.addColorStop(0.68, "rgba(42, 29, 102, 0.96)");
    g.addColorStop(1, "rgba(21, 13, 56, 0.98)");
  }
  ctx.fillStyle = customPanel ? colorWithAlpha(c.panelColor, c.panelOpacity) : g;
  ctx.fill();
  if (style === "pitchside") {
    if (c.homeColor !== DEFAULT_CUSTOMIZATION.homeColor) {
      ctx.fillStyle = colorWithAlpha(c.homeColor, c.panelOpacity);
      ctx.beginPath();
      ctx.moveTo(0, topLeft);
      ctx.lineTo(W * 0.54, topRight);
      ctx.lineTo(W * 0.46, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
    }
    if (c.awayColor !== DEFAULT_CUSTOMIZATION.awayColor) {
      ctx.fillStyle = colorWithAlpha(c.awayColor, c.panelOpacity);
      ctx.beginPath();
      ctx.moveTo(W * 0.54, topRight);
      ctx.lineTo(W, topRight);
      ctx.lineTo(W, H);
      ctx.lineTo(W * 0.46, H);
      ctx.closePath();
      ctx.fill();
    }
  }
  if (style === "derby") {
    ctx.fillStyle = "rgba(87, 140, 194, 0.3)";
    ctx.beginPath();
    ctx.moveTo(0, topLeft);
    ctx.lineTo(W * 0.42, topLeft);
    ctx.lineTo(W * 0.24, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(186, 73, 99, 0.3)";
    ctx.beginPath();
    ctx.moveTo(W * 0.58, topRight);
    ctx.lineTo(W, topRight);
    ctx.lineTo(W, H);
    ctx.lineTo(W * 0.76, H);
    ctx.closePath();
    ctx.fill();
  }
  if (c.accentColor !== DEFAULT_CUSTOMIZATION.accentColor) {
    ctx.fillStyle = colorWithAlpha(c.accentColor, 0.18);
    ctx.fillRect(0, 0, W, H);
  }
  if (style === "pitchside") {
    ctx.strokeStyle = "rgba(240,255,244,0.16)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(W / 2, topRight);
    ctx.lineTo(W / 2, H);
    ctx.ellipse(W / 2, H * 0.91, W * 0.19, H * 0.17, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeRect(W * 0.17, H * 0.8, W * 0.66, H * 0.2);
  } else if (style === "spotlight") {
    const glow = ctx.createRadialGradient(W / 2, H * 0.72, 10, W / 2, H * 0.72, W * 0.67);
    glow.addColorStop(0, "rgba(255, 215, 136, 0.3)");
    glow.addColorStop(0.45, "rgba(245, 153, 94, 0.11)");
    glow.addColorStop(1, "rgba(245, 153, 94, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  } else if (style === "fulltime") {
    const sheen = ctx.createLinearGradient(W * 0.42, topRight, W, H * 0.92);
    sheen.addColorStop(0, "rgba(176, 160, 250, 0.34)");
    sheen.addColorStop(0.5, "rgba(176, 160, 250, 0.08)");
    sheen.addColorStop(1, "rgba(176, 160, 250, 0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawCrestTile(cx, cy, tile, side, fallbackFill) {
  const x = cx - tile.w / 2;
  const y = cy - tile.h / 2;
  const spec = tile[side];
  const isObj = spec && typeof spec === "object";
  ctx.save();
  if (tile.style !== "matchday") {
    setShadow("rgba(0,0,0,0.32)", tile.style === "crestline" ? 26 : 18, tile.style === "crestline" ? 10 : 6);
  }
  roundedRectPath(x, y, tile.w, tile.h, tile.r);
  if (isObj) {
    const g = ctx.createLinearGradient(x, y, x + tile.w, y + tile.h);
    g.addColorStop(0, spec.from);
    g.addColorStop(1, spec.to);
    ctx.fillStyle = g;
  } else {
    ctx.fillStyle = fallbackFill || spec;
  }
  ctx.fill();
  if (tile.style === "matchday") {
    ctx.save();
    roundedRectPath(x, y, tile.w, tile.h, tile.r);
    ctx.clip();
    ctx.fillStyle = tile.accent || "#dc2028";
    const tri = Math.min(tile.w, tile.h) * 0.34;
    ctx.beginPath();
    ctx.moveTo(x + tile.w, y);
    ctx.lineTo(x + tile.w - tri, y);
    ctx.lineTo(x + tile.w, y + tri);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y + tile.h);
    ctx.lineTo(x + tri, y + tile.h);
    ctx.lineTo(x, y + tile.h - tri);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  const stroke = isObj ? spec.stroke : tile.border;
  if (stroke) {
    ctx.save();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    roundedRectPath(x, y, tile.w, tile.h, tile.r);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = tile.borderWidth || 1.5;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawCrests(badge, items) {
  if (!state.match || !badge) return;
  const c = customization();
  const { home: homeCrest, away: awayCrest } = displayedCrests();
  const tile = badge.tiles;
  const legacyTiles = tile && !tile.style;
  const homeFill = legacyTiles
    ? (c.accentColor === DEFAULT_CUSTOMIZATION.accentColor ? tile.home : colorWithAlpha(c.accentColor, 0.4))
    : null;
  const awayFill = legacyTiles
    ? (c.accentColor === DEFAULT_CUSTOMIZATION.accentColor ? tile.away : colorWithAlpha(c.accentColor, 0.28))
    : null;
  const drawSide = (side, crest, fill) => {
    const pos = badge[side];
    withItemTransform(items?.[side], () => {
      if (tile) drawCrestTile(pos.cx, pos.cy, tile, side, fill);
      drawCrest(crest, pos.cx, pos.cy, badge.box);
      const team = badge.teamNames?.[side];
      if (team && team.text) {
        ctx.save();
        setShadow("rgba(0,0,0,0.38)", 10, 3);
        drawTrackedCenter(team.text, pos.cx, pos.cy + team.dy, team.tracking, team.font, team.fill);
        ctx.restore();
      }
    });
  };
  drawSide("home", homeCrest, homeFill);
  drawSide("away", awayCrest, awayFill);
}

function drawNumber(str, cx, baseline, size, opts = {}) {
  if (!str) return;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = opts.fill || customization().textColor;
  ctx.font = `${opts.weight || SCORE_WEIGHT} ${size}px ${opts.font || cardFont()}`;
  const sh = opts.shadow;
  if (sh) setShadow(sh.color, sh.blur, sh.y);
  else setShadow("rgba(0,0,0,0.5)", 30, 8);
  ctx.fillText(str, cx, baseline);
  ctx.restore();
}

function drawScore(score) {
  if (!score) return;
  const opts = {
    fill: score.fill,
    weight: score.weight,
    font: score.font,
    shadow: score.shadow,
  };
  if (score.kind === "split") {
    if (score.divider) {
      ctx.save();
      ctx.strokeStyle = score.divider.color || "rgba(255,255,255,0.85)";
      ctx.lineWidth = score.divider.width || 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(score.divider.x, score.divider.y1);
      ctx.lineTo(score.divider.x, score.divider.y2);
      ctx.stroke();
      ctx.restore();
    }
    if (score.vs) {
      drawNumber(score.vs.str, score.vs.cx, score.vs.baseline, score.vs.size, opts);
      return;
    }
    drawNumber(score.home.str, score.home.cx, score.home.baseline, score.home.size, opts);
    drawNumber(score.away.str, score.away.cx, score.away.baseline, score.away.size, opts);
    if (score.emblem) drawLeagueImage(score.emblem);
    return;
  }
  drawNumber(score.str, score.cx, score.baseline, score.size, opts);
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

function drawLabel(lbl) {
  if (!lbl || !lbl.text) return;
  ctx.save();
  const lines = Array.isArray(lbl.lines) && lbl.lines.length ? lbl.lines : [lbl.text];
  const c = customization();
  const fill = lbl.resolvedFill
    ? lbl.fill
    : c.textColor === DEFAULT_CUSTOMIZATION.textColor
      ? (lbl.fill || "rgba(255,255,255,0.94)")
      : colorWithAlpha(c.textColor, 0.97);
  if (lbl.pill) {
    const p = lbl.pill;
    const x = lbl.cx - p.w / 2;
    const y = p.cy - p.h / 2;
    ctx.save();
    setShadow("rgba(0,0,0,0.34)", 18, 7);
    roundedRectPath(x, y, p.w, p.h, p.r);
    const g = ctx.createLinearGradient(0, y, 0, y + p.h);
    g.addColorStop(0, p.fill);
    if (p.fill2) {
      g.addColorStop(1, p.fill2);
    } else if (/^#[0-9a-f]{6}$/i.test(p.fill)) {
      const r = Math.round(Number.parseInt(p.fill.slice(1, 3), 16) * 0.78);
      const gg = Math.round(Number.parseInt(p.fill.slice(3, 5), 16) * 0.78);
      const bb = Math.round(Number.parseInt(p.fill.slice(5, 7), 16) * 0.78);
      g.addColorStop(1, `rgb(${r}, ${gg}, ${bb})`);
    } else {
      g.addColorStop(1, colorWithAlpha(p.fill, 0.86));
    }
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    if (p.stroke) {
      ctx.save();
      roundedRectPath(x, y, p.w, p.h, p.r);
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    setShadow("rgba(0,0,0,0.28)", 6, 2);
  } else {
    setShadow("rgba(0,0,0,0.55)", 14, 3);
  }
  for (let i = 0; i < lines.length; i++) {
    drawTrackedCenter(lines[i], lbl.cx, lbl.baseline + i * (lbl.lineH || 0), lbl.tracking, lbl.font, fill);
  }
  ctx.restore();
}

function drawLeagueImage(item) {
  const img = state.leagueLogo;
  if (!item || !img || !img.naturalWidth) return;
  // The layout can name a source rectangle (Full Time draws only the visible part).
  const sx = item.crop ? item.crop.sx : 0;
  const sy = item.crop ? item.crop.sy : 0;
  const sw = item.crop ? item.crop.sw : img.naturalWidth;
  const sh = item.crop ? item.crop.sh : img.naturalHeight;
  const r = Math.min(item.maxW / sw, item.maxH / sh);
  const w = sw * r;
  const h = sh * r;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, item.cx - w / 2, item.cy - h / 2, w, h);
  ctx.restore();
}

function drawLeagueLogo(item) {
  if (!item) return;
  if (item.badge) {
    const b = item.badge;
    const x = item.cx - b.w / 2;
    const y = item.cy - b.h / 2;
    ctx.save();
    setShadow("rgba(0,0,0,0.35)", 16, 6);
    roundedRectPath(x, y, b.w, b.h, b.r);
    ctx.fillStyle = b.fill;
    ctx.fill();
    ctx.restore();
    if (b.stroke) {
      ctx.save();
      roundedRectPath(x, y, b.w, b.h, b.r);
      ctx.strokeStyle = b.stroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }
  drawLeagueImage(item);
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

// Event icons are drawn crisp, without the text shadow.
function drawScorerIcon(kind, x, cy, r) {
  ctx.save();
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  drawEventIcon(ctx, kind || "goal", x, cy, r);
  ctx.restore();
}

function drawMatchdayScorers(sc) {
  const { top, lh, fs, home, away, color, timeColor, font, leftX, rightX } = sc;
  const gap = fs * 0.26;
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
      ctx.textAlign = "left";
      ctx.font = `700 ${fs}px ${font}`;
      const nameW = ctx.measureText(h.upper).width;
      ctx.fillStyle = color;
      ctx.fillText(h.upper, leftX, base);
      ctx.font = `600 ${fs}px ${font}`;
      ctx.fillStyle = timeColor;
      ctx.fillText(h.time, leftX + nameW + gap, base);
    }
    if (a) {
      ctx.font = `700 ${fs}px ${font}`;
      const nameW = ctx.measureText(a.upper).width;
      ctx.font = `600 ${fs}px ${font}`;
      const timeW = ctx.measureText(a.time).width;
      ctx.textAlign = "right";
      ctx.fillStyle = timeColor;
      ctx.fillText(a.time, rightX, base);
      ctx.font = `700 ${fs}px ${font}`;
      ctx.fillStyle = color;
      ctx.fillText(a.upper, rightX - timeW - gap, base);
    }
  }
  ctx.restore();
}

function drawGolazoScorers(sc) {
  const { top, lh, fs, home, away, nameColor, timeColor, font, leftX, rightX, gap } = sc;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  setShadow("rgba(0,0,0,0.38)", 8, 2);
  const count = Math.max(home.length, away.length);
  for (let i = 0; i < count; i++) {
    const cy = top + (i + 0.5) * lh;
    const base = cy + fs * 0.35;
    const h = home[i];
    const a = away[i];
    ctx.font = `700 ${fs}px ${font}`;
    if (h) {
      ctx.textAlign = "left";
      const timeW = ctx.measureText(h.time).width;
      ctx.fillStyle = timeColor;
      ctx.fillText(h.time, leftX, base);
      ctx.fillStyle = nameColor;
      ctx.fillText(h.full, leftX + timeW + gap, base);
    }
    if (a) {
      ctx.textAlign = "left";
      const nameW = ctx.measureText(a.full).width;
      ctx.fillStyle = nameColor;
      ctx.fillText(a.full, rightX, base);
      ctx.fillStyle = timeColor;
      ctx.fillText(a.time, rightX + nameW + gap, base);
    }
  }
  ctx.restore();
}

function drawGlasshouseScorers(sc) {
  const { top, lh, fs, home, away, ink, timeColor, font, leftIconX, rightIconX, leftTextX, rightTextX, gap } = sc;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const count = Math.max(home.length, away.length);
  const r = Math.max(7, fs * 0.38);
  const coin = "rgba(24, 16, 22, 0.88)";
  for (let i = 0; i < count; i++) {
    const cy = top + (i + 0.5) * lh;
    const base = cy + fs * 0.35;
    const h = home[i];
    const a = away[i];
    if (h) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(leftIconX, cy, r + 3, 0, Math.PI * 2);
      ctx.fillStyle = coin;
      ctx.fill();
      ctx.restore();
      drawScorerIcon(h.kind, leftIconX, cy, r);
      ctx.textAlign = "left";
      ctx.font = `700 ${fs}px ${font}`;
      const timeW = ctx.measureText(h.time).width;
      ctx.fillStyle = timeColor;
      ctx.fillText(h.time, leftTextX, base);
      ctx.fillStyle = ink;
      ctx.fillText(h.compact, leftTextX + timeW + gap, base);
    }
    if (a) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(rightIconX, cy, r + 3, 0, Math.PI * 2);
      ctx.fillStyle = coin;
      ctx.fill();
      ctx.restore();
      drawScorerIcon(a.kind, rightIconX, cy, r);
      ctx.font = `700 ${fs}px ${font}`;
      const timeW = ctx.measureText(a.time).width;
      ctx.textAlign = "right";
      ctx.fillStyle = timeColor;
      ctx.fillText(a.time, rightTextX, base);
      ctx.fillStyle = ink;
      ctx.fillText(a.compact, rightTextX - timeW - gap, base);
    }
  }
  ctx.restore();
}

function drawScorebarScorers(sc) {
  const { top, lh, fs, home, away, color, timeColor, font, leftStart, rightStart, leftIconX, rightIconX, gap } = sc;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  setShadow("rgba(0,0,0,0.45)", 8, 2);
  const count = Math.max(home.length, away.length);
  const r = Math.max(7, fs * 0.42);
  for (let i = 0; i < count; i++) {
    const cy = top + (i + 0.5) * lh;
    const base = cy + fs * 0.35;
    const h = home[i];
    const a = away[i];
    if (h) {
      ctx.textAlign = "left";
      ctx.font = `500 ${fs}px ${font}`;
      const timeW = ctx.measureText(h.time).width;
      ctx.fillStyle = timeColor;
      ctx.fillText(h.time, leftStart, base);
      ctx.font = `700 ${fs}px ${font}`;
      ctx.fillStyle = color;
      ctx.fillText(h.last, leftStart + timeW + gap, base);
      drawScorerIcon(h.kind, leftIconX, cy, r);
    }
    if (a) {
      drawScorerIcon(a.kind, rightIconX, cy, r);
      ctx.textAlign = "left";
      ctx.font = `700 ${fs}px ${font}`;
      const nameW = ctx.measureText(a.last).width;
      ctx.fillStyle = color;
      ctx.fillText(a.last, rightStart, base);
      ctx.font = `500 ${fs}px ${font}`;
      ctx.fillStyle = timeColor;
      ctx.fillText(a.time, rightStart + nameW + gap, base);
    }
  }
  ctx.restore();
}

function drawCrestlineScorers(sc) {
  const { top, lh, fs, home, away, color, timeColor, font, leftLimit, rightLimit, gap } = sc;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  setShadow("rgba(0,0,0,0.5)", 8, 2);
  const count = Math.max(home.length, away.length);
  const r = Math.max(7, fs * 0.36);
  const iconPad = gap * 1.05;
  for (let i = 0; i < count; i++) {
    const cy = top + (i + 0.5) * lh;
    const base = cy + fs * 0.35;
    const h = home[i];
    const a = away[i];
    ctx.font = `700 ${fs}px ${font}`;
    if (h) {
      ctx.textAlign = "left";
      const nameW = ctx.measureText(h.compact).width;
      const timeW = ctx.measureText(h.time).width;
      ctx.fillStyle = color;
      ctx.fillText(h.compact, leftLimit, base);
      ctx.fillStyle = timeColor;
      ctx.fillText(h.time, leftLimit + nameW + gap, base);
      drawScorerIcon(h.kind, leftLimit + nameW + gap + timeW + iconPad + r, cy, r);
    }
    if (a) {
      ctx.textAlign = "right";
      const nameW = ctx.measureText(a.compact).width;
      const timeW = ctx.measureText(a.time).width;
      const textW = nameW + gap + timeW;
      ctx.fillStyle = timeColor;
      ctx.fillText(a.time, rightLimit, base);
      ctx.fillStyle = color;
      ctx.fillText(a.compact, rightLimit - timeW - gap, base);
      drawScorerIcon(a.kind, rightLimit - textW - iconPad - r, cy, r);
    }
  }
  ctx.restore();
}

function drawScorers(sc) {
  if (!sc) return;
  if (sc.variant === "matchday") return drawMatchdayScorers(sc);
  if (sc.variant === "golazo") return drawGolazoScorers(sc);
  if (sc.variant === "glasshouse") return drawGlasshouseScorers(sc);
  if (sc.variant === "scorebar") return drawScorebarScorers(sc);
  if (sc.variant === "crestline") return drawCrestlineScorers(sc);
  if (!sc.cols) return;
  const { top, lh, fs, home, away, cols } = sc;
  const r = cols.r || Math.max(7, fs * 0.44);
  const textColor = customization().textColor;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  setShadow("rgba(0,0,0,0.55)", 10, 2);
  const count = Math.max(home.length, away.length);
  for (let i = 0; i < count; i++) {
    const cy = top + (i + 0.5) * lh;
    const base = cy + fs * 0.35;
    const h = home[i];
    const a = away[i];
    // Home: name, time, icon (icon near the centre).
    if (h) {
      ctx.font = `700 ${fs}px ${cardFont()}`;
      ctx.textAlign = "right";
      ctx.fillStyle = colorWithAlpha(textColor, 0.97);
      ctx.fillText(h.name, cols.homeNameRight, base);
      ctx.fillStyle = colorWithAlpha(textColor, 0.8);
      ctx.font = `400 ${fs}px ${cardFont()}`;
      ctx.fillText(h.time, cols.homeMinRight, base);
      drawScorerIcon(h.kind, cols.homeIconX, cy, r);
    }
    // Away: icon (near the centre), time, name.
    if (a) {
      drawScorerIcon(a.kind, cols.awayIconX, cy, r);
      ctx.font = `400 ${fs}px ${cardFont()}`;
      ctx.textAlign = "left";
      ctx.fillStyle = colorWithAlpha(textColor, 0.8);
      ctx.fillText(a.time, cols.awayMinLeft, base);
      ctx.fillStyle = colorWithAlpha(textColor, 0.97);
      ctx.font = `700 ${fs}px ${cardFont()}`;
      ctx.fillText(a.name, cols.awayNameLeft, base);
    }
  }
  ctx.restore();
}

function drawTeams(teams) {
  if (!teams) return;
  ctx.save();
  setShadow("rgba(0,0,0,0.45)", 10, 2);
  const fill = colorWithAlpha(customization().textColor, 0.97);
  if (teams.home) {
    drawTrackedCenter(teams.home.text, teams.home.x, teams.baseline, teams.tracking, teams.font, fill);
  }
  if (teams.away) {
    drawTrackedCenter(teams.away.text, teams.away.x, teams.baseline, teams.tracking, teams.font, fill);
  }
  ctx.restore();
}

function drawWatermark(pos) {
  if (state.premium) return;
  const { x: startX = 56, y = 66 } = pos || {};
  ctx.save();
  ctx.font = `700 16px ${cardFont()}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  setShadow("rgba(0,0,0,0.5)", 12, 2);
  const tracking = 2.4;
  let x = startX;
  for (const ch of [...WATERMARK]) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + tracking;
  }
  ctx.restore();
}

// Panels, washes and glass behind the five reference designs.
function drawCustomBackdrop(layout) {
  const c = customization();
  const panelCustom = c.panelColor !== DEFAULT_CUSTOMIZATION.panelColor;
  const opacity = c.panelOpacity;
  const opacityK = opacity / DEFAULT_CUSTOMIZATION.panelOpacity;
  const clampA = (a) => Math.max(0, Math.min(1, a * opacityK));

  if (layout.format === "matchday") {
    const t = layout.theme;
    const g = ctx.createLinearGradient(0, H * 0.48, 0, H);
    if (panelCustom) {
      g.addColorStop(0, colorWithAlpha(c.panelColor, 0));
      g.addColorStop(0.36, colorWithAlpha(c.panelColor, clampA(0.5)));
      g.addColorStop(1, colorWithAlpha(c.panelColor, clampA(0.98)));
    } else {
      g.addColorStop(0, "rgba(22, 4, 6, 0)");
      g.addColorStop(0.38, `rgba(44, 6, 9, ${clampA(0.5)})`);
      g.addColorStop(0.72, `rgba(88, 9, 12, ${clampA(0.88)})`);
      g.addColorStop(1, `rgba(112, 12, 15, ${clampA(0.98)})`);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.48, W, H * 0.52);
    const glow = ctx.createRadialGradient(W / 2, H, 20, W / 2, H, W * 0.7);
    glow.addColorStop(0, colorWithAlpha(t.accent, 0.34 * opacityK));
    glow.addColorStop(0.55, colorWithAlpha(t.accent, 0.10 * opacityK));
    glow.addColorStop(1, colorWithAlpha(t.accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, H * 0.5, W, H * 0.5);
    ctx.fillStyle = "rgba(126, 16, 16, 0.08)";
    ctx.fillRect(0, 0, W, H);
    return;
  }

  if (layout.format === "golazo") {
    const t = layout.theme;
    const top = 848;
    const g = ctx.createLinearGradient(0, top, 0, H);
    if (t.panelCustom) {
      g.addColorStop(0, colorWithAlpha(t.panel, 0));
      g.addColorStop(0.18, colorWithAlpha(t.panel, clampA(0.72)));
      g.addColorStop(0.45, colorWithAlpha(t.panel, clampA(0.96)));
      g.addColorStop(1, colorWithAlpha(t.panel, clampA(1)));
    } else {
      g.addColorStop(0, "rgba(24, 96, 236, 0)");
      g.addColorStop(0.15, `rgba(32, 112, 244, ${clampA(0.72)})`);
      g.addColorStop(0.32, `rgba(23, 84, 218, ${clampA(0.96)})`);
      g.addColorStop(0.66, `rgba(12, 50, 166, ${clampA(0.98)})`);
      g.addColorStop(1, `rgba(4, 17, 78, ${clampA(1)})`);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, top - 40, W, H - top + 40);
    const glow = ctx.createRadialGradient(W / 2, 930, 10, W / 2, 930, W * 0.62);
    glow.addColorStop(0, colorWithAlpha(t.pillAccent, 0.28 * opacityK));
    glow.addColorStop(1, colorWithAlpha(t.pillAccent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 860, W, 320);
    return;
  }

  if (layout.format === "glasshouse") {
    const panel = layout.panel;
    const t = layout.theme;
    ctx.save();
    roundedRectPath(panel.x, panel.y, panel.w, panel.h, panel.r);
    ctx.clip();
    if (state.bg.type === "photo" && state.bgImg) drawPhotoBlurred();
    else {
      ctx.fillStyle = c.backgroundColor || "#22101a";
      ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    }
    if (t.panelCustom) {
      ctx.fillStyle = colorWithAlpha(t.panel, opacity);
      ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
      const gloss = ctx.createLinearGradient(0, panel.y, 0, panel.y + panel.h);
      gloss.addColorStop(0, "rgba(255,255,255,0.12)");
      gloss.addColorStop(0.45, "rgba(255,255,255,0.03)");
      gloss.addColorStop(1, "rgba(255,255,255,0.10)");
      ctx.fillStyle = gloss;
      ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    } else {
      // Mute the photo, then build the frosted glass: dark top, milky bottom.
      ctx.fillStyle = `rgba(26, 15, 22, ${clampA(0.34)})`;
      ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
      const g = ctx.createLinearGradient(0, panel.y, 0, panel.y + panel.h);
      g.addColorStop(0, `rgba(18, 8, 14, ${clampA(0.56)})`);
      g.addColorStop(0.32, `rgba(24, 12, 18, ${clampA(0.46)})`);
      g.addColorStop(0.47, `rgba(74, 46, 56, ${clampA(0.36)})`);
      g.addColorStop(0.58, `rgba(220, 206, 212, ${clampA(0.58)})`);
      g.addColorStop(1, `rgba(252, 246, 248, ${clampA(0.74)})`);
      ctx.fillStyle = g;
      ctx.fillRect(panel.x, panel.y, panel.w, panel.h);
    }
    const gloss = ctx.createLinearGradient(0, panel.y, 0, panel.y + 130);
    gloss.addColorStop(0, "rgba(255,255,255,0.14)");
    gloss.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gloss;
    ctx.fillRect(panel.x, panel.y, panel.w, 130);
    ctx.restore();
    ctx.save();
    roundedRectPath(panel.x, panel.y, panel.w, panel.h, panel.r);
    ctx.strokeStyle = "rgba(255,255,255,0.70)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (layout.format === "scorebar") {
    const bar = layout.bar;
    const g = ctx.createLinearGradient(0, H * 0.58, 0, H);
    const baseColor = panelCustom ? c.panelColor : "#08090a";
    g.addColorStop(0, colorWithAlpha(baseColor, 0));
    g.addColorStop(0.32, colorWithAlpha(baseColor, clampA(0.55)));
    g.addColorStop(0.68, colorWithAlpha(baseColor, clampA(0.88)));
    g.addColorStop(1, colorWithAlpha(baseColor, clampA(0.96)));
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.58, W, H * 0.42);
    ctx.save();
    setShadow("rgba(0,0,0,0.45)", 24, 10);
    roundedRectPath(bar.x, bar.y, bar.w, bar.h, bar.r);
    ctx.fillStyle = panelCustom ? colorWithAlpha(c.panelColor, opacity) : `rgba(20, 20, 23, ${clampA(0.78)})`;
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundedRectPath(bar.x, bar.y, bar.w, bar.h, bar.r);
    ctx.strokeStyle = "rgba(255,255,255,0.32)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.26)";
    ctx.lineWidth = 1.6;
    for (const x of bar.dividers) {
      ctx.beginPath();
      ctx.moveTo(x, bar.y + 28);
      ctx.lineTo(x, bar.y + bar.h - 28);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (layout.format === "crestline") {
    const t = layout.theme;
    const baseColor = panelCustom ? c.panelColor : "#0c0608";
    const g = ctx.createLinearGradient(0, H * 0.48, 0, H);
    g.addColorStop(0, colorWithAlpha(baseColor, 0));
    g.addColorStop(0.34, colorWithAlpha(baseColor, clampA(0.42)));
    g.addColorStop(0.6, colorWithAlpha(baseColor, clampA(0.84)));
    g.addColorStop(0.82, colorWithAlpha(baseColor, clampA(0.94)));
    g.addColorStop(1, colorWithAlpha(baseColor, clampA(0.98)));
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.48, W, H * 0.52);
    for (const [x, y, r, a] of [
      [0, H * 0.9, W * 0.62, 0.26],
      [W, H * 0.9, W * 0.62, 0.26],
      [W * 0.5, H * 1.02, W * 0.55, 0.16],
    ]) {
      const glow = ctx.createRadialGradient(x, y, 10, x, y, r);
      glow.addColorStop(0, colorWithAlpha(t.accent, a * opacityK));
      glow.addColorStop(1, colorWithAlpha(t.accent, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, H * 0.5, W, H * 0.5);
    }
  }
}

function drawCard() {
  ctx.clearRect(0, 0, W, H);

  // Before a match is picked, show only the background (and photo shade).
  // No panel, label, score, crests, scorers or watermark on the empty state.
  if (!state.match) {
    if (state.bg.type === "photo" && state.bgImg) {
      drawPhoto();
      drawOverlays();
    } else {
      ctx.fillStyle = customization().backgroundColor || DEFAULT_BG;
      ctx.fillRect(0, 0, W, H);
    }
    return;
  }

  const layout = computeLayout();
  const items = buildItems(layout);
  if (state.bg.type === "photo" && state.bgImg) drawPhoto();
  else drawBase(layout);
  drawOverlays();

  const customDesign = Boolean(layout.base);
  // Full Time keeps its panel borders crisp; Classic keeps the old fade order.
  const fadeEarly = !customDesign && layout.format !== "classic";
  if (fadeEarly) drawEdgeFade();
  if (customDesign) drawCustomBackdrop(layout);
  else if (layout.wave) drawWave(layout.wave);
  else if (layout.format === "split") drawSplitPanel(layout.panel);
  else drawPanel(layout.panel, layout.format);
  drawCrests(layout.badge, items);
  withItemTransform(items.score, () => drawScore(layout.score));
  withItemTransform(items.scorers, () => drawScorers(layout.scorers));
  withItemTransform(items.label, () => drawLabel(layout.label));
  drawLeagueLogo(layout.league);
  drawTeams(layout.teams);
  if (!customDesign && !fadeEarly) drawEdgeFade();
  drawWatermark(layout.watermark);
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

function renderFormatPreview(format, out) {
  if (!isFormatId(format)) throw new Error(`Unknown design format: ${format}`);
  const previous = {
    format: state.format,
    premium: state.premium,
    layout: state.layout,
  };
  state.format = format;
  state.premium = true;
  state.layout = {};
  try {
    renderTo(out);
  } finally {
    state.format = previous.format;
    state.premium = previous.premium;
    state.layout = previous.layout;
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
  FONTS_READY,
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
  renderFormatPreview,
};
