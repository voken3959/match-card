import { canvas, els, state, FONTS_READY, loadFont, loadImageSafe, fmtDateTime, shortDate, crestAltDiffers,
  W, H, getLayoutItems, setAfterRender, render, renderTo } from "./app.js";
import { isFormatId } from "./formats.js";
import { initAuth } from "./auth-ui.js";
import { initLayoutEditor } from "./layout-ui.js";
import { initDesignPicker } from "./design-ui.js";
import { initCardEditor } from "./editor-ui.js";
import { defaultsForFormat, normalizeCustomization } from "./customization.js";
import { initChangelog } from "./changelog.js";
import { enhancePhoto, makeCanvas } from "./photo.js";
import { createBgUI } from "./bg-ui.js";
import { createLimits } from "./limits.js";
import { openHistory } from "./history.js";

state.premium = false;
const limits = createLimits(state);
const unsupportedHost = document.getElementById("unsupportedBox");

function hideUnsupportedTeams() {
  if (!unsupportedHost) return;
  unsupportedHost.replaceChildren();
  unsupportedHost.hidden = true;
}

function appendUnsupportedTeams(parent, teams, missing) {
  const box = document.createElement("div");
  box.className = "unsupported";
  const title = document.createElement("p");
  title.className = "unsupported-title";
  title.textContent =
    teams.length === 1 ? "1 team not supported yet" : `${teams.length} teams not supported yet`;
  const note = document.createElement("p");
  note.className = "unsupported-note";
  note.textContent =
    "Our football data has no matches for these teams yet. This list grows when people try a team or league that is not covered yet.";
  const list = document.createElement("ul");
  list.className = "unsupported-list";
  list.setAttribute("aria-label", "Teams not supported yet");
  list.tabIndex = 0;
  const current = new Set(
    (Array.isArray(missing) ? missing : []).map((name) => String(name).toLowerCase())
  );
  for (const value of teams) {
    const name = typeof value === "string" ? value.trim() : "";
    if (!name) continue;
    const li = document.createElement("li");
    li.className = "unsupported-team";
    li.textContent = name;
    if (current.has(name.toLowerCase())) {
      li.classList.add("is-current");
      li.title = "From your input";
    }
    list.append(li);
  }
  if (!list.children.length) return;
  box.append(title, note, list);
  parent.append(box);
}

function setStatus(kind, message, detail = null) {
  const el = els.status;
  el.className = "status";
  el.innerHTML = "";
  hideUnsupportedTeams();
  if (kind === "loading") {
    const sp = document.createElement("span");
    sp.className = "spinner";
    sp.setAttribute("aria-hidden", "true");
    el.append(sp, document.createTextNode(message || "Finding the match…"));
  } else if (kind === "error") {
    el.classList.add("error");
    el.textContent = message || "Something went wrong. Try again.";
    if (detail && Array.isArray(detail.unsupported) && unsupportedHost) {
      appendUnsupportedTeams(unsupportedHost, detail.unsupported, detail.missing);
      unsupportedHost.hidden = !unsupportedHost.children.length;
    }
  } else if (kind === "ok" && message) {
    el.classList.add("success");
    el.textContent = message;
  }
}

const bgUI = createBgUI({ els, state, loadImageSafe, render, setStatus });

/* ------------------------------------------------------------------ */
/* Photo upload                                                        */
/* ------------------------------------------------------------------ */
let uploadSeq = 0;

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
  const seq = ++uploadSeq;
  setStatus("loading", "Preparing your photo…");
  await new Promise((r) => setTimeout(r, 30));
  let enhanced = null;
  try {
    enhanced = enhancePhoto(img);
  } catch {
    enhanced = null;
  }
  if (seq !== uploadSeq) return;
  await bgUI.setUpload({ src, enhanced });
  setStatus("ok", "Photo added.");
}

/* ------------------------------------------------------------------ */
/* Match controls                                                      */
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
      b.setAttribute("aria-pressed", i === state.matchIndex);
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
  limits.sync();
}

function updateCrestUI() {
  const show =
    crestAltDiffers(state.logos.home, state.logosAlt.home) ||
    crestAltDiffers(state.logos.away, state.logosAlt.away);
  els.crestRow.hidden = !show;
  for (const b of els.crestBtns) {
    const on = b.dataset.crest === state.crestMode;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  }
}

function updateScorerUI() {
  const home = state.scorers?.home || [];
  const away = state.scorers?.away || [];
  const has = home.length > 0 || away.length > 0;
  els.scorerRow.hidden = !has;
  if (!has) state.showScorers = false;
  for (const b of els.scorerBtns) {
    const on = (b.dataset.scorers === "on") === state.showScorers;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  }
}

async function selectMatch(i) {
  // A new game starts a new history design.
  recordToken++;
  activeRecordId = null;
  state.matchIndex = i;
  state.match = state.matches[i];
  state.crestMode = "auto";
  state.showScorers = false;
  state.scorers = null;
  state.logos = { home: null, away: null };
  state.logosAlt = { home: null, away: null };
  state.leagueLogo = null;
  const token = Symbol("logos");
  state.logoToken = token;
  updateMatchUI();
  updateCrestUI();
  updateScorerUI();
  updateDownload();
  render();
  const m = state.match;
  const scorersReq = m.id
    ? fetch(`/api/scorers?event=${encodeURIComponent(m.id)}`)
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
  const logoUrl = scorers && typeof scorers.leagueLogo === "string" ? scorers.leagueLogo : "";
  const leagueImg = logoUrl ? await loadImageSafe(logoUrl) : null;
  if (state.logoToken !== token) return;
  m.leagueLogoUrl = logoUrl;
  state.logos = { home: homeImg, away: awayImg };
  state.logosAlt = { home: homeAlt, away: awayAlt };
  state.leagueLogo = leagueImg && leagueImg.naturalWidth ? leagueImg : null;
  state.scorers =
    scorers && Array.isArray(scorers.home) && Array.isArray(scorers.away)
      ? {
          home: scorers.home.filter((x) => x && x.name),
          away: scorers.away.filter((x) => x && x.name),
        }
      : { home: [], away: [] };
  state.showScorers = state.scorers.home.length > 0 || state.scorers.away.length > 0;
  updateCrestUI();
  updateScorerUI();
  render();
}

let resolveSeq = 0;
async function resolve(raw, { restoreSaved = false } = {}) {
  const query = String(raw || "").trim();
  if (!query) {
    setStatus("error", "Paste a match link, or type two team names with vs between them.");
    return;
  }
  const seq = ++resolveSeq;
  setStatus("loading", "Finding the match…");
  els.go.disabled = true;
  els.go.textContent = "Finding…";
  try {
    const res = await fetch(`/api/resolve?q=${encodeURIComponent(query)}`);
    let data = {};
    try {
      data = await res.json();
    } catch {}
    if (seq !== resolveSeq) return;
    if (!res.ok) {
      setStatus("error", data.error || "Could not find that match. Check the link and try again.", {
        unsupported: data.unsupported,
        missing: data.missing,
      });
      return;
    }
    const matches = Array.isArray(data.matches) ? data.matches : [];
    if (!matches.length) {
      setStatus("error", "No matches found for that input.");
      return;
    }
    state.matches = matches;
    // A saved design for this match reopens on a reload of its ?q= link,
    // instead of being overwritten by a fresh Classic card.
    let restored = false;
    if (restoreSaved) {
      const saved = await findSavedRecord(matches[0]);
      if (seq !== resolveSeq) return;
      if (saved) {
        await restoreRecord(saved);
        if (seq !== resolveSeq) return;
        restored = Boolean(state.match);
      }
    }
    if (!restored) await selectMatch(0);
    if (seq !== resolveSeq) return;
    setStatus("ok", restored ? "Match found. Design restored." : "Match found. Design ready.");
    scrollPreviewIntoView();
    const url = new URL(location.href);
    url.searchParams.set("q", query);
    history.replaceState(null, "", url);
  } catch {
    if (seq !== resolveSeq) return;
    setStatus("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    if (seq === resolveSeq) {
      els.go.disabled = false;
      els.go.textContent = "Create design";
    }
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

const CARD_EXPORT_W = 3072;
const CARD_EXPORT_H = 3840;

async function download() {
  if (!state.match || els.download.disabled) return;
  limits.setBusy(true);
  setStatus("loading", "Making the PNG…");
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
    setStatus("ok", "PNG downloaded.");
    limits.record();
    scheduleSave(0);
  } catch {
    setStatus("error", "Could not make the PNG. Try again.");
  } finally {
    limits.setBusy(false);
  }
}

/* ------------------------------------------------------------------ */
/* History: last 10 designs (IndexedDB)                                */
/* ------------------------------------------------------------------ */
const historyListEl = document.getElementById("historyList");
const historyEmptyEl = document.getElementById("historyEmpty");
let historyStore = null;
let activeRecordId = null;
let recordToken = 0;
let saveTimer = null;
let saving = false;
let saveAgain = false;
let restoring = false;

function clone(value) {
  if (value == null) return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return value;
  }
}

function recordTitle(m) {
  if (!m || !m.home || !m.away) return "Match design";
  const h = m.home.short || m.home.name || "Home";
  const a = m.away.short || m.away.name || "Away";
  if (m.homeScore != null && m.awayScore != null) return `${h} ${m.homeScore}–${m.awayScore} ${a}`;
  return `${h} vs ${a}`;
}

function historyThumb() {
  const out = makeCanvas(216, 270);
  try {
    renderTo(out);
    return out.toDataURL("image/jpeg", 0.72);
  } catch {
    return "";
  }
}

// Store a compact JPEG for history instead of the raw upload data URL
// (a phone photo can be tens of MB, which quickly fills IndexedDB).
function historyPhoto() {
  if (!(state.bg && state.bg.type === "photo") || !state.bgImg) return null;
  try {
    const src = state.upload && state.upload.enhanced ? state.upload.enhanced : state.bgImg;
    const sw = src.naturalWidth || src.width || 0;
    const sh = src.naturalHeight || src.height || 0;
    if (!sw || !sh) return state.upload?.src || null;
    const MAX_W = 1536;
    const MAX_H = 1920;
    const k = Math.min(1, MAX_W / sw, MAX_H / sh);
    const w = Math.max(1, Math.round(sw * k));
    const h = Math.max(1, Math.round(sh * k));
    const c = makeCanvas(w, h);
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.fillStyle = "#0d1a14";
    g.fillRect(0, 0, w, h);
    g.drawImage(src, 0, 0, w, h);
    return c.toDataURL("image/jpeg", 0.86);
  } catch {
    return state.upload?.src || null;
  }
}

function snapshot() {
  const rec = {
    savedAt: Date.now(),
    match: clone(state.match),
    scorers: state.scorers
      ? { home: clone(state.scorers.home || []), away: clone(state.scorers.away || []) }
      : { home: [], away: [] },
    showScorers: Boolean(state.showScorers),
    crestMode: state.crestMode || "auto",
    format: state.format || "classic",
    layout: clone(state.layout || {}),
    designLayouts: clone(state.designLayouts || {}),
    designCustomizations: clone(state.designCustomizations || {}),
    customization: normalizeCustomization(state.customization),
    photo: historyPhoto(),
    zoom: Number(state.zoom) || 1,
    thumb: historyThumb(),
  };
  if (activeRecordId != null) rec.id = activeRecordId;
  return rec;
}

function scheduleSave(delay = 600) {
  if (restoring || !state.match || !historyStore) return;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveCurrent();
  }, delay);
}

async function saveCurrent() {
  if (restoring || !state.match || !historyStore) return;
  if (saving) {
    saveAgain = true;
    return;
  }
  saving = true;
  const token = recordToken;
  try {
    if (activeRecordId == null && state.match) {
      const list = await historyStore.list();
      const same = list.find((r) => recordMatches(r.match, state.match));
      if (same && token === recordToken) activeRecordId = same.id;
    }
    if (token !== recordToken) return;
    const rec = snapshot();
    const newId = await historyStore.put(rec);
    if (token === recordToken && newId != null) activeRecordId = newId;
    await renderHistory();
  } catch {
    // History is best effort; the design still works without it.
  } finally {
    saving = false;
    if (saveAgain) {
      saveAgain = false;
      scheduleSave();
    }
  }
}

function recordMatches(saved, match) {
  if (!saved || !match || !saved.home || !saved.away || !match.home || !match.away) return false;
  const mid = match.id != null ? String(match.id) : "";
  if (mid) return String(saved.id) === mid;
  return (
    String(saved.home.id) === String(match.home.id) &&
    String(saved.away.id) === String(match.away.id) &&
    String(saved.kickoff || "") === String(match.kickoff || "")
  );
}

async function findSavedRecord(match) {
  if (!historyStore || !match) return null;
  try {
    const list = await historyStore.list();
    return list.find((rec) => recordMatches(rec.match, match)) || null;
  } catch {
    return null;
  }
}

async function renderHistory() {
  if (!historyListEl) return;
  let list = [];
  if (historyStore) {
    try {
      list = await historyStore.list();
    } catch {
      list = [];
    }
  }
  historyListEl.innerHTML = "";
  for (const rec of list) {
    const title = recordTitle(rec.match);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hist-item" + (rec.id === activeRecordId ? " active" : "");
    b.dataset.id = String(rec.id);
    b.title = title;
    b.setAttribute("aria-label", `Open design: ${title}`);
    if (rec.thumb) {
      const im = document.createElement("img");
      im.className = "hist-thumb";
      im.src = rec.thumb;
      im.alt = `Design: ${title}`;
      im.draggable = false;
      b.append(im);
    }
    const cap = document.createElement("span");
    cap.className = "hist-cap";
    cap.textContent = title;
    b.append(cap);
    b.addEventListener("click", () => restoreRecord(rec));
    historyListEl.append(b);
  }
  if (historyEmptyEl) historyEmptyEl.hidden = list.length > 0;
}

async function restoreRecord(rec) {
  if (!rec || !rec.match || !rec.match.home || !rec.match.away) return;
  restoring = true;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  recordToken++;
  const token = Symbol("restore");
  state.logoToken = token;
  const previousRecordId = activeRecordId;
  activeRecordId = rec.id;
  try {
    const m = clone(rec.match);
    state.match = m;
    state.matches = [m];
    state.matchIndex = 0;
    state.crestMode = rec.crestMode === "original" || rec.crestMode === "alt" ? rec.crestMode : "auto";
    state.scorers = {
      home: Array.isArray(rec.scorers?.home) ? clone(rec.scorers.home) : [],
      away: Array.isArray(rec.scorers?.away) ? clone(rec.scorers.away) : [],
    };
    state.showScorers =
      Boolean(rec.showScorers) && (state.scorers.home.length > 0 || state.scorers.away.length > 0);
    // Old saves may name a design that no longer exists. Use Classic for those
    // and drop layouts that belong to the removed design.
    const removedDesign = typeof rec.format === "string" && rec.format !== "" && !isFormatId(rec.format);
    state.format = isFormatId(rec.format) ? rec.format : "classic";
    state.layout =
      !removedDesign && rec.layout && typeof rec.layout === "object" ? clone(rec.layout) : {};
    state.designLayouts = {};
    if (rec.designLayouts && typeof rec.designLayouts === "object") {
      for (const [id, saved] of Object.entries(rec.designLayouts)) {
        if (isFormatId(id) && saved && typeof saved === "object") {
          state.designLayouts[id] = clone(saved);
        }
      }
    }
    state.designCustomizations = {};
    if (rec.designCustomizations && typeof rec.designCustomizations === "object") {
      for (const [id, saved] of Object.entries(rec.designCustomizations)) {
        if (isFormatId(id) && saved && typeof saved === "object") {
          state.designCustomizations[id] = normalizeCustomization(saved, id);
        }
      }
    }
    // Older saves kept one shared customization. Carry over only the values
    // that were changed from the old defaults, into the saved design.
    if (!Object.keys(state.designCustomizations).length && !removedDesign && rec.customization && typeof rec.customization === "object") {
      const oldDefaults = {
        backgroundColor: "#0d1a14", panelColor: "#08080c", accentColor: "#f4ae3f", textColor: "#ffffff",
        homeColor: "#3d855c", awayColor: "#1c5b3d", overlay: 0.24, panelOpacity: 0.44,
        label: "FULL TIME", font: "pt-sans", showLeagueLogo: true,
      };
      const changed = {};
      for (const key of Object.keys(oldDefaults)) {
        if (rec.customization[key] !== undefined && rec.customization[key] !== oldDefaults[key]) {
          changed[key] = rec.customization[key];
        }
      }
      if (Object.keys(changed).length) {
        state.designCustomizations[state.format] = normalizeCustomization(
          { ...defaultsForFormat(state.format), ...changed }, state.format,
        );
      }
    }
    // Older saves kept Scorebar's old lime default. Restore it as white.
    if (state.designCustomizations.scorebar?.accentColor === "#d7f235") {
      state.designCustomizations.scorebar = { ...state.designCustomizations.scorebar, accentColor: "#ffffff" };
    }
    if (!state.designCustomizations[state.format]) {
      state.designCustomizations[state.format] = defaultsForFormat(state.format);
    }
    state.customization = state.designCustomizations[state.format];
    await loadFont(state.customization.font);
    state.logos = { home: null, away: null };
    state.logosAlt = { home: null, away: null };
    state.leagueLogo = null;
    updateMatchUI();
    updateCrestUI();
    updateScorerUI();
    if (rec.photo) {
      const photoImg = await loadImageSafe(rec.photo);
      if (state.logoToken !== token) {
        activeRecordId = previousRecordId;
        return;
      }
      await bgUI.setUpload({ src: rec.photo, enhanced: photoImg && photoImg.naturalWidth ? photoImg : null });
    } else {
      bgUI.clearPhoto();
    }
    // bgUI.setUpload resets zoom, so apply the saved zoom after it.
    state.zoom = Math.min(2.6, Math.max(1, Number(rec.zoom) || 1));
    els.zoom.value = String(Math.round(state.zoom * 100));
    if (state.logoToken !== token) {
      activeRecordId = previousRecordId;
      return;
    }
    const logoUrl = typeof m.leagueLogoUrl === "string" ? m.leagueLogoUrl : "";
    const [homeImg, awayImg, homeAlt, awayAlt, leagueImg] = await Promise.all([
      loadImageSafe(m.home.logo),
      loadImageSafe(m.away.logo),
      loadImageSafe(m.home.logoAlt),
      loadImageSafe(m.away.logoAlt),
      logoUrl ? loadImageSafe(logoUrl) : Promise.resolve(null),
    ]);
    if (state.logoToken !== token) {
      activeRecordId = previousRecordId;
      return;
    }
    state.logos = { home: homeImg, away: awayImg };
    state.logosAlt = { home: homeAlt, away: awayAlt };
    state.leagueLogo = leagueImg && leagueImg.naturalWidth ? leagueImg : null;
    updateCrestUI();
    updateScorerUI();
    render();
    scrollPreviewIntoView();
  } catch {
    // Keep the current design if this record cannot be restored.
  } finally {
    restoring = false;
  }
  if (state.logoToken === token) {
    renderHistory();
    scheduleSave();
  }
}

function scrollPreviewIntoView() {
  if (!window.matchMedia || !window.matchMedia("(max-width: 940px)").matches) return;
  const wrap = document.querySelector(".canvas-wrap");
  if (!wrap) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  wrap.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
}

/* ------------------------------------------------------------------ */
/* Events and start                                                    */
/* ------------------------------------------------------------------ */
function bindEvents() {
  els.form.addEventListener("submit", (e) => {
    e.preventDefault();
    resolve(els.q.value);
  });
  const syncClearQuery = () => {
    if (els.clearQuery) els.clearQuery.hidden = !els.q.value.trim();
  };
  if (els.q) {
    els.q.addEventListener("input", syncClearQuery);
  }
  if (els.clearQuery) {
    els.clearQuery.addEventListener("click", () => {
      els.q.value = "";
      syncClearQuery();
      els.q.focus();
    });
  }
  syncClearQuery();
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

/* Expose the active design and layout-edit state to CSS (placeholder placement). */
function syncCanvasWrap() {
  const wrap = document.querySelector(".canvas-wrap");
  if (!wrap) return;
  wrap.dataset.format = state.match ? state.format || "classic" : "";
  const ov = document.getElementById("layoutOverlay");
  wrap.classList.toggle("editing", Boolean(ov && !ov.hidden));
}

async function init() {
  await FONTS_READY;
  bindEvents();
  const syncLayoutUI = initLayoutEditor({ canvas, state, W, H, getLayoutItems, render });
  const syncDesignUI = initDesignPicker({ state, render });
  const syncCardEditor = initCardEditor({ state, render, getLayoutItems, W, H });
  limits.bind();
  try {
    historyStore = await openHistory();
  } catch {
    historyStore = null;
  }
  await renderHistory();
  setAfterRender(() => {
    syncLayoutUI();
    syncDesignUI();
    syncCardEditor();
    syncCanvasWrap();
    bgUI.syncPhotoUI();
    limits.sync();
    scheduleSave();
  });
  initAuth({ els, state, render, setStatus });
  bgUI.syncPhotoUI();
  render();
  initChangelog();
  const q = new URLSearchParams(location.search).get("q");
  if (q) {
    els.q.value = q;
    resolve(q, { restoreSaved: true });
  }
}
init();
