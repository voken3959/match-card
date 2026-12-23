/* Match designs: geometry and appearance variants for score graphics. */
import {
  DEFAULT_CUSTOMIZATION, colorWithAlpha, getCustomization, fontFamilyFor,
  defaultsForFormat, shadeColor, mixColor, luminance, isFreeFormatId,
} from "./customization.js";

const FORMAT_LIST = [
  { id: "classic", name: "Classic", hint: "Classic: score panel at the bottom" },
  { id: "headline", name: "Headline", hint: "Headline: full photo, thin divider lines and a big score between the crests" },
  { id: "fulltime", name: "Full Time", hint: "Full Time: big score over a purple wave" },
  { id: "split", name: "Split Score", hint: "Split Score: home and away colours frame the score" },
  { id: "derby", name: "Derby", hint: "Derby: a dramatic two-colour rivalry wave" },
  { id: "matchday", name: "Matchday", hint: "Matchday: bold score between framed crests on the winner's colour glow" },
  { id: "golazo", name: "Golazo", hint: "Golazo: blue broadcast panel with a split score and key times" },
  { id: "glasshouse", name: "Glasshouse", hint: "Glasshouse: tinted glass panel with team names and tidy scorer rows" },
  { id: "scorebar", name: "Scorebar", hint: "Scorebar: slim score bar with bright numerals and a winner-colour fade" },
  { id: "crestline", name: "Crestline", hint: "Crestline: outlined crest boxes, a big score and classic serif scorers" },
];
export const FORMATS = FORMAT_LIST.map((format) => ({ ...format, premium: !isFreeFormatId(format.id) }));
const FORMAT_IDS = new Set(FORMATS.map((f) => f.id));

// These designs have their own display face. The Type settings can still switch
// them to Space Grotesk when the user wants a different voice.
const SIGNATURE_FONTS = Object.freeze({
  headline: '"Montserrat"',
  matchday: '"Barlow Condensed"',
  golazo: '"Barlow Condensed"',
  glasshouse: '"Montserrat"',
  scorebar: '"Montserrat"',
  crestline: '"Montserrat"',
});
const SERIF_FONT = '"PT Serif"';
const NEW_FORMATS = new Set(Object.keys(SIGNATURE_FONTS));

export function isFormatId(id) {
  return FORMAT_IDS.has(id);
}

export function isPremiumFormat(id) {
  return FORMATS.find((format) => format.id === id)?.premium ?? true;
}

export function activeFormat(state) {
  const format = FORMATS.find((item) => item.id === state.format);
  return format && (!format.premium || state.premium === true) ? format.id : "classic";
}

export function hasSignatureFont(format) {
  return NEW_FORMATS.has(format);
}

// The reference designs draw their own backdrop behind the score area.
export function isCustomBackdropFormat(format) {
  return NEW_FORMATS.has(format);
}

// Every design except Classic sits on dark tiles, glass, bars or waves, so
// Auto can use the light alternative crest when a club has one.
export function usesLightAltCrest(format) {
  return format !== "classic";
}

function designFont(c, format) {
  const signature = SIGNATURE_FONTS[format];
  if (signature && c.font === DEFAULT_CUSTOMIZATION.font) return signature;
  return fontFamilyFor(c.font);
}

const SCORE_WEIGHT = 700;
let FONT = '"PT Sans"';
const PANEL = { x: 60, w: 960, r: 30, rowH: 140 };
const CREST_BOX = 160;
const CREST_INSET = 210;
const SCORE_MAX_W = 480;
// Classic league logo stays clear of the status text and the score.
const LEAGUE_BOX = { maxW: 132, maxH: 72 };
const FULLTIME = {
  wave: { left: 1020 },
  scoreBase: 1165,
  numStart: 222,
  numMin: 88,
  numSpan: 416,
  scoreGap: 14,
  labelCy: 1080,
  labelCyVs: 998,
  labelStart: 40,
  labelMin: 20,
  labelMaxW: 150,
  labelTracking: 2,
  vsStart: 176,
  vsMin: 84,
  vsMaxW: 300,
  vsBase: 1170,
  crestBox: 74,
  tileW: 112,
  tileH: 112,
  tileR: 12,
  homeCx: 252,
  awayCx: 828,
  crestCy: 1068,
  scorersBottom: 998,
  scorersMaxH: 300,
  waveSlope: 85,
  rowBase: 1292,
  rowSize: 27,
  rowMin: 14,
  rowTracking: 1.5,
  rowGap: 30,
  rowMaxW: 960,
  logoW: 138,
  logoH: 78,
  logoGap: 20,
  logoCy: 1290,
};

const FRAME_GEO = (W) => ({
  mid: W / 2,
  iconGap: 38,
  leftLimit: 88,
  rightLimit: W - 88,
  minFs: 13,
});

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

// Legacy items may have no kind; infer it from the suffix.
function scorerKind(s) {
  if (s.kind) return s.kind;
  if (s.suffix === "OG") return "og";
  if (s.suffix === "pen") return "pen";
  if (s.suffix === "pen miss") return "penmiss";
  if (s.suffix === "red") return "red";
  return "goal";
}

// One row per scorer item. A player's normal goals share one row ("12', 67'").
// Each design picks the name style it shows: full name, initial and surname,
// compact initials or surname only. Accents stay as the data source sends them.
function scorerRows(list) {
  const rows = [];
  for (const s of list || []) {
    if (!s || !s.name) continue;
    const base = shortName(s.name);
    const clean = String(s.name).normalize("NFC").replace(/\s+/g, " ").trim();
    const parts = clean.split(" ").filter(Boolean);
    if (!base || !parts.length) continue;
    const suffix = s.suffix ? ` (${s.suffix})` : "";
    const first = parts[0];
    const rest = parts.slice(1).join(" ");
    const surname = (rest || first).toLocaleUpperCase();
    const full = `${clean}${suffix}`;
    const mins = (Array.isArray(s.minutes) ? s.minutes : []).filter(Boolean);
    rows.push({
      name: `${base}${suffix}`,
      full,
      upper: full.toLocaleUpperCase(),
      compact: `${rest ? `${first[0]}.${rest}` : first}`.toLocaleUpperCase() + suffix,
      last: `${surname}${suffix}`,
      minutes: mins,
      time: mins.join(", "),
      kind: scorerKind(s),
    });
  }
  return rows;
}

function scorersShown(state) {
  if (!state.match || !state.showScorers || !state.scorers) return false;
  const home = state.scorers.home || [];
  const away = state.scorers.away || [];
  return home.length > 0 || away.length > 0;
}

function fitText(ctx, str, start, maxW, min, clamp, font = FONT, weight = SCORE_WEIGHT) {
  let size = start;
  const set = () => {
    ctx.font = `${weight} ${size}px ${font}`;
  };
  set();
  while (size > min && ctx.measureText(str).width > maxW) {
    size -= 4;
    set();
  }
  // Wide display faces can still overflow at the normal floor. Keep shrinking
  // a little instead of letting the text spill past its box.
  const floor = Math.max(24, Math.round(min * 0.62));
  while (size > floor && ctx.measureText(str).width > maxW) {
    size -= 2;
    set();
  }
  if (clamp) size = Math.min(size, clamp);
  set();
  return { size, width: ctx.measureText(str).width };
}

function fitScore(ctx, str, start = 168, maxW = SCORE_MAX_W, min = 96) {
  return fitText(ctx, str, start, maxW, min, str === "VS" ? 150 : null);
}

function textWidth(ctx, str, font) {
  if (!str) return 0;
  ctx.save();
  ctx.font = font;
  const width = ctx.measureText(str).width;
  ctx.restore();
  return width;
}

// Column edges for the scorer rows at one font size:
// home = name | time | icon, away = icon | time | name.
function scorerColumns(ctx, rows, fs, geo) {
  const r = Math.max(8, fs * 0.5);
  const homeIconX = geo.mid - geo.iconGap;
  const awayIconX = geo.mid + geo.iconGap;
  const homeMinRight = homeIconX - (r + 12);
  const awayMinLeft = awayIconX + (r + 12);
  let timeW = 0;
  ctx.font = `400 ${fs}px ${FONT}`;
  for (const row of rows) timeW = Math.max(timeW, ctx.measureText(row.time || "").width);
  const homeNameRight = homeMinRight - timeW - 12;
  const awayNameLeft = awayMinLeft + timeW + 12;
  let nameW = 0;
  ctx.font = `700 ${fs}px ${FONT}`;
  for (const row of rows) nameW = Math.max(nameW, ctx.measureText(row.name).width);
  const avail = Math.min(homeNameRight - geo.leftLimit, geo.rightLimit - awayNameLeft);
  return { r, homeIconX, awayIconX, homeMinRight, awayMinLeft, homeNameRight, awayNameLeft, timeW, nameW, avail };
}

function fitEllipsis(ctx, text, maxW) {
  const chars = [...text];
  while (chars.length > 1 && ctx.measureText(chars.join("") + "…").width > maxW) chars.pop();
  return chars.join("") + "…";
}

function scorerMetrics(ctx, homeRows, awayRows, rows, geo, maxH) {
  let lh = 44;
  let fs = 22;
  if (rows > 4) {
    lh = Math.max(30, Math.floor(200 / rows));
    fs = Math.max(15, Math.min(22, Math.round(lh * 0.55)));
  }
  if (maxH && rows > 0 && rows * lh > maxH) {
    lh = Math.max(16, Math.floor(maxH / rows));
    fs = Math.max(12, Math.min(fs, Math.round(lh * 0.56)));
  }
  const all = homeRows.concat(awayRows);
  let cols = null;
  if (rows > 0) {
    let cur = Math.max(geo.minFs, fs);
    cols = scorerColumns(ctx, all, cur, geo);
    while (cur > geo.minFs && cols.nameW > cols.avail) {
      cur -= 1;
      cols = scorerColumns(ctx, all, cur, geo);
    }
    fs = cur;
    // Very long names at the smallest size get an ellipsis instead of spilling out.
    if (cols.nameW > cols.avail) {
      ctx.font = `700 ${fs}px ${FONT}`;
      for (const row of all) {
        if (ctx.measureText(row.name).width > cols.avail) row.name = fitEllipsis(ctx, row.name, Math.max(16, cols.avail));
      }
    }
  }
  return { lh, fs, cols };
}

// League logo files can be square images with wide empty margins. Find the
// visible part once, so the Full Time row can size the logo by its real shape.
const LOGO_CROPS = new WeakMap();

export function leagueLogoCrop(img) {
  if (!img || !img.naturalWidth) return null;
  if (LOGO_CROPS.has(img)) return LOGO_CROPS.get(img);
  let crop = { sx: 0, sy: 0, sw: img.naturalWidth, sh: img.naturalHeight };
  try {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const { data } = g.getImageData(0, 0, c.width, c.height);
    let x0 = c.width;
    let y0 = c.height;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (data[(y * c.width + x) * 4 + 3] < 13) continue;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 >= x0 && y1 >= y0) {
      const pad = 2;
      x0 = Math.max(0, x0 - pad);
      y0 = Math.max(0, y0 - pad);
      x1 = Math.min(c.width - 1, x1 + pad);
      y1 = Math.min(c.height - 1, y1 + pad);
      crop = { sx: x0, sy: y0, sw: x1 - x0 + 1, sh: y1 - y0 + 1 };
    }
  } catch {
    // A blocked or tainted image keeps the full frame.
  }
  LOGO_CROPS.set(img, crop);
  return crop;
}

function imageW(img) {
  return img ? Number(img.naturalWidth || img.width || 0) : 0;
}

function imageH(img) {
  return img ? Number(img.naturalHeight || img.height || 0) : 0;
}

const CREST_COLOR_CACHE = new WeakMap();

// Find the main colour of a crest. It samples the largest saturated colour
// group, so a red crest with white and gold trim gives a clear red.
export function crestImageColor(img, fallback = "#dc2028") {
  if (!img || !imageW(img)) return fallback;
  if (CREST_COLOR_CACHE.has(img)) return CREST_COLOR_CACHE.get(img);
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  let data;
  try {
    g.drawImage(img, 0, 0, size, size);
    data = g.getImageData(0, 0, size, size).data;
  } catch {
    return fallback;
  }
  const buckets = new Map();
  let avgR = 0, avgG = 0, avgB = 0, avgN = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 80) continue;
    const r = data[i], gg = data[i + 1], b = data[i + 2];
    const max = Math.max(r, gg, b), min = Math.min(r, gg, b);
    const sat = max ? (max - min) / max : 0;
    avgR += r; avgG += gg; avgB += b; avgN++;
    if (sat < 0.25 || max < 36 || min > 238) continue;
    const key = `${Math.round(r / 32)},${Math.round(gg / 32)},${Math.round(b / 32)}`;
    let bucket = buckets.get(key);
    if (!bucket) { bucket = { r: 0, g: 0, b: 0, weight: 0, count: 0 }; buckets.set(key, bucket); }
    bucket.r += r; bucket.g += gg; bucket.b += b;
    bucket.weight += 0.35 + sat;
    bucket.count += 1;
  }
  let hex = fallback;
  if (buckets.size) {
    const top = [...buckets.values()].sort((a, b) => b.weight - a.weight)[0];
    const avg = (v) => Math.round(v / top.count).toString(16).padStart(2, "0");
    hex = `#${avg(top.r)}${avg(top.g)}${avg(top.b)}`;
  } else if (avgN) {
    const neutral = `#${[avgR, avgG, avgB].map((v) => Math.round(v / avgN).toString(16).padStart(2, "0")).join("")}`;
    const lum = luminance(neutral);
    if (lum > 0.86 || lum < 0.12) hex = shadeColor(neutral, lum > 0.86 ? -0.55 : 0.45);
    else hex = neutral;
  }
  const lum = luminance(hex);
  if (lum < 0.15) hex = mixColor(hex, "#ffffff", 0.24);
  else if (lum > 0.86) hex = mixColor(hex, "#000000", 0.18);
  CREST_COLOR_CACHE.set(img, hex);
  return hex;
}

export function winnerSide(state) {
  const m = state?.match;
  if (!m || m.homeScore == null || m.awayScore == null) return null;
  const h = Number(m.homeScore), a = Number(m.awayScore);
  if (!Number.isFinite(h) || !Number.isFinite(a) || h === a) return null;
  return h > a ? "home" : "away";
}

// The winning team's crest colour. Draws and unplayed games use the home side.
export function winnerCrestColor(state, fallback = "#dc2028") {
  const side = winnerSide(state) || "home";
  const other = side === "home" ? "away" : "home";
  const img = state?.logos?.[side] || state?.logosAlt?.[side]
    || state?.logos?.[other] || state?.logosAlt?.[other];
  return img ? crestImageColor(img, fallback) : fallback;
}

function cardData(state, label) {
  const m = state.match;
  const customization = getCustomization(state, state.format);
  const hasScore = m ? m.homeScore != null && m.awayScore != null : true;
  const homeRows = scorersShown(state) ? scorerRows(state.scorers.home) : [];
  const awayRows = scorersShown(state) ? scorerRows(state.scorers.away) : [];
  return {
    winnerColor: winnerCrestColor(state, "#dc2028"),
    winnerSide: winnerSide(state),
    homeCrestColor: crestImageColor(state.logos?.home || state.logosAlt?.home, "#dc2028"),
    awayCrestColor: crestImageColor(state.logos?.away || state.logosAlt?.away, "#c41218"),
    label: customization.label.trim() || label,
    hasScore,
    hasLogo: customization.showLeagueLogo && Boolean(state.leagueLogo && state.leagueLogo.naturalWidth),
    logoImg: customization.showLeagueLogo && state.leagueLogo && state.leagueLogo.naturalWidth ? state.leagueLogo : null,
    homeNum: hasScore ? (m ? String(m.homeScore) : "0") : null,
    awayNum: hasScore ? (m ? String(m.awayScore) : "0") : null,
    homeName: m ? m.home?.short || m.home?.name || "" : "",
    awayName: m ? m.away?.short || m.away?.name || "" : "",
    homeFullName: m ? m.home?.name || m.home?.short || "" : "",
    awayFullName: m ? m.away?.name || m.away?.short || "" : "",
    homeRows,
    awayRows,
    rows: Math.max(homeRows.length, awayRows.length),
  };
}

function singleScore(ctx, str, cx, rowCy) {
  const f = fitScore(ctx, str);
  return {
    kind: "single",
    str,
    size: f.size,
    cx,
    baseline: rowCy + f.size * 0.35,
    item: { cx, cy: rowCy, w: f.width, h: f.size * 0.72 },
  };
}

function labelBlock(ctx, text, cx, baseline) {
  const tracking = 7;
  const fontAt = (size) => `700 ${size}px ${FONT}`;
  let size = 22;
  while (size > 11 && trackedWidth(ctx, text, tracking, fontAt(size)) > 840) size -= 1;
  return { text, cx, baseline, tracking, font: fontAt(size) };
}

function makeScorers(ctx, data, { top, geo, maxH, itemCx, itemW }) {
  if (!data.rows) return null;
  const { lh, fs, cols } = scorerMetrics(ctx, data.homeRows, data.awayRows, data.rows, geo, maxH);
  const height = data.rows * lh;
  return {
    top,
    lh,
    fs,
    rows: data.rows,
    home: data.homeRows,
    away: data.awayRows,
    cols,
    item: { cx: itemCx, cy: top + height / 2, w: itemW, h: height },
  };
}

// Classic panel: status text, league logo, score, crests and the goal scorers
// sit in one panel that fills the bottom of the card.
function layoutClassic(ctx, data, W, H, format = "classic") {
  const geo = FRAME_GEO(W);
  // Keep the status text and league logo clear of the panel top edge.
  const padTop = data.hasLogo ? 134 : 64;
  const padBottom = 28;
  const gap = 30;
  const metrics = scorerMetrics(ctx, data.homeRows, data.awayRows, data.rows, geo, 0);
  const rowH = data.rows ? gap + data.rows * metrics.lh : 0;
  const panelH = padTop + PANEL.rowH + rowH + padBottom;
  const panel = { x: PANEL.x, y: H - panelH, w: PANEL.w, h: panelH, r: PANEL.r };
  const rowCy = panel.y + padTop + PANEL.rowH / 2;
  const scoreStr = data.hasScore ? `${data.homeNum} - ${data.awayNum}` : "VS";
  const league = data.hasLogo
    ? { cx: W / 2, cy: panel.y + 92, maxW: LEAGUE_BOX.maxW, maxH: LEAGUE_BOX.maxH }
    : null;
  return {
    format,
    panel,
    label: labelBlock(ctx, data.label, W / 2, panel.y + 40),
    league,
    score: singleScore(ctx, scoreStr, W / 2, rowCy),
    badge: { box: CREST_BOX, home: { cx: CREST_INSET, cy: rowCy }, away: { cx: W - CREST_INSET, cy: rowCy } },
    scorers: makeScorers(ctx, data, {
      top: panel.y + padTop + PANEL.rowH + gap,
      geo,
      maxH: 0,
      itemCx: W / 2,
      itemW: W - 280,
    }),
    watermark: { x: 56, y: 66 },
  };
}

function trackedWidth(ctx, text, tracking, font) {
  if (!text) return 0;
  const chars = [...text];
  ctx.save();
  ctx.font = font;
  let total = 0;
  for (const ch of chars) total += ctx.measureText(ch).width;
  ctx.restore();
  return total + tracking * Math.max(0, chars.length - 1);
}

// Two-line status text for the Full Time design: "FULL" / "TIME", "KICK OFF" / "20:00".
function splitLabel(text) {
  const t = String(text || "").trim();
  if (!t) return [""];
  if (t.includes(" · ")) {
    const parts = t.split(" · ").map((x) => x.trim()).filter(Boolean);
    if (parts.length >= 2) return parts.slice(0, 2);
  }
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length <= 2) return words;
  let cut = 1;
  let best = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(" ").length - words.slice(i).join(" ").length);
    if (diff < best) {
      best = diff;
      cut = i;
    }
  }
  return [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
}

function fitTrackedEllipsis(ctx, text, maxW, tracking, font) {
  const chars = [...text];
  while (chars.length > 1 && trackedWidth(ctx, chars.join("") + "…", tracking, font) > maxW) chars.pop();
  return `${chars.join("").trimEnd() || chars[0]}…`;
}

function fitLines(ctx, lines, start, min, maxW, tracking) {
  let size = start;
  const measure = (s) => {
    const font = `700 ${s}px ${FONT}`;
    return { font, width: Math.max(...lines.map((ln) => trackedWidth(ctx, ln, tracking, font))) };
  };
  let m = measure(size);
  while (size > min && m.width > maxW) {
    size -= 2;
    m = measure(size);
  }
  const floor = Math.max(12, Math.round(min * 0.6));
  while (size > floor && m.width > maxW) {
    size -= 2;
    m = measure(size);
  }
  let out = lines;
  if (m.width > maxW) {
    out = lines.map((ln) =>
      trackedWidth(ctx, ln, tracking, m.font) > maxW
        ? fitTrackedEllipsis(ctx, ln, maxW, tracking, m.font)
        : ln,
    );
    m = { font: m.font, width: Math.max(...out.map((ln) => trackedWidth(ctx, ln, tracking, m.font))) };
  }
  return { size, width: m.width, font: m.font, lines: out };
}

function fitPair(ctx, a, b, start, maxW, min, font = FONT, weight = SCORE_WEIGHT) {
  let size = start;
  const fits = (s) => {
    ctx.font = `${weight} ${s}px ${font}`;
    return ctx.measureText(a).width <= maxW && ctx.measureText(b).width <= maxW;
  };
  while (size > min && !fits(size)) size -= 4;
  const floor = Math.max(24, Math.round(min * 0.62));
  while (size > floor && !fits(size)) size -= 2;
  ctx.font = `${weight} ${size}px ${font}`;
  return { size, a: ctx.measureText(a).width, b: ctx.measureText(b).width };
}

function layoutFullTime(ctx, data, W, H, format = "fulltime", c = DEFAULT_CUSTOMIZATION) {
  const geo = FRAME_GEO(W);
  // Status text, stacked in two lines between the score numbers.
  const splitLines = splitLabel(data.label);
  const lf = fitLines(ctx, splitLines, FULLTIME.labelStart, FULLTIME.labelMin, FULLTIME.labelMaxW, FULLTIME.labelTracking);
  const lines = lf.lines;
  const lineH = Math.round(lf.size * 1.45);
  const labelCy = data.hasScore ? FULLTIME.labelCy : FULLTIME.labelCyVs;
  const baseline = Math.round(labelCy + lf.size * 0.36 - ((lines.length - 1) * lineH) / 2);
  const label = {
    text: data.label,
    lines,
    cx: W / 2,
    baseline,
    lineH,
    tracking: FULLTIME.labelTracking,
    font: lf.font,
    fill: "rgba(255,255,255,0.97)",
  };

  // The wave rises when goal scorers or the pre-match status text need room,
  // so every row stays on the purple sheet. The slope covers half the card
  // width, so the centre of the edge is half a slope below its left end.
  const rowsH = data.rows
    ? scorerMetrics(ctx, data.homeRows, data.awayRows, data.rows, geo, FULLTIME.scorersMaxH).lh * data.rows
    : 0;
  const scorersTop = FULLTIME.scorersBottom - rowsH;
  const labelTop = baseline - lf.size * 0.74;
  const vsWaveLeft = Math.round(labelTop + FULLTIME.waveSlope / 2 - 16);
  const topLeft = data.rows
    ? Math.min(FULLTIME.wave.left, scorersTop - 14)
    : data.hasScore
      ? FULLTIME.wave.left
      : Math.min(FULLTIME.wave.left, vsWaveLeft);
  const topRight = topLeft - FULLTIME.waveSlope;

  let score;
  if (data.hasScore) {
    const maxNumW = Math.max(72, Math.min(190, (FULLTIME.numSpan - lf.width - 2 * FULLTIME.scoreGap) / 2));
    const pf = fitPair(ctx, data.homeNum, data.awayNum, FULLTIME.numStart, maxNumW, FULLTIME.numMin);
    const homeCx = W / 2 - lf.width / 2 - FULLTIME.scoreGap - pf.a / 2;
    const awayCx = W / 2 + lf.width / 2 + FULLTIME.scoreGap + pf.b / 2;
    score = {
      kind: "split",
      home: { str: data.homeNum, cx: homeCx, baseline: FULLTIME.scoreBase, size: pf.size },
      away: { str: data.awayNum, cx: awayCx, baseline: FULLTIME.scoreBase, size: pf.size },
      vs: null,
      item: {
        cx: W / 2,
        cy: FULLTIME.scoreBase - pf.size * 0.36,
        w: pf.a + lf.width + pf.b + 2 * FULLTIME.scoreGap,
        h: pf.size * 0.72,
      },
    };
  } else {
    const vf = fitScore(ctx, "VS", FULLTIME.vsStart, FULLTIME.vsMaxW, FULLTIME.vsMin);
    score = {
      kind: "split",
      home: null,
      away: null,
      vs: { str: "VS", cx: W / 2, baseline: FULLTIME.vsBase, size: vf.size },
      item: { cx: W / 2, cy: FULLTIME.vsBase - vf.size * 0.36, w: vf.width, h: vf.size * 0.72 },
    };
  }

  // Team names in one row at the bottom, with the league logo on the left.
  const homeName = String(data.homeName || "").trim().toUpperCase();
  const awayName = String(data.awayName || "").trim().toUpperCase();
  let teams = null;
  let league = null;
  if (homeName && awayName) {
    // Size the league logo by its visible shape, so wide and square logos both
    // look right. The logo hangs a little below the team name line.
    const crop = data.logoImg ? leagueLogoCrop(data.logoImg) : null;
    const logoW = crop ? crop.sw * Math.min(FULLTIME.logoW / crop.sw, FULLTIME.logoH / crop.sh) : 0;
    const logoSlot = crop ? logoW + FULLTIME.logoGap : 0;
    const measure = (s) => {
      const font = `700 ${s}px ${FONT}`;
      const hw = trackedWidth(ctx, homeName, FULLTIME.rowTracking, font);
      const aw = trackedWidth(ctx, awayName, FULLTIME.rowTracking, font);
      return { font, hw, aw, total: logoSlot + hw + FULLTIME.rowGap + aw };
    };
    let size = FULLTIME.rowSize;
    let m = measure(size);
    while (size > FULLTIME.rowMin && m.total > FULLTIME.rowMaxW) {
      size -= 1;
      m = measure(size);
    }
    while (size > 11 && m.total > FULLTIME.rowMaxW) {
      size -= 1;
      m = measure(size);
    }
    const start = (W - m.total) / 2;
    teams = {
      baseline: FULLTIME.rowBase,
      font: m.font,
      tracking: FULLTIME.rowTracking,
      fill: "rgba(255,255,255,0.97)",
      home: { text: homeName, x: start + logoSlot + m.hw / 2 },
      away: { text: awayName, x: start + logoSlot + m.hw + FULLTIME.rowGap + m.aw / 2 },
    };
    if (crop) {
      league = {
        cx: start + logoW / 2,
        cy: FULLTIME.logoCy,
        maxW: logoW,
        maxH: FULLTIME.logoH,
        crop,
      };
    }
  }

  return {
    format,
    panel: null,
    wave: { topLeft, topRight, style: format },
    label,
    league,
    score,
    badge: {
      box: FULLTIME.crestBox,
      home: { cx: FULLTIME.homeCx, cy: FULLTIME.crestCy },
      away: { cx: FULLTIME.awayCx, cy: FULLTIME.crestCy },
      tiles: {
        w: FULLTIME.tileW,
        h: FULLTIME.tileH,
        r: FULLTIME.tileR,
        home: colorWithAlpha(shadeColor(format === "derby" ? c.homeColor : c.panelColor, format === "derby" ? -0.55 : -0.5), 0.62),
        away: colorWithAlpha(shadeColor(format === "derby" ? c.awayColor : c.panelColor, format === "derby" ? -0.35 : 0.25), 0.56),
      },
    },
    scorers: makeScorers(ctx, data, {
      top: scorersTop,
      geo,
      maxH: FULLTIME.scorersMaxH,
      itemCx: W / 2,
      itemW: W - 280,
    }),
    teams,
    base: format === "derby"
      ? { from: "#1f1630", to: "#0a0712" }
      : { from: "#1d1338", to: "#080512" },
    watermark: { x: 56, y: 66 },
  };
}

/* ------------------------------------------------------------------ */
/* Reference designs                                                   */
/* ------------------------------------------------------------------ */

function singleLineLabel(ctx, text, { cx, baseline, start, min, maxW, tracking, font, weight = 700, fill }) {
  let size = start;
  const measure = (s) => trackedWidth(ctx, text, tracking, `${weight} ${s}px ${font}`);
  while (size > min && measure(size) > maxW) size -= 2;
  while (size > 8 && measure(size) > maxW) size -= 1;
  const fontStr = `${weight} ${size}px ${font}`;
  return {
    text,
    lines: [text],
    cx,
    baseline,
    lineH: 0,
    size,
    width: measure(size),
    tracking,
    font: fontStr,
    fill,
    resolvedFill: true,
  };
}

function fitScorerBlock(ctx, home, away, { fs, lh, minFs, height, maxW, ratio, measure, ellipsisFont = FONT }) {
  const rows = Math.max(home.length, away.length);
  if (!rows) return { fs, lh };
  if (rows * lh > height) {
    // Keep the whole block inside its space, even with a long scorer list.
    lh = Math.max(6, Math.floor(height / rows));
    fs = Math.max(7, Math.min(fs, Math.round(lh * ratio)));
  }
  while (fs > minFs && measure(fs) > maxW) fs -= 1;
  if (measure(fs) > maxW) {
    // Very long names keep a readable size and shorten with an ellipsis.
    ctx.save();
    ctx.font = `700 ${fs}px ${ellipsisFont}`;
    for (const row of home.concat(away)) {
      for (const key of ["upper", "full", "compact", "last"]) {
        if (ctx.measureText(row[key]).width > maxW * 0.56) {
          row[key] = fitEllipsis(ctx, row[key], maxW * 0.56);
        }
      }
    }
    ctx.restore();
  }
  return { fs, lh };
}

function makeCustomScorers(data, { variant, top, lh, fs, itemCx, itemW, extra }) {
  if (!data.rows) return null;
  const height = data.rows * lh;
  return {
    variant,
    top,
    lh,
    fs,
    rows: data.rows,
    home: data.homeRows,
    away: data.awayRows,
    cols: null,
    item: { cx: itemCx, cy: top + height / 2, w: itemW, h: height },
    ...extra,
  };
}

// 1. Matchday: bold score between framed crest boxes on the winner's colour.
function layoutMatchday(ctx, data, W, H, c) {
  const font = designFont(c, "matchday");
  const defaults = defaultsForFormat("matchday");
  const accent = c.accentFromCrest ? data.winnerColor : c.accentColor;
  const text = c.textColor;
  const panel = c.panelColor;
  const tileAlpha = Math.max(0.55, Math.min(0.98, c.panelOpacity));
  const tileFill = colorWithAlpha(panel, tileAlpha);
  const tileCy = 1078;
  const scoreStr = data.hasScore ? `${data.homeNum}-${data.awayNum}` : "VS";
  const scoreFont = c.font === DEFAULT_CUSTOMIZATION.font ? '"Montserrat"' : font;
  const sf = fitText(ctx, scoreStr, 216, 430, 112, null, scoreFont, 800);
  const scoreBaseline = 1176;
  const score = {
    kind: "single",
    str: scoreStr,
    size: sf.size,
    cx: W / 2,
    baseline: scoreBaseline,
    font: scoreFont,
    weight: 800,
    fill: text,
    shadow: { color: "rgba(0,0,0,0.5)", blur: 26, y: 8 },
    item: { cx: W / 2, cy: Math.round(scoreBaseline - sf.size * 0.36), w: sf.width, h: sf.size * 0.72 },
  };
  // The reference card goes straight from the score to the scorer list.
  // A custom status label, or a non-full-time status, still shows above it.
  const label = data.label === "FULL TIME"
    ? {
        text: "",
        lines: [],
        cx: W / 2,
        baseline: 912,
        lineH: 0,
        tracking: 0,
        font: `700 1px ${font}`,
        fill: "rgba(0,0,0,0)",
        resolvedFill: true,
      }
    : singleLineLabel(ctx, data.label, {
        cx: W / 2,
        baseline: 912,
        start: 24,
        min: 13,
        maxW: 720,
        tracking: 4.5,
        font,
        fill: colorWithAlpha(text, 0.92),
      });

  const colMaxW = data.hasLogo ? 330 : 390;
  const measure = (fs) => {
    let max = 0;
    for (const row of data.homeRows.concat(data.awayRows)) {
      max = Math.max(
        max,
        textWidth(ctx, row.upper, `700 ${fs}px ${font}`) + fs * 0.26 + textWidth(ctx, row.time, `600 ${fs}px ${font}`),
      );
    }
    return max;
  };
  const fit = fitScorerBlock(ctx, data.homeRows, data.awayRows, {
    fs: 30,
    lh: 35,
    minFs: 15,
    height: 120,
    maxW: colMaxW,
    ratio: 0.88,
    measure,
    ellipsisFont: font,
  });
  const scorers = makeCustomScorers(data, {
    variant: "matchday",
    top: 1218,
    lh: fit.lh,
    fs: fit.fs,
    itemCx: W / 2,
    itemW: W - 220,
    extra: { font, color: text, timeColor: colorWithAlpha(text, 0.86), leftX: 112, rightX: W - 112 },
  });

  let league = null;
  if (data.hasLogo) {
    const crop = leagueLogoCrop(data.logoImg);
    league = { cx: W / 2, cy: 1238, maxW: 146, maxH: 88, crop };
  }

  return {
    format: "matchday",
    panel: null,
    wave: null,
    label,
    league,
    score,
    badge: {
      box: 166,
      home: { cx: 205, cy: tileCy },
      away: { cx: W - 205, cy: tileCy },
      tiles: {
        style: "matchday",
        w: 202,
        h: 218,
        r: 12,
        home: tileFill,
        away: tileFill,
        accent,
        border: colorWithAlpha(text, 0.07),
        borderWidth: 1.5,
      },
    },
    scorers,
    teams: null,
    theme: { font, accent, text, panel, panelOpacity: c.panelOpacity, tileAlpha },
    base: { from: shadeColor(accent, -0.78), to: shadeColor(accent, -0.94) },
    watermark: { x: 56, y: 66 },
  };
}

// 2. Golazo: blue broadcast lower third, status pill, split score and key times.
function layoutGolazo(ctx, data, W, H, c) {
  const font = designFont(c, "golazo");
  const defaults = defaultsForFormat("golazo");
  const text = c.textColor;
  const highlight = c.accentColor;
  const pillAccent = c.secondaryColor;
  const tileCy = 1068;

  const labelText = data.label.replace(/^FULL\s+TIME$/i, "FULL–TIME");
  let labelSize = 30;
  const measureLabel = (s) => trackedWidth(ctx, labelText, 1.6, `700 ${s}px ${font}`);
  while (labelSize > 11 && measureLabel(labelSize) > 420) labelSize -= 1;
  const labelW = measureLabel(labelSize);
  const pillCy = 893;
  const pillH = 54;
  const label = {
    text: labelText,
    lines: [labelText],
    cx: W / 2,
    baseline: Math.round(pillCy + labelSize * 0.36),
    lineH: 0,
    size: labelSize,
    width: labelW,
    tracking: 1.6,
    font: `700 ${labelSize}px ${font}`,
    fill: text,
    resolvedFill: true,
    pill: {
      w: labelW + 68,
      h: pillH,
      r: pillH / 2,
      cy: pillCy,
      fill: pillAccent,
      stroke: colorWithAlpha(text, 0.22),
    },
  };

  let score;
  if (data.hasScore) {
    const pf = fitPair(ctx, data.homeNum, data.awayNum, 232, 158, 104, font, 700);
    const innerGap = 64;
    const baseline = 1162;
    score = {
      kind: "split",
      fill: text,
      font,
      weight: 700,
      shadow: { color: "rgba(0,0,0,0.42)", blur: 20, y: 6 },
      home: { str: data.homeNum, cx: W / 2 - innerGap - pf.a / 2, baseline, size: pf.size },
      away: { str: data.awayNum, cx: W / 2 + innerGap + pf.b / 2, baseline, size: pf.size },
      vs: null,
      divider: { x: W / 2, y1: 1026, y2: 1152, width: 3, color: colorWithAlpha(text, 0.86) },
      item: { cx: W / 2, cy: baseline - pf.size * 0.36, w: pf.a + pf.b + 2 * innerGap, h: pf.size * 0.72 },
    };
  } else {
    const vf = fitText(ctx, "VS", 226, 280, 108, null, font, 700);
    const baseline = 1158;
    score = {
      kind: "single",
      str: "VS",
      size: vf.size,
      cx: W / 2,
      baseline,
      font,
      weight: 700,
      fill: text,
      shadow: { color: "rgba(0,0,0,0.42)", blur: 20, y: 6 },
      item: { cx: W / 2, cy: baseline - vf.size * 0.36, w: vf.width, h: vf.size * 0.72 },
    };
  }

  const measure = (fs) => {
    let max = 0;
    for (const row of data.homeRows.concat(data.awayRows)) {
      max = Math.max(
        max,
        textWidth(ctx, row.full, `700 ${fs}px ${font}`) + fs * 0.26 + textWidth(ctx, row.time, `700 ${fs}px ${font}`),
      );
    }
    return max;
  };
  const fit = fitScorerBlock(ctx, data.homeRows, data.awayRows, {
    fs: 32,
    lh: 39,
    minFs: 17,
    height: 158,
    maxW: 396,
    ratio: 0.82,
    measure,
    ellipsisFont: font,
  });
  const scorers = makeCustomScorers(data, {
    variant: "golazo",
    top: 1182,
    lh: fit.lh,
    fs: fit.fs,
    itemCx: W / 2,
    itemW: W - 224,
    extra: {
      font,
      nameColor: text,
      timeColor: highlight,
      leftX: 112,
      rightX: 584,
      gap: fit.fs * 0.26,
    },
  });

  // Top-right league pill, in the corner where broadcast marks sit.
  let league = null;
  if (data.hasLogo) {
    const crop = leagueLogoCrop(data.logoImg);
    if (crop) {
      const scale = Math.min(190 / crop.sw, 36 / crop.sh);
      const w = crop.sw * scale;
      const h = crop.sh * scale;
      const badgeW = Math.max(96, w + 60);
      const badgeH = 58;
      league = {
        cx: W - 42 - badgeW / 2,
        cy: 66,
        maxW: w,
        maxH: h,
        crop,
        badge: {
          w: badgeW,
          h: badgeH,
          r: badgeH / 2,
          fill: colorWithAlpha(shadeColor(c.panelColor, -0.55), 0.64),
          stroke: colorWithAlpha(text, 0.3),
        },
      };
    }
  }

  return {
    format: "golazo",
    panel: null,
    wave: null,
    label,
    league,
    score,
    badge: {
      box: 160,
      home: { cx: 214, cy: tileCy },
      away: { cx: W - 214, cy: tileCy },
    },
    scorers,
    teams: null,
    theme: {
      font,
      text,
      highlight,
      pillAccent,
      panel: c.panelColor,
      panelOpacity: c.panelOpacity,
      panelCustom: c.panelColor !== defaults.panelColor,
    },
    base: { from: "#072a6b", to: "#03102e" },
    watermark: { x: 56, y: 66 },
  };
}

// 3. Glasshouse: one tinted glass panel with crests, team names and scorer
// rows. Text adapts to stay readable on dark or light glass.
function layoutGlasshouse(ctx, data, W, H, c) {
  const font = designFont(c, "glasshouse");
  const defaults = defaultsForFormat("glasshouse");
  const panelColor = c.panelColor;
  const lightGlass = luminance(panelColor) > 0.6;
  const accent = lightGlass ? mixColor(c.accentColor, "#1d1318", 0.88) : c.accentColor;
  const ink = lightGlass && luminance(c.textColor) > 0.55 ? "#1d1318" : c.textColor;
  const subInk = colorWithAlpha(ink, 0.72);
  const coin = colorWithAlpha(lightGlass ? mixColor(panelColor, "#1d1318", 0.82) : shadeColor(panelColor, -0.48), 0.9);
  const panel = { x: 62, y: 896, w: 956, h: 420, r: 28 };

  const homeRaw = String(data.homeFullName || "").trim().toLocaleUpperCase();
  const awayRaw = String(data.awayFullName || "").trim().toLocaleUpperCase();
  const nameMeasure = (s) =>
    Math.max(
      trackedWidth(ctx, homeRaw, 1.2, `700 ${s}px ${font}`),
      trackedWidth(ctx, awayRaw, 1.2, `700 ${s}px ${font}`),
    );
  let nameSize = 26;
  while (nameSize > 13 && nameMeasure(nameSize) > 250) nameSize -= 1;
  const nameFont = `700 ${nameSize}px ${font}`;
  const fitTeamName = (raw) => {
    if (trackedWidth(ctx, raw, 1.2, nameFont) <= 250) return raw;
    const chars = [...raw];
    let out = "";
    for (const ch of chars) {
      const next = out + ch;
      if (trackedWidth(ctx, next.trimEnd() + "…", 1.2, nameFont) > 250) break;
      out = next;
    }
    return `${out.trimEnd() || chars[0]}…`;
  };
  const homeName = fitTeamName(homeRaw);
  const awayName = fitTeamName(awayRaw);
  const teamNames = {
    home: { text: homeName, dy: 84, tracking: 1.2, font: nameFont, fill: ink },
    away: { text: awayName, dy: 84, tracking: 1.2, font: nameFont, fill: ink },
  };

  const scoreStr = data.hasScore ? `${data.homeNum} - ${data.awayNum}` : "VS";
  const sf = fitText(ctx, scoreStr, 176, 334, 96, null, font, 800);
  const scoreCy = 1012;
  const score = {
    kind: "single",
    str: scoreStr,
    size: sf.size,
    cx: W / 2,
    baseline: Math.round(scoreCy + sf.size * 0.36),
    font,
    weight: 800,
    fill: ink,
    shadow: { color: "rgba(0,0,0,0.38)", blur: 18, y: 5 },
    item: { cx: W / 2, cy: scoreCy, w: sf.width, h: sf.size * 0.72 },
  };

  const labelText = data.label.replace(/^FULL\s+TIME$/i, "FULL-TIME");
  const label = singleLineLabel(ctx, labelText, {
    cx: W / 2,
    baseline: 1108,
    start: 22,
    min: 14,
    maxW: 360,
    tracking: 2.6,
    font,
    fill: accent,
  });

  const measure = (fs) => {
    let max = 0;
    for (const row of data.homeRows.concat(data.awayRows)) {
      max = Math.max(
        max,
        textWidth(ctx, row.time, `700 ${fs}px ${font}`) + fs * 0.32 + textWidth(ctx, row.compact, `700 ${fs}px ${font}`),
      );
    }
    return max;
  };
  const fit = fitScorerBlock(ctx, data.homeRows, data.awayRows, {
    fs: 25,
    lh: 42,
    minFs: 14,
    height: 164,
    maxW: 320,
    ratio: 0.68,
    measure,
    ellipsisFont: font,
  });
  const scorers = makeCustomScorers(data, {
    variant: "glasshouse",
    top: 1126,
    lh: fit.lh,
    fs: fit.fs,
    itemCx: W / 2,
    itemW: W - 180,
    extra: {
      font,
      ink,
      timeColor: subInk,
      coin,
      leftIconX: 164,
      rightIconX: W - 164,
      leftTextX: 192,
      rightTextX: W - 192,
      gap: fit.fs * 0.32,
    },
  });

  // Top-right frosted league square, in the corner where the reference badge sits.
  let league = null;
  if (data.hasLogo) {
    const crop = leagueLogoCrop(data.logoImg);
    if (crop) {
      const scale = Math.min(100 / crop.sw, 82 / crop.sh);
      league = {
        cx: W - 36 - 69,
        cy: 116,
        maxW: crop.sw * scale,
        maxH: crop.sh * scale,
        crop,
        badge: {
          w: 138,
          h: 138,
          r: 20,
          fill: colorWithAlpha(shadeColor(panelColor, -0.45), 0.5),
          stroke: colorWithAlpha(ink, 0.45),
        },
      };
    }
  }

  return {
    format: "glasshouse",
    panel,
    wave: null,
    label,
    league,
    score,
    badge: {
      box: 122,
      home: { cx: 248, cy: 973 },
      away: { cx: W - 232, cy: 973 },
      teamNames,
    },
    scorers,
    teams: null,
    theme: {
      font,
      accent,
      text: c.textColor,
      ink,
      subInk,
      panel: panelColor,
      panelOpacity: c.panelOpacity,
      panelCustom: panelColor !== defaults.panelColor,
      lightGlass,
    },
    base: { from: "#3b1322", to: "#12060b" },
    watermark: { x: 56, y: 66 },
  };
}

// 4. Scorebar: slim dark score bar with white numerals, then clean scorer lines
// around a centred league mark.
function layoutScorebar(ctx, data, W, H, c) {
  const font = designFont(c, "scorebar");
  const accent = c.accentColor;
  const text = c.textColor;
  const panel = c.panelColor;
  const fadeColor = c.fadeFromCrest ? data.winnerColor : c.secondaryColor;
  const bar = { x: 108, y: 932, w: 864, h: 196, r: 20, dividers: [366, W - 366] };
  const scoreCy = bar.y + bar.h / 2;

  const label = singleLineLabel(ctx, data.label, {
    cx: W / 2,
    baseline: 908,
    start: 37,
    min: 20,
    maxW: 780,
    tracking: 2.2,
    font,
    weight: 800,
    fill: text,
  });

  const scoreStr = data.hasScore ? `${data.homeNum} - ${data.awayNum}` : "VS";
  const sf = fitText(ctx, scoreStr, 166, 304, 88, null, font, 800);
  const score = {
    kind: "single",
    str: scoreStr,
    size: sf.size,
    cx: W / 2,
    baseline: Math.round(scoreCy + sf.size * 0.36),
    font,
    weight: 800,
    fill: accent,
    shadow: { color: "rgba(0,0,0,0.45)", blur: 16, y: 5 },
    item: { cx: W / 2, cy: scoreCy, w: sf.width, h: sf.size * 0.72 },
  };

  const measure = (fs) => {
    let max = 0;
    for (const row of data.homeRows.concat(data.awayRows)) {
      max = Math.max(
        max,
        textWidth(ctx, row.last, `700 ${fs}px ${font}`) + fs * 0.28 + textWidth(ctx, row.time, `500 ${fs}px ${font}`),
      );
    }
    return max;
  };
  const fit = fitScorerBlock(ctx, data.homeRows, data.awayRows, {
    fs: 30,
    lh: 40,
    minFs: 15,
    height: 166,
    maxW: 246,
    ratio: 0.78,
    measure,
    ellipsisFont: font,
  });
  const scorers = makeCustomScorers(data, {
    variant: "scorebar",
    top: 1150,
    lh: fit.lh,
    fs: fit.fs,
    itemCx: W / 2,
    itemW: 740,
    extra: {
      font,
      color: text,
      timeColor: colorWithAlpha(text, 0.86),
      leftStart: 192,
      rightStart: 636,
      leftIconX: 462,
      rightIconX: 612,
      gap: fit.fs * 0.28,
    },
  });

  let league = null;
  if (data.hasLogo) {
    const crop = leagueLogoCrop(data.logoImg);
    league = { cx: W / 2, cy: 1224, maxW: 78, maxH: 98, crop };
  }

  return {
    format: "scorebar",
    panel: null,
    bar,
    wave: null,
    label,
    league,
    score,
    badge: {
      box: 146,
      home: { cx: 248, cy: scoreCy },
      away: { cx: W - 248, cy: scoreCy },
    },
    scorers,
    teams: null,
    theme: {
      font, accent, text, panel, panelOpacity: c.panelOpacity,
      fadeColor, fadeFromCrest: c.fadeFromCrest,
    },
    base: { from: "#17191c", to: "#08090a" },
    watermark: { x: 56, y: 66 },
  };
}

// 5. Crestline: outlined crest boxes, a big score around the league mark and
// classic serif scorer columns.
function layoutCrestline(ctx, data, W, H, c) {
  const font = designFont(c, "crestline");
  const serifFont = c.font === DEFAULT_CUSTOMIZATION.font ? SERIF_FONT : font;
  const defaults = defaultsForFormat("crestline");
  const accent = c.accentColor;
  const text = c.textColor;
  const panel = c.panelColor;
  const tileCy = 982;
  const tileFill = colorWithAlpha(panel, Math.max(0.12, Math.min(0.92, c.panelOpacity)));

  let score = null;
  let emblem = null;
  if (data.hasScore && data.hasLogo) {
    const crop = leagueLogoCrop(data.logoImg);
    if (crop) {
      const pf = fitPair(ctx, data.homeNum, data.awayNum, 232, 190, 108, font, 800);
      const inner = 62;
      const baseline = 1072;
      emblem = { cx: W / 2, cy: Math.round(baseline - pf.size * 0.36), maxW: 92, maxH: 108, crop };
      score = {
        kind: "split",
        fill: text,
        font,
        weight: 800,
        shadow: { color: "rgba(0,0,0,0.45)", blur: 22, y: 7 },
        home: { str: data.homeNum, cx: W / 2 - inner - pf.a / 2, baseline, size: pf.size },
        away: { str: data.awayNum, cx: W / 2 + inner + pf.b / 2, baseline, size: pf.size },
        vs: null,
        emblem,
        item: {
          cx: W / 2,
          cy: baseline - pf.size * 0.36,
          w: pf.a + pf.b + 2 * inner,
          h: pf.size * 0.72,
        },
      };
    }
  }
  if (!score) {
    const str = data.hasScore ? `${data.homeNum} - ${data.awayNum}` : "VS";
    const sf = fitText(ctx, str, 228, 430, 112, null, font, 800);
    const baseline = 1070;
    score = {
      kind: "single",
      str,
      size: sf.size,
      cx: W / 2,
      baseline,
      font,
      weight: 800,
      fill: text,
      shadow: { color: "rgba(0,0,0,0.45)", blur: 22, y: 7 },
      item: { cx: W / 2, cy: baseline - sf.size * 0.36, w: sf.width, h: sf.size * 0.72 },
    };
  }

  const label = singleLineLabel(ctx, data.label, {
    cx: W / 2,
    baseline: 1138,
    start: 32,
    min: 16,
    maxW: 760,
    tracking: 9,
    font,
    fill: text,
  });

  const measure = (fs) => {
    let max = 0;
    for (const row of data.homeRows.concat(data.awayRows)) {
      max = Math.max(
        max,
        textWidth(ctx, row.compact, `700 ${fs}px ${serifFont}`) + fs * 0.3 + textWidth(ctx, row.time, `700 ${fs}px ${serifFont}`) + fs * 1.02,
      );
    }
    return max;
  };
  const fit = fitScorerBlock(ctx, data.homeRows, data.awayRows, {
    fs: 28,
    lh: 41,
    minFs: 14,
    height: 176,
    maxW: 450,
    ratio: 0.68,
    measure,
    ellipsisFont: serifFont,
  });
  const scorers = makeCustomScorers(data, {
    variant: "crestline",
    top: 1160,
    lh: fit.lh,
    fs: fit.fs,
    itemCx: W / 2,
    itemW: W - 116,
    extra: {
      font: serifFont,
      color: text,
      timeColor: colorWithAlpha(text, 0.86),
      leftLimit: 58,
      rightLimit: W - 58,
      gap: fit.fs * 0.3,
    },
  });

  return {
    format: "crestline",
    panel: null,
    wave: null,
    label,
    league: null,
    score,
    badge: {
      box: 158,
      home: { cx: 164, cy: tileCy },
      away: { cx: W - 164, cy: tileCy },
      tiles: {
        style: "crestline",
        w: 208,
        h: 224,
        r: 20,
        home: tileFill,
        away: tileFill,
        border: colorWithAlpha(text, 0.94),
        borderWidth: 3.2,
      },
    },
    scorers,
    teams: null,
    theme: {
      font, accent, text, panel, panelOpacity: c.panelOpacity,
      panelCustom: panel !== defaults.panelColor,
    },
    base: { from: "#1c0a0e", to: "#080405" },
    watermark: { x: 56, y: 66 },
  };
}

// Headline: full-bleed photo, two thin divider lines, the league logo on the top
// line, a big score between the crests and scorer rows under the second line.
function layoutHeadline(ctx, data, W, H, c) {
  const font = designFont(c, "headline");
  const signature = c.font === DEFAULT_CUSTOMIZATION.font;
  const scorerFont = signature ? '"Barlow Condensed"' : font;
  const text = c.textColor;

  const lineX1 = 174;
  const lineX2 = W - 174;
  const topLineY = 936;
  const bottomLineY = 1114;
  const lineWidth = 5;
  const scoreCy = 1022;
  const crestCy = 1024;

  // League logo: centred on the top line, like the reference badge.
  let league = null;
  if (data.hasLogo) {
    const crop = leagueLogoCrop(data.logoImg);
    if (crop) {
      const scale = Math.min(68 / crop.sw, 66 / crop.sh);
      league = {
        cx: W / 2,
        cy: topLineY,
        maxW: crop.sw * scale,
        maxH: crop.sh * scale,
        crop,
      };
    }
  }
  const gap = league ? Math.max(38, league.maxW / 2 + 12) : 0;
  // Lines fade in from the outer sides and fade out again at the league logo.
  const outerFade = 128;
  const logoFade = 52;
  const bottomFade = 160;
  const lines = [
    {
      y: topLineY,
      width: lineWidth,
      segments: gap
        ? [
          { x1: lineX1, x2: W / 2 - gap, fadeIn: outerFade, fadeOut: logoFade },
          { x1: W / 2 + gap, x2: lineX2, fadeIn: logoFade, fadeOut: outerFade },
        ]
        : [{ x1: lineX1, x2: lineX2, fadeIn: outerFade, fadeOut: outerFade }],
    },
    {
      y: bottomLineY,
      width: lineWidth,
      segments: [{ x1: lineX1, x2: lineX2, fadeIn: bottomFade, fadeOut: bottomFade }],
    },
  ];

  const scoreStr = data.hasScore ? `${data.homeNum} - ${data.awayNum}` : "VS";
  const sf = fitText(ctx, scoreStr, 152, 430, 92, null, font, 800);
  const score = {
    kind: "single",
    str: scoreStr,
    size: sf.size,
    cx: W / 2,
    baseline: Math.round(scoreCy + sf.size * 0.36),
    font,
    weight: 800,
    fill: text,
    shadow: { color: "rgba(0,0,0,0.5)", blur: 26, y: 8 },
    item: { cx: W / 2, cy: scoreCy, w: sf.width, h: sf.size * 0.72 },
  };

  // Match the reference: a space after the first initial, one row for each goal
  // when a player scored more than once, and a ready minute label per row.
  const minuteLabel = (row) => {
    const mins = Array.isArray(row.minutes)
      ? row.minutes.map((m) => String(m).trim().replace(/'+$/, "")).filter(Boolean)
      : [];
    if (mins.length) return mins.map((m) => `${m}'`).join(", ");
    return String(row.time || "")
      .split(",")
      .map((part) => part.trim().replace(/'+$/, ""))
      .filter(Boolean)
      .map((part) => `${part}'`)
      .join(", ");
  };
  const displayRow = (row) => ({
    ...row,
    compact: row.compact.replace(/^([^.]+)\.(?=\S)/, "$1. "),
    timeLabel: minuteLabel(row),
  });
  const splitRows = (rows) => rows.flatMap((row) => {
    const mins = Array.isArray(row.minutes) ? row.minutes.filter(Boolean) : [];
    if ((row.kind === "goal" || row.kind === "pen") && mins.length > 1) {
      return mins.map((m) => displayRow({ ...row, minutes: [m], time: String(m) }));
    }
    return [displayRow(row)];
  });
  const homeRows = splitRows(data.homeRows);
  const awayRows = splitRows(data.awayRows);
  const rowsData = { ...data, homeRows, awayRows, rows: Math.max(homeRows.length, awayRows.length) };

  const gapWidth = (fs) => fs * 0.3;
  const barWidth = (fs) => Math.max(2, fs * 0.075);
  const measure = (fs) => {
    const fontStr = `700 ${fs}px ${scorerFont}`;
    let max = 0;
    for (const row of homeRows.concat(awayRows)) {
      const rowW = textWidth(ctx, row.compact, fontStr) + textWidth(ctx, row.timeLabel, fontStr)
        + gapWidth(fs) * 2 + barWidth(fs);
      max = Math.max(max, rowW);
    }
    return max;
  };
  const fit = fitScorerBlock(ctx, homeRows, awayRows, {
    fs: 31,
    lh: 43,
    minFs: 15,
    height: 150,
    maxW: 280,
    ratio: 0.72,
    measure,
    ellipsisFont: scorerFont,
  });
  const scorers = makeCustomScorers(rowsData, {
    variant: "headline",
    top: 1140,
    lh: fit.lh,
    fs: fit.fs,
    itemCx: W / 2,
    itemW: 700,
    extra: {
      font: scorerFont,
      color: text,
      timeColor: colorWithAlpha(text, 0.95),
      barColor: colorWithAlpha(text, 0.86),
      homeRight: 472,
      awayLeft: 612,
      gap: gapWidth(fit.fs),
      barW: barWidth(fit.fs),
      barH: fit.fs * 0.94,
    },
  });

  // The reference has no status line. A custom label, when typed, sits at the foot.
  const customLabel = String(c.label || "").trim();
  const label = customLabel
    ? singleLineLabel(ctx, customLabel, {
      cx: W / 2,
      baseline: 1312,
      start: 18,
      min: 12,
      maxW: 560,
      tracking: 2.4,
      font: scorerFont,
      fill: colorWithAlpha(text, 0.92),
    })
    : {
      text: "", lines: [], cx: W / 2, baseline: 1312, lineH: 0,
      tracking: 2.4, font: `700 18px ${scorerFont}`, fill: text, resolvedFill: true,
    };

  return {
    format: "headline",
    panel: null,
    wave: null,
    label,
    league,
    score,
    badge: {
      box: 128,
      home: { cx: 222, cy: crestCy },
      away: { cx: W - 218, cy: crestCy },
    },
    scorers,
    teams: null,
    lines,
    theme: { accent: c.accentColor },
    base: { from: "#0a1424", to: "#03060d" },
    watermark: { x: 56, y: 66 },
  };
}

export function computeCardLayout({ ctx, state, W, H, label }) {
  const format = activeFormat(state);
  const customization = getCustomization(state, format);
  FONT = fontFamilyFor(customization.font);
  const data = cardData(state, label);
  if (format === "headline") return layoutHeadline(ctx, data, W, H, customization);
  if (format === "matchday") return layoutMatchday(ctx, data, W, H, customization);
  if (format === "golazo") return layoutGolazo(ctx, data, W, H, customization);
  if (format === "glasshouse") return layoutGlasshouse(ctx, data, W, H, customization);
  if (format === "scorebar") return layoutScorebar(ctx, data, W, H, customization);
  if (format === "crestline") return layoutCrestline(ctx, data, W, H, customization);
  if (format === "fulltime" || format === "derby") {
    return layoutFullTime(ctx, data, W, H, format, customization);
  }
  return layoutClassic(ctx, data, W, H, format);
}
