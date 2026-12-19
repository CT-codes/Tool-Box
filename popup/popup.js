/* Tool-Box - Popup: Übersicht mit sechs Kacheln; ein Klick öffnet das Werkzeug.
 * Werkzeuge: Panel des Web-Klickers, Schalter des Scrollers, Liste der
 * Markierungen des Textmarkers nach Website, Whitelist des Datenputzers,
 * Schalter der Bild-Lupe, Panel des Tab-Rads. */
'use strict';

const SEQ_KEY = 'toolbox.webklicker.sequences';
const SCROLL_KEY = 'toolbox.scroller.enabled';
const LUPE_KEY = 'toolbox.lupe.enabled';
const TABRAD_KEY = 'toolbox.tabrad.open';
const TR_SYSTEM_KEY = 'toolbox.tabrad.skipSystem';
const TR_COLLAPSED_KEY = 'toolbox.tabrad.skipCollapsed';

const msgEl = document.getElementById('msg');
const btn = document.getElementById('toggle');
const scrollBox = document.getElementById('scrollOn');
const scrollState = document.getElementById('scrollState');
const lupeBox = document.getElementById('lupeOn');
const lupeState = document.getElementById('lupeState');
const hlList = document.getElementById('hlList');
const hlCount = document.getElementById('hlCount');
const backBtn = document.getElementById('back');
const titleEl = document.getElementById('title');
const footEl = document.getElementById('foot');
const openSites = new Set();

document.getElementById('version').textContent = 'v' + chrome.runtime.getManifest().version;

function say(text) { msgEl.textContent = text || ''; }

/* ------------------------------------------------------------- Ansichten */

const TITLES = {
  home: 'Tool-Box',
  clicker: 'Web-Klicker',
  scroller: 'Scroller',
  marker: 'Textmarker',
  putzer: 'Datenputzer',
  lupe: 'Bild-Lupe',
  tabrad: 'Tab-Rad'
};

function showView(view) {
  const name = TITLES[view] ? view : 'home';
  document.body.dataset.view = name;
  titleEl.textContent = TITLES[name];
  backBtn.hidden = name === 'home';
  footEl.textContent = name === 'home'
    ? 'Ein Werkzeug anklicken. Weitere folgen.'
    : 'Zurück über ‹ oder Esc.';
  say('');
}

for (const tile of document.querySelectorAll('.tile')) {
  tile.addEventListener('click', () => showView(tile.dataset.view));
}

backBtn.addEventListener('click', () => showView('home'));

document.addEventListener('keydown', (ev) => {
  // Esc führt zurück zur Übersicht; auf der Übersicht schließt es wie gewohnt das Popup.
  if (ev.key === 'Escape' && document.body.dataset.view !== 'home') {
    ev.preventDefault();
    showView('home');
  }
});

showView('home');

/* ----------------------------------------------------------- Web-Klicker */

async function showSequenceCount() {
  const data = await chrome.storage.local.get(SEQ_KEY);
  const n = Object.keys((data && data[SEQ_KEY]) || {}).length;
  document.getElementById('seqCount').textContent = n + (n === 1 ? ' Abfolge' : ' Abfolgen');
}

btn.addEventListener('click', async () => {
  say('');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) { say('Kein aktiver Tab.'); return; }
  if (!/^https?:|^file:/.test(tab.url || '')) {
    say('Auf dieser Seite nicht möglich (nur http, https und file).');
    return;
  }
  try {
    // Erneutes Einspielen der Datei schaltet das Panel um, falls es schon läuft.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/clicker.js'] });
    window.close();
  } catch (e) {
    say('Fehlgeschlagen: ' + e.message);
  }
});

/* -------------------------------------------------------------- Scroller */

function paintScrollState(on) {
  scrollBox.checked = on;
  scrollState.textContent = on ? 'an' : 'aus';
}

async function showScrollState() {
  const data = await chrome.storage.local.get(SCROLL_KEY);
  // Vorgabe: eingeschaltet, solange nichts anderes gespeichert ist.
  paintScrollState(!(data && data[SCROLL_KEY] === false));
}

scrollBox.addEventListener('change', async () => {
  const on = scrollBox.checked;
  paintScrollState(on);
  await chrome.storage.local.set({ [SCROLL_KEY]: on });
  say(on ? 'Scroller eingeschaltet.' : 'Scroller ausgeschaltet.');
});

/* -------------------------------------------------------------- Bild-Lupe */

function paintLupeState(on) {
  lupeBox.checked = on;
  lupeState.textContent = on ? 'an · Taste Z' : 'aus';
}

async function showLupeState() {
  const data = await chrome.storage.local.get(LUPE_KEY);
  // Vorgabe: eingeschaltet, solange nichts anderes gespeichert ist.
  paintLupeState(!(data && data[LUPE_KEY] === false));
}

lupeBox.addEventListener('change', async () => {
  const on = lupeBox.checked;
  paintLupeState(on);
  await chrome.storage.local.set({ [LUPE_KEY]: on });
  say(on ? 'Bild-Lupe eingeschaltet.' : 'Bild-Lupe ausgeschaltet.');
});

/* --------------------------------------------------------------- Tab-Rad */

const trState = document.getElementById('trState');

function paintTabradState(open) {
  trState.textContent = open ? 'Panel offen' : 'Panel zu';
}

const trSystem = document.getElementById('trSkipSystem');
const trCollapsed = document.getElementById('trSkipCollapsed');

async function showTabradState() {
  const data = await chrome.storage.local.get([TABRAD_KEY, TR_SYSTEM_KEY, TR_COLLAPSED_KEY]);
  paintTabradState(!!(data && data[TABRAD_KEY] === true));
  // Vorgaben: Systemseiten überspringen an, zugeklappte Gruppen aus.
  trSystem.checked = !(data && data[TR_SYSTEM_KEY] === false);
  trCollapsed.checked = !!(data && data[TR_COLLAPSED_KEY] === true);
}

trSystem.addEventListener('change', async () => {
  const on = trSystem.checked;
  await chrome.storage.local.set({ [TR_SYSTEM_KEY]: on });
  say(on ? 'Systemseiten werden übersprungen.' : 'Systemseiten werden angesprungen.');
});

trCollapsed.addEventListener('change', async () => {
  const on = trCollapsed.checked;
  await chrome.storage.local.set({ [TR_COLLAPSED_KEY]: on });
  say(on ? 'Zugeklappte Tab-Gruppen werden übersprungen.' : 'Zugeklappte Tab-Gruppen werden angesprungen.');
});

// Das Panel läuft schon in jeder Seite mit und wartet nur auf den gemeinsamen
// Schalter - ein- und ausblenden wirkt dadurch in allen Tabs zugleich.
document.getElementById('trToggle').addEventListener('click', async () => {
  say('');
  const data = await chrome.storage.local.get(TABRAD_KEY);
  const open = !(data && data[TABRAD_KEY] === true);
  await chrome.storage.local.set({ [TABRAD_KEY]: open });
  paintTabradState(open);
  if (!open) { say('Panel ausgeblendet.'); return; }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:|^file:/.test(tab.url || '')) {
    say('Panel eingeblendet. Auf dieser Seite kann es nicht erscheinen, in den anderen Tabs schon.');
    return;
  }
  window.close();
});

/* -------------------------------------------------------------- Textmarker */

function ask(msg) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (res) => {
        void chrome.runtime.lastError;
        resolve(res || null);
      });
    } catch (e) {
      resolve(null);
    }
  });
}

function tidy(text) {
  return (text || '').replace(/\s+/g, ' ').trim();
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

/* Unterseite lesbar machen: Pfad mit Abfrageteil und Raute, Startseite als "/". */
function pagePart(url) {
  try {
    const u = new URL(url);
    return (u.pathname || '/') + (u.search || '') + (u.hash || '');
  } catch (e) {
    return url;
  }
}

/* Eine Gruppe nach Schlüssel bilden, Reihenfolge des ersten Auftretens behalten. */
function groupBy(items, keyOf) {
  const map = new Map();
  for (const rec of items) {
    const key = keyOf(rec);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(rec);
  }
  return map;
}

function entryRow(rec) {
  const row = el('div', 'entry');

  const text = el('button', 'entry-text', tidy(rec.text).slice(0, 160));
  text.title = (rec.title ? rec.title + '\n' : '') + rec.url;
  text.addEventListener('click', () => {
    chrome.tabs.create({ url: rec.url });
  });
  row.appendChild(text);

  const rm = el('button', 'x', '✕');
  rm.title = 'Diese Markierung löschen';
  rm.addEventListener('click', async () => {
    await ask({ type: 'tb:hl:del', id: rec.id });
    say('Markierung gelöscht.');
    showHighlights();
  });
  row.appendChild(rm);

  return row;
}

/* Eine Unterseite mit ihren Markierungen. */
function pageBlock(url, items) {
  const box = el('div', 'page');

  const head = el('div', 'page-head');
  const name = el('span', 'page-name', pagePart(url));
  name.title = (items[0].title ? items[0].title + '\n' : '') + url;
  head.appendChild(name);
  head.appendChild(el('span', 'site-count', String(items.length)));

  const del = el('button', 'x', '✕');
  del.title = 'Alle Markierungen dieser Unterseite löschen';
  del.addEventListener('click', async () => {
    await ask({ type: 'tb:hl:delUrl', url });
    say('Markierungen dieser Unterseite gelöscht.');
    showHighlights();
  });
  head.appendChild(del);
  box.appendChild(head);

  for (const rec of items) box.appendChild(entryRow(rec));
  return box;
}

/* Eine Website mit ihren Unterseiten. */
function siteRow(host, items) {
  const box = el('div', 'site');
  if (openSites.has(host)) box.classList.add('open');

  const pages = groupBy(items, (rec) => rec.url);

  const head = el('div', 'site-head');
  head.appendChild(el('span', 'site-name', host));
  const count = pages.size === 1
    ? String(items.length)
    : pages.size + ' Seiten · ' + items.length;
  head.appendChild(el('span', 'site-count', count));

  const del = el('button', 'x', '✕');
  del.title = 'Alle Markierungen dieser Website löschen';
  del.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    await ask({ type: 'tb:hl:delHost', host });
    say('Markierungen von ' + host + ' gelöscht.');
    showHighlights();
  });
  head.appendChild(del);

  head.addEventListener('click', () => {
    if (openSites.has(host)) openSites.delete(host); else openSites.add(host);
    box.classList.toggle('open');
  });
  box.appendChild(head);

  const list = el('div', 'entries');
  const urls = Array.from(pages.keys()).sort((a, b) => pagePart(a).localeCompare(pagePart(b), 'de'));
  for (const url of urls) list.appendChild(pageBlock(url, pages.get(url)));
  box.appendChild(list);
  return box;
}

async function showHighlights() {
  const res = await ask({ type: 'tb:hl:all' });
  const items = (res && res.ok && res.items) || [];
  hlCount.textContent = items.length + (items.length === 1 ? ' Markierung' : ' Markierungen');

  hlList.textContent = '';
  if (!items.length) {
    hlList.appendChild(el('p', 'empty', 'Noch nichts markiert.'));
    return;
  }

  const byHost = groupBy(items, (rec) => rec.host || '(ohne Adresse)');
  const hosts = Array.from(byHost.keys()).sort((a, b) => a.localeCompare(b, 'de'));
  for (const host of hosts) hlList.appendChild(siteRow(host, byHost.get(host)));
}

showSequenceCount();
showScrollState();
showLupeState();
showTabradState();
showHighlights();

/* ------------------------------------------------------------ Datenputzer */

const pz = {
  box:   document.querySelector('#view-putzer .now'),
  site:  document.getElementById('pzSite'),
  keep:  document.getElementById('pzKeep'),
  rows:  document.getElementById('pzRows'),
  note:  document.getElementById('pzNote'),
  white: document.getElementById('pzWhite'),
  count: document.getElementById('pzCount'),
  auto:  document.getElementById('pzAuto'),
  list:  document.getElementById('pzList'),
  clean: document.getElementById('pzClean'),
  stat:  document.getElementById('pzStat'),
  tile:  document.getElementById('pzState'),
  hist:  document.getElementById('pzHist'),
  down:  document.getElementById('pzDown'),
  hours: document.getElementById('pzHours'),
  wipe:  document.getElementById('pzWipe')
};

let pzUrl = '';       // Adresse des aktiven Tabs
let pzDomain = '';    // ihre registrierbare Domain
let pzListed = false; // steht sie auf der Whitelist?
let pzTimer = 0;      // Rückzieher für den scharf gestellten Lösch-Knopf
let pzMess = '';      // Hinweis aus der letzten Messung
let pzBereit = null;  // Zustand geladen?

function when(ts) {
  try {
    return new Date(ts).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return '';
  }
}

/* Eine Zeile der Whitelist. */
function pzRow(domain) {
  const box = el('div', 'site');
  const head = el('div', 'site-head');
  head.style.cursor = 'default';
  head.appendChild(el('span', 'site-name', domain));

  const rm = el('button', 'x', '✕');
  rm.title = domain + ' von der Whitelist nehmen';
  rm.addEventListener('click', async () => {
    pzPaint(await ask({ type: 'tb:pz:white', action: 'del', domain, url: pzUrl }));
    say(domain + ' ist nicht mehr geschützt.');
  });
  head.appendChild(rm);

  box.appendChild(head);
  return box;
}

/* Fußzeile der Infobox: Schutzhinweis und das Ergebnis der letzten Messung. */
function paintNote() {
  const teile = [];
  if (pzListed) teile.push('Geschützt: bleibt liegen.');
  if (pzMess) teile.push(pzMess);
  // Umbrüche im Text bleiben stehen (white-space: pre-line im Stil).
  pz.note.textContent = teile.join('\n');
}

function pzPaint(s) {
  if (!s || !s.ok) return;

  pzDomain = s.domain || '';
  pzListed = s.listed === true;
  pz.site.textContent = pzDomain || 'Keine Website';
  pz.site.title = s.host && s.host !== pzDomain ? s.host : '';
  pz.box.classList.toggle('kept', s.listed === true);
  pz.keep.disabled = !pzDomain;
  pz.keep.textContent = s.listed ? 'Freigeben' : 'Schützen';
  pz.keep.title = pzDomain
    ? (s.listed ? pzDomain + ' von der Whitelist nehmen' : pzDomain + ' auf die Whitelist setzen')
    : 'Auf internen Seiten gibt es nichts zu schützen.';

  pz.auto.checked = s.auto === true;

  const list = s.whitelist || [];
  pz.tile.textContent = (s.auto ? 'an' : 'aus') + ' · ' + list.length +
    (list.length === 1 ? ' Ausnahme' : ' Ausnahmen');

  // Der Abstand kommt aus dem Stil (Flex-Abstand in der Kopfzeile).
  pz.count.textContent = list.length
    ? '· ' + list.length + (list.length === 1 ? ' Website' : ' Websites')
    : '· leer';

  pz.list.textContent = '';
  if (!list.length) {
    pz.list.appendChild(el('p', 'empty', 'Noch nichts geschützt.'));
  } else {
    for (const domain of list) pz.list.appendChild(pzRow(domain));
  }

  if (s.count || s.cookies) {
    const teile = [];
    let satz = 'Bereinigt: ' + s.count + (s.count === 1 ? ' Website' : ' Websites');
    if (s.cookies) satz += ' · ' + s.cookies + (s.cookies === 1 ? ' Cookie' : ' Cookies');
    teile.push(satz);
    if (s.last) teile.push('zuletzt ' + when(s.last));
    pz.stat.textContent = teile.join(' · ');
  } else if (s.last) {
    // Schon einmal bereinigt, aber es war nichts zu holen - dann nur der Zeitpunkt,
    // und zwar als ganzer Satz statt als angefangene Aufzählung.
    pz.stat.textContent = 'Zuletzt bereinigt: ' + when(s.last) + '.';
  } else {
    pz.stat.textContent = 'Bisher nichts bereinigt.';
  }

  paintNote();
}

/* ---------------------------------------- Was auf der Website liegt */

/* Läuft im Zusammenhang der Seite und liest nur. localStorage zählt in Chrome
 * nicht in navigator.storage.estimate() mit und wird deshalb selbst gezählt. */
function messen() {
  const out = { ls: 0, lsBytes: 0, usage: 0, details: {} };
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      out.ls++;
      out.lsBytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
    }
  } catch (e) {
    out.lsGesperrt = true;
  }
  return navigator.storage.estimate().then(
    (est) => {
      out.usage = est.usage || 0;
      out.details = est.usageDetails || {};
      return out;
    },
    () => out
  );
}

const SPEICHER = {
  indexedDB: 'Datenbanken',
  caches: 'Cache Storage',
  serviceWorkerRegistrations: 'Service Worker',
  fileSystem: 'Dateisystem'
};

function groesse(n) {
  if (!n) return '0 B';
  if (n < 1024) return n + ' B';
  const einheiten = ['KB', 'MB', 'GB'];
  let wert = n / 1024;
  let i = 0;
  while (wert >= 1024 && i < einheiten.length - 1) { wert /= 1024; i++; }
  const zahl = wert >= 10 ? String(Math.round(wert)) : wert.toFixed(1).replace('.', ',');
  return zahl + ' ' + einheiten[i];
}

/* Ab wann ist es viel? Nur zwei Mengen bedeuten etwas: Cookies gehen bei jeder
 * einzelnen Anfrage mit, dort zählen schon Kilobyte; localStorage wird beim
 * Seitenaufbau am Stück gelesen und blockiert dabei. Datenbanken und Cache
 * Storage laufen nebenher - dort wäre eine Farbe irreführend, es gibt keine. */
const GRENZEN = {
  cookies: {
    mittel: 4 * 1024,
    schlecht: 8 * 1024,
    gut: 'Wenig: fällt beim Laden nicht ins Gewicht. Cookies gehen bei jeder einzelnen Anfrage an die Website mit.',
    warnung: 'Viel: ab etwa 4 KB bremst das jede einzelne Anfrage, vor allem beim Hochladen.',
    ernst: 'Sehr viel: ab etwa 8 KB weisen viele Server die Anfrage ab (Fehler 400 oder 431).'
  },
  ls: {
    mittel: 5 * 1024 * 1024,
    schlecht: 20 * 1024 * 1024,
    gut: 'Wenig: bremst den Seitenaufbau nicht.',
    warnung: 'Viel: bremst den Seitenaufbau, grob 2 bis 3 ms je MB — localStorage wird dabei am Stück gelesen.',
    ernst: 'Sehr viel: bremst den Seitenaufbau deutlich, grob 2 bis 3 ms je MB.'
  }
};

function stufe(art, bytes) {
  const g = GRENZEN[art];
  if (!g) return null;
  if (bytes >= g.schlecht) return { klasse: 'schlecht', grund: g.ernst };
  if (bytes >= g.mittel) return { klasse: 'mittel', grund: g.warnung };
  return { klasse: 'gut', grund: g.gut };
}

function infoRow(name, wert, leer, st) {
  const row = el('div', 'info-row' + (leer ? ' leer' : ''));
  row.appendChild(el('span', 'k', name));
  const v = el('span', 'v' + (st ? ' ' + st.klasse : ''), wert);
  // Die Farbe allein sagt nicht, warum - der Grund steht im Tooltip.
  if (st) v.title = st.grund;
  row.appendChild(v);
  return row;
}

async function zaehleCookies() {
  if (!chrome.cookies) return null;
  try {
    const list = await chrome.cookies.getAll({ domain: pzDomain });
    let bytes = 0;
    for (const c of list) bytes += (c.name || '').length + (c.value || '').length;
    return { n: list.length, bytes };
  } catch (e) {
    return null;
  }
}

async function messeSpeicher() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return null;
    const res = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: messen });
    return (res && res[0] && res[0].result) || null;
  } catch (e) {
    return null;
  }
}

async function scanSite() {
  await pzBereit;
  pz.rows.textContent = '';
  pzMess = '';

  if (!pzDomain) {
    pzMess = 'Auf internen Seiten liegen keine Website-Daten.';
    paintNote();
    return;
  }

  pz.rows.appendChild(infoRow('Wird gemessen …', '', true));
  const [cookies, mass] = await Promise.all([zaehleCookies(), messeSpeicher()]);

  pz.rows.textContent = '';

  if (cookies) {
    pz.rows.appendChild(infoRow(
      'Cookies',
      cookies.n ? cookies.n + ' · ' + groesse(cookies.bytes) : 'keine',
      !cookies.n,
      cookies.n ? stufe('cookies', cookies.bytes) : null
    ));
  } else {
    pz.rows.appendChild(infoRow('Cookies', 'nicht lesbar', true));
  }

  if (mass) {
    const arten = Object.keys(mass.details || {}).filter((k) => mass.details[k] > 0);
    for (const art of arten) {
      pz.rows.appendChild(infoRow(SPEICHER[art] || art, '~' + groesse(mass.details[art])));
    }
    if (!arten.length && mass.usage) {
      pz.rows.appendChild(infoRow('Website-Speicher', '~' + groesse(mass.usage)));
    }
    if (mass.ls) {
      pz.rows.appendChild(infoRow(
        'localStorage',
        mass.ls + (mass.ls === 1 ? ' Eintrag · ' : ' Einträge · ') + groesse(mass.lsBytes),
        false,
        stufe('ls', mass.lsBytes)
      ));
    }
    if (!arten.length && !mass.usage && !mass.ls) {
      pz.rows.appendChild(infoRow('Gespeicherte Daten', 'keine', true));
    }
    pzMess = 'Ungefähre Werte.\nDer Browser-Cache ist nicht auslesbar.';
  } else {
    pz.rows.appendChild(infoRow('Gespeicherte Daten', 'nicht messbar', true));
    pzMess = 'Messbar nur auf einer offenen Seite mit http oder https.';
  }

  paintNote();
}

/* Der Lösch-Knopf für Verlauf und Downloads braucht zwei Klicks - ohne
 * Whitelist-Schutz ist das nichts, was aus Versehen passieren darf. */
function pzDisarm() {
  if (pzTimer) { clearTimeout(pzTimer); pzTimer = 0; }
  pz.wipe.classList.remove('armed');
  pz.wipe.textContent = 'Löschen';
}

pz.keep.addEventListener('click', async () => {
  if (!pzDomain) return;
  const add = pz.keep.textContent === 'Schützen';
  pzPaint(await ask({
    type: 'tb:pz:white',
    action: add ? 'add' : 'del',
    domain: pzDomain,
    url: pzUrl
  }));
  // Beim Aufnehmen aufklappen, damit der neue Eintrag auch zu sehen ist.
  if (add) pz.white.open = true;
  say(add ? pzDomain + ' ist jetzt geschützt.' : pzDomain + ' ist nicht mehr geschützt.');
});

pz.auto.addEventListener('change', async () => {
  const on = pz.auto.checked;
  pzPaint(await ask({ type: 'tb:pz:set', value: on, url: pzUrl }));
  say(on ? 'Löschen beim Tab-Schließen ist an.' : 'Löschen beim Tab-Schließen ist aus.');
});

pz.clean.addEventListener('click', async () => {
  pz.clean.disabled = true;
  say('Wird bereinigt …');
  const res = await ask({ type: 'tb:pz:clean', url: pzUrl });
  pz.clean.disabled = false;
  if (!res || !res.ok) { say('Fehlgeschlagen: ' + ((res && res.error) || 'unbekannt')); return; }
  pzPaint(res);

  const n = res.kept || 0;
  const weg = res.weg || {};
  const satz = weg.cookies
    ? 'Bereinigt: ' + weg.cookies + (weg.cookies === 1 ? ' Cookie' : ' Cookies') +
      ' von ' + weg.websites + (weg.websites === 1 ? ' Website.' : ' Websites.')
    : 'Bereinigt. Es lagen keine Cookies mehr an.';
  say(satz + (n ? ' ' + n + ' ausgenommen.' : ''));
  // Danach noch einmal nachsehen: die Box zeigt, was geblieben ist.
  scanSite();
});

pz.wipe.addEventListener('click', async () => {
  if (!pz.hist.checked && !pz.down.checked) { say('Nichts ausgewählt.'); return; }

  if (!pz.wipe.classList.contains('armed')) {
    pz.wipe.classList.add('armed');
    pz.wipe.textContent = 'Wirklich löschen?';
    say('Ohne Whitelist-Schutz. Noch einmal klicken.');
    pzTimer = setTimeout(pzDisarm, 5000);
    return;
  }

  pzDisarm();
  const res = await ask({
    type: 'tb:pz:wipe',
    history: pz.hist.checked,
    downloads: pz.down.checked,
    hours: Number(pz.hours.value),
    url: pzUrl
  });
  if (!res || !res.ok) { say('Fehlgeschlagen: ' + ((res && res.error) || 'unbekannt')); return; }
  pzPaint(res);
  const what = [pz.hist.checked && 'Verlauf', pz.down.checked && 'Downloadliste']
    .filter(Boolean).join(' und ');
  say(what + ' gelöscht.');
});

backBtn.addEventListener('click', pzDisarm);
for (const tile of document.querySelectorAll('.tile')) tile.addEventListener('click', pzDisarm);
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') pzDisarm(); });

async function showPutzer() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  pzUrl = (tab && tab.url) || '';
  pzPaint(await ask({ type: 'tb:pz:state', url: pzUrl }));
}

// Gemessen wird erst, wenn der Datenputzer geöffnet wird - dafür läuft ein
// kurzes Leseskript in der offenen Seite, und das soll nicht bei jedem Öffnen
// des Popups passieren.
document.querySelector('.tile[data-view="putzer"]').addEventListener('click', scanSite);

pzBereit = showPutzer();
