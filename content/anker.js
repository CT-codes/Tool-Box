/* Tool-Box - Anker für die Elemente der Werkzeuge auf der Seite
 * Wird vor den Werkzeugen geladen; Scroller, Textmarker und Tab-Rad holen sich von
 * hier, wie sie ihr Element in die Seite hängen.
 *
 * Gehängt wird an <html> neben den <body>, nicht hinein: Web-Apps, die ihre
 * Oberfläche direkt in den <body> einhängen (etwa Tuta mit Mithril), leeren ihn
 * beim ersten Aufbau vollständig - ein Element darin wäre danach weg.
 * Entfernt eine Seite das Element trotzdem (ersetzt etwa <html> oder <body> ganz),
 * wird es wieder eingesetzt. Kämpft die Seite dagegen an, gibt der Anker nach 20
 * Versuchen in 10 Sekunden auf, statt die Seite zu blockieren.
 */
(() => {
  'use strict';

  if (window.__TOOLBOX_ANKER__) return;

  const MAX = 20;
  const SPAN = 10000;

  function put(host) {
    if (!host.isConnected) (document.documentElement || document.body).appendChild(host);
  }

  /* Element einhängen und dort halten. Gibt eine Funktion zurück, die das Halten
   * beendet - aufrufen, bevor das Werkzeug sein Element selbst entfernt. */
  function keep(host) {
    let stamps = [];
    put(host);
    const guard = new MutationObserver(() => {
      if (host.isConnected) return;
      const now = Date.now();
      stamps = stamps.filter((t) => now - t < SPAN);
      if (stamps.length >= MAX) return;
      stamps.push(now);
      put(host);
      // Wurde <html> ersetzt, das neue beobachten.
      if (document.documentElement) guard.observe(document.documentElement, { childList: true });
    });
    guard.observe(document, { childList: true });
    if (document.documentElement) guard.observe(document.documentElement, { childList: true });
    return () => guard.disconnect();
  }

  window.__TOOLBOX_ANKER__ = { keep };
})();
