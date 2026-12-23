/* FSRM — private Vercel Blob JSON transport shared by the data stores. */

import crypto from "node:crypto";

const BLOB_API_VERSION = "13";

export function env(name) {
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

function blobApiBase() {
  return (env("BLOB_API_BASE") || "https://vercel.com/api/blob").replace(/\/+$/, "");
}

function blobDownloadBase(storeId) {
  return (env("BLOB_DOWNLOAD_BASE") || `https://${storeId}.private.blob.vercel-storage.com`).replace(/\/+$/, "");
}

export async function blobRequest(pathAndQuery, init = {}) {
  const auth = blobAuth();
  if (!auth) throw new Error("blob storage is not configured");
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

export async function blobErrorText(res) {
  try {
    const data = await res.json();
    return String(data?.error?.message || data?.error?.code || "");
  } catch {
    return "";
  }
}

export async function readBlobJson(pathname) {
  const auth = blobAuth();
  if (!auth) throw new Error("blob storage is not configured");
  const res = await fetch(`${blobDownloadBase(auth.storeId)}/${pathname}?cache=0`, {
    headers: { authorization: `Bearer ${auth.token}` },
    signal: AbortSignal.timeout(10000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Blob read failed (${res.status})`);
  return res.json();
}

export async function putBlobJson(pathname, value) {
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
