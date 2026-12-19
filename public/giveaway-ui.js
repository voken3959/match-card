/* FSRM — premium giveaways on the main page. */
import { promptSignIn } from "./auth-ui.js";

const section = document.getElementById("giveawaySection");
const listEl = document.getElementById("giveawayList");
const msgEl = document.getElementById("giveawayMsg");
const authDialog = document.getElementById("authDialog");

const state = {
  giveaways: [],
  signedIn: false,
  pendingId: "",
  busyId: "",
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function prizeTime(days) {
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

function dateTimeText(ms) {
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

function setMsg(kind, text) {
  if (!msgEl) return;
  msgEl.className = "giveaway-msg" + (kind ? " " + kind : "");
  msgEl.textContent = text || "";
}

function render() {
  if (!section || !listEl) return;
  listEl.innerHTML = "";
  const items = Array.isArray(state.giveaways) ? state.giveaways : [];
  section.hidden = items.length === 0;
  if (!items.length) return;

  for (const g of items) {
    const me = g.me || {};
    const card = el("article", "gv-card" + (g.status === "open" ? " gv-open" : ""));
    const main = el("div", "gv-main");

    const head = el("div", "gv-head");
    head.append(el("h3", "gv-title", g.title || "FSRM giveaway"));
    const badgeText = g.status === "open" ? "Open" : g.status === "closed" ? "Winners soon" : "Winners";
    head.append(el("span", "gv-badge gv-badge-" + g.status, badgeText));
    main.append(head);

    const each = Number(g.winnersCount) > 1 ? " each" : "";
    const winnersLabel = Number(g.winnersCount) === 1 ? "1 winner" : `${g.winnersCount} winners`;
    main.append(el("p", "gv-prize", `${winnersLabel} · ${prizeTime(g.prizeDays)}${each}`));

    const bits = [];
    if (g.status === "open") bits.push(`Ends ${dateTimeText(g.closesAt)}`);
    else if (g.status === "closed") bits.push(`Entries closed ${dateTimeText(g.closesAt)}`);
    else if (g.status === "drawn") bits.push("Winners drawn");
    if (typeof g.entryCount === "number") {
      bits.push(`${g.entryCount} ${g.entryCount === 1 ? "entry" : "entries"}`);
    }
    main.append(el("p", "gv-meta", bits.join(" · ")));

    if (g.status === "drawn" && Array.isArray(g.winners) && g.winners.length) {
      main.append(el("p", "gv-winners", "Winners: " + g.winners.map((w) => w.masked).join(", ")));
    }
    card.append(main);

    const side = el("div", "gv-side");
    if (g.status === "open") {
      if (me.entered) {
        side.append(el("p", "gv-entered", "You are in. Good luck!"));
      } else {
        const btn = el(
          "button",
          "btn primary small gv-btn",
          state.busyId === g.id ? "Entering…" : "Enter giveaway"
        );
        btn.type = "button";
        btn.disabled = state.busyId === g.id;
        btn.addEventListener("click", () => enter(g.id));
        side.append(btn);
      }
    } else if (g.status === "closed") {
      side.append(
        el(
          "p",
          "gv-note",
          me.entered ? "You are in. Winners are drawn soon." : "Entries are closed. Winners are drawn soon."
        )
      );
    } else if (g.status === "drawn" && me.won) {
      const until = me.until ? ` until ${dateText(me.until)}` : " with no end date";
      side.append(el("p", "gv-won", `You won! Premium is active${until}.`));
    } else if (g.status === "drawn" && me.entered) {
      side.append(el("p", "gv-note", "This giveaway has ended. Better luck next time."));
    }
    if (side.childNodes.length) card.append(side);
    listEl.append(card);
  }
}

async function load() {
  if (!section) return;
  try {
    const res = await fetch("/api/giveaway");
    if (!res.ok) throw new Error("bad status");
    const data = await res.json();
    state.giveaways = Array.isArray(data.giveaways) ? data.giveaways : [];
  } catch {
    state.giveaways = [];
  }
  render();
}

async function loadMe() {
  try {
    const res = await fetch("/api/auth/me");
    if (!res.ok) return;
    const data = await res.json();
    state.signedIn = Boolean(data.user?.email);
  } catch {}
}

async function enter(id) {
  if (!state.signedIn) {
    state.pendingId = id;
    try {
      promptSignIn("Sign in to enter the giveaway.");
    } catch {}
    return;
  }
  if (state.busyId) return;
  state.busyId = id;
  setMsg("", "");
  render();
  try {
    const res = await fetch("/api/giveaway/enter", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id }),
    });
    let data = {};
    try {
      data = await res.json();
    } catch {}
    if (res.status === 401) {
      state.signedIn = false;
      state.pendingId = id;
      state.busyId = "";
      render();
      try {
        promptSignIn("Sign in to enter the giveaway.");
      } catch {}
      return;
    }
    state.busyId = "";
    if (!res.ok) {
      render();
      setMsg("error", data.error || "Could not save your entry. Try again in a moment.");
      await load();
      return;
    }
    await load();
    setMsg("ok", data.already ? "You are already in this giveaway." : "");
  } catch {
    state.busyId = "";
    render();
    setMsg("error", "Could not reach the server. Check your connection and try again.");
  }
}

async function init() {
  if (!section) return;
  await loadMe();
  await load();

  document.addEventListener("fsrm:auth", async (ev) => {
    const email = ev?.detail?.email || "";
    state.signedIn = Boolean(email);
    setMsg("", "");
    if (email && state.pendingId) {
      const id = state.pendingId;
      state.pendingId = "";
      await load();
      enter(id);
    } else {
      if (!email) state.pendingId = "";
      await load();
    }
  });

  if (authDialog) {
    authDialog.addEventListener("close", () => {
      if (!state.signedIn) state.pendingId = "";
    });
  }
}

init();
