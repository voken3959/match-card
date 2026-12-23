import {
  FORMAT_PRESETS, FORMAT_STYLE, FONT_FAMILIES, FONT_OPTIONS,
  defaultsForFormat, normalizeCustomization,
} from "./customization.js";
import { hasSignatureFont, winnerCrestColor } from "./formats.js";
import { openPremium } from "./auth-ui.js";
import { renderTo, loadFont } from "./app.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const SIGNATURE_KEYS = [
  "backgroundColor", "panelColor", "accentColor", "textColor", "homeColor", "awayColor",
  "splitHomeColor", "splitAwayColor", "secondaryColor", "accentFromCrest", "fadeFromCrest",
];

function styleSignature(c) {
  return JSON.stringify(SIGNATURE_KEYS.map((key) => c[key]));
}

export function initCardEditor({ state, render, getLayoutItems, W, H }) {
  const root = document.getElementById("cardEditor");
  const openButton = document.getElementById("customizeBtn");
  if (!root || !openButton) return () => {};

  const controls = {
    close: document.getElementById("editorClose"),
    tabs: [...root.querySelectorAll("[data-editor-tab]")],
    panels: [...root.querySelectorAll("[data-editor-panel]")],
    presets: document.getElementById("editorPresets"),
    styleControls: document.getElementById("editorStyleControls"),
    styleTitle: document.getElementById("editorStyleTitle"),
    styleDescription: document.getElementById("editorStyleDescription"),
    preview: document.getElementById("editorPreview"),
    font: document.getElementById("editorFont"),
    label: document.getElementById("editorLabel"),
    showLeagueLogo: document.getElementById("editorShowLeagueLogo"),
    scoreScale: document.getElementById("editorScoreScale"),
    scoreScaleValue: document.getElementById("editorScoreScaleValue"),
    layoutButton: document.getElementById("editorLayoutButton"),
    resetLayoutButton: document.getElementById("editorResetLayoutButton"),
    resetAppearanceButton: document.getElementById("editorResetAppearance"),
  };
  let expanded = false;
  let activeTab = "style";
  let renderedFormat = null;
  let presetButtons = [];
  let colorInputs = new Map();
  let toggleInputs = new Map();
  let rangeInputs = new Map();

  function buildFontOptions() {
    controls.font.replaceChildren();
    const signature = document.createElement("option");
    signature.value = "signature";
    signature.textContent = "Design signature";
    signature.hidden = true;
    controls.font.append(signature);
    const groups = new Map();
    for (const font of FONT_OPTIONS) {
      let group = groups.get(font.group);
      if (!group) {
        group = document.createElement("optgroup");
        group.label = font.group;
        groups.set(font.group, group);
        controls.font.append(group);
      }
      const option = document.createElement("option");
      option.value = font.key;
      option.textContent = font.label;
      group.append(option);
    }
  }

  function currentFormat() {
    return state.format || "classic";
  }

  function customization() {
    const format = currentFormat();
    if (!state.designCustomizations || typeof state.designCustomizations !== "object") {
      state.designCustomizations = {};
    }
    const c = normalizeCustomization(state.designCustomizations[format], format);
    state.customization = c;
    return c;
  }

  function saveCustomizationFor(format, value) {
    if (!state.designCustomizations || typeof state.designCustomizations !== "object") {
      state.designCustomizations = {};
    }
    const c = normalizeCustomization(value, format);
    state.designCustomizations[format] = c;
    if (currentFormat() === format) state.customization = c;
    return c;
  }

  function saveCustomization(value) {
    return saveCustomizationFor(currentFormat(), value);
  }

  function setCustomization(key, value) {
    saveCustomization({ ...customization(), [key]: value });
    render();
  }

  function autoColor(item, c) {
    if (item.autoKey && c[item.autoKey] && (item.key === "accentColor" || item.key === "secondaryColor")) {
      return winnerCrestColor(state, c[item.key]);
    }
    return c[item.key];
  }

  function presetValues(format, preset) {
    const values = preset.id === "original" ? {} : preset.values;
    return normalizeCustomization({ ...defaultsForFormat(format), ...values }, format);
  }

  // A colour preset changes colours only. Type, label, league logo, shading and
  // strength stay as the user set them.
  function applyPreset(format, preset) {
    const base = defaultsForFormat(format);
    const next = { ...customization() };
    for (const key of SIGNATURE_KEYS) next[key] = base[key];
    if (preset.id !== "original") Object.assign(next, preset.values);
    saveCustomization(next);
  }

  function paintSwatch(swatch, format, preset) {
    const eff = presetValues(format, preset);
    let accent = eff.accentColor;
    if (format === "matchday" && eff.accentFromCrest) accent = winnerCrestColor(state, eff.accentColor);
    swatch.style.setProperty("--swatch-bg", eff.backgroundColor);
    swatch.style.setProperty("--swatch-panel", eff.panelColor);
    swatch.style.setProperty("--swatch-accent", accent);
  }

  function buildPresets(format) {
    controls.presets.replaceChildren();
    presetButtons = [];
    const list = FORMAT_PRESETS[format] || FORMAT_PRESETS.classic;
    for (const preset of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "editor-preset";
      btn.dataset.presetId = preset.id;
      btn.setAttribute("aria-label", `${preset.label} preset`);
      const swatch = document.createElement("span");
      swatch.className = "preset-swatch";
      swatch.setAttribute("aria-hidden", "true");
      paintSwatch(swatch, format, preset);
      const label = document.createElement("span");
      label.textContent = preset.label;
      btn.append(swatch, label);
      btn.addEventListener("click", () => {
        applyPreset(format, preset);
        render();
      });
      controls.presets.append(btn);
      presetButtons.push({ btn, preset, swatch });
    }
  }

  function buildStyleControls(format) {
    const schema = FORMAT_STYLE[format] || FORMAT_STYLE.classic;
    controls.styleTitle.textContent = schema.title;
    controls.styleDescription.textContent = schema.description;
    controls.styleControls.replaceChildren();
    colorInputs = new Map();
    toggleInputs = new Map();
    rangeInputs = new Map();

    const grid = document.createElement("div");
    grid.className = "editor-color-grid";
    for (const item of schema.colors) {
      const id = `editorField-${item.key}`;
      const field = document.createElement("label");
      field.className = "editor-field editor-color-field";
      field.setAttribute("for", id);
      const title = document.createElement("span");
      title.className = "editor-field-title";
      title.textContent = item.label;
      const hint = document.createElement("span");
      hint.className = "editor-field-hint";
      hint.textContent = item.hint;
      const input = document.createElement("input");
      input.type = "color";
      input.id = id;
      input.value = "#000000";
      input.addEventListener("input", () => {
        const patch = { [item.key]: input.value };
        if (item.autoKey) patch[item.autoKey] = false;
        saveCustomization({ ...customization(), ...patch });
        render();
      });
      field.append(title, hint, input);
      grid.append(field);
      colorInputs.set(item.key, { input, item });
    }
    controls.styleControls.append(grid);

    for (const item of schema.toggles || []) {
      const id = `editorToggle-${item.key}`;
      const field = document.createElement("label");
      field.className = "editor-toggle";
      field.setAttribute("for", id);
      const copy = document.createElement("span");
      copy.className = "editor-toggle-copy";
      const title = document.createElement("span");
      title.className = "editor-field-title";
      title.textContent = item.label;
      const hint = document.createElement("span");
      hint.className = "editor-field-hint";
      hint.textContent = item.hint;
      copy.append(title, hint);
      const input = document.createElement("input");
      input.type = "checkbox";
      input.id = id;
      const swatch = document.createElement("span");
      swatch.className = "editor-switch";
      swatch.setAttribute("aria-hidden", "true");
      input.addEventListener("change", () => {
        saveCustomization({ ...customization(), [item.key]: input.checked });
        render();
      });
      field.append(copy, input, swatch);
      controls.styleControls.append(field);
      toggleInputs.set(item.key, { input, item });
    }

    for (const item of schema.ranges || []) {
      const id = `editorField-${item.key}`;
      const wrap = document.createElement("div");
      wrap.className = "editor-range-field";
      const head = document.createElement("div");
      head.className = "editor-range-heading";
      const label = document.createElement("label");
      label.setAttribute("for", id);
      label.textContent = item.label;
      const out = document.createElement("output");
      out.setAttribute("for", id);
      out.id = `${id}Value`;
      head.append(label, out);
      const input = document.createElement("input");
      input.type = "range";
      input.id = id;
      input.min = String(item.min);
      input.max = String(item.max);
      input.step = "1";
      const hint = document.createElement("p");
      hint.className = "editor-field-hint";
      hint.textContent = item.hint;
      input.addEventListener("input", () => {
        saveCustomization({ ...customization(), [item.key]: Number(input.value) / 100 });
        render();
      });
      wrap.append(head, input, hint);
      controls.styleControls.append(wrap);
      rangeInputs.set(item.key, { input, out, item });
    }
  }

  function setTab(id, focus = false) {
    if (!controls.tabs.some((tab) => tab.dataset.editorTab === id)) return;
    activeTab = id;
    for (const tab of controls.tabs) {
      const selected = tab.dataset.editorTab === id;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    }
    for (const panel of controls.panels) {
      panel.hidden = panel.dataset.editorPanel !== id;
    }
  }

  function sync() {
    if (!state.match) {
      openButton.hidden = true;
      root.hidden = true;
      openButton.setAttribute("aria-expanded", "false");
      renderedFormat = null;
      return;
    }
    openButton.hidden = false;
    openButton.textContent = state.premium ? (expanded ? "Close editor" : "Customize design") : "Customize with Premium";
    openButton.setAttribute("aria-expanded", String(expanded && state.premium === true));
    root.hidden = !expanded || state.premium !== true;
    if (root.hidden) return;

    const format = currentFormat();
    if (renderedFormat !== format) {
      renderedFormat = format;
      buildPresets(format);
      buildStyleControls(format);
    }
    const c = customization();
    renderTo(controls.preview);

    const signature = hasSignatureFont(format);
    const ptOption = controls.font.querySelector('option[value="pt-sans"]');
    const sigOption = controls.font.querySelector('option[value="signature"]');
    if (ptOption) {
      ptOption.hidden = signature;
      ptOption.disabled = signature;
    }
    if (sigOption) {
      sigOption.hidden = !signature;
      sigOption.disabled = !signature;
    }
    controls.font.value = signature && c.font === "pt-sans" ? "signature" : c.font;

    for (const [key, { input, item }] of colorInputs) {
      input.value = autoColor(item, c);
    }
    for (const [key, { input }] of toggleInputs) {
      input.checked = Boolean(c[key]);
    }
    for (const [key, { input, out, item }] of rangeInputs) {
      const pct = Math.round(c[key] * 100);
      input.value = String(pct);
      out.value = `${pct}%`;
    }

    const currentStyle = styleSignature(c);
    for (const entry of presetButtons) {
      paintSwatch(entry.swatch, format, entry.preset);
      const on = styleSignature(presetValues(format, entry.preset)) === currentStyle;
      entry.btn.classList.toggle("active", on);
      entry.btn.setAttribute("aria-pressed", String(on));
    }

    controls.label.value = c.label;
    controls.showLeagueLogo.checked = c.showLeagueLogo;
    const score = getLayoutItems().find((item) => item.id === "score");
    const scale = score ? score.s : 1;
    controls.scoreScale.value = String(Math.round(clamp(scale, 0.5, 1.8) * 100));
    controls.scoreScaleValue.value = `${controls.scoreScale.value}%`;
  }

  openButton.addEventListener("click", () => {
    if (!state.premium) {
      openPremium();
      return;
    }
    expanded = !expanded;
    setTab(activeTab);
    sync();
    if (expanded) root.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  controls.close.addEventListener("click", () => {
    expanded = false;
    sync();
    openButton.focus({ preventScroll: true });
  });

  for (const tab of controls.tabs) {
    tab.addEventListener("click", () => setTab(tab.dataset.editorTab));
    tab.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const index = controls.tabs.indexOf(tab);
      const next = event.key === "Home" ? 0
        : event.key === "End" ? controls.tabs.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : controls.tabs.length - 1)) % controls.tabs.length;
      setTab(controls.tabs[next].dataset.editorTab, true);
    });
  }

  controls.label.addEventListener("input", () => setCustomization("label", controls.label.value));
  controls.showLeagueLogo.addEventListener("change", () => {
    setCustomization("showLeagueLogo", controls.showLeagueLogo.checked);
  });
  controls.font.addEventListener("change", async () => {
    const chosen = controls.font.value === "signature" ? "pt-sans" : controls.font.value;
    if (!Object.hasOwn(FONT_FAMILIES, chosen)) return;
    // Save against the design that was open when the font was picked. If the
    // user switches design or resets the look while the font loads, that
    // change must win.
    const format = currentFormat();
    const base = normalizeCustomization(state.designCustomizations?.[format], format);
    saveCustomizationFor(format, { ...base, font: chosen });
    render();
    await loadFont(chosen);
    if (currentFormat() !== format) return;
    const saved = normalizeCustomization(state.designCustomizations?.[format], format);
    if (saved.font !== chosen) return;
    render();
  });
  controls.scoreScale.addEventListener("input", () => {
    const item = getLayoutItems().find((part) => part.id === "score");
    if (!item) return;
    const scale = clamp(Number(controls.scoreScale.value) / 100, item.minS, item.maxS);
    state.layout = {
      ...state.layout,
      score: { x: item.cx / W, y: item.cy / H, s: scale },
    };
    render();
  });
  controls.layoutButton.addEventListener("click", () => {
    document.getElementById("layoutEdit").click();
  });
  controls.resetLayoutButton.addEventListener("click", () => {
    const reset = document.getElementById("layoutReset");
    if (!reset.hidden) reset.click();
  });
  controls.resetAppearanceButton.addEventListener("click", () => {
    saveCustomization(defaultsForFormat(currentFormat()));
    render();
  });

  buildFontOptions();
  setTab(activeTab);
  return sync;
}
