/* FSRM — Premium: a Stripe subscription (checked by email) that removes the watermark. */

import crypto from "node:crypto";
import express from "express";
import { emailConfigured, sendMail } from "./mail.js";
import { activeGrant } from "./giveaway.js";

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

// The free trial is off unless it is switched on with an env setting.
function trialEnabled() {
  return envv("STRIPE_TRIAL_ENABLED") === "true";
}

function isComp(key) {
  return COMP_SHA256.has(crypto.createHash("sha256").update(key).digest("hex"));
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

function subEmailMatch(sub, email) {
  const a = String(sub?.metadata?.email || "").trim().toLowerCase();
  const b = String(sub?.metadata?.account_email || "").trim().toLowerCase();
  return a === email || b === email;
}

// Find subscriptions by the email stored in metadata. Covers buyers who paid
// with a different email at checkout. Stripe Search is eventually consistent
// (about a minute), so callers must treat an empty result as "not found yet".
async function searchSubscriptionsByEmail(email) {
  const out = [];
  const seen = new Set();
  const safe = String(email).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  for (const field of ["email", "account_email"]) {
    try {
      const q = `metadata['${field}']:'${safe}'`;
      const res = await stripe(
        "GET",
        `/v1/subscriptions/search?query=${encodeURIComponent(q)}&limit=10`,
        null,
        TRIAL_API_VERSION
      );
      for (const sub of res?.data || []) {
        if (sub?.id && !seen.has(sub.id)) {
          seen.add(sub.id);
          out.push(sub);
        }
      }
    } catch {}
  }
  return out;
}

// True when this email has an active (or trialing) subscription that belongs to
// us: our price or trial offer, or metadata that names this email.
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
      if (subEmailMatch(sub, email)) return true;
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
  const searched = await searchSubscriptionsByEmail(email);
  for (const sub of searched) {
    if (!PAID_STATUSES.has(sub.status)) continue;
    if (subEmailMatch(sub, email)) return true;
  }
  return false;
}

export async function hasPremium(email, fresh = false) {
  const key = String(email || "").trim().toLowerCase();
  if (!key) return false;
  if (isComp(key)) return true;
  if (await activeGrant(key)) return true;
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
  if (!premiumReady() || !trialEnabled()) return null;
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

/* ------------------------------------------------------------------ */
/* Subscription details, cancel, resume, renewal reminders            */
/* ------------------------------------------------------------------ */
function subInfo(sub) {
  if (!sub) return null;
  const item = sub.items?.data?.[0] || {};
  const price = item.price || {};
  const rec = price.recurring || {};
  const periodEnd = Number(sub.current_period_end ?? item.current_period_end ?? 0);
  return {
    id: sub.id,
    status: sub.status,
    active: PAID_STATUSES.has(sub.status),
    cancelAtPeriodEnd: sub.cancel_at_period_end === true || Boolean(sub.cancel_at),
    currentPeriodEnd: periodEnd > 0 ? new Date(periodEnd * 1000).toISOString() : null,
    amount: price.unit_amount != null ? price.unit_amount : null,
    currency: price.currency || "",
    interval: rec.interval || "",
    intervalCount: Number(rec.interval_count) || 1,
  };
}

async function findSubscription(email) {
  const key = String(email || "").trim().toLowerCase();
  const list = await stripe(
    "GET",
    `/v1/customers?email=${encodeURIComponent(key)}&limit=10`,
    null,
    TRIAL_API_VERSION
  );
  const found = [];
  const seen = new Set();
  for (const cust of list?.data || []) {
    const subs = await stripe(
      "GET",
      `/v1/subscriptions?customer=${encodeURIComponent(cust.id)}&limit=10`,
      null,
      TRIAL_API_VERSION
    );
    for (const sub of subs?.data || []) {
      if (seen.has(sub.id)) continue;
      seen.add(sub.id);
      found.push({ sub, customer: cust });
    }
  }
  if (!found.some((x) => PAID_STATUSES.has(x.sub.status))) {
    for (const sub of await searchSubscriptionsByEmail(key)) {
      if (!sub?.id || seen.has(sub.id) || !subEmailMatch(sub, key)) continue;
      seen.add(sub.id);
      found.push({ sub, customer: sub.customer && typeof sub.customer === "object" ? sub.customer : null });
    }
  }
  const active = found.find((x) => PAID_STATUSES.has(x.sub.status));
  if (active) return active;
  found.sort((a, b) => Number(b.sub.created || 0) - Number(a.sub.created || 0));
  return found[0] || null;
}

// Subscriptions that can still be changed by the customer (active, trialing,
// or a failed/unpaid one they may want to stop).
const CHANGABLE_STATUSES = new Set(["active", "trialing", "past_due", "unpaid", "paused"]);
const manageCache = (globalThis.__fsrmManageCache ||= new Map());

const checkoutCool = (globalThis.__fsrmCheckoutCool ||= new Map());
const CHECKOUT_COOLDOWN_MS = 8_000;
const CHECKOUT_HOURLY_LIMIT = 30;

function clearPremiumCache(email) {
  const key = String(email || "").trim().toLowerCase();
  cache.delete(key);
  manageCache.delete(key);
}

function everyText(interval, count) {
  const n = Number(count) || 1;
  if (interval === "day") return n > 1 ? `every ${n} days` : "a day";
  if (interval === "week") return n > 1 ? `every ${n} weeks` : "a week";
  if (interval === "year") return n > 1 ? `every ${n} years` : "a year";
  return n > 1 ? `every ${n} months` : "a month";
}

function moneyText(amount, currency) {
  try {
    const fmt = new Intl.NumberFormat("en-GB", { style: "currency", currency: String(currency).toUpperCase() });
    const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
    return fmt.format(amount / 10 ** digits);
  } catch {
    return `${(amount / 100).toFixed(2)} ${String(currency).toUpperCase()}`;
  }
}

function dateText(periodEnd) {
  try {
    return new Date(periodEnd * 1000).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return new Date(periodEnd * 1000).toISOString().slice(0, 10);
  }
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function reminderText({ dateLabel, priceLabel, daysLabel, manageUrl }) {
  return `Your FSRM Premium subscription renews in ${daysLabel}, on ${dateLabel}.
The price is ${priceLabel} (charged through Stripe).

You do not need to do anything to keep Premium. To cancel, sign in at ${manageUrl}, open "Manage plan" and click "Cancel subscription". You can also reply to this email to ask us to cancel.
If you cancel before ${dateLabel}, you will not be charged again. You keep Premium until ${dateLabel}.

If this email lands in your spam or junk folder, mark it as "Not spam" so the next reminder reaches your inbox.`;
}

function cancelText({ until, priceLabel, manageUrl }) {
  const when = until || "the end of your current billing period";
  return `Your FSRM Premium subscription has been cancelled. You will not be charged again.${priceLabel ? `\nPlan: ${priceLabel}.` : ""}
Your Premium stays active until ${when}. You can change your mind and resume it before then at ${manageUrl} (sign in, open "Manage plan" and click "Resume subscription").

If you did not ask for this, reply to this email or contact footballscoreresultmaker@gmail.com straight away.`;
}

function cancelHtml({ until, priceLabel, manageUrl }) {
  const u = esc(manageUrl);
  const when = esc(until || "the end of your current billing period");
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#14201a">
  <div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px 26px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#3f7a55">FSRM · Football Score Result Maker</p>
    <h1 style="margin:0 0 14px;font-size:22px">Your Premium subscription is cancelled</h1>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5">We have cancelled your FSRM Premium subscription. You will not be charged again.${priceLabel ? ` Your plan was <strong>${esc(priceLabel)}</strong>.` : ""}</p>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5">Your Premium stays active until <strong>${when}</strong>.</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5">Changed your mind? Sign in at <a href="${u}" style="color:#1f4737">${u}</a>, open <strong>Manage plan</strong> and click <strong>Resume subscription</strong> before then.</p>
    <p style="margin:0;font-size:13px;line-height:1.5;color:#6b7a72">If you did not ask for this, reply to this email or contact footballscoreresultmaker@gmail.com straight away.</p>
  </div>
</body></html>`;
}

function reminderHtml({ dateLabel, priceLabel, daysLabel, manageUrl }) {
  const u = esc(manageUrl);
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6f5;font-family:Arial,Helvetica,sans-serif;color:#14201a">
  <div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px 26px">
    <p style="margin:0 0 4px;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#3f7a55">FSRM · Football Score Result Maker</p>
    <h1 style="margin:0 0 14px;font-size:22px">Your Premium renews in ${esc(daysLabel)}</h1>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5">Your FSRM Premium subscription renews on <strong>${esc(dateLabel)}</strong> for <strong>${esc(priceLabel)}</strong>. Stripe charges your saved payment method.</p>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5">You do not need to do anything to keep Premium.</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5">To cancel, sign in at <a href="${u}" style="color:#1f4737">${u}</a>, open <strong>Manage plan</strong> and click <strong>Cancel subscription</strong>. You can also reply to this email to ask us to cancel.</p>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#6b7a72">If you cancel before ${esc(dateLabel)}, you will not be charged again. You keep Premium until ${esc(dateLabel)}.</p>
    <p style="margin:0;font-size:13px;line-height:1.5;color:#6b7a72">If this email lands in your spam or junk folder, mark it as "Not spam" so the next reminder reaches your inbox.</p>
  </div>
</body></html>`;
}

function cronAllowed(req) {
  const secret = envv("CRON_SECRET");
  const header = String(req.headers.authorization || "");
  if (secret) return header === `Bearer ${secret}`;
  // Vercel cron jobs send this header. Without CRON_SECRET, only trust it in production.
  if (envv("NODE_ENV") === "production") return Boolean(req.headers["x-vercel-cron"]);
  return true;
}

export function mountPremium(app, sessionEmail) {
  const router = express.Router();

  router.get("/me", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const email = sessionEmail(req);
    let premium = false;
    let manage = false;
    if (email) {
      premium = await hasPremium(email, req.query.fresh === "1");
      manage = premium;
      if (!manage && premiumReady() && !isComp(email.toLowerCase())) {
        const mKey = email.toLowerCase();
        const mHit = manageCache.get(mKey);
        if (mHit && mHit.exp > Date.now()) {
          manage = mHit.val;
        } else {
          try {
            const pick = await findSubscription(email);
            const status = String(pick?.sub?.status || "");
            manage = Boolean(pick && status && status !== "canceled" && status !== "incomplete_expired");
          } catch {}
          if (manageCache.size > 5000) manageCache.clear();
          manageCache.set(mKey, { exp: Date.now() + 300_000, val: manage });
        }
      }
    }
    res.json({ premium, manage });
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
    const cNow = Date.now();
    const cKey = email.toLowerCase();
    const cHit = checkoutCool.get(cKey);
    if (cHit && cNow - cHit.t < CHECKOUT_COOLDOWN_MS) {
      res.set("Retry-After", "10");
      return res.status(429).json({ error: "Please wait a few seconds, then try again." });
    }
    if (cHit && cNow - cHit.windowStart < 3600_000) {
      if (cHit.n >= CHECKOUT_HOURLY_LIMIT) {
        return res.status(429).json({ error: "Too many payment attempts. Try again in a little while." });
      }
      cHit.n += 1;
      cHit.t = cNow;
    } else {
      if (checkoutCool.size > 5000) checkoutCool.clear();
      checkoutCool.set(cKey, { t: cNow, windowStart: cNow, n: 1 });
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
              "subscription_data[metadata][email]": email,
              "subscription_data[metadata][account_email]": email,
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
          "subscription_data[metadata][account_email]": email,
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

  router.get("/subscription", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const email = sessionEmail(req);
    if (!email) return res.status(401).json({ error: "Sign in first." });
    if (isComp(email.toLowerCase())) return res.json({ comp: true, active: true, subscription: null });
    let grant = null;
    try {
      grant = await activeGrant(email);
    } catch {}
    const gift = grant
      ? { until: grant.until == null ? null : new Date(grant.until).toISOString(), title: grant.title || "" }
      : null;
    if (!premiumReady()) return res.json({ comp: false, active: Boolean(gift), gift, subscription: null });
    try {
      const pick = await findSubscription(email);
      const info = pick ? subInfo(pick.sub) : null;
      if (info && info.active) return res.json({ comp: false, active: true, subscription: info });
      res.json({ comp: false, active: Boolean(gift), gift, subscription: info });
    } catch (e) {
      if (gift) return res.json({ comp: false, active: true, gift, subscription: null });
      console.error("premium subscription lookup failed:", e?.message || e);
      res.status(502).json({ error: "Could not load your subscription. Try again in a moment." });
    }
  });

  router.post("/cancel", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const email = sessionEmail(req);
    if (!email) return res.status(401).json({ error: "Sign in first." });
    if (isComp(email.toLowerCase())) {
      return res.status(400).json({ error: "Complimentary Premium has no subscription to cancel." });
    }
    if (!premiumReady()) return res.status(503).json({ error: NOT_SET_UP });
    try {
      const pick = await findSubscription(email);
      if (!pick || !CHANGABLE_STATUSES.has(pick.sub.status)) {
        return res.status(404).json({ error: "No active subscription found for this account." });
      }
      let sub = pick.sub;
      if (!subInfo(sub).cancelAtPeriodEnd) {
        sub = await stripe(
          "POST",
          `/v1/subscriptions/${encodeURIComponent(sub.id)}`,
          { cancel_at_period_end: "true" },
          TRIAL_API_VERSION
        );
      }
      clearPremiumCache(email);
      const info = subInfo(sub);
      // Best-effort cancellation confirmation. A mail failure must not undo the cancel.
      if (emailConfigured()) {
        try {
          const until = info.currentPeriodEnd
            ? dateText(Math.floor(new Date(info.currentPeriodEnd).getTime() / 1000))
            : "";
          const priceLabel =
            info.amount != null && info.currency
              ? `${moneyText(info.amount, info.currency)} ${everyText(info.interval || "month", info.intervalCount)}`
              : "";
          const manageUrl = `${originOf(req)}/?manage=1`;
          // Fire and forget: a slow mail server must never delay or fail the cancel.
          sendMail({
            to: email,
            subject: "Your FSRM Premium subscription is cancelled",
            text: cancelText({ until, priceLabel, manageUrl }),
            html: cancelHtml({ until, priceLabel, manageUrl }),
          }).catch((e) => console.error("cancel confirmation email failed:", e?.message || e));
        } catch (e) {
          console.error("cancel confirmation email failed:", e?.message || e);
        }
      }
      res.json({ ok: true, comp: false, subscription: info });
    } catch (e) {
      console.error("premium cancel failed:", e?.message || e);
      res.status(502).json({ error: "Could not cancel the subscription. Try again in a moment." });
    }
  });

  router.post("/resume", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const email = sessionEmail(req);
    if (!email) return res.status(401).json({ error: "Sign in first." });
    if (isComp(email.toLowerCase())) {
      return res.status(400).json({ error: "Complimentary Premium has no subscription to resume." });
    }
    if (!premiumReady()) return res.status(503).json({ error: NOT_SET_UP });
    try {
      const pick = await findSubscription(email);
      if (!pick || !CHANGABLE_STATUSES.has(pick.sub.status)) {
        return res.status(404).json({ error: "No active subscription found for this account." });
      }
      let sub = pick.sub;
      if (subInfo(sub).cancelAtPeriodEnd) {
        sub = await stripe(
          "POST",
          `/v1/subscriptions/${encodeURIComponent(sub.id)}`,
          { cancel_at_period_end: "false" },
          TRIAL_API_VERSION
        );
      }
      clearPremiumCache(email);
      res.json({ ok: true, comp: false, subscription: subInfo(sub) });
    } catch (e) {
      console.error("premium resume failed:", e?.message || e);
      res.status(502).json({ error: "Could not resume the subscription. Try again in a moment." });
    }
  });

  async function renewalReminders(req, res) {
    res.set("Cache-Control", "no-store");
    if (!cronAllowed(req)) return res.status(401).json({ error: "Unauthorized." });
    if (!premiumReady()) return res.status(503).json({ error: "Stripe is not set up yet." });
    if (!emailConfigured()) return res.status(503).json({ error: "Email is not set up yet." });
    const now = Date.now();
    const DAY = 24 * 3600_000;
    // The cron runs once a day around 08:00 UTC. Count calendar days in UTC so a
    // renewal later in the day still gets its "2 days" email two days before.
    const today = new Date(now);
    const day0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const summary = { ok: true, checked: 0, sent: 0, skipped: 0, errors: 0 };
    try {
      const subs = [];
      for (const status of ["active", "trialing"]) {
        let after = "";
        for (let page = 0; page < 20; page++) {
          const qs = `status=${status}&limit=100${after ? `&starting_after=${encodeURIComponent(after)}` : ""}`;
          const list = await stripe("GET", `/v1/subscriptions?${qs}`, null, TRIAL_API_VERSION);
          const data = list?.data || [];
          subs.push(...data);
          if (!list?.has_more || !data.length) break;
          after = data[data.length - 1].id;
        }
      }
      const seen = new Set();
      for (const sub of subs) {
        if (!sub?.id || seen.has(sub.id)) continue;
        seen.add(sub.id);
        summary.checked++;
        if (sub.cancel_at_period_end === true || sub.cancel_at) {
          summary.skipped++;
          continue;
        }
        const item = sub.items?.data?.[0] || {};
        const periodEnd = Number(sub.current_period_end ?? item.current_period_end ?? 0);
        const left = periodEnd * 1000 - now;
        if (!(periodEnd > 0) || left <= 0) {
          summary.skipped++;
          continue;
        }
        const due = new Date(periodEnd * 1000);
        const day1 = Date.UTC(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
        const daysLeft = Math.round((day1 - day0) / DAY);
        if (daysLeft < 1 || daysLeft > 2) {
          summary.skipped++;
          continue;
        }
        const stage = daysLeft === 1 ? "1d" : "2d";
        const marker = `${periodEnd}:${stage}`;
        const prev = String(sub.metadata?.renewal_reminder || "");
        if (prev === marker || prev === `${periodEnd}:1d`) {
          summary.skipped++;
          continue;
        }
        let email = String(sub.metadata?.email || sub.metadata?.account_email || "").trim().toLowerCase();
        if (!email) {
          try {
            const cust =
              sub.customer && typeof sub.customer === "object"
                ? sub.customer
                : await stripe(
                    "GET",
                    `/v1/customers/${encodeURIComponent(String(sub.customer || ""))}`,
                    null,
                    TRIAL_API_VERSION
                  );
            email = String(cust?.email || "").trim().toLowerCase();
          } catch {}
        }
        if (!email) {
          summary.skipped++;
          continue;
        }
        const price = item.price || {};
        const amount = price.unit_amount;
        const currency = price.currency || "";
        const rec = price.recurring || {};
        const every = everyText(rec.interval || "month", Number(rec.interval_count) || 1);
        const priceLabel = amount != null && currency ? `${moneyText(amount, currency)} ${every}` : "your monthly plan";
        const dateLabel = dateText(periodEnd);
        const daysLabel = stage === "1d" ? "1 day" : "2 days";
        const manageUrl = `${originOf(req)}/?manage=1`;
        try {
          await sendMail({
            to: email,
            subject: `Your FSRM Premium renews in ${daysLabel}`,
            text: reminderText({ dateLabel, priceLabel, daysLabel, manageUrl }),
            html: reminderHtml({ dateLabel, priceLabel, daysLabel, manageUrl }),
          });
          await stripe(
            "POST",
            `/v1/subscriptions/${encodeURIComponent(sub.id)}`,
            { "metadata[renewal_reminder]": marker },
            TRIAL_API_VERSION
          );
          summary.sent++;
        } catch (e) {
          summary.errors++;
          console.error("renewal reminder failed:", e?.message || e);
        }
      }
      res.json(summary);
    } catch (e) {
      console.error("renewal reminders failed:", e?.message || e);
      res.status(502).json({ ok: false, error: "Could not check subscriptions." });
    }
  }

  app.use("/api/premium", router);
  app.get("/api/cron/renewal-reminders", renewalReminders);
}
