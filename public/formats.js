/* Match designs: geometry and appearance variants for score graphics. */
import { DEFAULT_CUSTOMIZATION, colorWithAlpha, getCustomization, fontFamilyFor } from "./customization.js";

export const FORMATS = [
  { id: "classic", name: "Classic", hint: "Classic: score panel at the bottom", premium: false },
  { id: "fulltime", name: "Full Time", hint: "Full Time: big score over a purple wave", premium: true },
  { id: "split", name: "Split Score", hint: "Split Score: home and away colours frame the score", premium: true },
  { id: "pitchside", name: "Pitchside", hint: "Pitchside: a field-inspired green finish", premium: true },
  { id: "spotlight", name: "Spotlight", hint: "Spotlight: a warm glow behind the final score", premium: true },
  { id: "derby", name: "Derby", hint: "Derby: a dramatic two-colour rivalry wave", premium: true },
  { id: "matchday", name: "Matchday", hint: "Matchday: bold score between framed crests on a red glow", premium: true },
  { id: "golazo", name: "Golazo", hint: "Golazo: blue broadcast panel with a split score and key times", premium: true },
  { id: "glasshouse", name: "Glasshouse", hint: "Glasshouse: frosted glass panel with team names and tidy scorer rows", premium: true },
  { id: "scorebar", name: "Scorebar", hint: "Scorebar: slim score bar with lime numerals and clean scorer lines", premium: true },
  { id: "crestline", name: "Crestline", hint: "Crestline: outlined crest boxes, a big score and classic serif scorers", premium: true },
];
const FORMAT_IDS = new Set(FORMATS.map((f) => f.id));

// These designs have their own display face. The Type settings can still switch
// them to Space Grotesk when the user wants a different voice.
const SIGNATURE_FONTS = Object.freeze({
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

// The five reference designs show the club's normal full-colour crest by default.
export function usesClubCrest(format) {
  return NEW_FORMATS.has(format);
}

function designFont(c, format) {
  const signature = SIGNATURE_FONTS[format];
  if (signature && c.font === DEFAULT_CUSTOMIZATION.font) return signature;
  return fontFamilyFor(c.font);
}

function customOr(c, key, fallback) {
  return c[key] !== DEFAULT_CUSTOMIZATION[key] ? c[key] : fallback;
}

function luminance(hex) {
  const raw = String(hex || "").replace("#", "");
  if (raw.length !== 6) return 0;
  const r = Number.parseInt(raw.slice(0, 2), 16) / 255;
  const g = Number.parseInt(raw.slice(2, 4), 16) / 255;
  const b = Number.parseInt(raw.slice(4, 6), 16) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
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

function cardData(state, label) {
  const m = state.match;
  const customization = getCustomization(state);
  const hasScore = m ? m.homeScore != null && m.awayScore != null : true;
  const homeRows = scorersShown(state) ? scorerRows(state.scorers.home) : [];
  const awayRows = scorersShown(state) ? scorerRows(state.scorers.away) : [];
  return {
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

function labelBlock(text, cx, baseline) {
  return { text, cx, baseline, tracking: 7, font: `700 22px ${FONT}` };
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
    label: labelBlock(data.label, W / 2, panel.y + 40),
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
  return { size, width: m.width, font: m.font };
}

function fitPair(ctx, a, b, start, maxW, min, font = FONT, weight = SCORE_WEIGHT) {
  let size = start;
  const fits = (s) => {
    ctx.font = `${weight} ${s}px ${font}`;
    return ctx.measureText(a).width <= maxW && ctx.measureText(b).width <= maxW;
  };
  while (size > min && !fits(size)) size -= 4;
  ctx.font = `${weight} ${size}px ${font}`;
  return { size, a: ctx.measureText(a).width, b: ctx.measureText(b).width };
}

function layoutFullTime(ctx, data, W, H, format = "fulltime") {
  const geo = FRAME_GEO(W);
  // Status text, stacked in two lines between the score numbers.
  const lines = splitLabel(data.label);
  const lf = fitLines(ctx, lines, FULLTIME.labelStart, FULLTIME.labelMin, FULLTIME.labelMaxW, FULLTIME.labelTracking);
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
        home: "rgba(24, 20, 38, 0.62)",
        away: "rgba(82, 70, 166, 0.56)",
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

// 1. Matchday: bold score between framed crest boxes on a red glow.
function layoutMatchday(ctx, data, W, H, c) {
  const font = designFont(c, "matchday");
  const accent = customOr(c, "accentColor", "#dc2028");
  const text = customOr(c, "textColor", "#ffffff");
  const panel = customOr(c, "panelColor", "#0d0d0f");
  const tileFill = c.panelColor !== DEFAULT_CUSTOMIZATION.panelColor
    ? colorWithAlpha(c.panelColor, 0.94)
    : "rgba(13, 13, 15, 0.94)";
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
        border: "rgba(255,255,255,0.06)",
        borderWidth: 1.5,
      },
    },
    scorers,
    teams: null,
    theme: { font, accent, text, panel, panelOpacity: c.panelOpacity },
    base: { from: "#2b080b", to: "#0a0405" },
    watermark: { x: 56, y: 66 },
  };
}

// 2. Golazo: blue broadcast lower third, status pill, split score and key times.
function layoutGolazo(ctx, data, W, H, c) {
  const font = designFont(c, "golazo");
  const text = customOr(c, "textColor", "#ffffff");
  const accentCustom = c.accentColor !== DEFAULT_CUSTOMIZATION.accentColor;
  const highlight = accentCustom ? c.accentColor : "#ffd447";
  const pillAccent = accentCustom ? c.accentColor : "#1f7dff";
  const tileCy = 1068;

  const labelText = data.label.replace(/^FULL\s+TIME$/i, "FULL–TIME");
  let labelSize = 30;
  const measureLabel = (s) => trackedWidth(ctx, labelText, 1.6, `700 ${s}px ${font}`);
  while (labelSize > 18 && measureLabel(labelSize) > 420) labelSize -= 1;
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
    fill: "#ffffff",
    resolvedFill: true,
    pill: {
      w: labelW + 68,
      h: pillH,
      r: pillH / 2,
      cy: pillCy,
      fill: pillAccent,
      stroke: "rgba(255,255,255,0.22)",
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
      divider: { x: W / 2, y1: 1026, y2: 1152, width: 3, color: "rgba(255,255,255,0.86)" },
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
          fill: "rgba(8, 22, 58, 0.64)",
          stroke: "rgba(255,255,255,0.30)",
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
      box: 158,
      home: { cx: 214, cy: tileCy },
      away: { cx: W - 214, cy: tileCy },
      tiles: {
        style: "golazo",
        w: 200,
        h: 186,
        r: 8,
        home: { from: "#ff4b4d", to: "#a30d1b", stroke: "rgba(255,255,255,0.28)" },
        away: { from: "#ffffff", to: "#d9dde7", stroke: "rgba(255,255,255,0.75)" },
      },
    },
    scorers,
    teams: null,
    theme: {
      font,
      text,
      highlight,
      pillAccent,
      panel: customOr(c, "panelColor", "#1449b8"),
      panelOpacity: c.panelOpacity,
      panelCustom: c.panelColor !== DEFAULT_CUSTOMIZATION.panelColor,
    },
    base: { from: "#072a6b", to: "#03102e" },
    watermark: { x: 56, y: 66 },
  };
}

// 3. Glasshouse: frosted glass panel, crests with team names, gold status and
// tidy scorer rows on the light lower glass.
function layoutGlasshouse(ctx, data, W, H, c) {
  const font = designFont(c, "glasshouse");
  const accent = customOr(c, "accentColor", "#e7b64d");
  const text = customOr(c, "textColor", "#ffffff");
  const panelCustom = c.panelColor !== DEFAULT_CUSTOMIZATION.panelColor;
  const ink = panelCustom && luminance(c.panelColor) < 0.45 ? "#ffffff" : "#241a20";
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
    home: { text: homeName, dy: 84, tracking: 1.2, font: nameFont, fill: text },
    away: { text: awayName, dy: 84, tracking: 1.2, font: nameFont, fill: text },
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
    fill: text,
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
      timeColor: ink === "#ffffff" ? "rgba(255,255,255,0.76)" : "#6f5c63",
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
          fill: "rgba(22, 12, 18, 0.46)",
          stroke: "rgba(255,255,255,0.55)",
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
      text,
      ink,
      panel: panelCustom ? c.panelColor : null,
      panelOpacity: c.panelOpacity,
      panelCustom,
    },
    base: { from: "#22101a", to: "#0c070c" },
    watermark: { x: 56, y: 66 },
  };
}

// 4. Scorebar: slim dark score bar with lime numerals, then clean scorer lines
// around a centred league mark.
function layoutScorebar(ctx, data, W, H, c) {
  const font = designFont(c, "scorebar");
  const accent = customOr(c, "accentColor", "#d7f235");
  const text = customOr(c, "textColor", "#ffffff");
  const panel = customOr(c, "panelColor", "#16161a");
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
    theme: { font, accent, text, panel, panelOpacity: c.panelOpacity },
    base: { from: "#141719", to: "#070809" },
    watermark: { x: 56, y: 66 },
  };
}

// 5. Crestline: outlined crest boxes, a big score around the league mark and
// classic serif scorer columns.
function layoutCrestline(ctx, data, W, H, c) {
  const font = designFont(c, "crestline");
  const serifFont = c.font === DEFAULT_CUSTOMIZATION.font ? SERIF_FONT : font;
  const accent = customOr(c, "accentColor", "#d92f2a");
  const text = customOr(c, "textColor", "#ffffff");
  const panel = customOr(c, "panelColor", "#0c0608");
  const tileCy = 982;
  const tileFill = c.panelColor !== DEFAULT_CUSTOMIZATION.panelColor
    ? colorWithAlpha(c.panelColor, Math.max(0.35, Math.min(0.85, c.panelOpacity + 0.1)))
    : "rgba(12, 8, 10, 0.42)";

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
    theme: { font, accent, text, panel, panelOpacity: c.panelOpacity },
    base: { from: "#1c0a0e", to: "#080405" },
    watermark: { x: 56, y: 66 },
  };
}

export function computeCardLayout({ ctx, state, W, H, label }) {
  const customization = getCustomization(state);
  FONT = fontFamilyFor(customization.font);
  const data = cardData(state, label);
  const format = activeFormat(state);
  if (format === "matchday") return layoutMatchday(ctx, data, W, H, customization);
  if (format === "golazo") return layoutGolazo(ctx, data, W, H, customization);
  if (format === "glasshouse") return layoutGlasshouse(ctx, data, W, H, customization);
  if (format === "scorebar") return layoutScorebar(ctx, data, W, H, customization);
  if (format === "crestline") return layoutCrestline(ctx, data, W, H, customization);
  if (["fulltime", "pitchside", "spotlight", "derby"].includes(format)) {
    return layoutFullTime(ctx, data, W, H, format);
  }
  return layoutClassic(ctx, data, W, H, format);
}
