/* Tool-Box - Datenputzer: löscht Website-Daten beim Schließen des letzten Tabs
 * einer Domain und auf Knopfdruck, nimmt dabei die Whitelist aus.
 *
 * Grundregel dieses Werkzeugs: gelöscht wird nur, was sich nach Herkunft filtern
 * lässt. Verlauf, Downloads, Formulardaten und Passwörter kann der Browser nur
 * vollständig löschen - sie gehören deshalb nicht in die laufende Bereinigung,
 * sondern in einen eigenen, ausdrücklich angestoßenen Griff.
 */
'use strict';

export const KEYS = {
  whitelist: 'toolbox.putzer.whitelist',
  auto:      'toolbox.putzer.auto',
  origins:   'toolbox.putzer.origins',
  count:     'toolbox.putzer.count',
  cookies:   'toolbox.putzer.cookies',
  last:      'toolbox.putzer.last'
};

const TABS_KEY = 'toolbox.putzer.tabs';
const ALARM = 'toolbox.putzer.reconcile';

/* Zuordnung Tab -> Domain nur für die Laufzeit des Browsers: session, wo
 * vorhanden, sonst local als Rückfall. Der Dienst darf jederzeit schlafen
 * gehen, die Zuordnung muss das überstehen. */
const mem = chrome.storage.session || chrome.storage.local;

/* Diese Kategorien und nur diese verstehen origins/excludeOrigins. */
const SITE_DATA = {
  cookies: true,
  cache: true,
  cacheStorage: true,
  indexedDB: true,
  localStorage: true,
  serviceWorkers: true,
  webSQL: true,
  fileSystems: true
};

/* Ohne die beiden abgekündigten Kategorien - Rückfall für Browser, die webSQL
 * oder fileSystems nicht mehr kennen. */
const SITE_DATA_CORE = {
  cookies: true,
  cache: true,
  cacheStorage: true,
  indexedDB: true,
  localStorage: true,
  serviceWorkers: true
};

/* --------------------------------------------------------------- Adressen */

/* Zusammengesetzte Endungen, bei denen die zweite Ebene noch zur Endung gehört.
 * Keine vollständige Liste - sie deckt die gängigen Fälle ab, damit
 * "example.co.uk" nicht als "co.uk" gilt. */
const MULTI = new Set([
  'co.uk', 'org.uk', 'me.uk', 'ac.uk', 'gov.uk', 'net.uk', 'sch.uk', 'ltd.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'id.au',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'co.kr', 'or.kr', 'ne.kr',
  'co.in', 'net.in', 'org.in', 'gen.in',
  'co.za', 'org.za', 'net.za',
  'co.il', 'org.il', 'ac.il',
  'co.id', 'or.id', 'web.id',
  'co.th', 'in.th',
  'com.br', 'net.br', 'org.br',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn',
  'com.tw', 'com.hk', 'com.sg', 'com.my', 'com.ph', 'com.vn',
  'com.mx', 'com.ar', 'com.co', 'com.pe', 'com.uy', 'com.ve',
  'com.tr', 'com.ua', 'com.pl', 'com.ru', 'net.ru', 'org.ru',
  'com.es', 'com.pt', 'com.gr', 'com.cy', 'com.mt'
]);

export function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname || '';
  } catch (e) {
    return '';
  }
}

export function originOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.origin;
  } catch (e) {
    return '';
  }
}

/* Registrierbare Domain: das, was der Browser beim Cookie als Einheit behandelt.
 * IP-Adressen und Namen ohne Punkt (localhost) bleiben, wie sie sind. */
export function domainOf(host) {
  if (!host) return '';
  if (host.startsWith('[') || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return host;
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const last2 = parts.slice(-2).join('.');
  if (MULTI.has(last2)) return parts.slice(-3).join('.');
  return last2;
}

/* Alle Herkünfte, unter denen die Daten einer Domain liegen können. Bekannte
 * kommen aus offenen Tabs bzw. aus dem Gedächtnis, dazu die üblichen vier. */
function originsFor(domain, known) {
  const out = new Set();
  for (const o of known || []) if (o) out.add(o);
  if (domain && !domain.startsWith('[')) {
    out.add('https://' + domain);
    out.add('http://' + domain);
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(domain)) {
      out.add('https://www.' + domain);
      out.add('http://www.' + domain);
    }
  }
  return Array.from(out);
}

/* ---------------------------------------------------------------- Löschen */

async function removeData(options) {
  try {
    await chrome.browsingData.remove(options, SITE_DATA);
  } catch (e) {
    await chrome.browsingData.remove(options, SITE_DATA_CORE);
  }
}

/* ------------------------------------------------------------ Reihenfolge */

/* Die Ereignisse kommen dicht hintereinander; Lesen und Schreiben der
 * Tab-Zuordnung darf sich dabei nicht überholen. */
let queue = Promise.resolve();
function serial(fn) {
  queue = queue.then(fn, fn).catch(() => {});
  return queue;
}

async function readTabs() {
  const data = await mem.get(TABS_KEY);
  return (data && data[TABS_KEY]) || {};
}

async function writeTabs(map) {
  await mem.set({ [TABS_KEY]: map });
}

/* -------------------------------------------------------------- Whitelist */

async function conf() {
  const data = await chrome.storage.local.get([
    KEYS.whitelist, KEYS.auto, KEYS.origins, KEYS.count, KEYS.cookies, KEYS.last
  ]);
  return {
    whitelist: data[KEYS.whitelist] || [],
    // Vorgabe: eingeschaltet, solange nichts anderes gespeichert ist.
    auto: data[KEYS.auto] !== false,
    origins: data[KEYS.origins] || {},
    count: data[KEYS.count] || 0,
    cookies: data[KEYS.cookies] || 0,
    last: data[KEYS.last] || 0
  };
}

/* Wie viele Cookies hängen an dieser Domain? Das ist die einzige Menge, die
 * sich noch feststellen lässt, wenn der Tab schon zu ist - der Seitenspeicher
 * ließe sich nur im Zusammenhang einer offenen Seite messen. */
async function countCookies(domain) {
  if (!chrome.cookies || !domain) return 0;
  try {
    const list = await chrome.cookies.getAll({ domain });
    return list.length;
  } catch (e) {
    return 0;
  }
}

/* Gesamtstand der Cookie-Ablage: Anzahl und die Domains, an denen sie hängen.
 * Zweimal erhoben ergibt die Differenz, was eine Bereinigung weggeräumt hat. */
async function cookieStand() {
  if (!chrome.cookies) return null;
  try {
    const list = await chrome.cookies.getAll({});
    const domains = new Set();
    for (const c of list) {
      const d = domainOf(String(c.domain || '').replace(/^\./, ''));
      if (d) domains.add(d);
    }
    return { anzahl: list.length, domains };
  } catch (e) {
    return null;
  }
}

/* Herkünfte einer geschützten Domain mitschreiben, damit auch Unterdomains
 * (mail.example.com bei example.com) beim Bereinigen verschont bleiben.
 * Gemerkt wird ausschließlich für Domains, die der Nutzer selbst eingetragen
 * hat - über alle anderen führt der Datenputzer bewusst kein Verzeichnis. */
async function noteOrigin(domain, origin) {
  if (!domain || !origin) return;
  const c = await conf();
  if (!c.whitelist.includes(domain)) return;
  const list = c.origins[domain] || [];
  if (list.includes(origin)) return;
  list.push(origin);
  c.origins[domain] = list.slice(-12);
  await chrome.storage.local.set({ [KEYS.origins]: c.origins });
}

/* ------------------------------------------------------------ Tab-Zählung */

async function noteTab(tabId, url) {
  const host = hostOf(url);
  if (!host) return;
  const domain = domainOf(host);
  const origin = originOf(url);
  const map = await readTabs();
  const key = String(tabId);
  if (!map[key] || map[key].o !== origin) {
    map[key] = { d: domain, o: origin };
    await writeTabs(map);
  }
  await noteOrigin(domain, origin);
}

/* Beim Anlaufen des Dienstes die offenen Tabs nachtragen. */
async function seed() {
  const tabs = await chrome.tabs.query({});
  const map = await readTabs();
  let changed = false;
  for (const t of tabs) {
    const host = hostOf(t.url);
    if (!host || t.id == null) continue;
    const key = String(t.id);
    const rec = { d: domainOf(host), o: originOf(t.url) };
    if (!map[key] || map[key].o !== rec.o) {
      map[key] = rec;
      changed = true;
    }
  }
  if (changed) await writeTabs(map);
}

/* Domain aufräumen, sofern wirklich kein Tab mehr offen ist. */
async function cleanGone(domain, known) {
  if (!domain) return false;
  const c = await conf();
  if (!c.auto) return false;
  if (c.whitelist.includes(domain)) return false;

  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    const host = hostOf(t.url);
    if (host && domainOf(host) === domain) return false;
  }

  const cookies = await countCookies(domain);
  await removeData({ since: 0, origins: originsFor(domain, known) });
  await chrome.storage.local.set({
    [KEYS.count]: c.count + 1,
    [KEYS.cookies]: c.cookies + cookies,
    [KEYS.last]: Date.now()
  });
  return true;
}

/* Verlorene Tabs nachholen: wird ein onRemoved verschluckt (Absturz, Dienst im
 * Schlaf), bleibt ein Eintrag ohne Tab zurück. Der wird hier abgeräumt. */
async function reconcile() {
  const map = await readTabs();
  const tabs = await chrome.tabs.query({});
  const live = new Set(tabs.map((t) => String(t.id)));
  const liveDomains = new Set();
  for (const t of tabs) {
    const host = hostOf(t.url);
    if (host) liveDomains.add(domainOf(host));
  }

  const lost = new Map();
  let changed = false;
  for (const [key, rec] of Object.entries(map)) {
    if (live.has(key)) continue;
    delete map[key];
    changed = true;
    if (!rec || !rec.d || liveDomains.has(rec.d)) continue;
    if (!lost.has(rec.d)) lost.set(rec.d, []);
    if (rec.o) lost.get(rec.d).push(rec.o);
  }
  if (changed) await writeTabs(map);
  for (const [domain, known] of lost) await cleanGone(domain, known);
}

/* --------------------------------------------------- Aufträge aus dem Popup */

/* Alles außer Whitelist. Die geschützten Herkünfte werden so vollständig wie
 * möglich zusammengetragen: gemerkte, offene und die üblichen vier je Domain. */
export async function cleanNow() {
  const c = await conf();
  const keep = new Set();
  for (const domain of c.whitelist) {
    for (const o of originsFor(domain, c.origins[domain])) keep.add(o);
  }
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) {
    const host = hostOf(t.url);
    if (host && c.whitelist.includes(domainOf(host))) {
      const o = originOf(t.url);
      if (o) keep.add(o);
    }
  }

  const options = { since: 0 };
  if (keep.size) options.excludeOrigins = Array.from(keep);

  // Vorher und nachher zählen: anders lässt sich nicht feststellen, wie viel ein
  // Rundumschlag weggeräumt hat - browsingData meldet nichts zurück.
  const vorher = await cookieStand();
  await removeData(options);
  const nachher = await cookieStand();

  let weg = { cookies: 0, websites: 0 };
  if (vorher && nachher) {
    weg.cookies = Math.max(0, vorher.anzahl - nachher.anzahl);
    for (const d of vorher.domains) if (!nachher.domains.has(d)) weg.websites++;
  }

  await chrome.storage.local.set({
    [KEYS.count]: c.count + weg.websites,
    [KEYS.cookies]: c.cookies + weg.cookies,
    [KEYS.last]: Date.now()
  });
  return { kept: c.whitelist.length, cookies: weg.cookies, websites: weg.websites };
}

/* Verlauf und Downloadliste - ohne Whitelist, das kann der Browser nicht. */
async function wipe(msg) {
  const types = {};
  if (msg.history) types.history = true;
  if (msg.downloads) types.downloads = true;
  if (!Object.keys(types).length) return { ok: false, error: 'Nichts ausgewählt.' };
  const hours = Number(msg.hours) || 0;
  const since = hours > 0 ? Date.now() - hours * 3600 * 1000 : 0;
  await chrome.browsingData.remove({ since }, types);
  return { ok: true };
}

async function setWhite(msg) {
  const c = await conf();
  const domain = String(msg.domain || '').trim().toLowerCase();
  if (!domain) return;
  const list = c.whitelist.filter((d) => d !== domain);
  if (msg.action === 'add') {
    list.push(domain);
    list.sort((a, b) => a.localeCompare(b, 'de'));
    const origin = originOf(msg.url);
    if (origin) {
      const known = c.origins[domain] || [];
      if (!known.includes(origin)) known.push(origin);
      c.origins[domain] = known.slice(-12);
    }
  } else {
    // Mit der Domain verschwinden auch ihre gemerkten Herkünfte.
    delete c.origins[domain];
  }
  await chrome.storage.local.set({ [KEYS.whitelist]: list, [KEYS.origins]: c.origins });
}

async function state(msg) {
  const c = await conf();
  const host = hostOf(msg && msg.url);
  const domain = domainOf(host);
  return {
    ok: true,
    domain,
    host,
    listed: domain ? c.whitelist.includes(domain) : false,
    whitelist: c.whitelist,
    auto: c.auto,
    count: c.count,
    cookies: c.cookies,
    last: c.last
  };
}

export async function handlePutzer(msg) {
  switch (msg.type) {
    case 'tb:pz:state':
      return state(msg);

    case 'tb:pz:white':
      await setWhite(msg);
      return state(msg);

    case 'tb:pz:set':
      await chrome.storage.local.set({ [KEYS.auto]: msg.value === true });
      return state(msg);

    case 'tb:pz:clean': {
      const erg = await cleanNow();
      const res = await state(msg);
      res.kept = erg.kept;
      res.weg = { cookies: erg.cookies, websites: erg.websites };
      return res;
    }

    case 'tb:pz:wipe': {
      const done = await wipe(msg);
      if (!done.ok) return done;
      const res = await state(msg);
      res.wiped = true;
      return res;
    }

    default:
      return { ok: false, error: 'unbekannt' };
  }
}

/* -------------------------------------------------------------- Ereignisse */

chrome.tabs.onCreated.addListener((tab) => {
  if (tab && tab.id != null && tab.url) serial(() => noteTab(tab.id, tab.url));
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (!info.url && info.status !== 'loading' && info.status !== 'complete') return;
  const url = info.url || (tab && tab.url);
  if (url) serial(() => noteTab(tabId, url));
});

chrome.tabs.onRemoved.addListener((tabId) => {
  serial(async () => {
    const map = await readTabs();
    const key = String(tabId);
    const rec = map[key];
    if (!rec) return;
    delete map[key];
    await writeTabs(map);
    await cleanGone(rec.d, rec.o ? [rec.o] : []);
  });
});

chrome.alarms.create(ALARM, { periodInMinutes: 5 });

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm && alarm.name === ALARM) serial(reconcile);
});

// Beim Browserstart die Zuordnung frisch aufbauen; gelöscht wird dabei nichts.
chrome.runtime.onStartup.addListener(() => {
  serial(async () => {
    try { await mem.remove(TABS_KEY); } catch (e) { /* egal */ }
    await seed();
  });
});

serial(seed);
