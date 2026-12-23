/* FSRM — teams the football data could not find.
   A private Vercel Blob store in production, a local JSON file in development. */

import fs from "node:fs/promises";
import path from "node:path";
import { blobAuth, env, putBlobJson, readBlobJson } from "./blob-store.js";

const INDEX_PATH = "fsrm/unsupported-teams.json";
export const MAX_UNSUPPORTED_TEAMS = 500;
const DOC_VERSION = 3;
// Names that the old link splitter saved when it cut a two-team link in the
// wrong place. They are not clubs; drop them once, when an older list loads.
const LEGACY_SPLIT_NAMES = new Set([
  "baku chado elmler",
  "bus fc pfmk contentcreators",
  "cajueiros granja",
  "chto xotite delayte",
  "dos cavaleiros",
  "nunez leones de centro habana",
]);
// Names saved before the matcher ignored club codes like JK and years like 04
// or 1899. Those clubs are found now, so older lists drop them once.
const LEGACY_FOUND_NAMES = new Set([
  "1899 hoffenheim",
  "bayer 04 leverkusen",
  "besiktas jk",
  "jk bayer 04 leverkusen",
]);
const MAX_NAME_LENGTH = 60;
const MAX_NAME_WORDS = 10;
const TEAM_NAME_RX = /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .&'’\-()/,]*$/u;

export function cleanTeamName(value) {
  const raw = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw || raw.length > MAX_NAME_LENGTH) return "";
  if (!TEAM_NAME_RX.test(raw)) return "";
  if (!/\p{L}/u.test(raw)) return "";
  if (raw.split(" ").length > MAX_NAME_WORDS) return "";
  if (/www\.|https?:|\.com\b|\.net\b|\.org\b/i.test(raw)) return "";
  return raw;
}

// Latin letters that NFD does not split into a base letter plus a mark.
// Without this fold, names like "Bandırmaspor" lose the "ı" and do not match
// "Bandirmaspor" from a link.
const SPECIAL_LETTERS = {
  "ı": "i", "ł": "l", "đ": "d", "ð": "d", "ø": "o", "œ": "oe", "æ": "ae",
  "ß": "ss", "þ": "th", "ħ": "h", "ŧ": "t", "ĸ": "k", "ŋ": "n",
};
const SPECIAL_LETTER_RX = /[ıłđðøœæßþħŧĸŋ]/g;

export function foldSpecialLetters(value) {
  return String(value ?? "").replace(SPECIAL_LETTER_RX, (ch) => SPECIAL_LETTERS[ch] || ch);
}

export function teamNameKey(name) {
  return foldSpecialLetters(
    cleanTeamName(name)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
  );
}

function memoryDoc() {
  return (globalThis.__fsrmUnsupportedTeams ||= { version: DOC_VERSION, teams: [] });
}

function localFile() {
  return env("UNSUPPORTED_TEAMS_FILE") || path.join(process.cwd(), ".data", "unsupported-teams.json");
}

function cleanDoc(data) {
  const version = Number(data?.version) || 1;
  const raw = Array.isArray(data?.teams) ? data.teams : [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const source = typeof item === "string" ? { name: item } : item || {};
    const name = cleanTeamName(source.name);
    const key = teamNameKey(name);
    if (!name || !key || seen.has(key)) continue;
    if (version < 2 && LEGACY_SPLIT_NAMES.has(key)) continue;
    if (version < 3 && LEGACY_FOUND_NAMES.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      tries: Math.max(1, Number(source.tries) || 1),
      firstAt: Number(source.firstAt) || 0,
      lastAt: Number(source.lastAt) || 0,
    });
  }
  return { version: DOC_VERSION, teams: out };
}

function sortedNames(teams) {
  return teams.map((team) => team.name).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

/* ------------------------------------------------------------------ */
/* Read and write                                                      */
/* ------------------------------------------------------------------ */
async function readDoc() {
  if (blobAuth()) {
    try {
      const data = await readBlobJson(INDEX_PATH);
      return data ? cleanDoc(data) : { version: DOC_VERSION, teams: [] };
    } catch (error) {
      console.error("unsupported teams read failed:", error?.message || error);
      return cleanDoc(memoryDoc());
    }
  }
  if (env("VERCEL")) return cleanDoc(memoryDoc());
  try {
    const raw = await fs.readFile(localFile(), "utf8");
    return cleanDoc(JSON.parse(raw));
  } catch (error) {
    if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) {
      console.error("unsupported teams read failed:", error?.message || error);
    }
    return { version: DOC_VERSION, teams: [] };
  }
}

async function writeDoc(doc) {
  if (blobAuth()) {
    await putBlobJson(INDEX_PATH, doc);
    return;
  }
  if (env("VERCEL")) {
    const mem = memoryDoc();
    mem.version = DOC_VERSION;
    mem.teams = doc.teams.map((team) => ({ ...team }));
    return;
  }
  const file = localFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(doc, null, 1), "utf8");
  await fs.rename(tmp, file);
}

let queue = Promise.resolve();
function serialize(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

/* ------------------------------------------------------------------ */
/* Public store API                                                    */
/* ------------------------------------------------------------------ */
// Adds the names and returns the full, sorted list in one go.
export async function rememberUnsupportedTeams(names) {
  const fresh = [];
  const freshSeen = new Set();
  for (const value of Array.isArray(names) ? names : []) {
    const name = cleanTeamName(value);
    const key = teamNameKey(name);
    if (!name || !key || freshSeen.has(key)) continue;
    freshSeen.add(key);
    fresh.push(name);
  }
  if (!fresh.length) return listUnsupportedTeams();

  return serialize(async () => {
    const doc = await readDoc();
    const now = Date.now();
    const byKey = new Map(doc.teams.map((team) => [teamNameKey(team.name), team]));
    fresh.forEach((name, index) => {
      const at = now + index;
      const key = teamNameKey(name);
      const hit = byKey.get(key);
      if (hit) {
        hit.tries += 1;
        hit.lastAt = at;
      } else {
        byKey.set(key, { name, tries: 1, firstAt: at, lastAt: at });
      }
    });
    let teams = [...byKey.values()];
    if (teams.length > MAX_UNSUPPORTED_TEAMS) {
      teams.sort((a, b) => b.lastAt - a.lastAt || b.tries - a.tries || a.name.localeCompare(b.name));
      teams = teams.slice(0, MAX_UNSUPPORTED_TEAMS);
    }
    await writeDoc({ version: DOC_VERSION, teams });
    return sortedNames(teams);
  });
}

export async function listUnsupportedTeams() {
  const doc = await readDoc();
  return sortedNames(doc.teams);
}
