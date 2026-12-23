const BASE_DEFAULTS = Object.freeze({
  backgroundColor: "#0d1a14",
  panelColor: "#08080c",
  accentColor: "#f4ae3f",
  textColor: "#ffffff",
  homeColor: "#3d855c",
  awayColor: "#1c5b3d",
  splitHomeColor: "#3774a4",
  splitAwayColor: "#a64460",
  secondaryColor: "#ffffff",
  font: "pt-sans",
  panelOpacity: 0.44,
  overlay: 0.24,
  label: "",
  showLeagueLogo: true,
  accentFromCrest: false,
  fadeFromCrest: false,
});

export const DEFAULT_CUSTOMIZATION = BASE_DEFAULTS;

// Classic keeps the original defaults. Every other design starts with its own
// colours, so opening its controls shows the real starting look.
export const FORMAT_DEFAULTS = Object.freeze({
  classic: BASE_DEFAULTS,
  headline: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#05080f",
    panelColor: "#05080f",
    accentColor: "#2388ff",
    secondaryColor: "#2388ff",
    textColor: "#ffffff",
    panelOpacity: 0.9,
  }),
  fulltime: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#160f2e",
    panelColor: "#463694",
    accentColor: "#b0a0fa",
    secondaryColor: "#b0a0fa",
    panelOpacity: 0.88,
  }),
  split: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#0b1120",
    panelColor: "#0c1322",
    accentColor: "#ffffff",
    splitHomeColor: "#3774a4",
    splitAwayColor: "#a64460",
    panelOpacity: 0.9,
  }),
  derby: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#1a0f22",
    panelColor: "#4d324f",
    accentColor: "#9a8cff",
    homeColor: "#578cc2",
    awayColor: "#ba4963",
    secondaryColor: "#9a8cff",
    panelOpacity: 0.9,
  }),
  matchday: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#1c0709",
    panelColor: "#0d0d0f",
    accentColor: "#dc2028",
    secondaryColor: "#0d0d0f",
    panelOpacity: 0.9,
    accentFromCrest: true,
  }),
  golazo: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#06255f",
    panelColor: "#1449b8",
    accentColor: "#ffd447",
    secondaryColor: "#1f7dff",
    panelOpacity: 0.86,
  }),
  glasshouse: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#240c14",
    panelColor: "#5a2033",
    accentColor: "#f1c56b",
    secondaryColor: "#7a2e46",
    textColor: "#fff7f2",
    panelOpacity: 0.62,
  }),
  scorebar: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#0f1113",
    panelColor: "#18191c",
    accentColor: "#ffffff",
    secondaryColor: "#d0001b",
    panelOpacity: 0.78,
    fadeFromCrest: true,
  }),
  crestline: Object.freeze({
    ...BASE_DEFAULTS,
    backgroundColor: "#1c0a0e",
    panelColor: "#0c0608",
    accentColor: "#d92f2a",
    secondaryColor: "#0c0608",
    panelOpacity: 0.42,
  }),
});

export function defaultsForFormat(format) {
  return FORMAT_DEFAULTS[format] || DEFAULT_CUSTOMIZATION;
}

// Each design has its own style controls. Labels and hints explain what each
// control changes in that design.
export const FORMAT_STYLE = Object.freeze({
  classic: {
    title: "Shape the classic card",
    description: "Set the colours, panel strength and photo shade for Classic.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Panel", hint: "Score and detail panel" },
      { key: "accentColor", label: "Accent", hint: "Highlight lines and labels" },
      { key: "textColor", label: "Text", hint: "Score and labels" },
    ],
    toggles: [],
    ranges: [
      { key: "panelOpacity", label: "Panel strength", min: 10, max: 100, hint: "Shade strength of the score panel." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  headline: {
    title: "Tune the headline",
    description: "Set the divider lines, lower shade and text for Headline.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Lower shade", hint: "Dark fade behind the score and scorers" },
      { key: "accentColor", label: "Divider lines", hint: "Lines above and below the score" },
      { key: "textColor", label: "Text", hint: "Score, names and minutes" },
    ],
    toggles: [],
    ranges: [
      { key: "panelOpacity", label: "Shade strength", min: 10, max: 100, hint: "Strength of the lower fade over the photo." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  fulltime: {
    title: "Tune the full-time wave",
    description: "Set the wave colour, glow and text for Full Time.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Wave colour", hint: "Slanted lower sheet" },
      { key: "accentColor", label: "Wave glow", hint: "Light streak on the wave" },
      { key: "textColor", label: "Text", hint: "Score and labels" },
    ],
    toggles: [],
    ranges: [
      { key: "panelOpacity", label: "Wave strength", min: 10, max: 100, hint: "Opacity of the slanted wave." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  split: {
    title: "Colour each half",
    description: "Give the home and away sides their own colours on Split Score.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Panel base", hint: "Dark panel under the sides" },
      { key: "splitHomeColor", label: "Home side", hint: "Left side of the panel" },
      { key: "splitAwayColor", label: "Away side", hint: "Right side of the panel" },
      { key: "textColor", label: "Text", hint: "Score, names and outline" },
    ],
    toggles: [],
    ranges: [
      { key: "panelOpacity", label: "Panel strength", min: 10, max: 100, hint: "Strength of the panel and side colours." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  derby: {
    title: "Colour the rivalry",
    description: "Set both team sides, the wave colour and glow for Derby.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Wave colour", hint: "Slanted lower sheet" },
      { key: "homeColor", label: "Home side", hint: "Left band and home tile" },
      { key: "awayColor", label: "Away side", hint: "Right band and away tile" },
      { key: "accentColor", label: "Glow", hint: "Soft light over the card" },
      { key: "textColor", label: "Text", hint: "Score and labels" },
    ],
    toggles: [],
    ranges: [
      { key: "panelOpacity", label: "Wave strength", min: 10, max: 100, hint: "Opacity of the wave and team bands." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  matchday: {
    title: "Match the winner",
    description: "The winning team's crest colour drives the tiles, glow and lower shade.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Crest tiles", hint: "Tile fill and lower shade" },
      { key: "accentColor", label: "Winner colour", hint: "Corner slashes, glow and shade", autoKey: "accentFromCrest" },
      { key: "textColor", label: "Text", hint: "Score, names and league mark" },
    ],
    toggles: [
      { key: "accentFromCrest", label: "Use the winner's crest colour", hint: "When on, the picker shows the winner's colour. Pick another colour to turn this off." },
    ],
    ranges: [
      { key: "panelOpacity", label: "Panel strength", min: 10, max: 100, hint: "Strength of the lower shade and crest tiles." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  golazo: {
    title: "Tune the broadcast",
    description: "Set the lower panel, pill, goal times and text for Golazo.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Lower panel", hint: "Broadcast gradient base" },
      { key: "secondaryColor", label: "Pill and glow", hint: "Status pill and soft glow" },
      { key: "accentColor", label: "Goal time colour", hint: "Scorer minutes" },
      { key: "textColor", label: "Text", hint: "Score, names and pill text" },
    ],
    toggles: [],
    ranges: [
      { key: "panelOpacity", label: "Panel strength", min: 10, max: 100, hint: "Opacity of the lower broadcast panel and glow." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  glasshouse: {
    title: "Tint the glass",
    description: "Pick a glass colour that fits the photo. Text and rows adapt to stay readable.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Glass tint", hint: "Frosted panel colour" },
      { key: "accentColor", label: "Label colour", hint: "Status label under the score" },
      { key: "textColor", label: "Text", hint: "Score and scorer rows" },
    ],
    toggles: [],
    ranges: [
      { key: "panelOpacity", label: "Glass strength", min: 10, max: 100, hint: "Opacity of the tinted glass over the photo." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  scorebar: {
    title: "Colour the scorebar",
    description: "Set the bar, score colour and the winner-colour fade at the bottom.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Score bar", hint: "Rounded score bar fill" },
      { key: "accentColor", label: "Score colour", hint: "Score numerals" },
      { key: "secondaryColor", label: "Winner fade", hint: "Bottom fade colour", autoKey: "fadeFromCrest" },
      { key: "textColor", label: "Text", hint: "Status and scorer rows" },
    ],
    toggles: [
      { key: "fadeFromCrest", label: "Fade with the winner's crest colour", hint: "When on, the bottom fade follows the winner's colour. Pick another colour to turn this off." },
    ],
    ranges: [
      { key: "panelOpacity", label: "Bar and fade strength", min: 10, max: 100, hint: "Opacity of the score bar and winner-colour fade." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
  crestline: {
    title: "Set the glow and tiles",
    description: "Colours for the outlined crest tiles, glow and serif scorer rows.",
    colors: [
      { key: "backgroundColor", label: "Background", hint: "Base design colour" },
      { key: "panelColor", label: "Crest tiles", hint: "Tile fill and lower shade" },
      { key: "accentColor", label: "Glow colour", hint: "Corner glow behind the tiles" },
      { key: "textColor", label: "Text and borders", hint: "Score, borders and names" },
    ],
    toggles: [],
    ranges: [
      { key: "panelOpacity", label: "Tile and shade strength", min: 10, max: 100, hint: "Opacity of the crest tiles and lower shade." },
      { key: "overlay", label: "Photo shade", min: 0, max: 60, hint: "Add contrast over the background photo." },
    ],
  },
});

// Curated looks for each design. Every preset is built on that design's own
// starting colours, so switching a look never drags another design's palette in.
export const FORMAT_PRESETS = Object.freeze({
  classic: [
    { id: "original", label: "Original", values: {} },
    { id: "midnight", label: "Midnight", values: { backgroundColor: "#111426", panelColor: "#171a30", accentColor: "#a99aff", textColor: "#f7f5ff" } },
    { id: "pitch", label: "Pitch", values: { backgroundColor: "#0b2118", panelColor: "#103b2b", accentColor: "#a5e5ad", textColor: "#f0fff2" } },
    { id: "floodlight", label: "Floodlight", values: { backgroundColor: "#21152a", panelColor: "#402339", accentColor: "#ffc27d", textColor: "#fff5e8" } },
  ],
  headline: [
    { id: "original", label: "Blue", values: {} },
    { id: "emerald", label: "Emerald", values: { backgroundColor: "#04100d", panelColor: "#04100d", accentColor: "#1fcf91" } },
    { id: "ruby", label: "Ruby", values: { backgroundColor: "#12060a", panelColor: "#12060a", accentColor: "#ff4656" } },
    { id: "gold", label: "Gold", values: { backgroundColor: "#100d05", panelColor: "#100d05", accentColor: "#f5b83d" } },
  ],
  fulltime: [
    { id: "original", label: "Original", values: {} },
    { id: "midnight", label: "Midnight", values: { backgroundColor: "#0c1024", panelColor: "#263a85", accentColor: "#91b4ff", textColor: "#f5f8ff" } },
    { id: "emerald", label: "Emerald", values: { backgroundColor: "#071c15", panelColor: "#16624c", accentColor: "#9be3bd", textColor: "#f2fff8" } },
    { id: "sunset", label: "Sunset", values: { backgroundColor: "#26101a", panelColor: "#8f3c42", accentColor: "#ffc27d", textColor: "#fff7ee" } },
  ],
  split: [
    { id: "original", label: "Original", values: {} },
    { id: "emerald", label: "Emerald", values: { backgroundColor: "#071c15", panelColor: "#0b1a16", splitHomeColor: "#2f8f6b", splitAwayColor: "#b28b3e" } },
    { id: "royal", label: "Royal", values: { backgroundColor: "#080f20", panelColor: "#101b33", splitHomeColor: "#3558b5", splitAwayColor: "#b4485f" } },
    { id: "violet", label: "Violet", values: { backgroundColor: "#150e24", panelColor: "#1d1433", splitHomeColor: "#7b5cd6", splitAwayColor: "#c0568f" } },
  ],
  derby: [
    { id: "original", label: "Original", values: {} },
    { id: "emerald", label: "Emerald", values: { backgroundColor: "#07140f", panelColor: "#204b3d", homeColor: "#2f9a77", awayColor: "#d1a23a" } },
    { id: "ember", label: "Ember", values: { backgroundColor: "#1e0d0e", panelColor: "#5a2a2f", homeColor: "#dd7a34", awayColor: "#c23d4d" } },
    { id: "electric", label: "Electric", values: { backgroundColor: "#0b0c24", panelColor: "#32306e", homeColor: "#3b8bea", awayColor: "#9a5cf0" } },
  ],
  matchday: [
    { id: "original", label: "Original", values: {} },
    { id: "emerald", label: "Emerald", values: { backgroundColor: "#05130f", panelColor: "#0b1412", accentColor: "#10b981", accentFromCrest: false } },
    { id: "royal", label: "Royal", values: { backgroundColor: "#050b1a", panelColor: "#0b1020", accentColor: "#2f7df6", accentFromCrest: false } },
    { id: "amber", label: "Amber", values: { backgroundColor: "#1a1004", panelColor: "#17120a", accentColor: "#f59e0b", accentFromCrest: false } },
  ],
  golazo: [
    { id: "original", label: "Broadcast blue", values: {} },
    { id: "forest", label: "Forest", values: { backgroundColor: "#041f1a", panelColor: "#0f5a44", secondaryColor: "#1fa87a", accentColor: "#f4e04d" } },
    { id: "violet", label: "Violet", values: { backgroundColor: "#140a2b", panelColor: "#4a2bb5", secondaryColor: "#7c5cff", accentColor: "#ffd447" } },
    { id: "crimson", label: "Crimson", values: { backgroundColor: "#260812", panelColor: "#9d1c32", secondaryColor: "#e63950", accentColor: "#ffd86b" } },
  ],
  glasshouse: [
    { id: "original", label: "Burgundy", values: {} },
    { id: "emerald", label: "Emerald", values: { backgroundColor: "#071b15", panelColor: "#15523f", accentColor: "#f0d48a", textColor: "#f2fbf6" } },
    { id: "midnight", label: "Midnight", values: { backgroundColor: "#080f20", panelColor: "#1f3560", accentColor: "#bcd2ff", textColor: "#f3f7ff" } },
    { id: "plum", label: "Plum", values: { backgroundColor: "#160a21", panelColor: "#4b2a63", accentColor: "#f0c9ff", textColor: "#fbf5ff" } },
  ],
  scorebar: [
    { id: "original", label: "White", values: {} },
    { id: "cyan", label: "Cyan", values: { backgroundColor: "#0b1417", panelColor: "#132025", accentColor: "#5fe3f2" } },
    { id: "amber", label: "Amber", values: { backgroundColor: "#17130c", panelColor: "#211b12", accentColor: "#ffc857" } },
    { id: "rose", label: "Rose", values: { backgroundColor: "#160d12", panelColor: "#21131b", accentColor: "#ff7a9c" } },
  ],
  crestline: [
    { id: "original", label: "Original", values: {} },
    { id: "emerald", label: "Emerald", values: { backgroundColor: "#06130f", panelColor: "#07120e", accentColor: "#10b981" } },
    { id: "cobalt", label: "Cobalt", values: { backgroundColor: "#060b1a", panelColor: "#070b14", accentColor: "#3b82f6" } },
    { id: "gold", label: "Gold", values: { backgroundColor: "#151006", panelColor: "#100c05", accentColor: "#f5b83d" } },
  ],
});

export const FONT_OPTIONS = Object.freeze([
  { key: "pt-sans", label: "PT Sans · Classic", family: "PT Sans", group: "Sans" },
  { key: "space-grotesk", label: "Space Grotesk · Modern", family: "Space Grotesk", group: "Sans" },
  { key: "inter", label: "Inter", family: "Inter", group: "Sans" },
  { key: "manrope", label: "Manrope", family: "Manrope", group: "Sans" },
  { key: "outfit", label: "Outfit", family: "Outfit", group: "Sans" },
  { key: "plus-jakarta-sans", label: "Plus Jakarta Sans", family: "Plus Jakarta Sans", group: "Sans" },
  { key: "urbanist", label: "Urbanist", family: "Urbanist", group: "Sans" },
  { key: "dm-sans", label: "DM Sans", family: "DM Sans", group: "Sans" },
  { key: "figtree", label: "Figtree", family: "Figtree", group: "Sans" },
  { key: "red-hat-display", label: "Red Hat Display", family: "Red Hat Display", group: "Sans" },
  { key: "rubik", label: "Rubik", family: "Rubik", group: "Sans" },
  { key: "archivo", label: "Archivo", family: "Archivo", group: "Sans" },
  { key: "anton", label: "Anton", family: "Anton", group: "Display" },
  { key: "archivo-black", label: "Archivo Black", family: "Archivo Black", group: "Display" },
  { key: "russo-one", label: "Russo One", family: "Russo One", group: "Display" },
  { key: "bungee", label: "Bungee", family: "Bungee", group: "Display" },
  { key: "graduate", label: "Graduate", family: "Graduate", group: "Display" },
  { key: "permanent-marker", label: "Permanent Marker", family: "Permanent Marker", group: "Display" },
  { key: "oswald", label: "Oswald", family: "Oswald", group: "Condensed & Sport" },
  { key: "bebas-neue", label: "Bebas Neue", family: "Bebas Neue", group: "Condensed & Sport" },
  { key: "teko", label: "Teko", family: "Teko", group: "Condensed & Sport" },
  { key: "rajdhani", label: "Rajdhani", family: "Rajdhani", group: "Condensed & Sport" },
  { key: "orbitron", label: "Orbitron", family: "Orbitron", group: "Condensed & Sport" },
  { key: "exo-2", label: "Exo 2", family: "Exo 2", group: "Condensed & Sport" },
  { key: "chakra-petch", label: "Chakra Petch", family: "Chakra Petch", group: "Condensed & Sport" },
  { key: "playfair-display", label: "Playfair Display", family: "Playfair Display", group: "Serif" },
  { key: "libre-baskerville", label: "Libre Baskerville", family: "Libre Baskerville", group: "Serif" },
  { key: "fraunces", label: "Fraunces", family: "Fraunces", group: "Serif" },
  { key: "dm-serif-display", label: "DM Serif Display", family: "DM Serif Display", group: "Serif" },
  { key: "cinzel", label: "Cinzel", family: "Cinzel", group: "Serif" },
  { key: "abril-fatface", label: "Abril Fatface", family: "Abril Fatface", group: "Serif" },
  { key: "jetbrains-mono", label: "JetBrains Mono", family: "JetBrains Mono", group: "Mono" },
]);

// Graduate, Permanent Marker and Orbitron have no Latin Extended subset on
// Google Fonts. Rare accented letters fall back to PT Sans instead of a
// random system font.
const LATIN_ONLY_FAMILIES = new Set(["Graduate", "Permanent Marker", "Orbitron"]);

export const FONT_FAMILIES = Object.freeze(
  Object.fromEntries(FONT_OPTIONS.map((font) => [
    font.key,
    LATIN_ONLY_FAMILIES.has(font.family) ? `"${font.family}", "PT Sans"` : `"${font.family}"`,
  ])),
);

const HEX_COLOR = /^#[\da-f]{6}$/i;
const HEX_KEYS = [
  "backgroundColor", "panelColor", "accentColor", "textColor",
  "homeColor", "awayColor", "splitHomeColor", "splitAwayColor", "secondaryColor",
];

export function normalizeCustomization(value, format = "classic") {
  const source = value && typeof value === "object" ? value : {};
  const result = { ...defaultsForFormat(format) };
  for (const key of HEX_KEYS) {
    if (typeof source[key] === "string" && HEX_COLOR.test(source[key])) {
      result[key] = source[key].toLowerCase();
    }
  }
  if (Object.hasOwn(FONT_FAMILIES, source.font)) result.font = source.font;
  if (Number.isFinite(source.panelOpacity)) result.panelOpacity = Math.max(0.1, Math.min(1, source.panelOpacity));
  if (Number.isFinite(source.overlay)) result.overlay = Math.max(0, Math.min(0.6, source.overlay));
  if (typeof source.label === "string") result.label = source.label.slice(0, 40);
  if (typeof source.showLeagueLogo === "boolean") result.showLeagueLogo = source.showLeagueLogo;
  if (typeof source.accentFromCrest === "boolean") result.accentFromCrest = source.accentFromCrest;
  if (typeof source.fadeFromCrest === "boolean") result.fadeFromCrest = source.fadeFromCrest;
  return result;
}

// The single list of free designs. Formats derive their premium flag from it.
const FREE_FORMAT_IDS = new Set(["classic", "headline"]);

export function isFreeFormatId(id) {
  return FREE_FORMAT_IDS.has(id);
}

// Every design keeps its own saved look. Free users get the defaults of the
// free designs, while gallery previews use each design's saved look or defaults.
export function getCustomization(state, format) {
  const fmt = typeof format === "string" && format ? format : (state?.format || "classic");
  if (state?.premium !== true) {
    return normalizeCustomization(null, FREE_FORMAT_IDS.has(fmt) ? fmt : "classic");
  }
  const source = state.designCustomizations && typeof state.designCustomizations === "object"
    ? state.designCustomizations[fmt]
    : null;
  return normalizeCustomization(source, fmt);
}

export function fontFamilyFor(font) {
  return FONT_FAMILIES[font] || FONT_FAMILIES["pt-sans"];
}

function parseHex(hex) {
  const normalized = HEX_COLOR.test(String(hex || "")) ? String(hex) : "#000000";
  return {
    r: Number.parseInt(normalized.slice(1, 3), 16),
    g: Number.parseInt(normalized.slice(3, 5), 16),
    b: Number.parseInt(normalized.slice(5, 7), 16),
  };
}

function toHex(r, g, b) {
  const part = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

export function colorWithAlpha(hex, alpha) {
  if (!HEX_COLOR.test(String(hex || ""))) return colorWithAlpha("#f4ae3f", alpha);
  const { r, g, b } = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

// amount > 0 mixes toward white; amount < 0 mixes toward black.
export function shadeColor(hex, amount) {
  const { r, g, b } = parseHex(hex);
  const t = Math.max(-1, Math.min(1, amount));
  const target = t >= 0 ? 255 : 0;
  const k = Math.abs(t);
  return toHex(r + (target - r) * k, g + (target - g) * k, b + (target - b) * k);
}

export function mixColor(a, b, t) {
  const ca = parseHex(a);
  const cb = parseHex(b);
  const k = Math.max(0, Math.min(1, t));
  return toHex(ca.r + (cb.r - ca.r) * k, ca.g + (cb.g - ca.g) * k, ca.b + (cb.b - ca.b) * k);
}

export function luminance(hex) {
  const { r, g, b } = parseHex(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export const LIGHT_SURFACE_LUMINANCE = 0.56;

export function isHexColor(value) {
  return HEX_COLOR.test(String(value || ""));
}
