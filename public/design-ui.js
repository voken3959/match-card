/* Design gallery with live previews for every available template. */
import { FORMATS, isPremiumFormat } from "./formats.js";
import { getCustomization } from "./customization.js";
import { openPremium } from "./auth-ui.js";
import { renderFormatPreview, loadFont } from "./app.js";

export function initDesignPicker({ state, render }) {
  const bar = document.getElementById("formatBar");
  const currentName = document.getElementById("formatCurrentName");
  const browse = document.getElementById("designBrowseBtn");
  const count = document.getElementById("designCount");
  const note = document.getElementById("formatPremium");
  const dialog = document.getElementById("designGalleryDialog");
  const close = document.getElementById("designGalleryClose");
  const grid = document.getElementById("designGalleryGrid");
  const search = document.getElementById("designGallerySearch");
  const filters = document.getElementById("designGalleryFilters");
  const empty = document.getElementById("designGalleryEmpty");
  const resultCount = document.getElementById("designGalleryCount");
  if (!bar || !browse || !dialog || !grid) return () => {};

  const freeCount = FORMATS.filter((format) => !format.premium).length;
  const premiumCount = FORMATS.length - freeCount;
  let activeFilter = "all";

  function applyFilters() {
    const query = search?.value.trim().toLocaleLowerCase() || "";
    let visible = 0;
    for (const card of grid.querySelectorAll(".design-gallery-card")) {
      const matchesFilter = activeFilter === "all" || card.dataset.access === activeFilter;
      const matchesQuery = !query || card.dataset.search.includes(query);
      card.hidden = !matchesFilter || !matchesQuery;
      if (!card.hidden) visible += 1;
    }
    if (empty) empty.hidden = visible > 0;
    if (resultCount) resultCount.textContent = `${visible} ${visible === 1 ? "design" : "designs"}`;
  }

  function buildGallery() {
    grid.replaceChildren();
    for (const format of FORMATS) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "design-gallery-card";
      card.dataset.design = format.id;
      card.dataset.access = format.premium ? "premium" : "free";
      card.dataset.search = `${format.name} ${format.hint}`.toLocaleLowerCase();
      card.setAttribute("aria-pressed", "false");

      const preview = document.createElement("canvas");
      preview.className = "design-gallery-preview";
      preview.width = 320;
      preview.height = 400;
      preview.setAttribute("aria-hidden", "true");

      const details = document.createElement("span");
      details.className = "design-gallery-details";
      const heading = document.createElement("span");
      heading.className = "design-gallery-heading";
      const name = document.createElement("span");
      name.className = "design-gallery-name";
      name.textContent = format.name;
      const badge = document.createElement("span");
      badge.className = `design-gallery-badge${format.premium ? " premium" : ""}`;
      badge.textContent = format.premium ? "Premium" : "Free";
      heading.append(name, badge);

      const description = document.createElement("span");
      description.className = "design-gallery-description";
      description.textContent = format.hint.split(": ").slice(1).join(": ");
      const action = document.createElement("span");
      action.className = "design-gallery-action";
      action.textContent = "Use design";
      details.append(heading, description, action);
      card.append(preview, details);
      card.addEventListener("click", () => pick(format.id));
      grid.append(card);
    }
    applyFilters();
  }

  function drawPreviews() {
    // Draw every preview straight away with the loaded fonts, then refresh
    // each tile as soon as its own saved typeface arrives. One slow font never
    // leaves the whole gallery blank.
    for (const card of grid.querySelectorAll(".design-gallery-card")) {
      const preview = card.querySelector("canvas");
      if (!preview) continue;
      const format = card.dataset.design;
      renderFormatPreview(format, preview);
      const chosen = getCustomization({ ...state, premium: true }, format);
      loadFont(chosen.font).then(() => {
        const current = getCustomization({ ...state, premium: true }, format);
        if (preview.isConnected && current.font === chosen.font) renderFormatPreview(format, preview);
      });
    }
  }

  async function pick(id) {
    const info = FORMATS.find((format) => format.id === id);
    if (!info) return;
    if (state.premium !== true && isPremiumFormat(id)) {
      dialog.close();
      openPremium();
      return;
    }
    if (state.format === id) {
      dialog.close();
      return;
    }
    const chosen = getCustomization({ ...state, premium: true }, id);
    if (!state.designLayouts) state.designLayouts = {};
    if (!state.designCustomizations || typeof state.designCustomizations !== "object") {
      state.designCustomizations = {};
    }
    if (!state.designCustomizations[id]) state.designCustomizations[id] = {};
    if (state.layout && Object.keys(state.layout).length) state.designLayouts[state.format] = state.layout;
    else delete state.designLayouts[state.format];
    state.format = id;
    const saved = state.designLayouts[id];
    state.layout = saved ? { ...saved } : {};
    dialog.close();
    render();
    await loadFont(chosen.font);
    if (state.format !== id) return;
    const current = getCustomization({ ...state, premium: true }, id);
    if (current.font === chosen.font) render();
  }

  browse.addEventListener("click", () => {
    drawPreviews();
    if (!dialog.open) dialog.showModal();
  });
  close?.addEventListener("click", () => dialog.close());
  search?.addEventListener("input", applyFilters);
  filters?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-design-filter]");
    if (!button) return;
    activeFilter = button.dataset.designFilter;
    for (const option of filters.querySelectorAll("[data-design-filter]")) {
      option.setAttribute("aria-pressed", option === button ? "true" : "false");
    }
    applyFilters();
  });

  buildGallery();
  if (note) note.textContent = `${freeCount} free design${freeCount === 1 ? "" : "s"} · ${premiumCount} with Premium`;

  function sync() {
    if (!state.match) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const premium = state.premium === true;
    if (!premium) {
      if (isPremiumFormat(state.format) || !FORMATS.some((format) => format.id === state.format)) {
        state.format = "classic";
      }
      state.layout = {};
      state.designLayouts = {};
    }
    const selected = FORMATS.find((format) => format.id === state.format) || FORMATS[0];
    if (currentName) currentName.textContent = selected.name;
    if (count) count.textContent = `${FORMATS.length}`;
    if (note) note.hidden = premium;
    for (const card of grid.querySelectorAll(".design-gallery-card")) {
      const selectedCard = card.dataset.design === selected.id;
      card.classList.toggle("selected", selectedCard);
      card.setAttribute("aria-pressed", selectedCard ? "true" : "false");
      const action = card.querySelector(".design-gallery-action");
      if (action) action.textContent = selectedCard ? "Currently selected" : "Use design";
    }
  }

  return sync;
}
