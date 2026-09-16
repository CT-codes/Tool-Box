/* Tool-Box - Werkzeug "Bild-Lupe"
 * Maus über ein Bild, Taste Z: das Bild erscheint groß über der Seite. Genommen wird
 * die größte Fassung, die die Seite schon mitliefert (Link auf die Bilddatei, srcset,
 * Lazy-Loading-Attribute), sonst das angezeigte Bild selbst. Im großen Bild zoomt das
 * Mausrad stufenlos weiter, Ziehen verschiebt den Ausschnitt.
 * Läuft dauerhaft auf allen Seiten und lässt sich im Popup abschalten.
 */
(() => {
  'use strict';

  if (window.__TOOLBOX_LUPE__) return;
  window.__TOOLBOX_LUPE__ = true;

  const ON_KEY = 'toolbox.lupe.enabled';
  const TASTE = 'z';       // Auslöser, solange die Maus über einem Bild steht
  const MAX_HOCH = 2;      // kleine Bilder höchstens so stark hochskalieren
  const RAND = 0.95;       // Anteil des Fensters, den das eingepasste Bild höchstens einnimmt
  const TIEFE = 12;        // so viele Schichten unter dem Mauszeiger werden durchsucht
  const MAX_ZOOM = 8;      // höchste Zoomstufe, gemessen an der Originalgröße
  const RAD_TEMPO = 0.002; // Zoom je Pixel Mausrad-Weg
  const TASTEN_STUFE = 1.25;
  const ZIEH_SCHWELLE = 4; // ab so vielen Pixeln Bewegung ist es Ziehen statt Klick

  // Attribute, in denen Seiten gern eine größere Fassung oder das nachgeladene Bild ablegen.
  const GROSS_ATTR = ['data-zoom-image', 'data-large_image', 'data-full', 'data-hi-res-src', 'data-original'];
  const LAZY_ATTR = ['data-src', 'data-lazy-src'];
  const BILD_ENDUNG = /\.(jpe?g|png|gif|webp|avif|bmp)$/i;

  let enabled = false;
  const maus = { x: -1, y: -1 };

  let host = null;         // Überlagerung, nur solange sie offen ist
  let flaeche = null;      // abgedunkelter Hintergrund, trägt das Bild
  let bild = null;         // angezeigtes Bild - immer ein fertig geladenes
  let zeile = null;
  let lauf = null;         // Kennung des laufenden Ladevorgangs
  let skala = 1;           // angezeigte Pixel je Bildpixel
  let px = 0;              // linke obere Ecke des Bildes im Fenster
  let py = 0;
  let eingepasst = true;   // folgt dem Fenster, solange nicht gezoomt wurde
  let zug = null;          // laufendes Ziehen { id, x, y, px, py, bewegt }
  let gezogen = false;     // letzter Druck auf das Bild war Ziehen, kein Klick

  /* ------------------------------------------------------ Bild finden */

  function absolut(url) {
    try { return new URL(url, document.baseURI).href; } catch (e) { return null; }
  }

  // Größten Kandidaten aus einem srcset holen ("a.jpg 400w, b.jpg 1600w" oder "a.jpg 1x, b.jpg 2x").
  // Kommas innerhalb einer Adresse (etwa "w_400,h_300") bleiben dabei heil.
  function groessterAusSrcset(srcset) {
    const re = /\s*([^\s,]\S*)(?:\s+([\d.]+)([wx]))?\s*(?:,|$)/g;
    let best = null;
    let bestWert = 0;
    let m;
    while ((m = re.exec(srcset)) && m[0]) {
      const wert = parseFloat(m[2]) || 1;
      if (wert > bestWert) { bestWert = wert; best = m[1]; }
    }
    return best ? absolut(best) : null;
  }

  // Hintergrundbild eines Elements, falls es genau eines hat.
  function hintergrund(el) {
    if (el === document.documentElement || el === document.body) return null;
    let bg = '';
    try { bg = getComputedStyle(el).backgroundImage; } catch (e) { return null; }
    const m = /^url\(["']?(.*?)["']?\)$/.exec(bg || '');
    return m && !/^data:image\/svg/i.test(m[1]) ? absolut(m[1]) : null;
  }

  // Unter dem Mauszeiger suchen - auch unter durchsichtigen Schichten, die darüberliegen.
  function zielUnterMaus() {
    if (maus.x < 0) return null;
    const els = document.elementsFromPoint(maus.x, maus.y).slice(0, TIEFE);
    for (const el of els) {
      if (el === host) continue;
      if (el.tagName === 'IMG' && (el.currentSrc || el.src)) return { img: el };
    }
    for (const el of els) {
      const url = hintergrund(el);
      if (url) return { urls: [url] };
    }
    return null;
  }

  // Alle Adressen des Bildes, die größte Fassung zuerst, das angezeigte Bild zuletzt.
  function kandidaten(img) {
    const liste = [];
    const dazu = (u) => { const a = u && absolut(u); if (a && !liste.includes(a)) liste.push(a); };

    // 1. Vorschaubild, das auf die Bilddatei selbst verlinkt
    const link = img.closest('a[href]');
    if (link) {
      try {
        const u = new URL(link.href);
        if (/^https?:$/.test(u.protocol) && BILD_ENDUNG.test(u.pathname)) dazu(u.href);
      } catch (e) { /* keine brauchbare Adresse */ }
    }

    // 2. Ausdrücklich größere Fassung
    for (const a of GROSS_ATTR) dazu(img.getAttribute(a));

    // 3. srcset am <img> oder an <source> im umgebenden <picture>
    const quellen = [img];
    if (img.parentElement && img.parentElement.tagName === 'PICTURE') {
      quellen.push(...img.parentElement.querySelectorAll('source'));
    }
    for (const q of quellen) {
      const s = q.getAttribute('srcset') || q.getAttribute('data-srcset');
      if (s) dazu(groessterAusSrcset(s));
    }

    // 4. Lazy-Loading-Attribute, zuletzt das geladene Bild
    for (const a of LAZY_ATTR) dazu(img.getAttribute(a));
    dazu(img.currentSrc || img.src);
    return liste;
  }

  /* ---------------------------------------------------------- Anzeige */

  const CSS_TEXT = [
    ':host { all: initial; }',
    '* { box-sizing: border-box; font-family: "Segoe UI", system-ui, sans-serif; }',
    '.bg { position: fixed; inset: 0; overflow: hidden; background: rgba(8,10,16,.88);',
    '  cursor: zoom-out; overscroll-behavior: contain; touch-action: none; }',
    'img { position: absolute; left: 0; top: 0; display: block; max-width: none; max-height: none;',
    '  box-shadow: 0 0 30px rgba(0,0,0,.8); cursor: zoom-in; user-select: none; -webkit-user-drag: none; }',
    'img.gezoomt { cursor: grab; }',
    '.bg.zieht, .bg.zieht img { cursor: grabbing; }',
    '.zeile { position: fixed; left: 50%; bottom: 10px; transform: translateX(-50%); max-width: 90vw;',
    '  padding: 4px 10px; font-size: 12px; line-height: 1.4; color: #cbd6ea; white-space: nowrap;',
    '  overflow: hidden; text-overflow: ellipsis; background: #1b2130e6; border: 1px solid #33405c;',
    '  border-radius: 7px; pointer-events: none; }',
  ].join('\n');

  function klemmen(wert, min, max) {
    return Math.min(max, Math.max(min, wert));
  }

  // Eingepasst: ins Fenster, kleine Bilder höchstens MAX_HOCH-fach vergrößert.
  function einpassFaktor() {
    return Math.min(flaeche.clientWidth * RAND / bild.naturalWidth,
      flaeche.clientHeight * RAND / bild.naturalHeight, MAX_HOCH);
  }

  // Weiter hinein geht es bis MAX_ZOOM der Originalgröße, bei kleinen Bildern mindestens
  // bis zum Vierfachen der eingepassten Größe. Kleiner als eingepasst wird es nicht.
  function zoomGrenzen() {
    const f = einpassFaktor();
    return { min: f, max: Math.max(MAX_ZOOM, f * 4) };
  }

  function einpassen() {
    if (!bild) return;
    skala = einpassFaktor();
    eingepasst = true;
    zeichnen();
  }

  // Auf eine neue Zoomstufe gehen; der Punkt (ax, ay) im Fenster bleibt dabei stehen.
  function zoomen(neu, ax, ay) {
    if (!bild) return;
    const g = zoomGrenzen();
    neu = klemmen(neu, g.min, g.max);
    const bx = (ax - px) / skala;
    const by = (ay - py) / skala;
    skala = neu;
    px = ax - bx * skala;
    py = ay - by * skala;
    eingepasst = Math.abs(skala - g.min) < 1e-3;
    zeichnen();
  }

  function zeichnen() {
    if (!bild || !bild.naturalWidth) return;
    const fw = flaeche.clientWidth;
    const fh = flaeche.clientHeight;
    // Nach einer Größenänderung des Fensters nie kleiner als eingepasst.
    if (eingepasst || skala <= einpassFaktor()) { skala = einpassFaktor(); eingepasst = true; }
    const bw = bild.naturalWidth * skala;
    const bh = bild.naturalHeight * skala;
    // Passt das Bild in eine Richtung hinein, steht es dort mittig; sonst darf es nur so
    // weit verschoben werden, dass kein leerer Rand ins Fenster rutscht.
    px = bw <= fw ? (fw - bw) / 2 : klemmen(px, fw - bw, 0);
    py = bh <= fh ? (fh - bh) / 2 : klemmen(py, fh - bh, 0);

    bild.style.width = bw + 'px';
    bild.style.height = bh + 'px';
    bild.style.transform = 'translate(' + px + 'px,' + py + 'px)';
    bild.classList.toggle('gezoomt', !eingepasst);

    const teile = [bild.naturalWidth + ' × ' + bild.naturalHeight + ' px', Math.round(skala * 100) + ' %'];
    teile.push(eingepasst ? 'Mausrad oder Klick zoomt' : 'Ziehen verschiebt · Klick oder 0 passt ein');
    zeile.textContent = teile.join(' · ');
  }

  function schliessen() {
    if (!host) return;
    host.remove();
    host = null; flaeche = null; bild = null; zeile = null; lauf = null;
    eingepasst = true; zug = null; gezogen = false;
    removeEventListener('resize', zeichnen);
  }

  function meldung(text) {
    if (zeile) zeile.textContent = text;
  }

  // Ein fertig geladenes Bild zeigen oder gegen das bisherige austauschen. Getauscht
  // wird das ganze Element, nie nur die Adresse: scheitert eine neue Adresse in einem
  // schon bemaßten Element, bliebe sonst ein leerer Rahmen stehen.
  function zeigen(img) {
    img.alt = '';
    img.draggable = false;
    img.addEventListener('click', klick);
    img.addEventListener('pointerdown', ziehStart);
    img.addEventListener('pointermove', ziehen);
    img.addEventListener('pointerup', ziehEnde);
    img.addEventListener('pointercancel', ziehEnde);
    img.addEventListener('error', () => {
      if (bild !== img) return;
      img.remove();
      bild = null;
      meldung('Bild ließ sich nicht laden.');
    });
    if (bild) {
      // Größere Fassung ersetzt die Vorschau: war schon gezoomt, bleibt der Ausschnitt gleich.
      if (!eingepasst) skala = skala * bild.naturalWidth / img.naturalWidth;
      zug = null;
      flaeche.classList.remove('zieht');
      flaeche.replaceChild(img, bild);
    } else {
      flaeche.appendChild(img);
    }
    bild = img;
    zeichnen();
  }

  // Adresse im Hintergrund laden; erst wenn wirklich Pixel da sind, gilt sie als geladen.
  function laden(url, gut, schlecht) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { img.onload = img.onerror = null; if (img.naturalWidth) gut(img); else schlecht(); };
    img.onerror = () => { img.onload = img.onerror = null; schlecht(); };
    img.src = url;
  }

  /* ------------------------------------------------ Zoomen und Verschieben */

  // Klick aufs Bild: eingepasst → hinein (große Bilder auf Originalgröße, kleine auf das
  // Doppelte), gezoomt → wieder eingepasst. Nach Ziehen zählt der Klick nicht.
  function klick(ev) {
    ev.stopPropagation();
    if (gezogen) { gezogen = false; return; }
    if (eingepasst) zoomen(Math.max(1, einpassFaktor() * 2), ev.clientX, ev.clientY);
    else einpassen();
  }

  function ziehStart(ev) {
    if (ev.button !== 0 || !bild) return;
    ev.preventDefault();
    gezogen = false;
    zug = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, px, py, bewegt: false };
    try { bild.setPointerCapture(ev.pointerId); } catch (e) { /* ohne Fang geht es auch */ }
  }

  function ziehen(ev) {
    if (!zug || ev.pointerId !== zug.id) return;
    const dx = ev.clientX - zug.x;
    const dy = ev.clientY - zug.y;
    if (!zug.bewegt && Math.hypot(dx, dy) < ZIEH_SCHWELLE) return;
    zug.bewegt = true;
    flaeche.classList.add('zieht');
    px = zug.px + dx;
    py = zug.py + dy;
    zeichnen();
  }

  function ziehEnde(ev) {
    if (!zug || ev.pointerId !== zug.id) return;
    gezogen = zug.bewegt;
    zug = null;
    if (flaeche) flaeche.classList.remove('zieht');
  }

  function rad(ev) {
    ev.preventDefault();
    if (!bild || zug) return;
    // Zeilen- oder Seitenschritte mancher Mäuse in Pixel umrechnen.
    const weg = ev.deltaY * (ev.deltaMode === 1 ? 40 : ev.deltaMode === 2 ? 800 : 1);
    zoomen(skala * Math.exp(-weg * RAD_TEMPO), ev.clientX, ev.clientY);
  }

  function oeffnen(urls, vorschau) {
    schliessen();
    host = document.createElement('div');
    host.id = '__toolbox_lupe__';
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = CSS_TEXT;
    root.appendChild(style);

    flaeche = document.createElement('div');
    flaeche.className = 'bg';
    flaeche.addEventListener('click', schliessen);
    // Das Mausrad zoomt; die Seite dahinter läuft dabei nie mit.
    flaeche.addEventListener('wheel', rad, { passive: false });

    zeile = document.createElement('div');
    zeile.className = 'zeile';
    zeile.textContent = 'Lädt …';

    root.appendChild(flaeche);
    root.appendChild(zeile);
    (document.body || document.documentElement).appendChild(host);
    addEventListener('resize', zeichnen);

    // Das angezeigte Bild und die größte Fassung laden gleichzeitig. Das angezeigte liegt
    // meist schon im Speicher und steht deshalb sofort da; die große Fassung ersetzt es,
    // sobald sie geladen ist. Scheitert eine Adresse, kommt die nächste dran - das
    // angezeigte Bild steht als letzte in der Liste.
    const meiner = lauf = {};
    const aktuell = () => lauf === meiner;
    let fertig = false;           // größte erreichbare Fassung steht

    if (vorschau && urls[0] !== vorschau) {
      laden(vorschau, (img) => { if (aktuell() && !bild && !fertig) zeigen(img); }, () => {});
    }

    let i = 0;
    const naechste = () => {
      if (!aktuell()) return;
      if (i >= urls.length) {
        if (!bild) meldung('Bild ließ sich nicht laden.');
        return;
      }
      laden(urls[i++],
        (img) => { if (!aktuell()) return; fertig = true; zeigen(img); },
        naechste);
    };
    naechste();
  }

  /* --------------------------------------------------------- Bedienung */

  function onMove(ev) {
    maus.x = ev.clientX;
    maus.y = ev.clientY;
  }

  function inEingabe(ev) {
    const pfad = ev.composedPath ? ev.composedPath() : [ev.target];
    return pfad.some((n) => n && n.nodeType === 1 &&
      (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName)));
  }

  function onKey(ev) {
    const taste = (ev.key || '').toLowerCase();
    if (host) {
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
      const mitte = [flaeche.clientWidth / 2, flaeche.clientHeight / 2];
      if (ev.key === 'Escape' || taste === TASTE) schliessen();
      else if (ev.key === '0') einpassen();
      else if (ev.key === '+' || ev.key === '=') zoomen(skala * TASTEN_STUFE, mitte[0], mitte[1]);
      else if (ev.key === '-') zoomen(skala / TASTEN_STUFE, mitte[0], mitte[1]);
      else return;
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }
    if (taste !== TASTE || ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    if (inEingabe(ev)) return;
    const ziel = zielUnterMaus();
    if (!ziel) return;            // kein Bild unter der Maus: Taste gehört der Seite
    ev.preventDefault();
    ev.stopPropagation();
    if (ziel.img) oeffnen(kandidaten(ziel.img), ziel.img.currentSrc || ziel.img.src);
    else oeffnen(ziel.urls, null);
  }

  /* --------------------------------------------------------------- Betrieb */

  function setEnabled(on) {
    if (on === enabled) return;
    enabled = on;
    if (on) {
      document.addEventListener('mousemove', onMove, { capture: true, passive: true });
      addEventListener('keydown', onKey, true);
    } else {
      document.removeEventListener('mousemove', onMove, { capture: true });
      removeEventListener('keydown', onKey, true);
      schliessen();
    }
  }

  try {
    chrome.storage.local.get(ON_KEY).then((data) => {
      setEnabled(!(data && data[ON_KEY] === false));
    }).catch(() => setEnabled(true));

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[ON_KEY]) return;
      setEnabled(changes[ON_KEY].newValue !== false);
    });
  } catch (e) {
    setEnabled(true);   // Ohne Erweiterungskontext einfach einschalten.
  }
})();
