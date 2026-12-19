/* Match card scorer icons: goal, own goal, penalty goal, penalty miss, red card.
   All icons use one flat, crisp vector style and fit in a ~2.6r x 2.1r box. */

export const EVENT_KINDS = ["goal", "og", "pen", "penmiss", "red"];

const WHITE = "#ffffff";
const FRAME_WHITE = "#f6f2e8";
const RED = "#e0443a";
const DARK_WHITE = "#101613";
const DARK_RED = "#240705";

// Football: filled ball, dark pentagon and short spokes. Fewer spokes on small balls
// so the pattern stays readable inside the penalty goal frame.
function drawFootball(ctx, cx, cy, rad, fill, pattern) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();

  const inner = rad * 0.4;
  const outer = rad * 0.86;
  const pts = [];
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    pts.push({ x: cx + Math.cos(a) * inner, y: cy + Math.sin(a) * inner, a, i });
  }

  ctx.fillStyle = pattern;
  ctx.strokeStyle = pattern;
  ctx.lineWidth = Math.max(1, rad * 0.17);
  ctx.lineCap = "round";

  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();

  const spokes = rad >= 7 ? [0, 1, 2, 3, 4] : [0, 2, 4];
  for (const idx of spokes) {
    const p = pts[idx];
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(cx + Math.cos(p.a) * outer, cy + Math.sin(p.a) * outer);
    ctx.stroke();
  }
  ctx.restore();
}

// Goal frame (two posts and a crossbar) drawn as one rounded stroke.
function drawGoalFrame(ctx, cx, cy, r, color) {
  const halfW = r * 1.35;
  const top = cy - r * 0.72;
  const bottom = cy + r * 0.78;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.7, r * 0.19);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - halfW, bottom);
  ctx.lineTo(cx - halfW, top);
  ctx.lineTo(cx + halfW, top);
  ctx.lineTo(cx + halfW, bottom);
  ctx.stroke();
  ctx.restore();
}

export function drawEventIcon(ctx, kind, cx, cy, r) {
  if (!ctx || !(r > 0)) return;
  ctx.save();
  switch (kind) {
    case "og":
      drawFootball(ctx, cx, cy, r, RED, DARK_RED);
      break;
    case "pen": {
      drawGoalFrame(ctx, cx, cy, r, FRAME_WHITE);
      const br = r * 0.42;
      drawFootball(ctx, cx, cy + r * 0.26, br, WHITE, DARK_WHITE);
      break;
    }
    case "penmiss": {
      drawGoalFrame(ctx, cx, cy, r, RED);
      ctx.strokeStyle = RED;
      ctx.lineWidth = Math.max(1.8, r * 0.22);
      ctx.lineCap = "round";
      const dx = r * 0.5;
      const top = cy - r * 0.26;
      const bottom = cy + r * 0.36;
      ctx.beginPath();
      ctx.moveTo(cx - dx, top);
      ctx.lineTo(cx + dx, bottom);
      ctx.moveTo(cx + dx, top);
      ctx.lineTo(cx - dx, bottom);
      ctx.stroke();
      break;
    }
    case "red": {
      const w = r * 1.15;
      const h = r * 1.65;
      const x = cx - w / 2;
      const y = cy - h / 2;
      const rad = Math.min(w, h) * 0.14;
      ctx.beginPath();
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + w - rad, y);
      ctx.arcTo(x + w, y, x + w, y + rad, rad);
      ctx.lineTo(x + w, y + h - rad);
      ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
      ctx.lineTo(x + rad, y + h);
      ctx.arcTo(x, y + h, x, y + h - rad, rad);
      ctx.lineTo(x, y + rad);
      ctx.arcTo(x, y, x + rad, y, rad);
      ctx.closePath();
      ctx.fillStyle = RED;
      ctx.fill();
      ctx.strokeStyle = DARK_RED;
      ctx.lineWidth = Math.max(1, r * 0.12);
      ctx.stroke();
      break;
    }
    case "goal":
    default:
      drawFootball(ctx, cx, cy, r, WHITE, DARK_WHITE);
      break;
  }
  ctx.restore();
}
