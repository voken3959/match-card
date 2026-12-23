import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mountAuth } from "./auth.js";
import { cleanTeamName, foldSpecialLetters, listUnsupportedTeams, rememberUnsupportedTeams, teamNameKey } from "./unsupported-store.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const ESPN = "https://site.web.api.espn.com";

const app = express();
app.disable("x-powered-by");

// Security headers for every response.
app.use((req, res, next) => {
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
  );
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

// Light per-IP rate limit for the football data routes (best effort, per server instance).
const apiHits = (globalThis.__fsrmApiHits ||= new Map());
const API_WINDOW_MS = 5 * 60_000;
const API_LIMIT = 240;
function apiRateLimit(req, res, next) {
  const real = String(req.headers["x-real-ip"] || req.headers["x-vercel-forwarded-for"] || "").split(",")[0].trim();
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const ip = real || xf || req.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const arr = (apiHits.get(ip) || []).filter((t) => now - t < API_WINDOW_MS);
  arr.push(now);
  apiHits.set(ip, arr);
  if (apiHits.size > 5000) apiHits.clear();
  if (arr.length > API_LIMIT) {
    res.set("Retry-After", "60");
    return res.status(429).json({ error: "Too many requests. Try again in a moment." });
  }
  next();
}

app.use(express.static(path.join(__dirname, "public"), { extensions: ["html"] }));
mountAuth(app);

/* ------------------------------------------------------------------ */
/* Small TTL cache with in-flight de-duplication                       */
/* ------------------------------------------------------------------ */
const store = new Map();
const inflight = new Map();

async function cached(key, ttlMs, loader) {
  const hit = store.get(key);
  if (hit && hit.exp > Date.now()) return hit.val;
  if (inflight.has(key)) return inflight.get(key);
  const promise = (async () => {
    try {
      const val = await loader();
      store.set(key, { exp: Date.now() + ttlMs, val });
      return val;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, promise);
  return promise;
}

async function getJson(url, ttlMs = 10 * 60_000) {
  return cached("json:" + url, ttlMs, async () => {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  });
}

/* ------------------------------------------------------------------ */
/* Name matching helpers                                               */
/* ------------------------------------------------------------------ */
// Small words that do not help identify a club. Removed from both sides.
const STOP = new Set([
  "fc", "afc", "cf", "sc", "ac", "as", "ss", "ssc", "sk", "sv", "fk", "bk", "if",
  "club", "the", "football", "futebol", "cd", "ca", "ud", "sd", "rc", "rcd",
  "jk", "mc", "pfc", "cs", "es", "us", "js",
  "tsg", "tsv", "vfb", "vfl", "spvgg",
  "de", "do", "da", "del", "la", "le", "el",
]);
const ALIAS = { man: "manchester", utd: "united", st: "saint" };

// Years and numbers in club names ("Bayer 04", "1899 Hoffenheim") are often
// missing from the data's name, so they are not name words.
function normTokens(str) {
  const folded = foldSpecialLetters(
    String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
  );
  return folded
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((t) => ALIAS[t] || t)
    .filter((t) => !STOP.has(t) && !/^\d+$/.test(t));
}

function approxEq(a, b) {
  if (a === b) return true;
  const m = Math.min(a.length, b.length);
  return m >= 4 && (a.startsWith(b) || b.startsWith(a));
}

// Similarity of two token lists: half Dice, half containment.
function tokensSim(q, t) {
  if (!q.length || !t.length) return 0;
  const used = new Set();
  let shared = 0;
  for (const qt of q) {
    const i = t.findIndex((tt, idx) => !used.has(idx) && approxEq(qt, tt));
    if (i >= 0) {
      used.add(i);
      shared++;
    }
  }
  if (!shared) return 0;
  const dice = (2 * shared) / (q.length + t.length);
  const contain = shared / Math.min(q.length, t.length);
  return 0.5 * dice + 0.5 * contain;
}

// Best similarity of a free-text name against one or more variants of a team name.
function nameSim(query, teamNames) {
  const q = normTokens(query);
  let best = 0;
  for (const n of teamNames) {
    if (!n) continue;
    best = Math.max(best, tokensSim(q, normTokens(n)));
  }
  return best;
}

const RESERVE_RX = /(\s(U-?\d{2}|U\d{2})|\s(W|WFC|Women|Ladies)|\s(II|B|C))$/i;
const YOUTH_LEAGUE_RX = /(\.w\.|\.u\d|youth|academy|trophy|friendly|reserve)/i;

function isReserveOrWomen(team) {
  return RESERVE_RX.test(team.name || "") || YOUTH_LEAGUE_RX.test(team.leagueSlug || "");
}

/* ------------------------------------------------------------------ */
/* ESPN team search                                                    */
/* ------------------------------------------------------------------ */
function pickLogo(obj) {
  const logos = obj?.logos || [];
  const def =
    logos.find((l) => (Array.isArray(l.rel) ? l.rel.includes("default") : l.rel === "default")) || logos[0];
  return (
    def?.href ||
    obj?.logo ||
    (obj?.id ? `https://a.espncdn.com/i/teamlogos/soccer/500/${obj.id}.png` : "")
  );
}

// ESPN's "dark" logo is a light version of the crest for dark backgrounds.
function pickLogoAlt(obj) {
  const logos = obj?.logos || [];
  const dark = logos.find((l) => (Array.isArray(l.rel) ? l.rel.includes("dark") : l.rel === "dark"));
  if (dark?.href) return dark.href;
  // The scoreboard feed gives only the default crest URL. ESPN keeps the
  // light version beside it in the 500-dark folder.
  const def = String(obj?.logo || "");
  if (/\/teamlogos\/soccer\/500\//.test(def)) {
    return def.replace(/\/teamlogos\/soccer\/500\//, "/teamlogos/soccer/500-dark/");
  }
  return "";
}

// Competition logo for the card: prefer the dark-background version.
function pickLeagueLogo(league) {
  const logos = league?.logos || [];
  const hasRel = (l, rel) => (Array.isArray(l.rel) ? l.rel.includes(rel) : l.rel === rel);
  const dark = logos.find((l) => hasRel(l, "dark"));
  const def = logos.find((l) => hasRel(l, "default") || hasRel(l, "full")) || logos[0];
  return dark?.href || def?.href || "";
}

async function searchTeamsV3(query) {
  const j = await getJson(
    `${ESPN}/apis/common/v3/search?query=${encodeURIComponent(query)}&limit=10`
  );
  return (j.items || [])
    .filter((it) => it.type === "team" && it.sport === "soccer")
    .map((it) => ({
      id: String(it.id),
      name: it.displayName || it.name || "",
      shortName: it.shortDisplayName || it.name || it.displayName || "",
      abbr: it.abbreviation || "",
      leagueSlug: it.defaultLeagueSlug || (typeof it.league === "string" ? it.league : "") || "",
      logo: pickLogo(it),
      logoAlt: pickLogoAlt(it),
    }));
}

async function searchTeamsV2(query) {
  const j = await getJson(
    `${ESPN}/apis/search/v2?query=${encodeURIComponent(query)}&type=team`
  );
  const contents = (j.results || []).flatMap((r) => r.contents || []);
  const out = [];
  for (const it of contents) {
    const m = String(it.uid || "").match(/^s:600~t:(\d+)$/);
    if (!m) continue; // 600 is ESPN's soccer sport id
    out.push({
      id: m[1],
      name: it.displayName || "",
      shortName: it.displayName || "",
      abbr: "",
      leagueSlug: it.defaultLeagueSlug || "",
      logo: pickLogo({ logo: it.image?.default, id: m[1] }),
      logoAlt: "",
    });
  }
  return out;
}

async function scoredTeams(query) {
  let raw = [];
  try {
    raw = await searchTeamsV3(query);
  } catch {
    raw = [];
  }
  if (!raw.length) {
    try {
      raw = await searchTeamsV2(query);
    } catch {
      raw = [];
    }
  }

  const seen = new Set();
  const uniq = [];
  for (const t of raw) {
    const k = `${t.id}@${t.leagueSlug}`;
    if (!seen.has(k)) {
      seen.add(k);
      uniq.push(t);
    }
  }

  return uniq
    .map((t, i) => ({ ...t, sim: nameSim(query, [t.name, t.shortName]), rank: i }))
    .filter((t) => t.sim >= 0.34);
}

// Ranked list of likely senior teams for a name typed by a user or cut from a link slug.
async function teamCandidates(query) {
  const key = query.toLowerCase().trim();
  const hit = store.get("team:" + key);
  if (hit && hit.exp > Date.now()) return hit.val;

  let scored = await scoredTeams(query);
  let adults = scored.filter((t) => !isReserveOrWomen(t));

  // "fc barcelona" style names: ESPN may only suggest the reserve side.
  // Retry with the cleaned-up name ("barcelona") to reach the senior team.
  if (!adults.length) {
    const cleaned = normTokens(query).join(" ");
    if (cleaned && cleaned !== key) {
      const more = await scoredTeams(cleaned);
      const known = new Set(scored.map((t) => `${t.id}@${t.leagueSlug}`));
      scored = scored.concat(more.filter((t) => !known.has(`${t.id}@${t.leagueSlug}`)));
      adults = scored.filter((t) => !isReserveOrWomen(t));
    }
  }

  const list = (adults.length ? adults : scored)
    .sort((a, b) => b.sim - a.sim || a.rank - b.rank)
    .slice(0, 4);

  store.set("team:" + key, { exp: Date.now() + 6 * 3600_000, val: list });
  return list;
}

/* ------------------------------------------------------------------ */
/* ESPN schedule (all competitions for one team)                       */
/* ------------------------------------------------------------------ */
function seasonYears() {
  const y = new Date().getFullYear();
  return [y, y - 1];
}

async function getSchedule(teamId, year) {
  const url = `${ESPN}/apis/site/v2/sports/soccer/all/teams/${encodeURIComponent(
    teamId
  )}/schedule?season=${year}`;
  try {
    return await cached(
      `sch:${teamId}:${year}`,
      year === new Date().getFullYear() ? 10 * 60_000 : 6 * 3600_000,
      async () => {
        const j = await getJson(url);
        return j.events || [];
      }
    );
  } catch (e) {
    if (e.status === 404) return [];
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Turn an ESPN event into a small match object for the card           */
/* ------------------------------------------------------------------ */
function scoreVal(c) {
  if (c?.score == null) return null;
  if (typeof c.score === "object") {
    return c.score.displayValue ?? (c.score.value != null ? String(c.score.value) : null);
  }
  return String(c.score);
}

function statusInfo(compStatus) {
  const t = compStatus?.type || {};
  const state = t.state || "pre";
  const detail = String(t.detail || "");
  const desc = String(t.description || "");
  const clock = compStatus?.displayClock || "";
  const up = `${detail} ${desc}`.toUpperCase();

  if (state === "post") {
    if (/PEN/.test(up)) return { kind: "finished", label: "AFTER PENALTIES" };
    if (/AET|EXTRA/.test(up)) return { kind: "finished", label: "AFTER EXTRA TIME" };
    if (/POSTPONED|\bPP\b/.test(up)) return { kind: "other", label: "POSTPONED" };
    if (/CANCEL/.test(up)) return { kind: "other", label: "CANCELLED" };
    if (/ABANDON|SUSPEND/.test(up)) return { kind: "other", label: desc ? desc.toUpperCase() : "SUSPENDED" };
    return { kind: "finished", label: "FULL TIME" };
  }
  if (state === "in") {
    if (/HALF/.test(up) || detail.toUpperCase() === "HT") return { kind: "live", label: "HALF TIME" };
    return { kind: "live", label: clock ? `LIVE · ${clock}` : "LIVE" };
  }
  return { kind: "upcoming", label: "KICK OFF" };
}

function buildMatch(ev) {
  const c = ev.competitions?.[0] || {};
  const comps = c.competitors || [];
  const h = comps.find((x) => x.homeAway === "home");
  const a = comps.find((x) => x.homeAway === "away");
  if (!h || !a) return null;

  const st = statusInfo(c.status);
  const upcoming = st.kind === "upcoming";
  const side = (s) => ({
    id: String(s.team?.id || ""),
    name: s.team?.displayName || s.team?.shortDisplayName || "",
    short: s.team?.shortDisplayName || s.team?.displayName || "",
    abbr: s.team?.abbreviation || "",
    logo: pickLogo(s.team),
    logoAlt: pickLogoAlt(s.team),
  });

  return {
    id: String(ev.id || c.id || ""),
    kickoff: ev.date || c.date || "",
    league: ev.league?.name || "",
    leagueSlug: ev.league?.slug || "",
    home: side(h),
    away: side(a),
    homeScore: upcoming ? null : scoreVal(h),
    awayScore: upcoming ? null : scoreVal(a),
    statusKind: st.kind,
    statusLabel: st.label,
  };
}

function sortMatches(list) {
  const now = Date.now();
  const time = (m) => Date.parse(m.kickoff) || 0;
  // Live matches first, then matches near now, then postponed or cancelled.
  const group = (m) => (m.statusKind === "live" ? 0 : m.statusKind === "other" ? 2 : 1);
  return list.sort((x, y) => {
    if (group(x) !== group(y)) return group(x) - group(y);
    const tx = time(x);
    const ty = time(y);
    const dx = Math.abs(tx - now);
    const dy = Math.abs(ty - now);
    if (dx !== dy) return dx - dy;
    return ty - tx;
  });
}

/* ------------------------------------------------------------------ */
/* Recent scoreboards (all competitions)                               */
/* ------------------------------------------------------------------ */
// The team schedule feed lists only finished matches and can lag behind
// by a while. The scoreboard feed is current, so it also has live games
// and results that just came in.
function utcDay(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400_000).toISOString().slice(0, 10).replace(/-/g, "");
}

function keepEventFields(ev) {
  const c = ev.competitions?.[0] || {};
  return {
    id: String(ev.id || c.id || ""),
    date: ev.date || c.date || "",
    league: ev.league || null,
    competitions: [
      {
        id: String(c.id || ev.id || ""),
        date: c.date || ev.date || "",
        status: c.status,
        competitors: (c.competitors || []).map((x) => ({
          homeAway: x.homeAway,
          score: x.score,
          team: x.team
            ? {
                id: x.team.id,
                displayName: x.team.displayName,
                shortDisplayName: x.team.shortDisplayName,
                abbreviation: x.team.abbreviation,
                logo: x.team.logo,
                logos: x.team.logos,
              }
            : null,
        })),
      },
    ],
  };
}

async function getRecentScoreboard(date) {
  const ttl = date < utcDay(0) ? 15 * 60_000 : 2 * 60_000;
  const url = `${ESPN}/apis/site/v2/sports/soccer/all/scoreboard?dates=${date}&limit=1000`;
  return cached("sb:" + date, ttl, async () => {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    return (j.events || []).map(keepEventFields);
  });
}

function getSummary(eventId) {
  return getJson(
    `${ESPN}/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(eventId)}`,
    3 * 60_000
  );
}

// Scoreboard events have no league; take it from the match summary.
async function withLeague(ev) {
  if (ev.league?.slug) return ev;
  try {
    const j = await getSummary(ev.id);
    const lg = j.header?.league;
    if (lg?.slug) {
      return { ...ev, league: { id: lg.id, name: lg.name || lg.shortName || "", slug: lg.slug } };
    }
  } catch {}
  return ev;
}

function opponentsMatch(ev, mineId, awayList) {
  const comps = ev.competitions?.[0]?.competitors || [];
  const mine = comps.find((x) => String(x.team?.id) === String(mineId));
  if (!mine) return false;
  const other = comps.find((x) => x !== mine);
  if (!other?.team) return false;
  const otherName = other.team.displayName || "";
  return awayList.some(
    (ac) =>
      String(ac.id) === String(other.team.id) ||
      nameSim(otherName, [ac.name, ac.shortName]) >= 0.55
  );
}

async function recentFixtures(homeCands, awayCands) {
  const awayList = awayCands.slice(0, 4);
  const homeIds = homeCands.slice(0, 3).map((t) => String(t.id));
  const dates = [utcDay(-1), utcDay(0), utcDay(1)];
  const boards = await Promise.all(dates.map((d) => getRecentScoreboard(d).catch(() => [])));
  const seen = new Set();
  const out = [];
  for (const events of boards) {
    for (const ev of events) {
      if (!ev.id || seen.has(ev.id)) continue;
      if (!homeIds.some((id) => opponentsMatch(ev, id, awayList))) continue;
      seen.add(ev.id);
      out.push(ev);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Find fixtures between two lists of team candidates                  */
/* ------------------------------------------------------------------ */
async function fixturesBetween(homeCands, awayCands) {
  const awayList = awayCands.slice(0, 4);
  const recentEvents = await recentFixtures(homeCands, awayCands);
  const recentIds = new Set(recentEvents.map((ev) => String(ev.id)));

  const recentPromise = (async () => {
    const built = await Promise.all(
      recentEvents.slice(0, 6).map(async (ev) => buildMatch(await withLeague(ev)))
    );
    return built.filter(Boolean);
  })();

  const schedulePromise = (async () => {
    for (const hc of homeCands.slice(0, 3)) {
      for (const year of seasonYears()) {
        let events;
        try {
          events = await getSchedule(hc.id, year);
        } catch {
          continue;
        }
        if (!events.length) continue;
        const found = [];
        for (const ev of events) {
          if (recentIds.has(String(ev.id))) continue;
          if (!opponentsMatch(ev, hc.id, awayList)) continue;
          const m = buildMatch(ev);
          if (m) found.push(m);
        }
        if (found.length) return found;
      }
    }
    return [];
  })();

  const [recent, scheduled] = await Promise.all([recentPromise, schedulePromise]);
  return recent.concat(scheduled);
}

// True when ESPN lists at least one fixture for the team in the current or
// previous season. Some teams (for example a club.friendly search entry) have
// no fixtures at all, so our data cannot build a card for their matches.
async function teamHasCoverage(teamId) {
  for (const year of seasonYears()) {
    try {
      if ((await getSchedule(teamId, year)).length) return true;
    } catch {
      // The data service did not answer. Do not call the team unsupported.
      return true;
    }
  }
  return false;
}

async function sideHasCoverage(candidates) {
  const list = (candidates || []).slice(0, 4);
  if (!list.length) return false;
  const checks = await Promise.all(list.map((c) => teamHasCoverage(c.id)));
  return checks.some(Boolean);
}

// Explain why a split failed. A side can be absent from the team search or
// found without any fixtures in our data.
function missError(m) {
  const home = displayTeamName(m.home);
  const away = displayTeamName(m.away);
  const absent = [];
  const noData = [];
  if (!m.homeOk) (m.homeNoData ? noData : absent).push(home);
  if (!m.awayOk) (m.awayNoData ? noData : absent).push(away);

  if (!noData.length) {
    if (!m.homeOk && !m.awayOk) {
      return `Could not find ${home} or ${away}. This match may be in a league our football data does not cover yet.`;
    }
    const miss = !m.homeOk ? home : away;
    const found = !m.homeOk ? away : home;
    return `Could not find ${miss}. We found ${found}, but this match may be in a league our football data does not cover yet.`;
  }
  if (!absent.length) {
    return noData.length === 2
      ? `Found ${home} and ${away}, but our football data has no matches for either team yet. This match may be in a cup or league we do not cover yet.`
      : `Found ${home} and ${away}, but our football data has no matches for ${noData[0]} yet. This match may be in a cup or league we do not cover yet.`;
  }
  return `Could not find ${absent[0]}. Our football data also has no matches for ${noData[0]} yet.`;
}

/* ------------------------------------------------------------------ */
/* Input parsing: links and plain text                                 */
/* ------------------------------------------------------------------ */
function splitSlug(slug) {
  const words = String(slug)
    .toLowerCase()
    .split(/[-_+/]+/)
    .map((w) => w.trim())
    .filter(Boolean);
  if (words.length < 2) return [];
  const n = words.length;
  const ks = [];
  for (let k = 1; k < n; k++) ks.push(k);
  // Try balanced splits first, then a smaller home side before a larger one.
  ks.sort((a, b) => Math.abs(a - n / 2) - Math.abs(b - n / 2) || a - b);
  return ks.map((k) => ({
    home: words.slice(0, k).join(" "),
    away: words.slice(k).join(" "),
  }));
}

function parseInput(raw) {
  const s = String(raw || "").trim();
  if (!s) return { error: "Paste a match link, or type two team names with 'vs' between them." };

  const looksLikeUrl =
    /^https?:\/\//i.test(s) || (!/\s/.test(s) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(s));

  if (!looksLikeUrl) {
    const parts = s
      .split(/\s+(?:vs\.?|versus|v\.?|@|[-–—])\s+/i)
      .map((x) => x.trim())
      .filter(Boolean);
    if (parts.length === 2) return { type: "pair", home: parts[0], away: parts[1] };
    return { error: "Type two team names with 'vs' between them, or paste a match link." };
  }

  let url;
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
  } catch {
    return { error: "That link is not valid." };
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const segs = url.pathname
    .split("/")
    .filter(Boolean)
    .map((x) => {
      try {
        return decodeURIComponent(x).toLowerCase();
      } catch {
        return x.toLowerCase();
      }
    });

  if (host.includes("sofascore")) {
    const i = segs.indexOf("match");
    const slug =
      (i >= 0 ? segs[i + 1] : "") ||
      segs.find((x) => x.split("-").length >= 2 && !/^\d+$/.test(x)) ||
      "";
    if (slug.includes("-")) return { type: "slug", slug, source: "SofaScore" };
    return {
      error:
        "That SofaScore link has no team names in it. Open the match page and copy the full link from the address bar.",
    };
  }

  const vsSeg = segs.find((x) => x.includes("-vs-"));
  if (vsSeg) {
    const [h, a] = vsSeg.split("-vs-");
    if (h && a) {
      return {
        type: "pair",
        home: h.replace(/-/g, " "),
        away: a.replace(/-/g, " "),
        source: host,
      };
    }
  }

  const slugLike = [...segs]
    .reverse()
    .find(
      (x) =>
        x.includes("-") &&
        x.length >= 5 &&
        !/^\d+$/.test(x) &&
        !/(^|-)vs($|-)/.test(x) &&
        !/^(match|matches|football|soccer|live|summary)$/.test(x)
    );
  if (slugLike) return { type: "slug", slug: slugLike, source: host };

  return {
    error:
      "I could not read team names from that link. Paste a SofaScore, FotMob or LiveScore match link, or type two team names with 'vs' between them.",
  };
}

/* ------------------------------------------------------------------ */
/* Resolve an input into match candidates                              */
/* ------------------------------------------------------------------ */
const CLUB_WORDS = {
  fc: "FC", afc: "AFC", cf: "CF", sc: "SC", ac: "AC", as: "AS", ss: "SS", ssc: "SSC",
  sk: "SK", sv: "SV", fk: "FK", bk: "BK", if: "IF", cd: "CD", ca: "CA", ud: "UD",
  sd: "SD", rc: "RC", rcd: "RCD", jk: "JK", mc: "MC", pfc: "PFC", cs: "CS", es: "ES",
  us: "US", js: "JS", tsg: "TSG", tsv: "TSV", vfb: "VfB", vfl: "VfL", spvgg: "SpVgg",
};
const LEADING_CLUB_WORDS = new Set([
  "fc", "afc", "cf", "sc", "ac", "as", "ss", "ssc", "sk", "sv", "fk", "bk", "if", "jk",
  "cd", "ca", "ud", "sd", "rc", "rcd",
]);

// Friendly team name for messages and the unsupported list. It keeps diacritics
// and mixed-case names such as "ŁKS", but tidies all-lowercase names from links.
function formatTeamName(clean) {
  const asciiAllCaps =
    /^[\x20-\x7e]+$/.test(clean) && clean === clean.toUpperCase() && clean !== clean.toLowerCase();
  return clean
    .split(" ")
    .map((word) => {
      const low = word.toLowerCase();
      if (CLUB_WORDS[low]) return CLUB_WORDS[low];
      if (word === low || (asciiAllCaps && word.length >= 5)) {
        return low.charAt(0).toUpperCase() + low.slice(1);
      }
      return word;
    })
    .join(" ");
}

function displayTeamName(value) {
  const clean = String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return clean ? formatTeamName(clean) : "";
}

// Only names that look like a club name go in the public list.
function prettyTeamName(value) {
  const clean = cleanTeamName(value);
  return clean ? formatTeamName(clean) : "";
}

const GENERIC_CLUB_WORDS = new Set([
  "united", "city", "town", "athletic", "rovers", "wanderers", "albion", "county",
  "sporting", "racing", "olympic", "olympique", "dynamo", "real", "inter",
  "international", "sports", "sport", "stars", "star",
]);

// A token matches exactly, or (for longer words) by a close prefix like Barca.
function tokenMatch(q, t) {
  if (q === t) return true;
  if (q.length < 5) return false;
  const [short, long] = q.length <= t.length ? [q, t] : [t, q];
  return long.startsWith(short) && short.length / long.length >= 0.55;
}

// Token spellings of a team name from the data. Runs of initials also count as
// one token, so "D.C. United" matches "DC United".
function teamTokenVariants(name) {
  const tokens = normTokens(name);
  if (!tokens.length) return [];
  const compact = [];
  let initials = "";
  for (const token of tokens) {
    if (token.length === 1) initials += token;
    else {
      if (initials) { compact.push(initials); initials = ""; }
      compact.push(token);
    }
  }
  if (initials) compact.push(initials);
  return compact.length !== tokens.length ? [tokens, compact] : [tokens];
}

function candidateCoversSide(query, candidate) {
  const q = normTokens(query);
  if (!q.length) return false;
  if (q.length === 1 && GENERIC_CLUB_WORDS.has(q[0])) return false;
  return sideMatches(q, candidate).length > 0;
}

// Every way a club name from the data can cover all words of a side: the words
// the side leaves out, whether the side is the whole name, and whether it is
// just the start of a longer name ("PSV" in PSV Eindhoven).
function sideMatches(q, candidate) {
  const out = [];
  for (const raw of [candidate.name, candidate.shortName]) {
    for (const variant of teamTokenVariants(raw)) {
      if (!variant.length || !q.every((qt) => variant.some((tt) => tokenMatch(qt, tt)))) continue;
      const extra = variant.filter((tt) => !q.some((qt) => tokenMatch(qt, tt)));
      const full = extra.length === 0;
      const leading = !full && q.every((qt, i) => variant[i] && tokenMatch(qt, variant[i]));
      out.push({ extra, full, leading });
    }
  }
  return out;
}

function sideIsCredible(query, candidates) {
  return (candidates || []).some((candidate) => candidateCoversSide(query, candidate));
}

// How well one side of a guessed split names a real team. A whole club name is
// strong evidence. The start of a longer club name ("Boca" in Boca Juniors) is
// weaker, a piece from the middle or end ("Baku" in Neftchi Baku) counts
// against the split, and a piece whose missing words sit on the other side
// shows the split cut one name in two.
function sideEvidence(query, other, candidates) {
  const q = normTokens(query);
  if (!q.length) return 0;
  if (q.length === 1 && GENERIC_CLUB_WORDS.has(q[0])) return 0;
  const o = normTokens(other);
  let covered = false;
  let score = -0.6;
  for (const c of (candidates || []).slice(0, 4)) {
    for (const m of sideMatches(q, c)) {
      if (m.extra.some((tt) => o.some((ot) => tokenMatch(tt, ot) || tokenMatch(ot, tt)))) return -0.8;
      covered = true;
      if (m.full) score = Math.max(score, 2.6);
      else if (m.leading) score = Math.max(score, 1.2);
    }
  }
  return covered ? score : 0;
}

// Connector words stay inside a club name ("Granja dos Cavaleiros", "Leones de
// Centro Habana"). A split that leaves one hanging at the cut is almost surely
// in the wrong place.
const HOME_END_JOINERS = new Set([
  "de", "do", "da", "dos", "das", "del", "di", "du", "des", "of", "and", "y", "e",
  "la", "le", "el", "los", "las", "the",
]);
const AWAY_START_JOINERS = new Set(["de", "do", "da", "dos", "das", "del", "di", "du", "des", "of"]);
// Club words that normally sit at the front of a name ("MC Bus FC").
const PREFIX_ONLY_CLUB_WORDS = new Set(["mc"]);
const INNER_CLUB_WORDS = new Set([...LEADING_CLUB_WORDS, "club", "mc", "pfc"]);

function splitWords(name) {
  return String(name || "").trim().split(/\s+/).filter(Boolean);
}

// Pick the most likely split for a link the data cannot confirm. Club-word
// placement, connectors and real team names decide it. When two splits fit
// just as well, the caller asks for the two names instead of guessing.
function splitScore(sp, homeEvidence, awayEvidence) {
  const hw = splitWords(sp.home);
  const aw = splitWords(sp.away);
  let score = 0;
  for (const words of [hw, aw]) {
    if (!words.length) continue;
    if (LEADING_CLUB_WORDS.has(words[0])) score -= 0.8;
    if (PREFIX_ONLY_CLUB_WORDS.has(words[words.length - 1])) score -= 0.9;
    else if (words.length > 1 && LEADING_CLUB_WORDS.has(words[words.length - 1])) score += 0.6;
    for (let i = 1; i < words.length - 1; i++) {
      if (INNER_CLUB_WORDS.has(words[i])) score -= 0.9;
    }
    if (!normTokens(words.join(" ")).length) score -= 12;
  }
  if (hw.length && HOME_END_JOINERS.has(hw[hw.length - 1])) score -= 1.5;
  if (aw.length && AWAY_START_JOINERS.has(aw[0])) score -= 3;
  // A number at the cut belongs to the name next to it: "Mainz" | "05 Bayern"
  // is a bad cut, and "Fake Team 1899" | "Hoffenheim" leaves the year off its club.
  else if (aw.length && /^\d+$/.test(aw[0]) && homeEvidence >= 2.6) score -= 1;
  if (hw.length && /^\d+$/.test(hw[hw.length - 1]) && homeEvidence < 2.6) score -= 1;
  if (hw.length && aw.length) score -= Math.max(0, Math.abs(hw.length - aw.length) - 2) * 0.75;
  // A match only counts when the cut does not leave a connector hanging.
  if (homeEvidence && hw.length && !HOME_END_JOINERS.has(hw[hw.length - 1])) score += homeEvidence;
  if (awayEvidence && aw.length && !AWAY_START_JOINERS.has(aw[0])) score += awayEvidence;
  return score;
}

// Stores the teams that could not be found and returns the full list for the error panel.
async function teamListSnapshot(missingNames = []) {
  const extra = [];
  const seenExtra = new Set();
  for (const value of missingNames) {
    const name = prettyTeamName(value);
    const key = teamNameKey(name);
    if (!name || !key || seenExtra.has(key)) continue;
    seenExtra.add(key);
    extra.push(name);
  }
  if (!extra.length) return [];
  let stored = [];
  try {
    stored = await rememberUnsupportedTeams(extra);
  } catch (error) {
    console.error("unsupported teams store failed:", error?.message || error);
    try {
      stored = await listUnsupportedTeams();
    } catch {}
  }
  const seen = new Set();
  const all = [];
  for (const value of [...extra, ...stored]) {
    const name = prettyTeamName(value);
    const key = teamNameKey(name);
    if (!name || !key || seen.has(key)) continue;
    seen.add(key);
    all.push(name);
  }
  return all.sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

function proxiedLogo(url) {
  if (!url) return "";
  try {
    const u = new URL(url);
    if (/(^|\.)espncdn\.com$/i.test(u.hostname)) return `/api/logo?u=${encodeURIComponent(url)}`;
  } catch {}
  return "";
}

function decorate(match) {
  return {
    ...match,
    logo: undefined,
    home: { ...match.home, logo: proxiedLogo(match.home.logo), logoAlt: proxiedLogo(match.home.logoAlt) },
    away: { ...match.away, logo: proxiedLogo(match.away.logo), logoAlt: proxiedLogo(match.away.logoAlt) },
  };
}

async function resolveQuery(raw) {
  const parsed = parseInput(raw);
  if (parsed.error) return { status: 400, body: { error: parsed.error } };

  const splits =
    parsed.type === "pair"
      ? [{ home: parsed.home, away: parsed.away }]
      : splitSlug(parsed.slug);
  if (!splits.length) {
    return {
      status: 400,
      body: { error: "I could not read the team names in that link. Type two team names with 'vs' between them instead." },
    };
  }

  let anyTeams = null;
  let bestMiss = null;
  const scores = [];
  for (const sp of splits) {
    const [homeCands, awayCands] = await Promise.all([
      teamCandidates(sp.home),
      teamCandidates(sp.away),
    ]);
    const rawHomeOk = homeCands.length > 0;
    const rawAwayOk = awayCands.length > 0;

    if (rawHomeOk && rawAwayOk) {
      const found = await fixturesBetween(homeCands, awayCands);
      if (found.length) {
        const seen = new Set();
        const unique = [];
        for (const m of found) {
          if (!seen.has(m.id)) {
            seen.add(m.id);
            unique.push(m);
          }
        }
        const matches = sortMatches(unique).slice(0, 6).map(decorate);
        return {
          status: 200,
          body: {
            query: raw,
            teams: { home: matches[0].home.name, away: matches[0].away.name },
            matches,
          },
        };
      }
    }

    let homeOk = rawHomeOk && sideIsCredible(sp.home, homeCands);
    let awayOk = rawAwayOk && sideIsCredible(sp.away, awayCands);
    let homeNoData = false;
    let awayNoData = false;
    if (homeOk || awayOk) {
      // A name can match a team that has no fixtures in our data. Check each
      // matched side before we report it as found.
      const [homeCovered, awayCovered] = await Promise.all([
        homeOk ? sideHasCoverage(homeCands) : false,
        awayOk ? sideHasCoverage(awayCands) : false,
      ]);
      homeNoData = homeOk && !homeCovered;
      awayNoData = awayOk && !awayCovered;
      homeOk = homeOk && homeCovered;
      awayOk = awayOk && awayCovered;
      if (homeOk && awayOk) {
        if (!anyTeams) anyTeams = sp;
        continue;
      }
    }

    const score = splitScore(
      sp,
      sideEvidence(sp.home, sp.away, homeCands),
      sideEvidence(sp.away, sp.home, awayCands)
    );
    scores.push(score);
    if (!bestMiss || score > bestMiss.score) {
      bestMiss = { home: sp.home, away: sp.away, homeOk, awayOk, homeNoData, awayNoData, score };
    }
  }

  if (anyTeams) {
    return {
      status: 404,
      body: {
        error: `Found ${displayTeamName(anyTeams.home)} and ${displayTeamName(
          anyTeams.away
        )}, but no match between them in the leagues and cups our football data covers. This match may be in a cup or league we do not cover yet.`,
      },
    };
  }

  if (bestMiss) {
    // Two splits fit the link just as well. Do not guess: a wrong cut would
    // merge two clubs into one name.
    const topCount = scores.filter((value) => Math.abs(value - bestMiss.score) < 1e-9).length;
    if (topCount > 1) {
      return {
        status: 404,
        body: {
          error:
            "I could not tell where one team name ends and the other starts in this link. Type the two team names with 'vs' between them.",
        },
      };
    }
    const missing = [];
    if (!bestMiss.homeOk) {
      const name = prettyTeamName(bestMiss.home);
      if (name) missing.push(name);
    }
    if (!bestMiss.awayOk) {
      const name = prettyTeamName(bestMiss.away);
      if (name) missing.push(name);
    }
    const unsupported = missing.length ? await teamListSnapshot(missing) : [];
    const body = { error: missError(bestMiss), missing };
    if (unsupported.length) body.unsupported = unsupported;
    return { status: 404, body };
  }

  return {
    status: 404,
    body: { error: "Could not find those teams. Check the spelling, or paste the match link again." },
  };
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */
app.get("/api/resolve", apiRateLimit, async (req, res) => {
  try {
    const out = await resolveQuery(String(req.query.q || ""));
    res.status(out.status).json(out.body);
  } catch (e) {
    console.error("resolve failed:", e?.message || e);
    res.status(502).json({ error: "The football data service did not answer. Try again in a moment." });
  }
});

/* ------------------------------------------------------------------ */
/* Goal scorers and match events, from the ESPN match summary          */
/* ------------------------------------------------------------------ */
// Event kind for the scorer list: goal, own goal, penalty goal, penalty miss or red card.
function scorerKind(type, scoringPlay) {
  const t = String(type || "").toLowerCase();
  if (t.includes("own-goal")) return "og";
  if (t.startsWith("penalty")) {
    if (scoringPlay || /scored/.test(t)) return "pen";
    if (/missed|saved/.test(t)) return "penmiss";
    return "";
  }
  if (t.includes("red-card")) return "red";
  if (scoringPlay && t.includes("goal")) return "goal";
  return "";
}

function scorerSuffix(kind) {
  if (kind === "og") return "OG";
  if (kind === "pen") return "pen";
  return "";
}

function listScorers(keyEvents) {
  const order = [];
  const byKey = new Map();
  for (const e of keyEvents || []) {
    if (e.shootout) continue;
    const typeText = `${e.type?.type || ""} ${e.type?.text || ""}`;
    if (/disallow|cancel|no-goal/i.test(typeText)) continue;
    const kind = scorerKind(e.type?.type, e.scoringPlay === true);
    if (!kind) continue;
    const teamId = String(e.team?.id || "");
    const name = e.participants?.[0]?.athlete?.displayName || "";
    const minute = e.clock?.displayValue || "";
    if (!teamId || !name) continue;
    const key = `${teamId}|${name}|${kind}`;
    let item = byKey.get(key);
    if (!item) {
      item = { teamId, name, minutes: [], suffix: scorerSuffix(kind), kind };
      byKey.set(key, item);
      order.push(item);
    }
    if (minute && !item.minutes.includes(minute)) item.minutes.push(minute);
  }
  return order;
}

app.get("/api/scorers", apiRateLimit, async (req, res) => {
  const eventId = String(req.query.event || "");
  if (!/^\d+$/.test(eventId)) {
    return res.status(400).json({ error: "Bad match id." });
  }
  try {
    const j = await getSummary(eventId);
    const comp = j.header?.competitions?.[0] || {};
    const homeId = String(comp.competitors?.find((c) => c.homeAway === "home")?.team?.id || "");
    const awayId = String(comp.competitors?.find((c) => c.homeAway === "away")?.team?.id || "");
    const strip = ({ teamId, ...rest }) => rest;
    const items = listScorers(j.keyEvents);
    const leagueLogo = proxiedLogo(pickLeagueLogo(j.header?.league));
    res.json({
      home: items.filter((x) => x.teamId === homeId).map(strip),
      away: items.filter((x) => x.teamId === awayId).map(strip),
      leagueLogo,
    });
  } catch (e) {
    console.error("scorers failed:", e?.message || e);
    res.status(502).json({ error: "Could not load goal scorers." });
  }
});

const LOGO_HOST = /(^|\.)espncdn\.com$/i;
const LOGO_PATH = /^\/i\/(?:teamlogos|leagues|leaguelogos|sports\/soccer)\//i;
const LOGO_TYPES = /^image\/(?:png|jpe?g|webp|gif)$/i;
const LOGO_MAX_BYTES = 4 * 1024 * 1024;
const LOGO_CACHE_LIMIT = 2500;

function pruneLogoCache() {
  const now = Date.now();
  for (const [k, v] of store) {
    if (v.exp <= now) store.delete(k);
  }
  while (store.size > LOGO_CACHE_LIMIT) {
    const first = store.keys().next().value;
    if (first === undefined) break;
    store.delete(first);
  }
}

app.get("/api/logo", apiRateLimit, async (req, res) => {
  const u = String(req.query.u || "");
  let parsed;
  try {
    parsed = new URL(u);
  } catch {
    return res.status(400).end();
  }
  if (parsed.protocol !== "https:" || !LOGO_HOST.test(parsed.hostname) || !LOGO_PATH.test(parsed.pathname)) {
    return res.status(400).end();
  }

  try {
    const logo = await cached("logo:" + u, 24 * 3600_000, async () => {
      const r = await fetch(u, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error("logo HTTP " + r.status);
      const ct = String(r.headers.get("content-type") || "");
      if (!LOGO_TYPES.test(ct)) throw new Error("logo type " + ct);
      const len = Number(r.headers.get("content-length") || 0);
      if (len > LOGO_MAX_BYTES) throw new Error("logo too large");
      const data = Buffer.from(await r.arrayBuffer());
      if (data.length > LOGO_MAX_BYTES) throw new Error("logo too large");
      return { ct, data };
    });
    if (store.size > LOGO_CACHE_LIMIT) pruneLogoCache();
    res.set("Content-Type", logo.ct);
    res.set("Cache-Control", "public, max-age=86400");
    res.send(logo.data);
  } catch {
    res.status(404).end();
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Match Card running at http://localhost:${PORT}`);
});
