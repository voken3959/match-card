/* Card design picker: Classic is free, the Full Time design needs Premium. */
import { FORMATS, isPremiumFormat } from "./formats.js";
import { openPremium } from "./auth-ui.js";
import { iconSvg } from "./icons.js";

export function initDesignPicker({ state, render }) {
  const bar = document.getElementById("formatBar");
  const opts = document.getElementById("formatOpts");
  const note = document.getElementById("formatPremium");
  if (!bar || !opts) return () => {};

  function build() {
    opts.innerHTML = "";
    for (const f of FORMATS) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fmt-btn";
      b.dataset.fmt = f.id;
      const glyph = document.createElement("span");
      glyph.className = "fmt-glyph";
      glyph.setAttribute("aria-hidden", "true");
      const name = document.createElement("span");
      name.className = "fmt-name";
      name.textContent = f.name;
      const lock = document.createElement("span");
      lock.className = "fmt-lock";
      lock.setAttribute("aria-hidden", "true");
      lock.innerHTML = iconSvg("lock", 12);
      b.append(glyph, name, lock);
      b.addEventListener("click", () => pick(f.id));
      opts.append(b);
    }
  }

  function pick(id) {
    const info = FORMATS.find((f) => f.id === id);
    if (!info) return;
    if (state.premium !== true && isPremiumFormat(id)) {
      openPremium();
      return;
    }
    if (state.format === id) return;
    if (!state.designLayouts) state.designLayouts = {};
    if (state.layout && Object.keys(state.layout).length) state.designLayouts[state.format] = state.layout;
    else delete state.designLayouts[state.format];
    state.format = id;
    const saved = state.designLayouts[id];
    state.layout = saved ? { ...saved } : {};
    render();
  }

  function sync() {
    if (!state.match) {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
    const premium = state.premium === true;
    if (!premium) {
      if (isPremiumFormat(state.format)) state.format = "classic";
      state.layout = {};
      state.designLayouts = {};
    }
    bar.classList.toggle("is-free", !premium);
    if (note) {
      note.textContent = "3 free designs · 7 more with Premium";
      note.hidden = premium;
    }
    for (const b of opts.querySelectorAll(".fmt-btn")) {
      const id = b.dataset.fmt;
      const info = FORMATS.find((f) => f.id === id) || { hint: "" };
      const on = id === (premium ? state.format : "classic");
      const locked = !premium && info.premium;
      b.classList.toggle("active", on);
      b.classList.toggle("locked", locked);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.setAttribute("aria-label", locked ? `${info.hint}. Premium design` : info.hint);
      b.title = locked ? `${info.hint} (Premium)` : info.hint;
    }
  }

  build();
  return sync;
}
