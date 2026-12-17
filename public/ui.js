import {
  canvas,
  els,
  state,
  THEMES,
  FONTS_READY,
  drawTheme,
  loadImageSafe,
  fmtDateTime,
  shortDate,
  crestAltDiffers,
  render,
  renderTo,
} from "./app.js";
import { initAuth } from "./auth-ui.js";

state.premium = false;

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
  state.zoom = 1;
  els.zoom.value = "100";
  if (bg.type === "photo") {
    if (bg.id === "upload" && state.upload?.enhanced) {
      state.bgImg = state.upload.enhanced;
    } else {
      state.bgImg = await loadImageSafe(bg.src);
      if (!state.bgImg) setStatus("error", "That photo could not be loaded. Try another file.");
    }
  } else {
    state.bgImg = null;
  }
  els.photoCtl.hidden = state.bg.type !== "photo";
  renderBgGrid();
  render();
}

const UPLOAD_LONG = 3840;
const UPLOAD_MAX_AREA = 12000000;

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function smoothDraw(g, src, sw, sh, dw, dh) {
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, sw, sh, 0, 0, dw, dh);
}

// One unsharp pass on the brightness channel: blur it, then add back the difference.
function sharpenPass(px, tw, th, rad, amount, thresh) {
  const n = tw * th;
  const div = rad * 2 + 1;
  const lumaH = new Float32Array(n);
  const row = new Float32Array(tw);
  for (let y = 0; y < th; y++) {
    const off = y * tw;
    for (let x = 0; x < tw; x++) {
      const i = (off + x) * 4;
      row[x] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    }
    let sum = 0;
    for (let x = -rad; x <= rad; x++) sum += row[x < 0 ? 0 : x >= tw ? tw - 1 : x];
    for (let x = 0; x < tw; x++) {
      lumaH[off + x] = sum / div;
      const a = x - rad < 0 ? 0 : x - rad;
      const b = x + rad + 1 >= tw ? tw - 1 : x + rad + 1;
      sum += row[b] - row[a];
    }
  }
  const col = new Float32Array(tw);
  for (let k = -rad; k <= rad; k++) {
    const yy = k < 0 ? 0 : k >= th ? th - 1 : k;
    const off = yy * tw;
    for (let x = 0; x < tw; x++) col[x] += lumaH[off + x];
  }
  for (let y = 0; y < th; y++) {
    const off = y * tw;
    for (let x = 0; x < tw; x++) {
      const i = (off + x) * 4;
      const orig = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const blur = col[x] / div;
      let d = orig - blur;
      if (d > thresh) d -= thresh;
      else if (d < -thresh) d += thresh;
      else d = 0;
      if (d !== 0 && orig > 1) {
        const sc = Math.min(1.45, Math.max(0.65, 1 + (amount * d) / orig));
        px[i] = px[i] * sc;
        px[i + 1] = px[i + 1] * sc;
        px[i + 2] = px[i + 2] * sc;
      }
    }
    const yOut = Math.max(0, y - rad);
    const yIn = Math.min(th - 1, y + rad + 1);
    const oo = yOut * tw;
    const ii = yIn * tw;
    for (let x = 0; x < tw; x++) col[x] += lumaH[ii + x] - lumaH[oo + x];
  }
}

// Upgrade an uploaded photo to 4K: smoother upscale, richer colour, sharper edges.
function enhancePhoto(img) {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) return null;
  let tw;
  let th;
  if (sw >= sh) {
    tw = UPLOAD_LONG;
    th = Math.round((sh * UPLOAD_LONG) / sw);
  } else {
    th = UPLOAD_LONG;
    tw = Math.round((sw * UPLOAD_LONG) / sh);
  }
  tw = Math.max(1, tw);
  th = Math.max(1, th);
  if (tw * th > UPLOAD_MAX_AREA) {
    const k = Math.sqrt(UPLOAD_MAX_AREA / (tw * th));
    tw = Math.max(1, Math.round(tw * k));
    th = Math.max(1, Math.round(th * k));
  }

  // Grow the photo in small steps so the 4K copy stays smooth.
  let cw = sw;
  let ch = sh;
  let src = img;
  for (let step = 0; step < 8 && (cw < tw || ch < th); step++) {
    const nw = Math.min(tw, cw * 2);
    const nh = Math.max(1, Math.round((nw * th) / tw));
    const c = makeCanvas(nw, nh);
    smoothDraw(c.getContext("2d"), src, cw, ch, nw, nh);
    src = c;
    cw = nw;
    ch = nh;
  }

  const out = makeCanvas(tw, th);
  const g = out.getContext("2d", { willReadFrequently: true });
  smoothDraw(g, src, cw, ch, tw, th);

  let data;
  try {
    data = g.getImageData(0, 0, tw, th);
  } catch {
    return out;
  }
  const px = data.data;
  const n = tw * th;

  // Auto levels: find the dark and bright ends, then stretch the tones a little.
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    hist[Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2])]++;
  }
  let lo = 0;
  let hi = 255;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= n * 0.004) {
      lo = v;
      break;
    }
  }
  acc = 0;
  for (let v = 255; v >= 0; v--) {
    acc += hist[v];
    if (acc >= n * 0.004) {
      hi = v;
      break;
    }
  }
  if (hi - lo < 24) {
    lo = 0;
    hi = 255;
  }
  const span = hi - lo;
  const stretch = 0.65;

  // Colour: stronger vibrance (more on dull pixels), contrast bump and a small lift.
  for (let i = 0; i < px.length; i += 4) {
    let r = px[i];
    let gg = px[i + 1];
    let b = px[i + 2];
    if (span > 24) {
      r += ((r - lo) * (255 / span) - r) * stretch;
      gg += ((gg - lo) * (255 / span) - gg) * stretch;
      b += ((b - lo) * (255 / span) - b) * stretch;
    }
    const y = 0.299 * r + 0.587 * gg + 0.114 * b;
    const mx = Math.max(r, gg, b);
    const mn = Math.min(r, gg, b);
    const sat = mx > 0 ? (mx - mn) / mx : 0;
    const k = 1.24 + 0.2 * (1 - sat);
    px[i] = 128 + (y + (r - y) * k - 128) * 1.07 + 2;
    px[i + 1] = 128 + (y + (gg - y) * k - 128) * 1.07 + 2;
    px[i + 2] = 128 + (y + (b - y) * k - 128) * 1.07 + 2;
  }

  // Sharpen: a fine pass for edges and a wide pass for local contrast (clarity).
  sharpenPass(px, tw, th, Math.max(1, Math.round(tw / 1280)), 1.15, 2);
  sharpenPass(px, tw, th, Math.max(6, Math.round(tw / 220)), 0.38, 1);
  g.putImageData(data, 0, 0);
  return out;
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
  setStatus("loading", "Making your photo 4K…");
  await new Promise((r) => setTimeout(r, 30));
  let enhanced = null;
  try {
    enhanced = enhancePhoto(img);
  } catch {
    enhanced = null;
  }
  state.upload = { src, enhanced };
  setStatus("ok", "");
  await chooseBg({ type: "photo", id: "upload", name: "Your photo", src });
}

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

function updateScorerUI() {
  const home = state.scorers?.home || [];
  const away = state.scorers?.away || [];
  const has = home.length > 0 || away.length > 0;
  els.scorerRow.hidden = !has;
  if (!has) state.showScorers = false;
  for (const b of els.scorerBtns) {
    b.classList.toggle("active", (b.dataset.scorers === "on") === state.showScorers);
  }
}

async function selectMatch(i) {
  state.matchIndex = i;
  state.match = state.matches[i];
  state.crestMode = "auto";
  state.showScorers = false;
  state.scorers = null;
  state.logos = { home: null, away: null };
  state.logosAlt = { home: null, away: null };
  const token = Symbol("logos");
  state.logoToken = token;
  updateMatchUI();
  updateCrestUI();
  updateScorerUI();
  updateDownload();
  render();
  const m = state.match;
  const scorersReq = m.leagueSlug
    ? fetch(`/api/scorers?event=${encodeURIComponent(m.id)}&league=${encodeURIComponent(m.leagueSlug)}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    : Promise.resolve(null);
  const [homeImg, awayImg, homeAlt, awayAlt, scorers] = await Promise.all([
    loadImageSafe(m.home.logo),
    loadImageSafe(m.away.logo),
    loadImageSafe(m.home.logoAlt),
    loadImageSafe(m.away.logoAlt),
    scorersReq,
  ]);
  if (state.logoToken !== token) return;
  state.logos = { home: homeImg, away: awayImg };
  state.logosAlt = { home: homeAlt, away: awayAlt };
  state.scorers =
    scorers && Array.isArray(scorers.home) && Array.isArray(scorers.away)
      ? scorers
      : { home: [], away: [] };
  state.showScorers = state.scorers.home.length > 0 || state.scorers.away.length > 0;
  updateCrestUI();
  updateScorerUI();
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

const CARD_EXPORT_W = 3072;
const CARD_EXPORT_H = 3840;

async function download() {
  if (!state.match || els.download.disabled) return;
  els.download.disabled = true;
  setStatus("loading", "Making the 4K PNG…");
  await new Promise((r) => setTimeout(r, 30));
  try {
    const out = makeCanvas(CARD_EXPORT_W, CARD_EXPORT_H);
    renderTo(out);
    const blob = await new Promise((resolve) => out.toBlob(resolve, "image/png"));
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
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setStatus("ok", "");
  } catch {
    setStatus("error", "Could not make the PNG. Try again.");
  } finally {
    els.download.disabled = false;
  }
}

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

function bindEvents() {
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    resolve(els.q.value);
  });
  els.download.addEventListener("click", download);
  for (const b of els.crestBtns) {
    b.addEventListener("click", () => {
      state.crestMode = b.dataset.crest;
      updateCrestUI();
      render();
    });
  }
  for (const b of els.scorerBtns) {
    b.addEventListener("click", () => {
      state.showScorers = b.dataset.scorers === "on";
      updateScorerUI();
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
    render();
  });
  els.resetPhoto.addEventListener("click", () => {
    state.zoom = 1;
    els.zoom.value = "100";
    render();
  });
}

async function init() {
  await FONTS_READY;
  buildSamples();
  bindEvents();
  initAuth({ els, state, render, setStatus });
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
