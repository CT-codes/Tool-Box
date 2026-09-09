/* Tool-Box - Popup: Übersicht mit drei Kacheln; ein Klick öffnet das Werkzeug.
 * Werkzeuge: Panel des Web-Klickers, Schalter des Scrollers, Liste der
 * Markierungen des Textmarkers nach Website. */
'use strict';

const SEQ_KEY = 'toolbox.webklicker.sequences';
const SCROLL_KEY = 'toolbox.scroller.enabled';

const msgEl = document.getElementById('msg');
const btn = document.getElementById('toggle');
const scrollBox = document.getElementById('scrollOn');
const scrollState = document.getElementById('scrollState');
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
  marker: 'Textmarker'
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
showHighlights();
