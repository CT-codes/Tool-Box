/* Tool-Box - Werkzeug "Web-Klicker"
 * Bedienpanel direkt auf der Seite (Shadow DOM), zwei Betriebsarten:
 *   1. Einzelpunkt: n-mal auf dieselbe Stelle klicken (Vorgabe 100).
 *   2. Abfolge:     Klicks aufzeichnen, benennen, speichern und abspielen.
 * Laufende Aufträge überleben einen Seitenwechsel (Zustand liegt in chrome.storage.local).
 */
(() => {
  'use strict';

  if (window.__TOOLBOX_WEBKLICKER__) {
    window.__TOOLBOX_WEBKLICKER__.toggle();
    return;
  }

  const VERSION = '1.6.0';
  const SEQ_KEY = 'toolbox.webklicker.sequences';
  const POINT_KEY = 'toolbox.webklicker.point';   // Anzahl und Pause, tab-übergreifend
  const MAX_STEP_DELAY = 15000;

  let TAB_KEY = null;
  let host = null;
  let root = null;
  let panel = null;
  let ui = {};
  let abort = false;
  let lastRecTime = 0;
  let saveTimer = null;

  const state = {
    open: false,
    mode: 'point',
    target: null,       // { selector, rx, ry, pageX, pageY, label }
    count: 100,
    interval: 100,
    repeat: 1,
    gap: 500,
    useRecorded: true,
    steps: [],
    recording: false,
    run: null,          // { kind, active, ... }
    pos: null,          // { left, top }
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const num = (v, fallback) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
  };

  /* ---------------------------------------------------------------- Speicher */

  async function storageGet(keys) {
    try { return await chrome.storage.local.get(keys); } catch (e) { return {}; }
  }
  async function storageSet(obj) {
    try { await chrome.storage.local.set(obj); } catch (e) { /* Kontext weg */ }
  }

  function persist(immediate) {
    if (!TAB_KEY) return;
    const write = () => {
      saveTimer = null;
      storageSet({
        [TAB_KEY]: {
          open: state.open,
          mode: state.mode,
          target: state.target,
          count: state.count,
          interval: state.interval,
          repeat: state.repeat,
          gap: state.gap,
          useRecorded: state.useRecorded,
          steps: state.steps,
          recording: state.recording,
          run: state.run,
          pos: state.pos,
          ts: Date.now(),
        },
      });
    };
    if (immediate) {
      if (saveTimer) clearTimeout(saveTimer);
      write();
    } else if (!saveTimer) {
      saveTimer = setTimeout(write, 250);
    }
  }

  async function loadSequences() {
    const data = await storageGet(SEQ_KEY);
    return (data && data[SEQ_KEY]) || {};
  }
  async function saveSequences(seqs) {
    await storageSet({ [SEQ_KEY]: seqs });
  }

  function savePointPrefs() {
    storageSet({ [POINT_KEY]: { count: state.count, interval: state.interval } });
  }

  /* --------------------------------------------------- Element -> Selektor */

  function esc(v) {
    return window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/([^\w-])/g, '\\$1');
  }

  function unique(sel) {
    try { return document.querySelectorAll(sel).length === 1; } catch (e) { return false; }
  }

  function cssPath(el) {
    if (!(el instanceof Element)) return null;
    if (el.id && unique('#' + esc(el.id))) return '#' + esc(el.id);

    const parts = [];
    let node = el;
    let guard = 0;
    while (node && node.nodeType === 1 && guard++ < 10) {
      if (node.id && unique('#' + esc(node.id))) {
        parts.unshift('#' + esc(node.id));
        break;
      }
      let part = node.nodeName.toLowerCase();
      const attrName = ['data-testid', 'data-test', 'data-qa', 'name', 'aria-label']
        .find((a) => node.getAttribute && node.getAttribute(a));
      if (attrName) {
        part += '[' + attrName + '=' + JSON.stringify(node.getAttribute(attrName)) + ']';
      }
      const parent = node.parentElement;
      if (parent) {
        const sameTag = Array.prototype.filter.call(parent.children, (c) => c.nodeName === node.nodeName);
        if (sameTag.length > 1) part += ':nth-of-type(' + (sameTag.indexOf(node) + 1) + ')';
      }
      parts.unshift(part);
      const candidate = parts.join(' > ');
      if (unique(candidate)) return candidate;
      node = parent;
    }
    return parts.join(' > ');
  }

  function describe(el) {
    if (!(el instanceof Element)) return 'Element';
    const tag = el.nodeName.toLowerCase();
    let text = (el.getAttribute('aria-label') || el.innerText || el.value || el.title || '');
    text = String(text).replace(/\s+/g, ' ').trim().slice(0, 34);
    return text ? tag + ' - "' + text + '"' : tag;
  }

  function makeTarget(el, clientX, clientY) {
    const r = el.getBoundingClientRect();
    return {
      selector: cssPath(el),
      rx: r.width ? clamp((clientX - r.left) / r.width, 0, 1) : 0.5,
      ry: r.height ? clamp((clientY - r.top) / r.height, 0, 1) : 0.5,
      pageX: Math.round(clientX + window.scrollX),
      pageY: Math.round(clientY + window.scrollY),
      label: describe(el),
    };
  }

  /* ------------------------------------------------------------ Klick-Logik */

  function elementAt(x, y) {
    const prev = panel ? panel.style.pointerEvents : null;
    if (panel) panel.style.pointerEvents = 'none';
    const el = document.elementFromPoint(x, y);
    if (panel) panel.style.pointerEvents = prev || '';
    return el && el !== host ? el : null;
  }

  function resolveTarget(t) {
    let el = null;
    if (t.selector) {
      try { el = document.querySelector(t.selector); } catch (e) { el = null; }
    }
    if (el) {
      let r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) {
        try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) { /* egal */ }
        r = el.getBoundingClientRect();
      }
      if (r.width || r.height) {
        return {
          el,
          x: r.left + (t.rx == null ? 0.5 : t.rx) * r.width,
          y: r.top + (t.ry == null ? 0.5 : t.ry) * r.height,
        };
      }
    }
    // Rückfall: gespeicherte Seitenkoordinaten
    let cx = t.pageX - window.scrollX;
    let cy = t.pageY - window.scrollY;
    if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) {
      window.scrollTo({
        left: Math.max(0, t.pageX - window.innerWidth / 2),
        top: Math.max(0, t.pageY - window.innerHeight / 2),
      });
      cx = t.pageX - window.scrollX;
      cy = t.pageY - window.scrollY;
    }
    const under = elementAt(cx, cy);
    return under ? { el: under, x: cx, y: cy } : null;
  }

  function dispatchClick(el, x, y) {
    const top = elementAt(x, y);
    const target = top && (top === el || el.contains(top) || top.contains(el)) ? top : el;
    const base = {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: x, clientY: y, screenX: x, screenY: y,
      button: 0, detail: 1,
    };
    const ptr = window.PointerEvent
      ? (type, opts) => new PointerEvent(type, Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, opts))
      : (type, opts) => new MouseEvent(type, opts);

    target.dispatchEvent(ptr('pointerover', Object.assign({}, base)));
    target.dispatchEvent(new MouseEvent('mouseover', Object.assign({}, base)));
    target.dispatchEvent(new MouseEvent('mousemove', Object.assign({}, base)));
    target.dispatchEvent(ptr('pointerdown', Object.assign({}, base, { buttons: 1 })));
    target.dispatchEvent(new MouseEvent('mousedown', Object.assign({}, base, { buttons: 1 })));
    if (typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (e) { /* egal */ }
    }
    target.dispatchEvent(ptr('pointerup', Object.assign({}, base)));
    target.dispatchEvent(new MouseEvent('mouseup', Object.assign({}, base)));
    target.dispatchEvent(new MouseEvent('click', Object.assign({}, base)));
    return target;
  }

  /* --------------------------------------------------------- Punkt wählen */

  let pickOverlay = null;

  function startPicking() {
    if (pickOverlay || !root) return;
    pickOverlay = document.createElement('div');
    pickOverlay.className = 'tb-pick';
    const hint = document.createElement('div');
    hint.className = 'tb-pick-hint';
    hint.textContent = 'Stelle anklicken - Esc bricht ab';
    pickOverlay.appendChild(hint);
    root.appendChild(pickOverlay);
    setStatus('Stelle auf der Seite anklicken ...');

    const onClick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const x = e.clientX;
      const y = e.clientY;
      stopPicking();
      const el = elementAt(x, y);
      if (!el) { setStatus('Dort liegt kein Element.'); return; }
      state.target = makeTarget(el, x, y);
      persist(true);
      renderTarget();
      setStatus('Stelle gemerkt.');
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); stopPicking(); setStatus('Abgebrochen.'); }
    };
    pickOverlay._onClick = onClick;
    pickOverlay._onKey = onKey;
    pickOverlay.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKey, true);
  }

  function stopPicking() {
    if (!pickOverlay) return;
    pickOverlay.removeEventListener('click', pickOverlay._onClick, true);
    window.removeEventListener('keydown', pickOverlay._onKey, true);
    pickOverlay.remove();
    pickOverlay = null;
  }

  /* ------------------------------------------------------------- Aufnahme */

  function onRecordClick(e) {
    if (!state.recording || !e.isTrusted) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (host && path.indexOf(host) !== -1) return;   // eigenes Panel nicht aufzeichnen
    const el = path[0] instanceof Element ? path[0] : e.target;
    if (!(el instanceof Element)) return;

    const now = Date.now();
    if (state.steps.length && lastRecTime) {
      const prev = state.steps[state.steps.length - 1];
      prev.delay = clamp(now - lastRecTime, 50, MAX_STEP_DELAY);
    }
    lastRecTime = now;

    const step = makeTarget(el, e.clientX, e.clientY);
    step.delay = state.gap;
    state.steps.push(step);
    persist(true);
    renderSteps();
    setStatus('Aufgezeichnet: ' + state.steps.length + ' Schritt(e).');
  }

  function setRecording(on) {
    state.recording = on;
    lastRecTime = on ? Date.now() : 0;
    persist(true);
    renderSequenceState();
    setStatus(on ? 'Aufnahme läuft - klicke die Abfolge auf der Seite.' : 'Aufnahme beendet.');
  }

  /* ------------------------------------------------------------ Aufträge */

  function finishRun(msg) {
    state.run = null;
    abort = false;
    persist(true);
    renderRunState();
    if (msg) setStatus(msg);
  }

  async function runPoint(resume) {
    if (!state.target) { setStatus('Erst eine Stelle wählen.'); return; }
    if (!resume && state.run && state.run.active) return;
    abort = false;
    let done = resume ? (resume.done || 0) : 0;
    const total = resume ? resume.count : state.count;
    const interval = resume ? resume.interval : state.interval;
    state.run = { kind: 'point', active: true, done, count: total, interval };
    renderRunState();

    while (done < total) {
      if (abort) { finishRun('Gestoppt bei ' + done + ' von ' + total + '.'); return; }
      const res = resolveTarget(state.target);
      if (!res) { finishRun('Ziel nicht gefunden (Klick ' + (done + 1) + ').'); return; }
      dispatchClick(res.el, res.x, res.y);
      done += 1;
      state.run.done = done;
      persist(done % 5 === 0 || done === total);
      setStatus('Klick ' + done + ' / ' + total);
      if (done < total) await sleep(clamp(interval, 0, 60000));
    }
    finishRun('Fertig: ' + total + ' Klicks.');
  }

  async function runSequence(resume) {
    if (!state.steps.length) { setStatus('Keine Schritte vorhanden.'); return; }
    if (!resume && state.run && state.run.active) return;
    abort = false;
    const repeat = resume ? resume.repeat : Math.max(1, state.repeat);
    const gap = resume ? resume.gap : state.gap;
    const useRecorded = resume ? resume.useRecorded : state.useRecorded;
    let rep = resume ? (resume.rep || 0) : 0;
    let idx = resume ? (resume.idx || 0) : 0;

    state.run = { kind: 'seq', active: true, rep, idx, repeat, gap, useRecorded };
    renderRunState();

    while (rep < repeat) {
      if (abort) { finishRun('Gestoppt bei Durchlauf ' + (rep + 1) + ', Schritt ' + (idx + 1) + '.'); return; }
      const step = state.steps[idx];
      const res = resolveTarget(step);
      if (!res) { finishRun('Schritt ' + (idx + 1) + ' nicht gefunden: ' + (step.label || step.selector)); return; }
      setStatus('Durchlauf ' + (rep + 1) + '/' + repeat + ' - Schritt ' + (idx + 1) + '/' + state.steps.length);
      dispatchClick(res.el, res.x, res.y);

      // Fortschritt sofort sichern - der Klick kann die Seite wechseln.
      idx += 1;
      if (idx >= state.steps.length) { idx = 0; rep += 1; }
      state.run = { kind: 'seq', active: rep < repeat, rep, idx, repeat, gap, useRecorded };
      persist(true);
      if (rep >= repeat) { finishRun('Abfolge fertig (' + repeat + 'x).'); return; }

      const wait = useRecorded
        ? clamp(step.delay == null ? gap : step.delay, 0, MAX_STEP_DELAY)
        : clamp(gap, 0, 60000);
      await sleep(wait);
    }
    finishRun('Abfolge fertig.');
  }

  function stopAll() {
    abort = true;
    if (state.run) state.run.active = false;
    persist(true);
    renderRunState();
    setStatus('Gestoppt.');
  }

  /* ------------------------------------------------------------------ UI */

  const CSS_TEXT = [
    ':host { all: initial; }',
    '* { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }',
    '.tb-panel { position: fixed; width: 320px; max-height: 86vh; display: flex; flex-direction: column;',
    '  overflow: hidden; background: #1b2130; color: #e7ecf5; border: 1px solid #33405c;',
    '  border-radius: 12px; box-shadow: 0 18px 48px rgba(0,0,0,.45); font-size: 13px; pointer-events: auto; }',
    '.tb-head { display: flex; align-items: center; gap: 8px; padding: 9px 10px; background: #232c40; cursor: move; user-select: none; }',
    '.tb-title { font-weight: 600; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
    '.tb-ver { font-size: 10px; color: #8b9ab8; }',
    '.tb-head button { background: transparent; border: 0; color: #9fb0d0; font-size: 15px; line-height: 1; cursor: pointer; padding: 2px 5px; border-radius: 5px; }',
    '.tb-head button:hover { background: #35415c; color: #fff; }',
    '.tb-tabs { display: flex; border-bottom: 1px solid #2b3550; }',
    '.tb-tabs button { flex: 1; background: #1b2130; border: 0; border-bottom: 2px solid transparent; color: #9fb0d0; padding: 8px 4px; cursor: pointer; font-size: 12.5px; }',
    '.tb-tabs button.on { color: #fff; border-bottom-color: #4c8dff; background: #202839; }',
    '.tb-body { padding: 10px; overflow-y: auto; }',
    '.tb-body section { display: flex; flex-direction: column; gap: 9px; }',
    '.tb-body section[hidden] { display: none; }',
    '.tb-row { display: flex; gap: 7px; align-items: center; flex-wrap: wrap; }',
    '.tb-row > * { min-width: 0; }',
    '.tb-lab { font-size: 11px; color: #93a3c2; display: block; margin-bottom: 3px; }',
    'input[type=number], input[type=text], select { width: 100%; background: #131826; color: #e7ecf5;',
    '  border: 1px solid #35415c; border-radius: 6px; padding: 5px 7px; font-size: 12.5px; }',
    'input:focus, select:focus { outline: none; border-color: #4c8dff; }',
    '.tb-btn { background: #2b3650; color: #e7ecf5; border: 1px solid #3d4a68; border-radius: 7px;',
    '  flex: 0 0 auto; padding: 7px 10px; cursor: pointer; font-size: 12.5px; white-space: nowrap; }',
    '.tb-btn:hover { background: #364566; }',
    '.tb-row.split .tb-btn { flex: 1 1 0; }',
    '.tb-row input[type=text] { flex: 1 1 110px; width: auto; }',
    '.tb-row select { flex: 1 1 100%; }',
    '.tb-btn.pri { background: #2f6bdd; border-color: #2f6bdd; color: #fff; font-weight: 600; }',
    '.tb-btn.pri:hover { background: #3b79ee; }',
    '.tb-btn.dan { background: #7e2c34; border-color: #9c3843; color: #ffe3e5; }',
    '.tb-btn.dan:hover { background: #96343d; }',
    '.tb-btn.rec { background: #8b2f2f; border-color: #a83a3a; color: #ffe6e6; }',
    '.tb-btn[disabled] { opacity: .45; cursor: not-allowed; }',
    '.tb-card { background: #161c2a; border: 1px solid #2b3550; border-radius: 8px; padding: 7px 8px;',
    '  font-size: 11.5px; color: #b9c6de; word-break: break-all; }',
    '.tb-steps { max-height: 170px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }',
    '.tb-step { display: flex; gap: 5px; align-items: center; background: #161c2a; border: 1px solid #2b3550; border-radius: 6px; padding: 4px 5px; }',
    '.tb-step .n { color: #6f80a3; font-size: 10.5px; width: 17px; text-align: right; flex: none; }',
    '.tb-step .l { flex: 1; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '.tb-step input { width: 62px; flex: none; padding: 2px 4px; font-size: 11px; }',
    '.tb-step .x { background: transparent; border: 0; color: #93a3c2; cursor: pointer; font-size: 13px; padding: 0 3px; }',
    '.tb-step .x:hover { color: #ff8b8b; }',
    '.tb-status { padding: 7px 10px; background: #151a27; border-top: 1px solid #2b3550; font-size: 11.5px; color: #9fb0d0; min-height: 30px; }',
    '.tb-status.busy { color: #ffd479; }',
    '.tb-hint { font-size: 10.5px; color: #7b8aa8; line-height: 1.45; }',
    '.tb-pick { position: fixed; inset: 0; cursor: crosshair; background: rgba(47,107,221,.07); pointer-events: auto; }',
    '.tb-pick-hint { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); background: #1b2130; color: #fff;',
    '  border: 1px solid #4c8dff; border-radius: 20px; padding: 6px 14px; font-size: 12px; box-shadow: 0 6px 18px rgba(0,0,0,.4); }',
    '.tb-panel.min .tb-body, .tb-panel.min .tb-tabs, .tb-panel.min .tb-status { display: none; }',
    '.tb-flag { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: #4c8dff; margin-right: 5px; }',
    '.tb-flag.rec { background: #ff5f5f; }',
    '.tb-chk { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: #b9c6de; }',
    '.tb-chk input { width: auto; }',
  ].join('\n');

  function h(tag, attrs, kids) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (k === 'class') el.className = attrs[k];
        else if (k === 'text') el.textContent = attrs[k];
        else if (k === 'style') el.style.cssText = attrs[k];
        else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), attrs[k]);
        else el.setAttribute(k, attrs[k]);
      });
    }
    (kids || []).forEach((k) => el.appendChild(k));
    return el;
  }

  function buildUi() {
    host = document.createElement('div');
    host.id = '__toolbox_webklicker__';
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    root = host.attachShadow({ mode: 'open' });
    root.appendChild(h('style', { text: CSS_TEXT }));

    /* Kopfzeile */
    const title = h('span', { class: 'tb-title', text: 'Tool-Box - Web-Klicker' });
    const btnMin = h('button', { title: 'Einklappen', text: '–', onclick: () => panel.classList.toggle('min') });
    const btnClose = h('button', { title: 'Schließen', text: '✕', onclick: () => setOpen(false) });
    const head = h('div', { class: 'tb-head' }, [title, h('span', { class: 'tb-ver', text: 'v' + VERSION }), btnMin, btnClose]);

    /* Reiter */
    const tabPoint = h('button', { class: 'on', text: 'Einzelpunkt', onclick: () => setMode('point') });
    const tabSeq = h('button', { text: 'Abfolge', onclick: () => setMode('sequence') });
    const tabs = h('div', { class: 'tb-tabs' }, [tabPoint, tabSeq]);

    /* Betriebsart 1: Einzelpunkt */
    const targetCard = h('div', { class: 'tb-card', text: 'Noch keine Stelle gewählt.' });
    const btnPick = h('button', { class: 'tb-btn', text: 'Stelle wählen', onclick: startPicking });
    const inpCount = h('input', { type: 'number', min: '1', max: '100000', value: String(state.count) });
    const inpInterval = h('input', { type: 'number', min: '0', max: '60000', step: '10', value: String(state.interval) });
    inpCount.addEventListener('change', () => {
      state.count = clamp(num(inpCount.value, 100), 1, 100000);
      inpCount.value = state.count; persist(true); savePointPrefs();
    });
    inpInterval.addEventListener('change', () => {
      state.interval = clamp(num(inpInterval.value, 100), 0, 60000);
      inpInterval.value = state.interval; persist(true); savePointPrefs();
    });
    const btnStartPoint = h('button', { class: 'tb-btn pri', text: 'Start', onclick: () => runPoint(null) });
    const btnStopPoint = h('button', { class: 'tb-btn dan', text: 'Stopp', onclick: stopAll });

    const secPoint = h('section', {}, [
      h('div', { class: 'tb-row' }, [btnPick]),
      targetCard,
      h('div', { class: 'tb-row' }, [
        h('div', { style: 'flex:1' }, [h('label', { class: 'tb-lab', text: 'Anzahl Klicks' }), inpCount]),
        h('div', { style: 'flex:1' }, [h('label', { class: 'tb-lab', text: 'Pause (ms)' }), inpInterval]),
      ]),
      h('div', { class: 'tb-row split' }, [btnStartPoint, btnStopPoint]),
      h('div', { class: 'tb-hint', text: 'Die Stelle wird als Element gemerkt; nur wenn das Element fehlt, greifen die Koordinaten. Esc stoppt einen laufenden Auftrag.' }),
    ]);

    /* Betriebsart 2: Abfolge */
    const btnRec = h('button', { class: 'tb-btn rec', text: 'Aufnahme starten', onclick: () => setRecording(!state.recording) });
    const btnClear = h('button', { class: 'tb-btn', text: 'Leeren', onclick: () => {
      state.steps = []; persist(true); renderSteps(); setStatus('Schritte geleert.');
    } });
    const stepBox = h('div', { class: 'tb-steps' });

    const inpRepeat = h('input', { type: 'number', min: '1', max: '100000', value: String(state.repeat) });
    const inpGap = h('input', { type: 'number', min: '0', max: '60000', step: '50', value: String(state.gap) });
    inpRepeat.addEventListener('change', () => {
      state.repeat = clamp(num(inpRepeat.value, 1), 1, 100000);
      inpRepeat.value = state.repeat; persist(true);
    });
    inpGap.addEventListener('change', () => {
      state.gap = clamp(num(inpGap.value, 500), 0, 60000);
      inpGap.value = state.gap; persist(true);
    });

    const chkRecorded = h('input', { type: 'checkbox' });
    chkRecorded.checked = state.useRecorded;
    chkRecorded.addEventListener('change', () => { state.useRecorded = chkRecorded.checked; persist(true); });
    const chkWrap = h('label', { class: 'tb-chk' }, [chkRecorded, h('span', { text: 'Aufgezeichnete Pausen verwenden' })]);

    const btnPlay = h('button', { class: 'tb-btn pri', text: 'Abspielen', onclick: () => runSequence(null) });
    const btnStopSeq = h('button', { class: 'tb-btn dan', text: 'Stopp', onclick: stopAll });

    const inpName = h('input', { type: 'text', placeholder: 'Name der Abfolge' });
    const btnSave = h('button', { class: 'tb-btn', text: 'Speichern', onclick: () => saveCurrent(inpName) });
    const selSeq = h('select');
    const btnLoad = h('button', { class: 'tb-btn', text: 'Laden', onclick: () => loadSelected(selSeq, inpName) });
    const btnDel = h('button', { class: 'tb-btn dan', text: 'Löschen', onclick: () => deleteSelected(selSeq) });
    const btnExport = h('button', { class: 'tb-btn', text: 'Export', onclick: exportSequences });
    const btnImport = h('button', { class: 'tb-btn', text: 'Import', onclick: () => importSequences(selSeq) });

    const secSeq = h('section', { hidden: '' }, [
      h('div', { class: 'tb-row split' }, [btnRec, btnClear]),
      stepBox,
      h('div', { class: 'tb-row' }, [
        h('div', { style: 'flex:1' }, [h('label', { class: 'tb-lab', text: 'Durchläufe' }), inpRepeat]),
        h('div', { style: 'flex:1' }, [h('label', { class: 'tb-lab', text: 'Pause (ms)' }), inpGap]),
      ]),
      chkWrap,
      h('div', { class: 'tb-row split' }, [btnPlay, btnStopSeq]),
      h('div', { class: 'tb-row' }, [inpName, btnSave]),
      h('div', { class: 'tb-row' }, [selSeq]),
      h('div', { class: 'tb-row' }, [btnLoad, btnDel, btnExport, btnImport]),
      h('div', { class: 'tb-hint', text: 'Während der Aufnahme wirken die Klicks normal weiter. Ein Seitenwechsel unterbricht das Abspielen nicht.' }),
    ]);

    const body = h('div', { class: 'tb-body' }, [secPoint, secSeq]);
    const status = h('div', { class: 'tb-status', text: 'Bereit.' });

    panel = h('div', { class: 'tb-panel' }, [head, tabs, body, status]);
    root.appendChild(panel);
    (document.body || document.documentElement).appendChild(host);

    ui = {
      head, panel, title, tabPoint, tabSeq, secPoint, secSeq, targetCard,
      inpCount, inpInterval, btnStartPoint, btnRec, stepBox,
      inpRepeat, inpGap, chkRecorded, btnPlay, inpName, selSeq, status,
    };

    makeDraggable(head);
    placePanel();
    renderAll();
  }

  function makeDraggable(handle) {
    let dx = 0, dy = 0, dragging = false;
    handle.addEventListener('mousedown', (e) => {
      if (e.target.nodeName === 'BUTTON') return;
      dragging = true;
      const r = panel.getBoundingClientRect();
      dx = e.clientX - r.left;
      dy = e.clientY - r.top;
      e.preventDefault();
    });
    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const left = clamp(e.clientX - dx, 0, window.innerWidth - 80);
      const top = clamp(e.clientY - dy, 0, window.innerHeight - 40);
      state.pos = { left, top };
      panel.style.left = left + 'px';
      panel.style.top = top + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
    });
    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      persist(true);
    });
  }

  function placePanel() {
    if (state.pos) {
      panel.style.left = clamp(state.pos.left, 0, Math.max(0, window.innerWidth - 80)) + 'px';
      panel.style.top = clamp(state.pos.top, 0, Math.max(0, window.innerHeight - 40)) + 'px';
    } else {
      panel.style.right = '24px';
      panel.style.top = '24px';
    }
  }

  /* ------------------------------------------------------------- Rendern */

  function setStatus(text) {
    if (ui.status) ui.status.textContent = text;
  }

  function renderTarget() {
    if (!ui.targetCard) return;
    const t = state.target;
    ui.targetCard.textContent = t
      ? t.label + '  |  ' + (t.selector || ('x ' + t.pageX + ' / y ' + t.pageY))
      : 'Noch keine Stelle gewählt.';
  }

  function renderSteps() {
    if (!ui.stepBox) return;
    ui.stepBox.textContent = '';
    if (!state.steps.length) {
      ui.stepBox.appendChild(h('div', { class: 'tb-card', text: 'Noch keine Schritte aufgezeichnet.' }));
      return;
    }
    state.steps.forEach((step, i) => {
      const inp = h('input', {
        type: 'number', min: '0', max: String(MAX_STEP_DELAY), step: '50',
        value: String(step.delay == null ? state.gap : step.delay),
        title: 'Pause nach diesem Schritt (ms)',
      });
      inp.addEventListener('change', () => {
        step.delay = clamp(num(inp.value, state.gap), 0, MAX_STEP_DELAY);
        inp.value = step.delay;
        persist(true);
      });
      const del = h('button', {
        class: 'x', text: '✕', title: 'Schritt entfernen',
        onclick: () => { state.steps.splice(i, 1); persist(true); renderSteps(); },
      });
      ui.stepBox.appendChild(h('div', { class: 'tb-step' }, [
        h('span', { class: 'n', text: String(i + 1) }),
        h('span', { class: 'l', text: step.label || step.selector || 'Punkt', title: step.selector || '' }),
        inp, del,
      ]));
    });
  }

  function renderSequenceState() {
    if (!ui.btnRec) return;
    ui.btnRec.textContent = state.recording ? 'Aufnahme stoppen' : 'Aufnahme starten';
    ui.btnRec.classList.toggle('rec', !state.recording);
    ui.title.textContent = '';
    ui.title.appendChild(h('span', { class: 'tb-flag' + (state.recording ? ' rec' : '') }));
    ui.title.appendChild(document.createTextNode('Tool-Box - Web-Klicker'));
  }

  function renderRunState() {
    const busy = !!(state.run && state.run.active);
    if (ui.status) ui.status.classList.toggle('busy', busy);
    if (ui.btnStartPoint) ui.btnStartPoint.disabled = busy;
    if (ui.btnPlay) ui.btnPlay.disabled = busy;
  }

  async function renderSeqList(select, keepValue) {
    if (!select) return;
    const seqs = await loadSequences();
    const names = Object.keys(seqs).sort((a, b) => a.localeCompare(b));
    select.textContent = '';
    if (!names.length) {
      select.appendChild(h('option', { value: '', text: '- keine gespeicherten Abfolgen -' }));
      return;
    }
    names.forEach((n) => {
      const steps = seqs[n].steps || [];
      select.appendChild(h('option', { value: n, text: n + ' (' + steps.length + ')' }));
    });
    if (keepValue && names.indexOf(keepValue) !== -1) select.value = keepValue;
  }

  function setMode(mode) {
    state.mode = mode;
    ui.tabPoint.classList.toggle('on', mode === 'point');
    ui.tabSeq.classList.toggle('on', mode === 'sequence');
    if (mode === 'point') {
      ui.secPoint.removeAttribute('hidden');
      ui.secSeq.setAttribute('hidden', '');
    } else {
      ui.secSeq.removeAttribute('hidden');
      ui.secPoint.setAttribute('hidden', '');
    }
    persist(true);
  }

  function renderAll() {
    ui.inpCount.value = state.count;
    ui.inpInterval.value = state.interval;
    ui.inpRepeat.value = state.repeat;
    ui.inpGap.value = state.gap;
    ui.chkRecorded.checked = state.useRecorded;
    setMode(state.mode);
    renderTarget();
    renderSteps();
    renderSequenceState();
    renderRunState();
    renderSeqList(ui.selSeq);
  }

  /* ----------------------------------------------- Abfolgen verwalten */

  async function saveCurrent(inpName) {
    const name = (inpName.value || '').trim();
    if (!name) { setStatus('Bitte einen Namen eingeben.'); return; }
    if (!state.steps.length) { setStatus('Keine Schritte zum Speichern.'); return; }
    const seqs = await loadSequences();
    if (seqs[name] && !window.confirm('Abfolge "' + name + '" überschreiben?')) return;
    seqs[name] = {
      steps: JSON.parse(JSON.stringify(state.steps)),
      url: location.href,
      updated: new Date().toISOString(),
    };
    await saveSequences(seqs);
    await renderSeqList(ui.selSeq, name);
    setStatus('Gespeichert: "' + name + '" (' + state.steps.length + ' Schritte).');
  }

  async function loadSelected(select, inpName) {
    const name = select.value;
    if (!name) return;
    const seqs = await loadSequences();
    const entry = seqs[name];
    if (!entry) return;
    state.steps = JSON.parse(JSON.stringify(entry.steps || []));
    inpName.value = name;
    persist(true);
    renderSteps();
    setStatus('Geladen: "' + name + '" (' + state.steps.length + ' Schritte).');
  }

  async function deleteSelected(select) {
    const name = select.value;
    if (!name) return;
    if (!window.confirm('Abfolge "' + name + '" löschen?')) return;
    const seqs = await loadSequences();
    delete seqs[name];
    await saveSequences(seqs);
    await renderSeqList(select);
    setStatus('Gelöscht: "' + name + '".');
  }

  async function exportSequences() {
    const seqs = await loadSequences();
    const text = JSON.stringify({ toolbox: 'web-klicker', version: VERSION, sequences: seqs }, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Alle Abfolgen in die Zwischenablage kopiert.');
    } catch (e) {
      window.prompt('Kopieren mit Strg+C:', text);
    }
  }

  async function importSequences(select) {
    const text = window.prompt('JSON einfügen:');
    if (!text) return;
    let data;
    try { data = JSON.parse(text); } catch (e) { setStatus('Ungültiges JSON.'); return; }
    const incoming = data && data.sequences ? data.sequences : data;
    if (!incoming || typeof incoming !== 'object') { setStatus('Keine Abfolgen gefunden.'); return; }
    const seqs = await loadSequences();
    let n = 0;
    Object.keys(incoming).forEach((name) => {
      const entry = incoming[name];
      if (entry && Array.isArray(entry.steps)) { seqs[name] = entry; n += 1; }
    });
    await saveSequences(seqs);
    await renderSeqList(select);
    setStatus(n + ' Abfolge(n) importiert.');
  }

  /* ------------------------------------------------------- Sichtbarkeit */

  function setOpen(open) {
    state.open = open;
    if (open) {
      if (!host) buildUi();
      else if (!host.isConnected) (document.body || document.documentElement).appendChild(host);
      if (host) host.style.display = '';
    } else {
      stopPicking();
      if (host) host.style.display = 'none';
    }
    persist(true);
  }

  function toggle() { setOpen(!state.open); }

  /* -------------------------------------------------------------- Start */

  async function init() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'tb:getTabId' });
      if (res && res.tabId != null) TAB_KEY = 'toolbox.webklicker.tab.' + res.tabId;
    } catch (e) { /* Dienst antwortet nicht - weiter ohne Speicher */ }

    let saved = null;
    if (TAB_KEY) {
      const data = await storageGet(TAB_KEY);
      saved = data[TAB_KEY] || null;
    }
    if (saved && Date.now() - (saved.ts || 0) < 6 * 60 * 60 * 1000) {
      Object.assign(state, {
        open: !!saved.open,
        mode: saved.mode || 'point',
        target: saved.target || null,
        count: saved.count || 100,
        interval: saved.interval == null ? 100 : saved.interval,
        repeat: saved.repeat || 1,
        gap: saved.gap == null ? 500 : saved.gap,
        useRecorded: saved.useRecorded !== false,
        steps: Array.isArray(saved.steps) ? saved.steps : [],
        recording: !!saved.recording,
        run: saved.run || null,
        pos: saved.pos || null,
      });
    }

    // Zuletzt eingegebene Anzahl und Pause gelten in jedem Tab, auch nach Neustart.
    const prefs = (await storageGet(POINT_KEY))[POINT_KEY];
    if (prefs) {
      state.count = clamp(num(prefs.count, state.count), 1, 100000);
      state.interval = clamp(num(prefs.interval, state.interval), 0, 60000);
    }

    document.addEventListener('click', onRecordClick, true);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.run && state.run.active) stopAll();
    }, true);

    const resume = state.run && state.run.active ? state.run : null;
    if (state.open || resume) setOpen(true);
    if (state.recording) renderSequenceState();

    // Angefangenen Auftrag nach einem Seitenwechsel fortsetzen.
    if (resume) {
      setStatus('Seite neu geladen - Auftrag wird fortgesetzt ...');
      await sleep(900);
      if (resume.kind === 'point') runPoint(resume);
      else runSequence(resume);
    }
  }

  window.__TOOLBOX_WEBKLICKER__ = {
    version: VERSION,
    toggle,
    open: () => setOpen(true),
    close: () => setOpen(false),
    stop: stopAll,
  };

  init();
})();
