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
removeWatermarkBtn: document.getElementById("removeWatermarkBtn"),
premiumDialog: document.getElementById("premiumDialog"),
premiumClose: document.getElementById("premiumClose"),
premiumSubscribe: document.getElementById("premiumSubscribe"),
premiumTrial: document.getElementById("premiumTrial"),
premiumTrialTag: document.getElementById("premiumTrialTag"),
premiumMsg: document.getElementById("premiumMsg"),
};
let authUser = null;
let authBusy = false;
let authEmail = "";
let pendingPremium = false;
let planAsked = false;
const SIGN_IN_FOR_PAYMENT = "Sign in first. Then the payment page opens.";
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
function authSetBusy(busy) {
authBusy = busy;
auth.send.disabled = busy;
auth.verify.disabled = busy;
auth.resend.disabled = busy;
auth.back.disabled = busy;
}
function authSetUser(email) {
authUser = email || null;
auth.signInBtn.hidden = !!authUser;
auth.signOutBtn.hidden = !authUser;
auth.emailLabel.hidden = !authUser;
auth.emailLabel.textContent = authUser || "";
auth.emailLabel.title = authUser || "";
if (!authUser) setPremium(false);
}
function setPremium(on) {
D.state.premium = on === true;
auth.premiumBtn.hidden = D.state.premium;
if (auth.removeWatermarkBtn) auth.removeWatermarkBtn.hidden = D.state.premium;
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
setPremium(data.premium === true);
}
} catch {}
}
function premiumMessage(kind, text) {
auth.premiumMsg.className = "auth-msg" + (kind ? " " + kind : "");
auth.premiumMsg.textContent = text || "";
}
function premiumError(text) {
if (auth.premiumDialog.open) premiumMessage("error", text);
else D.setStatus("error", text);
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
if (planAsked) return;
planAsked = true;
try {
const res = await fetch("/api/premium/plan");
if (!res.ok) return;
const data = await res.json();
const trial = trialLabels(data.trial, data.plan);
if (trial) {
auth.premiumSubscribe.textContent = trial.button;
setTrialNote(trial.note, trial.free);
return;
}
setTrialNote("", false);
const label = planLabel(data.plan);
if (label) auth.premiumSubscribe.textContent = label;
} catch {}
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
if (isResend) authMessage("ok", "We sent a new code. Check your inbox.");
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
await refreshPremium();
if (pendingPremium) {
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
authSetUser(null);
}
let D = null;
export async function initAuth(deps) {
D = deps;
if (!auth.dialog) return;
auth.signInBtn.addEventListener("click", () => openAuth());
auth.premiumBtn.addEventListener("click", openPremium);
if (auth.removeWatermarkBtn) auth.removeWatermarkBtn.addEventListener("click", openPremium);
if (auth.premiumDialog) {
auth.premiumSubscribe.addEventListener("click", startPremium);
auth.premiumClose.addEventListener("click", () => auth.premiumDialog.close());
auth.premiumDialog.addEventListener("click", (e) => {
if (e.target === auth.premiumDialog) auth.premiumDialog.close();
});
}
auth.close.addEventListener("click", () => auth.dialog.close());
auth.dialog.addEventListener("click", (e) => {
if (e.target === auth.dialog) auth.dialog.close();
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
try {
const res = await fetch("/api/auth/me");
if (res.ok) {
const data = await res.json();
if (data.user?.email) authSetUser(data.user.email);
}
} catch {}
const params = new URLSearchParams(location.search);
const pay = params.get("premium");
if (pay === "success" || pay === "cancel") {
params.delete("premium");
params.delete("session_id");
const rest = params.toString();
history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
}
if (authUser) {
await refreshPremium(pay === "success");
if (pay === "success" && !D.state.premium) {
for (let i = 0; i < 3 && !D.state.premium; i++) {
await new Promise((r) => setTimeout(r, 1500));
await refreshPremium(true);
}
}
}
}
