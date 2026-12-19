/* FSRM — giveaway storage. A private Vercel Blob store in production, a local JSON file in development. */

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const INDEX_PATH = "fsrm/giveaways.json";
const ENTRY_PREFIX = "fsrm/entries/";
const BLOB_API_VERSION = "13";

function env(name) {
  return String(process.env[name] || "").trim();
}

export function blobAuth() {
  const token = env("BLOB_READ_WRITE_TOKEN");
  if (token) {
    const parts = token.split("_");
    const storeId = parts.length >= 4 ? parts[3] : "";
    if (storeId) return { token, storeId };
  }
  const oidc = env("VERCEL_OIDC_TOKEN");
  const store = env("BLOB_STORE_ID").replace(/^store_/, "");
  if (oidc && store) return { token: oidc, storeId: store };
  return null;
}

export function storeKind() {
  if (blobAuth()) return "blob";
  return env("VERCEL") ? "none" : "file";
}

export function storeReady() {
  return storeKind() !== "none";
}

function b64url(text) {
  return Buffer.from(String(text), "utf8").toString("base64url");
}

function unb64url(text) {
  return Buffer.from(String(text), "base64url").toString("utf8");
}

function entryPath(gid, email) {
  return `${ENTRY_PREFIX}${gid}/${b64url(email)}.json`;
}

/* ------------------------------------------------------------------ */
/* Local file store (development and tests)                            */
/* ------------------------------------------------------------------ */
function localFile() {
  return env("GIVEAWAY_DATA_FILE") || path.join(process.cwd(), ".data", "giveaways.json");
}

async function readLocal() {
  try {
    const raw = await fs.readFile(localFile(), "utf8");
    const doc = JSON.parse(raw);
    return {
      version: 1,
      giveaways: Array.isArray(doc.giveaways) ? doc.giveaways : [],
      entries: doc.entries && typeof doc.entries === "object" ? doc.entries : {},
    };
  } catch (e) {
    if (e && e.code === "ENOENT") return { version: 1, giveaways: [], entries: {} };
    throw e;
  }
}

async function writeLocal(doc) {
  const file = localFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(doc, null, 1), "utf8");
  await fs.rename(tmp, file);
}

/* ------------------------------------------------------------------ */
/* Vercel Blob store (private)                                         */
/* ------------------------------------------------------------------ */
function blobApiBase() {
  return (env("BLOB_API_BASE") || "https://vercel.com/api/blob").replace(/\/+$/, "");
}

function blobDownloadBase(storeId) {
  return (env("BLOB_DOWNLOAD_BASE") || `https://${storeId}.private.blob.vercel-storage.com`).replace(/\/+$/, "");
}

async function blobRequest(pathAndQuery, init = {}) {
  const auth = blobAuth();
  if (!auth) throw new Error("giveaway storage is not configured");
  const headers = {
    authorization: `Bearer ${auth.token}`,
    "x-api-version": BLOB_API_VERSION,
    "x-vercel-blob-store-id": auth.storeId,
    "x-api-blob-request-id": `${auth.storeId}:${Date.now()}:${crypto.randomBytes(4).toString("hex")}`,
    "x-api-blob-request-attempt": "0",
    ...(init.headers || {}),
  };
  return fetch(blobApiBase() + pathAndQuery, {
    ...init,
    headers,
    signal: AbortSignal.timeout(10000),
  });
}

async function blobErrorText(res) {
  try {
    const data = await res.json();
    return String(data?.error?.message || data?.error?.code || "");
  } catch {
    return "";
  }
}

async function readBlobJson(pathname) {
  const auth = blobAuth();
  if (!auth) throw new Error("giveaway storage is not configured");
  const res = await fetch(`${blobDownloadBase(auth.storeId)}/${pathname}?cache=0`, {
    headers: { authorization: `Bearer ${auth.token}` },
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Blob read failed (${res.status})`);
  return res.json();
}

async function putBlobJson(pathname, value) {
  const res = await blobRequest(`/?pathname=${encodeURIComponent(pathname)}`, {
    method: "PUT",
    headers: {
      "x-vercel-blob-access": "private",
      "x-add-random-suffix": "0",
      "x-allow-overwrite": "1",
      "x-content-type": "application/json",
    },
    body: JSON.stringify(value),
  });
  if (!res.ok) {
    const detail = await blobErrorText(res);
    throw new Error(`Blob write failed (${res.status})${detail ? `: ${detail}` : ""}`);
  }
}

async function listBlobPrefix(prefix) {
  const out = [];
  let cursor = "";
  for (let page = 0; page < 20; page++) {
    const qs = `?limit=1000&prefix=${encodeURIComponent(prefix)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const res = await blobRequest(qs, { method: "GET" });
    if (!res.ok) {
      const detail = await blobErrorText(res);
      throw new Error(`Blob list failed (${res.status})${detail ? `: ${detail}` : ""}`);
    }
    const data = await res.json();
    out.push(...(Array.isArray(data?.blobs) ? data.blobs : []));
    if (!data?.hasMore || !data?.cursor) break;
    cursor = data.cursor;
  }
  return out;
}

async function deleteBlobs(urls) {
  if (!urls.length) return;
  for (let i = 0; i < urls.length; i += 100) {
    const chunk = urls.slice(i, i + 100);
    const res = await blobRequest("/delete", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ urls: chunk }),
    });
    if (!res.ok) {
      const detail = await blobErrorText(res);
      throw new Error(`Blob delete failed (${res.status})${detail ? `: ${detail}` : ""}`);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Public store API                                                    */
/* ------------------------------------------------------------------ */
export async function readIndex() {
  if (storeKind() === "none") throw new Error("giveaway storage is not set up");
  if (storeKind() === "file") {
    const doc = await readLocal();
    return { version: 1, giveaways: doc.giveaways };
  }
  const data = await readBlobJson(INDEX_PATH);
  return { version: 1, giveaways: Array.isArray(data?.giveaways) ? data.giveaways : [] };
}

export async function writeIndex(index) {
  if (storeKind() === "none") throw new Error("giveaway storage is not set up");
  const giveaways = Array.isArray(index?.giveaways) ? index.giveaways : [];
  if (storeKind() === "file") {
    const doc = await readLocal();
    doc.giveaways = giveaways;
    await writeLocal(doc);
    return;
  }
  await putBlobJson(INDEX_PATH, { version: 1, giveaways });
}

export async function listEntries(gid) {
  if (storeKind() === "none") throw new Error("giveaway storage is not set up");
  if (storeKind() === "file") {
    const doc = await readLocal();
    const map = doc.entries[gid];
    if (!map || typeof map !== "object") return [];
    const out = [];
    for (const [key, at] of Object.entries(map)) {
      try {
        out.push({ email: unb64url(key), at: Number(at) || 0 });
      } catch {}
    }
    out.sort((a, b) => a.at - b.at);
    return out;
  }
  const prefix = `${ENTRY_PREFIX}${gid}/`;
  const blobs = await listBlobPrefix(prefix);
  const out = [];
  for (const b of blobs) {
    if (!b || typeof b.pathname !== "string" || !b.pathname.startsWith(prefix)) continue;
    const name = b.pathname.slice(prefix.length).replace(/\.json$/, "");
    try {
      out.push({ email: unb64url(name), at: Date.parse(b.uploadedAt) || Date.now(), url: b.url });
    } catch {}
  }
  out.sort((a, b) => a.at - b.at);
  return out;
}

export async function addEntry(gid, email) {
  if (storeKind() === "none") throw new Error("giveaway storage is not set up");
  const at = Date.now();
  if (storeKind() === "file") {
    const doc = await readLocal();
    if (!doc.entries[gid] || typeof doc.entries[gid] !== "object") doc.entries[gid] = {};
    doc.entries[gid][b64url(email)] = at;
    await writeLocal(doc);
    return at;
  }
  await putBlobJson(entryPath(gid, email), { at });
  return at;
}

// Remove one entry (used when a draw or cancel runs at the same moment as an entry).
export async function removeEntry(gid, email) {
  if (storeKind() === "none") throw new Error("giveaway storage is not set up");
  if (storeKind() === "file") {
    const doc = await readLocal();
    const key = b64url(email);
    if (doc.entries[gid] && typeof doc.entries[gid] === "object" && Object.prototype.hasOwnProperty.call(doc.entries[gid], key)) {
      delete doc.entries[gid][key];
      await writeLocal(doc);
    }
    return;
  }
  const target = entryPath(gid, email);
  const blobs = await listBlobPrefix(target);
  const hit = blobs.find((b) => b && b.pathname === target && b.url);
  if (hit) await deleteBlobs([hit.url]);
}

export async function clearEntries(gid) {
  if (storeKind() === "none") throw new Error("giveaway storage is not set up");
  if (storeKind() === "file") {
    const doc = await readLocal();
    if (doc.entries[gid]) {
      delete doc.entries[gid];
      await writeLocal(doc);
    }
    return;
  }
  const prefix = `${ENTRY_PREFIX}${gid}/`;
  const blobs = await listBlobPrefix(prefix);
  await deleteBlobs(blobs.map((b) => b.url).filter(Boolean));
}
