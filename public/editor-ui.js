import { DEFAULT_CUSTOMIZATION, EDITOR_PRESETS, FONT_FAMILIES, normalizeCustomization } from "./customization.js";
import { hasSignatureFont } from "./formats.js";
import { openPremium } from "./auth-ui.js";
import { renderTo } from "./app.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function initCardEditor({ state, render, getLayoutItems, W, H }) {
  const root = document.getElementById("cardEditor");
  const openButton = document.getElementById("customizeBtn");
  if (!root || !openButton) return () => {};

  const controls = {
    close: document.getElementById("editorClose"),
    tabs: [...root.querySelectorAll("[data-editor-tab]")],
    panels: [...root.querySelectorAll("[data-editor-panel]")],
    backgroundColor: document.getElementById("editorBackgroundColor"),
    panelColor: document.getElementById("editorPanelColor"),
    accentColor: document.getElementById("editorAccentColor"),
    textColor: document.getElementById("editorTextColor"),
    homeColor: document.getElementById("editorHomeColor"),
    awayColor: document.getElementById("editorAwayColor"),
    teamColors: document.getElementById("editorTeamColors"),
    preview: document.getElementById("editorPreview"),
    font: document.getElementById("editorFont"),
    panelOpacity: document.getElementById("editorPanelOpacity"),
    overlay: document.getElementById("editorOverlay"),
    label: document.getElementById("editorLabel"),
    showLeagueLogo: document.getElementById("editorShowLeagueLogo"),
    scoreScale: document.getElementById("editorScoreScale"),
    panelOpacityValue: document.getElementById("editorPanelOpacityValue"),
    overlayValue: document.getElementById("editorOverlayValue"),
    scoreScaleValue: document.getElementById("editorScoreScaleValue"),
    layoutButton: document.getElementById("editorLayoutButton"),
    resetLayoutButton: document.getElementById("editorResetLayoutButton"),
    resetAppearanceButton: document.getElementById("editorResetAppearance"),
  };
  let expanded = false;
  let activeTab = "style";

  function customization() {
    state.customization = normalizeCustomization(state.customization);
    return state.customization;
  }

  function setCustomization(key, value) {
    state.customization = normalizeCustomization({ ...customization(), [key]: value });
    render();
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
      return;
    }
    openButton.hidden = false;
    openButton.textContent = state.premium ? (expanded ? "Close editor" : "Customize design") : "Customize with Premium";
    openButton.setAttribute("aria-expanded", String(expanded && state.premium === true));
    root.hidden = !expanded || state.premium !== true;
    if (root.hidden) return;

    renderTo(controls.preview);
    const c = customization();
    controls.backgroundColor.value = c.backgroundColor;
    controls.panelColor.value = c.panelColor;
    controls.accentColor.value = c.accentColor;
    controls.textColor.value = c.textColor;
    const splitFormat = state.format === "split";
    controls.homeColor.value = splitFormat ? c.splitHomeColor : c.homeColor;
    controls.awayColor.value = splitFormat ? c.splitAwayColor : c.awayColor;
    controls.teamColors.hidden = state.format !== "pitchside" && !splitFormat;
    const signature = hasSignatureFont(state.format);
    const signatureOption = controls.font.querySelector('option[value="signature"]');
    if (signatureOption) {
      signatureOption.hidden = !signature;
      signatureOption.disabled = !signature;
    }
    controls.font.value = signature && c.font === DEFAULT_CUSTOMIZATION.font ? "signature" : c.font;
    controls.panelOpacity.value = String(Math.round(c.panelOpacity * 100));
    controls.overlay.value = String(Math.round(c.overlay * 100));
    controls.label.value = c.label;
    controls.showLeagueLogo.checked = c.showLeagueLogo;
    controls.panelOpacityValue.value = `${Math.round(c.panelOpacity * 100)}%`;
    controls.overlayValue.value = `${Math.round(c.overlay * 100)}%`;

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

  for (const button of root.querySelectorAll("[data-editor-preset]")) {
    button.addEventListener("click", () => {
      const preset = EDITOR_PRESETS[button.dataset.editorPreset];
      if (!preset) return;
      state.customization = normalizeCustomization({ ...customization(), ...preset });
      render();
    });
  }

  for (const key of ["backgroundColor", "panelColor", "accentColor", "textColor"]) {
    controls[key].addEventListener("input", () => setCustomization(key, controls[key].value));
  }
  for (const key of ["homeColor", "awayColor"]) {
    controls[key].addEventListener("input", () => {
      const customizationKey = state.format === "split"
        ? `split${key === "homeColor" ? "Home" : "Away"}Color`
        : key;
      setCustomization(customizationKey, controls[key].value);
    });
  }
  controls.panelOpacity.addEventListener("input", () => {
    setCustomization("panelOpacity", Number(controls.panelOpacity.value) / 100);
  });
  controls.overlay.addEventListener("input", () => {
    setCustomization("overlay", Number(controls.overlay.value) / 100);
  });
  controls.label.addEventListener("input", () => setCustomization("label", controls.label.value));
  controls.showLeagueLogo.addEventListener("change", () => {
    setCustomization("showLeagueLogo", controls.showLeagueLogo.checked);
  });
  controls.font.addEventListener("change", async () => {
    const chosen = controls.font.value === "signature" ? DEFAULT_CUSTOMIZATION.font : controls.font.value;
    setCustomization("font", chosen);
    await document.fonts.load(`700 80px ${FONT_FAMILIES[chosen]}`);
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
    state.customization = { ...DEFAULT_CUSTOMIZATION };
    render();
  });

  setTab(activeTab);
  return sync;
}
