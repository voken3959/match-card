/* Recent designs, kept on this device in IndexedDB. Only the newest 10 stay. */

const DB_NAME = "fsrm_history_v1";
const STORE = "designs";
const MAX_ITEMS = 10;

function memoryHistory() {
  let rows = [];
  let nextId = 1;
  const sorted = () => [...rows].sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
  return {
    async list() {
      return sorted();
    },
    async get(id) {
      return rows.find((r) => r.id === Number(id)) || null;
    },
    async put(record) {
      const rec = { ...record, savedAt: Date.now() };
      if (rec.id != null) {
        const i = rows.findIndex((r) => r.id === Number(rec.id));
        if (i >= 0) {
          rec.id = Number(rec.id);
          rows[i] = rec;
        } else {
          rec.id = nextId++;
          rows.push(rec);
        }
      } else {
        rec.id = nextId++;
        rows.push(rec);
      }
      rows = sorted().slice(0, MAX_ITEMS);
      return rec.id;
    },
    async remove(id) {
      rows = rows.filter((r) => r.id !== Number(id));
    },
    async clear() {
      rows = [];
    },
  };
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("no indexedDB"));
      return;
    }
    let req;
    try {
      req = indexedDB.open(DB_NAME, 1);
    } catch (e) {
      reject(e);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        store.createIndex("savedAt", "savedAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("indexedDB open failed"));
    req.onblocked = () => reject(new Error("indexedDB blocked"));
  });
}

function reqP(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("indexedDB request failed"));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("indexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("indexedDB transaction aborted"));
  });
}

async function idbHistory(db) {
  async function all() {
    const tx = db.transaction(STORE, "readonly");
    const rows = await reqP(tx.objectStore(STORE).getAll());
    return (rows || []).map((r) => ({ ...r }));
  }

  async function prune() {
    const rows = await all();
    if (rows.length <= MAX_ITEMS) return;
    rows.sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
    const drop = rows.slice(0, rows.length - MAX_ITEMS);
    const tx = db.transaction(STORE, "readwrite");
    const st = tx.objectStore(STORE);
    for (const r of drop) st.delete(r.id);
    await txDone(tx);
  }

  async function put(record) {
    const rec = { ...record, savedAt: Date.now() };
    let id;
    if (rec.id != null) {
      rec.id = Number(rec.id);
      id = rec.id;
      const tx = db.transaction(STORE, "readwrite");
      await reqP(tx.objectStore(STORE).put(rec));
      await txDone(tx);
    } else {
      const tx = db.transaction(STORE, "readwrite");
      id = await reqP(tx.objectStore(STORE).add(rec));
      await txDone(tx);
    }
    await prune();
    return id;
  }

  return {
    async list() {
      const rows = await all();
      return rows.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    },
    async get(id) {
      const tx = db.transaction(STORE, "readonly");
      const row = await reqP(tx.objectStore(STORE).get(Number(id)));
      return row ? { ...row } : null;
    },
    put,
    async remove(id) {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(Number(id));
      await txDone(tx);
    },
    async clear() {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      await txDone(tx);
    },
  };
}

export async function openHistory() {
  try {
    const db = await openDb();
    const api = await idbHistory(db);
    // Quick check that the store can be read; otherwise use the memory fallback.
    await api.list();
    return api;
  } catch {
    return memoryHistory();
  }
}
