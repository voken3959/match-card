/* Premium layout editor: drag to move, corner dot to resize, optional snap grid. */
import { LAYOUT_ORDER } from "./layout.js";
import { openPremium } from "./auth-ui.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Snap grid settings stay in the browser between visits. The step is in design pixels.
const SNAP_KEY = "fsrm.layoutSnap";
const SNAP_MIN = 4;
const SNAP_MAX = 200;
const SNAP_DEFAULT = 20;

function parseSnapStep(raw) {
  if (raw === "" || raw == null) return null;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? clamp(n, SNAP_MIN, SNAP_MAX) : null;
}

function loadSnap() {
  try {
    const saved = JSON.parse(localStorage.getItem(SNAP_KEY) || "null");
    if (saved && typeof saved === "object") {
      const step = parseSnapStep(saved.step);
      return { on: saved.on === true, step: step == null ? SNAP_DEFAULT : step };
    }
  } catch {
    // Keep the defaults when storage is blocked.
  }
  return { on: false, step: SNAP_DEFAULT };
}

function saveSnap(snap) {
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(snap));
  } catch {
    // Snapping still works for this visit when storage is off.
  }
}

export function initLayoutEditor({ canvas, state, W, H, getLayoutItems, render }) {
  const lay = {
    bar: document.getElementById("layoutBar"),
    hint: document.getElementById("layoutHint"),
    edit: document.getElementById("layoutEdit"),
    reset: document.getElementById("layoutReset"),
    snap: document.getElementById("layoutSnap"),
    snapBtn: document.getElementById("layoutSnapBtn"),
    snapStep: document.getElementById("layoutSnapStep"),
    overlay: document.getElementById("layoutOverlay"),
  };
  const layoutBoxes = new Map();
  const snap = loadSnap();
  let layoutEditing = false;
  let layoutSelected = null;
  let layoutDrag = null;

  // Snap a centre to the grid, keeping it inside the allowed range.
  function snapPos(v, lo, hi) {
    if (!snap.on) return clamp(v, lo, hi);
    const kLo = Math.ceil(lo / snap.step);
    const kHi = Math.floor(hi / snap.step);
    if (kLo > kHi) return clamp(v, lo, hi);
    return clamp(Math.round(v / snap.step), kLo, kHi) * snap.step;
  }

  // Snap the sized part (without padding) to a whole number of grid steps.
  function snapScale(baseW, s, minS, maxS) {
    if (!snap.on) return clamp(s, minS, maxS);
    return clamp((Math.round((baseW * s) / snap.step) * snap.step) / baseW, minS, maxS);
  }

  function hasCustomLayout() {
    return Object.keys(state.layout || {}).length > 0;
  }

  function findLayoutItem(id) {
    return getLayoutItems().find((it) => it.id === id) || null;
  }

  function setLayoutItem(id, x, y, s) {
    state.layout = { ...state.layout, [id]: { x, y, s } };
    render();
  }

  function syncLayoutUI() {
    if (!lay.bar || !lay.overlay) return;
    const wrap = lay.overlay.parentElement;
    if (!state.premium) {
      if (hasCustomLayout()) state.layout = {};
      layoutEditing = false;
      layoutSelected = null;
      layoutDrag = null;
    }
    const showBar = Boolean(state.match);
    if (!showBar) {
      layoutEditing = false;
      layoutSelected = null;
      layoutDrag = null;
      lay.bar.hidden = true;
      lay.bar.classList.remove("editing");
      lay.snap.hidden = true;
      lay.overlay.hidden = true;
      if (wrap) wrap.classList.remove("editing");
      for (const el of layoutBoxes.values()) el.hidden = true;
      return;
    }
    lay.bar.hidden = false;
    if (!state.premium) {
      lay.edit.textContent = "Use with Premium";
      lay.edit.classList.remove("premium", "primary");
      lay.edit.classList.add("ghost");
      lay.edit.setAttribute("aria-label", "Use with Premium to move and resize any part of the design");
      lay.hint.textContent = "Move and resize any part of the design.";
      lay.reset.hidden = true;
      lay.bar.classList.remove("editing");
      lay.snap.hidden = true;
      lay.overlay.hidden = true;
      if (wrap) wrap.classList.remove("editing");
      for (const el of layoutBoxes.values()) el.hidden = true;
      return;
    }
    lay.edit.removeAttribute("aria-label");
    lay.edit.classList.remove("premium");
    lay.edit.textContent = layoutEditing ? "Done" : "Edit layout";
    lay.edit.classList.toggle("primary", layoutEditing);
    lay.edit.classList.toggle("ghost", !layoutEditing);
    lay.hint.textContent = layoutEditing
      ? "Drag a part to move it. Drag the corner dot to resize."
      : "Move and resize any part of the design.";
    lay.reset.hidden = !layoutEditing || !hasCustomLayout();
    lay.bar.classList.toggle("editing", layoutEditing);
    lay.snap.hidden = !layoutEditing;
    lay.overlay.hidden = !layoutEditing;
    lay.overlay.classList.toggle("snap-on", layoutEditing && snap.on);
    lay.overlay.style.backgroundSize = layoutEditing && snap.on ? `${(snap.step / W) * 100}% ${(snap.step / H) * 100}%` : "";
    if (layoutEditing) {
      lay.snapBtn.textContent = `Snap: ${snap.on ? "On" : "Off"}`;
      lay.snapBtn.setAttribute("aria-pressed", String(snap.on));
      if (document.activeElement !== lay.snapStep) lay.snapStep.value = String(snap.step);
    }
    if (wrap) wrap.classList.toggle("editing", layoutEditing);
    if (!layoutEditing) {
      for (const el of layoutBoxes.values()) el.hidden = true;
      return;
    }
    const items = getLayoutItems();
    if (!items.some((it) => it.visible && it.id === layoutSelected)) {
      layoutSelected = (items.find((it) => it.visible) || {}).id || null;
    }
    for (const item of items) {
      const el = layoutBoxes.get(item.id);
      if (!el) continue;
      el.hidden = !item.visible;
      if (!item.visible) continue;
      el.style.left = `${((item.cx - item.boxW / 2) / W) * 100}%`;
      el.style.top = `${((item.cy - item.boxH / 2) / H) * 100}%`;
      el.style.width = `${(item.boxW / W) * 100}%`;
      el.style.height = `${(item.boxH / H) * 100}%`;
      el.classList.toggle("selected", layoutSelected === item.id);
      el.classList.toggle("dragging", Boolean(layoutDrag && layoutDrag.id === item.id));
      el.tabIndex = 0;
      el.setAttribute("aria-label", `Move ${item.name}`);
      el.title = item.name;
    }
  }

  function startLayoutEdit() {
    if (!state.premium || !state.match) return;
    layoutEditing = true;
    const visible = getLayoutItems().filter((it) => it.visible);
    layoutSelected = (visible.find((it) => it.id === "score") || visible[0] || {}).id || null;
    syncLayoutUI();
  }

  function endLayoutEdit() {
    layoutEditing = false;
    layoutSelected = null;
    layoutDrag = null;
    syncLayoutUI();
    if (lay.edit && lay.bar && !lay.bar.hidden) lay.edit.focus({ preventScroll: true });
  }

  function resetLayout() {
    if (!layoutEditing) return;
    const hadFocus = document.activeElement === lay.reset;
    state.layout = {};
    layoutDrag = null;
    render();
    if (hadFocus) lay.edit.focus({ preventScroll: true });
  }

  function onLayoutPointerDown(e) {
    if (!layoutEditing || layoutDrag) return;
    const el = e.target.closest ? e.target.closest(".lay-item") : null;
    if (!el) {
      if (layoutSelected) {
        layoutSelected = null;
        syncLayoutUI();
      }
      return;
    }
    const id = el.dataset.item;
    const item = findLayoutItem(id);
    if (!item || !item.visible) return;
    e.preventDefault();
    layoutSelected = id;
    const resizing = Boolean(e.target.closest(".lay-handle"));
    const rect = canvas.getBoundingClientRect();
    const cxPx = (item.cx / W) * rect.width;
    const cyPx = (item.cy / H) * rect.height;
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    layoutDrag = {
      id,
      resizing,
      pointerId: e.pointerId,
      rect,
      startX: e.clientX,
      startY: e.clientY,
      startCx: item.cx,
      startCy: item.cy,
      startS: item.s,
      baseW: item.baseW,
      minS: item.minS,
      maxS: item.maxS,
      minX: item.minX,
      maxX: item.maxX,
      minY: item.minY,
      maxY: item.maxY,
      centerPxX: cxPx,
      centerPxY: cyPx,
      startDist: Math.max(8, Math.hypot(px - cxPx, py - cyPx)),
      moved: false,
    };
    try {
      lay.overlay.setPointerCapture(e.pointerId);
    } catch {}
    if (typeof el.focus === "function") el.focus({ preventScroll: true });
    syncLayoutUI();
  }

  function onLayoutPointerMove(e) {
    if (!layoutDrag || e.pointerId !== layoutDrag.pointerId) return;
    const d = layoutDrag;
    const dxPx = e.clientX - d.startX;
    const dyPx = e.clientY - d.startY;
    if (!d.moved && Math.abs(dxPx) < 2 && Math.abs(dyPx) < 2) return;
    d.moved = true;
    e.preventDefault();
    if (d.resizing) {
      const px = e.clientX - d.rect.left;
      const py = e.clientY - d.rect.top;
      const dist = Math.hypot(px - d.centerPxX, py - d.centerPxY);
      const s = snapScale(d.baseW, (d.startS * dist) / d.startDist, d.minS, d.maxS);
      setLayoutItem(d.id, d.startCx / W, d.startCy / H, s);
    } else {
      const dx = (dxPx / Math.max(1, d.rect.width)) * W;
      const dy = (dyPx / Math.max(1, d.rect.height)) * H;
      // Snap the part centre to the grid while moving.
      setLayoutItem(d.id, snapPos(d.startCx + dx, d.minX, d.maxX) / W, snapPos(d.startCy + dy, d.minY, d.maxY) / H, d.startS);
    }
  }

  function finishLayoutDrag(e) {
    if (!layoutDrag || (e && e.pointerId !== layoutDrag.pointerId)) return;
    const id = layoutDrag.id;
    layoutDrag = null;
    if (e) {
      try {
        lay.overlay.releasePointerCapture(e.pointerId);
      } catch {}
    }
    const el = layoutBoxes.get(id);
    if (el) el.classList.remove("dragging");
    syncLayoutUI();
  }

  function onLayoutKeyDown(e) {
    if (!layoutEditing) return;
    const el = e.target.closest ? e.target.closest(".lay-item") : null;
    if (!el) return;
    if (e.key === "Escape") {
      e.preventDefault();
      endLayoutEdit();
      return;
    }
    const id = el.dataset.item;
    const item = findLayoutItem(id);
    if (!item || !item.visible) return;
    // With snap on, an arrow key moves one grid step (Shift moves five) and
    // +/- resizes by one grid step.
    const step = snap.on ? snap.step * (e.shiftKey ? 5 : 1) : e.shiftKey ? 30 : 6;
    const grow = snap.on ? snap.step / item.baseW : 0.08;
    let cx = item.cx;
    let cy = item.cy;
    let s = item.s;
    let moved = true;
    if (e.key === "ArrowLeft") cx -= step;
    else if (e.key === "ArrowRight") cx += step;
    else if (e.key === "ArrowUp") cy -= step;
    else if (e.key === "ArrowDown") cy += step;
    else if (e.key === "+" || e.key === "=") {
      s = snapScale(item.baseW, Math.min(item.maxS, s + grow), item.minS, item.maxS);
      moved = false;
    } else if (e.key === "-" || e.key === "_") {
      s = snapScale(item.baseW, Math.max(item.minS, s - grow), item.minS, item.maxS);
      moved = false;
    } else return;
    e.preventDefault();
    layoutSelected = id;
    if (moved) setLayoutItem(id, snapPos(cx, item.minX, item.maxX) / W, snapPos(cy, item.minY, item.maxY) / H, s);
    else setLayoutItem(id, cx / W, cy / H, s);
  }

  if (!lay.bar || !lay.overlay) return syncLayoutUI;

  for (const id of LAYOUT_ORDER) {
    const el = document.createElement("div");
    el.className = "lay-item";
    el.dataset.item = id;
    el.hidden = true;
    el.setAttribute("role", "button");
    el.tabIndex = -1;
    const handle = document.createElement("span");
    handle.className = "lay-handle";
    handle.setAttribute("aria-hidden", "true");
    el.append(handle);
    lay.overlay.append(el);
    layoutBoxes.set(id, el);
  }
  lay.edit.addEventListener("click", () => {
    if (!state.premium) {
      if (state.match) openPremium();
      return;
    }
    if (layoutEditing) endLayoutEdit();
    else startLayoutEdit();
  });
  lay.reset.addEventListener("click", resetLayout);
  lay.snapBtn.addEventListener("click", () => {
    snap.on = !snap.on;
    saveSnap(snap);
    syncLayoutUI();
  });
  lay.snapStep.addEventListener("input", () => {
    // Use only amounts that are in range while typing; blur or Enter clamps the rest.
    const raw = lay.snapStep.value;
    const n = Math.round(Number(raw));
    if (raw === "" || !Number.isFinite(n) || n < SNAP_MIN || n > SNAP_MAX || n === snap.step) return;
    snap.step = n;
    saveSnap(snap);
    syncLayoutUI();
  });
  lay.snapStep.addEventListener("change", () => {
    const next = parseSnapStep(lay.snapStep.value);
    if (next != null) snap.step = next;
    lay.snapStep.value = String(snap.step);
    saveSnap(snap);
    syncLayoutUI();
  });
  lay.snapStep.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      lay.snapStep.blur();
    }
  });
  lay.overlay.addEventListener("pointerdown", onLayoutPointerDown);
  lay.overlay.addEventListener("pointermove", onLayoutPointerMove);
  lay.overlay.addEventListener("pointerup", finishLayoutDrag);
  lay.overlay.addEventListener("pointercancel", finishLayoutDrag);
  lay.overlay.addEventListener("lostpointercapture", finishLayoutDrag);
  lay.overlay.addEventListener("keydown", onLayoutKeyDown);
  lay.overlay.addEventListener("focusin", (e) => {
    const el = e.target.closest ? e.target.closest(".lay-item") : null;
    if (!layoutEditing || !el) return;
    const id = el.dataset.item;
    if (layoutSelected !== id) {
      layoutSelected = id;
      syncLayoutUI();
    }
  });

  return syncLayoutUI;
}
