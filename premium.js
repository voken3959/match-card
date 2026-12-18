/* FSRM — Premium: a Stripe subscription (checked by email) that removes the watermark. */

import crypto from "node:crypto";
import express from "express";

// Complimentary Premium. The address is stored as a SHA-256 hash, so it is not
// written in plain text in this public repository.
const COMP_SHA256 = new Set([
  "9ee55a8b93a3210cba3987e081b6f2006a8a136c5084a0509270d4d7899cba31",
]);

const CHECK_TTL_MS = 2 * 60_000;
const PLAN_TTL_MS = 10 * 60_000;
const NOT_SET_UP = "Premium is not set up yet. Try again later.";
const PAID_STATUSES = new Set(["active", "trialing"]);

function envv(name) {
  return String(process.env[name] || "").trim();
}

function priceId() {
  return envv("STRIPE_PRICE_ID");
}

function premiumReady() {
  return Boolean(envv("STRIPE_SECRET_KEY") && priceId());
}

function apiBase() {
  return envv("STRIPE_API_BASE") || "https://api.stripe.com";
}

async function stripe(method, path, params) {
  const form = params ? new URLSearchParams(params) : null;
  const res = await fetch(apiBase() + path, {
    method,
    headers: {
      Authorization: `Bearer ${envv("STRIPE_SECRET_KEY")}`,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? form.toString() : undefined,
    signal: AbortSignal.timeout(9000),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) throw new Error(data?.error?.message || `Stripe HTTP ${res.status}`);
  return data;
}

const cache = (globalThis.__fsrmPremiumCache ||= new Map());

// True when this email has an active (or trialing) subscription to our price.
async function lookup(email) {
  const list = await stripe("GET", `/v1/customers?email=${encodeURIComponent(email)}&limit=10`);
  for (const cust of list?.data || []) {
    const subs = await stripe("GET", `/v1/subscriptions?customer=${encodeURIComponent(cust.id)}&limit=10`);
    for (const sub of subs?.data || []) {
      if (!PAID_STATUSES.has(sub.status)) continue;
      const items = sub.items?.data || [];
      if (items.some((it) => it.price?.id === priceId())) return true;
    }
  }
  return false;
}

export async function hasPremium(email, fresh = false) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return false;
  if (COMP_SHA256.has(crypto.createHash("sha256").update(key).digest("hex"))) return true;
  if (!premiumReady()) return false;
  const hit = cache.get(key);
  if (!fresh && hit && hit.exp > Date.now()) return hit.val;
  let val = false;
  try {
    val = await lookup(key);
  } catch (e) {
    console.error("premium check failed:", e?.message || e);
    val = hit ? hit.val : false;
  }
  cache.set(key, { exp: Date.now() + CHECK_TTL_MS, val });
  if (cache.size > 5000) cache.clear();
  return val;
}

const planCache = (globalThis.__fsrmPlanCache ||= { exp: 0, val: null });

// Price details for the Premium dialog. Stripe Checkout converts to local currency.
async function planInfo() {
  if (!premiumReady()) return null;
  if (planCache.exp > Date.now()) return planCache.val;
  let val = null;
  try {
    const p = await stripe("GET", `/v1/prices/${encodeURIComponent(priceId())}`);
    if (p?.unit_amount != null && p.currency && p.recurring?.interval) {
      val = {
        amount: p.unit_amount,
        currency: p.currency,
        interval: p.recurring.interval,
        intervalCount: p.recurring.interval_count || 1,
      };
    }
  } catch (e) {
    console.error("premium plan lookup failed:", e?.message || e);
  }
  planCache.val = val;
  planCache.exp = Date.now() + (val ? PLAN_TTL_MS : 60_000);
  return val;
}

function originOf(req) {
  const fixed = envv("APP_URL").replace(/\/+$/, "");
  if (fixed) return fixed;
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() || req.protocol || "https";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "fsrm-app.vercel.app").split(",")[0].trim();
  return `${proto}://${host}`;
}

export function mountPremium(app, sessionEmail) {
  const router = express.Router();

  router.get("/me", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const email = sessionEmail(req);
    const premium = email ? await hasPremium(email, req.query.fresh === "1") : false;
    res.json({ premium });
  });

  router.get("/plan", async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ plan: await planInfo() });
  });

  router.post("/checkout", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const email = sessionEmail(req);
    if (!email) return res.status(401).json({ error: "Sign in first to get Premium." });
    if (!premiumReady()) {
      console.error("premium not configured, missing: STRIPE_SECRET_KEY or STRIPE_PRICE_ID");
      return res.status(503).json({ error: NOT_SET_UP });
    }
    if (await hasPremium(email, true)) {
      return res.status(409).json({ error: "You already have Premium." });
    }
    try {
      const session = await stripe("POST", "/v1/checkout/sessions", {
        mode: "subscription",
        "adaptive_pricing[enabled]": "true",
        customer_email: email,
        client_reference_id: email,
        "line_items[0][price]": priceId(),
        "line_items[0][quantity]": "1",
        "subscription_data[metadata][email]": email,
        success_url: `${originOf(req)}/?premium=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${originOf(req)}/?premium=cancel`,
      });
      if (!session?.url) throw new Error("Stripe returned no checkout URL");
      res.json({ url: session.url });
    } catch (e) {
      console.error("premium checkout failed:", e?.message || e);
      res.status(502).json({ error: "Could not open the payment page. Try again in a moment." });
    }
  });

  app.use("/api/premium", router);
}
