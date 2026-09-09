# Tool-Box

Browsererweiterung für Brave (Manifest V3, läuft ebenso in Chrome und Edge).
Ein Werkzeugkasten, der nach und nach wächst. Enthalten sind bisher drei Werkzeuge.

## Installation in Brave

1. `brave://extensions` öffnen.
2. Rechts oben **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** anklicken und den Ordner `Tool-Box` wählen.
4. Das Symbol über das Puzzleteil in der Symbolleiste anheften.

Nach jeder Änderung an den Dateien in `brave://extensions` auf **Neu laden** klicken
und die betroffenen Tabs neu laden.

## Übersicht im Popup

Ein Klick auf das Tool-Box-Symbol öffnet die Übersicht: drei Kacheln nebeneinander, je
eine je Werkzeug, mit Symbol, Name und dem aktuellen Stand (Anzahl der Abfolgen, an oder
aus, Anzahl der Markierungen). Erst ein Klick auf eine Kachel öffnet das Werkzeug.

Im Werkzeug steht sein Name im Kopf, links daneben führt **‹** zurück zur Übersicht,
ebenso `Esc`. Auf der Übersicht schließt `Esc` das Popup wie gewohnt.

## Werkzeug 1: Web-Klicker

Auf das Tool-Box-Symbol klicken, die Kachel **Web-Klicker** und dort
**Panel ein-/ausblenden** wählen. Das Bedienfeld
erscheint oben rechts auf der Seite, lässt sich am Kopf verschieben, über `–`
einklappen und über `✕` schließen.

### Reiter „Einzelpunkt"

- **Stelle wählen** anklicken, danach die gewünschte Stelle auf der Seite anklicken
  (`Esc` bricht die Auswahl ab).
- **Anzahl Klicks** (Vorgabe 100) und **Pause (ms)** zwischen den Klicks einstellen.
- **Start** klickt die Stelle so oft wie eingestellt an, **Stopp** bricht ab.

Die Stelle wird als Element gemerkt (CSS-Selektor plus Position innerhalb des
Elements). Verschiebt sich das Layout, sitzt der Klick trotzdem richtig. Nur wenn das
Element ganz fehlt, greifen die gespeicherten Seitenkoordinaten.

### Reiter „Abfolge"

- **Aufnahme starten** und die gewünschten Klicks auf der Seite ausführen. Die Klicks
  wirken dabei ganz normal weiter, die Seite verhält sich also wie sonst auch.
- Jeder Schritt erscheint in der Liste mit der Pause danach in Millisekunden; die Pause
  lässt sich nachträglich ändern, einzelne Schritte lassen sich entfernen.
- **Durchläufe** legt fest, wie oft die ganze Abfolge läuft. Ist
  **Aufgezeichnete Pausen verwenden** aus, gilt für jeden Schritt die feste Pause.
- **Abspielen** startet, **Stopp** oder `Esc` bricht ab.
- Mit Name und **Speichern** wird die Abfolge dauerhaft abgelegt; über die Auswahlliste
  lässt sie sich **Laden** oder **Löschen**. **Export** legt alle Abfolgen als JSON in
  die Zwischenablage, **Import** liest sie wieder ein.

### Seitenwechsel

Wechselt die Seite während eines Auftrags (etwa weil ein Klick weiterblättert), läuft
der Auftrag nach dem Laden der neuen Seite an der richtigen Stelle weiter. Der
Fortschritt liegt dazu je Tab in `chrome.storage.local`.

## Werkzeug 2: Scroller

Der Scroller sitzt rechts unten auf jeder Seite und ist dauerhaft aktiv — ohne Zutun,
gleich nach dem Laden der Seite.

| Schaltfläche | Wirkung |
|---|---|
| ▲ | Ganz nach oben |
| • | Zur Mitte der Seite |
| ▼ | Ganz nach unten |

- Der Bildlauf läuft weich, außer das Betriebssystem hat „weniger Bewegung" gesetzt.
- Ist die Seite schon ganz oben oder ganz unten, wird die jeweilige Schaltfläche blass
  und reagiert nicht.
- Auf Seiten ohne nennenswerten Bildlauf bleibt der Scroller verborgen und taucht von
  selbst auf, sobald nachgeladene Inhalte die Seite lang genug machen.
- Scrollt die Seite nicht das Dokument, sondern einen eigenen Behälter (häufig bei
  Web-Anwendungen), wird dieser Behälter bewegt.
- Im Ruhezustand ist der Scroller halb durchsichtig, unter dem Mauszeiger voll sichtbar.

Abschalten lässt sich das Werkzeug im Popup unter der Kachel **Scroller** über
**Auf allen Seiten anzeigen**. Der Schalter wirkt sofort in allen offenen Tabs; die
Kachel zeigt den Stand als „an" oder „aus".

## Werkzeug 3: Textmarker

Der Textmarker ist dauerhaft aktiv, ohne Zutun und ohne Schalter.

- **Markieren:** Text auf der Seite auswählen. Am Ende der Auswahl erscheint ein kleines
  Symbol (Stift), ein Klick darauf färbt die Stelle gelb.
- **Löschen:** Auf eine gelbe Stelle klicken. Daneben erscheint ein Papierkorb-Symbol,
  ein Klick darauf entfernt die Markierung.
- `Esc` blendet das Symbol wieder aus, ohne etwas zu ändern.

Die Markierungen bleiben erhalten, auch nachdem die Seite oder der Browser geschlossen
wurde. Beim nächsten Aufruf derselben Adresse werden sie wieder eingetragen. Gemerkt
wird dazu der Text selbst samt dem Umfeld davor und dahinter — die Stelle wird also auch
dann wiedergefunden, wenn sich das Layout ändert oder derselbe Satz mehrfach vorkommt.
Ändert sich der Text selbst, fällt die Markierung weg, der Eintrag bleibt aber in der
Liste.

Jede Unterseite zählt für sich: `example.com/eins` und `example.com/zwei` führen
getrennte Markierungen, ebenso Adressen mit unterschiedlichem Abfrageteil (`?…`). Eine
gewöhnliche Sprungmarke (`#abschnitt`) gehört dagegen zur selben Seite. Führt eine
Webanwendung ihre Unterseiten in der Raute (`#/pfad` oder `#!pfad`), wird auch danach
getrennt — und beim Wechsel der Unterseite ohne Neuladen wechseln die Markierungen mit.

Im Popup listet die Kachel **Textmarker** alle Markierungen nach Website und darunter
nach Unterseite:

- Zeile mit Website anklicken zeigt ihre Unterseiten mit den Markierungen darunter.
  Die Anzeige neben der Website nennt Anzahl der Unterseiten und der Markierungen.
- **✕** neben der Website löscht alle Markierungen dieser Website.
- **✕** neben einer Unterseite löscht alle Markierungen dieser Unterseite.
- **✕** neben einer Markierung löscht nur diese eine.
- Ein Klick auf den Text einer Markierung öffnet die zugehörige Unterseite in einem
  neuen Tab.

Gelöscht wird sofort, auch in bereits offenen Tabs. Abgelegt sind die Markierungen in
einer IndexedDB der Erweiterung (`toolbox`, Speicher `highlights`) und damit getrennt
von den Daten der besuchten Websites.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `manifest.json` | Erweiterungsbeschreibung (MV3) |
| `background.js` | Dienst: meldet die Tab-ID, räumt Tab-Zustände auf, führt die Ablage des Textmarkers |
| `popup/` | Übersicht mit drei Kacheln im Symbolleisten-Menü, dahinter die Werkzeuge |
| `content/clicker.js` | Web-Klicker: Bedienfeld, Aufnahme, Wiedergabe |
| `content/scroller.js` | Scroller rechts unten |
| `content/marker.js` | Textmarker: Auswahl-Symbol, Markieren, Löschen, Wiedereintragen |
| `icons/` | Symbole in 16, 48 und 128 Pixeln |

## Grenzen

- Auf internen Seiten (`brave://`, `chrome://`, Web Store) sind Erweiterungen gesperrt.
- Aufgezeichnet werden Klicks, keine Tastatureingaben.
- Klicks in eingebetteten Rahmen (iframes) werden nicht erfasst.
- Der Scroller wirkt auf die Hauptseite, nicht auf Inhalte in iframes.
- Der Textmarker wirkt ebenfalls nur auf die Hauptseite; Text in iframes und in
  Eingabefeldern lässt sich nicht markieren.
- Reicht eine neue Auswahl in eine bestehende Markierung hinein, wird nur der noch
  freie Teil eingefärbt.
- Dieselbe Seite mit anderen Abfrageparametern (`?…`) gilt als andere Unterseite.
