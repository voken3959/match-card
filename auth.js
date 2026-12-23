/* FSRM — email login: send a code through your own mailbox (SMTP), verify it, keep a signed-in cookie. */

import crypto from "node:crypto";
import express from "express";
import { mountPremium } from "./premium.js";
import { mountGiveaway } from "./giveaway.js";
import { emailConfigured, sendMail } from "./mail.js";

const CODE_TTL_MS = 10 * 60_000;
const CODE_TTL_S = 600;
const RESEND_COOLDOWN_S = 45;
const MAX_TRIES = 5;
const EMAIL_LIMIT = 5; // codes per email per 15 minutes (best effort, per server instance)
const EMAIL_WINDOW_MS = 15 * 60_000;
const IP_LIMIT = 20; // codes per IP per hour (best effort, per server instance)
const IP_WINDOW_MS = 60 * 60_000;
const SESSION_TTL_S = 30 * 24 * 3600; // 30 days
const OTP_COOKIE = "mc_otp";
const TRY_COOKIE = "mc_try";
const COOL_COOKIE = "mc_cool";
const SESSION_COOKIE = "mc_session";
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOT_READY = "Email login is not set up yet. Try again later.";
const DEV_SECRET = "fsrm-local-dev-secret";

const isProd = () => process.env.NODE_ENV === "production";

function env(name) {
  return String(process.env[name] || "").trim();
}

function emailReady() {
  return emailConfigured();
}

// The login cookies are signed with AUTH_SECRET, or with the mail password when
// AUTH_SECRET is not set, so no extra setting is needed.
function secret() {
  return env("AUTH_SECRET") || env("SMTP_PASS") || (isProd() ? "" : DEV_SECRET);
}

function ready() {
  return isProd() ? emailReady() && secret().length >= 12 : true;
}

function logNotReady() {
  const missing = [];
  if (!env("SMTP_USER")) missing.push("SMTP_USER");
  if (!env("SMTP_PASS")) missing.push("SMTP_PASS");
  console.error("auth not configured, missing:", missing.join(", "));
}

/* ------------------------------------------------------------------ */
/* Code email                                                          */
/* ------------------------------------------------------------------ */
const DEFAULT_SITE_URL = "https://fsrm-app.vercel.app";
const FONT_DISPLAY = "'Space Grotesk','Trebuchet MS','Segoe UI',Helvetica,Arial,sans-serif";
const FONT_BODY = "'PT Sans','Segoe UI',Helvetica,Arial,sans-serif";

// Use APP_URL when set, otherwise the address the request came to.
function siteUrl(req) {
  const fixed = env("APP_URL").replace(/\/+$/, "");
  if (fixed) return normaliseSite(fixed);
  if (!req) return DEFAULT_SITE_URL;
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() || req.protocol || "https";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "fsrm-app.vercel.app").split(",")[0].trim();
  return normaliseSite(`${proto}://${host}`);
}

function normaliseSite(raw) {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== "https:" && u.protocol !== "http:") return DEFAULT_SITE_URL;
    return u.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function codeText(code, site = DEFAULT_SITE_URL) {
  const base = normaliseSite(site);
  return `FSRM — Football Score Result Maker\n\nYour FSRM sign-in code is ${code}. It works for 10 minutes.\n\nCheck your spam or junk folder. This code often lands there. If you find it in spam, mark the email as "Not spam" so the next code reaches your inbox.\n\nIf you did not ask for this code, ignore this email. Nobody can sign in without the code.\n\nOpen FSRM: ${base}/`;
}

export function codeHtml(code, site = DEFAULT_SITE_URL) {
  const base = normaliseSite(site);
  const digits = String(code).replace(/\D/g, "");
  const first = digits.slice(0, 4);
  const second = digits.slice(4);
  return `<!doctype html>
<html lang="en" style="background-color:#0a071b;background-image:linear-gradient(160deg,#1b1545 0%,#110c2c 48%,#080616 100%);">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light only">
  <meta name="supported-color-schemes" content="light only">
  <title>Your FSRM sign-in code</title>
  <style>
    @media (min-width: 601px) {
      .email-shell { padding: 28px 12px 34px !important; }
      .email-header { padding: 0 6px 20px !important; }
      .email-wordmark { font-size: 30px !important; }
      .email-eyebrow { margin-top: 7px !important; font-size: 9.5px !important; letter-spacing: 2px !important; }
      .email-secure { padding: 7px 13px !important; font-size: 9.5px !important; letter-spacing: 1.6px !important; }
      .email-card { padding: 34px 34px 30px !important; border-radius: 24px !important; }
      .email-kicker { font-size: 10px !important; }
      .email-title { font-size: 34px !important; }
      .email-lead { margin-bottom: 24px !important; font-size: 15px !important; }
      .email-code-panel { border-radius: 18px !important; }
      .email-code-pad { padding: 20px 16px 22px !important; }
      .email-code { font-size: 38px !important; letter-spacing: 7px !important; }
      .email-code-gap { margin-left: 14px !important; }
      .email-cta { padding-top: 22px !important; }
      .email-foot { padding: 22px 10px 0 !important; }
    }
  </style>
</head>
<body class="body" style="margin:0;padding:0;background-color:#0a071b;background-image:linear-gradient(160deg,#1b1545 0%,#110c2c 48%,#080616 100%);color:#ffffff;">
  <div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:#0a071b;mso-hide:all;">Your FSRM sign-in code is ${first} ${second}. It works for 10 minutes.&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;&#847;&nbsp;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0a071b" style="margin:0;padding:0;background-color:#0a071b;background-image:linear-gradient(160deg,#1b1545 0%,#110c2c 48%,#080616 100%);">
    <tr>
      <td class="email-shell" align="center" style="padding:14px 10px 22px;background-color:#0d0a21;background-image:linear-gradient(160deg,#1b1545 0%,#110c2c 48%,#080616 100%);">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
          <tr>
            <td style="padding:0 2px 14px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-radius:999px;overflow:hidden;">
                <tr>
                  <td width="100%" height="2" bgcolor="#8f86e8" style="height:2px;line-height:2px;font-size:0;background-color:#8f86e8;background-image:linear-gradient(90deg,#2e2560 0%,#b8b1ff 50%,#2e2560 100%);">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-header" style="padding:0 2px 14px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle" style="font-family:${FONT_DISPLAY};">
                    <div class="email-wordmark" style="font-family:${FONT_DISPLAY};font-size:26px;font-weight:700;line-height:1;letter-spacing:-1px;color:#ffffff;">FSRM<span style="color:#b8b1ff;">.</span></div>
                    <div class="email-eyebrow" style="margin-top:5px;font-family:${FONT_DISPLAY};font-size:8.5px;font-weight:700;line-height:1.2;letter-spacing:1.5px;text-transform:uppercase;color:#b8b1e8;">Football Score Result Maker</div>
                  </td>
                  <td align="right" valign="middle" style="font-family:${FONT_DISPLAY};">
                    <span class="email-secure" style="display:inline-block;padding:6px 10px;border:1px solid #6b60b0;border-radius:999px;background-color:#2a2157;background-image:linear-gradient(180deg,#302762 0%,#1d1642 100%);color:#ffffff;font-family:${FONT_DISPLAY};font-size:9px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase;line-height:1;white-space:nowrap;"><span style="color:#c7c1ff;">&#9679;</span>&nbsp;Sign in</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-card" bgcolor="#1a133d" style="padding:24px 20px 22px;border:1px solid #5a4f9c;border-top-color:#9b91e6;border-radius:20px;background-color:#1a133d;background-image:linear-gradient(155deg,#2e2560 0%,#1a133d 48%,#130e2d 100%);font-family:${FONT_BODY};">
              <div style="height:1px;margin:0 0 16px;background-color:#8f86e8;background-image:linear-gradient(90deg,#3a2f7a 0%,#cfc9ff 48%,#3a2f7a 100%);font-size:0;line-height:1px;">&nbsp;</div>
              <p class="email-kicker" style="margin:0 0 10px;font-family:${FONT_DISPLAY};font-size:9.5px;font-weight:700;letter-spacing:2px;text-transform:uppercase;line-height:1.4;color:#c7c1ff;"><span style="color:#c7c1ff;">&#9679;</span>&nbsp;One-time pass</p>
              <h1 class="email-title" style="margin:0 0 10px;font-family:${FONT_DISPLAY};font-size:28px;font-weight:700;line-height:1.08;letter-spacing:-1px;color:#ffffff;">Your sign-in code</h1>
              <p class="email-lead" style="margin:0 0 20px;font-family:${FONT_BODY};font-size:13.5px;line-height:1.6;color:#e6e1ff;">Type this code to sign in or create your account. It expires in 10 minutes.</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-code-panel" bgcolor="#1a143f" style="border:1px solid #5a4f9c;border-top-color:#9b91e6;border-radius:16px;background-color:#1a143f;background-image:linear-gradient(180deg,#241b52 0%,#140f33 100%);">
                <tr>
                  <td class="email-code-pad" style="padding:18px 10px 20px;text-align:center;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px;">
                      <tr>
                        <td align="left" style="font-family:${FONT_DISPLAY};font-size:9px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;line-height:1.2;color:#c7c1f4;">Sign-in code</td>
                        <td align="right" style="font-family:${FONT_DISPLAY};font-size:9px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;line-height:1.2;color:#ffffff;">10 min</td>
                      </tr>
                    </table>
                    <div class="email-code" style="font-family:${FONT_DISPLAY};font-size:30px;font-weight:700;line-height:1;letter-spacing:5px;color:#ffffff;white-space:nowrap;">${first}<span class="email-code-gap" style="display:inline-block;margin-left:10px;">${second}</span></div>
                  </td>
                </tr>
              </table>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-spam" bgcolor="#1c1545" style="margin-top:16px;border:1px solid #51468f;border-top-color:#8f86e8;border-radius:14px;background-color:#1c1545;background-image:linear-gradient(180deg,#251c52 0%,#171033 100%);">
                <tr>
                  <td width="32" valign="top" style="padding:12px 0 12px 13px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="24" height="24" align="center" valign="middle" bgcolor="#33296e" style="width:24px;height:24px;border:1px solid #8f86e8;border-radius:999px;background-color:#33296e;background-image:linear-gradient(180deg,#3b307c 0%,#281f5c 100%);color:#ffffff;font-family:${FONT_DISPLAY};font-size:13px;font-weight:700;line-height:24px;">!</td></tr></table>
                  </td>
                  <td valign="top" style="padding:11px 13px 11px 9px;font-family:${FONT_BODY};">
                    <div style="margin-bottom:3px;font-family:${FONT_DISPLAY};font-size:13.5px;font-weight:700;line-height:1.35;color:#ffffff;">Check your spam or junk folder</div>
                    <div style="font-family:${FONT_BODY};font-size:12.5px;line-height:1.55;color:#e0dbff;">This code often lands there. If you find it in spam, mark the email as &quot;Not spam&quot; so the next code reaches your inbox.</div>
                  </td>
                </tr>
              </table>
              <p style="margin:16px 0 0;padding-top:14px;border-top:1px solid #423a78;font-family:${FONT_BODY};font-size:12px;line-height:1.6;color:#c7c1f4;">If you did not ask for this code, ignore this email. Nobody can sign in without the code.</p>
            </td>
          </tr>
          <tr>
            <td class="email-cta" align="center" style="padding:18px 12px 0;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" bgcolor="#2f256f" style="border:1px solid #8f86e8;border-radius:999px;background-color:#2f256f;background-image:linear-gradient(180deg,#3a2e86 0%,#251c5e 100%);">
                    <a href="${base}/" style="display:inline-block;padding:11px 24px;font-family:${FONT_DISPLAY};font-size:13px;font-weight:700;line-height:1.2;letter-spacing:0.2px;color:#ffffff;text-decoration:none;">Open FSRM &rarr;</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="email-foot" align="center" style="padding:18px 6px 0;font-family:${FONT_BODY};">
              <p style="margin:0 0 8px;font-family:${FONT_DISPLAY};font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;line-height:1.5;color:#b8b1e8;">FSRM &middot; Football Score Result Maker</p>
              <p style="margin:0 0 10px;font-family:${FONT_BODY};font-size:11.5px;line-height:1.6;color:#a79fdf;">This automated email was sent because someone asked for a sign-in code at FSRM.</p>
              <p style="margin:0;font-family:${FONT_BODY};font-size:11.5px;line-height:1.6;color:#a79fdf;"><a href="${base}/" style="color:#e6e1ff;text-decoration:underline;">Website</a> &nbsp;&middot;&nbsp; <a href="${base}/privacy.html" style="color:#e6e1ff;text-decoration:underline;">Privacy</a> &nbsp;&middot;&nbsp; <a href="${base}/terms.html" style="color:#e6e1ff;text-decoration:underline;">Terms</a> &nbsp;&middot;&nbsp; <a href="${base}/contact.html" style="color:#e6e1ff;text-decoration:underline;">Contact</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendCodeEmail(email, code, req) {
  if (!emailReady()) {
    if (isProd()) throw new Error("email is not configured");
    console.log(`[auth] dev code for ${email}: ${code}`);
    return;
  }
  const site = siteUrl(req);
  await sendMail({
    to: email,
    subject: `${code} is your FSRM code`,
    text: codeText(code, site),
    html: codeHtml(code, site),
  });
}

/* ------------------------------------------------------------------ */
/* Cookies: signed with HMAC so the server does not need a database     */
/* ------------------------------------------------------------------ */
function cleanEmail(v) {
  return String(v || "").trim().toLowerCase();
}

function validEmail(email) {
  return email.length >= 5 && email.length <= 254 && EMAIL_RX.test(email);
}

function sign(value) {
  return crypto.createHmac("sha256", secret()).update(value).digest("base64url");
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a), "utf8");
  const y = Buffer.from(String(b), "utf8");
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function makeToken(obj) {
  const p = Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
  return `${p}.${sign(p)}`;
}

function readToken(token) {
  if (!token) return null;
  const i = token.indexOf(".");
  if (i < 1) return null;
  const p = token.slice(0, i);
  const s = token.slice(i + 1);
  if (!safeEqual(s, sign(p))) return null;
  try {
    return JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function otpSig(payloadB64, code) {
  return crypto.createHmac("sha256", secret()).update(`otp|${payloadB64}|${code}`).digest("base64url");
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

function setCookie(res, req, name, value, maxAge) {
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = isProd() || proto === "https";
  res.append(
    "Set-Cookie",
    `${name}=${value || ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`
  );
}

function clearOtp(res, req) {
  setCookie(res, req, OTP_COOKIE, "", 0);
  setCookie(res, req, TRY_COOKIE, "", 0);
}

function send(res, code, body) {
  res.set("Cache-Control", "no-store");
  res.status(code).json(body);
}

/* ------------------------------------------------------------------ */
/* Small in-memory limit on how many codes one person can ask for       */
/* ------------------------------------------------------------------ */
const rl = (globalThis.__fsrmAuthRl ||= new Map());

function hitLimit(key, limit, windowMs) {
  const now = Date.now();
  const arr = (rl.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  rl.set(key, arr);
  if (rl.size > 5000) rl.clear();
  return arr.length > limit;
}

function ipOf(req) {
  const real = String(req.headers["x-real-ip"] || req.headers["x-vercel-forwarded-for"] || "").split(",")[0].trim();
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return real || xf || req.socket?.remoteAddress || "unknown";
}

function makeCode() {
  return String(crypto.randomInt(0, 100_000_000)).padStart(8, "0");
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */
export function sessionEmail(req) {
  if (!ready()) return "";
  const s = readToken(parseCookies(req)[SESSION_COOKIE]);
  const age = s ? Date.now() - Number(s.iat || 0) : Infinity;
  if (!s || !s.e || !(age >= 0 && age < SESSION_TTL_S * 1000)) return "";
  return String(s.e);
}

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

    const cookies = parseCookies(req);
    const cool = readToken(cookies[COOL_COOKIE]);
    if (cool && Number(cool.x) > Date.now()) {
      const wait = Math.max(1, Math.ceil((Number(cool.x) - Date.now()) / 1000));
      return send(res, 429, { error: `A code was just sent. Wait ${wait} seconds, then try again.` });
    }
    if (hitLimit("ip:" + ipOf(req), IP_LIMIT, IP_WINDOW_MS)) {
      return send(res, 429, { error: "Too many requests. Try again in a little while." });
    }
    if (hitLimit("em:" + email, EMAIL_LIMIT, EMAIL_WINDOW_MS)) {
      return send(res, 429, { error: "Too many codes for this email. Try again in a little while." });
    }

    const code = makeCode();
    try {
      await sendCodeEmail(email, code, req);
    } catch (e) {
      console.error("auth email failed:", e?.message || e);
      return send(res, 502, { error: "Could not send the email. Try again in a moment." });
    }

    const exp = Date.now() + CODE_TTL_MS;
    const pB64 = Buffer.from(JSON.stringify({ e: email, x: exp }), "utf8").toString("base64url");
    setCookie(res, req, OTP_COOKIE, `${pB64}.${otpSig(pB64, code)}`, CODE_TTL_S);
    setCookie(res, req, TRY_COOKIE, makeToken({ e: email, n: 0, x: exp }), CODE_TTL_S);
    setCookie(res, req, COOL_COOKIE, makeToken({ x: Date.now() + RESEND_COOLDOWN_S * 1000 }), RESEND_COOLDOWN_S);

    const body = { ok: true, email, expiresIn: CODE_TTL_S };
    if (!emailReady() && !isProd()) body.devCode = code;
    send(res, 200, body);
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
    if (!/^\d{8}$/.test(code)) return send(res, 400, { error: "Type the 8-digit code from the email." });
    if (hitLimit("vfip:" + ipOf(req), 40, 15 * 60_000) || hitLimit("vfem:" + email, 15, 15 * 60_000)) {
      return send(res, 429, { error: "Too many tries. Wait a few minutes, then try again." });
    }

    const cookies = parseCookies(req);
    const rawOtp = cookies[OTP_COOKIE] || "";
    const i = rawOtp.indexOf(".");
    if (i < 1) {
      return send(res, 400, { error: "That code has expired or was already used. Send a new code." });
    }
    const pB64 = rawOtp.slice(0, i);
    const sig = rawOtp.slice(i + 1);
    let payload = null;
    try {
      payload = JSON.parse(Buffer.from(pB64, "base64url").toString("utf8"));
    } catch {}
    if (!payload || payload.e !== email || !(Number(payload.x) > Date.now())) {
      clearOtp(res, req);
      return send(res, 400, { error: "That code has expired. Send a new code." });
    }

    const tries = readToken(cookies[TRY_COOKIE]);
    const n = tries && tries.e === email ? Number(tries.n) || 0 : 0;
    if (n >= MAX_TRIES) {
      clearOtp(res, req);
      return send(res, 429, { error: "Too many wrong tries. Send a new code." });
    }
    if (!safeEqual(otpSig(pB64, code), sig)) {
      const next = n + 1;
      if (next >= MAX_TRIES) {
        clearOtp(res, req);
        return send(res, 429, { error: "Too many wrong tries. Send a new code." });
      }
      const left = Math.max(1, Math.ceil((Number(payload.x) - Date.now()) / 1000));
      setCookie(res, req, TRY_COOKIE, makeToken({ e: email, n: next, x: Number(payload.x) }), left);
      const triesLeft = MAX_TRIES - next;
      return send(res, 400, {
        error: `That code is not right. ${triesLeft} ${triesLeft === 1 ? "try" : "tries"} left.`,
      });
    }

    clearOtp(res, req);
    setCookie(res, req, COOL_COOKIE, "", 0);
    setCookie(res, req, SESSION_COOKIE, makeToken({ e: email, iat: Date.now() }), SESSION_TTL_S);
    send(res, 200, { ok: true, user: { email } });
  });

  router.get("/me", (req, res) => {
    res.set("Cache-Control", "no-store");
    const cookies = parseCookies(req);
    const s = ready() ? readToken(cookies[SESSION_COOKIE]) : null;
    const age = s ? Date.now() - Number(s.iat || 0) : Infinity;
    if (!s || !s.e || !(age >= 0 && age < SESSION_TTL_S * 1000)) {
      if (cookies[SESSION_COOKIE]) setCookie(res, req, SESSION_COOKIE, "", 0);
      return res.json({ user: null });
    }
    res.json({ user: { email: String(s.e) } });
  });

  router.post("/sign-out", (req, res) => {
    res.set("Cache-Control", "no-store");
    setCookie(res, req, SESSION_COOKIE, "", 0);
    send(res, 200, { ok: true });
  });

  app.use("/api/auth", router);
  mountPremium(app, sessionEmail);
  mountGiveaway(app, sessionEmail);
}
