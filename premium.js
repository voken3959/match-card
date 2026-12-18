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
const DEFAULT_TRIAL_OFFER_ID = "to_1Uo9GgKvQtH17F9MzrdMr3PU";
const TRIAL_API_VERSION = "2026-09-30.endive";
const TRIAL_CHECKOUT_API_VERSION = "2026-09-30.preview";
const UNIT_DAYS = { day: 1, week: 7, month: 30, year: 365 };

function envv(name) {
  return String(process.env[name] || "").trim();
}

function priceId() {
  return envv("STRIPE_PRICE_ID");
}

function trialOfferId() {
  return envv("STRIPE_TRIAL_OFFER_ID") || DEFAULT_TRIAL_OFFER_ID;
}

function premiumReady() {
  return Boolean(envv("STRIPE_SECRET_KEY") && priceId());
}

function apiBase() {
  return envv("STRIPE_API_BASE") || "https://api.stripe.com";
}

async function stripe(method, path, params, version) {
  const form = params ? new URLSearchParams(params) : null;
  const res = await fetch(apiBase() + path, {
    method,
    headers: {
      Authorization: `Bearer ${envv("STRIPE_SECRET_KEY")}`,
      ...(version ? { "Stripe-Version": version } : {}),
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: form ? form.toString() : undefined,
    signal: AbortSignal.timeout(9000),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Stripe HTTP ${res.status}`);
    err.status = res.status;
    err.code = data?.error?.code || "";
    throw err;
  }
  return data;
}

function priceInfo(p) {
  if (!p || p.unit_amount == null || !p.currency || !p.recurring?.interval) return null;
  return {
    amount: p.unit_amount,
    currency: p.currency,
    interval: p.recurring.interval,
    intervalCount: p.recurring.interval_count || 1,
  };
}

const cache = (globalThis.__fsrmPremiumCache ||= new Map());

// True when this email has an active (or trialing) subscription to our price
// or to the trial offer.
async function lookup(email) {
  const list = await stripe(
    "GET",
    `/v1/customers?email=${encodeURIComponent(email)}&limit=10`,
    null,
    TRIAL_API_VERSION
  );
  const trial = await trialInfo();
  const offerId = trialOfferId();
  const prices = new Set([priceId()]);
  if (trial?.transitionPriceId) prices.add(trial.transitionPriceId);
  for (const cust of list?.data || []) {
    const subs = await stripe(
      "GET",
      `/v1/subscriptions?customer=${encodeURIComponent(cust.id)}&limit=10`,
      null,
      TRIAL_API_VERSION
    );
    for (const sub of subs?.data || []) {
      if (!PAID_STATUSES.has(sub.status)) continue;
      const metaEmail = String(sub.metadata?.email || "").trim().toLowerCase();
      if (metaEmail && metaEmail === email) return true;
      const items = sub.items?.data || [];
      if (
        items.some(
          (it) =>
            prices.has(it.price?.id) ||
            (it.current_trial?.trial_offer && it.current_trial.trial_offer === offerId)
        )
      ) {
        return true;
      }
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
    val = priceInfo(p);
  } catch (e) {
    console.error("premium plan lookup failed:", e?.message || e);
  }
  planCache.val = val;
  planCache.exp = Date.now() + (val ? PLAN_TTL_MS : 60_000);
  return val;
}

const trialCache = (globalThis.__fsrmTrialCache ||= { exp: 0, val: null });
let trialFailed = false;

// Details of the Stripe trial offer used at checkout. Null when it is off or not found.
async function trialInfo() {
  if (!premiumReady()) return null;
  if (trialCache.exp > Date.now()) return trialCache.val;
  let val = null;
  let definitive = false;
  try {
    const id = trialOfferId();
    if (!/^to_[A-Za-z0-9]+$/.test(id)) throw new Error("bad trial offer id");
    const t = await stripe(
      "GET",
      `/v1/product_catalog/trial_offers/${encodeURIComponent(id)}`,
      null,
      TRIAL_API_VERSION
    );
    definitive = true;
    const transitionId = t?.end_behavior?.transition?.price || "";
    if (t && t.active !== false) {
      const trialPrice =
        typeof t.price === "string"
          ? await stripe("GET", `/v1/prices/${encodeURIComponent(t.price)}`)
          : t.price;
      const tp = priceInfo(trialPrice);
      let regular = null;
      if (transitionId && transitionId !== priceId()) {
        try {
          regular = priceInfo(await stripe("GET", `/v1/prices/${encodeURIComponent(transitionId)}`));
        } catch (e) {
          console.error("premium trial price lookup failed:", e?.message || e);
        }
      }
      if (!regular) regular = await planInfo();
      if (tp) {
        const relative = t.duration?.type === "relative" ? t.duration.relative : null;
        const iterations = Number(relative?.iterations) || 0;
        const unitDays = UNIT_DAYS[tp.interval] || 0;
        const days = iterations > 0 && unitDays ? iterations * tp.intervalCount * unitDays : 0;
        val = {
          active: true,
          free: tp.amount === 0,
          amount: tp.amount,
          currency: tp.currency,
          interval: tp.interval,
          intervalCount: tp.intervalCount,
          iterations,
          days,
          regular,
          transitionPriceId: transitionId || "",
        };
      }
    } else if (t) {
      val = { active: false, transitionPriceId: transitionId };
    }
  } catch (e) {
    const missing = e?.status === 404 || e?.code === "resource_missing";
    if (missing) {
      definitive = true;
      val = null;
    } else {
      console.error("premium trial lookup failed:", e?.message || e);
      if (trialCache.val) {
        val = trialCache.val;
      } else {
        trialFailed = true;
        val = null;
      }
    }
  }
  if (definitive) trialFailed = false;
  trialCache.val = val;
  trialCache.exp = Date.now() + (definitive && val ? PLAN_TTL_MS : 60_000);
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
    const [plan, trial] = await Promise.all([planInfo(), trialInfo()]);
    let publicTrial = null;
    if (trial?.active) {
      const { transitionPriceId, ...rest } = trial;
      publicTrial = rest;
    }
    res.json({ plan, trial: publicTrial });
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
      const trial = await trialInfo();
      if (!trial && trialFailed) throw new Error("trial lookup failed");
      const urls = {
        success_url: `${originOf(req)}/?premium=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${originOf(req)}/?premium=cancel`,
      };
      let session = null;
      if (trial?.active) {
        try {
          session = await stripe(
            "POST",
            "/v1/checkout/sessions",
            {
              ui_mode: "hosted_page",
              currency: trial.currency || (await planInfo())?.currency || "usd",
              "adaptive_pricing[enabled]": "true",
              customer_email: email,
              client_reference_id: email,
              "items[0][type]": "subscription",
              "items[0][subscription][billing_mode][type]": "flexible",
              "items[0][subscription][items][0][current_trial][trial_offer]": trialOfferId(),
              "items[0][subscription][items][0][quantity]": "1",
              ...urls,
            },
            TRIAL_CHECKOUT_API_VERSION
          );
        } catch (e) {
          console.error("premium trial checkout failed:", e?.message || e);
          if (!trial.free || !(trial.days >= 1)) throw e;
        }
      }
      if (!session) {
        const params = {
          mode: "subscription",
          "adaptive_pricing[enabled]": "true",
          customer_email: email,
          client_reference_id: email,
          "line_items[0][price]": trial?.transitionPriceId || priceId(),
          "line_items[0][quantity]": "1",
          "subscription_data[metadata][email]": email,
          ...urls,
        };
        if (trial?.active && trial.free && trial.days >= 1) {
          params["subscription_data[trial_period_days]"] = String(Math.min(730, Math.round(trial.days)));
        }
        session = await stripe("POST", "/v1/checkout/sessions", params);
      }
      if (!session?.url) throw new Error("Stripe returned no checkout URL");
      res.json({ url: session.url });
    } catch (e) {
      console.error("premium checkout failed:", e?.message || e);
      res.status(502).json({ error: "Could not open the payment page. Try again in a moment." });
    }
  });

  app.use("/api/premium", router);
}
