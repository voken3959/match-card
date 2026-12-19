/* Free-mode daily counter: 3 new games a day. The same game can be saved again for free. */
import { openPremium } from "./auth-ui.js";

const LIMIT = 3;
const KEY = "fsrm_daily_v2";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function gameKey(match) {
  if (!match) return "";
  if (match.id != null && String(match.id) !== "") return String(match.id);
  const home = match.home?.id != null ? String(match.home.id) : "";
  const away = match.away?.id != null ? String(match.away.id) : "";
  const kickoff = match.kickoff ? String(match.kickoff) : "";
  return home || away ? `${home}|${away}|${kickoff}` : "";
}

export function createLimits(state) {
  const countEl = document.getElementById("dailyCount");
  const boxEl = document.getElementById("freeLimit");
  const limitTextEl = document.getElementById("limitText");
  const hintEl = document.getElementById("exportHint");
  const stageEl = document.getElementById("stageLimit");
  const stageBtn = document.getElementById("stageLimitBtn");
  const btn = document.getElementById("download");
  let mem = { day: "", games: [] };
  let busy = false;

  function clean(raw) {
    const games = Array.isArray(raw?.games) ? raw.games.filter((g) => typeof g === "string" && g) : [];
    return { day: String(raw?.day || ""), games: [...new Set(games)] };
  }

  function read() {
    const day = today();
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (raw && raw.day === day) {
        const val = clean(raw);
        return { day, games: val.games };
      }
      return { day, games: [] };
    } catch {
      if (mem.day !== day) mem = { day, games: [] };
      return { day, games: [...mem.games] };
    }
  }

  function write(val) {
    mem = { day: val.day, games: [...val.games] };
    try {
      localStorage.setItem(KEY, JSON.stringify(val));
    } catch {}
  }

  function currentKey() {
    return state.match ? gameKey(state.match) : "";
  }

  // Counts one new game. Returns true only when the daily count went up.
  function record() {
    if (state.premium === true) return false;
    const key = currentKey();
    if (!key) return false;
    const cur = read();
    if (cur.games.includes(key)) return false;
    if (cur.games.length >= LIMIT) return false;
    write({ day: cur.day, games: cur.games.concat(key) });
    sync();
    return true;
  }

  function sync() {
    const cur = read();
    const free = state.premium !== true;
    const key = currentKey();
    const counted = Boolean(key) && cur.games.includes(key);
    const hit = free && cur.games.length >= LIMIT;
    const blocked = hit && !counted;
    if (countEl) countEl.textContent = `${cur.games.length}/${LIMIT}`;
    if (limitTextEl) {
      limitTextEl.textContent = blocked
        ? "new games used today. Same game downloads stay free, or go Premium for unlimited new games."
        : "games today";
    }
    if (boxEl) {
      boxEl.hidden = !free;
      boxEl.classList.toggle("limit-hit", blocked);
    }
    if (hintEl) {
      hintEl.textContent = blocked ? "Daily limit reached" : "PNG · 3072 × 3840 px";
      hintEl.classList.toggle("limit-blocked", blocked);
    }
    if (btn) {
      btn.disabled = busy || !state.match || blocked;
      btn.title = blocked ? "Daily limit reached. Premium gives unlimited new games." : "";
    }
    if (stageEl) stageEl.hidden = !blocked;
    const marks = document.querySelector(".preview-marks");
    if (marks) marks.style.display = free && state.match ? "" : "none";
  }

  function setBusy(on) {
    busy = on === true;
    sync();
  }

  // Light "PREVIEW" marks over the free live preview only (not in the download).
  function addMarks() {
    const wrap = document.querySelector(".canvas-wrap");
    if (!wrap || wrap.querySelector(".preview-marks")) return;
    const marks = document.createElement("div");
    marks.className = "preview-marks";
    marks.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 6; i++) {
      const row = document.createElement("div");
      row.className = "preview-row";
      row.textContent = "PREVIEW PREVIEW PREVIEW PREVIEW PREVIEW";
      marks.append(row);
    }
    wrap.append(marks);
  }

  function bind() {
    addMarks();
    if (stageBtn) stageBtn.addEventListener("click", () => openPremium());
    const area = document.querySelector(".canvas-wrap");
    if (!area) return;
    const stop = (e) => e.preventDefault();
    area.addEventListener("contextmenu", stop);
    area.addEventListener("dragstart", stop);
    document.addEventListener("copy", (e) => {
      const sel = window.getSelection ? window.getSelection() : null;
      const node = sel && sel.anchorNode;
      if ((e.target instanceof Node && area.contains(e.target)) || (node && area.contains(node))) {
        e.preventDefault();
      }
    });
    window.addEventListener("storage", (e) => {
      if (e.key === KEY || e.key === null) sync();
    });
  }

  return { record, sync, bind, setBusy };
}
