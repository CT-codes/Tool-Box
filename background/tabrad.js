/* Tool-Box - Tab-Rad: wechselt den Tab, wenn auf dem Panel am Mausrad gedreht wird.
 *
 * Das Panel selbst lebt in jeder Seite (content/tabrad.js). Hier wird nur
 * entschieden, welcher Tab als Nächstes drankommt, und der Wechsel ausgeführt.
 * Zwei Häkchen im Popup legen fest, was übersprungen wird: Tabs, auf denen das
 * Panel nicht erscheinen kann (interne Seiten, Web Store - Vorgabe an, sonst
 * bliebe man dort hängen), und Tabs in zugeklappten Tab-Gruppen (Vorgabe aus).
 * Am ersten und letzten Tab bleibt es stehen, es geht nicht reihum.
 */
'use strict';

export const OPEN_KEY = 'toolbox.tabrad.open';
export const SKIP_SYSTEM_KEY = 'toolbox.tabrad.skipSystem';
export const SKIP_COLLAPSED_KEY = 'toolbox.tabrad.skipCollapsed';

/* Adressen, auf denen Chromium keine Erweiterung in die Seite lässt. */
const STORE = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)(\/|$)/i;

/* Kann das Panel auf dieser Adresse erscheinen? file: nur, wenn der Nutzer der
 * Erweiterung den Zugriff auf Dateiadressen erlaubt hat. */
export function reachable(url, fileOk) {
  if (!url) return false;
  if (STORE.test(url)) return false;
  if (/^https?:/i.test(url)) return true;
  if (/^file:/i.test(url)) return !!fileOk;
  return false;
}

/* Darf das Rad auf diesem Tab landen? opts: { fileOk, skipSystem, collapsed }
 * - collapsed ist die Menge der Kennungen zugeklappter Gruppen (oder leer). */
export function allowed(t, opts) {
  if (opts.collapsed && opts.collapsed.has(t.groupId)) return false;
  if (opts.skipSystem === false) return true;
  return reachable(t.url || t.pendingUrl || '', opts.fileOk);
}

/* Reine Rechnung, ohne Browser: aus den Tabs eines Fensters (in beliebiger
 * Reihenfolge), dem aktiven Tab und der Schrittzahl den Ziel-Tab bestimmen.
 * Jeder Schritt geht zum nächsten erreichbaren Tab in der Richtung; gibt es dort
 * keinen mehr, bleibt es beim letzten erreichten.
 * Ergebnis: { target: id oder null, moved: Anzahl ausgeführter Schritte, edge: true,
 * wenn mindestens ein Schritt am Rand hängen blieb }. */
export function pick(tabs, activeId, delta, ok) {
  const list = tabs.slice().sort((a, b) => a.index - b.index);
  let at = list.findIndex((t) => t.id === activeId);
  if (at < 0 || !delta) return { target: null, moved: 0, edge: false };

  const dir = delta > 0 ? 1 : -1;
  let left = Math.abs(delta);
  let moved = 0;
  while (left > 0) {
    let i = at + dir;
    while (i >= 0 && i < list.length && !ok(list[i])) i += dir;
    if (i < 0 || i >= list.length) break;
    at = i;
    moved++;
    left--;
  }
  return {
    target: moved ? list[at].id : null,
    moved,
    edge: left > 0
  };
}

/* Stand für die Anzeige im Panel: Stelle des Tabs im Fenster, Gesamtzahl und ob
 * es in die jeweilige Richtung überhaupt weitergeht. */
export function where(tabs, tabId, ok) {
  const list = tabs.slice().sort((a, b) => a.index - b.index);
  const at = list.findIndex((t) => t.id === tabId);
  if (at < 0) return { ok: false };
  return {
    ok: true,
    pos: at + 1,
    total: list.length,
    prev: list.slice(0, at).some(ok),
    next: list.slice(at + 1).some(ok)
  };
}

/* ------------------------------------------------------- mit dem Browser */

// Rückruf statt Promise: das funktioniert in jeder Chromium-Fassung gleich.
function fileAllowed() {
  return new Promise((resolve) => {
    try {
      chrome.extension.isAllowedFileSchemeAccess((yes) => resolve(yes === true));
    } catch (e) {
      resolve(false);
    }
  });
}

// Kennungen der zugeklappten Gruppen in diesem Fenster. Ohne Gruppen-Schnittstelle
// (anderer Browser, Berechtigung fehlt) bleibt die Menge leer - dann wird nichts
// übersprungen statt etwas falsch.
async function collapsedGroups(windowId) {
  try {
    if (!chrome.tabGroups) return new Set();
    const groups = await chrome.tabGroups.query({ windowId, collapsed: true });
    return new Set(groups.map((g) => g.id));
  } catch (e) {
    return new Set();
  }
}

async function okFn(windowId) {
  const data = await chrome.storage.local.get([SKIP_SYSTEM_KEY, SKIP_COLLAPSED_KEY]);
  const opts = {
    skipSystem: !(data && data[SKIP_SYSTEM_KEY] === false),    // Vorgabe an
    fileOk: await fileAllowed(),
    collapsed: data && data[SKIP_COLLAPSED_KEY] === true ? await collapsedGroups(windowId) : null
  };
  return (t) => allowed(t, opts);
}

/* Schritte nacheinander abarbeiten: kommen beim schnellen Drehen mehrere
 * Nachrichten fast gleichzeitig, soll jede vom dann aktiven Tab aus rechnen. */
let queue = Promise.resolve();

function serial(job) {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
}

async function step(windowId, delta) {
  const tabs = await chrome.tabs.query({ windowId });
  const active = tabs.find((t) => t.active);
  if (!active) return { ok: false, error: 'kein aktiver Tab' };
  const ok = await okFn(windowId);
  const res = pick(tabs, active.id, delta, ok);
  if (res.target != null) await chrome.tabs.update(res.target, { active: true });
  return { ok: true, moved: res.moved, edge: res.edge };
}

async function state(tabId, windowId) {
  const tabs = await chrome.tabs.query({ windowId });
  return where(tabs, tabId, await okFn(windowId));
}

export async function handleTabrad(msg, sender) {
  const tab = sender && sender.tab;
  if (!tab) return { ok: false, error: 'nur aus einer Seite' };
  switch (msg.type) {
    case 'tb:tr:step':  return serial(() => step(tab.windowId, Math.trunc(Number(msg.delta) || 0)));
    case 'tb:tr:where': return state(tab.id, tab.windowId);
    default:            return { ok: false, error: 'unbekannt' };
  }
}

/* Ändert sich die Tab-Leiste, während eine Seite sichtbar ist (Tab im Hintergrund
 * geöffnet, geschlossen, verschoben), soll ihr Panel die Zahlen nachziehen. Nur
 * die aktiven Tabs zeigen das Panel gerade, also nur ihnen Bescheid geben. */
async function tellActive() {
  try {
    const data = await chrome.storage.local.get(OPEN_KEY);
    if (!data || data[OPEN_KEY] !== true) return;
    const tabs = await chrome.tabs.query({ active: true });
    for (const t of tabs) {
      if (t.id) chrome.tabs.sendMessage(t.id, { type: 'tb:tr:changed' }).catch(() => {});
    }
  } catch (e) { /* egal */ }
}

chrome.tabs.onCreated.addListener(tellActive);
chrome.tabs.onRemoved.addListener(tellActive);
chrome.tabs.onMoved.addListener(tellActive);
chrome.tabs.onAttached.addListener(tellActive);
chrome.tabs.onDetached.addListener(tellActive);
chrome.tabs.onUpdated.addListener((tabId, info) => {
  // Eine neue Adresse oder ein Gruppenwechsel kann ändern, ob ein Tab erreichbar ist.
  if (info.url || 'groupId' in info) tellActive();
});

// Gruppe auf- oder zugeklappt, Häkchen im Popup umgestellt: blasse Pfeile nachziehen.
if (chrome.tabGroups && chrome.tabGroups.onUpdated) chrome.tabGroups.onUpdated.addListener(tellActive);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes[SKIP_SYSTEM_KEY] || changes[SKIP_COLLAPSED_KEY])) tellActive();
});
