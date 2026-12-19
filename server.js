import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mountAuth } from "./auth.js";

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
  "de", "do", "da", "del", "la", "le", "el",
]);
const ALIAS = { man: "manchester", utd: "united", st: "saint" };

function normTokens(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((t) => ALIAS[t] || t)
    .filter((t) => !STOP.has(t));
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
  return dark?.href || "";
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

const KIND_ORDER = { finished: 0, live: 1, upcoming: 2, other: 3 };

function sortMatches(list) {
  return list.sort((x, y) => {
    if (KIND_ORDER[x.statusKind] !== KIND_ORDER[y.statusKind])
      return KIND_ORDER[x.statusKind] - KIND_ORDER[y.statusKind];
    const tx = Date.parse(x.kickoff) || 0;
    const ty = Date.parse(y.kickoff) || 0;
    return x.statusKind === "finished" ? ty - tx : tx - ty;
  });
}

/* ------------------------------------------------------------------ */
/* Find fixtures between two lists of team candidates                  */
/* ------------------------------------------------------------------ */
async function fixturesBetween(homeCands, awayCands) {
  const awayList = awayCands.slice(0, 4);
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
        const comps = ev.competitions?.[0]?.competitors || [];
        const mine = comps.find((x) => String(x.team?.id) === String(hc.id));
        if (!mine) continue;
        const other = comps.find((x) => x !== mine);
        if (!other?.team) continue;
        const otherName = other.team.displayName || "";
        const ok = awayList.some(
          (ac) =>
            String(ac.id) === String(other.team.id) ||
            nameSim(otherName, [ac.name, ac.shortName]) >= 0.55
        );
        if (!ok) continue;
        const m = buildMatch(ev);
        if (m) found.push(m);
      }
      if (found.length) return found;
    }
  }
  return [];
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
function titleCase(s) {
  return String(s || "").replace(/\b[a-z]/g, (c) => c.toUpperCase());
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
  for (const sp of splits) {
    const [homeCands, awayCands] = await Promise.all([
      teamCandidates(sp.home),
      teamCandidates(sp.away),
    ]);
    if (!homeCands.length || !awayCands.length) continue;
    if (!anyTeams) anyTeams = sp;

    const found = await fixturesBetween(homeCands, awayCands);
    if (!found.length) continue;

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

  if (anyTeams) {
    return {
      status: 404,
      body: {
        error: `Found ${titleCase(anyTeams.home)} and ${titleCase(
          anyTeams.away
        )}, but no match between them in the current season.`,
      },
    };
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
  const league = String(req.query.league || "");
  if (!/^\d+$/.test(eventId) || league.length < 2 || league.length > 40 || !/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i.test(league)) {
    return res.status(400).json({ error: "Bad match id." });
  }
  try {
    const url = `${ESPN}/apis/site/v2/sports/soccer/${encodeURIComponent(league)}/summary?event=${eventId}`;
    const j = await getJson(url, 3 * 60_000);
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
