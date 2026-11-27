# Meine Bewerbungen

Finde Stellen, die zu deinem Lebenslauf passen. Lies zu jedem Vorschlag, welche Erfahrung dafür spricht. Anschreiben, Belege, Antworten und PDFs stehen pro Stelle zusammen in deinem lokalen Arbeitsbereich.

![Stellenauswahl und vollständiges Anschreiben einer fiktiven Bewerbung in der neuen Übersicht](web/anleitung-bilder/bewerbungsuebersicht.png)

## Im Chat starten

Teile den **[Installationslink](INSTALL.md)** mit einem lokalen Codex- oder Claude-Code-Chat und schreibe „Installiere diese App und öffne sie im Browser.“ Der Chat klont das Projekt und führt das Setup aus. Die Rollen für Recherche, Lebenslaufbewertung und Council sind enthalten. Nach dem PDF-Upload bestätigst du dein Suchprofil und die erkannten Kontaktdaten. Die persönliche Anmeldung und Zugriffsfreigaben erfolgen bei Bedarf im jeweiligen Client.

**[Bebilderte Anleitung öffnen](docs/ANLEITUNG.md)** · [Arbeitsweise und Datenschutz](docs/WORKFLOW.md)

![Suchprofil vor der ersten Suche mit Verfügbarkeit, Gehalt und erkannten Kontaktdaten aus einem fiktiven Lebenslauf](web/anleitung-bilder/suchprofil.png)

## Council-Suche und manuelle Bewerbung

Die Council-Suche prüft öffentliche Stellen in München und im gewählten Umland. Zwei Agenten leiten getrennt Fachbegriffe aus dem Lebenslauf ab. Mit diesen Begriffen durchsucht die App Firmenkarriereseiten und öffentliche Jobbörsen in getrennten Aufträgen. Der Council bewertet Aufgaben, Kenntnisse und Erfahrung und empfiehlt belegte Treffer ab 65 %. Bei aktivem Pendelfilter bleiben fachlich passende Anzeigen mit offenem Arbeitsweg separat sichtbar. Die Bewerbung erfolgt über die öffentliche Einzelanzeige.

## Von der Suche zur Bewerbung

1. **Lebenslauf hinzufügen.** Die PDF bleibt im privaten Datenordner des Betriebssystemkontos. Ort und Stichwörter können die Suche einschränken.
2. **Council-Suche starten.** Mit Codex startet die App die Agenten direkt. Wer Claude Code gewählt hat, übernimmt den Auftrag im Projektchat über `/meine-bewerbungen`. Die Suche nutzt öffentlich zugängliche Stellen und die Webwerkzeuge des Clients.
3. **Empfehlungen lesen.** Unter **Bewerbungen → Stellen mit Council-Empfehlung** zeigt die App die belegte Passung und offene Anforderungen. Der **Stellenverlauf** bewahrt die Funde aus früheren Suchläufen auf. **Originalanzeige öffnen** führt zur manuellen Bewerbung.
4. **Vorhandene Entwürfe prüfen.** Unter **Meine Bewerbungen** bleiben die bereits angelegten Entwürfe mit Anschreiben, Antworten und Unterlagen verfügbar. Der Beispielmodus zeigt außerdem die Formularfreigabe im lokalen Testportal.

## Modellwahl und Kontingent

| Rolle | Codex | Claude Code | Einsatz |
| --- | --- | --- | --- |
| Council-Recherche | GPT-6.1 Sol · mittel | Haiku · hoch | Arbeitgeber ermitteln und öffentliche Anzeigen prüfen. |
| Zwei Lebenslaufbewertungen | GPT-6.1 Terra · mittel | Sonnet · mittel | Aufgaben, Kenntnisse und Transfermöglichkeiten getrennt auswerten. |
| Council-Entscheidung | GPT-6.1 Sol · mittel | Sonnet · mittel | Passung jeder Anzeige begründen. |
| Anschreiben | GPT-6.2 Sol · mittel | Haiku · hoch | Ein Entwurf für eine ausgewählte Stelle mit Belegstellen. |
| Faktenprüfung | GPT-6.2 Sol · mittel | Sonnet · mittel | Eigener Durchgang für Qualifikationen, Zeiträume und Formularantworten. |
| Portal | GPT-6 Luna · hoch | Haiku · hoch | Nur bei Erläuterungen im Chat. Das freigegebene Formular füllt die App ohne Modell aus. |

Die Modellwahl ist auf kurze, getrennte Aufgaben abgestimmt. Lokale Suche und Portalversand verbrauchen keine Modelltokens. Die Webrecherche liefert pro Suchlauf bis zu acht Anzeigen aus Firmenkarriereseiten und bis zu acht aus Jobbörsen. Für den Entwurf wird nur die ausgewählte Anzeige übergeben.

Claude Pro enthält Claude Code und kostet bei monatlicher Zahlung laut Anbieter 20 US-Dollar vor anwendbaren Steuern. Es gelten Nutzungsgrenzen. Die Aliase `haiku` und `sonnet` richten sich nach dem lokal verfügbaren Modell. Eine feste Zahl an Bewerbungen lässt sich aus dem Tarif nicht ableiten. [Claude-Tarife](https://claude.com/pricing) · [Modelle und Reasoning](https://code.claude.com/docs/en/model-config) · [Codex mit ChatGPT](https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan)

## Ausprobieren und prüfen

Der Beispielmodus verwendet fiktive Personen und ein lokales Testportal. Die Anleitung zeigt diesen Ablauf bis zur Quittung. Für Entwicklungstests mit Node.js 24 oder neuer: `npm ci`, `npx playwright install chromium`, `npm test`. Der Windows-Start und der lokale Testversand sind geprüft. Der Systemstart auf macOS und Linux sowie echte Portalübermittlungen sind unbestätigt.

Bei Änderungen an der Oberfläche erzeugt `node tools/capture-guide.mjs` die Screenshots in einer temporären Installation mit fiktiven Daten. Die GitHub-Anleitung ist die Textquelle für die Offline-Hilfe. Nach dem Bearbeiten von [docs/ANLEITUNG.md](docs/ANLEITUNG.md) aktualisiert `pwsh -File tools/build-guide.ps1` die fertige HTML-Datei. Die installierte App kann sie direkt öffnen.
