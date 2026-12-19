/* FSRM — giveaway admin page. Only signed-in accounts listed in ADMIN_EMAILS can use it. */

const whoEl = document.getElementById("adminWho");
const gateEl = document.getElementById("adminGate");
const appEl = document.getElementById("adminApp");
const msgEl = document.getElementById("adminMsg");
const listEl = document.getElementById("gvAdminList");
const emptyEl = document.getElementById("adminEmpty");
const formEl = document.getElementById("createForm");
const titleEl = document.getElementById("gvTitle");
const prizeEl = document.getElementById("gvPrize");
const daysField = document.getElementById("gvDaysField");
const daysEl = document.getElementById("gvDays");
const winnersEl = document.getElementById("gvWinners");
const closesEl = document.getElementById("gvCloses");
const createBtn = document.getElementById("gvCreate");

const DAY_MS = 24 * 3600_000;
const state = { email: "", giveaways: [], busy: false };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function prizeText(days) {
  if (days == null) return "unlimited Premium";
  const n = Number(days);
  if (n === 1) return "1 day of Premium";
  if (n === 7) return "1 week of Premium";
  if (n === 14) return "2 weeks of Premium";
  if (n === 21) return "3 weeks of Premium";
  if (n === 30) return "1 month of Premium";
  if (n === 60) return "2 months of Premium";
  if (n === 90) return "3 months of Premium";
  if (n === 365) return "1 year of Premium";
  return `${n} days of Premium`;
}

function dateTime(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dateText(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

function toLocalInput(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function resetCloses() {
  const d = new Date(Date.now() + 7 * DAY_MS);
  d.setSeconds(0, 0);
  closesEl.value = toLocalInput(d.getTime());
}

function setMsg(kind, text) {
  if (!msgEl) return;
  msgEl.className = "admin-msg" + (kind ? " " + kind : "");
  msgEl.textContent = text || "";
}

async function api(path, body) {
  const opts = body === undefined
    ? {}
    : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
  const res = await fetch(path, opts);
  let data = {};
  try {
    data = await res.json();
  } catch {}
  return { ok: res.ok, status: res.status, data };
}

function showGate(message, href, label) {
  if (appEl) appEl.hidden = true;
  if (!gateEl) return;
  gateEl.hidden = false;
  gateEl.innerHTML = "";
  gateEl.append(el("p", "", message));
  if (href) {
    const row = el("div", "admin-actions");
    const a = el("a", "btn ghost small", label || "Open");
    a.href = href;
    row.append(a);
    gateEl.append(row);
  }
}

function statusOf(g) {
  if (g.status === "drawn") return { key: "drawn", label: "Winners drawn" };
  if (g.status === "canceled") return { key: "canceled", label: "Cancelled" };
  if (Number(g.closesAt) > Date.now()) return { key: "open", label: "Open" };
  return { key: "wait", label: "Entries closed" };
}

async function draw(g) {
  if (state.busy) return;
  const entries = Array.isArray(g.entries) ? g.entries : [];
  const n = Math.min(Number(g.winnersCount) || 1, entries.length);
  const sure = window.confirm(
    `Draw ${n} ${n === 1 ? "winner" : "winners"} now?\n\nEntries close at once. The winners get Premium straight away and the result shows on the main page.`
  );
  if (!sure) return;
  setMsg("", "");
  state.busy = true;
  renderList();
  try {
    const r = await api("/api/giveaway/admin/draw", { id: g.id });
    if (!r.ok) {
      setMsg("error", r.data.error || "Could not draw the winners.");
    } else {
      const names = (r.data.giveaway?.winners || []).map((w) => w.email).join(", ");
      let note = `Winners: ${names}.`;
      if (r.data.mailConfigured === false) {
        note += " Winner emails were not sent because email is not set up.";
      } else if (r.data.mailFailed > 0) {
        note += ` ${r.data.mailFailed} winner email${r.data.mailFailed === 1 ? "" : "s"} could not be sent.`;
      } else if (r.data.emailed > 0) {
        note += " Winner emails sent.";
      }
      setMsg("ok", note);
    }
  } catch {
    setMsg("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    state.busy = false;
    await loadAdmin();
  }
}

async function cancel(g) {
  if (state.busy) return;
  const sure = window.confirm(
    `Cancel "${g.title}"?\n\nEntries will be deleted and it disappears from the site. This cannot be undone.`
  );
  if (!sure) return;
  setMsg("", "");
  state.busy = true;
  renderList();
  try {
    const r = await api("/api/giveaway/admin/cancel", { id: g.id });
    if (!r.ok) setMsg("error", r.data.error || "Could not cancel the giveaway.");
    else setMsg("ok", "Giveaway cancelled.");
  } catch {
    setMsg("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    state.busy = false;
    await loadAdmin();
  }
}

function giveawayCard(g) {
  const st = statusOf(g);
  const card = el("article", "gva-card" + (st.key === "open" ? " gva-open" : ""));
  const head = el("div", "gva-head");
  head.append(el("h3", "gva-title", g.title || "FSRM giveaway"));
  head.append(el("span", "gva-badge gva-badge-" + st.key, st.label));
  card.append(head);

  const count = Number(g.winnersCount) || 1;
  const each = count > 1 ? " each" : "";
  card.append(
    el("p", "gva-line", `${count} ${count === 1 ? "winner" : "winners"} · ${prizeText(g.prizeDays)}${each}`)
  );

  const entries = Array.isArray(g.entries) ? g.entries : [];
  const bits = [];
  if (st.key === "drawn") bits.push(`Winners drawn ${dateTime(g.drawnAt)}`);
  else if (st.key === "canceled") bits.push("Cancelled before the draw");
  else if (st.key === "open") bits.push(`Ends ${dateTime(g.closesAt)}`);
  else bits.push(`Entries closed ${dateTime(g.closesAt)}`);
  if (st.key === "open" || st.key === "wait") {
    bits.push(`${entries.length} ${entries.length === 1 ? "entry" : "entries"}`);
  }
  bits.push(`Created ${dateTime(g.createdAt)}`);
  card.append(el("p", "gva-meta", bits.join(" · ")));

  if (st.key === "drawn" && Array.isArray(g.winners) && g.winners.length) {
    const ul = el("ul", "gva-winners");
    for (const w of g.winners) {
      const li = el("li");
      li.append(el("strong", "", w.email));
      li.append(
        document.createTextNode(
          w.until ? ` — Premium until ${dateText(w.until)}` : " — Premium with no end date"
        )
      );
      ul.append(li);
    }
    card.append(ul);
  }

  if (st.key === "open" || st.key === "wait") {
    if (entries.length) {
      const det = el("details", "gva-details");
      det.append(el("summary", "", `Entries (${entries.length})`));
      const ul = el("ul", "gva-entries");
      for (const e of entries) {
        const li = el("li");
        li.append(el("span", "", e.email));
        li.append(el("time", "", dateTime(e.at)));
        ul.append(li);
      }
      det.append(ul);
      card.append(det);
    }
    const actions = el("div", "gva-actions");
    const drawBtn = el("button", "btn primary small", "Draw winners now");
    drawBtn.type = "button";
    drawBtn.disabled = state.busy || entries.length === 0;
    if (entries.length === 0) drawBtn.title = "No entries yet";
    drawBtn.addEventListener("click", () => draw(g));
    actions.append(drawBtn);
    const cancelBtn = el("button", "btn ghost danger small", "Cancel giveaway");
    cancelBtn.type = "button";
    cancelBtn.disabled = state.busy;
    cancelBtn.addEventListener("click", () => cancel(g));
    actions.append(cancelBtn);
    card.append(actions);
  }
  return card;
}

function renderList() {
  if (!listEl) return;
  listEl.innerHTML = "";
  if (emptyEl) emptyEl.hidden = state.giveaways.length > 0;
  if (createBtn) {
    createBtn.disabled = state.busy;
    createBtn.textContent = state.busy ? "Working…" : "Create giveaway";
  }
  for (const g of state.giveaways) listEl.append(giveawayCard(g));
}

async function loadAdmin() {
  let r;
  try {
    r = await api("/api/giveaway/admin");
  } catch {
    showGate("Could not reach the server. Check your connection and reload the page.");
    return;
  }
  if (!r.ok) {
    if (r.status === 401) {
      showGate("Your session has ended. Sign in again on the main page, then reload this page.", "/", "Open FSRM");
    } else if (r.data?.code === "admin_not_set") {
      showGate(
        "Admin is not set up yet. Add ADMIN_EMAILS in Vercel (Project → Settings → Environment Variables) with your account email, then reload after the next deploy."
      );
    } else if (r.status === 403) {
      showGate(
        `This account (${state.email}) is not an admin. Sign in with an admin email, or add this email to ADMIN_EMAILS in Vercel.`
      );
    } else {
      showGate(r.data?.error || "Could not load giveaways.");
    }
    return;
  }
  if (gateEl) gateEl.hidden = true;
  if (appEl) appEl.hidden = false;
  state.giveaways = Array.isArray(r.data.giveaways) ? r.data.giveaways : [];
  renderList();
}

function syncPrizeFields() {
  if (daysField) daysField.hidden = prizeEl.value !== "custom";
}

async function onCreate(ev) {
  ev.preventDefault();
  if (state.busy) return;
  setMsg("", "");
  const title = titleEl.value.replace(/\s+/g, " ").trim();
  let prizeDays;
  if (prizeEl.value === "unlimited") prizeDays = null;
  else if (prizeEl.value === "custom") prizeDays = Number(daysEl.value);
  else prizeDays = Number(prizeEl.value);
  if (prizeDays !== null && (!Number.isInteger(prizeDays) || prizeDays < 1 || prizeDays > 3650)) {
    setMsg("error", "Type a number of days from 1 to 3650.");
    daysEl.focus();
    return;
  }
  const winnersCount = Number(winnersEl.value);
  if (!Number.isInteger(winnersCount) || winnersCount < 1 || winnersCount > 100) {
    setMsg("error", "Choose from 1 to 100 winners.");
    winnersEl.focus();
    return;
  }
  const closesAt = closesEl.value ? new Date(closesEl.value).getTime() : NaN;
  if (!Number.isFinite(closesAt)) {
    setMsg("error", "Choose when entries close.");
    closesEl.focus();
    return;
  }
  state.busy = true;
  renderList();
  try {
    const r = await api("/api/giveaway/admin/create", { title, prizeDays, winnersCount, closesAt });
    if (!r.ok) {
      setMsg("error", r.data.error || "Could not create the giveaway.");
    } else {
      setMsg("ok", "Giveaway created. It is live on the main page now.");
      titleEl.value = "";
      resetCloses();
    }
  } catch {
    setMsg("error", "Could not reach the server. Check your connection and try again.");
  } finally {
    state.busy = false;
    await loadAdmin();
  }
}

async function boot() {
  if (!gateEl || !appEl) return;
  resetCloses();
  prizeEl.addEventListener("change", syncPrizeFields);
  syncPrizeFields();
  formEl.addEventListener("submit", onCreate);

  let me = null;
  try {
    const r = await api("/api/auth/me");
    me = r.data?.user?.email || null;
  } catch {}
  state.email = me || "";
  if (whoEl) whoEl.textContent = me ? `Signed in as ${me}` : "Not signed in";
  if (!me) {
    showGate(
      "Sign in on the main page with an admin email, then reload this page. Only accounts listed in ADMIN_EMAILS can manage giveaways.",
      "/",
      "Open FSRM"
    );
    return;
  }
  await loadAdmin();
}

boot();
