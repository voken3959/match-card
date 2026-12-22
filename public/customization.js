export const DEFAULT_CUSTOMIZATION = Object.freeze({
  backgroundColor: "#0d1a14",
  panelColor: "#08080c",
  accentColor: "#f4ae3f",
  textColor: "#ffffff",
  homeColor: "#3d855c",
  awayColor: "#1c5b3d",
  splitHomeColor: "#3774a4",
  splitAwayColor: "#a64460",
  font: "pt-sans",
  panelOpacity: 0.44,
  overlay: 0.24,
  label: "",
  showLeagueLogo: true,
});

export const FONT_FAMILIES = Object.freeze({
  "pt-sans": '"PT Sans"',
  "space-grotesk": '"Space Grotesk"',
});

export const EDITOR_PRESETS = Object.freeze({
  original: {
    backgroundColor: "#0d1a14",
    panelColor: "#08080c",
    accentColor: "#f4ae3f",
    textColor: "#ffffff",
  },
  midnight: {
    backgroundColor: "#111426",
    panelColor: "#171a30",
    accentColor: "#a99aff",
    textColor: "#f7f5ff",
  },
  pitch: {
    backgroundColor: "#0b2118",
    panelColor: "#103b2b",
    accentColor: "#a5e5ad",
    textColor: "#f0fff2",
  },
  floodlight: {
    backgroundColor: "#21152a",
    panelColor: "#402339",
    accentColor: "#ffc27d",
    textColor: "#fff5e8",
  },
});

const HEX_COLOR = /^#[\da-f]{6}$/i;

export function normalizeCustomization(value) {
  const source = value && typeof value === "object" ? value : {};
  const result = { ...DEFAULT_CUSTOMIZATION };
  for (const key of [
    "backgroundColor", "panelColor", "accentColor", "textColor",
    "homeColor", "awayColor", "splitHomeColor", "splitAwayColor",
  ]) {
    if (typeof source[key] === "string" && HEX_COLOR.test(source[key])) {
      result[key] = source[key].toLowerCase();
    }
  }
  if (Object.hasOwn(FONT_FAMILIES, source.font)) result.font = source.font;
  if (Number.isFinite(source.panelOpacity)) result.panelOpacity = Math.max(0.15, Math.min(0.85, source.panelOpacity));
  if (Number.isFinite(source.overlay)) result.overlay = Math.max(0, Math.min(0.6, source.overlay));
  if (typeof source.label === "string") result.label = source.label.slice(0, 40);
  if (typeof source.showLeagueLogo === "boolean") result.showLeagueLogo = source.showLeagueLogo;
  return result;
}

export function getCustomization(state) {
  return state.premium === true
    ? normalizeCustomization(state.customization)
    : { ...DEFAULT_CUSTOMIZATION };
}

export function fontFamilyFor(font) {
  return FONT_FAMILIES[font] || FONT_FAMILIES["pt-sans"];
}

export function colorWithAlpha(hex, alpha) {
  const normalized = HEX_COLOR.test(hex) ? hex : DEFAULT_CUSTOMIZATION.accentColor;
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}
