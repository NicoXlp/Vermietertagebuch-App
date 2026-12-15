// „Neues“: Ankündigungen auf der Startseite – eigene Datei, damit auch der Push-Versand
// (scripts/send-reminders.mjs) neue Meldungen erkennt und alle per Mitteilung informiert.
// Neuen Eintrag oben einfügen → die Kachel zeigt immer den neuesten. Jede Meldung braucht eine
// neue, eindeutige id – nur neue ids lösen eine Push-Mitteilung aus.
// Bitte keine Browser-APIs hier verwenden.
export const NEWS = [
  {
    id: '2026-12-15-neu-spiele-2',
    date: '2026-12-15',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '🎨', title: 'Montagsmaler', text: 'Neues Spiel für das ganze Haus: Über ＋ → „Montagsmaler“ einen Begriff malen. Das Bild erscheint im Social Hub (Reiter „Malen“), und alle raten mit. Wer es zuerst errät, gewinnt!' },
      { icon: '🔤', title: 'Wortduell', text: 'Neues Minispiel im Privatchat: Beide denken sich ein Wort mit 5 Buchstaben aus und raten das Wort der anderen Person. Grün und Gelb helfen dabei, wer weniger Versuche braucht, gewinnt.' },
      { icon: '🃏', title: 'Memory', text: 'Neues Minispiel im Privatchat: abwechselnd zwei Karten aufdecken und Paare sammeln. Wer mehr Paare findet, gewinnt.' },
    ],
  },
  {
    id: '2026-12-15-neu-erinnern',
    date: '2026-12-15',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '🔔', title: 'An Aufgaben erinnern', text: 'Ist eine Aufgabe von jemand anderem überfällig, kannst du die Person mit 🔔 erinnern, direkt in der Liste oder im Aufgabenfenster. Sie bekommt eine Mitteilung. Pro Aufgabe geht höchstens alle 6 Stunden eine Erinnerung raus.' },
    ],
  },
  {
    id: '2026-12-14-neu-maengel-wetter',
    date: '2026-12-14',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '🔧', title: 'Mängelmelder', text: 'Etwas ist kaputt? Über ＋ → „Mangel melden“ mit Foto und Ort melden. Du siehst jederzeit den Stand (gemeldet, in Arbeit, erledigt) und bekommst Bescheid, sobald sich etwas tut. Den Mängelmelder findest du auch als Kachel auf der Startseite über „Wünsche & Anregungen“.', act: 'defects', btn: 'Zum Mängelmelder' },
      { icon: '🌤️', title: 'Wetter fürs Haus', text: 'Auf der Startseite steht jetzt das Wetter, mit Vorhersage für die nächsten 7 Tage. Dazu gibt es freundliche Hinweise, zum Beispiel ob Schnee geschoben, gestreut oder Eis an der Haustür entfernt werden muss, ob du einen Schirm brauchst oder die Tonnen bei Sturm gesichert werden sollten.', act: 'weather', btn: 'Zum Wetter' },
      { icon: '🔴', title: '4 Gewinnt', text: 'Neues Minispiel im Privatchat: abwechselnd Steine einwerfen, vier in einer Reihe gewinnt.' },
      { icon: '🚢', title: 'Schiffe versenken', text: 'Flotte aufstellen, dann abwechselnd aufs Meer der anderen Person schießen. Bei einem Treffer darfst du nochmal!' },
      { icon: '📌', title: 'Nachrichten anheften', text: 'Wichtige Nachrichten im Privatchat gedrückt halten und anheften. Sie stehen dann oben im Chat.' },
      { icon: '⏰', title: 'Später erinnern', text: 'Nachricht gedrückt halten → „Erinnern“, und die App erinnert dich zur gewünschten Zeit daran.' },
    ],
  },
  {
    id: '2026-12-14-neu-bearbeiten',
    date: '2026-12-14',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '✏️', title: 'Nachrichten bearbeiten', text: 'Im Privatchat kannst du deine eigenen Nachrichten nachträglich ändern: Nachricht gedrückt halten und „Bearbeiten“ tippen. Geänderte Nachrichten zeigen „bearbeitet“.' },
    ],
  },
  {
    id: '2026-12-14-fixes',
    date: '2026-12-14',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '📅', title: 'Ereignisse sind jetzt Termine', text: 'Ereignisse und Termine sind zusammengelegt. Alles steht im Reiter „Termine“, im Social Hub gibt es keine Ereignisse mehr. Bei gemeinsamen Terminen könnt ihr zu- oder absagen.', act: 'tab', v: 'termine', btn: 'Zu den Terminen' },
    ],
  },
  {
    id: '2026-12-11-neu-silvester',
    date: '2026-12-11',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '🎆', title: 'Silvester in der App', text: 'Vom 27.12. bis 1.1. leuchtet in der ganzen App ein kleines Feuerwerk, und auf der Startseite läuft ein Countdown bis 2027. Um Mitternacht gibt es eine Überraschung!' },
      { icon: '🎨', title: 'Farbschema Silvester', text: 'Ab dem 27.12. gibt es ein buntes Silvester-Farbschema. Wer Weihnachten gewählt hat, bekommt es automatisch.' },
    ],
  },
  {
    id: '2026-12-10-fixes-3',
    date: '2026-12-10',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '🎮', title: 'Minispiele immer aktuell', text: 'Es wird jetzt zuverlässig angezeigt, wenn du dran bist, ohne die App neu zu starten.' },
      { icon: '🎤', title: 'Sprachnachrichten', text: 'Das Mikro startet ohne Verzögerung, der Knopf bleibt nicht mehr hängen oder verschoben, und leere Aufnahmen gibt es nicht mehr. Gilt im Chat und im Social Hub.' },
      { icon: '💬', title: 'Chat flüssiger', text: 'Nachrichten kommen nach dem Zurückkehren in die App sofort an, und Bilder, Videos und Sticker flackern nicht mehr.' },
      { icon: '✊', title: 'Duell-Einsätze', text: 'Die Einsatz-Vorschläge lassen sich jetzt antippen, der gewählte Einsatz wird markiert.' },
    ],
  },
  {
    id: '2026-12-10-neu-spiele',
    date: '2026-12-10',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '🎮', title: 'Minispiele im Privatchat', text: 'Im Privatchat über ＋ → 🎮 Minispiel spielst du gegen deine Mitbewohner:innen. Wer dran ist, bekommt eine Mitteilung.' },
      { icon: '❌', title: 'Tic-Tac-Toe', text: 'Der Klassiker: drei in eine Reihe.' },
      { icon: '🎨', title: '4 Farben', text: 'Unser eigenes Kartenspiel: Farbe oder Zahl bedienen, mit +2, Pause, Geschenk und Farbwahl. Wer zuerst alle Karten los ist, gewinnt.' },
      { icon: '🧩', title: 'Emoji-Rätsel', text: 'Beschreibe einen Begriff nur mit Emojis. Die andere Person hat 3 Versuche.' },
      { icon: '✊', title: 'Schnick-Schnack-Duell', text: 'Schere, Stein, Papier bis 2 Siege, auf Wunsch mit Einsatz wie „Verlierer bringt den Müll raus“.' },
    ],
  },
  {
    id: '2026-12-07-fixes-2',
    date: '2026-12-07',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '👥', title: 'Aufgaben für alle', text: 'Beim Anlegen wählst du: „👥 Alle ihren Teil“ (z. B. Haus wischen) ist erst erledigt, wenn jede:r abgehakt hat. „🙋 Eine:r für alle“ (z. B. Glühbirne wechseln) reicht einmal. Tippe die Aufgabe an, um zu sehen, wer noch fehlt.', act: 'tab', v: 'tasks', btn: 'Zu den Aufgaben' },
    ],
  },
  {
    id: '2026-12-07-neu-termine',
    date: '2026-12-07',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '📅', title: 'Neuer Reiter: Termine', text: 'In der Navigationsleiste gibt es jetzt den Reiter „Termine“ mit dem Kalender-Symbol. Dort tragt ihr gemeinsame Termine fürs Haus ein, zum Beispiel Hausversammlung, Handwerker oder Ablesung, und du kannst auch deine persönlichen Termine festhalten. Gemeinsame Termine sehen alle und bekommen beim Eintragen eine Mitteilung. Persönliche Termine siehst nur du.', act: 'tab', v: 'termine', btn: 'Zu den Terminen' },
      { icon: '🗓️', title: 'Monatskalender und Übersicht', text: 'Im Kalender zeigen farbige Punkte, an welchen Tagen etwas ansteht: in der App-Farbe für gemeinsame, lila für persönliche Termine. Tippe auf einen Tag, um seine Termine zu sehen oder direkt einen neuen einzutragen. Darunter siehst du alles sortiert nach Heute, Morgen, Nächste 7 Tage und Später. Oben filterst du nach Alle, Gemeinsam oder Persönlich.' },
      { icon: '⏰', title: 'Erinnerungen', text: 'Zu jedem Termin kannst du eine Erinnerung wählen: 15 Minuten vorher, 1 Stunde vorher oder am Vortag um 18 Uhr. Bei gemeinsamen Terminen werden alle erinnert, bei persönlichen nur du. Mit „Kalender“ übernimmst du einen Termin außerdem in deinen Handykalender. Die Mitteilungen zu Terminen kannst du unter Mitteilungen einzeln ausschalten.' },
    ],
  },
  {
    id: '2026-12-07-fixes',
    date: '2026-12-07',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '🔍', title: 'Linse in der Navigationsleiste', text: 'Wenn du die Linse in der Navigationsleiste ein Stück gezogen und auf demselben Reiter wieder losgelassen hast, blieb sie manchmal halb zwischen zwei Symbolen stehen. Jetzt rastet sie nach jedem Ziehen wieder sauber auf ihrem Reiter ein.' },
      { icon: '📅', title: 'Termine auf der Startseite', text: 'Deine nächsten Termine siehst du jetzt immer auf der Startseite direkt unter „Deine Aufgaben“, gemeinsame und persönliche. Mit „Mehr anzeigen“ siehst du weitere, und über „Kalender“ kommst du direkt zum Reiter Termine.', act: 'tab', v: 'home', btn: 'Zur Übersicht' },
    ],
  },
  {
    id: '2026-12-06-neu-alltag-4',
    date: '2026-12-06',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '👋', title: 'Anstupsen', text: 'Ab sofort kannst du deine Mitbewohner:innen anstupsen. Tippe im Bereich Haus neben einer Person auf 👋 oder öffne ihr Profil und tippe auf „Anstupsen“. Sie bekommt dann sofort eine Mitteilung, dass du sie angestupst hast, und kann dir mit einem Tipp darauf direkt antworten. Wer keine Anstupser bekommen möchte, kann sie unter Mitteilungen ausschalten.', act: 'tab', v: 'house', btn: 'Zu den Mitbewohner:innen' },
      { icon: '🛒', title: 'Gemeinsame Einkaufsliste', text: 'Fürs Haus fehlt etwas, zum Beispiel Streusalz für den Winter, eine Glühbirne fürs Treppenhaus oder Putzmittel für den Flur? Setz es einfach auf die gemeinsame Einkaufsliste auf der Startseite. Wer es besorgt, hakt es ab, und alle sehen sofort, was noch fehlt.' },
      { icon: '🔒', title: 'Private Einkaufslisten', text: 'Du möchtest eine Liste nur für dich oder ihr wollt zu zweit oder in kleiner Runde einkaufen? Lege unter der Einkaufsliste auf der Startseite eine private Einkaufsliste an und wähle „Nur für mich“ oder die Personen, mit denen du sie teilen möchtest. Im Privatchat geht es auch über den Plus-Knopf mit „Private Einkaufsliste“. Nur ihr seht die Liste und bekommt Bescheid, wenn etwas dazukommt. Deine eigene Liste sieht niemand außer dir.', act: 'shop-private-new', btn: 'Private Einkaufsliste anlegen' },
      { icon: '🏝️', title: 'Abwesenheit und Urlaub', text: 'Unter Haus, „Abwesenheit / Urlaub“ trägst du ein, wann du weg bist. In der Zeit überspringen dich die Müll-Reihenfolge und reihum weitergegebene Aufgaben automatisch, du bekommst keine Müll-Erinnerungen, und alle sehen, bis wann du weg bist.' },
      { icon: '📦', title: 'Paket angenommen', text: 'Du hast ein Paket für jemanden angenommen und ins Haus gelegt? Gib mit dem Knopf hier direkt Bescheid oder tippe im Profil der Person oder im Privatchat beim Plus-Knopf auf „Paket angenommen“. Sie bekommt sofort eine Mitteilung, dass ihr Paket angenommen wurde und im Haus liegt.', act: 'parcel', btn: 'Paket angenommen, jetzt Bescheid geben' },
      { icon: '📦', title: 'Pakete im Haus', text: 'Auf der Startseite siehst du jetzt jederzeit, welche Pakete gerade im Haus liegen und für wen. Liegt eins für dich da, bekommst du dort einen Hinweis. Hast du es geholt, tippe auf „Abgeholt“, dann verschwindet es aus der Liste und die Person, die es angenommen hat, bekommt Bescheid.', act: 'tab', v: 'home', btn: 'Zur Übersicht' },
      { icon: '🔁', title: 'Verleih-Liste', text: 'Unter Haus findest du die neue Verleih-Liste. Trag ein, was du verliehen oder dir geliehen hast, zum Beispiel Bohrmaschine, Leiter oder Raclette. Nach einer Woche erinnert die App automatisch ans Zurückgeben.' },
      { icon: '🎂', title: 'Geburtstage', text: 'Trag unter Haus, „Mein Geburtstag“ deinen Geburtstag ein. Alle werden am Vortag und am Tag selbst erinnert, auf der Startseite siehst du alle Geburtstage mit Countdown, und an deinem Geburtstag regnet es Konfetti, wenn du die App öffnest. 🎉', act: 'bday-set', btn: 'Jetzt Geburtstag eintragen' },
      { icon: '🏆', title: 'Wochen-Champion', text: 'Für jede erledigte Aufgabe und jede rausgestellte Tonne gibt es einen Punkt. Auf der Startseite siehst du, wer diese Woche vorne liegt. Wer holt sich den Pokal?' },
      { icon: '📊', title: 'Wochenrückblick', text: 'Jeden Sonntagabend bekommt ihr eine Mitteilung mit eurer Woche: wie viele Aufgaben erledigt, Tonnen rausgestellt und Beiträge geschrieben wurden, und wer der Wochen-Champion ist.' },
    ],
  },
  {
    id: '2026-12-03-fixes',
    date: '2026-12-03',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '🛡️', title: 'Stabiler als je zuvor', text: 'Die App ist jetzt gegen Abstürze abgesichert. Sollte auf einer Seite doch einmal etwas schiefgehen, läuft der Rest der App einfach weiter und du kannst die Seite mit einem Tipp neu laden. Auch unvollständige oder beschädigte Einträge, zum Beispiel ein abgebrochenes Speichern, bringen keine Seite mehr durcheinander.' },
      { icon: '🧠', title: 'Weniger Speicher für Fotos und Videos', text: 'Geöffnete Fotos und Videos belegen jetzt nur noch begrenzt Arbeitsspeicher. Vorher konnte sich das bei vielen Videos aufsummieren, sodass das iPhone die App neu laden musste.' },
      { icon: '⚡', title: 'Social Hub und Chats schneller', text: 'Der Social Hub zeigt zuerst die neuesten 25 Beiträge, lange Privatchats die letzten 80 Nachrichten. Ältere lädst du mit einem Tipp auf „Ältere Beiträge anzeigen“ oder „Ältere Nachrichten anzeigen“ nach. So bleibt alles flüssig, auch wenn sich über die Monate viel angesammelt hat. Tabwechsel und Scrollen sind spürbar schneller geworden.' },
      { icon: '↩️', title: 'Sprung zu älteren Zitaten', text: 'Tippst du im Privatchat auf eine zitierte Nachricht, die schon länger her ist, wird sie jetzt automatisch nachgeladen und angezeigt.' },
    ],
  },
  {
    id: '2026-12-02-neu-gifs',
    date: '2026-12-02',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '🎞️', title: 'GIFs senden', text: 'Ab sofort kannst du GIFs verschicken. Such dir das passende GIF über die GIF-Suche aus, nimm eins aus deiner Handygalerie oder füge es direkt aus deiner Handy-Tastatur ein. Im Privatchat tippst du unten auf den GIF-Knopf neben dem Sticker-Symbol, GIFs aus deiner Galerie gehen dort auch über den Foto-Knopf. Beim Erstellen eines Beitrags im Social Hub tippst du auf „GIF“ oder fügst GIFs aus deiner Galerie über „Fotos / Videos“ hinzu, auch zusammen mit Fotos und Videos. Und in den Kommentaren eines Beitrags antwortest du über den GIF-Knopf neben dem Sticker-Symbol mit einem GIF.' },
    ],
  },
  {
    id: '2026-12-02-fixes',
    date: '2026-12-02',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '➕', title: 'Mehr Platz im Privatchat', text: 'Foto oder Video, GIF, Sticker und Aufgabe zuteilen findest du jetzt gesammelt hinter dem neuen Plus-Knopf unten links im Chat. Einfach antippen und auswählen, was du senden möchtest. So hat das Eingabefeld für deine Nachrichten deutlich mehr Platz.' },
    ],
  },
  {
    id: '2026-11-30-fixes',
    date: '2026-11-30',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '🗂️', title: 'Fotos und Videos nach 4 Wochen', text: 'Fotos und Videos in Beiträgen und Privatchats werden jetzt nach 4 Wochen automatisch aus der App gelöscht. Das spart Speicher, damit die App schnell bleibt und genug Platz für Neues hat. Der Text des Beitrags oder der Nachricht bleibt natürlich erhalten. Möchtest du ein Foto oder Video behalten, speichere es einfach rechtzeitig auf deinem Gerät.' },
    ],
  },
  {
    id: '2026-11-29-neu-icon',
    date: '2026-11-29',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '🏠', title: 'Neues App-Icon', text: 'Die App hat ein neues Icon bekommen: ein edles Tagebuch mit Kalender, Füller und goldenem Häuschen. Da das Vermietertagebuch eine Web-App ist, kann sich das Icon auf deinem Homescreen leider nicht automatisch aktualisieren. Damit du das neue Icon siehst, entferne die App einmal von deinem Homescreen und füge sie danach neu hinzu. Auf dem iPhone und iPad geht das in Safari über Teilen und „Zum Home-Bildschirm“. Halte dafür am besten den Einladungslink bereit, falls du dich danach erneut mit deinem Haus verbinden musst.' },
    ],
  },
  {
    id: '2026-11-29-fixes-2',
    date: '2026-11-29',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '⚡', title: 'Die App läuft flüssiger', text: 'Die App zeichnet Seiten nur noch neu, wenn sich wirklich etwas geändert hat. Uhrzeiten und Daten werden schneller berechnet und die Navigationsleiste misst sich nicht mehr ständig neu aus. Dadurch fühlen sich Tabwechsel, Scrollen und Chats spürbar geschmeidiger an, besonders auf älteren Handys.' },
      { icon: '📨', title: 'Kein versehentliches Senden', text: 'Im Privatchat wird eine Nachricht nur noch gesendet, wenn du den Senden-Knopf wirklich antippst. Wischt oder scrollst du dabei vom Knopf weg, passiert nichts mehr.' },
      { icon: '🔔', title: 'Mitteilungen bleiben an', text: 'Mitteilungen sind jetzt für alle standardmäßig eingeschaltet und deine Einstellungen werden für dein Profil gesichert. Fügst du die App neu zum Homescreen hinzu, werden sie automatisch übernommen. Auf Android geht das meist ganz ohne Nachfragen. Auf dem iPhone und iPad musst du nur einmal kurz auf „Erlauben“ tippen, weil Apple das bei jeder neu hinzugefügten App verlangt.' },
      { icon: '🗓️', title: 'Startanimation im neuen Look', text: 'Die Startanimation passt jetzt zum neuen App-Icon: ein dunkelblaues Tagebuch mit goldenen Ringen, einem Füller, der die Zeilen schreibt, und einem goldenen Lesezeichen. Der Schneefall bleibt natürlich.' },
    ],
  },
  {
    id: '2026-11-25-mic',
    date: '2026-11-25',
    label: '❗ Wichtiges',
    items: [
      { icon: '🎤', title: 'Mikrofon auf iPhone & iPad dauerhaft erlauben', text: 'Damit du beim Aufnehmen von Sprachnachrichten nicht nach jedem App-Start erneut nach dem Mikrofon gefragt wirst, stell es auf deinem iPhone oder iPad in den Einstellungen auf „Erlauben“: Einstellungen › Apps › Safari › Einstellungen für Websites › Mikrofon › Erlauben. Bei älteren iOS- und iPadOS-Versionen findest du Safari direkt in der Liste der Einstellungen.' },
      { icon: '🔒', title: 'Schütze dein Profil mit einer PIN', text: 'Ab sofort kannst du dein Profil mit einer persönlichen PIN aus 4 bis 8 Ziffern schützen, die du dir selbst aussuchst. Dann kann niemand mehr versehentlich in dein Profil wechseln. Du findest die Einstellung unter „Profil wechseln“. Die Einstellung ist freiwillig, aber sie schützt deine Privatsphäre, zum Beispiel deine Privatchats.', act: 'switch-user', btn: 'PIN festlegen' },
    ],
  },
  {
    id: '2026-11-25-neu-xmas',
    date: '2026-11-25',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '✨', title: 'Sticker automatisch ausschneiden', text: 'Beim Erstellen eines Stickers gibt es jetzt die Option „Auto“: Tippe einfach auf das Motiv und die App schneidet es automatisch aus. Die Erkennung läuft direkt auf deinem Handy, deine Fotos werden nirgends hochgeladen.' },
      { icon: '🔍', title: 'Lupe beim Ausschneiden', text: 'Wenn du einen Sticker frei mit dem Finger ausschneidest, zeigt dir jetzt eine Lupe die Stelle unter deinem Finger vergrößert. So siehst du genau, wo du schneidest. Kommt dein Finger in die Nähe der Lupe, springt sie in die andere Ecke.' },
      { icon: '🎤', title: 'Sprachnachrichten gedrückt halten', text: 'Im Privatchat kannst du den Mikrofon-Knopf jetzt gedrückt halten, um eine Sprachnachricht aufzunehmen. Loslassen sendet sie, nach links wischen bricht ab. Wischst du nach oben, rastet die Aufnahme ein und du kannst freihändig weitersprechen.' },
    ],
  },
  {
    id: '2026-11-25-fixes-sticker',
    date: '2026-11-25',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '🧩', title: 'Sticker-Sammlung aufgeräumt', text: 'Deine Sticker reihen sich jetzt lückenlos aneinander, jeder in seinem eigenen Format. Es entstehen keine großen Abstände oder unterschiedlich gestreckten Kacheln mehr.' },
      { icon: '💬', title: 'Privatchats öffnen ganz unten', text: 'Beim Öffnen eines Privatchats siehst du jetzt immer sofort die neueste Nachricht. Vorher landete die Ansicht manchmal mittendrin, weil Sticker und Bilder erst etwas später geladen wurden.' },
      { icon: '🗑️', title: 'Kein versehentliches Abhaken', text: 'Auf der Startseite lassen sich Tonnen nicht mehr als rausgestellt markieren, weil man den Knopf zu leicht versehentlich getroffen hat. Abhaken geht jetzt im Bereich Müll.', act: 'tab', v: 'trash', btn: 'Zum Abholplan' },
      { icon: '✅', title: 'Aufgaben auf der Startseite', text: 'Auch Aufgaben lassen sich auf der Startseite nicht mehr abhaken, weil das oft versehentlich passiert ist. Abhaken geht jetzt im Bereich Aufgaben.', act: 'tab', v: 'tasks', btn: 'Zu den Aufgaben' },
      { icon: '🌟', title: 'Sticker in Kommentaren', text: 'Sticker in Kommentaren werden jetzt platzsparend gespeichert. Vorher konnte das Speichern bei Beiträgen mit vielen Sticker-Kommentaren fehlschlagen.' },
      { icon: '👆', title: 'Sticker gedrückt halten', text: 'Langes Drücken auf einen Sticker öffnet jetzt zuverlässig das Menü der App statt des Bild-Menüs vom iPhone.' },
    ],
  },
  {
    id: '2026-11-24-neu',
    date: '2026-11-24',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '✅', title: 'Erledigte Tonnen im Überblick', text: 'Unter Müll gibt es jetzt den Reiter „Erledigt“. Dort siehst du alle Tonnen, die bereits rausgestellt wurden: wann, von wem und wer es insgesamt wie oft gemacht hat.', act: 'tab', v: 'trash', btn: 'Zum Abholplan' },
    ],
  },
  {
    id: '2026-11-23-sticker-pin',
    date: '2026-11-23',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '🌟', title: 'Eigene Sticker im Privatchat', text: 'Mach aus deinen Fotos eigene Sticker: als Kreis, Quadrat oder Herz zuschneiden oder frei mit dem Finger ausschneiden, auf Wunsch mit weißem Rand. Tippe im Privatchat auf das Sticker-Symbol, um sie zu erstellen und zu senden. Sticker, die du bekommst, kannst du gedrückt halten und speichern.' },
      { icon: '⌨️', title: 'Sticker aus der Tastatur', text: 'Sticker und Bilder aus deiner Tastatur kannst du jetzt direkt im Privatchat versenden. Einfach im Eingabefeld auswählen.' },
      { icon: '💬', title: 'Kommentare antworten & reagieren', text: 'Auf Kommentare kannst du jetzt direkt antworten, sie mit ❤️ liken oder mit einem Emoji darauf reagieren.', act: 'tab', v: 'board', btn: 'Zum Social Hub' },
      { icon: '🎄', title: 'Farbschema „Weihnachten“', text: 'Festliches Farbschema in Weihnachtsrot, Tannengrün und warmem Gold, nur bis zum 26. Dezember. 💡 Tipp: Am schönsten wirkt es, wenn die App auf „Dunkel“ eingestellt ist.', act: 'tab', v: 'house', btn: 'Farbschema wählen' },
      { icon: '❄️', title: 'Es schneit', text: 'In der ganzen App rieselt jetzt bis zum 26. Dezember leise Schnee.' },
      { icon: '🎅', title: 'Weihnachtsmützen', text: 'Passend zum Winter trägt jedes Profilbild bis zum 26. Dezember eine kleine Weihnachtsmütze.', act: 'tab', v: 'house', btn: 'Mitbewohner:innen ansehen' },
    ],
  },
  {
    id: '2026-11-23-fixes',
    date: '2026-11-23',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '🧭', title: 'Navigationsleiste auf iPad & PC', text: 'Auf iPads, Tablets und PCs sitzt die Navigationsleiste jetzt senkrecht am rechten Rand, mittig und ohne etwas zu verdecken. Auf Handys bleibt sie unten.' },
      { icon: '🫧', title: 'Sanfter Übergang mit Tastatur', text: 'Wenn die Tastatur hochfährt, gleitet das Fenster jetzt weich nach oben, statt aufzuploppen.' },
      { icon: '👤', title: 'Profil öffnen', text: 'Das Fenster „Mein Profil“ verschiebt sich beim ersten Öffnen nicht mehr.' },
      { icon: '👆', title: 'Scrollen in „Mein Profil“', text: 'In den Profileinstellungen kann man jetzt überall scrollen, auch wenn der Finger auf der Emoji- oder Farbauswahl aufsetzt.' },
      { icon: '🧭', title: 'Fenster & Navigationsleiste', text: 'Fenster überlappen die Navigationsleiste nicht mehr. Sie bleibt darunter immer frei sichtbar.' },
      { icon: '⌨️', title: 'Fenster beim Tippen', text: 'Beim Kommentieren rutscht das Fenster auf dem iPhone nicht mehr ganz nach oben, sondern bleibt direkt über der Tastatur.' },
      { icon: '💬', title: 'Kommentare linksbündig', text: 'Der neueste Kommentar unter einem Beitrag steht wieder links statt mittig.' },
    ],
  },
  {
    id: '2026-11-15-fixes-5',
    date: '2026-11-15',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '↩️', title: 'Zurück-Taste', text: 'Auf Android schließen Zurück-Taste und Zurück-Geste jetzt nur das offene Fenster statt die ganze App.' },
      { icon: '🔁', title: 'Monatliche Aufgaben', text: 'Aufgaben am 29., 30. oder 31. springen nicht mehr in den Folgemonat. Im Februar ist dann einfach der letzte Tag dran.' },
      { icon: '🧭', title: 'Navigationsleiste', text: 'Bleibt auf allen Geräten beim Scrollen bis ans Seitenende fest an ihrem Platz.' },
      { icon: '✂️', title: 'Nichts mehr abgeschnitten', text: '„Alle / wer Zeit hat“ bei neuen Aufgaben und „überfällig“ bei „Wer hat was zu tun?“ sind wieder ganz lesbar.' },
      { icon: '💬', title: 'Kommentare stabiler', text: 'Ältere Einträge ohne Uhrzeit bringen das Kommentarfenster nicht mehr zum Absturz.' },
    ],
  },
  {
    id: '2026-11-13-everyone',
    date: '2026-11-13',
    label: '✨ Neue Funktionen',
    items: [
      { icon: '📣', title: '@everyone', text: 'Markiere in Beiträgen und Kommentaren mit @everyone alle auf einmal. So weiß jede:r, dass alle gemeint sind.', act: 'compose', v: 'post', btn: 'Beitrag schreiben' },
      { icon: '✍️', title: 'Schnell gefunden', text: 'Einfach „@“ tippen, dann steht @everyone ganz oben in den Vorschlägen (auch bei „@alle“).' },
      { icon: '🔔', title: 'Alle bekommen Bescheid', text: 'Bei @everyone geht an alle im Haus eine Mitteilung mit dem Anfang des Beitrags.' },
      { icon: '🐞', title: 'Bugs melden', text: 'Etwas funktioniert nicht? Melde es direkt auf der Startseite unter „Wünsche & Anregungen“.', act: 'fb-new', v: 'bug', btn: 'Bug melden' },
      { icon: '💡', title: 'Wünsche äußern', text: 'Dir fehlt eine Funktion? Schreib sie auf, sie landet direkt bei Nico zum Umsetzen.', act: 'fb-new', v: 'wish', btn: 'Wunsch äußern' },
      { icon: '🔒', title: 'Nur für dich sichtbar', text: 'Deine Meldungen siehst nur du. Du bekommst Bescheid, sobald sie in Arbeit oder erledigt sind.', act: 'fb-list', btn: 'Meine Meldungen' },
      { icon: '🔒', title: 'Dein Profil gehört dir', text: 'Name, Bild, Farbe und Stockwerk kann jetzt nur noch jede:r im eigenen Profil ändern.', act: 'profile', btn: 'Mein Profil' },
      { icon: '👤', title: 'Profile ansehen', text: 'Tippe unter „Haus“ auf eine Person: Profilbild, Stockwerk und Online-Status. Nachricht und Aufgabe gehen mit einem Tipp.', act: 'tab', v: 'house', btn: 'Zu den Mitbewohner:innen' },
      { icon: '🏷️', title: 'Spitznamen bleiben', text: 'Eigene Spitznamen für andere kannst du weiterhin im jeweiligen Profil vergeben. Nur du siehst sie.' },
      { icon: '💬', title: 'Privatnachrichten', text: 'Schreibt euch privat mit Text oder Sprachnachricht. Nur ihr beide seht den Chat.', act: 'dms', btn: 'Nachrichten öffnen' },
      { icon: '📋', title: 'Aufgaben zuteilen', text: 'Im Chat mit ☑️ eine Aufgabe für dein Gegenüber anlegen. Sie kann direkt dort abgehakt werden.' },
      { icon: '🏠', title: 'Wer wohnt wo?', text: 'Unter „Haus“ seht ihr alle nach Stockwerk, vom 1. OG bis in den Keller.', act: 'tab', v: 'house', btn: 'Ansehen' },
    ],
  },
  {
    id: '2026-11-13-fixes-4',
    date: '2026-11-13',
    label: '🛠️ Bug-Fixes',
    items: [
      { icon: '🫧', title: 'Fenster als Blase', text: 'Beiträge, Aufgaben, Kommentare & Co. öffnen sich jetzt als schwebende Blase.' },
      { icon: '📱', title: 'Kein schwarzer Balken', text: 'Nach dem Tippen oder Markieren bleibt unten am iPhone kein schwarzer Streifen mehr stehen.' },
      { icon: '🖥️', title: 'Auf allen Geräten', text: 'Gleiches Aussehen auf Handy, Tablet und PC, mit sanftem Ein- und Ausblenden.' },
      { icon: '🖼️', title: 'Kein Flackern mehr', text: 'Profilbilder blitzen beim Schieben der Regler auf keinem Gerät mehr gelb auf.' },
      { icon: '🔒', title: 'Private Aufgaben', text: 'Im Privatchat zugeteilte Aufgaben sehen nur noch ihr beide, genauso wie die Mitteilungen dazu.' },
      { icon: '🏷️', title: 'Erkennbar', text: 'Private Aufgaben tragen in der Liste ein „🔒 Privat“. Beim Anlegen lässt sich das auch selbst einschalten.', act: 'tab', v: 'tasks', btn: 'Zu den Aufgaben' },
      { icon: '🫳', title: 'Gedrückt halten', text: 'Nachricht im Chat gedrückt halten öffnet ein kompaktes Menü: reagieren, antworten, kopieren, löschen.' },
      { icon: '↪️', title: 'Zur zitierten Nachricht', text: 'Eine Antwort antippen springt direkt zur Nachricht, auf die geantwortet wurde.' },
      { icon: '🏷️', title: 'Spitznamen', text: 'Im Profil einer Person einen eigenen Spitznamen speichern. Nur du siehst ihn.', act: 'tab', v: 'house', btn: 'Zu den Mitbewohner:innen' },
      { icon: '⏩', title: 'Sprachnachrichten spulen', text: 'Auf der Tonspur tippen oder mit dem Finger ziehen, vor und zurück, wie du willst.' },
      { icon: '↩️', title: 'Antworten per Wischen', text: 'Im Privatchat eine Nachricht nach rechts wischen, um direkt darauf zu antworten.' },
      { icon: '😍', title: 'Reaktionen & Medien im Chat', text: 'Nachricht antippen und mit Emoji reagieren. Außerdem könnt ihr euch jetzt Fotos und Videos schicken.', act: 'dms', btn: 'Nachrichten öffnen' },
    ],
  },
];
