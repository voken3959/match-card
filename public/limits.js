/* Free-mode daily download counter and preview copy/save guard. */
const LIMIT = 3;
const KEY = "fsrm_daily_downloads_v1";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function createLimits(state) {
  const countEl = document.getElementById("dailyCount");
  const boxEl = document.getElementById("freeLimit");
  const hintEl = document.getElementById("exportHint");
  const btn = document.getElementById("download");
  let mem = { day: "", n: 0 };
  let busy = false;

  function read() {
    const day = today();
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (raw && raw.day === day) {
        return { day, n: Math.max(0, Math.min(LIMIT, Number(raw.n) || 0)) };
      }
      return { day, n: 0 };
    } catch {
      if (mem.day !== day) mem = { day, n: 0 };
      return mem;
    }
  }

  function write(val) {
    mem = val;
    try {
      localStorage.setItem(KEY, JSON.stringify(val));
    } catch {}
  }

  function record() {
    if (state.premium === true) return;
    const cur = read();
    write({ day: cur.day, n: Math.min(LIMIT, cur.n + 1) });
  }

  function sync() {
    const cur = read();
    const free = state.premium !== true;
    const hit = free && cur.n >= LIMIT;
    if (countEl) countEl.textContent = `${cur.n}/${LIMIT}`;
    if (boxEl) {
      boxEl.hidden = !free;
      boxEl.classList.toggle("limit-hit", hit);
    }
    if (hintEl) hintEl.textContent = hit ? "Daily limit reached" : "PNG · 3072 × 3840 px";
    const marks = document.querySelector(".preview-marks");
    if (marks) marks.style.display = free ? "" : "none";
    if (btn) btn.disabled = busy || !state.match || hit;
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
    for (let i = 0; i < 9; i++) {
      const row = document.createElement("div");
      row.className = "preview-row";
      row.textContent = "PREVIEW PREVIEW PREVIEW PREVIEW PREVIEW";
      marks.append(row);
    }
    wrap.append(marks);
  }

  function bind() {
    addMarks();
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
