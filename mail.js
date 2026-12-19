/* FSRM — small SMTP mailer (implicit TLS on 465, STARTTLS on 587). */

import crypto from "node:crypto";
import net from "node:net";
import tls from "node:tls";

const EHLO_NAME = "fsrm-app.vercel.app";

function env(name) {
  return String(process.env[name] || "").trim();
}

export function smtpConfig() {
  const user = env("SMTP_USER");
  const pass = env("SMTP_PASS");
  const host = env("SMTP_HOST") || "smtp.gmail.com";
  const port = Number(env("SMTP_PORT")) || 465;
  const secure = env("SMTP_SECURE") ? env("SMTP_SECURE") === "true" : port === 465;
  return { user, pass, host, port, secure, from: user, name: mailFromName() };
}

export function emailConfigured() {
  const c = smtpConfig();
  return Boolean(c.user && c.pass);
}

export function mailFromName() {
  return env("MAIL_FROM_NAME") || "FSRM";
}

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
    s.setTimeout(8000, () => s.destroy(new Error("SMTP timeout")));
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
      wrapB64(html || `<pre>${text}</pre>`),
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

// Send one plain + HTML email. Throws when SMTP is not configured or fails.
export async function sendMail({ to, subject, text, html }) {
  const c = smtpConfig();
  if (!c.user || !c.pass) throw new Error("email is not configured");
  // Gmail shows app passwords in groups of four letters; the spaces are not part of it.
  const pass = c.host.toLowerCase().endsWith("gmail.com") ? c.pass.replace(/\s+/g, "") : c.pass;
  await smtpSend({
    host: c.host,
    port: c.port,
    secure: c.secure,
    user: c.user,
    pass,
    from: c.from,
    fromName: c.name,
    to,
    subject,
    text,
    html,
  });
}
