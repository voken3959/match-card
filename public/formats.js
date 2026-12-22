/* Card designs: geometry and appearance variants for match cards. */
import { getCustomization, fontFamilyFor } from "./customization.js";

export const FORMATS = [
  { id: "classic", name: "Classic", hint: "Classic: score panel at the bottom", premium: false },
  { id: "scoreline", name: "Scoreline", hint: "Scoreline: a clean, simple lower-third", premium: false },
  { id: "touchline", name: "Touchline", hint: "Touchline: a minimal field-marked score panel", premium: false },
  { id: "fulltime", name: "Full Time", hint: "Full Time: big score over a purple wave", premium: true },
  { id: "split", name: "Split Score", hint: "Split Score: home and away colours frame the score", premium: true },
  { id: "pitchside", name: "Pitchside", hint: "Pitchside: a field-inspired green finish", premium: true },
  { id: "spotlight", name: "Spotlight", hint: "Spotlight: a warm glow behind the final score", premium: true },
  { id: "derby", name: "Derby", hint: "Derby: a dramatic two-colour rivalry wave", premium: true },
  { id: "floodlights", name: "Floodlights", hint: "Floodlights: stadium glows over a night finish", premium: true },
  { id: "champions", name: "Champions", hint: "Champions: an elegant gold-trim finish", premium: true },
];
const FORMAT_IDS = new Set(FORMATS.map((f) => f.id));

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
function scorerRows(list) {
  const rows = [];
  for (const s of list || []) {
    if (!s || !s.name) continue;
    const base = shortName(s.name);
    if (!base) continue;
    const name = s.suffix ? `${base} (${s.suffix})` : base;
    const mins = (Array.isArray(s.minutes) ? s.minutes : []).filter(Boolean);
    rows.push({ name, minutes: mins, time: mins.join(", "), kind: scorerKind(s) });
  }
  return rows;
}

function scorersShown(state) {
  if (!state.match || !state.showScorers || !state.scorers) return false;
  const home = state.scorers.home || [];
  const away = state.scorers.away || [];
  return home.length > 0 || away.length > 0;
}

function fitText(ctx, str, start, maxW, min, clamp) {
  let size = start;
  ctx.font = `${SCORE_WEIGHT} ${size}px ${FONT}`;
  while (size > min && ctx.measureText(str).width > maxW) {
    size -= 4;
    ctx.font = `${SCORE_WEIGHT} ${size}px ${FONT}`;
  }
  if (clamp) size = Math.min(size, clamp);
  ctx.font = `${SCORE_WEIGHT} ${size}px ${FONT}`;
  return { size, width: ctx.measureText(str).width };
}

function fitScore(ctx, str, start = 168, maxW = SCORE_MAX_W, min = 96) {
  return fitText(ctx, str, start, maxW, min, str === "VS" ? 150 : null);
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

function fitPair(ctx, a, b, start, maxW, min) {
  let size = start;
  const fits = (s) => {
    ctx.font = `${SCORE_WEIGHT} ${s}px ${FONT}`;
    return ctx.measureText(a).width <= maxW && ctx.measureText(b).width <= maxW;
  };
  while (size > min && !fits(size)) size -= 4;
  ctx.font = `${SCORE_WEIGHT} ${size}px ${FONT}`;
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

export function computeCardLayout({ ctx, state, W, H, label }) {
  FONT = fontFamilyFor(getCustomization(state).font);
  const data = cardData(state, label);
  const format = activeFormat(state);
  if (["fulltime", "pitchside", "spotlight", "derby", "floodlights", "champions"].includes(format)) {
    return layoutFullTime(ctx, data, W, H, format);
  }
  const layout = layoutClassic(ctx, data, W, H, format);
  if (format === "scoreline") {
    layout.panel = { ...layout.panel, x: 28, w: W - 56, r: 26 };
  } else if (format === "touchline") {
    layout.panel = { ...layout.panel, x: 76, w: W - 152, r: 20 };
  }
  return layout;
}
