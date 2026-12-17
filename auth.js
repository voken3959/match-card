/* Match Card — email login: send a 6-digit code by email, verify it, keep a session. */

import crypto from "node:crypto";
import express from "express";

const CODE_TTL_MS = 10 * 60_000;
const RESEND_COOLDOWN_S = 45;
const MAX_TRIES = 5;
const EMAIL_LIMIT = 5; // codes per email per hour
const IP_LIMIT = 20; // codes per IP per hour
const SESSION_TTL_S = 30 * 24 * 3600; // 30 days
const COOKIE = "mc_session";
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOT_READY = "Email login is not set up yet. Try again later.";

const isProd = () => process.env.NODE_ENV === "production";

function env(name) {
  return String(process.env[name] || "").trim();
}

function emailReady() {
  return Boolean(env("BREVO_API_KEY") && env("MAIL_FROM"));
}

function upstash() {
  return {
    url: env("UPSTASH_REDIS_REST_URL").replace(/\/+$/, ""),
    token: env("UPSTASH_REDIS_REST_TOKEN"),
  };
}

function storeReady() {
  const { url, token } = upstash();
  return Boolean(url && token);
}

// In production both the email sender and the shared store must be set.
// In local dev the code is logged to the console and kept in memory.
function ready() {
  return isProd() ? emailReady() && storeReady() : true;
}

function logNotReady() {
  const missing = [];
  if (!env("BREVO_API_KEY")) missing.push("BREVO_API_KEY");
  if (!env("MAIL_FROM")) missing.push("MAIL_FROM");
  if (!env("UPSTASH_REDIS_REST_URL")) missing.push("UPSTASH_REDIS_REST_URL");
  if (!env("UPSTASH_REDIS_REST_TOKEN")) missing.push("UPSTASH_REDIS_REST_TOKEN");
  console.error("auth not configured, missing:", missing.join(", "));
}

/* ------------------------------------------------------------------ */
/* Key-value store: Upstash Redis over REST, or memory for local dev    */
/* ------------------------------------------------------------------ */
const mem = (globalThis.__mcAuthMem ||= new Map());

function memGet(key) {
  const e = mem.get(key);
  if (!e) return null;
  if (e.exp && e.exp <= Date.now()) {
    mem.delete(key);
    return null;
  }
  return e.v;
}

async function upstashCall(cmd, args) {
  const { url, token } = upstash();
  const path = [cmd, ...args.map((a) => encodeURIComponent(String(a)))].join("/");
  const r = await fetch(`${url}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`store ${cmd} HTTP ${r.status}`);
  const j = await r.json();
  if (j.error) throw new Error(`store ${cmd}: ${j.error}`);
  return j.result;
}

async function kvGet(key) {
  if (!storeReady()) return memGet(key);
  const v = await upstashCall("get", [key]);
  return v == null ? null : String(v);
}

async function kvSet(key, value, ttlS) {
  if (!storeReady()) {
    mem.set(key, { v: String(value), exp: ttlS ? Date.now() + ttlS * 1000 : 0 });
    return;
  }
  if (ttlS) await upstashCall("set", [key, value, "EX", ttlS]);
  else await upstashCall("set", [key, value]);
}

async function kvDel(key) {
  if (!storeReady()) {
    mem.delete(key);
    return;
  }
  await upstashCall("del", [key]);
}

async function kvIncr(key, ttlS) {
  if (!storeReady()) {
    const prev = mem.get(key);
    const cur = Number(memGet(key) || 0) + 1;
    mem.set(key, { v: String(cur), exp: prev && prev.exp ? prev.exp : Date.now() + ttlS * 1000 });
    return cur;
  }
  const n = Number(await upstashCall("incr", [key]));
  if (n === 1) await upstashCall("expire", [key, ttlS]);
  return n;
}

/* ------------------------------------------------------------------ */
/* Code email (Brevo API)                                              */
/* ------------------------------------------------------------------ */
function codeHtml(code) {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#14201a">
  <div style="max-width:420px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px 26px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#3f7a55">Match Card</p>
    <h1 style="margin:0 0 14px;font-size:22px">Your sign-in code</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5">Type this code to sign in or create your account. It works for 10 minutes.</p>
    <div style="font-size:34px;font-weight:700;letter-spacing:10px;text-align:center;padding:14px 0 14px 10px;background:#eef7e2;border-radius:10px;color:#14201a">${code}</div>
    <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#6b7a72">If you did not ask for this code, ignore this email. Nobody can sign in without the code.</p>
  </div>
</body></html>`;
}

async function sendCodeEmail(email, code) {
  const key = env("BREVO_API_KEY");
  const from = env("MAIL_FROM");
  if (!key || !from) {
    if (isProd()) throw new Error("email is not configured");
    console.log(`[auth] dev code for ${email}: ${code}`);
    return;
  }
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": key,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: env("MAIL_FROM_NAME") || "Match Card", email: from },
      to: [{ email }],
      subject: `${code} is your Match Card code`,
      textContent: `Your Match Card sign-in code is ${code}. It works for 10 minutes. If you did not ask for this code, ignore this email.`,
      htmlContent: codeHtml(code),
    }),
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) {
    let msg = "";
    try {
      msg = (await r.json())?.message || "";
    } catch {}
    throw new Error(`Brevo HTTP ${r.status}${msg ? ": " + msg : ""}`);
  }
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */
function cleanEmail(v) {
  return String(v || "").trim().toLowerCase();
}

function validEmail(email) {
  return email.length >= 5 && email.length <= 254 && EMAIL_RX.test(email);
}

function hashCode(salt, code) {
  return crypto.createHash("sha256").update(`${salt}:${code}`).digest("hex");
}

function safeEqualHex(a, b) {
  const x = Buffer.from(String(a), "utf8");
  const y = Buffer.from(String(b), "utf8");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {}
  }
  return out;
}

function sessionCookie(req, token, maxAge) {
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = isProd() || proto === "https";
  return `${COOKIE}=${token || ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${
    secure ? "; Secure" : ""
  }`;
}

function tokenKey(token) {
  return "auth:sess:" + crypto.createHash("sha256").update(token).digest("hex");
}

function ipKey(req) {
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const ip = xf || req.socket?.remoteAddress || "unknown";
  return "auth:rlip:" + crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);
}

function send(res, code, body) {
  res.set("Cache-Control", "no-store");
  res.status(code).json(body);
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */
export function mountAuth(app) {
  const router = express.Router();
  const json = express.json({ limit: "4kb" });

  router.post("/request-code", json, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!ready()) {
      logNotReady();
      return send(res, 503, { error: NOT_READY });
    }
    const email = cleanEmail(req.body?.email);
    if (!validEmail(email)) return send(res, 400, { error: "Type a valid email address." });

    try {
      if (await kvGet("auth:cool:" + email)) {
        return send(res, 429, {
          error: `A code was just sent. Wait ${RESEND_COOLDOWN_S} seconds, then try again.`,
        });
      }
      const nEmail = await kvIncr("auth:rl:email:" + email, 3600);
      const nIp = await kvIncr(ipKey(req), 3600);
      if (nEmail > EMAIL_LIMIT) {
        return send(res, 429, { error: "Too many codes for this email. Try again in an hour." });
      }
      if (nIp > IP_LIMIT) {
        return send(res, 429, { error: "Too many requests. Try again in a little while." });
      }

      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
      const salt = crypto.randomBytes(8).toString("hex");
      const record = JSON.stringify({
        salt,
        hash: hashCode(salt, code),
        attempts: 0,
        exp: Date.now() + CODE_TTL_MS,
      });

      try {
        await sendCodeEmail(email, code);
      } catch (e) {
        console.error("auth email failed:", e?.message || e);
        return send(res, 502, { error: "Could not send the email. Try again in a moment." });
      }

      await kvSet("auth:code:" + email, record, Math.ceil(CODE_TTL_MS / 1000));
      await kvSet("auth:cool:" + email, "1", RESEND_COOLDOWN_S);

      const body = { ok: true, email, expiresIn: Math.ceil(CODE_TTL_MS / 1000) };
      if (!emailReady() && !isProd()) body.devCode = code;
      send(res, 200, body);
    } catch (e) {
      console.error("request-code failed:", e?.message || e);
      send(res, 502, { error: "Could not send the code right now. Try again in a moment." });
    }
  });

  router.post("/verify-code", json, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!ready()) {
      logNotReady();
      return send(res, 503, { error: NOT_READY });
    }
    const email = cleanEmail(req.body?.email);
    const code = String(req.body?.code || "").replace(/\s+/g, "");
    if (!validEmail(email)) return send(res, 400, { error: "Type a valid email address." });
    if (!/^\d{6}$/.test(code)) return send(res, 400, { error: "Type the 6-digit code from the email." });

    try {
      const raw = await kvGet("auth:code:" + email);
      if (!raw) {
        return send(res, 400, { error: "That code has expired or was already used. Send a new code." });
      }
      let rec = null;
      try {
        rec = JSON.parse(raw);
      } catch {}
      if (!rec || !rec.hash || !rec.salt || Date.now() > Number(rec.exp || 0)) {
        await kvDel("auth:code:" + email);
        return send(res, 400, { error: "That code has expired. Send a new code." });
      }
      const attempts = Number(rec.attempts || 0);
      if (attempts >= MAX_TRIES) {
        await kvDel("auth:code:" + email);
        return send(res, 429, { error: "Too many wrong tries. Send a new code." });
      }
      if (!safeEqualHex(hashCode(rec.salt, code), rec.hash)) {
        const next = attempts + 1;
        if (next >= MAX_TRIES) {
          await kvDel("auth:code:" + email);
          return send(res, 429, { error: "Too many wrong tries. Send a new code." });
        }
        rec.attempts = next;
        const left = Math.max(1, Math.ceil((Number(rec.exp) - Date.now()) / 1000));
        await kvSet("auth:code:" + email, JSON.stringify(rec), left);
        const triesLeft = MAX_TRIES - next;
        return send(res, 400, {
          error: `That code is not right. ${triesLeft} ${triesLeft === 1 ? "try" : "tries"} left.`,
        });
      }

      await kvDel("auth:code:" + email);

      // Create the account on the first verified code; sign in on later ones.
      const now = Date.now();
      const rawUser = await kvGet("auth:user:" + email);
      let user = null;
      try {
        user = rawUser ? JSON.parse(rawUser) : null;
      } catch {}
      const created = !user || !user.createdAt;
      if (created) user = { email, createdAt: now, lastLoginAt: now };
      else user.lastLoginAt = now;
      await kvSet("auth:user:" + email, JSON.stringify(user));

      const token = crypto.randomBytes(32).toString("base64url");
      await kvSet(tokenKey(token), email, SESSION_TTL_S);
      res.setHeader("Set-Cookie", sessionCookie(req, token, SESSION_TTL_S));
      send(res, 200, { ok: true, user: { email }, created });
    } catch (e) {
      console.error("verify-code failed:", e?.message || e);
      send(res, 502, { error: "Could not check the code right now. Try again in a moment." });
    }
  });

  router.get("/me", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const token = parseCookies(req)[COOKIE];
    if (!token) return res.json({ user: null });
    try {
      const email = token && ready() ? await kvGet(tokenKey(token)) : null;
      if (!email) {
        if (ready()) res.setHeader("Set-Cookie", sessionCookie(req, "", 0));
        return res.json({ user: null });
      }
      res.json({ user: { email } });
    } catch (e) {
      console.error("auth me failed:", e?.message || e);
      res.status(502).json({ user: null, error: "Could not check your session." });
    }
  });

  router.post("/sign-out", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const token = parseCookies(req)[COOKIE];
    try {
      if (token && ready()) await kvDel(tokenKey(token));
    } catch (e) {
      console.error("sign-out failed:", e?.message || e);
    }
    res.setHeader("Set-Cookie", sessionCookie(req, "", 0));
    send(res, 200, { ok: true });
  });

  app.use("/api/auth", router);
}
