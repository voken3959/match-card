/* FSRM — email login: send a code through your own mailbox (SMTP), verify it, keep a signed-in cookie. */

import crypto from "node:crypto";
import net from "node:net";
import tls from "node:tls";
import express from "express";
import { mountPremium } from "./premium.js";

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
const EHLO_NAME = "fsrm-app.vercel.app";

const isProd = () => process.env.NODE_ENV === "production";

function env(name) {
  return String(process.env[name] || "").trim();
}

function smtp() {
  const user = env("SMTP_USER");
  const pass = env("SMTP_PASS");
  const host = env("SMTP_HOST") || "smtp.gmail.com";
  const port = Number(env("SMTP_PORT")) || 465;
  const secure = env("SMTP_SECURE") ? env("SMTP_SECURE") === "true" : port === 465;
  return { user, pass, host, port, secure, from: user, name: env("MAIL_FROM_NAME") || "FSRM" };
}

function emailReady() {
  const c = smtp();
  return Boolean(c.user && c.pass);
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
/* Small SMTP client (implicit TLS on 465, STARTTLS on 587)             */
/* ------------------------------------------------------------------ */
function smtpReader(socket) {
  let buf = "";
  let lines = [];
  const queue = [];
  const waiters = [];
  let failure = null;

  const fail = (err) => {
    if (failure) return;
    failure = err || new Error("SMTP connection closed");
    while (waiters.length) waiters.shift().reject(failure);
  };
  const onData = (chunk) => {
    buf += chunk.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, "");
      buf = buf.slice(i + 1);
      lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        const reply = { code: Number(line.slice(0, 3)), text: lines.join(" ") };
        lines = [];
        const w = waiters.shift();
        if (w) w.resolve(reply);
        else queue.push(reply);
      }
    }
  };
  const onErr = (e) => fail(e);
  const onClose = () => fail(new Error("SMTP connection closed"));
  socket.on("data", onData);
  socket.on("error", onErr);
  socket.on("close", onClose);

  return {
    next() {
      if (queue.length) return Promise.resolve(queue.shift());
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
    },
    detach() {
      socket.removeListener("data", onData);
      socket.removeListener("error", onErr);
      socket.removeListener("close", onClose);
    },
  };
}

function tlsName(host) {
  // SNI must be a host name, not an IP address (RFC 6066).
  return net.isIP(host) ? {} : { servername: host };
}

function openSocket(host, port, secure) {
  return new Promise((resolve, reject) => {
    const s = secure
      ? tls.connect({ host, port, ...tlsName(host) }, () => resolve(s))
      : net.connect({ host, port }, () => resolve(s));
    s.once("error", reject);
    s.setTimeout(15000, () => s.destroy(new Error("SMTP timeout")));
  });
}

function encodeWord(s) {
  return `=?UTF-8?B?${Buffer.from(String(s), "utf8").toString("base64")}?=`;
}

function wrapB64(s) {
  return Buffer.from(String(s), "utf8")
    .toString("base64")
    .replace(/.{1,76}/g, "$&\r\n")
    .replace(/\r\n$/, "");
}

async function smtpSend({ host, port, secure, user, pass, from, fromName, to, subject, text, html }) {
  let socket = await openSocket(host, port, secure);
  let reader = smtpReader(socket);

  const expect = async (...codes) => {
    const rep = await reader.next();
    if (!codes.includes(rep.code)) throw new Error(`SMTP ${rep.code}: ${rep.text.slice(0, 180)}`);
    return rep;
  };
  const say = (line) => socket.write(line + "\r\n");

  try {
    await expect(220);
    say(`EHLO ${EHLO_NAME}`);
    let rep = await expect(250);
    if (!secure) {
      if (!/STARTTLS/i.test(rep.text)) throw new Error("SMTP server does not offer STARTTLS");
      say("STARTTLS");
      await expect(220);
      reader.detach();
      const plain = socket;
      socket = await new Promise((resolve, reject) => {
        const t = tls.connect({ socket: plain, ...tlsName(host) }, () => resolve(t));
        t.once("error", reject);
      });
      reader = smtpReader(socket);
      say(`EHLO ${EHLO_NAME}`);
      await expect(250);
    }

    say("AUTH LOGIN");
    await expect(334);
    say(Buffer.from(user, "utf8").toString("base64"));
    await expect(334);
    say(Buffer.from(pass, "utf8").toString("base64"));
    await expect(235);

    say(`MAIL FROM:<${from}>`);
    await expect(250);
    say(`RCPT TO:<${to}>`);
    await expect(250, 251);
    say("DATA");
    await expect(354);

    const domain = String(from).split("@")[1] || "localhost";
    const boundary = "fsrm-" + crypto.randomBytes(12).toString("hex");
    const headers = [
      `From: ${fromName ? encodeWord(fromName) + " " : ""}<${from}>`,
      `To: <${to}>`,
      `Subject: ${encodeWord(subject)}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${crypto.randomBytes(12).toString("hex")}@${domain}>`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ];
    const body = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      wrapB64(text),
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      wrapB64(html),
      `--${boundary}--`,
    ].join("\r\n");
    const message = headers.join("\r\n") + "\r\n\r\n" + body;
    const stuffed = message
      .split("\r\n")
      .map((l) => (l.startsWith(".") ? "." + l : l))
      .join("\r\n");
    socket.write(stuffed + "\r\n.\r\n");
    await expect(250);
    say("QUIT");
    await reader.next().catch(() => {});
  } finally {
    try {
      reader.detach();
    } catch {}
    try {
      socket.end();
    } catch {}
  }
}

/* ------------------------------------------------------------------ */
/* Code email                                                          */
/* ------------------------------------------------------------------ */
function codeHtml(code) {
  const spaced = [...code].join(" ");
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#14201a">
  <div style="max-width:420px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px 26px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#3f7a55">FSRM · Football Score Result Maker</p>
    <h1 style="margin:0 0 14px;font-size:22px">Your sign-in code</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5">Type this code to sign in or create your account. It works for 10 minutes.</p>
    <div style="font-size:32px;font-weight:700;letter-spacing:4px;text-align:center;padding:14px 0;background:#eef7e2;border-radius:10px;color:#14201a">${spaced}</div>
    <p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#6b7a72">If you did not ask for this code, ignore this email. Nobody can sign in without the code.</p>
  </div>
</body></html>`;
}

async function sendCodeEmail(email, code) {
  const c = smtp();
  if (!c.user || !c.pass) {
    if (isProd()) throw new Error("email is not configured");
    console.log(`[auth] dev code for ${email}: ${code}`);
    return;
  }
  const host = c.host.toLowerCase();
  // Gmail shows app passwords in groups of four letters; the spaces are not part of it.
  const pass = host.endsWith("gmail.com") ? c.pass.replace(/\s+/g, "") : c.pass;
  const text = `Your FSRM sign-in code is ${code}. It works for 10 minutes. If you did not ask for this code, ignore this email.`;
  await smtpSend({
    host: c.host,
    port: c.port,
    secure: c.secure,
    user: c.user,
    pass,
    from: c.from,
    fromName: c.name,
    to: email,
    subject: `${code} is your FSRM code`,
    text,
    html: codeHtml(code),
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
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xf || req.socket?.remoteAddress || "unknown";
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
      await sendCodeEmail(email, code);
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
}
