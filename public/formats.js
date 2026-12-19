/* Card designs: geometry for the Classic card and the four extra formats. */

export const FORMATS = [
  { id: "classic", name: "Classic", hint: "Classic: score panel at the bottom" },
  { id: "banner", name: "Banner", hint: "Top banner: score panel at the top" },
  { id: "poster", name: "Poster", hint: "Poster: crests above the score" },
  { id: "float", name: "Float", hint: "Centre card: floating panel in the middle" },
  { id: "sidebar", name: "Sidebar", hint: "Side panel: score down the right side" },
];
const FORMAT_IDS = new Set(FORMATS.map((f) => f.id));

export function activeFormat(state) {
  if (state.premium === true && FORMAT_IDS.has(state.format)) return state.format;
  return "classic";
}

const SCORE_WEIGHT = 700;
const FONT = '"PT Sans"';
const PANEL = { x: 60, w: 960, r: 30, rowH: 140 };
const CREST_BOX = 160;
const CREST_INSET = 210;
const SCORE_MAX_W = 480;
const LEAGUE_BOX = { maxW: 96, maxH: 52 };
const POSTER = {
  homeInset: 300,
  crestBox: 150,
  crestCy: 146,
  labelBase: 24,
  leagueCy: 62,
  scoreBase: 352,
  numStart: 136,
  numMaxW: 230,
  numMin: 76,
  vsStart: 112,
  scorersGapTop: 40,
  padBottom: 30,
};
const SIDE = {
  labelBase: 40,
  labelTracking: 5,
  labelFont: `700 20px ${FONT}`,
  leagueCy: 72,
  leagueBox: { maxW: 96, maxH: 48 },
  crestBox: 150,
  homeCrestCy: 185,
  awayCrestCy: 697,
  numStart: 132,
  numMaxW: 360,
  numMin: 64,
  homeBase: 400,
  dashY: 438,
  awayBase: 577,
  vsMid: 441,
  vsStart: 112,
  scorersTop: 806,
  scorersMaxH: 408,
};

const FRAME_GEO = (W) => ({
  mid: W / 2,
  iconGap: 38,
  leftLimit: 88,
  rightLimit: W - 88,
  minFs: 13,
});

const SIDE_GEO = (frame) => ({
  mid: frame.mid,
  iconGap: 26,
  leftLimit: frame.x + 18,
  rightLimit: frame.x + frame.w - 18,
  minFs: 10,
});

function sideFrame(W, H) {
  const x = W - 580;
  const mid = W - 320;
  const w = 520;
  return {
    x,
    y: 48,
    w,
    h: H - 96,
    r: 34,
    mid,
  };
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

function cardData(state, label) {
  const m = state.match;
  const hasScore = m ? m.homeScore != null && m.awayScore != null : true;
  const homeRows = scorersShown(state) ? scorerRows(state.scorers.home) : [];
  const awayRows = scorersShown(state) ? scorerRows(state.scorers.away) : [];
  return {
    label,
    hasScore,
    hasLogo: Boolean(state.leagueLogo && state.leagueLogo.naturalWidth),
    homeNum: hasScore ? (m ? String(m.homeScore) : "0") : null,
    awayNum: hasScore ? (m ? String(m.awayScore) : "0") : null,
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

function labelBlock(text, cx, baseline, tracking = 7, font = `700 22px ${FONT}`) {
  return { text, cx, baseline, tracking, font };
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

// Classic, Banner and Float share the same panel content; only the panel
// position, corners, padding and label/logo/watermark spot change.
function frameLayout(ctx, id, data, W, H, opts) {
  const geo = FRAME_GEO(W);
  const padTop = opts.padTop(data.hasLogo);
  const { padBottom, gap, corners, panelY, labelBase, leaguePos, leagueBox, watermark } = opts;
  const metrics = scorerMetrics(ctx, data.homeRows, data.awayRows, data.rows, geo, 0);
  const rowH = data.rows ? gap + data.rows * metrics.lh : 0;
  const panelH = padTop + PANEL.rowH + rowH + padBottom;
  const panel = { x: PANEL.x, y: panelY(panelH), w: PANEL.w, h: panelH, r: PANEL.r, corners };
  const lblBase = labelBase(panel, data.hasLogo);
  const rowCy = panel.y + padTop + PANEL.rowH / 2;
  const scoreStr = data.hasScore ? `${data.homeNum} - ${data.awayNum}` : "VS";
  const league = data.hasLogo
    ? { cx: W / 2, cy: leaguePos(panel), maxW: leagueBox.maxW, maxH: leagueBox.maxH }
    : null;
  return {
    format: id,
    panel,
    label: labelBlock(data.label, W / 2, lblBase),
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
    watermark,
  };
}

function layoutClassic(ctx, data, W, H) {
  return frameLayout(ctx, "classic", data, W, H, {
    panelY: (h) => H - h,
    corners: "top",
    padTop: (hasLogo) => (hasLogo ? 94 : 46),
    padBottom: 28,
    gap: 30,
    labelBase: (panel) => panel.y + 24,
    leaguePos: (panel) => panel.y + 62,
    leagueBox: LEAGUE_BOX,
    watermark: { x: 56, y: 66 },
  });
}

function layoutBanner(ctx, data, W, H) {
  return frameLayout(ctx, "banner", data, W, H, {
    panelY: () => 0,
    corners: "bottom",
    padTop: (hasLogo) => (hasLogo ? 110 : 62),
    padBottom: 28,
    gap: 30,
    labelBase: (panel) => panel.y + 40,
    leaguePos: (panel) => panel.y + 78,
    leagueBox: LEAGUE_BOX,
    watermark: { x: 56, y: H - 36 },
  });
}

function layoutFloat(ctx, data, W, H) {
  return frameLayout(ctx, "float", data, W, H, {
    panelY: (h) => Math.round((H - h) / 2),
    corners: "all",
    padTop: () => 48,
    padBottom: 38,
    gap: 30,
    labelBase: (panel, hasLogo) => panel.y - (hasLogo ? 76 : 26),
    leaguePos: (panel) => panel.y - 38,
    leagueBox: { maxW: LEAGUE_BOX.maxW, maxH: 44 },
    watermark: { x: 56, y: 66 },
  });
}

function layoutPoster(ctx, data, W, H) {
  const geo = FRAME_GEO(W);
  const metrics = scorerMetrics(ctx, data.homeRows, data.awayRows, data.rows, geo, 0);
  const lh = metrics.lh;
  const homeCx = POSTER.homeInset;
  const awayCx = W - POSTER.homeInset;
  const panelH = data.rows
    ? POSTER.scoreBase + POSTER.scorersGapTop + data.rows * lh + POSTER.padBottom
    : POSTER.scoreBase + 34;
  const panel = { x: PANEL.x, y: H - panelH, w: PANEL.w, h: panelH, r: PANEL.r, corners: "top" };
  const base = panel.y + POSTER.scoreBase;
  let score;
  if (data.hasScore) {
    const hf = fitText(ctx, data.homeNum, POSTER.numStart, POSTER.numMaxW, POSTER.numMin);
    const af = fitText(ctx, data.awayNum, POSTER.numStart, POSTER.numMaxW, POSTER.numMin);
    const left = homeCx - hf.width / 2;
    const right = awayCx + af.width / 2;
    score = {
      kind: "split",
      home: { str: data.homeNum, cx: homeCx, baseline: base, size: hf.size },
      away: { str: data.awayNum, cx: awayCx, baseline: base, size: af.size },
      dash: { x: W / 2, y: base - 49, w: 58, h: 12 },
      vs: null,
      item: { cx: W / 2, cy: base - 49, w: Math.max(160, right - left), h: 100 },
    };
  } else {
    const vf = fitScore(ctx, "VS", POSTER.vsStart, 400, 72);
    score = {
      kind: "split",
      home: null,
      away: null,
      dash: null,
      vs: { str: "VS", cx: W / 2, baseline: base, size: vf.size },
      item: { cx: W / 2, cy: base - vf.size * 0.36, w: vf.width, h: vf.size * 0.72 },
    };
  }
  return {
    format: "poster",
    panel,
    label: labelBlock(data.label, W / 2, panel.y + POSTER.labelBase),
    league: data.hasLogo
      ? { cx: W / 2, cy: panel.y + POSTER.leagueCy, maxW: LEAGUE_BOX.maxW, maxH: LEAGUE_BOX.maxH }
      : null,
    score,
    badge: {
      box: POSTER.crestBox,
      home: { cx: homeCx, cy: panel.y + POSTER.crestCy },
      away: { cx: awayCx, cy: panel.y + POSTER.crestCy },
    },
    scorers: makeScorers(ctx, data, {
      top: panel.y + POSTER.scoreBase + POSTER.scorersGapTop,
      geo,
      maxH: 0,
      itemCx: W / 2,
      itemW: W - 280,
    }),
    watermark: { x: 56, y: 66 },
  };
}

function layoutSidebar(ctx, data, W, H) {
  const frame = sideFrame(W, H);
  const geo = SIDE_GEO(frame);
  const mid = frame.mid;
  const panel = { x: frame.x, y: frame.y, w: frame.w, h: frame.h, r: frame.r, corners: "all" };
  let score;
  if (data.hasScore) {
    const hf = fitText(ctx, data.homeNum, SIDE.numStart, SIDE.numMaxW, SIDE.numMin);
    const af = fitText(ctx, data.awayNum, SIDE.numStart, SIDE.numMaxW, SIDE.numMin);
    score = {
      kind: "split",
      home: { str: data.homeNum, cx: mid, baseline: panel.y + SIDE.homeBase, size: hf.size },
      away: { str: data.awayNum, cx: mid, baseline: panel.y + SIDE.awayBase, size: af.size },
      dash: { x: mid, y: panel.y + SIDE.dashY, w: 54, h: 11 },
      vs: null,
      item: { cx: mid, cy: panel.y + SIDE.vsMid, w: Math.max(140, hf.width, af.width), h: 280 },
    };
  } else {
    const vf = fitScore(ctx, "VS", SIDE.vsStart, 400, 72);
    score = {
      kind: "split",
      home: null,
      away: null,
      dash: null,
      vs: { str: "VS", cx: mid, baseline: panel.y + SIDE.vsMid + vf.size * 0.35, size: vf.size },
      item: { cx: mid, cy: panel.y + SIDE.vsMid, w: vf.width, h: vf.size * 0.72 },
    };
  }
  return {
    format: "sidebar",
    panel,
    label: labelBlock(data.label, mid, panel.y + SIDE.labelBase, SIDE.labelTracking, SIDE.labelFont),
    league: data.hasLogo
      ? { cx: mid, cy: panel.y + SIDE.leagueCy, maxW: SIDE.leagueBox.maxW, maxH: SIDE.leagueBox.maxH }
      : null,
    score,
    badge: {
      box: SIDE.crestBox,
      home: { cx: mid, cy: panel.y + SIDE.homeCrestCy },
      away: { cx: mid, cy: panel.y + SIDE.awayCrestCy },
    },
    scorers: makeScorers(ctx, data, {
      top: panel.y + SIDE.scorersTop,
      geo,
      maxH: SIDE.scorersMaxH,
      itemCx: mid,
      itemW: 440,
    }),
    watermark: { x: 56, y: 66 },
  };
}

export function computeCardLayout({ ctx, state, W, H, label }) {
  const data = cardData(state, label);
  switch (activeFormat(state)) {
    case "banner":
      return layoutBanner(ctx, data, W, H);
    case "poster":
      return layoutPoster(ctx, data, W, H);
    case "float":
      return layoutFloat(ctx, data, W, H);
    case "sidebar":
      return layoutSidebar(ctx, data, W, H);
    default:
      return layoutClassic(ctx, data, W, H);
  }
}
