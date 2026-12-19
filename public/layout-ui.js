/* Premium layout editor: drag to move, corner dot to resize. */
import { LAYOUT_ORDER } from "./layout.js";
import { openPremium } from "./auth-ui.js";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function initLayoutEditor({ canvas, state, W, H, getLayoutItems, render }) {
  const lay = {
    bar: document.getElementById("layoutBar"),
    hint: document.getElementById("layoutHint"),
    edit: document.getElementById("layoutEdit"),
    reset: document.getElementById("layoutReset"),
    overlay: document.getElementById("layoutOverlay"),
  };
  const layoutBoxes = new Map();
  let layoutEditing = false;
  let layoutSelected = null;
  let layoutDrag = null;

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
      lay.edit.setAttribute("aria-label", "Use with Premium to move and resize any part of the card");
      lay.hint.textContent = "Move and resize any part of the card.";
      lay.reset.hidden = true;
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
      : "Move and resize any part of the card.";
    lay.reset.hidden = !layoutEditing || !hasCustomLayout();
    lay.overlay.hidden = !layoutEditing;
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
      const s = clamp((d.startS * dist) / d.startDist, d.minS, d.maxS);
      setLayoutItem(d.id, d.startCx / W, d.startCy / H, s);
    } else {
      const dx = (dxPx / Math.max(1, d.rect.width)) * W;
      const dy = (dyPx / Math.max(1, d.rect.height)) * H;
      const cx = clamp(d.startCx + dx, d.minX, d.maxX);
      const cy = clamp(d.startCy + dy, d.minY, d.maxY);
      setLayoutItem(d.id, cx / W, cy / H, d.startS);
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
    const step = e.shiftKey ? 30 : 6;
    let cx = item.cx;
    let cy = item.cy;
    let s = item.s;
    let used = true;
    if (e.key === "ArrowLeft") cx -= step;
    else if (e.key === "ArrowRight") cx += step;
    else if (e.key === "ArrowUp") cy -= step;
    else if (e.key === "ArrowDown") cy += step;
    else if (e.key === "+" || e.key === "=") s = Math.min(item.maxS, s + 0.08);
    else if (e.key === "-" || e.key === "_") s = Math.max(item.minS, s - 0.08);
    else used = false;
    if (!used) return;
    e.preventDefault();
    layoutSelected = id;
    cx = clamp(cx, item.minX, item.maxX);
    cy = clamp(cy, item.minY, item.maxY);
    setLayoutItem(id, cx / W, cy / H, s);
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
