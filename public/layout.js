/* Premium layout editor: positions and sizes for each part of the card. */

export const LAYOUT_ORDER = ["home", "away", "label", "score", "scorers"];

const LAYOUT_NAMES = {
  home: "Home badge",
  away: "Away badge",
  label: "Status text",
  score: "Score",
  scorers: "Goal scorers",
};
const LAYOUT_PAD = {
  home: [10, 10],
  away: [10, 10],
  label: [28, 24],
  score: [14, 10],
  scorers: [8, 8],
};
const LAYOUT_MIN_SCALE = 0.4;
const LAYOUT_MAX_SCALE = 3.5;
const LAYOUT_EDGE = 18;

function crestDrawSize(img, box) {
  if (!img || !img.naturalWidth) return { w: box, h: box };
  const r = Math.min(box / img.naturalWidth, box / img.naturalHeight);
  return { w: img.naturalWidth * r, h: img.naturalHeight * r };
}

function measureTracked(ctx, text, tracking, font) {
  if (!text) return 0;
  ctx.save();
  ctx.font = font;
  const chars = [...text];
  let total = 0;
  for (const ch of chars) total += ctx.measureText(ch).width;
  ctx.restore();
  return total + tracking * Math.max(0, chars.length - 1);
}

// One part: base bounds come from the normal card. A custom position is a centre
// point (0..1) and a scale. The box always stays inside the card.
function makeLayoutItem(state, W, H, id, baseCx, baseCy, baseW, baseH, customAllowed, visible = true) {
  const [padX, padY] = LAYOUT_PAD[id];
  const availW = W - 2 * LAYOUT_EDGE - 2 * padX;
  const availH = H - 2 * LAYOUT_EDGE - 2 * padY;
  const cap = Math.min(LAYOUT_MAX_SCALE, availW / Math.max(1, baseW), availH / Math.max(1, baseH));
  const maxS = Math.max(1, cap);
  const minS = Math.min(LAYOUT_MIN_SCALE, maxS);
  const raw = customAllowed ? state.layout?.[id] : null;
  const custom = Boolean(raw && Number.isFinite(raw.x) && Number.isFinite(raw.y) && Number.isFinite(raw.s));
  const s = custom ? Math.max(minS, Math.min(maxS, raw.s)) : 1;
  let cx = custom ? raw.x * W : baseCx;
  let cy = custom ? raw.y * H : baseCy;
  const boxW = baseW * s + padX * 2;
  const boxH = baseH * s + padY * 2;
  const minX = boxW / 2 + LAYOUT_EDGE;
  const maxX = W - boxW / 2 - LAYOUT_EDGE;
  const minY = boxH / 2 + LAYOUT_EDGE;
  const maxY = H - boxH / 2 - LAYOUT_EDGE;
  cx = minX <= maxX ? Math.min(maxX, Math.max(minX, cx)) : W / 2;
  cy = minY <= maxY ? Math.min(maxY, Math.max(minY, cy)) : H / 2;
  return {
    id,
    name: LAYOUT_NAMES[id],
    visible,
    custom,
    cx,
    cy,
    baseCx,
    baseCy,
    s,
    minS,
    maxS,
    boxW,
    boxH,
    minX,
    maxX,
    minY,
    maxY,
  };
}

export function buildLayoutItems({ state, W, H, ctx, layout, home, away }) {
  const on = state.premium === true;
  const hs = crestDrawSize(home, layout.badge.box);
  const as = crestDrawSize(away, layout.badge.box);
  const lbl = layout.label;
  const labelCy = lbl.baseline - 8;
  const labelW = Math.max(40, measureTracked(ctx, lbl.text, lbl.tracking, lbl.font));
  const sc = layout.scorers;
  const scRows = sc ? Math.max(1, sc.rows || Math.max(sc.home?.length || 0, sc.away?.length || 0)) : 1;
  const scH = sc ? scRows * sc.lh : 44;
  const scCy = sc ? sc.top + scH / 2 : layout.score.item.cy;
  const scCx = sc ? sc.item.cx : W / 2;
  const scW = sc ? sc.item.w : W - 280;
  const sItem = layout.score.item;
  return {
    home: makeLayoutItem(state, W, H, "home", layout.badge.home.cx, layout.badge.home.cy, hs.w, hs.h, on),
    away: makeLayoutItem(state, W, H, "away", layout.badge.away.cx, layout.badge.away.cy, as.w, as.h, on),
    label: makeLayoutItem(state, W, H, "label", lbl.cx, labelCy, labelW, 22, on),
    score: makeLayoutItem(state, W, H, "score", sItem.cx, sItem.cy, sItem.w, sItem.h, on),
    scorers: makeLayoutItem(state, W, H, "scorers", scCx, scCy, scW, scH, on, Boolean(sc)),
  };
}
