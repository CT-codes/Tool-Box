/* Tool-Box - Werkzeug "Tab-Rad"
 * Ein kleines Panel auf der Seite: Mausrad über dem Panel wechselt den Tab, Rad
 * runter nach rechts, Rad hoch nach links. Neben dem Panel scrollt das Mausrad
 * die Seite wie immer.
 *
 * Damit man in einem Zug durch mehrere Tabs drehen kann, muss das Panel nach dem
 * Wechsel im neuen Tab schon unter dem Mauszeiger stehen. Deshalb gelten "offen"
 * und die Position nicht je Tab, sondern für alle Tabs gemeinsam
 * (chrome.storage.local). Welcher Tab drankommt, entscheidet der Hintergrunddienst.
 */
(() => {
  'use strict';

  if (window.__TOOLBOX_TABRAD__) return;
  window.__TOOLBOX_TABRAD__ = true;

  const OPEN_KEY = 'toolbox.tabrad.open';
  const POS_KEY = 'toolbox.tabrad.pos';
  const WIDTH = 188;        // Breite des Panels in Pixeln
  const TOUCH_STEP = 100;   // so viel Weg in Pixeln ergibt am Touchpad einen Tab
  const TOUCH_RESET = 300;  // nach so vielen ms ohne Bewegung fängt die Zählung neu an
  const NOTCH = 120;        // eine Raste am Mausrad, wie der Browser sie im alten wheelDelta meldet
  const FLASH_MS = 1200;    // so lange steht "Erster Tab" / "Letzter Tab" da

  let host = null;
  let ui = {};
  let pos = null;           // { left, top } oder null für die Vorgabe oben in der Mitte
  let acc = 0;              // aufgelaufener Touchpad-Weg
  let accTimer = 0;
  let pending = 0;          // Schritte, die noch an den Dienst gehen
  let busy = false;         // eine Nachricht ist unterwegs
  let flashTimer = 0;
  let dragging = null;
  let guard = null;         // wacht darüber, dass die Seite das Panel nicht entfernt
  let rescues = [];         // Zeitpunkte des Wiedereinsetzens, gegen ein Hin und Her

  /* ------------------------------------------------------- Dienst fragen */

  function ask(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          void chrome.runtime.lastError;
          resolve(res || null);
        });
      } catch (e) {
        resolve(null);      // Erweiterung neu geladen: dieser Tab hat keinen Draht mehr
      }
    });
  }

  async function refresh() {
    if (!host || document.hidden) return;
    paint(await ask({ type: 'tb:tr:where' }));
  }

  // Schritte sammeln und immer nur eine Nachricht gleichzeitig schicken. Was
  // beim schnellen Drehen in der Zwischenzeit auflief, geht danach in einem Rutsch.
  async function send(n) {
    pending += n;
    if (busy) return;
    busy = true;
    while (pending) {
      const delta = pending;
      pending = 0;
      const res = await ask({ type: 'tb:tr:step', delta });
      if (res && res.ok && !res.moved && res.edge) flash(delta > 0 ? 'Letzter Tab' : 'Erster Tab');
    }
    busy = false;
    // Hat sich nichts bewegt, bleibt dieser Tab vorn und zeigt seinen Stand.
    refresh();
  }

  /* ---------------------------------------------------------- Mausrad */

  function onWheel(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    if (document.hidden) return;

    const vertical = Math.abs(ev.deltaY) >= Math.abs(ev.deltaX);
    const d = vertical ? ev.deltaY : ev.deltaX;
    if (!d) return;
    const raw = vertical ? ev.wheelDeltaY : ev.wheelDeltaX;

    // Mausrad mit Rasten: jede Raste ein Tab, gleich wie groß der Weg je Raste
    // eingestellt ist. Touchpad und freilaufende Räder liefern viele kleine
    // Schritte, die werden zusammengezählt.
    if (ev.deltaMode !== 0 || (raw && raw % NOTCH === 0)) {
      send(d > 0 ? 1 : -1);
      return;
    }
    acc += d;
    clearTimeout(accTimer);
    accTimer = setTimeout(() => { acc = 0; }, TOUCH_RESET);
    const n = Math.trunc(acc / TOUCH_STEP);
    if (n) {
      acc -= n * TOUCH_STEP;
      send(n);
    }
  }

  /* -------------------------------------------------------------- UI */

  const CSS_TEXT = [
    ':host { all: initial; }',
    '* { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }',
    '.tb-rad { position: fixed; width: ' + WIDTH + 'px; background: #1b2130; color: #e7ecf5;',
    '  border: 1px solid #33405c; border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,.4);',
    '  font-size: 13px; pointer-events: auto; user-select: none; overflow: hidden; }',
    '.tb-head { display: flex; align-items: center; gap: 6px; padding: 5px 6px 5px 10px; background: #232c40; cursor: move; }',
    '.tb-title { flex: 1; font-size: 11.5px; font-weight: 600; color: #cfdaee; }',
    '.tb-head button { background: transparent; border: 0; color: #9fb0d0; font-size: 13px; line-height: 1;',
    '  cursor: pointer; padding: 2px 5px; border-radius: 5px; }',
    '.tb-head button:hover { background: #35415c; color: #fff; }',
    '.tb-body { display: flex; align-items: center; gap: 6px; padding: 9px 8px; cursor: ns-resize; }',
    '.tb-mid { flex: 1; text-align: center; min-width: 0; }',
    '.tb-pos { font-size: 17px; font-weight: 600; line-height: 1.2; color: #fff; }',
    '.tb-sub { font-size: 10px; line-height: 1.3; color: #8b9ab8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
    '.tb-sub.flash { color: #ffd479; }',
    '.tb-arrow { flex: 0 0 auto; width: 28px; height: 34px; padding: 0; font-size: 17px; line-height: 1;',
    '  color: #cbd6ea; background: #232c40; border: 1px solid #33405c; border-radius: 8px; cursor: pointer; }',
    '.tb-arrow:hover:not(:disabled) { background: #2f6bdd; border-color: #2f6bdd; color: #fff; }',
    '.tb-arrow:disabled { opacity: .35; cursor: default; }',
  ].join('\n');

  function h(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }

  function buildUi() {
    host = document.createElement('div');
    host.id = '__toolbox_tabrad__';
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483646;pointer-events:none;';
    const root = host.attachShadow({ mode: 'open' });
    root.appendChild(h('style', null, CSS_TEXT));

    const close = h('button', null, '✕');
    close.title = 'Schließen (in allen Tabs)';
    close.addEventListener('click', () => {
      try { chrome.storage.local.set({ [OPEN_KEY]: false }); } catch (e) { removeUi(); }
    });
    const head = h('div', 'tb-head');
    head.appendChild(h('span', 'tb-title', 'Tab-Rad'));
    head.appendChild(close);

    const prev = h('button', 'tb-arrow', '‹');
    prev.title = 'Tab links davon';
    prev.addEventListener('click', () => send(-1));
    const next = h('button', 'tb-arrow', '›');
    next.title = 'Tab rechts davon';
    next.addEventListener('click', () => send(1));

    const posEl = h('div', 'tb-pos', '…');
    const sub = h('div', 'tb-sub', 'Mausrad drehen');
    const mid = h('div', 'tb-mid');
    mid.appendChild(posEl);
    mid.appendChild(sub);

    const body = h('div', 'tb-body');
    body.appendChild(prev);
    body.appendChild(mid);
    body.appendChild(next);

    const panel = h('div', 'tb-rad');
    panel.appendChild(head);
    panel.appendChild(body);
    root.appendChild(panel);

    panel.addEventListener('wheel', onWheel, { passive: false });
    // Klicks und Ziehen auf dem Panel gehören nicht der Seite.
    panel.addEventListener('mousedown', (ev) => ev.stopPropagation());
    panel.addEventListener('click', (ev) => ev.stopPropagation());
    panel.addEventListener('contextmenu', (ev) => ev.stopPropagation());
    head.addEventListener('pointerdown', dragStart);

    ui = { panel, head, prev, next, posEl, sub };
    attach();
    watch();
    place();
    addEventListener('resize', place);
    document.addEventListener('visibilitychange', onVisible);
    refresh();
  }

  // Neben den <body>, nicht hinein: Web-Apps, die ihre Oberfläche direkt in den
  // <body> einhängen (etwa Tuta mit Mithril), leeren ihn beim ersten Aufbau
  // vollständig - ein Panel darin wäre danach weg.
  function attach() {
    if (host && !host.isConnected) (document.documentElement || document.body).appendChild(host);
  }

  // Entfernt eine Seite das Panel trotzdem (ersetzt etwa <html> oder <body>
  // ganz), wird es wieder eingesetzt. Kämpft die Seite dagegen an, gibt das
  // Panel nach 20 Versuchen in 10 Sekunden auf, statt die Seite zu blockieren.
  function watch() {
    if (guard) return;
    guard = new MutationObserver(() => {
      if (!host || host.isConnected) return;
      const now = Date.now();
      rescues = rescues.filter((t) => now - t < 10000);
      if (rescues.length >= 20) return;
      rescues.push(now);
      attach();
      if (document.documentElement) guard.observe(document.documentElement, { childList: true });
    });
    guard.observe(document, { childList: true });
    if (document.documentElement) guard.observe(document.documentElement, { childList: true });
  }

  function removeUi() {
    if (guard) { guard.disconnect(); guard = null; }
    if (host && host.parentNode) host.parentNode.removeChild(host);
    removeEventListener('resize', place);
    document.removeEventListener('visibilitychange', onVisible);
    host = null;
    ui = {};
    dragging = null;
  }

  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

  // Vorgabe oben in der Mitte: dort liegt es nah an der Tab-Leiste und nicht auf
  // dem Panel des Web-Klickers (oben rechts) oder dem Scroller (unten rechts).
  // Grenzen aus der sichtbaren Fläche ohne Scrollbalken und der echten Größe des
  // Panels: es soll nie über den Fensterrand hinausragen.
  function limits() {
    const de = document.documentElement;
    const w = (de && de.clientWidth) || innerWidth;
    const hgt = (de && de.clientHeight) || innerHeight;
    return {
      maxL: Math.max(0, w - (ui.panel.offsetWidth || WIDTH)),
      maxT: Math.max(0, hgt - (ui.panel.offsetHeight || 80))
    };
  }

  function place() {
    if (!ui.panel) return;
    const { maxL, maxT } = limits();
    const left = pos ? clamp(pos.left, 0, maxL) : Math.round(maxL / 2);
    const top = pos ? clamp(pos.top, 0, maxT) : 12;
    ui.panel.style.left = left + 'px';
    ui.panel.style.top = top + 'px';
  }

  // Ein Tab im Hintergrund erfährt eine Größenänderung des Fensters nicht immer
  // sofort - beim Sichtbarwerden darum Lage und Zahlen neu prüfen.
  function onVisible() {
    if (document.hidden) return;
    place();
    refresh();
  }

  function paint(s) {
    if (!ui.panel || !s || !s.ok) return;
    ui.posEl.textContent = s.pos + ' / ' + s.total;
    ui.prev.disabled = !s.prev;
    ui.next.disabled = !s.next;
  }

  function flash(text) {
    if (!ui.sub) return;
    ui.sub.textContent = text;
    ui.sub.classList.add('flash');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      if (!ui.sub) return;
      ui.sub.textContent = 'Mausrad drehen';
      ui.sub.classList.remove('flash');
    }, FLASH_MS);
  }

  /* ----------------------------------------------------------- Ziehen */

  function dragStart(ev) {
    if (ev.button !== 0 || ev.target.nodeName === 'BUTTON') return;
    const r = ui.panel.getBoundingClientRect();
    dragging = { id: ev.pointerId, dx: ev.clientX - r.left, dy: ev.clientY - r.top };
    ui.head.setPointerCapture(ev.pointerId);
    ui.head.addEventListener('pointermove', dragMove);
    ui.head.addEventListener('pointerup', dragEnd);
    ui.head.addEventListener('pointercancel', dragEnd);
    ev.preventDefault();
  }

  function dragMove(ev) {
    if (!dragging || ev.pointerId !== dragging.id) return;
    const { maxL, maxT } = limits();
    pos = {
      left: clamp(Math.round(ev.clientX - dragging.dx), 0, maxL),
      top: clamp(Math.round(ev.clientY - dragging.dy), 0, maxT)
    };
    place();
  }

  function dragEnd(ev) {
    if (!dragging || ev.pointerId !== dragging.id) return;
    dragging = null;
    ui.head.removeEventListener('pointermove', dragMove);
    ui.head.removeEventListener('pointerup', dragEnd);
    ui.head.removeEventListener('pointercancel', dragEnd);
    // Gemeinsam merken: alle anderen Tabs rücken ihr Panel an dieselbe Stelle.
    if (pos) {
      try { chrome.storage.local.set({ [POS_KEY]: pos }); } catch (e) { /* Kontext weg */ }
    }
  }

  /* ---------------------------------------------------------- Betrieb */

  function setOpen(on) {
    if (on && !host) buildUi();
    else if (!on && host) removeUi();
  }

  try {
    chrome.storage.local.get([OPEN_KEY, POS_KEY]).then((data) => {
      pos = (data && data[POS_KEY]) || null;
      setOpen(!!(data && data[OPEN_KEY] === true));
    }).catch(() => {});

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[POS_KEY] && !dragging) {
        pos = changes[POS_KEY].newValue || null;
        place();
      }
      if (changes[OPEN_KEY]) setOpen(changes[OPEN_KEY].newValue === true);
    });

    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'tb:tr:changed') refresh();
    });
  } catch (e) {
    /* Ohne Erweiterungskontext gibt es nichts zu wechseln. */
  }
})();
