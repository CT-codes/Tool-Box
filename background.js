/* Tool-Box - Hintergrunddienst
 * Aufgaben: Tab-ID an das Content-Skript melden, Tab-Zustände aufräumen,
 * Ablage des Textmarkers in einer IndexedDB führen (Popup und Seiten greifen darauf zu).
 * Datenputzer und Tab-Rad bringen ihre eigenen Ereignisse mit und liegen in eigenen Dateien.
 */
'use strict';

import { handlePutzer } from './background/putzer.js';
import { handleTabrad } from './background/tabrad.js';

const TAB_PREFIX = 'toolbox.webklicker.tab.';

/* ------------------------------------------------- Ablage des Textmarkers */

const DB_NAME = 'toolbox';
const DB_VERSION = 1;
const STORE = 'highlights';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const st = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        st.createIndex('url', 'url', { unique: false });
        st.createIndex('host', 'host', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => { dbPromise = null; });
  return dbPromise;
}

function ask(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(mode) {
  const db = await openDb();
  return db.transaction(STORE, mode).objectStore(STORE);
}

async function hlAdd(rec) {
  const st = await store('readwrite');
  const id = await ask(st.add(rec));
  return { ok: true, id };
}

async function hlByUrl(url) {
  const st = await store('readonly');
  const rows = await ask(st.index('url').getAll(url));
  return { ok: true, items: rows || [] };
}

async function hlAll() {
  const st = await store('readonly');
  const rows = (await ask(st.getAll())) || [];
  rows.sort((a, b) => (b.created || 0) - (a.created || 0));
  return { ok: true, items: rows };
}

async function hlCount() {
  const st = await store('readonly');
  return { ok: true, count: await ask(st.count()) };
}

async function hlDelete(id) {
  const st = await store('readwrite');
  await ask(st.delete(id));
  return { ok: true };
}

// Erst die Schlüssel holen, dann in einer frischen Transaktion löschen: eine
// IndexedDB-Transaktion ist nach längerem Warten nicht mehr sicher geöffnet.
async function deleteBy(indexName, value) {
  const read = await store('readonly');
  const keys = (await ask(read.index(indexName).getAllKeys(value))) || [];
  if (!keys.length) return { ok: true, removed: 0 };
  const write = await store('readwrite');
  await Promise.all(keys.map((k) => ask(write.delete(k))));
  return { ok: true, removed: keys.length };
}

const hlDeleteHost = (host) => deleteBy('host', host);
const hlDeleteUrl = (url) => deleteBy('url', url);

async function handleHighlight(msg) {
  switch (msg.type) {
    case 'tb:hl:add':    return hlAdd(msg.record);
    case 'tb:hl:byUrl':  return hlByUrl(msg.url);
    case 'tb:hl:all':    return hlAll();
    case 'tb:hl:count':  return hlCount();
    case 'tb:hl:del':    return hlDelete(msg.id);
    case 'tb:hl:delHost': return hlDeleteHost(msg.host);
    case 'tb:hl:delUrl': return hlDeleteUrl(msg.url);
    default:             return { ok: false, error: 'unbekannt' };
  }
}

// Nach einer Löschung aus dem Popup sollen offene Seiten sofort nachziehen.
async function tellTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) {
      if (!t.id) continue;
      chrome.tabs.sendMessage(t.id, { type: 'tb:hl:changed' }).catch(() => {});
    }
  } catch (e) { /* egal */ }
}

/* ------------------------------------------------------------- Nachrichten */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'tb:getTabId') {
    sendResponse({ tabId: sender.tab ? sender.tab.id : null });
    return true;
  }

  if (typeof msg.type === 'string' && msg.type.startsWith('tb:pz:')) {
    handlePutzer(msg)
      .then((res) => sendResponse(res))
      .catch((e) => sendResponse({ ok: false, error: String(e && e.message ? e.message : e) }));
    return true;
  }

  if (typeof msg.type === 'string' && msg.type.startsWith('tb:tr:')) {
    handleTabrad(msg, sender)
      .then((res) => sendResponse(res))
      .catch((e) => sendResponse({ ok: false, error: String(e && e.message ? e.message : e) }));
    return true;
  }

  if (typeof msg.type === 'string' && msg.type.startsWith('tb:hl:')) {
    const fromPopup = !sender.tab;
    handleHighlight(msg)
      .then((res) => {
        sendResponse(res);
        if (fromPopup && /del/i.test(msg.type)) tellTabs();
      })
      .catch((e) => sendResponse({ ok: false, error: String(e && e.message ? e.message : e) }));
    return true;
  }

  return undefined;
});

// Zustand eines Tabs wegwerfen, sobald der Tab geschlossen wird.
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.remove(TAB_PREFIX + tabId).catch(() => {});
});

// Beim Start verwaiste Tab-Zustände entfernen.
chrome.runtime.onStartup.addListener(async () => {
  try {
    const all = await chrome.storage.local.get(null);
    const tabs = await chrome.tabs.query({});
    const alive = new Set(tabs.map((t) => TAB_PREFIX + t.id));
    const dead = Object.keys(all).filter((k) => k.startsWith(TAB_PREFIX) && !alive.has(k));
    if (dead.length) await chrome.storage.local.remove(dead);
  } catch (e) {
    /* egal */
  }
});
