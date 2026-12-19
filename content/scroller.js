/* Tool-Box - Werkzeug "Scroller"
 * Drei Schaltflächen rechts unten auf jeder Seite: ganz nach oben, zur Mitte, ganz nach unten.
 * Läuft dauerhaft auf allen Seiten, sitzt im Shadow DOM und lässt das Seitenlayout in Ruhe.
 * Über das Popup lässt sich das Werkzeug abschalten (Schalter in chrome.storage.local).
 */
(() => {
  'use strict';

  if (window.__TOOLBOX_SCROLLER__) return;
  window.__TOOLBOX_SCROLLER__ = true;

  const ON_KEY = 'toolbox.scroller.enabled';
  const MIN_SCROLL = 40;   // Seiten mit weniger Bildlauf brauchen den Scroller nicht.
  const EDGE = 4;          // Toleranz, um "ganz oben"/"ganz unten" zu erkennen.

  let host = null;
  let box = null;
  let btnUp = null;
  let btnMid = null;
  let btnDown = null;
  let enabled = true;
  let ticking = false;
  let release = null;      // beendet das Festhalten des Elements (content/anker.js)

  /* ------------------------------------------------------- Bildlauf-Bereich */

  // Manche Seiten scrollen nicht das Dokument, sondern einen eigenen Behälter.
  function canScroll(el) {
    if (!el) return false;
    if (el === document.scrollingElement || el === document.documentElement || el === document.body) {
      return el.scrollHeight - el.clientHeight > MIN_SCROLL;
    }
    const st = getComputedStyle(el);
    if (!/(auto|scroll|overlay)/.test(st.overflowY)) return false;
    return el.scrollHeight - el.clientHeight > MIN_SCROLL;
  }

  function findScroller() {
    const doc = document.scrollingElement || document.documentElement;
    if (canScroll(doc)) return doc;
    // Vom Element in der Mitte des Fensters nach oben laufen und den ersten
    // scrollbaren Vorfahren nehmen.
    let el = null;
    try { el = document.elementFromPoint(Math.round(innerWidth / 2), Math.round(innerHeight / 2)); } catch (e) { el = null; }
    for (let n = el; n; n = n.parentElement) {
      if (n === host) continue;
      if (canScroll(n)) return n;
    }
    return null;
  }

  function behavior() {
    try {
      return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    } catch (e) {
      return 'smooth';
    }
  }

  function go(kind) {
    const el = findScroller();
    if (!el) return;
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    const top = kind === 'up' ? 0 : (kind === 'mid' ? Math.round(max / 2) : max);
    try {
      el.scrollTo({ top, behavior: behavior() });
    } catch (e) {
      el.scrollTop = top;
    }
  }

  /* -------------------------------------------------------------------- UI */

  // Fehlt der Anker (sollte nicht vorkommen, er wird vorher geladen), wenigstens
  // neben den <body> hängen.
  function keepOnPage(el) {
    const anker = window.__TOOLBOX_ANKER__;
    if (anker) return anker.keep(el);
    (document.documentElement || document.body).appendChild(el);
    return null;
  }

  const CSS_TEXT = [
    ':host { all: initial; }',
    '* { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }',
    '.tb-scroll { position: fixed; right: 14px; bottom: 18px; display: flex; flex-direction: column; gap: 6px;',
    '  pointer-events: auto; opacity: .55; transition: opacity .15s ease; }',
    '.tb-scroll:hover { opacity: 1; }',
    '.tb-scroll[hidden] { display: none; }',
    '.tb-sb { width: 34px; height: 34px; display: flex; align-items: center; justify-content: center;',
    '  background: #1b2130; color: #cbd6ea; border: 1px solid #33405c; border-radius: 9px; cursor: pointer;',
    '  font-size: 13px; line-height: 1; padding: 0; box-shadow: 0 6px 16px rgba(0,0,0,.35); }',
    '.tb-sb:hover { background: #2f6bdd; border-color: #2f6bdd; color: #fff; }',
    '.tb-sb:active { background: #3b79ee; }',
    '.tb-sb.off { opacity: .35; cursor: default; }',
    '.tb-sb.off:hover { background: #1b2130; border-color: #33405c; color: #cbd6ea; }',
    '.tb-sb .g { font-size: 15px; }',
    '.tb-sb .m { font-size: 20px; line-height: 0; }',
  ].join('\n');

  function button(cls, glyph, title, kind) {
    const b = document.createElement('button');
    b.className = 'tb-sb';
    b.title = title;
    b.setAttribute('aria-label', title);
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = glyph;
    b.appendChild(s);
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (b.classList.contains('off')) return;
      go(kind);
    });
    // Klicks der Seite nicht mit unseren Schaltflächen vermischen.
    b.addEventListener('mousedown', (ev) => ev.stopPropagation());
    return b;
  }

  function buildUi() {
    host = document.createElement('div');
    host.id = '__toolbox_scroller__';
    host.style.cssText = 'all:initial;position:fixed;right:0;bottom:0;width:0;height:0;z-index:2147483646;pointer-events:none;';
    const root = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = CSS_TEXT;
    root.appendChild(style);

    btnUp = button('g', '▲', 'Ganz nach oben', 'up');
    btnMid = button('m', '•', 'Zur Mitte der Seite', 'mid');
    btnDown = button('g', '▼', 'Ganz nach unten', 'down');

    box = document.createElement('div');
    box.className = 'tb-scroll';
    box.appendChild(btnUp);
    box.appendChild(btnMid);
    box.appendChild(btnDown);
    root.appendChild(box);

    // An <html> statt in den <body>, und dort gehalten - siehe content/anker.js.
    release = keepOnPage(host);
  }

  function removeUi() {
    if (release) { release(); release = null; }
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null; box = null; btnUp = null; btnMid = null; btnDown = null;
  }

  /* Sichtbarkeit und Zustand der einzelnen Schaltflächen nachziehen. */
  function update() {
    if (!enabled || !box) return;
    const el = findScroller();
    if (!el) { box.hidden = true; return; }
    box.hidden = false;
    const max = Math.max(0, el.scrollHeight - el.clientHeight);
    const y = el.scrollTop;
    btnUp.classList.toggle('off', y <= EDGE);
    btnDown.classList.toggle('off', y >= max - EDGE);
    btnMid.classList.remove('off');
  }

  function scheduleUpdate() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; update(); });
  }

  /* --------------------------------------------------------------- Betrieb */

  function start() {
    if (host) return;
    buildUi();
    addEventListener('scroll', scheduleUpdate, true);
    addEventListener('resize', scheduleUpdate, true);
    addEventListener('load', scheduleUpdate);
    document.addEventListener('visibilitychange', onVisible);
    update();
    // Direkt nach dem Aufbau steht das Layout noch nicht immer; kurz danach nochmals sehen.
    scheduleUpdate();
    setTimeout(update, 300);
  }

  function stop() {
    removeEventListener('scroll', scheduleUpdate, true);
    removeEventListener('resize', scheduleUpdate, true);
    removeEventListener('load', scheduleUpdate);
    document.removeEventListener('visibilitychange', onVisible);
    removeUi();
  }

  function onVisible() {
    if (!document.hidden) scheduleUpdate();
  }

  function setEnabled(on) {
    enabled = !!on;
    if (enabled) start(); else stop();
  }

  // Seiten laden Inhalte nach; darum regelmäßig nachsehen, ob es etwas zu scrollen gibt.
  setInterval(() => { if (enabled && !document.hidden) update(); }, 1000);

  try {
    chrome.storage.local.get(ON_KEY).then((data) => {
      setEnabled(data && data[ON_KEY] === false ? false : true);
    }).catch(() => setEnabled(true));

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[ON_KEY]) return;
      setEnabled(changes[ON_KEY].newValue !== false);
    });
  } catch (e) {
    setEnabled(true);   // Ohne Erweiterungskontext einfach anzeigen.
  }
})();
