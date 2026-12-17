/* Match Card — page controls: background picker, match controls, layout pickers, download. */

import {
  canvas,
  W,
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
  clampPan,
  render,
  CELLS,
  CELL_NAMES,
} from "./app.js";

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

/* ------------------------------------------------------------------ */
/* Background picker                                                   */
/* ------------------------------------------------------------------ */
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
  state.pan = { x: 0, y: 0 };
  state.zoom = 1;
  els.zoom.value = "100";

  if (bg.type === "photo") {
    state.bgImg = await loadImageSafe(bg.src);
    if (!state.bgImg) setStatus("error", "That photo could not be loaded. Try another file.");
  } else {
    state.bgImg = null;
  }

  els.photoCtl.hidden = state.bg.type !== "photo";
  canvas.classList.toggle("can-drag", state.bg.type === "photo" && !!state.bgImg);
  renderBgGrid();
  render();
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
  state.upload = { src };
  setStatus("ok", "");
  await chooseBg({ type: "photo", id: "upload", name: "Your photo", src });
}

/* ------------------------------------------------------------------ */
/* Match UI                                                            */
/* ------------------------------------------------------------------ */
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
  if (els.scorersPicker) els.scorersPicker.hidden = !(has && state.showScorers);
}

async function selectMatch(i) {
  state.matchIndex = i;
  state.match = state.matches[i];
  state.swap = false;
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

/* ------------------------------------------------------------------ */
/* Download                                                            */
/* ------------------------------------------------------------------ */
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

function download() {
  if (!state.match) return;
  render();
  canvas.toBlob((blob) => {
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
    setTimeout(() => URL.revokeObjectURL(url), 6000);
  }, "image/png");
}

/* ------------------------------------------------------------------ */
/* Samples                                                             */
/* ------------------------------------------------------------------ */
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

/* ------------------------------------------------------------------ */
/* Layout pickers                                                      */
/* ------------------------------------------------------------------ */
function updatePosUI() {
  for (const box of els.posCells) {
    const key = box.dataset.pos;
    for (const b of box.children) {
      b.classList.toggle("active", b.dataset.cell === state.layout[key]);
    }
  }
}

function buildPosPickers() {
  for (const box of els.posCells) {
    const key = box.dataset.pos;
    box.innerHTML = "";
    for (const cell of CELLS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pos-cell";
      b.dataset.cell = cell;
      b.title = CELL_NAMES[cell];
      b.setAttribute("aria-label", `${box.getAttribute("aria-label")}: ${CELL_NAMES[cell]}`);
      b.addEventListener("click", () => {
        state.layout[key] = cell;
        updatePosUI();
        render();
      });
      box.append(b);
    }
  }
  updatePosUI();
}

/* ------------------------------------------------------------------ */
/* Events                                                              */
/* ------------------------------------------------------------------ */
function bindEvents() {
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    resolve(els.q.value);
  });

  els.swapBtn.addEventListener("click", () => {
    if (!state.match) return;
    state.swap = !state.swap;
    render();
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
    clampPan();
    render();
  });

  els.resetPhoto.addEventListener("click", () => {
    state.zoom = 1;
    state.pan = { x: 0, y: 0 };
    els.zoom.value = "100";
    clampPan();
    render();
  });
}

let drag = null;

function bindCanvasPan() {
  canvas.addEventListener("pointerdown", (e) => {
    if (state.bg.type !== "photo" || !state.bgImg) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    drag = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX: state.pan.x,
      panY: state.pan.y,
    };
    canvas.classList.add("dragging");
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const rect = canvas.getBoundingClientRect();
    const k = W / (rect.width || W);
    state.pan.x = drag.panX + (e.clientX - drag.startX) * k;
    state.pan.y = drag.panY + (e.clientY - drag.startY) * k;
    clampPan();
    render();
  });

  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    canvas.classList.remove("dragging");
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
}

/* ------------------------------------------------------------------ */
/* Account: email code sign in / sign up                               */
/* ------------------------------------------------------------------ */
const auth = {
  dialog: document.getElementById("authDialog"),
  form: document.getElementById("authForm"),
  close: document.getElementById("authClose"),
  stepEmail: document.getElementById("authStepEmail"),
  stepCode: document.getElementById("authStepCode"),
  email: document.getElementById("authEmail"),
  send: document.getElementById("authSend"),
  sentTo: document.getElementById("authSentTo"),
  code: document.getElementById("authCode"),
  verify: document.getElementById("authVerify"),
  resend: document.getElementById("authResend"),
  back: document.getElementById("authBack"),
  msg: document.getElementById("authMsg"),
  signInBtn: document.getElementById("signInBtn"),
  signOutBtn: document.getElementById("signOutBtn"),
  emailLabel: document.getElementById("accountEmail"),
};

let authUser = null;
let authBusy = false;
let authEmail = "";

function authMessage(kind, text) {
  auth.msg.className = "auth-msg" + (kind ? " " + kind : "");
  auth.msg.textContent = text || "";
}

function authShowStep(step) {
  auth.stepEmail.hidden = step !== "email";
  auth.stepCode.hidden = step !== "code";
  authMessage("", "");
}

function authSetBusy(busy) {
  authBusy = busy;
  auth.send.disabled = busy;
  auth.verify.disabled = busy;
  auth.resend.disabled = busy;
  auth.back.disabled = busy;
}

function authSetUser(email) {
  authUser = email || null;
  auth.signInBtn.hidden = !!authUser;
  auth.signOutBtn.hidden = !authUser;
  auth.emailLabel.hidden = !authUser;
  auth.emailLabel.textContent = authUser || "";
  auth.emailLabel.title = authUser || "";
}

async function authPost(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  return { ok: res.ok, data };
}

async function authSendCode(email, isResend) {
  if (authBusy) return;
  authSetBusy(true);
  authMessage("info", isResend ? "Sending a new code…" : "Sending the code…");
  try {
    const { ok, data } = await authPost("/api/auth/request-code", { email });
    if (!ok) {
      authMessage("error", data.error || "Could not send the code. Try again in a moment.");
      return;
    }
    authEmail = data.email || email;
    auth.sentTo.textContent = authEmail;
    auth.code.value = "";
    authShowStep("code");
    if (isResend) authMessage("ok", "We sent a new code. Check your inbox.");
    auth.code.focus();
  } catch {
    authMessage("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    authSetBusy(false);
  }
}

async function authVerifyCode() {
  if (authBusy) return;
  const code = auth.code.value.replace(/\D/g, "");
  if (code.length !== 6) {
    authMessage("error", "Type the 6-digit code from the email.");
    auth.code.focus();
    return;
  }
  authSetBusy(true);
  authMessage("info", "Checking the code…");
  try {
    const { ok, data } = await authPost("/api/auth/verify-code", { email: authEmail, code });
    if (!ok) {
      authMessage("error", data.error || "Could not check the code. Try again in a moment.");
      return;
    }
    authSetUser(data.user?.email || authEmail);
    auth.dialog.close();
  } catch {
    authMessage("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    authSetBusy(false);
  }
}

async function authSignOut() {
  if (auth.signOutBtn.disabled) return;
  auth.signOutBtn.disabled = true;
  try {
    await authPost("/api/auth/sign-out", {});
  } catch {}
  auth.signOutBtn.disabled = false;
  authSetUser(null);
}

async function initAuth() {
  if (!auth.dialog) return;

  auth.signInBtn.addEventListener("click", () => {
    authShowStep("email");
    if (typeof auth.dialog.showModal === "function") auth.dialog.showModal();
    else auth.dialog.setAttribute("open", "");
    auth.email.focus();
    auth.email.select();
  });
  auth.close.addEventListener("click", () => auth.dialog.close());
  auth.dialog.addEventListener("click", (e) => {
    if (e.target === auth.dialog) auth.dialog.close();
  });

  auth.form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (auth.stepCode.hidden) {
      const email = auth.email.value.trim();
      if (!email) {
        authMessage("error", "Type your email address.");
        auth.email.focus();
        return;
      }
      authSendCode(email, false);
    } else {
      authVerifyCode();
    }
  });

  auth.resend.addEventListener("click", () => authSendCode(authEmail, true));
  auth.back.addEventListener("click", () => {
    authShowStep("email");
    auth.email.focus();
    auth.email.select();
  });
  auth.code.addEventListener("input", () => {
    const digits = auth.code.value.replace(/\D/g, "").slice(0, 6);
    if (digits !== auth.code.value) auth.code.value = digits;
  });
  auth.signOutBtn.addEventListener("click", authSignOut);

  try {
    const res = await fetch("/api/auth/me");
    if (res.ok) {
      const data = await res.json();
      if (data.user?.email) authSetUser(data.user.email);
    }
  } catch {}
}

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */
async function init() {
  await FONTS_READY;
  buildSamples();
  buildPosPickers();
  bindEvents();
  bindCanvasPan();
  initAuth();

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
