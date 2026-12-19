/* Tool-Box - Werkzeug "Textmarker"
 * Dauerhaft aktiv auf jeder Seite. Text auswählen -> kleines Symbol erscheint ->
 * Klick markiert. Klick auf eine Markierung -> Lösch-Symbol erscheint.
 * Die Markierungen liegen in einer IndexedDB des Hintergrunddienstes und werden
 * beim nächsten Aufruf derselben Seite wieder eingetragen.
 */
(() => {
  'use strict';

  if (window.__TOOLBOX_TEXTMARKER__) return;
  window.__TOOLBOX_TEXTMARKER__ = true;

  const CLS = '__toolbox_hl';
  const CTX = 48;          // Zeichen Umfeld links und rechts als Wiedererkennung
  const MAX_TEXT = 4000;   // längere Auswahl wird nicht gemerkt
  const RETRIES = [400, 1200, 2500, 5000];   // nachladende Seiten mehrfach nachtragen

  let host = null;
  let root = null;
  let btnMark = null;
  let btnDel = null;
  let pending = null;      // gemerkte Auswahl { start, end, text, prefix, suffix }
  let activeId = null;     // Markierung, zu der das Lösch-Symbol gerade steht
  let pageUrl = pageKey(location.href);
  const applied = new Set();

  /* ------------------------------------------------------------ Werkzeuge */

  /* Schlüssel der Seite: Unterseiten einer Domain zählen getrennt, also mit
   * Pfad und Abfrageteil. Eine gewöhnliche Sprungmarke (#abschnitt) gehört zur
   * selben Seite und fliegt raus; führt eine Anwendung ihre Unterseiten dagegen
   * in der Raute (#/pfad oder #!pfad), bleibt sie stehen. */
  function pageKey(href) {
    try {
      const u = new URL(href);
      if (!/^#(!|\/)/.test(u.hash)) u.hash = '';
      return u.href;
    } catch (e) {
      return href;
    }
  }

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          void chrome.runtime.lastError;   // fehlender Empfänger ist kein Fehlerfall
          resolve(res || null);
        });
      } catch (e) {
        resolve(null);   // Erweiterungskontext weg, etwa nach Neuladen der Erweiterung
      }
    });
  }

  /* ------------------------------------------- Seitentext und Textstellen */

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'TEMPLATE']);

  /* Shadow DOM eines Elements: offene direkt, geschlossene nur über die
   * Erweiterungsschnittstelle (die gibt es nur im Content-Skript). */
  function shadowOf(el) {
    if (el.shadowRoot) return el.shadowRoot;
    try {
      if (chrome.dom && chrome.dom.openOrClosedShadowRoot) return chrome.dom.openOrClosedShadowRoot(el) || null;
    } catch (e) { /* ohne Erweiterungskontext eben nicht */ }
    return null;
  }

  /* Textknoten in Anzeigereihenfolge sammeln, auch aus Shadow DOM: Web-Apps wie
   * Tuta zeigen den Mailtext in einem eigenen Shadow DOM. Hat ein Element eines,
   * zählt dessen Inhalt; was über <slot> hineingereicht wird, steht an der Stelle
   * des Slots. Elemente der Werkzeuge selbst (__toolbox_…) bleiben draußen. */
  function collect(node, texts, roots) {
    if (node.nodeType === 3) {
      if (node.nodeValue) texts.push(node);
      return;
    }
    if (node.nodeType === 1) {
      if (SKIP_TAGS.has(node.nodeName)) return;
      if (node.id && node.id.startsWith('__toolbox_')) return;
      const sr = shadowOf(node);
      if (sr) {
        roots.push(sr);
        collect(sr, texts, roots);
        return;
      }
      if (node.nodeName === 'SLOT' && node.assignedNodes) {
        const given = node.assignedNodes({ flatten: true });
        if (given.length) {
          for (const g of given) collect(g, texts, roots);
          return;
        }
      }
    } else if (node.nodeType !== 11) {
      return;   // nur Elemente und Shadow-Wurzeln haben hier Kinder
    }
    for (let c = node.firstChild; c; c = c.nextSibling) collect(c, texts, roots);
  }

  /* Alle Textstücke der Seite hintereinander, mit Positionsangabe je Stück.
   * Auf diesem Text arbeiten Auswahl und Wiedererkennung gleichermaßen.
   * roots: die dabei gefundenen Shadow-Wurzeln. */
  function buildMap() {
    const map = [];
    const parts = [];
    const roots = [];
    let pos = 0;
    if (!document.body) return { text: '', map, roots };

    const texts = [];
    collect(document.body, texts, roots);
    for (const n of texts) {
      const len = n.nodeValue.length;
      map.push({ node: n, start: pos, end: pos + len });
      parts.push(n.nodeValue);
      pos += len;
    }
    return { text: parts.join(''), map, roots };
  }

  /* Grenze eines Bereichs in eine Position im Seitentext umrechnen. */
  function pointOffset(map, container, offset, isEnd) {
    if (container.nodeType === 3) {
      for (const m of map) {
        if (m.node === container) return m.start + Math.min(offset, container.nodeValue.length);
      }
      return -1;
    }
    const child = isEnd ? container.childNodes[offset - 1] : container.childNodes[offset];
    if (child) {
      if (isEnd) {
        let last = -1;
        for (const m of map) if (child === m.node || child.contains(m.node)) last = m.end;
        if (last >= 0) return last;
      } else {
        for (const m of map) if (child === m.node || child.contains(m.node)) return m.start;
      }
    }
    let first = -1;
    let last = -1;
    for (const m of map) {
      if (!container.contains(m.node)) continue;
      if (first < 0) first = m.start;
      last = m.end;
    }
    return isEnd ? last : first;
  }

  /* Textstücke zwischen zwei Positionen in <mark> einpacken. */
  function wrap(map, start, end, id) {
    const targets = [];
    for (const m of map) {
      if (m.end <= start || m.start >= end) continue;
      targets.push({
        node: m.node,
        from: Math.max(start, m.start) - m.start,
        to: Math.min(end, m.end) - m.start,
      });
    }
    let hits = 0;
    for (const t of targets) {
      let node = t.node;
      if (!node.parentNode || t.to <= t.from) continue;
      const parent = node.parentNode;
      if (parent.nodeName === 'MARK' && parent.classList && parent.classList.contains(CLS)) continue;
      if (t.to < node.nodeValue.length) node.splitText(t.to);
      if (t.from > 0) node = node.splitText(t.from);
      if (!node.nodeValue) continue;
      const mark = document.createElement('mark');
      mark.className = CLS;
      mark.setAttribute('data-tb-id', String(id));
      node.parentNode.insertBefore(mark, node);
      mark.appendChild(node);
      // Im Shadow DOM gilt die Regel aus dem <head> nicht: dort eine eigene ablegen.
      const root = mark.getRootNode();
      if (root !== document && root.nodeType === 11) addStyle(root);
      hits++;
    }
    return hits;
  }

  const STYLE_ID = '__toolbox_hl_style__';
  const STYLE_TEXT =
    'mark.' + CLS + ' { background: #ffe36e !important; color: #111 !important;'
    + ' border-radius: 2px; padding: 0 1px; cursor: pointer; }\n'
    + 'mark.' + CLS + ':hover { background: #ffd23a !important; }';

  /* Regel für die Markierungen in <head> oder eine Shadow-Wurzel legen, einmal. */
  function addStyle(where) {
    if (where.querySelector && where.querySelector('style#' + STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = STYLE_TEXT;
    where.appendChild(st);
  }

  /* Markierungen wieder auflösen; ohne id alle - auch die im Shadow DOM. */
  function unwrap(id) {
    const sel = id == null ? 'mark.' + CLS : 'mark.' + CLS + '[data-tb-id="' + id + '"]';
    const places = [document].concat(buildMap().roots);
    for (const place of places) {
      place.querySelectorAll(sel).forEach((m) => {
        const parent = m.parentNode;
        if (!parent) return;
        while (m.firstChild) parent.insertBefore(m.firstChild, m);
        parent.removeChild(m);
        parent.normalize();
      });
    }
  }

  /* ------------------------------------------------------ Wiedererkennung */

  function sameTail(a, b) {
    let n = 0;
    while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
    return n;
  }

  function sameHead(a, b) {
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n++;
    return n;
  }

  /* Beste Fundstelle für einen gespeicherten Datensatz suchen: der Text muss
   * stimmen, das Umfeld entscheidet, wenn er mehrfach vorkommt. */
  function locate(full, rec) {
    if (!rec.text) return -1;
    const wanted = (rec.prefix || '').length + (rec.suffix || '').length;
    let best = -1;
    let bestScore = -1;
    for (let i = full.indexOf(rec.text); i >= 0; i = full.indexOf(rec.text, i + 1)) {
      const before = full.slice(Math.max(0, i - CTX), i);
      const after = full.slice(i + rec.text.length, i + rec.text.length + CTX);
      const score = sameTail(rec.prefix || '', before) + sameHead(rec.suffix || '', after);
      if (score > bestScore) { bestScore = score; best = i; }
      if (bestScore >= wanted) break;
    }
    return best;
  }

  async function restore() {
    if (!document.body) return;
    const forUrl = pageUrl;
    const res = await send({ type: 'tb:hl:byUrl', url: forUrl });
    if (!res || !res.ok || !res.items) return;
    // Während der Abfrage kann die Anwendung die Unterseite gewechselt haben;
    // dann gehören diese Markierungen nicht mehr auf die Seite.
    if (forUrl !== pageUrl) return;
    for (const rec of res.items) {
      if (applied.has(rec.id)) continue;
      // Nach jedem Eintrag ändert sich der Aufbau, darum die Karte je Datensatz neu.
      const { text, map } = buildMap();
      const at = locate(text, rec);
      if (at < 0) continue;
      if (wrap(map, at, at + rec.text.length, rec.id) > 0) applied.add(rec.id);
    }
  }

  function restoreSoon() {
    restore();
    RETRIES.forEach((ms) => setTimeout(restore, ms));
  }

  /* --------------------------------------------------------------- Symbole */

  const CSS_TEXT = [
    ':host { all: initial; }',
    '* { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }',
    '.tb-b { position: fixed; width: 30px; height: 30px; display: none; align-items: center;',
    '  justify-content: center; padding: 0; cursor: pointer; pointer-events: auto;',
    '  background: #1b2130; border: 1px solid #33405c; border-radius: 8px;',
    '  box-shadow: 0 6px 16px rgba(0,0,0,.4); }',
    '.tb-b.on { display: flex; }',
    '.tb-b:hover { border-color: #2f6bdd; background: #232c40; }',
    '.tb-mark { color: #ffd54a; }',
    '.tb-del { color: #ff8f8f; }',
    'svg { display: block; }',
  ].join('\n');

  const ICON_MARK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor"'
    + ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M4 20h16"/><path d="M7.5 16.5 4.5 17.5l1-3 8-8a2.1 2.1 0 0 1 3 3l-8 8z"/></svg>';

  const ICON_DEL = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"'
    + ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M4 6.5h16"/><path d="M9.5 6.5V4h5v2.5"/><path d="M6.5 6.5 7.5 20h9l1-13.5"/></svg>';

  function makeButton(cls, html, title, onClick) {
    const b = document.createElement('button');
    b.className = 'tb-b ' + cls;
    b.title = title;
    b.setAttribute('aria-label', title);
    b.innerHTML = html;
    // Der Druck auf die Maustaste darf die Auswahl auf der Seite nicht aufheben.
    b.addEventListener('mousedown', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      onClick();
    });
    return b;
  }

  function buildUi() {
    host = document.createElement('div');
    host.id = '__toolbox_textmarker__';
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;'
      + 'z-index:2147483645;pointer-events:none;';
    root = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = CSS_TEXT;
    root.appendChild(style);

    btnMark = makeButton('tb-mark', ICON_MARK, 'Auswahl markieren', markSelection);
    btnDel = makeButton('tb-del', ICON_DEL, 'Markierung löschen', deleteActive);
    root.appendChild(btnMark);
    root.appendChild(btnDel);

    // An <html> statt in den <body>, und dort gehalten - siehe content/anker.js.
    // Fehlt der Anker, wenigstens neben den <body> hängen.
    const anker = window.__TOOLBOX_ANKER__;
    if (anker) anker.keep(host);
    else (document.documentElement || document.body).appendChild(host);

    // Die Markierungen sitzen in der Seite selbst, brauchen also eine eigene Regel.
    addStyle(document.head || document.documentElement);
  }

  function place(btn, rect) {
    const size = 30;
    const x = Math.min(Math.max(4, rect.right + 6), innerWidth - size - 6);
    let y = rect.bottom + 6;
    if (y + size > innerHeight - 4) y = Math.max(4, rect.top - size - 6);
    btn.style.left = Math.round(x) + 'px';
    btn.style.top = Math.round(y) + 'px';
    btn.classList.add('on');
  }

  function hideButtons() {
    if (btnMark) btnMark.classList.remove('on');
    if (btnDel) btnDel.classList.remove('on');
    pending = null;
    activeId = null;
  }

  /* ------------------------------------------------------------ Bedienung */

  function insideOwnUi(node) {
    return !!(host && node && (node === host || host.contains(node)));
  }

  /* Rechteck am Ende der Auswahl, für das Symbol. Liegen Anfang und Ende in
   * verschiedenen Bäumen (Seite und Shadow DOM), lässt sich kein Range über beide
   * bilden - dann zählt allein die Endstelle. */
  function lastRect(sr) {
    const range = document.createRange();
    try {
      if (sr.startContainer.getRootNode() === sr.endContainer.getRootNode()) {
        range.setStart(sr.startContainer, sr.startOffset);
        range.setEnd(sr.endContainer, sr.endOffset);
        const rects = range.getClientRects();
        if (rects && rects.length) return rects[rects.length - 1];
      }
      range.setStart(sr.endContainer, sr.endOffset);
      range.collapse(true);
    } catch (e) { /* Stelle nicht mehr im Dokument */ }
    return range.getBoundingClientRect();
  }

  /* Die Auswahl als Bereich mit echten Textstellen. Liegt sie im Shadow DOM,
   * meldet window.getSelection() nur einen leeren Bereich am Host (gemessen in
   * Chromium 156) - getComposedRanges mit den bekannten Shadow-Wurzeln oder die
   * Auswahl der Wurzel selbst liefern die richtigen Stellen. */
  function selectedRange(sel, roots, target) {
    if (sel.getComposedRanges) {
      try {
        const r = sel.getComposedRanges({ shadowRoots: roots })[0];
        if (r && !r.collapsed) return r;
      } catch (e) { /* ältere Form ohne Wörterbuch */ }
    }
    const root = target && target.getRootNode ? target.getRootNode() : null;
    if (root && root !== document && root.getSelection) {
      const s = root.getSelection();
      if (s && s.rangeCount && !s.getRangeAt(0).collapsed) return s.getRangeAt(0);
    }
    const r = sel.getRangeAt(0);
    return r.collapsed ? null : r;
  }

  /* Tatsächlich fokussiertes Element, auch im Shadow DOM. */
  function deepActive() {
    let ae = document.activeElement;
    while (ae && ae.shadowRoot && ae.shadowRoot.activeElement) ae = ae.shadowRoot.activeElement;
    return ae;
  }

  function onPointerUp(ev) {
    // Das eigentliche Ziel, auch wenn es im Shadow DOM liegt (ev.target wäre der Host).
    const target = (ev.composedPath && ev.composedPath()[0]) || ev.target;
    if (insideOwnUi(target) || insideOwnUi(ev.target)) return;
    setTimeout(() => check(target), 0);
  }

  function check(target) {
    const sel = window.getSelection();
    // Nicht isCollapsed prüfen: bei einer Auswahl im Shadow DOM ist das true, obwohl
    // Text ausgewählt ist. toString() liefert den Text in beiden Fällen.
    const hasText = !!(sel && sel.rangeCount && sel.toString().trim());

    // Klick auf eine bestehende Markierung: Lösch-Symbol dazu zeigen.
    const el = target && target.nodeType === 3 ? target.parentElement : target;
    const mark = el && el.closest ? el.closest('mark.' + CLS) : null;
    if (!hasText && mark) {
      hideButtons();
      activeId = mark.getAttribute('data-tb-id');
      place(btnDel, mark.getBoundingClientRect());
      return;
    }

    if (!hasText) { hideButtons(); return; }

    const ae = deepActive();
    if (ae && (ae.nodeName === 'INPUT' || ae.nodeName === 'TEXTAREA' || ae.isContentEditable)) {
      hideButtons();
      return;
    }

    const { text, map, roots } = buildMap();
    const range = selectedRange(sel, roots, target);
    if (!range) { hideButtons(); return; }
    if (insideOwnUi(range.startContainer) || insideOwnUi(range.endContainer)) { hideButtons(); return; }

    const start = pointOffset(map, range.startContainer, range.startOffset, false);
    const end = pointOffset(map, range.endContainer, range.endOffset, true);
    if (start < 0 || end < 0 || end <= start || end - start > MAX_TEXT) { hideButtons(); return; }

    hideButtons();
    // Die Stelle jetzt merken: der Klick auf das Symbol hebt die Auswahl auf.
    pending = {
      start,
      end,
      text: text.slice(start, end),
      prefix: text.slice(Math.max(0, start - CTX), start),
      suffix: text.slice(end, end + CTX),
    };
    place(btnMark, lastRect(range));
  }

  async function markSelection() {
    const sel = pending;
    hideButtons();
    if (!sel) return;

    const forUrl = pageUrl;
    const rec = {
      url: forUrl,
      host: location.hostname || location.protocol,
      title: (document.title || '').slice(0, 200),
      text: sel.text,
      prefix: sel.prefix,
      suffix: sel.suffix,
      created: Date.now(),
    };
    const res = await send({ type: 'tb:hl:add', record: rec });
    if (!res || !res.ok) return;
    // Gespeichert ist die Markierung; eingefärbt wird nur, wenn noch dieselbe
    // Unterseite offen ist.
    if (forUrl !== pageUrl) return;

    const { map } = buildMap();
    if (wrap(map, sel.start, sel.end, res.id) > 0) applied.add(res.id);
    const s = window.getSelection();
    if (s) s.removeAllRanges();
  }

  async function deleteActive() {
    const id = activeId;
    hideButtons();
    if (id == null) return;
    unwrap(id);
    applied.delete(Number(id));
    await send({ type: 'tb:hl:del', id: Number(id) });
  }

  /* ---------------------------------------------------------------- Start */

  function onKeyUp(ev) {
    if (ev.key === 'Escape') { hideButtons(); return; }
    // Auswahl mit der Tastatur (Umschalt und Pfeiltasten).
    if (ev.shiftKey) setTimeout(() => check(null), 0);
  }

  /* Andere Unterseite: alte Markierungen weg, die der neuen Seite eintragen. */
  function checkUrl() {
    const now = pageKey(location.href);
    if (now === pageUrl) return;
    pageUrl = now;
    unwrap(null);
    applied.clear();
    hideButtons();
    restoreSoon();
  }

  function wireEvents() {
    document.addEventListener('mouseup', onPointerUp, true);
    document.addEventListener('keyup', onKeyUp, true);
    addEventListener('scroll', hideButtons, true);
    addEventListener('resize', hideButtons, true);

    try {
      chrome.runtime.onMessage.addListener((msg) => {
        // Löschung im Popup: Seite sofort nachziehen.
        if (msg && msg.type === 'tb:hl:changed') {
          unwrap(null);
          applied.clear();
          hideButtons();
          restore();
        }
      });
    } catch (e) { /* ohne Erweiterungskontext eben nicht */ }

    // Einseitenanwendungen wechseln die Adresse ohne Neuladen der Seite.
    addEventListener('hashchange', checkUrl);
    addEventListener('popstate', checkUrl);
    setInterval(checkUrl, 1000);
  }

  function start() {
    buildUi();
    wireEvents();
    restoreSoon();
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
