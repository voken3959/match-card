const auth = {
  dialog: document.getElementById("authDialog"),
  form: document.getElementById("authForm"),
  close: document.getElementById("authClose"),
  stepEmail: document.getElementById("authStepEmail"),
  stepCode: document.getElementById("authStepCode"),
  email: document.getElementById("authEmail"),
  send: document.getElementById("authSend"),
  sentTo: document.getElementById("authSentTo"),
  code: document.getElementById("authCode"),
  verify: document.getElementById("authVerify"),
  resend: document.getElementById("authResend"),
  back: document.getElementById("authBack"),
  msg: document.getElementById("authMsg"),
  signInBtn: document.getElementById("signInBtn"),
  signOutBtn: document.getElementById("signOutBtn"),
  emailLabel: document.getElementById("accountEmail"),
  premiumBtn: document.getElementById("premiumBtn"),
  manageBtn: document.getElementById("manageBtn"),
  removeWatermarkBtn: document.getElementById("removeWatermarkBtn"),
  premiumDialog: document.getElementById("premiumDialog"),
  premiumClose: document.getElementById("premiumClose"),
  premiumSubscribe: document.getElementById("premiumSubscribe"),
  premiumTrial: document.getElementById("premiumTrial"),
  premiumTrialTag: document.getElementById("premiumTrialTag"),
  premiumMsg: document.getElementById("premiumMsg"),
  billingDialog: document.getElementById("billingDialog"),
  billingClose: document.getElementById("billingClose"),
  billingBody: document.getElementById("billingBody"),
  billingMsg: document.getElementById("billingMsg"),
  billingCancel: document.getElementById("billingCancel"),
  billingResume: document.getElementById("billingResume"),
};

const SIGN_IN_FOR_PAYMENT = "Sign in first. Then the payment page opens.";
const SIGN_IN_FOR_BILLING = "Sign in first to manage your subscription.";

let D = null;
let authUser = null;
let authBusy = false;
let authEmail = "";
let pendingPremium = false;
let pendingManage = false;
let managePlan = false;
let planAsked = false;
let planLoading = false;
let billingBusy = false;
let billingData = null;

/* ---------- small DOM helpers ---------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function todayText(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

function moneyLabel(amount, currency) {
  if (!(amount >= 0) || !currency) return "";
  try {
    const fmt = new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: String(currency).toUpperCase(),
    });
    const digits = fmt.resolvedOptions().maximumFractionDigits ?? 2;
    return fmt.format(amount / 10 ** digits);
  } catch {
    return "";
  }
}

function everyLabel(interval, intervalCount) {
  const n = Number(intervalCount) || 1;
  return n > 1 ? `every ${n} ${interval}s` : `a ${interval}`;
}

function planLabel(plan) {
  if (!plan || !(plan.amount > 0) || !plan.currency || !plan.interval) return "";
  const money = moneyLabel(plan.amount, plan.currency);
  if (!money) return "";
  return `Subscribe for ${money} ${everyLabel(plan.interval, plan.intervalCount)}`;
}

/* ---------- sign-in dialog ---------- */

function authMessage(kind, text) {
  auth.msg.className = "auth-msg" + (kind ? " " + kind : "");
  auth.msg.textContent = text || "";
}

function authShowStep(step) {
  auth.stepEmail.hidden = step !== "email";
  auth.stepCode.hidden = step !== "code";
  authMessage("", "");
}

function openAuth(note) {
  authShowStep("email");
  if (note) authMessage("info", note);
  if (typeof auth.dialog.showModal === "function") auth.dialog.showModal();
  else auth.dialog.setAttribute("open", "");
  auth.email.focus();
  auth.email.select();
}

export function promptSignIn(note) {
  openAuth(note || "");
}

function authSetBusy(busy) {
  authBusy = busy;
  auth.send.disabled = busy;
  auth.verify.disabled = busy;
  auth.resend.disabled = busy;
  auth.back.disabled = busy;
}

async function authPost(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {}
  return { ok: res.ok, status: res.status, data };
}

async function authSendCode(email, isResend) {
  if (authBusy) return;
  authSetBusy(true);
  authMessage("info", isResend ? "Sending a new code…" : "Sending the code…");
  try {
    const { ok, data } = await authPost("/api/auth/request-code", { email });
    if (!ok) {
      authMessage("error", data.error || "Could not send the code. Try again in a moment.");
      return;
    }
    authEmail = data.email || email;
    auth.sentTo.textContent = authEmail;
    auth.code.value = "";
    authShowStep("code");
    if (isResend) authMessage("ok", "We sent a new code. Check your inbox and spam folder.");
    auth.code.focus();
  } catch {
    authMessage("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    authSetBusy(false);
  }
}

async function authVerifyCode() {
  if (authBusy) return;
  const code = auth.code.value.replace(/\D/g, "");
  if (code.length !== 8) {
    authMessage("error", "Type the code from the email.");
    auth.code.focus();
    return;
  }
  authSetBusy(true);
  authMessage("info", "Checking the code…");
  try {
    const { ok, data } = await authPost("/api/auth/verify-code", { email: authEmail, code });
    if (!ok) {
      authMessage("error", data.error || "Could not check the code. Try again in a moment.");
      return;
    }
    authSetUser(data.user?.email || authEmail);
    auth.dialog.close();
    await refreshPremium(true);
    if (pendingManage) {
      pendingManage = false;
      pendingPremium = false;
      openBilling();
    } else if (pendingPremium) {
      pendingPremium = false;
      if (!D.state.premium) startPremium();
    }
  } catch {
    authMessage("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    authSetBusy(false);
  }
}

async function authSignOut() {
  if (auth.signOutBtn.disabled) return;
  auth.signOutBtn.disabled = true;
  try {
    await authPost("/api/auth/sign-out", {});
  } catch {}
  auth.signOutBtn.disabled = false;
  if (auth.billingDialog && auth.billingDialog.open) auth.billingDialog.close();
  authSetUser(null);
}

/* ---------- account and Premium state ---------- */

function syncAccountButtons() {
  const premium = Boolean(D && D.state.premium === true);
  if (auth.signInBtn) auth.signInBtn.hidden = !!authUser;
  if (auth.signOutBtn) auth.signOutBtn.hidden = !authUser;
  if (auth.emailLabel) {
    auth.emailLabel.hidden = !authUser;
    auth.emailLabel.textContent = authUser || "";
    auth.emailLabel.title = authUser || "";
  }
  if (auth.premiumBtn) auth.premiumBtn.hidden = premium;
  if (auth.manageBtn) auth.manageBtn.hidden = !(authUser && (premium || managePlan));
}

function notifyAuth() {
  try {
    document.dispatchEvent(new CustomEvent("fsrm:auth", { detail: { email: authUser || "" } }));
  } catch {}
}

function authSetUser(email) {
  authUser = email || null;
  if (!authUser) {
    managePlan = false;
    setPremium(false);
    notifyAuth();
    return;
  }
  syncAccountButtons();
  notifyAuth();
}

function setPremium(on) {
  D.state.premium = on === true;
  if (auth.removeWatermarkBtn) auth.removeWatermarkBtn.hidden = D.state.premium;
  syncAccountButtons();
  D.render();
}

async function refreshPremium(fresh) {
  if (!authUser) {
    setPremium(false);
    return;
  }
  try {
    const res = await fetch("/api/premium/me" + (fresh ? "?fresh=1" : ""));
    if (res.ok) {
      const data = await res.json();
      managePlan = data.manage === true || data.premium === true;
      setPremium(data.premium === true);
    }
  } catch {}
}

/* ---------- Premium dialog ---------- */

function premiumMessage(kind, text) {
  auth.premiumMsg.className = "auth-msg" + (kind ? " " + kind : "");
  auth.premiumMsg.textContent = text || "";
}

function premiumError(text) {
  if (auth.premiumDialog.open) premiumMessage("error", text);
  else D.setStatus("error", text);
}

function trialPeriod(trial) {
  const n = (Number(trial.iterations) || 0) * (Number(trial.intervalCount) || 1);
  const unit = String(trial.interval || "day");
  if (!(n > 0) || !unit) return null;
  return { n, unit, text: `${n} ${n === 1 ? unit : unit + "s"}`, short: `${n}-${unit}` };
}

function trialLabels(trial, plan) {
  if (!trial || trial.active !== true) return null;
  const period = trialPeriod(trial);
  const regular = trial.regular || plan;
  if (!regular || !(regular.amount > 0) || !regular.currency || !regular.interval) return null;
  const after = `${moneyLabel(regular.amount, regular.currency)} ${everyLabel(regular.interval, regular.intervalCount)}`;
  const trialMoney = moneyLabel(trial.amount, trial.currency);
  let button = "";
  let note = "";
  if (trial.free) {
    button = period ? `Start ${period.short} free trial` : "Start free trial";
    note = period ? `Free for ${period.text}.` : "Starts free.";
  } else {
    if (!trialMoney) return null;
    button = period ? `Start ${period.short} trial for ${trialMoney}` : `Start trial for ${trialMoney}`;
    note = period ? `${trialMoney} for ${period.text}.` : `${trialMoney} trial.`;
  }
  note += ` Then ${after}.`;
  return { button, note, free: trial.free === true };
}

function setTrialNote(text, free) {
  if (auth.premiumTrialTag) {
    if (text) {
      auth.premiumTrialTag.textContent = free ? "Free trial" : "Trial offer";
      auth.premiumTrialTag.hidden = false;
    } else {
      auth.premiumTrialTag.hidden = true;
    }
  }
  if (!auth.premiumTrial) return;
  auth.premiumTrial.textContent = text || "";
  auth.premiumTrial.hidden = !text;
}

async function loadPlan() {
  if (planAsked || planLoading) return;
  planLoading = true;
  try {
    const res = await fetch("/api/premium/plan");
    if (!res.ok) return;
    const data = await res.json();
    planAsked = true;
    const trial = trialLabels(data.trial, data.plan);
    if (trial) {
      auth.premiumSubscribe.textContent = trial.button;
      setTrialNote(trial.note, trial.free);
      return;
    }
    setTrialNote("", false);
    const label = planLabel(data.plan);
    if (label) auth.premiumSubscribe.textContent = label;
  } catch {} finally {
    planLoading = false;
  }
}

export function openPremium() {
  if (!auth.premiumDialog) return;
  premiumMessage("", "");
  auth.premiumSubscribe.disabled = false;
  if (typeof auth.premiumDialog.showModal === "function") auth.premiumDialog.showModal();
  else auth.premiumDialog.setAttribute("open", "");
  loadPlan();
}

async function startCheckout() {
  auth.premiumSubscribe.disabled = true;
  try {
    const { ok, status, data } = await authPost("/api/premium/checkout", {});
    if (ok && data.url) {
      location.href = data.url;
      return;
    }
    if (status === 401) {
      authSetUser(null);
      pendingPremium = true;
      if (auth.premiumDialog.open) auth.premiumDialog.close();
      openAuth(SIGN_IN_FOR_PAYMENT);
      return;
    }
    if (status === 409) {
      await refreshPremium(true);
      if (auth.premiumDialog.open) auth.premiumDialog.close();
      return;
    }
    premiumError(data.error || "Could not open the payment page. Try again in a moment.");
  } catch {
    premiumError("Could not reach the server. Check your connection and try again.");
  } finally {
    auth.premiumSubscribe.disabled = false;
  }
}

async function startPremium() {
  if (!authUser) {
    pendingPremium = true;
    if (auth.premiumDialog.open) auth.premiumDialog.close();
    openAuth(SIGN_IN_FOR_PAYMENT);
    return;
  }
  await startCheckout();
}

/* ---------- Manage plan / billing dialog ---------- */

function billingMessage(kind, text) {
  if (!auth.billingMsg) return;
  auth.billingMsg.className = "auth-msg" + (kind ? " " + kind : "");
  auth.billingMsg.textContent = text || "";
}

function setBillingButtons(kind) {
  // kind: "cancel" | "resume" | "none"
  if (auth.billingCancel) auth.billingCancel.hidden = kind !== "cancel";
  if (auth.billingResume) auth.billingResume.hidden = kind !== "resume";
}

function renderBilling(data) {
  billingData = data;
  if (!auth.billingBody) return;
  const body = auth.billingBody;
  body.innerHTML = "";
  const sub = data && data.subscription ? data.subscription : null;
  const active = sub && sub.active === true;

  if (data && data.comp) {
    body.append(el("p", "billing-state", "Complimentary Premium"));
    body.append(
      el(
        "p",
        "billing-note",
        "This account has complimentary Premium. No payment is taken and there is nothing to cancel."
      )
    );
    setBillingButtons("none");
    return;
  }

  if (data && data.gift) {
    body.append(el("p", "billing-state", "Giveaway Premium"));
    body.append(
      el(
        "p",
        "billing-note",
        "You won Premium in an FSRM giveaway. No payment is taken and there is nothing to cancel."
      )
    );
    if (data.gift.until) {
      const until = todayText(data.gift.until);
      if (until) body.append(el("p", "billing-plan", `Premium stays active until ${until}.`));
    } else {
      body.append(el("p", "billing-plan", "Premium is active with no end date."));
    }
    setBillingButtons("none");
    return;
  }

  if (active) {
    body.append(el("p", "billing-state", "Premium is active"));
    const price = sub.interval
      ? `${moneyLabel(sub.amount, sub.currency)} ${everyLabel(sub.interval, sub.intervalCount)}`
      : moneyLabel(sub.amount, sub.currency);
    if (price) body.append(el("p", "billing-plan", `Plan: ${price}`));
    if (sub.cancelAtPeriodEnd) {
      body.append(el("p", "billing-note", "Cancelled. You will not be charged again."));
      const until = todayText(sub.currentPeriodEnd);
      if (until) body.append(el("p", "billing-plan", `Premium stays active until ${until}.`));
      setBillingButtons("resume");
    } else {
      const next = todayText(sub.currentPeriodEnd);
      if (next) body.append(el("p", "billing-note", `Renews automatically on ${next}.`));
      body.append(el("p", "billing-note", "Cancel any time. You keep Premium until the end of the paid period."));
      setBillingButtons("cancel");
    }
    return;
  }

  if (sub) {
    body.append(el("p", "billing-state", "Subscription not active"));
    const end = todayText(sub.currentPeriodEnd);
    const status = String(sub.status || "").replace(/_/g, " ");
    body.append(
      el(
        "p",
        "billing-note",
        `Your subscription is ${status || "not active"}${end ? ` (${end})` : ""}. You are on the Free plan.`
      )
    );
    const changeable = ["active", "trialing", "past_due", "unpaid", "paused"].includes(
      String(sub.status || "")
    );
    if (changeable && sub.cancelAtPeriodEnd) {
      body.append(el("p", "billing-note", "Cancelled. You will not be charged again."));
      setBillingButtons("resume");
    } else if (changeable) {
      body.append(el("p", "billing-note", "You can cancel below to stop future charges."));
      setBillingButtons("cancel");
    } else {
      setBillingButtons("none");
    }
    return;
  }

  body.append(el("p", "billing-state", "No active subscription"));
  body.append(el("p", "billing-note", "You are on the Free plan."));
  setBillingButtons("none");
}

function billingLoading() {
  if (!auth.billingBody) return;
  auth.billingBody.innerHTML = "";
  auth.billingBody.append(el("p", "billing-note", "Loading your subscription…"));
  setBillingButtons("none");
}

async function loadBilling() {
  billingLoading();
  try {
    const res = await fetch("/api/premium/subscription");
    let data = {};
    try {
      data = await res.json();
    } catch {}
    if (res.status === 401) {
      if (auth.billingDialog.open) auth.billingDialog.close();
      authSetUser(null);
      pendingManage = true;
      openAuth(SIGN_IN_FOR_BILLING);
      return;
    }
    if (!res.ok) {
      billingData = null;
      if (auth.billingBody) {
        auth.billingBody.innerHTML = "";
        auth.billingBody.append(el("p", "billing-note", "Your subscription could not be loaded."));
      }
      billingMessage("error", data.error || "Could not load your subscription. Try again in a moment.");
      return;
    }
    renderBilling(data);
  } catch {
    billingData = null;
    if (auth.billingBody) {
      auth.billingBody.innerHTML = "";
      auth.billingBody.append(el("p", "billing-note", "Your subscription could not be loaded."));
    }
    billingMessage("error", "Could not reach the server. Check your connection and try again.");
  }
}

async function openBilling() {
  if (!auth.billingDialog) return;
  if (!authUser) {
    pendingManage = true;
    openAuth(SIGN_IN_FOR_BILLING);
    return;
  }
  billingMessage("", "");
  if (typeof auth.billingDialog.showModal === "function") auth.billingDialog.showModal();
  else auth.billingDialog.setAttribute("open", "");
  await loadBilling();
}

function setBillingBusy(busy) {
  billingBusy = busy;
  if (auth.billingCancel) {
    auth.billingCancel.disabled = busy;
    if (busy) auth.billingCancel.textContent = "Cancelling…";
    else auth.billingCancel.textContent = "Cancel subscription";
  }
  if (auth.billingResume) {
    auth.billingResume.disabled = busy;
    if (busy) auth.billingResume.textContent = "Resuming…";
    else auth.billingResume.textContent = "Resume subscription";
  }
}

async function billingAction(kind) {
  if (billingBusy) return;
  setBillingBusy(true);
  billingMessage("", "");
  const url = kind === "cancel" ? "/api/premium/cancel" : "/api/premium/resume";
  try {
    const { ok, status, data } = await authPost(url, {});
    if (status === 401) {
      if (auth.billingDialog.open) auth.billingDialog.close();
      authSetUser(null);
      pendingManage = true;
      openAuth(SIGN_IN_FOR_BILLING);
      return;
    }
    if (!ok) {
      billingMessage("error", data.error || "Could not update your subscription. Try again in a moment.");
      return;
    }
    const sub = data.subscription || null;
    renderBilling({ comp: data.comp === true, active: Boolean(sub && sub.active), subscription: sub });
    await refreshPremium(true);
    if (kind === "cancel") {
      billingMessage("ok", "Subscription cancelled.");
    } else {
      billingMessage("ok", "Subscription resumed.");
    }
  } catch {
    billingMessage("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    setBillingBusy(false);
  }
}

/* ---------- init ---------- */

export async function initAuth(deps) {
  D = deps;
  if (!auth.dialog) return;

  auth.signInBtn.addEventListener("click", () => openAuth());
  auth.premiumBtn.addEventListener("click", openPremium);
  if (auth.removeWatermarkBtn) auth.removeWatermarkBtn.addEventListener("click", openPremium);
  if (auth.manageBtn) auth.manageBtn.addEventListener("click", openBilling);

  if (auth.premiumDialog) {
    auth.premiumSubscribe.addEventListener("click", startPremium);
    auth.premiumClose.addEventListener("click", () => auth.premiumDialog.close());
    auth.premiumDialog.addEventListener("click", (e) => {
      if (e.target === auth.premiumDialog) auth.premiumDialog.close();
    });
  }

  if (auth.billingDialog) {
    auth.billingClose.addEventListener("click", () => auth.billingDialog.close());
    auth.billingDialog.addEventListener("click", (e) => {
      if (e.target === auth.billingDialog) auth.billingDialog.close();
    });
    auth.billingCancel.addEventListener("click", () => billingAction("cancel"));
    auth.billingResume.addEventListener("click", () => billingAction("resume"));
  }

  auth.close.addEventListener("click", () => {
    pendingManage = false;
    pendingPremium = false;
    auth.dialog.close();
  });
  auth.dialog.addEventListener("click", (e) => {
    if (e.target === auth.dialog) {
      pendingManage = false;
      pendingPremium = false;
      auth.dialog.close();
    }
  });

  auth.form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (auth.stepCode.hidden) {
      const email = auth.email.value.trim();
      if (!email) {
        authMessage("error", "Type your email address.");
        auth.email.focus();
        return;
      }
      authSendCode(email, false);
    } else {
      authVerifyCode();
    }
  });
  auth.resend.addEventListener("click", () => authSendCode(authEmail, true));
  auth.back.addEventListener("click", () => {
    authShowStep("email");
    auth.email.focus();
    auth.email.select();
  });
  auth.code.addEventListener("input", () => {
    const digits = auth.code.value.replace(/\D/g, "").slice(0, 8);
    if (digits !== auth.code.value) auth.code.value = digits;
  });
  auth.signOutBtn.addEventListener("click", authSignOut);

  syncAccountButtons();

  try {
    const res = await fetch("/api/auth/me");
    if (res.ok) {
      const data = await res.json();
      if (data.user?.email) authSetUser(data.user.email);
    }
  } catch {}

  const params = new URLSearchParams(location.search);
  const pay = params.get("premium");
  const wantManage = params.get("manage") === "1";
  if (pay === "success" || pay === "cancel" || wantManage) {
    params.delete("premium");
    params.delete("session_id");
    params.delete("manage");
    const rest = params.toString();
    history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
  }

  if (authUser) {
    await refreshPremium(pay === "success" || wantManage);
    if (pay === "success" && !D.state.premium) {
      for (let i = 0; i < 3 && !D.state.premium; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        await refreshPremium(true);
      }
    }
    if (wantManage) openBilling();
  } else if (wantManage) {
    pendingManage = true;
    openAuth(SIGN_IN_FOR_BILLING);
  }
}
