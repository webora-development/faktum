// Sprache: Deutsch oder Englisch. Gewählt wird über den DE/EN-Knopf oben, gemerkt in localStorage.
// Beim ersten Start entscheidet die Browsersprache. Inhalte (Fakten, Quiz, Mythen) tragen ihre englische
// Fassung im Feld "en" – fehlt sie, wird der Eintrag im englischen Modus ausgeblendet.
window.LANG = localStorage.getItem("faktum-lang") || (/^de\b/i.test(navigator.language || "") ? "de" : "en");
window.LOCALE = LANG === "en" ? "en-US" : "de-DE";

const STRINGS = {
  de: {
    title: "faktum – jeden Tag schlauer",
    streakAria: "Serie", bellAria: "Benachrichtigungen", shuffleAria: "Neu mischen", catsAria: "Kategorien",
    langAria: "Switch to English", langBtn: "EN",
    mythTitle: "Mythos oder Fakt?", quizTitle: "Quiz", quizSub: "Was hast du behalten?",
    savedTitle: "Gespeichert", savedEmpty: "Noch nichts gespeichert. Tippe auf das Lesezeichen unter einem Fakt.", savedSearch: "Gespeicherte Fakten durchsuchen", allCats: "Alle", savedNone: "Nichts gefunden für „{q}“.", savedNoneCat: "Hier ist nichts gespeichert.",
    tabFeed: "Feed", tabQuiz: "Quiz", tabMyth: "Mythos oder Fakt", tabSaved: "Gespeichert",
    all: "Alle", day: "Tag", days: "Tage", daysDat: "Tagen",
    bc: "{n} vor Christus", yearsAgo: "Heute vor {n} Jahren · {y}",
    doneStreak: "🔥 Erledigt – {n} {d} am Stück", learnBtn: "✓ Gelernt – Serie weiterführen",
    streakStart: "Serie gestartet! Komm morgen wieder.", streakRecord: "Neuer Rekord: {n} Tage!", streakN: "{n} Tage am Stück!",
    streakAriaN: "Serie: {n} Tage", streakInfoDone: "🔥 {n} {d} am Stück · Rekord {b}",
    streakInfoRisk: "Noch nicht gelernt heute – sonst reißt deine Serie von {n} Tagen",
    streakInfoNone: "Lerne den Fakt des Tages oder schaffe die Mythos-Runde, um eine Serie zu starten",
    endFrom: " aus „{c}“", endSeen: "Du hast alle {n} Beiträge{w} gesehen", endTomorrow: "Morgen früh kommen neue Fakten dazu.", again: "Nochmal von vorn",
    newBadge: "NEU", source: "Quelle", daily: "★ Fakt des Tages · {d}", factNo: "Nr. {n}",
    save: "Speichern", more: "… mehr",
    saved: "Gespeichert", removed: "Entfernt", undo: "Rückgängig", shuffled: "Neu gemischt",
    quizSure: "Sitzt! Wir fragen erst in {n} Tagen wieder.", quizNext: "Nächste Wiederholung in {n} {d}.", quizTomorrow: "Kommt morgen nochmal dran.",
    right: "Richtig!", notQuite: "Nicht ganz.", next: "Weiter →",
    quickQuiz: "Kurz-Quiz", remember: "Erinnerst du dich?",
    statRead: "gelesen", statSure: "sicher gemerkt", statDue: "heute fällig", freePractice: "Freies Üben",
    nothingTitle: "Noch nichts zum Abfragen", nothingText: "Lies ein paar Fakten im Feed. Danach fragen wir dich hier ab, damit sie hängen bleiben.",
    xOfY: "{r} von {n} richtig.", practiceDone: "Übungsrunde fertig", allRepeated: "Alles wiederholt",
    dueTomorrow1: "Morgen ist 1 Frage fällig.", dueTomorrowN: "Morgen sind {n} Fragen fällig.",
    keepReading: "Lies im Feed weiter – neue Fakten kommen dann hier dran.", freeBtn: "Freies Üben (10 Fragen)",
    noConnection: "Gerade keine Verbindung. Versuch es gleich nochmal.",
    mythToday: "Heute <b>{r} von {n}</b> richtig", mythTodayN: "Heute <b>{n} Aussagen</b>",
    mythTotal: "Insgesamt {r} von {n} richtig ({p} %)", mythIntro: "Fünf Aussagen pro Tag – um Mitternacht kommt eine neue Runde.",
    ofN: "{i} von {n}", fact: "Fakt", myth: "Mythos", missed: "Leider daneben.",
    finishRound: "Runde abschließen →", nextClaim: "Nächste Aussage →", btnMyth: "✗ Mythos", btnFact: "✓ Fakt",
    perfect: "Perfekt, alles richtig!", strong: "Stark!", good: "Gut gemacht!", tomorrowBetter: "Morgen klappt es besser!",
    roundDone: "Die Tagesrunde ist geschafft{s}.", streakSuffix: " · 🔥 {n} {d} am Stück", newRoundIn: "Neue Runde in",
    countdown: "{h} Std. {m} Min. {s} Sek.",
    bellOff: "Benachrichtigungen ausschalten", bellOn: "Benachrichtigungen einschalten",
    iosHome: "Öffne faktum über das Icon auf dem Home-Bildschirm", iosOld: "Braucht iOS 16.4 oder neuer (du hast {v})",
    noPush: "Dieser Browser kann keine Benachrichtigungen", pushOff: "Benachrichtigungen aus", pushDenied: "Benachrichtigungen sind nicht erlaubt",
    pushOn: "Benachrichtigungen an", pushFail: "Hat nicht geklappt – bitte später nochmal",
    freshToday: "{n} neue Beiträge heute",
  },
  en: {
    title: "faktum – smarter every day",
    streakAria: "Streak", bellAria: "Notifications", shuffleAria: "Shuffle", catsAria: "Categories",
    langAria: "Auf Deutsch umschalten", langBtn: "DE",
    mythTitle: "Myth or Fact?", quizTitle: "Quiz", quizSub: "What do you remember?",
    savedTitle: "Saved", savedEmpty: "Nothing saved yet. Tap the bookmark below a fact.", savedSearch: "Search saved facts", allCats: "All", savedNone: "Nothing found for “{q}”.", savedNoneCat: "Nothing saved here.",
    tabFeed: "Feed", tabQuiz: "Quiz", tabMyth: "Myth or Fact", tabSaved: "Saved",
    all: "All", day: "day", days: "days", daysDat: "days",
    bc: "{n} BC", yearsAgo: "{n} years ago today · {y}",
    doneStreak: "🔥 Done – {n} {d} in a row", learnBtn: "✓ Learned – keep your streak",
    streakStart: "Streak started! Come back tomorrow.", streakRecord: "New record: {n} days!", streakN: "{n} days in a row!",
    streakAriaN: "Streak: {n} days", streakInfoDone: "🔥 {n} {d} in a row · Best {b}",
    streakInfoRisk: "Not learned yet today – or your {n}-day streak breaks",
    streakInfoNone: "Learn the fact of the day or finish the myth round to start a streak",
    endFrom: " from “{c}”", endSeen: "You've seen all {n} posts{w}", endTomorrow: "New facts arrive tomorrow morning.", again: "Start over",
    newBadge: "NEW", source: "Source", daily: "★ Fact of the day · {d}", factNo: "No. {n}",
    save: "Save", more: "… more",
    saved: "Saved", removed: "Removed", undo: "Undo", shuffled: "Shuffled",
    quizSure: "Got it! We'll ask again in {n} days.", quizNext: "Next review in {n} {d}.", quizTomorrow: "You'll get this one again tomorrow.",
    right: "Correct!", notQuite: "Not quite.", next: "Next →",
    quickQuiz: "Quick quiz", remember: "Do you remember?",
    statRead: "read", statSure: "memorized", statDue: "due today", freePractice: "Free practice",
    nothingTitle: "Nothing to quiz yet", nothingText: "Read a few facts in the feed. Then we'll quiz you here so they stick.",
    xOfY: "{r} of {n} correct.", practiceDone: "Practice round done", allRepeated: "All reviewed",
    dueTomorrow1: "1 question is due tomorrow.", dueTomorrowN: "{n} questions are due tomorrow.",
    keepReading: "Keep reading the feed – new facts will show up here.", freeBtn: "Free practice (10 questions)",
    noConnection: "No connection right now. Try again in a moment.",
    mythToday: "Today <b>{r} of {n}</b> correct", mythTodayN: "Today <b>{n} statements</b>",
    mythTotal: "Overall {r} of {n} correct ({p}%)", mythIntro: "Five statements a day – a new round starts at midnight.",
    ofN: "{i} of {n}", fact: "Fact", myth: "Myth", missed: "Sorry, wrong.",
    finishRound: "Finish round →", nextClaim: "Next statement →", btnMyth: "✗ Myth", btnFact: "✓ Fact",
    perfect: "Perfect, all correct!", strong: "Great!", good: "Well done!", tomorrowBetter: "Better luck tomorrow!",
    roundDone: "Today's round is done{s}.", streakSuffix: " · 🔥 {n} {d} in a row", newRoundIn: "New round in",
    countdown: "{h} h {m} min {s} s",
    bellOff: "Turn off notifications", bellOn: "Turn on notifications",
    iosHome: "Open faktum from the icon on your home screen", iosOld: "Requires iOS 16.4 or newer (you have {v})",
    noPush: "This browser doesn't support notifications", pushOff: "Notifications off", pushDenied: "Notifications aren't allowed",
    pushOn: "Notifications on", pushFail: "That didn't work – please try again later",
    freshToday: "{n} new posts today",
  },
};

// t("key", { n: 3 }) – Platzhalter {n} werden ersetzt
window.t = (key, vars = {}) =>
  (STRINGS[LANG][key] ?? STRINGS.de[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));

// Eintrag in der gewählten Sprache: englische Felder über die deutschen legen
window.localize = (x) => (LANG === "en" ? (x.en ? { ...x, ...x.en } : null) : x);

window.setLang = (lang) => { localStorage.setItem("faktum-lang", lang); location.reload(); };

// Feste Texte in index.html: data-i18n (Text) und data-i18n-aria (aria-label)
document.documentElement.lang = LANG;
document.title = t("title");
document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
document.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
document.querySelectorAll("[data-i18n-aria]").forEach((el) => el.setAttribute("aria-label", t(el.dataset.i18nAria)));
