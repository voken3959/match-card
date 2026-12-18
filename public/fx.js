/* Small visual effects: a light sweep on the card and paper confetti on success. */
const COLORS = ["#d2572a", "#e3b257", "#1f4737", "#c98f5a", "#fff8ea"];

function reduced() {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function burst(x, y, count) {
  if (reduced()) return;
  for (let i = 0; i < count; i++) {
    const piece = document.createElement("i");
    piece.className = "fx-confetti" + (i % 3 === 0 ? " round" : "");
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
    const spread = 70 + Math.random() * 120;
    const dx = Math.cos(angle) * spread;
    const dy = Math.sin(angle) * spread * 0.75 + 60 + Math.random() * 70;
    piece.style.left = x + "px";
    piece.style.top = y + "px";
    piece.style.background = COLORS[i % COLORS.length];
    piece.style.setProperty("--dx", dx.toFixed(1) + "px");
    piece.style.setProperty("--dy", dy.toFixed(1) + "px");
    piece.style.setProperty("--rot", Math.round((Math.random() - 0.5) * 620) + "deg");
    piece.style.setProperty("--delay", (Math.random() * 0.06).toFixed(2) + "s");
    document.body.append(piece);
    piece.addEventListener("animationend", () => piece.remove(), { once: true });
    setTimeout(() => piece.remove(), 2200);
  }
}

export function cardMade() {
  const wrap = document.querySelector(".canvas-wrap");
  if (!wrap) return;
  wrap.classList.remove("is-fresh");
  void wrap.offsetWidth;
  wrap.classList.add("is-fresh");
  window.setTimeout(() => wrap.classList.remove("is-fresh"), 1100);
  const r = wrap.getBoundingClientRect();
  if (r.bottom > 0 && r.top < window.innerHeight) {
    burst(r.left + r.width / 2, r.top + Math.min(r.height * 0.3, 200), 18);
  }
}

export function cardDownloaded() {
  const btn = document.getElementById("download");
  if (!btn) return;
  const r = btn.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, 16);
}
