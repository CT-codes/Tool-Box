# Tool-Box

Browsererweiterung für Brave (Manifest V3, läuft ebenso in Chrome und Edge).
Ein Werkzeugkasten, der nach und nach wächst. Enthalten sind bisher sechs Werkzeuge.

## Installation in Brave

1. `brave://extensions` öffnen.
2. Rechts oben **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** anklicken und den Ordner `Tool-Box` wählen.
4. Das Symbol über das Puzzleteil in der Symbolleiste anheften.

Nach jeder Änderung an den Dateien in `brave://extensions` auf **Neu laden** klicken
und die betroffenen Tabs neu laden.

## Übersicht im Popup

Ein Klick auf das Tool-Box-Symbol öffnet die Übersicht: sechs Kacheln in drei Reihen zu
je zwei. Jede Kachel zeigt Symbol, Name und den aktuellen Stand (Anzahl der Abfolgen, an
oder aus, Anzahl der Markierungen, an oder aus mit der Zahl der Ausnahmen, an oder aus,
Panel offen oder zu). Erst ein Klick auf eine Kachel öffnet das Werkzeug.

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
  Beide Werte werden gemerkt und gelten danach in jedem Tab, auch nach einem Neustart.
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

Auch Text in einem Shadow DOM lässt sich markieren. Web-Apps zeigen Inhalte gern so
abgeschottet an; Tuta Mail etwa den Mailtext. Der Textmarker liest solche Bereiche an
der Stelle mit, an der sie angezeigt werden, und legt dort auch die gelbe Farbe ab.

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

## Werkzeug 4: Datenputzer

Der Datenputzer löscht die Daten einer Website, sobald deren **letzter Tab geschlossen**
wird, und auf Knopfdruck für alle Websites auf einmal. Websites auf der **Whitelist**
bleiben unangetastet.

Gelöscht werden Cookies, Zwischenspeicher, `localStorage`, `indexedDB`, Cache Storage,
Service Worker sowie die alten Ablagen WebSQL und Dateisystem. Verlauf, Downloadliste,
Formulardaten und Passwörter fasst das Werkzeug dabei **nicht** an — siehe unten.

### Whitelist

Im Werkzeug steht oben die Website des aktuellen Tabs mit ihrer
registrierbaren Domain (`news.example.co.uk` erscheint als `example.co.uk`).

- **Schützen** setzt sie auf die Whitelist, **Freigeben** nimmt sie wieder herunter.
- Die Liste selbst steht weiter unten hinter **Whitelist**; die Kopfzeile nennt die
  Anzahl, ein Klick klappt sie auf. Jede Domain ist einzeln über **✕** löschbar. Beim
  Schützen klappt der Block von selbst auf, damit der neue Eintrag zu sehen ist.
- Die Liste liegt allein in `chrome.storage.local` — keine Synchronisierung in die
  Cloud, keine Telemetrie, kein Server.

Eine geschützte Domain schützt auch ihre Unterdomains. Cookies kann der Browser ohnehin
nur je Domain ausnehmen; für `localStorage` und Verwandte merkt sich der Datenputzer
zusätzlich die Herkünfte, unter denen eine geschützte Domain tatsächlich besucht wurde
(z. B. `https://mail.example.com`), damit auch diese verschont bleiben. Über
ungeschützte Domains führt er bewusst kein solches Verzeichnis.

### Was liegt auf dieser Website?

Unter der aktuellen Website steht, was dort tatsächlich gespeichert ist — gemessen
erst, wenn der Datenputzer geöffnet wird:

| Zeile | Woher die Zahl kommt |
|---|---|
| Cookies | exakt: Anzahl und ungefähre Größe, gezählt über die Cookie-Ablage des Browsers |
| Datenbanken, Cache Storage, Service Worker, Dateisystem | vom Browser gemeldeter Verbrauch je Art, aufgeschlüsselt |
| localStorage | Anzahl der Einträge und deren Größe |

Gezeigt werden nur Zeilen, in denen auch etwas liegt. Fehlt alles, steht dort
„Gespeicherte Daten: keine".

Zwei der Zeilen sind eingefärbt, weil dort die Menge wirklich etwas bedeutet:

| Zeile | grün | orange | rot |
|---|---|---|---|
| Cookies | unter 4 KB | ab 4 KB | ab 8 KB |
| localStorage | unter 5 MB | ab 5 MB | ab 20 MB |

- **Cookies** gehen bei **jeder einzelnen Anfrage** an die Website mit, auch für jedes
  Bild und jeden Skript-Aufruf. Ab etwa 4 KB macht sich das beim Hochladen bemerkbar, ab
  etwa 8 KB weisen viele Server die Anfrage rundweg ab (Fehler 400 oder 431). Deshalb
  zählen hier schon Kilobyte.
- **localStorage** wird beim Seitenaufbau am Stück gelesen und blockiert dabei —
  gemessen grob 2 bis 3 ms je Megabyte. Unter 1 MB merkt man nichts, 20 MB kosten schon
  rund 50 ms, bevor die Seite weitermachen kann.

Datenbanken und Cache Storage bleiben absichtlich **ohne Farbe**: sie laufen nebenher,
ohne den Seitenaufbau aufzuhalten, und kosten nur Plattenplatz. Eine Warnung wäre dort
irreführend. Was die jeweilige Farbe bedeutet, steht im Tooltip der Zeile — die Farbe
allein trägt die Begründung nicht.

Drei Einschränkungen, die in der Box auch benannt sind:

- **Der Browser-Cache lässt sich nicht auslesen.** Dafür gibt es keine Schnittstelle.
  Gelöscht wird er trotzdem.
- **Die Speicherwerte sind ungefähr.** Der Browser rundet sie absichtlich, damit
  Websites daraus nichts über den Nutzer ableiten.
- **Gemessen werden kann nur eine offene Seite** mit `http` oder `https`; dazu läuft
  kurz ein reines Leseskript in der Seite. Auf internen Seiten steht deshalb nichts.

Nach **Jetzt Browser bereinigen** wird gleich neu gemessen — man sieht also
unmittelbar, was verschwunden ist. Steht die Website auf der Whitelist, meldet die Box
zusätzlich „Geschützt: bleibt liegen."

Unter dem Knopf steht die Bilanz: wie viele Websites bisher bereinigt wurden und wie
viele Cookies dabei verschwunden sind — beim automatischen Löschen wie beim Knopf.
Gezählt werden die Cookies unmittelbar vor dem Löschen, beim Knopf über den Vergleich
der Cookie-Ablage vorher und nachher. Websites ohne Cookies fehlen in dieser Zahl, und
der Seitenspeicher lässt sich nicht mitzählen: beim automatischen Löschen ist der Tab
schon zu, beim Knopf geht es um alle Websites auf einmal. Welche Websites es waren,
merkt sich der Datenputzer bewusst nicht.

### Automatisch beim Tab-Schließen

Der Schalter **Beim Schließen des letzten Tabs automatisch löschen** ist von Haus aus
an. Der Dienst zählt mit, wie viele Tabs je Domain offen sind; erst wenn der letzte
davon zugeht, wird für genau diese Herkunft gelöscht. Solange noch irgendein Tab
derselben Domain offen ist — auch in einem anderen Fenster — passiert nichts.

Alle fünf Minuten prüft der Dienst zusätzlich nach, ob ihm ein Tab-Ende entgangen ist
(Absturz, schlafender Dienst), und holt das Löschen dann nach.

### Alles auf einmal

**Jetzt Browser bereinigen** löscht die Daten **aller** Websites auf einmal und nimmt
dabei die Whitelist aus — nicht nur die der gerade offenen Seite. Unter dem Knopf steht
die Bilanz mit dem Zeitpunkt der letzten Bereinigung.

### Verlauf und Downloads (ohne Whitelist-Schutz)

Aufgeklappt unter **Verlauf und Downloads** stehen zwei Häkchen und eine Auswahl, wie
weit zurück gelöscht werden soll (letzte Stunde, letzte 24 Stunden, letzte 7 Tage,
alles). Diese beiden Kategorien kann der Browser **nur im Ganzen** löschen, nicht je
Website — auch Einträge geschützter Websites verschwinden dabei. Deshalb sind sie
bewusst vom Rest getrennt, haben einen eigenen Warnhinweis und einen eigenen Knopf, der
**zweimal** geklickt werden muss.

## Werkzeug 5: Bild-Lupe

Die Bild-Lupe ist dauerhaft aktiv. Mauszeiger über ein Bild halten und `Z` drücken: das
Bild erscheint groß über der Seite, auf abgedunkeltem Hintergrund.

Genommen wird die größte Fassung, die die Seite **schon mitliefert**, in dieser
Reihenfolge:

1. Das Vorschaubild ist ein Link auf eine Bilddatei (`.jpg`, `.png`, `.webp` …).
2. Das Bild nennt eine größere Fassung in einem Attribut (`data-zoom-image`,
   `data-large_image` und ähnliche, wie sie Shops und Galerien verwenden).
3. Die größte Angabe aus `srcset`, auch aus `<source>` in einem `<picture>`.
4. Das nachzuladende Bild (`data-src`), zuletzt das angezeigte Bild selbst.

Lässt sich eine Fassung nicht laden, kommt die nächste dran. Das angezeigte Bild steht
sofort da und wird gegen die große Fassung getauscht, sobald sie geladen ist. Liegt kein
`<img>` unter dem Mauszeiger, nimmt die Lupe ein Hintergrundbild, falls das Element dort
eines hat. Auch Bilder unter einer durchsichtigen Schicht werden gefunden.

| Bedienung | Wirkung |
|---|---|
| `Z` über einem Bild | groß anzeigen |
| Mausrad | stufenlos hinein- und herauszoomen, die Stelle unter dem Mauszeiger bleibt stehen |
| `+` / `-` | eine Stufe hinein oder heraus, um die Fenstermitte |
| Ziehen mit gedrückter Maustaste | Ausschnitt verschieben |
| Klick aufs Bild | eingepasst: hineinzoomen (große Bilder auf Originalgröße, kleine aufs Doppelte); gezoomt: wieder eingepasst |
| `0` | wieder eingepasst |
| `Z`, `Esc` oder Klick daneben | schließen |

- Eingepasst nimmt das Bild höchstens 95 % des Fensters ein. Kleine Bilder werden dabei
  höchstens auf das Doppelte vergrößert.
- Hineinzoomen geht bis 800 % der Originalgröße, bei sehr kleinen Bildern mindestens bis
  zum Vierfachen der eingepassten Größe. Über 100 % wird das Bild unscharf — mehr Pixel,
  als die Seite liefert, gibt es nicht. Kleiner als eingepasst geht es nicht.
- Verschieben geht nur so weit, dass kein leerer Rand ins Fenster rutscht; passt das Bild
  in einer Richtung hinein, bleibt es dort mittig.
- Unten steht die echte Größe des Bildes in Pixeln und die aktuelle Zoomstufe — an der
  Pixelgröße sieht man, ob eine größere Fassung gefunden wurde.
- Steht kein Bild unter dem Mauszeiger oder ist ein Eingabefeld aktiv, bleibt `Z` ein
  gewöhnlicher Buchstabe und gehört der Seite. Mit `Strg`, `Alt` oder `Win` passiert
  ebenfalls nichts.

Abschalten lässt sich das Werkzeug im Popup unter der Kachel **Bild-Lupe** über
**Auf allen Seiten aktiv**; der Schalter wirkt sofort in allen offenen Tabs.

## Werkzeug 6: Tab-Rad

Im Popup die Kachel **Tab-Rad** und dort **Panel ein-/ausblenden** wählen. Auf der Seite
erscheint oben in der Mitte ein kleines Panel. Steht der Mauszeiger darauf, wechselt das
Mausrad den Tab:

| Bedienung | Wirkung |
|---|---|
| Mausrad runter | Tab rechts davon |
| Mausrad hoch | Tab links davon |
| `‹` / `›` | ebenso, per Klick |
| Ziehen am Kopf | Panel verschieben |
| `✕` | Panel schließen |

- Neben dem Panel scrollt das Mausrad die Seite wie immer.
- Das Panel ist in **allen Tabs** zugleich offen und steht überall an derselben Stelle.
  Nach dem Wechsel liegt es deshalb im neuen Tab wieder unter dem Mauszeiger, und man
  kann in einem Zug weiterdrehen. Verschieben und Schließen wirken ebenfalls in allen
  Tabs.
- Jede Raste am Mausrad ist ein Tab. Am Touchpad zählt der Weg: rund 100 Pixel
  Wischen ergeben einen Tab.
- Die Mitte zeigt, der wievielte Tab im Fenster es ist („5 / 12"). Geht es in eine
  Richtung nicht weiter, wird der Pfeil dorthin blass.
- Was übersprungen wird, legen zwei Häkchen in der Ansicht **Tab-Rad** fest. Sie wirken
  sofort, auch auf die blassen Pfeile in offenen Panels:

  | Häkchen | Vorgabe | Wirkung |
  |---|---|---|
  | Systemseiten überspringen | an | Tabs, auf denen das Panel nicht erscheinen kann: interne Seiten (`brave://…`, Neuer Tab), der Web Store und `file:`-Adressen, solange der Erweiterung der Zugriff auf Dateiadressen nicht erlaubt ist |
  | Zugeklappte Tab-Gruppen überspringen | aus | Tabs in zugeklappten Gruppen; offene Gruppen blättert das Rad normal durch |

  Ohne das erste Häkchen landet das Rad auch auf internen Seiten. Dort gibt es kein
  Panel, weiter geht es per Klick oder `Strg+Tab`. Übersprungene Tabs zählen in
  „5 / 12" trotzdem mit, damit die Zahl zur Tab-Leiste passt.
- Am ersten und am letzten erreichbaren Tab **bleibt es stehen**; kurz erscheint
  „Erster Tab" oder „Letzter Tab".
- Gewechselt wird nur innerhalb des Fensters, in dem das Panel steht.
- Wie Scroller und Textmarker übersteht das Panel Web-Apps, die ihren `<body>` neu
  aufbauen (siehe „Halt auf Web-Apps" unten).
- Nach dem Installieren oder Neuladen der Erweiterung erscheint das Panel in schon
  offenen Tabs erst nach einem Neuladen der Seite. Das steht auch als Hinweis im Popup.

## Halt auf Web-Apps

Scroller, Textmarker und Tab-Rad hängen ihr Element neben den `<body>` der Seite, nicht
hinein. Web-Apps, die ihre Oberfläche direkt in den `<body>` einhängen und ihn beim
ersten Aufbau leeren (etwa Tuta Mail), räumen sie so nicht mit weg. Ersetzt eine Seite
`<body>` oder `<html>` ganz, wird das Element wieder eingesetzt; kämpft sie dauernd
dagegen an, geben die Werkzeuge nach 20 Versuchen in 10 Sekunden auf. Das übernimmt
`content/anker.js` für alle drei.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `manifest.json` | Erweiterungsbeschreibung (MV3) |
| `background.js` | Dienst: meldet die Tab-ID, räumt Tab-Zustände auf, führt die Ablage des Textmarkers |
| `background/putzer.js` | Datenputzer: Tab-Zählung je Domain, Whitelist, Löschaufträge |
| `background/tabrad.js` | Tab-Rad: nächsten erlaubten Tab bestimmen und wechseln, Häkchen beachten |
| `popup/` | Übersicht mit sechs Kacheln im Symbolleisten-Menü, dahinter die Werkzeuge |
| `content/anker.js` | Hängt die Elemente von Scroller, Textmarker und Tab-Rad an die Seite und hält sie dort |
| `content/clicker.js` | Web-Klicker: Bedienfeld, Aufnahme, Wiedergabe |
| `content/scroller.js` | Scroller rechts unten |
| `content/marker.js` | Textmarker: Auswahl-Symbol, Markieren, Löschen, Wiedereintragen |
| `content/lupe.js` | Bild-Lupe: größte Fassung suchen und groß anzeigen |
| `content/tabrad.js` | Tab-Rad: Panel, Mausrad, Anzeige der Tab-Stelle |
| `icons/` | Symbole in 16, 48 und 128 Pixeln |

## Grenzen

- Auf internen Seiten (`brave://`, `chrome://`, Web Store) sind Erweiterungen gesperrt.
- Aufgezeichnet werden Klicks, keine Tastatureingaben.
- Klicks in eingebetteten Rahmen (iframes) werden nicht erfasst.
- Der Scroller wirkt auf die Hauptseite, nicht auf Inhalte in iframes.
- Der Textmarker wirkt ebenfalls nur auf die Hauptseite; Text in iframes und in
  Eingabefeldern lässt sich nicht markieren. Shadow DOM dagegen schon (siehe oben).
- Baut eine Web-App den Inhalt erst später als rund fünf Sekunden nach dem Wechsel der
  Adresse auf, werden ihre Markierungen erst nach einem Neuladen wieder eingetragen.
- Reicht eine neue Auswahl in eine bestehende Markierung hinein, wird nur der noch
  freie Teil eingefärbt.
- Dieselbe Seite mit anderen Abfrageparametern (`?…`) gilt als andere Unterseite.
- Verlauf, Downloadliste, Formulardaten und Passwörter kennen im Browser **keine**
  Ausnahme je Website. Die ersten beiden gibt es deshalb nur als getrennten Zusatz mit
  Warnhinweis, die letzten beiden rührt der Datenputzer gar nicht an.
- Die registrierbare Domain wird über eine Liste der gängigen zusammengesetzten
  Endungen bestimmt (`co.uk`, `com.au` und weitere). Bei seltenen mehrteiligen Endungen
  kann sie danebenliegen; im Zweifel die betroffene Domain auf die Whitelist setzen.
- Gelöscht wird erst beim **Schließen** des letzten Tabs. Wird der letzte Tab einer
  Website stattdessen auf eine andere Adresse weitergeleitet, bleiben ihre Daten
  zunächst liegen — bis zum nächsten „Jetzt Browser bereinigen".
- Wird der Browser beendet, während noch gelöscht wird, kann das Löschen ausfallen. Die
  Daten sind dann beim nächsten Start noch da und verschwinden erst, wenn die Website
  wieder geöffnet und ihr letzter Tab geschlossen wird — oder mit dem Knopf
  „Jetzt Browser bereinigen".
- Die Infobox misst den Browser-Cache nicht (keine Schnittstelle), rundet die
  Speicherwerte wie der Browser sie meldet und kann nur offene Seiten messen. Die
  Cookie-Zahl dagegen ist genau.
- Die Farbstufen sind Richtwerte, keine Messung am eigenen Rechner: wie stark sich viel
  `localStorage` auswirkt, hängt von Platte und Prozessor ab. Die Cookie-Grenzen richten
  sich nach den üblichen Vorgaben von Servern und Zwischenstationen.
- Die Farbe allein sagt nicht, warum: der Grund steht im Tooltip der jeweiligen Zeile.
- Die Whitelist ist zugeklappt, solange man sie nicht braucht. Aufgeklappt wird die
  Ansicht länger als das Popup hoch ist und das Popup bekommt einen Bildlauf — dafür
  nie zwei ineinander.
- In der Bilanz stehen Websites und Cookies, nicht die gelöschten Datenmengen: sobald
  der Tab zu ist, lässt sich der Seitenspeicher nicht mehr messen.
- Die Bild-Lupe sucht nur, was die Seite selbst mitliefert. Wo eine größere Fassung erst
  über eine eigene Regel je Website zu erraten wäre (etwa durch Umschreiben der Adresse),
  zeigt sie das angezeigte Bild vergrößert.
- Die Bild-Lupe wirkt auf die Hauptseite; Bilder in iframes und in fremdem Shadow DOM
  findet sie nicht. Ebenso wenig Videos, Canvas-Grafiken und Bilder, die per CSS nur als
  `::before`/`::after` gezeichnet werden.
- `Z` löst nur aus, nachdem die Maus auf der Seite einmal bewegt wurde.
- Das Tab-Rad wirkt nur über seinem eigenen Panel, nicht über der Tab-Leiste des
  Browsers: dort kommt keine Erweiterung an das Mausrad heran.
- Tabs, die der Browser schlafen gelegt hat oder die nach einem Neustart noch nicht
  geladen sind, laden beim Wechsel erst. Ihr Panel erscheint, sobald die Seite steht; bis
  dahin geht das Drehen ins Leere.
- Tabs, die schon vor dem Laden oder Neuladen der Erweiterung offen waren, zeigen das
  Panel erst nach einem Neuladen der Seite. Beim Durchdrehen werden sie trotzdem
  angesprungen.
