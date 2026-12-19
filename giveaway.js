/* FSRM — Premium giveaways: the owner creates them in the admin page, visitors enter with their account, and winners get Complimentary Premium for the prize period. */

import crypto from "node:crypto";
import express from "express";
import { emailConfigured, sendMail } from "./mail.js";
import {
  readIndex,
  writeIndex,
  listEntries,
  addEntry,
  removeEntry,
  clearEntries,
  storeKind,
  storeReady,
} from "./giveaway-store.js";

const DAY_MS = 24 * 3600_000;
const MAX_ENTRIES = 2000;
const INDEX_TTL_MS = 60_000;
const ENTRY_TTL_MS = 30_000;
const KEEP_DRAWN_MS = 365 * DAY_MS;
const SHOW_DRAWN_MS = 30 * DAY_MS;
const AUTO_RETRY_MS = 5 * 60_000;
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function env(name) {
  return String(process.env[name] || "").trim();
}

function cleanEmail(v) {
  return String(v || "").trim().toLowerCase();
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ------------------------------------------------------------------ */
/* Small cache so reads stay cheap on Blob storage                     */
/* ------------------------------------------------------------------ */
const cache = (globalThis.__fsrmGiveawayCache ||= { idx: null, entries: new Map() });

export function invalidateGiveawayCache() {
  cache.idx = null;
  cache.entries.clear();
}

async function getIndex(fresh = false) {
  if (!fresh && cache.idx && cache.idx.exp > Date.now()) return cache.idx.val;
  const val = await readIndex();
  cache.idx = { exp: Date.now() + INDEX_TTL_MS, val };
  return val;
}

async function getEntries(gid, fresh = false) {
  if (!fresh) {
    const hit = cache.entries.get(gid);
    if (hit && hit.exp > Date.now()) return hit.val;
  }
  const list = await listEntries(gid);
  cache.entries.set(gid, { exp: Date.now() + ENTRY_TTL_MS, val: list });
  if (cache.entries.size > 200) cache.entries.clear();
  return list;
}

/* ------------------------------------------------------------------ */
/* Premium grants from giveaways                                       */
/* ------------------------------------------------------------------ */
// Returns the active giveaway prize for this email, or null.
export async function activeGrant(email) {
  const key = cleanEmail(email);
  if (!key) return null;
  let idx;
  try {
    idx = await getIndex(false);
  } catch (e) {
    console.error("giveaway grant check failed:", e?.message || e);
    return null;
  }
  const now = Date.now();
  let best = null;
  for (const g of idx?.giveaways || []) {
    if (!g || g.status !== "drawn" || !Array.isArray(g.winners)) continue;
    for (const w of g.winners) {
      if (cleanEmail(w?.email) !== key) continue;
      if (w.until != null && !(Number(w.until) > now)) continue;
      const grant = {
        giveawayId: g.id,
        title: g.title || "",
        until: w.until == null ? null : Number(w.until),
      };
      if (grant.until == null) return grant;
      if (!best || grant.until > best.until) best = grant;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function adminEmails() {
  return env("ADMIN_EMAILS")
    .split(",")
    .map(cleanEmail)
    .filter(Boolean);
}

function maskEmail(email) {
  const clean = cleanEmail(email);
  const at = clean.lastIndexOf("@");
  if (at < 1) return "***";
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  const show = local.slice(0, Math.min(2, Math.max(1, local.length - 1)));
  return `${show}***@${domain}`;
}

function dateLong(ms) {
  try {
    return new Date(ms).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

function siteUrl(req) {
  const fixed = env("APP_URL").replace(/\/+$/, "");
  if (fixed) return fixed;
  const proto =
    String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() || req.protocol || "https";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "fsrm-app.vercel.app")
    .split(",")[0]
    .trim();
  return `${proto}://${host}`;
}

function ipOf(req) {
  const real = String(req.headers["x-real-ip"] || req.headers["x-vercel-forwarded-for"] || "")
    .split(",")[0]
    .trim();
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return real || xf || req.socket?.remoteAddress || "unknown";
}

const rl = (globalThis.__fsrmGiveawayRl ||= new Map());

function hitLimit(key, limit, windowMs) {
  const now = Date.now();
  const arr = (rl.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  rl.set(key, arr);
  if (rl.size > 5000) rl.clear();
  return arr.length > limit;
}

function parsePrizeDays(value) {
  if (value === null) return { ok: true, value: null };
  if (value === "unlimited" || value === "lifetime") return { ok: true, value: null };
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 3650) return { ok: false };
  return { ok: true, value: n };
}

// Drop drawn or cancelled giveaways that are older than the retention period.
function pruneGiveaways(idx) {
  const now = Date.now();
  const list = Array.isArray(idx.giveaways) ? idx.giveaways : [];
  const kept = list.filter((g) => {
    if (!g || (g.status !== "drawn" && g.status !== "canceled")) return true;
    // Keep a drawn giveaway while any winner still has Premium from it (including prizes with no end date).
    if (g.status === "drawn" && Array.isArray(g.winners)) {
      const live = g.winners.some(
        (w) => w && cleanEmail(w.email) && (w.until == null || Number(w.until) > now)
      );
      if (live) return true;
    }
    const at = Number(g.drawnAt || g.closesAt || g.createdAt || 0);
    return !at || now - at < KEEP_DRAWN_MS;
  });
  if (kept.length !== list.length) {
    idx.giveaways = kept;
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Winner email                                                        */
/* ------------------------------------------------------------------ */
function winnerText({ title, until, email, url }) {
  const when = until ? `It runs until ${dateLong(until)}.` : "It has no end date.";
  return `You won FSRM Premium!

You entered the "${title}" giveaway on FSRM, and your account ${email} is one of the winners.

Your Premium is active now. ${when}
No payment is taken and there is nothing to cancel. Sign in at ${url} with this email address to use it.

If you did not enter this giveaway, reply to this email or contact footballscoreresultmaker@gmail.com straight away.`;
}

function winnerHtml({ title, until, url }) {
  const u = esc(url);
  const t = esc(title);
  const when = until
    ? `It runs until <strong>${esc(dateLong(until))}</strong>.`
    : "It has <strong>no end date</strong>.";
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#14201a">
  <div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px 26px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#3f7a55">FSRM · Football Score Result Maker</p>
    <h1 style="margin:0 0 14px;font-size:22px">You won FSRM Premium!</h1>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5">You entered the <strong>${t}</strong> giveaway on FSRM, and your account is one of the winners.</p>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5">Your Premium is active now. ${when} No payment is taken and there is nothing to cancel.</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5">Sign in at <a href="${u}" style="color:#1f4737">${u}</a> with this email address to use it.</p>
    <p style="margin:0;font-size:13px;line-height:1.5;color:#6b7a72">If you did not enter this giveaway, reply to this email or contact footballscoreresultmaker@gmail.com straight away.</p>
  </div>
</body></html>`;
}

/* ------------------------------------------------------------------ */
/* Draw                                                                */
/* ------------------------------------------------------------------ */
// Draws and index writes run one at a time in this process, so a draw, a cancel,
// a new giveaway and a late entry cannot overwrite each other.
let drawQueue = Promise.resolve();

function withDrawLock(fn) {
  const run = drawQueue.then(fn, fn);
  drawQueue = run.catch(() => {});
  return run;
}

// Giveaways past their end time that had no entries when checked. They stay closed
// and are not checked again for a few minutes, which keeps Blob reads low.
const autoTried = (globalThis.__fsrmGiveawayAutoTried ||= new Map());

function autoTriedRecently(g, now) {
  const t = autoTried.get(g.id);
  return typeof t === "number" && now - t < AUTO_RETRY_MS;
}

// Picks winners at random (Fisher-Yates with crypto.randomInt) and marks the giveaway drawn.
function pickWinners(g, entries, drawnAt) {
  const pool = entries.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const pickCount = Math.min(Number(g.winnersCount) || 1, pool.length);
  g.status = "drawn";
  g.drawnAt = drawnAt;
  g.winners = pool.slice(0, pickCount).map((e) => ({
    email: cleanEmail(e.email),
    until: g.prizeDays == null ? null : drawnAt + Number(g.prizeDays) * DAY_MS,
  }));
  return g.winners;
}

async function sendWinnerEmails(g, url) {
  let emailed = 0;
  let mailFailed = 0;
  const mailOn = emailConfigured();
  if (mailOn) {
    for (const w of g.winners) {
      try {
        await sendMail({
          to: w.email,
          subject: "You won FSRM Premium!",
          text: winnerText({ title: g.title, until: w.until, email: w.email, url }),
          html: winnerHtml({ title: g.title, until: w.until, url }),
        });
        emailed++;
      } catch (e) {
        mailFailed++;
        console.error("winner email failed:", e?.message || e);
      }
    }
  } else {
    mailFailed = g.winners.length;
  }
  return { emailed, mailFailed, mailConfigured: mailOn };
}

// Draws every open giveaway whose end time has passed. Runs when the public list is
// loaded, so a giveaway ends on time without the owner.
async function autoDrawDue(url) {
  const drawn = await withDrawLock(async () => {
    const idx = await getIndex(true);
    const now = Date.now();
    const done = [];
    for (const g of idx.giveaways || []) {
      if (!g || g.status !== "open" || Number(g.closesAt) > now) continue;
      if (autoTriedRecently(g, now)) continue;
      let entries;
      try {
        entries = await getEntries(g.id, true);
      } catch (e) {
        console.error("giveaway auto draw entries failed:", e?.message || e);
        continue;
      }
      if (!entries.length) {
        if (autoTried.size > 500) autoTried.clear();
        autoTried.set(g.id, now);
        continue;
      }
      pickWinners(g, entries, now);
      done.push(g);
    }
    if (!done.length) return [];
    await writeIndex(idx);
    invalidateGiveawayCache();
    for (const g of done) {
      try {
        await clearEntries(g.id);
      } catch (e) {
        console.error("giveaway entry cleanup failed:", e?.message || e);
      }
    }
    return done;
  });
  for (const g of drawn) {
    try {
      await sendWinnerEmails(g, url);
    } catch (e) {
      console.error("giveaway auto draw email failed:", e?.message || e);
    }
  }
  return drawn.length;
}

function publicGiveaway(g, entryList, me) {
  const now = Date.now();
  const closedByTime = !(Number(g.closesAt) > now);
  const out = {
    id: g.id,
    title: g.title || "FSRM giveaway",
    prizeDays: g.prizeDays == null ? null : Number(g.prizeDays),
    winnersCount: Number(g.winnersCount) || 1,
    closesAt: Number(g.closesAt) || 0,
    status: g.status === "drawn" ? "drawn" : closedByTime ? "closed" : "open",
  };
  if (g.status === "open") out.entryCount = entryList ? entryList.length : 0;
  if (g.status === "drawn") {
    out.drawnAt = g.drawnAt ? Number(g.drawnAt) : null;
    out.winners = (Array.isArray(g.winners) ? g.winners : []).map((w) => ({
      masked: maskEmail(w.email),
      until: w.until == null ? null : Number(w.until),
    }));
    if (me) {
      const won = (Array.isArray(g.winners) ? g.winners : []).find(
        (w) => cleanEmail(w.email) === me.email
      );
      out.me = { won: Boolean(won), entered: Boolean(won) };
      if (won) {
        out.me.entered = true;
        out.me.until = won.until == null ? null : Number(won.until);
      }
    }
  } else if (me) {
    out.me = {
      entered: Boolean(entryList && entryList.some((e) => cleanEmail(e.email) === me.email)),
      won: false,
    };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */
export function mountGiveaway(app, sessionEmail) {
  const router = express.Router();
  const json = express.json({ limit: "4kb" });

  function requireAdmin(req, res, next) {
    res.set("Cache-Control", "no-store");
    const list = adminEmails();
    if (!list.length) {
      return res.status(503).json({
        error: "Admin is not set up yet. Add ADMIN_EMAILS in the Vercel project settings.",
        code: "admin_not_set",
      });
    }
    const email = cleanEmail(sessionEmail(req));
    if (!email) return res.status(401).json({ error: "Sign in first.", code: "sign_in" });
    if (!list.includes(email)) {
      return res.status(403).json({ error: "This account is not an admin.", code: "not_admin" });
    }
    req.adminEmail = email;
    next();
  }

  router.get("/", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!storeReady()) return res.json({ configured: false, giveaways: [] });
    let idx;
    try {
      idx = await getIndex(false);
    } catch (e) {
      console.error("giveaway list failed:", e?.message || e);
      return res.status(502).json({ configured: true, error: "Could not load giveaways.", giveaways: [] });
    }
    // The end time draws the winners on its own: when an open giveaway in the cached
    // list is past its end time, look at the store and draw it now.
    const t0 = Date.now();
    const due = (idx.giveaways || []).some(
      (g) => g && g.status === "open" && !(Number(g.closesAt) > t0) && !autoTriedRecently(g, t0)
    );
    if (due) {
      try {
        await autoDrawDue(siteUrl(req));
      } catch (e) {
        console.error("giveaway auto draw failed:", e?.message || e);
      }
      try {
        idx = await getIndex(true);
      } catch (e) {
        console.error("giveaway list failed:", e?.message || e);
        return res.status(502).json({ configured: true, error: "Could not load giveaways.", giveaways: [] });
      }
    }
    const now = Date.now();
    const list = (Array.isArray(idx.giveaways) ? idx.giveaways : [])
      .filter((g) => g && g.status !== "canceled")
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    const openOnes = list.filter((g) => g.status === "open");
    const drawn = list
      .filter((g) => g.status === "drawn" && Number(g.drawnAt || 0) > now - SHOW_DRAWN_MS)
      .sort((a, b) => Number(b.drawnAt || 0) - Number(a.drawnAt || 0))
      .slice(0, 1);
    const email = cleanEmail(sessionEmail(req));
    const me = email ? { email } : null;
    const out = [];
    for (const g of openOnes.concat(drawn)) {
      let entries = null;
      if (g.status === "open") {
        try {
          entries = await getEntries(g.id, false);
        } catch {}
      }
      out.push(publicGiveaway(g, entries, me));
    }
    res.json({ configured: true, storage: storeKind(), giveaways: out });
  });

  router.post("/enter", json, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!storeReady()) {
      return res.status(503).json({ error: "Giveaways are not set up yet. Try again later." });
    }
    const email = cleanEmail(sessionEmail(req));
    if (!email) return res.status(401).json({ error: "Sign in to enter the giveaway." });
    const id = String(req.body?.id || "");
    if (!/^gv_[a-z0-9]{6,16}$/.test(id)) {
      return res.status(404).json({ error: "That giveaway does not exist." });
    }
    if (hitLimit("gvip:" + ipOf(req), 60, 10 * 60_000) || hitLimit("gvem:" + email, 30, 10 * 60_000)) {
      return res.status(429).json({ error: "Too many requests. Try again in a little while." });
    }
    try {
      const idx = await getIndex(true);
      const g = (Array.isArray(idx.giveaways) ? idx.giveaways : []).find((x) => x && x.id === id);
      if (!g || g.status === "canceled") {
        return res.status(404).json({ error: "That giveaway does not exist." });
      }
      if (g.status === "drawn") return res.status(409).json({ error: "This giveaway has ended." });
      if (!(Number(g.closesAt) > Date.now())) {
        return res.status(409).json({ error: "Entries for this giveaway are closed." });
      }
      const entries = await getEntries(id, true);
      const already = entries.some((e) => cleanEmail(e.email) === email);
      if (!already && entries.length >= MAX_ENTRIES) {
        return res.status(409).json({ error: "This giveaway is full." });
      }
      if (!already) {
        await addEntry(id, email);
        cache.entries.set(id, { exp: Date.now() + ENTRY_TTL_MS, val: entries.concat([{ email, at: Date.now() }]) });
        // If a draw or cancel ran at the same moment, take the late entry back out.
        let latest = null;
        try {
          latest = await readIndex();
        } catch (e) {
          console.error("giveaway enter recheck failed:", e?.message || e);
        }
        if (latest) {
          const cur = (Array.isArray(latest.giveaways) ? latest.giveaways : []).find((x) => x && x.id === id);
          if (!cur || cur.status !== "open") {
            invalidateGiveawayCache();
            try {
              await removeEntry(id, email);
            } catch (e) {
              console.error("giveaway late entry cleanup failed:", e?.message || e);
            }
            return res.status(409).json({ error: "This giveaway has ended." });
          }
        }
      }
      res.json({ ok: true, already, entryCount: already ? entries.length : entries.length + 1 });
    } catch (e) {
      console.error("giveaway enter failed:", e?.message || e);
      res.status(502).json({ error: "Could not save your entry. Try again in a moment." });
    }
  });

  router.get("/admin", requireAdmin, async (req, res) => {
    if (!storeReady()) {
      return res.status(503).json({
        error: "Giveaway storage is not set up yet. Connect a Blob store to the Vercel project.",
        code: "store_not_set",
      });
    }
    try {
      const idx = await withDrawLock(async () => {
        const cur = await getIndex(true);
        if (pruneGiveaways(cur)) await writeIndex(cur);
        return cur;
      });
      const list = (Array.isArray(idx.giveaways) ? idx.giveaways : [])
        .slice()
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      const out = [];
      for (const g of list) {
        let entries = [];
        if (g.status === "open") {
          try {
            entries = await getEntries(g.id, true);
          } catch {}
        }
        out.push({ ...g, entries: entries.map((e) => ({ email: e.email, at: e.at })) });
      }
      res.json({ ok: true, admin: req.adminEmail, storage: storeKind(), giveaways: out });
    } catch (e) {
      console.error("giveaway admin load failed:", e?.message || e);
      res.status(502).json({ error: "Could not load giveaways. Try again in a moment." });
    }
  });

  router.post("/admin/create", requireAdmin, json, async (req, res) => {
    if (!storeReady()) {
      return res.status(503).json({
        error: "Giveaway storage is not set up yet. Connect a Blob store to the Vercel project.",
        code: "store_not_set",
      });
    }
    const title = String(req.body?.title || "").replace(/\s+/g, " ").trim();
    if (title.length < 2 || title.length > 80) {
      return res.status(400).json({ error: "Type a title from 2 to 80 characters." });
    }
    const prize = parsePrizeDays(req.body?.prizeDays);
    if (!prize.ok) {
      return res.status(400).json({ error: "Choose a prize from 1 to 3650 days, or unlimited." });
    }
    const winnersCount = Number(req.body?.winnersCount);
    if (!Number.isInteger(winnersCount) || winnersCount < 1 || winnersCount > 100) {
      return res.status(400).json({ error: "Choose from 1 to 100 winners." });
    }
    const closesAt = Number(req.body?.closesAt);
    const now = Date.now();
    if (!Number.isFinite(closesAt) || closesAt < now + 60_000 || closesAt > now + 366 * DAY_MS) {
      return res.status(400).json({ error: "Choose an end date between 1 minute and 1 year from now." });
    }
    try {
      const g = await withDrawLock(async () => {
        const idx = await getIndex(true);
        const item = {
          id: "gv_" + crypto.randomBytes(4).toString("hex"),
          title,
          prizeDays: prize.value,
          winnersCount,
          closesAt,
          createdAt: now,
          status: "open",
        };
        idx.giveaways = Array.isArray(idx.giveaways) ? idx.giveaways : [];
        idx.giveaways.push(item);
        await writeIndex(idx);
        invalidateGiveawayCache();
        return item;
      });
      res.json({ ok: true, giveaway: { ...g, entries: [] } });
    } catch (e) {
      console.error("giveaway create failed:", e?.message || e);
      res.status(502).json({ error: "Could not save the giveaway. Try again in a moment." });
    }
  });

  router.post("/admin/draw", requireAdmin, json, async (req, res) => {
    if (!storeReady()) {
      return res.status(503).json({
        error: "Giveaway storage is not set up yet. Connect a Blob store to the Vercel project.",
        code: "store_not_set",
      });
    }
    const id = String(req.body?.id || "");
    if (!/^gv_[a-z0-9]{6,16}$/.test(id)) {
      return res.status(404).json({ error: "That giveaway does not exist." });
    }
    try {
      const result = await withDrawLock(async () => {
        const idx = await getIndex(true);
        const g = (Array.isArray(idx.giveaways) ? idx.giveaways : []).find((x) => x && x.id === id);
        if (!g) return { status: 404, error: "That giveaway does not exist." };
        if (g.status === "drawn") return { status: 409, error: "Winners were already drawn." };
        if (g.status === "canceled") return { status: 409, error: "This giveaway was cancelled." };
        const entries = await getEntries(id, true);
        if (!entries.length) {
          return { status: 409, error: "This giveaway has no entries, so there is nobody to draw." };
        }
        pickWinners(g, entries, Date.now());
        await writeIndex(idx);
        try {
          await clearEntries(id);
        } catch (e) {
          console.error("giveaway entry cleanup failed:", e?.message || e);
        }
        invalidateGiveawayCache();
        return { giveaway: g };
      });
      if (result.error) return res.status(result.status).json({ error: result.error });
      const mail = await sendWinnerEmails(result.giveaway, siteUrl(req));
      res.json({
        ok: true,
        giveaway: { ...result.giveaway, entries: [] },
        ...mail,
      });
    } catch (e) {
      console.error("giveaway draw failed:", e?.message || e);
      res.status(502).json({ error: "Could not draw the winners. Try again in a moment." });
    }
  });

  router.post("/admin/cancel", requireAdmin, json, async (req, res) => {
    if (!storeReady()) {
      return res.status(503).json({
        error: "Giveaway storage is not set up yet. Connect a Blob store to the Vercel project.",
        code: "store_not_set",
      });
    }
    const id = String(req.body?.id || "");
    if (!/^gv_[a-z0-9]{6,16}$/.test(id)) {
      return res.status(404).json({ error: "That giveaway does not exist." });
    }
    try {
      const result = await withDrawLock(async () => {
        const idx = await getIndex(true);
        const g = (Array.isArray(idx.giveaways) ? idx.giveaways : []).find((x) => x && x.id === id);
        if (!g) return { status: 404, error: "That giveaway does not exist." };
        if (g.status === "drawn") {
          return { status: 409, error: "Winners are already drawn, so this giveaway cannot be cancelled." };
        }
        if (g.status !== "canceled") {
          g.status = "canceled";
          await writeIndex(idx);
          try {
            await clearEntries(id);
          } catch (e) {
            console.error("giveaway entry cleanup failed:", e?.message || e);
          }
          invalidateGiveawayCache();
        }
        return { ok: true };
      });
      if (result.error) return res.status(result.status).json({ error: result.error });
      res.json({ ok: true });
    } catch (e) {
      console.error("giveaway cancel failed:", e?.message || e);
      res.status(502).json({ error: "Could not cancel the giveaway. Try again in a moment." });
    }
  });

  app.use("/api/giveaway", router);
}
