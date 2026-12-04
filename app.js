// faktum – Feed-Logik.
// Daten: facts.json (eigene, geprüfte Fakten – wird täglich ergänzt) + Wikipedia „Was geschah am …“ (live, pro Tag gecacht).
const $ = (s, el = document) => el.querySelector(s);
const store = {
  get: (k, fallback = []) => JSON.parse(localStorage.getItem(k) || JSON.stringify(fallback)),
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const todayStr = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD in lokaler Zeit
const TODAY = todayStr();
const YESTERDAY = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toLocaleDateString("sv-SE"); })();

let FACTS = [];
let saves = new Set(store.get("faktum-saves").map(String));
let activeCat = "alle";
let queue = [];
let firstPass = true;
let shownCount = 0;
let DAILY = null; // Fakt des Tages – für alle gleich
let feedSeen = store.get("faktum-seen", {}); // { factId: "JJJJ-MM-TT" } – wann zuletzt im Feed gesehen

const ICON = {
  save: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
};

// Externe Texte (Wikipedia) nie ungeprüft als HTML einsetzen
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Stabiler Zahlenwert aus einem Text (für die Wahl des Fakts des Tages)
const hash = (id) => [...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const fmt = (n) => n.toLocaleString(LOCALE);
const dayWord = (n) => t(n === 1 ? "day" : "days");
const gradient = (c) => `linear-gradient(150deg, ${c.grad[0]}, ${c.grad[1]})`;
const findFact = (id) => FACTS.find((x) => String(x.id) === String(id)) || store.get("faktum-saved-data", {})[id] || reacts[id]?.f;

// ---------- Reaktionen: „Wow“ / „Wusste ich schon“ ----------
// faktum-react: { factId: { r: "wow" | "known", at: Zeitstempel, f?: Kopie (nur Wikipedia-Beiträge, die sonst nach 7 Tagen weg sind) } }
let reacts = store.get("faktum-react", {});
const wowIds = () => Object.entries(reacts).filter(([, x]) => x.r === "wow").sort((a, b) => a[1].at - b[1].at).map(([id]) => id);

// Gewicht je Kategorie für den Feed: viele Wows = öfter, viel Bekanntes = seltener. Erst ab 3 Reaktionen, nie ganz weg.
function catWeights() {
  const n = {};
  for (const [id, x] of Object.entries(reacts)) {
    const f = findFact(id);
    if (!f) continue;
    const c = (n[f.cat] ||= { wow: 0, known: 0 });
    c[x.r]++;
  }
  const w = {};
  for (const [cat, c] of Object.entries(n)) {
    const total = c.wow + c.known;
    if (total >= 3) w[cat] = Math.min(1.7, Math.max(0.4, 1 + ((c.wow - c.known) / total) * 0.7));
  }
  return w;
}

// Gewichtetes Mischen (Efraimidis–Spirakis): schwerere Einträge landen eher vorn, die Reihenfolge bleibt zufällig
function weightedShuffle(arr, weightOf) {
  return arr.map((x) => [Math.random() ** (1 / weightOf(x)), x]).sort((a, b) => b[0] - a[0]).map(([, x]) => x);
}

function setReaction(post, kind) {
  const id = post.dataset.id;
  const was = reacts[id]?.r;
  const f = findFact(id);
  if (was === kind) delete reacts[id];
  else {
    reacts[id] = { r: kind, at: Date.now() };
    if (f && typeof f.id !== "number") reacts[id].f = f;
  }
  store.set("faktum-react", reacts);
  const now = reacts[id]?.r;
  // Gleicher Fakt kann zweimal im Bild sein (Fakt des Tages + Feed)
  document.querySelectorAll(".post").forEach((p) => {
    if (p.dataset.id !== id) return;
    p.querySelectorAll(".react").forEach((b) => b.classList.toggle("on", b.dataset.r === now));
    p.classList.toggle("known", now === "known");
  });
  if (!now) return;
  navigator.vibrate?.(now === "wow" ? [12, 40, 12] : 10);
  const btn = post.querySelector(`.react[data-r="${now}"]`);
  btn?.classList.remove("pop"); void btn?.offsetWidth; btn?.classList.add("pop");
  // Lernkarten: Bekanntes gleich als „sicher“ einsortieren, Wow-Fakten kommen ganz normal ins Quiz
  if (QUIZ[id]) {
    const l = learn();
    if (now === "known" && (l[id]?.box || 0) < SURE_BOX) l[id] = { box: SURE_BOX, due: addDays(INTERVALS[SURE_BOX]) };
    if (now === "wow" && !l[id]) l[id] = { box: 0, due: TODAY };
    store.set("faktum-learn", l);
  }
  if (post.classList.contains("daily")) markLearned(); // Reaktion auf den Fakt des Tages zählt für die Serie
  else toast(now === "wow" ? t("wowToast") : t("knownToast"));
  setTimeout(checkBadges, 1900);
}

// ---------- Daten laden ----------
async function loadFacts() {
  try {
    const r = await fetch("facts.json", { cache: "no-cache" });
    return (await r.json()).map(localize).filter(Boolean);
  } catch {
    return [];
  }
}

async function loadWiki() {
  const WIKI_KEY = LANG === "en" ? "faktum-wiki-en" : "faktum-wiki";
  const cache = store.get(WIKI_KEY, {});
  if (cache[TODAY]?.length) return cache[TODAY];
  try {
    const [y, m, d] = TODAY.split("-");
    const r = await fetch(`https://api.wikimedia.org/feed/v1/wikipedia/${LANG}/onthisday/selected/${m}/${d}`);
    const j = await r.json();
    const items = (j.selected || []).map((e, i) => {
      const p = e.pages?.find((p) => p.thumbnail) || e.pages?.[0] || {};
      // Wikimedia liefert nur feste Thumbnail-Größen – darum Original (wenn klein genug) oder das gelieferte Thumbnail unverändert
      const img = p.originalimage?.width <= 1200 ? p.originalimage.source : p.thumbnail?.source;
      const yearLabel = e.year < 0 ? t("bc", { n: -e.year }) : e.year;
      return {
        id: `w${LANG === "en" ? "en" : ""}${TODAY}-${i}`,
        cat: "heute",
        kicker: t("yearsAgo", { n: +y - e.year, y: yearLabel }),
        fact: e.text,
        detail: p.extract || "",
        source: "Wikipedia",
        url: p.content_urls?.mobile?.page || p.content_urls?.desktop?.page,
        image: img,
        added: TODAY,
      };
    });
    cache[TODAY] = items;
    Object.keys(cache).sort().slice(0, -7).forEach((k) => delete cache[k]); // nur letzte 7 Tage behalten
    store.set(WIKI_KEY, cache);
    return items;
  } catch {
    return []; // offline oder API weg: App läuft mit eigenen Fakten weiter
  }
}

// ---------- Fakt des Tages + Serie ----------
// Für alle Nutzer derselbe Fakt: bevorzugt einer von heute, sonst per Datum aus den eigenen Fakten gewählt.
function pickDaily() {
  const own = FACTS.filter((f) => typeof f.id === "number").sort((a, b) => a.id - b.id);
  if (!own.length) return null;
  const fresh = own.filter((f) => f.added === TODAY);
  const pool = fresh.length ? fresh : own;
  return pool[hash(TODAY) % pool.length];
}

// Serie = Tage am Stück, an denen der Fakt des Tages als „gelernt“ markiert wurde
const getStreak = () => Serie.read(); // Serie + Serienschutz liegen in serie.js
const streakNow = () => { const s = getStreak(); return s.last === TODAY || s.last === YESTERDAY ? s.count : 0; };
const doneToday = () => getStreak().last === TODAY;

function markLearned() {
  if (doneToday()) return;
  const s = Serie.learn();
  syncStreak(); // Worker weiß dann, dass heute keine Abend-Erinnerung nötig ist
  const hour = new Date().getHours();
  if (hour < 8) bumpStat((st) => st.early++);
  if (hour >= 22) bumpStat((st) => st.night++);
  setTimeout(checkBadges, 1900); // nach dem Serien-Hinweis
  renderStreak(true);
  const btn = $("#feed .post.daily .learn");
  if (btn) { btn.classList.add("done"); btn.textContent = t("doneStreak", { n: s.count, d: dayWord(s.count) }); }
  toast(s.count === 1 ? t("streakStart") : s.count === s.best && s.count > 1 ? t("streakRecord", { n: s.count }) : t("streakN", { n: s.count }));
  if (s.earned) setTimeout(() => toast(t("freezeEarned", { n: s.freeze, m: FREEZE_MAX })), 2800);
}

function renderStreak(pop = false) {
  const b = $("#btn-streak");
  const n = streakNow();
  b.querySelector("b").textContent = n;
  b.classList.toggle("frozen", getStreak().freeze > 0 && n > 0);
  b.classList.toggle("lit", doneToday());
  b.setAttribute("aria-label", t("streakAriaN", { n }));
  if (pop) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
}

// Wie viele gelernte Tage noch fehlen, bis der nächste Serienschutz dazukommt
const freezeLeft = () => FREEZE_EVERY - (streakNow() % FREEZE_EVERY);

function streakInfo() {
  const s = getStreak(), n = streakNow();
  const msg = doneToday()
    ? t("streakInfoDone", { n, d: dayWord(n), b: s.best })
    : n ? t(s.freeze ? "streakInfoSafe" : "streakInfoRisk", { n })
    : t("streakInfoNone");
  const left = freezeLeft();
  const shield = " · " + (s.freeze ? t("freezeHave", { n: s.freeze }) : t("freezeNext", { n: left, d: dayWord(left) }));
  toast(msg + shield);
  if (!doneToday()) { showView("feed"); if (activeCat !== "alle") { activeCat = "alle"; renderStories(); resetFeed(); } }
}

// ---------- Rendering ----------
function renderStories() {
  const cats = [["alle", { name: t("all"), emoji: "✨", grad: ["#ff4d6d", "#ffd166"] }], ...Object.entries(CATS)];
  $("#stories").innerHTML = cats
    .filter(([key]) => key === "alle" || FACTS.some((f) => f.cat === key))
    .map(([key, c]) => `
      <button class="story ${key === activeCat ? "active" : ""}" data-cat="${key}">
        <span class="ring ${key === "heute" ? "fresh" : ""}"><span class="bubble" style="background:${gradient(c)}">${c.emoji}</span></span>
        ${c.name}
      </button>`)
    .join("");
}

// Jeder Fakt kommt genau einmal pro Durchgang. Reihenfolge:
// 1. noch nie gesehene neue Fakten von heute, 2. noch nie gesehene übrige (gewichtet nach deinen Reaktionen),
// 3. schon gesehene – am längsten nicht gesehene zuerst. „Wusste ich schon“ kommt nicht wieder.
// Wikipedia-Beiträge („Heute vor …“) stehen nicht als Block oben, sondern kommen einzeln zwischen die Fakten.
const WIKI_EVERY = 4; // jeder 4. Beitrag ist einer von Wikipedia
function refill() {
  const pool = FACTS.filter((f) => (activeCat === "alle" || f.cat === activeCat) && !(activeCat === "alle" && f === DAILY) && reacts[f.id]?.r !== "known");
  const w = activeCat === "alle" ? catWeights() : {};
  const isSeen = (f) => !!feedSeen[f.id];
  const seenLast = (list) => shuffle(list.filter(isSeen)).sort((a, b) => feedSeen[a.id].localeCompare(feedSeen[b.id]));
  const own = pool.filter((f) => typeof f.id === "number");
  const wiki = pool.filter((f) => typeof f.id !== "number");
  const ownQ = [
    ...shuffle(own.filter((f) => !isSeen(f) && f.added === TODAY)),
    ...weightedShuffle(own.filter((f) => !isSeen(f) && f.added !== TODAY), (f) => w[f.cat] || 1),
    ...seenLast(own),
  ];
  const wikiQ = [...shuffle(wiki.filter((f) => !isSeen(f))), ...seenLast(wiki)];
  queue = [];
  while (ownQ.length || wikiQ.length) {
    for (let i = 0; i < WIKI_EVERY - 1 && ownQ.length; i++) queue.push(ownQ.shift());
    if (wikiQ.length) queue.push(wikiQ.shift());
  }
  shownCount = 0;
  firstPass = false;
}

// Ende des Feeds statt Endlosschleife
function showEnd() {
  if ($("#feed .feed-end")) return;
  const where = activeCat === "alle" ? "" : t("endFrom", { c: CATS[activeCat].name });
  $("#feed").insertAdjacentHTML("beforeend", `
    <div class="feed-end">
      <div class="check">✓</div>
      <b>${t("endSeen", { n: shownCount, w: where })}</b>
      <p>${t("endTomorrow")}</p>
      <button class="again">${t("again")}</button>
    </div>`);
}

function splitDetail(text) {
  // Erster Satz als Vorschau – Satzende = Buchstabe + Punkt + Großbuchstabe (nicht "27. August")
  // Englisch: auch nach Zahlen trennen ("in 2014. Blue whales"), dort gibt es kein "27. August"
  const cut = text.search(LANG === "en" ? /(?<=[a-z0-9)%])\.\s(?=[A-Z])/ : /(?<=[a-zäöüß)])\.\s(?=[A-ZÄÖÜ])/);
  return cut < 0 ? [text, ""] : [text.slice(0, cut + 1), text.slice(cut + 2)];
}

function postHTML(f, daily = false) {
  const c = CATS[f.cat];
  const id = String(f.id);
  const saved = saves.has(id);
  const isNew = f.added === TODAY;
  const r = reacts[id]?.r;
  const [head, rest] = splitDetail(f.detail || "");
  const bg = f.image
    ? `linear-gradient(180deg, rgba(0,0,0,.35), rgba(0,0,0,.55) 40%, rgba(0,0,0,.88)), url('${esc(f.image)}') center/cover, ${gradient(c)}`
    : gradient(c);
  const sourceHTML = f.url
    ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.source)}</a>`
    : esc(f.source);
  // Kicker nur, wenn er etwas sagt: Fakt des Tages oder „Heute vor … Jahren“
  const kicker = daily ? t("daily", { d: new Date().toLocaleDateString(LOCALE, { day: "numeric", month: "long" }) }) : f.kicker ? esc(f.kicker) : "";
  // Karteikarte: Kategorie + Nummer oben, Fakt groß, darunter Erklärung, Quelle und Speichern
  return `
  <article class="post ${daily ? "daily" : ""} ${r === "known" ? "known" : ""}" data-id="${esc(id)}">
    <div class="card ${f.image ? "photo" : ""}" style="background:${bg}">
      <div class="card-top">
        <span class="card-cat">${c.emoji} ${c.name}${isNew ? `<span class="new">${t("newBadge")}</span>` : ""}</span>
        ${typeof f.id === "number" ? `<span class="num">${t("factNo", { n: String(f.id).padStart(3, "0") })}</span>` : ""}
      </div>
      ${kicker ? `<span class="kicker">${kicker}</span>` : ""}
      <p class="fact">${esc(f.fact)}</p>
      <div class="card-body">
        <p class="detail">${esc(head)}<span class="more-text"> ${esc(rest)}</span>${rest ? ` <button class="more-btn">${t("more")}</button>` : ""}</p>
        <div class="reacts">
          <button class="react ${r === "wow" ? "on" : ""}" data-r="wow" aria-pressed="${r === "wow"}"><i>🤯</i> ${t("wowBtn")}</button>
          <button class="react ${r === "known" ? "on" : ""}" data-r="known" aria-pressed="${r === "known"}"><i>🙂</i> ${t("knownBtn")}</button>
        </div>
        <div class="card-foot">
          <span class="source">${t("source")}: ${sourceHTML}</span>
          <button class="save ${saved ? "on" : ""}" aria-label="${t("save")}">${ICON.save}</button>
        </div>
      </div>
    </div>
    ${daily ? `<button class="learn ${doneToday() ? "done" : ""}">${doneToday() ? t("doneStreak", { n: streakNow(), d: dayWord(streakNow()) }) : t("learnBtn")}</button>` : ""}
  </article>`;
}

function loadMore(n = 5) {
  if (!FACTS.length) return;
  const feed = $("#feed");
  if (firstPass) refill();
  for (let i = 0; i < n; i++) {
    const f = queue.shift();
    if (!f) return showEnd();
    shownCount++;
    feed.insertAdjacentHTML("beforeend", postHTML(f));
    seenObserver.observe(feed.lastElementChild);
    if (shownCount % FEED_QUIZ_EVERY === 0) { // Platzhalter – gefüllt wird erst kurz bevor er ins Bild kommt
      feed.insertAdjacentHTML("beforeend", '<div class="quiz-slot"></div>');
      slotObserver.observe(feed.lastElementChild);
    }
  }
}

// Einstieg ins Tagesrätsel „Welches Land?“ (raetsel.html) – Nummer und Stand wie dort
const PUZZLE_START = "2026-11-29"; // muss zu "start" in raetsel.json passen
function puzzleCardHTML() {
  const n = Math.round((Date.parse(TODAY) - Date.parse(PUZZLE_START)) / 864e5) + 1;
  const g = store.get("faktum-raetsel", null);
  const state = g && g.n === n && g.over ? (g.won ? t("puzzleWon", { n: g.guesses.length }) : t("puzzleLost")) : t("puzzlePlay");
  return `<a class="puzzle-card ${g && g.n === n && g.over ? "done" : ""}" href="raetsel.html">
    <span class="puzzle-globe">🌍</span>
    <span><b>${t("puzzleTitle", { n })}</b><small>${t("puzzleSub")}</small></span>
    <span class="puzzle-state">${state}</span>
  </a>`;
}

function resetFeed() {
  queue = [];
  firstPass = true;
  $("#feed").innerHTML = activeCat === "alle" && DAILY ? postHTML(DAILY, true) + puzzleCardHTML() : "";
  if ($("#feed .post.daily")) seenObserver.observe($("#feed .post.daily"));
  window.scrollTo({ top: 0 });
  loadMore(4);
}

// ---------- Aktionen ----------
// Speichern/Entfernen. Gleicher Fakt kann mehrfach im Bild sein (Fakt des Tages + Feed) – alle Lesezeichen mitziehen.
function setSaved(id, on) {
  id = String(id);
  const data = store.get("faktum-saved-data", {}); // Kopie, damit Wikipedia-Beiträge auch morgen noch da sind
  const f = findFact(id);
  if (on && f) { saves.delete(id); saves.add(id); data[id] = f; } // ans Ende = neuestes
  else { saves.delete(id); delete data[id]; }
  store.set("faktum-saves", [...saves]);
  store.set("faktum-saved-data", data);
  document.querySelectorAll(".post").forEach((p) => {
    if (p.dataset.id === id) p.querySelector(".save")?.classList.toggle("on", saves.has(id));
  });
  updateSavedCount();
  if (on) setTimeout(checkBadges, 1900);
}

function toggleSave(post) {
  const id = post.dataset.id;
  const on = !saves.has(id);
  setSaved(id, on);
  if (on) return toast(t("saved"));
  // Entfernen rückgängig machbar; in der Gespeichert-Liste verschwindet die Karte
  if (post.closest("#saved-grid")) {
    post.classList.add("gone");
    setTimeout(() => { post.remove(); $("#saved-empty").hidden = saves.size > 0; }, 250);
  }
  toast(t("removed"), t("undo"), () => {
    setSaved(id, true);
    if (!$("#saved").hidden) renderSaved();
  });
}

let toastTimer;
function toast(msg, actionLabel, onAction) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.toggle("has-action", !!actionLabel);
  if (actionLabel) {
    const b = document.createElement("button");
    b.className = "toast-action";
    b.textContent = actionLabel;
    b.onclick = () => { el.classList.remove("show"); onAction(); };
    el.append(b);
  }
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), actionLabel ? 4000 : 1800);
}

function updateSavedCount() {
  const c = $("#saved-count");
  if (c) c.textContent = saves.size ? `(${saves.size})` : "";
}

// Gespeicherte Fakten als vollständige Karten, neueste zuerst – filterbar nach Suchtext und Kategorie
let savedCat = "alle";
// Für die Suche: Groß/klein und Akzente egal („Kafer“ findet „Käfer“)
const norm = (s = "") => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function renderSaved() {
  const items = [...saves].reverse().map(findFact).filter((f) => f && CATS[f.cat]);
  const wows = wowIds().reverse().map(findFact).filter((f) => f && CATS[f.cat]);
  $("#saved-tools").hidden = items.length === 0 && wows.length === 0;

  // Kategorie-Chips nur für Kategorien, in denen etwas gespeichert ist; „Meine Wows“ als eigene Sammlung
  const counts = {};
  for (const f of items) counts[f.cat] = (counts[f.cat] || 0) + 1;
  if (savedCat === "wow" ? !wows.length : savedCat !== "alle" && !counts[savedCat]) savedCat = "alle";
  const chip = (key, label, n) =>
    `<button class="chip ${savedCat === key ? "on" : ""}" data-cat="${key}">${label} <span>${n}</span></button>`;
  $("#saved-chips").innerHTML =
    chip("alle", t("allCats"), items.length) +
    (wows.length ? chip("wow", t("myWows"), wows.length) : "") +
    Object.keys(CATS).filter((k) => counts[k]).map((k) => chip(k, `${CATS[k].emoji} ${esc(CATS[k].name)}`, counts[k])).join("");

  const q = norm($("#saved-q").value.trim());
  const shown = (savedCat === "wow" ? wows : items).filter((f) =>
    (savedCat === "alle" || savedCat === "wow" || f.cat === savedCat) &&
    (!q || norm([f.fact, f.detail, f.source, f.kicker, CATS[f.cat].name].join(" ")).includes(q))
  );
  const none = $("#saved-none");
  const noSaves = savedCat === "alle" && !items.length; // nur Wows, nichts gespeichert: normalen Leer-Hinweis zeigen
  $("#saved-empty").hidden = !noSaves;
  none.hidden = noSaves || shown.length > 0;
  none.textContent = q ? t("savedNone", { q: $("#saved-q").value.trim() }) : t("savedNoneCat");
  $("#saved-grid").innerHTML = shown.map((f) => postHTML(f)).join("");
  updateSavedCount();
}

$("#saved-q").addEventListener("input", renderSaved);
$("#saved-chips").addEventListener("click", (e) => {
  const c = e.target.closest(".chip");
  if (!c) return;
  savedCat = c.dataset.cat;
  renderSaved();
});

function showView(view) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === view));
  const inFeed = view === "feed";
  $("#saved").hidden = view !== "saved";
  $("#quiz").hidden = view !== "quiz";
  $("#myth").hidden = view !== "myth";
  $("#profile").hidden = view !== "profile";
  $("#feed").hidden = $("#stories").hidden = $("#sentinel").hidden = !inFeed;
  if (view === "saved") renderSaved();
  if (view === "myth") startMyths();
  if (view === "quiz") startQuiz();
  if (view === "profile") renderProfile();
  window.scrollTo({ top: 0 });
}

// ---------- Quiz: gelesene Fakten wiederholen ----------
// faktum-learn: { factId: { box, due } } – Lernkarten-Prinzip: richtig = nächste Stufe, falsch = zurück auf Anfang.
// Abstände je Stufe in Tagen. Ab Stufe 3 gilt ein Fakt als „sicher gemerkt“.
const INTERVALS = [0, 1, 3, 7, 21, 60];
const SURE_BOX = 3;
const FEED_QUIZ_EVERY = 6; // nach so vielen Beiträgen kommt eine Quizkarte
let QUIZ = {};             // factId -> { q, a, w }
const sessionSeen = [];    // Reihenfolge der in dieser Sitzung gelesenen Fakten
const quizzedNow = new Set();

const learn = () => store.get("faktum-learn", {});
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
const dueIds = () => Object.entries(learn()).filter(([id, c]) => c.due <= TODAY && QUIZ[id]).map(([id]) => id);

async function loadQuiz() {
  try {
    const list = await (await fetch("quiz.json", { cache: "no-cache" })).json();
    QUIZ = Object.fromEntries(list.map(localize).filter(Boolean).map((q) => [String(q.id), q]));
  } catch { QUIZ = {}; }
}

// Ein Fakt gilt als gelesen, wenn er eine Weile gut sichtbar war
const seenTimers = new Map();
const seenObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const id = e.target.dataset.id;
    if (e.isIntersecting) seenTimers.set(id, setTimeout(() => markSeen(id), 1500));
    else clearTimeout(seenTimers.get(id));
  }
}, { threshold: 0.6 });

function markSeen(id) {
  if (feedSeen[id] !== TODAY) { feedSeen[id] = TODAY; store.set("faktum-seen", feedSeen); }
  if (!QUIZ[id]) return;
  if (!sessionSeen.includes(id)) sessionSeen.push(id);
  const l = learn();
  if (!l[id]) { l[id] = { box: 0, due: TODAY }; store.set("faktum-learn", l); checkBadges(); }
}

function quizHTML(id, where) {
  const q = QUIZ[id];
  const opts = shuffle([q.a, ...q.w]);
  return `
    <div class="quiz" data-id="${esc(id)}" data-where="${where}">
      <p class="quiz-q">${esc(q.q)}</p>
      <div class="quiz-opts">${opts.map((o) => `<button class="quiz-opt" data-right="${o === q.a}">${esc(o)}</button>`).join("")}</div>
      <div class="quiz-after" hidden></div>
    </div>`;
}

function answerQuiz(btn) {
  const box = btn.closest(".quiz");
  if (box.classList.contains("done")) return;
  box.classList.add("done");
  const id = box.dataset.id, right = btn.dataset.right === "true";
  box.querySelectorAll(".quiz-opt").forEach((b) => {
    b.disabled = true;
    if (b.dataset.right === "true") b.classList.add("right");
  });
  if (!right) btn.classList.add("wrong");
  const l = learn();
  const c = l[id] || { box: 0 };
  c.box = right ? Math.min(c.box + 1, INTERVALS.length - 1) : 0;
  c.due = addDays(right ? INTERVALS[c.box] : 1);
  l[id] = c;
  store.set("faktum-learn", l);
  const f = findFact(id);
  const after = box.querySelector(".quiz-after");
  after.hidden = false;
  const n = INTERVALS[c.box];
  const next = right ? (c.box >= SURE_BOX ? t("quizSure", { n }) : t("quizNext", { n, d: t(n === 1 ? "day" : "daysDat") })) : t("quizTomorrow");
  after.innerHTML = `
    <b class="${right ? "right" : "wrong"}">${right ? t("right") : t("notQuite")}</b>
    ${f ? `<p>${esc(f.fact)}</p>` : ""}
    <small>${next}</small>
    ${box.dataset.where === "page" ? `<button class="learn quiz-next">${t("next")}</button>` : ""}`;
  if (box.dataset.where === "page") quizSession.answered++, right && quizSession.right++;
  bumpStat((st) => { st.quizAnswered++; if (right) st.quizRight++; });
  setTimeout(checkBadges, 600);
}

// Quizkarte im Feed: ein fälliger Fakt, der nicht gerade eben erst gelesen wurde
function feedQuizCard() {
  const recent = new Set(sessionSeen.slice(-2));
  const due = shuffle(dueIds()).filter((id) => !recent.has(id) && !quizzedNow.has(id));
  const id = due[0];
  if (!id) return "";
  quizzedNow.add(id);
  return `
  <article class="post quizcard">
    <div class="quiz-box">
      <div class="card-top"><span class="card-cat">🧠 ${t("quickQuiz")}</span><span class="num">${t("remember")}</span></div>
      ${quizHTML(id, "feed")}
    </div>
  </article>`;
}

const slotObserver = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    slotObserver.unobserve(e.target);
    const html = feedQuizCard();
    if (html) e.target.outerHTML = html; else e.target.remove();
  }
}, { rootMargin: "200px" });

// Quiz-Seite: alle fälligen Fragen nacheinander, danach freies Üben
const quizSession = { ids: [], answered: 0, right: 0, free: false };

function startQuiz() {
  const due = shuffle(dueIds());
  Object.assign(quizSession, { ids: due.slice(0, 10), answered: 0, right: 0, free: false });
  renderQuizStats();
  nextQuiz();
}

function renderQuizStats() {
  const l = Object.entries(learn()).filter(([id]) => QUIZ[id]);
  const sure = l.filter(([, c]) => c.box >= SURE_BOX).length;
  const due = l.filter(([, c]) => c.due <= TODAY).length;
  $("#quiz-stats").innerHTML = `
    <div><b>${fmt(l.length)}</b><span>${t("statRead")}</span></div>
    <div><b>${fmt(sure)}</b><span>${t("statSure")}</span></div>
    <div><b>${fmt(due)}</b><span>${t("statDue")}</span></div>`;
}

function nextQuiz() {
  renderQuizStats();
  const stage = $("#quiz-stage");
  const id = quizSession.ids.shift();
  if (id && QUIZ[id]) {
    const f = findFact(id), c = CATS[f?.cat] || CATS.alltag;
    stage.innerHTML = `
      <div class="quiz-card" style="background:${gradient(c)}">
        <span class="kicker">${c.emoji} ${c.name}${quizSession.free ? " · " + t("freePractice") : ""}</span>
        ${quizHTML(id, "page")}
      </div>`;
    return;
  }
  const read = Object.keys(learn()).filter((x) => QUIZ[x]);
  const l = learn();
  const tomorrow = read.filter((x) => l[x].due === addDays(1)).length;
  if (!read.length) {
    stage.innerHTML = `<div class="feed-end"><div class="check">🧠</div><b>${t("nothingTitle")}</b>
      <p>${t("nothingText")}</p></div>`;
    return;
  }
  const result = quizSession.answered ? `<p>${t("xOfY", { r: quizSession.right, n: quizSession.answered })}</p>` : "";
  stage.innerHTML = `
    <div class="feed-end">
      <div class="check">✓</div>
      <b>${quizSession.free ? t("practiceDone") : t("allRepeated")}</b>
      ${result}
      <p>${tomorrow ? (tomorrow === 1 ? t("dueTomorrow1") : t("dueTomorrowN", { n: tomorrow })) : t("keepReading")}</p>
      <button class="again quiz-free">${t("freeBtn")}</button>
    </div>`;
}

document.addEventListener("click", (e) => {
  const opt = e.target.closest(".quiz-opt");
  if (opt) return answerQuiz(opt);
  if (e.target.closest(".quiz-next")) { nextQuiz(); window.scrollTo({ top: 0 }); return; }
  if (e.target.closest(".quiz-free")) {
    const read = Object.keys(learn()).filter((x) => QUIZ[x]);
    Object.assign(quizSession, { ids: shuffle(read).slice(0, 10), answered: 0, right: 0, free: true });
    nextQuiz();
  }
});

// ---------- Mythos oder Fakt? (Tagesrunde) ----------
// Jeden Tag eine Runde mit 5 Aussagen, um Mitternacht kommt eine neue.
// faktum-myths: { id: true|false } – letzte Antwort je Aussage (für die Auswahl)
// faktum-myth-stats: { answered, right } – Gesamtstatistik über alle Runden
// faktum-myth-round: { date, ids, answers: { id: true|false } } – die Runde von heute
const ROUND_SIZE = 5;
let MYTHS = null;
const mythSeen = () => store.get("faktum-myths", {});
const mythStats = () => {
  let s = store.get("faktum-myth-stats", null);
  if (!s) { // einmalig aus den bisherigen Antworten übernehmen
    const seen = Object.values(mythSeen());
    s = { answered: seen.length, right: seen.filter(Boolean).length };
    store.set("faktum-myth-stats", s);
  }
  return s;
};

// Auswahl: Neues von heute, dann nie Gesehenes, dann früher falsch Beantwortetes (Wiederholung), dann der Rest
function buildRound() {
  const seen = mythSeen();
  const groups = [
    MYTHS.filter((m) => m.added === TODAY && !(m.id in seen)),
    MYTHS.filter((m) => m.added !== TODAY && !(m.id in seen)),
    MYTHS.filter((m) => seen[m.id] === false),
    MYTHS.filter((m) => seen[m.id] === true),
  ];
  const ids = groups.flatMap(shuffle).map((m) => m.id).slice(0, ROUND_SIZE);
  const round = { date: TODAY, ids, answers: {} };
  store.set("faktum-myth-round", round);
  return round;
}
const getRound = () => {
  const r = store.get("faktum-myth-round", null);
  return r && r.date === TODAY ? r : buildRound();
};

async function startMyths() {
  if (!MYTHS) {
    try { MYTHS = (await (await fetch("myths.json", { cache: "no-cache" })).json()).map(localize).filter(Boolean); } catch { MYTHS = []; }
  }
  if (!MYTHS.length) { $("#myth-stage").innerHTML = `<p class="empty">${t("noConnection")}</p>`; return; }
  renderMyth();
}

function renderMythStats(round) {
  const done = Object.keys(round.answers).length;
  const right = Object.values(round.answers).filter(Boolean).length;
  const s = mythStats();
  $("#myth-score").innerHTML = done ? t("mythToday", { r: right, n: done }) : t("mythTodayN", { n: round.ids.length });
  $("#myth-total").textContent = s.answered ? t("mythTotal", { r: fmt(s.right), n: fmt(s.answered), p: Math.round((s.right / s.answered) * 100) }) : t("mythIntro");
  $("#myth-progress").innerHTML = round.ids
    .map((id, i) => `<span class="${id in round.answers ? (round.answers[id] ? "ok" : "bad") : i === done ? "now" : ""}"></span>`)
    .join("");
}

// Die Seite zeigt immer den Stand der Runde: offene Frage, aufgelöste Frage oder Abschluss
let mythReveal = null; // id der gerade aufgelösten Aussage (bis „Weiter“)
function renderMyth() {
  const round = getRound();
  renderMythStats(round);
  const openId = mythReveal || round.ids.find((id) => !(id in round.answers));
  if (!openId) return renderRoundEnd(round);
  const m = MYTHS.find((x) => x.id === openId);
  if (!m) { round.answers[openId] = true; store.set("faktum-myth-round", round); return renderMyth(); } // Eintrag verschwunden
  const c = CATS[m.cat] || CATS.alltag;
  const answered = openId in round.answers;
  const right = round.answers[openId];
  const pos = round.ids.indexOf(openId) + 1;
  $("#myth-stage").innerHTML = `
    <div class="myth-card" style="background:${gradient(c)}">
      <span class="kicker">${c.emoji} ${c.name} · ${t("ofN", { i: pos, n: round.ids.length })}</span>
      <p class="fact">${esc(m.claim)}</p>
      ${answered ? `<span class="myth-stamp ${m.answer ? "yes" : "no"}">${m.answer ? t("fact") : t("myth")}</span>` : ""}
    </div>
    ${answered ? `
    <div class="myth-result">
      <b class="${right ? "right" : "wrong"}">${right ? t("right") : t("missed")}</b>
      <p>${esc(m.explain)}</p>
      <span class="source">${t("source")}: ${m.url ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.source)}</a>` : esc(m.source)}</span>
      <button class="learn myth-next">${pos === round.ids.length ? t("finishRound") : t("nextClaim")}</button>
    </div>` : `
    <div class="myth-choices">
      <button class="myth-btn no" data-guess="false">${t("btnMyth")}</button>
      <button class="myth-btn yes" data-guess="true">${t("btnFact")}</button>
    </div>`}`;
}

function answerMyth(guess) {
  if (mythReveal) return;
  const round = getRound();
  const id = round.ids.find((x) => !(x in round.answers));
  if (!id) return;
  const m = MYTHS.find((x) => x.id === id);
  const right = guess === m.answer;
  round.answers[id] = right;
  store.set("faktum-myth-round", round);
  const seen = mythSeen(); seen[id] = right; store.set("faktum-myths", seen);
  const s = mythStats(); s.answered++; if (right) s.right++; store.set("faktum-myth-stats", s);
  mythReveal = id;
  renderMyth();
  if (Object.keys(round.answers).length === round.ids.length) {
    if (Object.values(round.answers).every(Boolean)) bumpStat((st) => st.perfectRounds++);
    markLearned(); // geschaffte Runde zählt für die Serie
  }
  setTimeout(checkBadges, 1900);
}

let countdownTimer;
function renderRoundEnd(round) {
  const right = Object.values(round.answers).filter(Boolean).length;
  const n = round.ids.length;
  const msg = right === n ? t("perfect") : right >= n - 1 ? t("strong") : right >= n / 2 ? t("good") : t("tomorrowBetter");
  const streak = streakNow();
  $("#myth-stage").innerHTML = `
    <div class="round-end">
      <div class="check">${right}/${n}</div>
      <b>${msg}</b>
      <p>${t("roundDone", { s: doneToday() ? t("streakSuffix", { n: streak, d: dayWord(streak) }) : "" })}</p>
      <p class="next-round">${t("newRoundIn")} <b id="myth-countdown"></b></p>
      <ul class="round-list">
        ${round.ids.map((id) => {
          const m = MYTHS.find((x) => x.id === id);
          return m ? `<li class="${round.answers[id] ? "ok" : "bad"}"><span>${round.answers[id] ? "✓" : "✗"}</span><p>${esc(m.claim)} <em>${m.answer ? t("fact") : t("myth")}</em></p></li>` : "";
        }).join("")}
      </ul>
    </div>`;
  const tick = () => {
    const el = $("#myth-countdown");
    if (!el) return clearInterval(countdownTimer);
    if (todayStr() !== TODAY) { clearInterval(countdownTimer); return location.reload(); } // Mitternacht: neuer Tag
    const mid = new Date(); mid.setHours(24, 0, 0, 0);
    const left = mid - Date.now();
    const h = Math.floor(left / 3.6e6), mnt = Math.floor((left % 3.6e6) / 6e4), sec = Math.floor((left % 6e4) / 1e3);
    el.textContent = t("countdown", { h, m: String(mnt).padStart(2, "0"), s: String(sec).padStart(2, "0") });
  };
  clearInterval(countdownTimer);
  tick();
  countdownTimer = setInterval(tick, 1000);
}

$("#myth-stage").addEventListener("click", (e) => {
  const g = e.target.closest(".myth-btn");
  if (g) return answerMyth(g.dataset.guess === "true");
  if (e.target.closest(".myth-next")) { mythReveal = null; renderMyth(); window.scrollTo({ top: 0 }); }
});

// ---------- Profil: Statistik + Abzeichen ----------
// faktum-stats: Zähler, die es sonst nirgends gibt. faktum-badges: { badgeId: "YYYY-MM-DD" } – wann freigeschaltet.
const getStats = () => ({ quizAnswered: 0, quizRight: 0, perfectRounds: 0, early: 0, night: 0, days: 0, lastDay: "", ...store.get("faktum-stats", {}) });
function bumpStat(fn) { const st = getStats(); fn(st); store.set("faktum-stats", st); }
function countDay() { bumpStat((st) => { if (st.lastDay !== TODAY) { st.days++; st.lastDay = TODAY; } }); }

// Alles, was Profil und Abzeichen brauchen, an einer Stelle ausrechnen
function profileData() {
  const l = learn();
  const readIds = Object.keys(l);
  const perCat = {}, totalCat = {};
  for (const f of FACTS) if (typeof f.id === "number") totalCat[f.cat] = (totalCat[f.cat] || 0) + 1;
  for (const id of readIds) { const f = findFact(id); if (f) perCat[f.cat] = (perCat[f.cat] || 0) + 1; }
  const st = getStats(), streak = getStreak(), myth = store.get("faktum-myth-stats", { answered: 0, right: 0 });
  const wowCat = {};
  let wow = 0, known = 0;
  for (const [id, x] of Object.entries(reacts)) {
    if (x.r === "known") { known++; continue; }
    wow++;
    const f = findFact(id);
    if (f) wowCat[f.cat] = (wowCat[f.cat] || 0) + 1;
  }
  const topWow = Object.entries(wowCat).sort((a, b) => b[1] - a[1])[0];
  // Kategorien, deren feste Fakten alle gelesen sind
  const unread = {};
  for (const f of FACTS) if (typeof f.id === "number" && !l[f.id]) unread[f.cat] = true;
  const rs = store.get("faktum-raetsel-stats", {});
  return {
    wow, known, topWowCat: topWow && topWow[1] >= 3 && CATS[topWow[0]] ? topWow[0] : null,
    ...st,
    read: readIds.length,
    sure: Object.values(l).filter((c) => c.box >= SURE_BOX).length,
    streak: streakNow(), best: Math.max(streak.best || 0, streakNow()),
    freeze: streak.freeze, freezeSaved: streak.saved,
    mythRight: myth.right, mythAnswered: myth.answered,
    saved: saves.size, perCat, totalCat,
    catsTouched: Object.keys(totalCat).filter((k) => perCat[k] >= 3).length,
    catsDone: Object.keys(totalCat).filter((k) => !unread[k]).length,
    puzzleWon: rs.won || 0, puzzleBest: rs.best || 0, puzzleAce: (rs.dist || [])[0] || 0,
    countries: store.get("faktum-welt-seen", []).length,
  };
}

// Abzeichen: Wert und Ziel, nach Gruppen. Reihenfolge = Anzeige.
// Welche Abzeichen-Gruppen aufgeklappt sind (bleibt beim Neuzeichnen des Profils erhalten)
const openGroups = new Set();
document.addEventListener("toggle", (e) => {
  const g = e.target.dataset && e.target.dataset.group;
  if (g) e.target.open ? openGroups.add(g) : openGroups.delete(g);
}, true);
const BADGE_GROUPS = ["read", "streak", "memory", "play", "puzzle", "world", "more"];
const BADGES = [
  { id: "read1",    g: "read",   icon: "👀", goal: 1,   val: (d) => d.read },
  { id: "read25",   g: "read",   icon: "📖", goal: 25,  val: (d) => d.read },
  { id: "read100",  g: "read",   icon: "📚", goal: 100, val: (d) => d.read },
  { id: "read250",  g: "read",   icon: "📜", goal: 250, val: (d) => d.read },
  { id: "allround", g: "read",   icon: "🌍", goal: 9,   val: (d) => d.catsTouched },
  { id: "catdone",  g: "read",   icon: "✅", goal: 1,   val: (d) => d.catsDone },
  { id: "streak3",  g: "streak", icon: "🔥", goal: 3,   val: (d) => d.best },
  { id: "streak7",  g: "streak", icon: "🗓️", goal: 7,   val: (d) => d.best },
  { id: "streak14", g: "streak", icon: "⚡", goal: 14,  val: (d) => d.best },
  { id: "streak30", g: "streak", icon: "🏆", goal: 30,  val: (d) => d.best },
  { id: "streak100",g: "streak", icon: "💎", goal: 100, val: (d) => d.best },
  { id: "frozen",   g: "streak", icon: "🧊", goal: 1,   val: (d) => d.freezeSaved },
  { id: "days30",   g: "streak", icon: "📅", goal: 30,  val: (d) => d.days },
  { id: "days100",  g: "streak", icon: "🫶", goal: 100, val: (d) => d.days },
  { id: "sure10",   g: "memory", icon: "🧠", goal: 10,  val: (d) => d.sure },
  { id: "sure50",   g: "memory", icon: "🎓", goal: 50,  val: (d) => d.sure },
  { id: "sure100",  g: "memory", icon: "🗝️", goal: 100, val: (d) => d.sure },
  { id: "quiz50",   g: "play",   icon: "💡", goal: 50,  val: (d) => d.quizRight },
  { id: "quiz250",  g: "play",   icon: "🏅", goal: 250, val: (d) => d.quizRight },
  { id: "myth25",   g: "play",   icon: "🕵️", goal: 25,  val: (d) => d.mythRight },
  { id: "myth100",  g: "play",   icon: "🔍", goal: 100, val: (d) => d.mythRight },
  { id: "perfect",  g: "play",   icon: "💯", goal: 1,   val: (d) => d.perfectRounds },
  { id: "perfect10",g: "play",   icon: "✨", goal: 10,  val: (d) => d.perfectRounds },
  { id: "puzzle1",  g: "puzzle", icon: "🗺️", goal: 1,   val: (d) => d.puzzleWon },
  { id: "puzzle25", g: "puzzle", icon: "🧭", goal: 25,  val: (d) => d.puzzleWon },
  { id: "puzzleAce",g: "puzzle", icon: "🎯", goal: 1,   val: (d) => d.puzzleAce },
  { id: "puzzle7",  g: "puzzle", icon: "🔗", goal: 7,   val: (d) => d.puzzleBest },
  { id: "world10",  g: "world",  icon: "🌐", goal: 10,  val: (d) => d.countries },
  { id: "world50",  g: "world",  icon: "✈️", goal: 50,  val: (d) => d.countries },
  { id: "world150", g: "world",  icon: "🛰️", goal: 150, val: (d) => d.countries },
  { id: "saved10",  g: "more",   icon: "🔖", goal: 10,  val: (d) => d.saved },
  { id: "saved50",  g: "more",   icon: "🗃️", goal: 50,  val: (d) => d.saved },
  { id: "wow50",    g: "more",   icon: "🤯", goal: 50,  val: (d) => d.wow },
  { id: "known50",  g: "more",   icon: "🤓", goal: 50,  val: (d) => d.known },
  { id: "early",    g: "more",   icon: "🌅", goal: 1,   val: (d) => d.early },
  { id: "night",    g: "more",   icon: "🦉", goal: 1,   val: (d) => d.night },
];

// Rang nach gelesenen Fakten
const RANKS = [0, 10, 30, 60, 100, 200];
const RANK_ICONS = ["🌱", "🔎", "🧭", "🦉", "🎓", "🏛️"];
const rankOf = (n) => { let i = 0; while (i + 1 < RANKS.length && n >= RANKS[i + 1]) i++; return i; };

// Neu erreichte Abzeichen merken und feiern. silent: beim Start nur nachtragen, ohne Hinweis.
function checkBadges(silent = false) {
  if (!FACTS.length) return;
  const got = store.get("faktum-badges", {});
  const d = profileData();
  const fresh = BADGES.filter((b) => !got[b.id] && b.val(d) >= b.goal);
  if (!fresh.length) return;
  for (const b of fresh) got[b.id] = TODAY;
  store.set("faktum-badges", got);
  if (silent) return;
  toast(t("badgeNew", { i: fresh[0].icon, b: t("b_" + fresh[0].id) }));
  if ($("#profile").hidden) $('.tab[data-view="profile"]').classList.add("dot-new");
  else renderProfile();
}

// ---------- Eigenes Profil: Name, Bild, Status ----------
// faktum-profile: { name, photo (kleines JPEG als data-URL), emoji, status } – bleibt nur auf diesem Gerät.
const STATUSES = [
  ["explorer", "🧭"], ["nature", "🌿"], ["space", "🪐"], ["animals", "🐾"], ["history", "🏛️"],
  ["tech", "💾"], ["foodie", "🍌"], ["curious", "🧠"], ["myth", "🕵️"], ["quiz", "🎲"],
  ["words", "💬"], ["nightowl", "🦉"], ["earlybird", "🌅"], ["knowitall", "🤓"],
];
const AVATAR_EMOJIS = ["🦊", "🐙", "🦉", "🐢", "🦄", "🐼", "🐧", "🦁", "🐝", "🐳", "🌵", "🚀"];
const getMe = () => store.get("faktum-profile", null);
const statusLabel = (id) => { const s = STATUSES.find((x) => x[0] === id); return s ? `${s[1]} ${t("st_" + id)}` : ""; };

function avatarHTML(me, cls = "avatar") {
  if (me?.photo) return `<span class="${cls}" style="background-image:url('${me.photo}')"></span>`;
  return `<span class="${cls} emoji">${me?.emoji || "🙂"}</span>`;
}

function meCardHTML() {
  const me = getMe();
  if (!me) return `
    <button class="me-card me-empty" data-act="edit-me">
      ${avatarHTML(null)}
      <span class="me-text"><b>${t("meCreate")}</b><span>${t("meCreateSub")}</span></span>
      <span class="me-go">›</span>
    </button>`;
  return `
    <div class="me-card">
      ${avatarHTML(me)}
      <span class="me-text">
        <b>${esc(me.name || t("meNoName"))}</b>
        ${me.status ? `<span class="me-status">${statusLabel(me.status)}</span>` : ""}
      </span>
      <button class="me-edit" data-act="edit-me">${t("meEdit")}</button>
    </div>`;
}

// Profilbild im Tab statt Personen-Symbol
function renderMeTab() {
  const tab = $('.tab[data-view="profile"]');
  const me = getMe();
  tab.querySelector(".tab-avatar")?.remove();
  tab.querySelector("svg").style.display = me ? "none" : "";
  if (me) tab.insertAdjacentHTML("afterbegin", avatarHTML(me, "tab-avatar"));
}

// Bearbeiten-Fenster
let draft = null;
function openMeEditor() {
  draft = { name: "", photo: "", emoji: AVATAR_EMOJIS[0], status: "", ...getMe() };
  const dlg = $("#me-dialog");
  $("#me-name").value = draft.name;
  $("#me-emojis").innerHTML = AVATAR_EMOJIS.map((e) => `<button type="button" data-emoji="${e}">${e}</button>`).join("");
  $("#me-statuses").innerHTML = STATUSES.map(([id, e]) => `<button type="button" class="chip" data-status="${id}">${e} ${t("st_" + id)}</button>`).join("");
  $("#me-delete").hidden = !getMe();
  updateDraftUI();
  dlg.showModal();
}

function updateDraftUI() {
  $("#me-preview").outerHTML = avatarHTML(draft, "avatar big").replace("<span ", '<span id="me-preview" ');
  $("#me-photo-remove").hidden = !draft.photo;
  document.querySelectorAll("#me-emojis button").forEach((b) => b.classList.toggle("on", !draft.photo && b.dataset.emoji === draft.emoji));
  document.querySelectorAll("#me-statuses .chip").forEach((b) => b.classList.toggle("on", b.dataset.status === draft.status));
}

// Foto quadratisch zuschneiden und auf 256 px verkleinern, damit es in den Gerätespeicher passt (~20 KB)
function loadPhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 256, s = Math.min(img.width, img.height);
      const c = document.createElement("canvas");
      c.width = c.height = size;
      c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

$("#me-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try { draft.photo = await loadPhoto(file); updateDraftUI(); }
  catch { toast(t("mePhotoError")); }
});

$("#me-dialog").addEventListener("click", (e) => {
  const dlg = $("#me-dialog");
  if (e.target === dlg) return dlg.close(); // Tipp neben das Fenster
  const em = e.target.closest("[data-emoji]");
  if (em) { draft.emoji = em.dataset.emoji; draft.photo = ""; return updateDraftUI(); }
  const st = e.target.closest("[data-status]");
  if (st) { draft.status = draft.status === st.dataset.status ? "" : st.dataset.status; return updateDraftUI(); }
  if (e.target.closest("#me-photo-btn")) return $("#me-file").click();
  if (e.target.closest("#me-photo-remove")) { draft.photo = ""; return updateDraftUI(); }
  if (e.target.closest("#me-cancel")) return dlg.close();
  if (e.target.closest("#me-delete")) {
    if (!confirm(t("meDeleteConfirm"))) return;
    localStorage.removeItem("faktum-profile");
    dlg.close(); renderMeTab(); renderProfile();
    return;
  }
});

$("#me-form").addEventListener("submit", (e) => {
  e.preventDefault();
  draft.name = $("#me-name").value.trim().slice(0, 24);
  try { store.set("faktum-profile", draft); }
  catch { return toast(t("mePhotoError")); } // Speicher voll
  $("#me-dialog").close();
  renderMeTab();
  renderProfile();
  toast(t("meSaved"));
});

$("#profile-body").addEventListener("click", (e) => {
  if (e.target.closest('[data-act="edit-me"]')) openMeEditor();
  if (e.target.closest("#set-push")) toggleBell();
  const lg = e.target.closest("[data-lang-set]");
  if (lg && lg.dataset.langSet !== LANG) setLang(lg.dataset.langSet);
  const th = e.target.closest("[data-theme-set]");
  if (th) {
    window.THEME?.set(th.dataset.themeSet);
    for (const b of document.querySelectorAll("[data-theme-set]")) { const on = b === th; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); }
  }
});

// Serienschutz im Profil: Vorrat als Eiswürfel + Fortschritt bis zum nächsten
function freezeCardHTML(d) {
  const left = freezeLeft(), full = d.freeze >= FREEZE_MAX;
  const cubes = Array.from({ length: FREEZE_MAX }, (_, i) => `<i class="${i < d.freeze ? "on" : ""}">🧊</i>`).join("");
  return `
    <div class="freeze-card">
      <div class="freeze-cubes">${cubes}</div>
      <div class="rank-text">
        <b>${t("freezeTitle", { n: d.freeze, m: FREEZE_MAX })}</b>
        <span>${full ? t("freezeFull", { m: FREEZE_MAX }) : t("freezeNext", { n: left, d: dayWord(left) }).replace(/^🧊 /, "")}</span>
        ${full ? "" : `<div class="bar"><i style="width:${Math.round(((FREEZE_EVERY - left) / FREEZE_EVERY) * 100)}%"></i></div>`}
        <small>${t("freezeHow", { n: FREEZE_EVERY })}</small>
      </div>
    </div>`;
}

function renderProfile() {
  $('.tab[data-view="profile"]').classList.remove("dot-new");
  const d = profileData();
  const got = store.get("faktum-badges", {});
  const r = rankOf(d.read), next = RANKS[r + 1];
  const pct = (a, b) => (b ? Math.min(100, Math.round((a / b) * 100)) : 0);
  const rate = (a, b) => (b ? `${pct(a, b)}<small>%</small>` : "–");
  const stat = (v, label) => `<div><b>${v}</b><span>${label}</span></div>`;
  const earned = BADGES.filter((b) => got[b.id]).length;

  $("#profile-body").innerHTML = `
    ${meCardHTML()}
    <div class="rank">
      <div class="rank-icon">${RANK_ICONS[r]}</div>
      <div class="rank-text">
        <b>${t("rank" + r)}</b>
        <span>${next ? t("rankNext", { n: next - d.read, r: t("rank" + (r + 1)) }) : t("rankMax")}</span>
        ${next ? `<div class="bar"><i style="width:${pct(d.read - RANKS[r], next - RANKS[r])}%"></i></div>` : ""}
      </div>
    </div>

    <div class="quiz-stats profile-stats">
      ${stat(fmt(d.read), t("statRead"))}
      ${stat(fmt(d.sure), t("statSure"))}
      ${stat(`${d.streak}<small>🔥</small>`, t("pStreak", { b: d.best }))}
      ${stat(rate(d.quizRight, d.quizAnswered), t("pQuiz"))}
      ${stat(rate(d.mythRight, d.mythAnswered), t("pMyth"))}
      ${stat(fmt(d.days), t(d.days === 1 ? "pDays1" : "pDays"))}
    </div>

    ${freezeCardHTML(d)}

    <h3>${t("pReacts")}</h3>
    ${d.wow + d.known ? `
    <div class="react-stats">
      <div class="react-split">
        <span class="wow-part" style="flex:${d.wow}"></span><span class="known-part" style="flex:${d.known}"></span>
      </div>
      <p><b>🤯 ${fmt(d.wow)}</b> ${t("pWow")} · <b>🙂 ${fmt(d.known)}</b> ${t("pKnown")} · <b>${pct(d.wow, d.wow + d.known)} %</b> ${t("pNewToYou")}</p>
      ${d.topWowCat ? `<p class="react-top">${t("pTopWow", { c: `${CATS[d.topWowCat].emoji} ${esc(CATS[d.topWowCat].name)}` })}</p>` : ""}
    </div>` : `<p class="empty react-empty">${t("pReactsEmpty")}</p>`}

    <h3>${t("pCats")}</h3>
    <div class="cat-bars">
      ${Object.keys(CATS).filter((k) => d.totalCat[k]).map((k) => `
        <div class="cat-bar">
          <span>${CATS[k].emoji} ${esc(CATS[k].name)}</span>
          <div class="bar"><i style="width:${pct(d.perCat[k] || 0, d.totalCat[k])}%;background:${gradient(CATS[k])}"></i></div>
          <small>${d.perCat[k] || 0}/${d.totalCat[k]}</small>
        </div>`).join("")}
    </div>

    <h3>${t("pBadges")} <span class="saved-count">${earned}/${BADGES.length}</span></h3>
    ${BADGE_GROUPS.map((g) => {
      const list = BADGES.filter((b) => b.g === g), mine = list.filter((b) => got[b.id]);
      return `
    <details class="badge-group" data-group="${g}" ${openGroups.has(g) ? "open" : ""}>
      <summary>
        <span class="bg-name">${t("bg_" + g)}</span>
        <span class="bg-icons">${list.map((b) => `<i class="${got[b.id] ? "on" : ""}">${b.icon}</i>`).join("")}</span>
        <span class="bg-count">${mine.length}/${list.length}</span>
      </summary>
    <div class="badges">
      ${list.map((b) => {
        const v = Math.min(b.val(d), b.goal), on = !!got[b.id];
        const foot = on
          ? `<small>✓ ${new Date(got[b.id] + "T12:00").toLocaleDateString(LOCALE, { day: "numeric", month: "short" })}</small>`
          : b.goal > 1 ? `<div class="bar"><i style="width:${pct(v, b.goal)}%"></i></div><small>${v}/${b.goal}</small>` : `<small>${t("locked")}</small>`;
        return `
        <div class="badge ${on ? "on" : ""}">
          <div class="badge-icon">${b.icon}</div>
          <b>${t("b_" + b.id)}</b>
          <span>${t("d_" + b.id, { n: b.goal })}</span>
          ${foot}
        </div>`;
      }).join("")}
    </div>
    </details>`;
    }).join("")}

    <h3>${t("pSettings")}</h3>
    <div class="settings">
      <div class="set-row">
        <span class="set-label">${t("pTheme")}</span>
        <div class="seg" role="radiogroup" aria-label="${t("pTheme")}">
          ${[["system", "◐"], ["light", "☀︎"], ["dark", "☾"]].map(([v, i]) => {
            const on = window.THEME?.get() === v;
            return `<button role="radio" aria-checked="${on}" class="${on ? "on" : ""}" data-theme-set="${v}"><span aria-hidden="true">${i}</span> ${t("th" + v[0].toUpperCase() + v.slice(1))}</button>`;
          }).join("")}
        </div>
      </div>
      <div class="set-row">
        <span class="set-label">${t("pLang")}</span>
        <div class="seg seg-2" role="radiogroup" aria-label="${t("pLang")}">
          ${[["de", "Deutsch"], ["en", "English"]].map(([v, label]) =>
            `<button role="radio" aria-checked="${LANG === v}" class="${LANG === v ? "on" : ""}" data-lang-set="${v}" lang="${v}">${label}</button>`).join("")}
        </div>
      </div>
      <button class="set-row set-push" id="set-push" role="switch" aria-checked="false">
        <span class="set-text"><b>${t("pPush")}</b><small>${t("pPushSub")}</small></span>
        <span class="switch" aria-hidden="true"></span>
      </button>
    </div>`;
  setTimeout(updateBell); // Schalter-Zustand nachladen (fragt das Push-Abo ab)
}

// ---------- Events ----------
$("#stories").addEventListener("click", (e) => {
  const b = e.target.closest(".story");
  if (!b) return;
  activeCat = b.dataset.cat;
  renderStories();
  resetFeed();
});

$("#feed").addEventListener("click", (e) => {
  if (e.target.closest(".again")) { resetFeed(); toast(t("shuffled")); return; }
  const post = e.target.closest(".post");
  if (!post) return;
  if (e.target.closest(".save")) return toggleSave(post);
  const rb = e.target.closest(".react");
  if (rb) return setReaction(post, rb.dataset.r);
  if (e.target.closest(".learn")) return markLearned();
  // Erklärung aufklappen: per „… mehr“ oder Tipp auf den Text
  if (e.target.closest(".more-btn, .detail") && !e.target.closest("a")) return post.querySelector(".detail")?.classList.add("open");
});

$("#saved-grid").addEventListener("click", (e) => {
  const post = e.target.closest(".post");
  if (!post) return;
  if (e.target.closest(".save")) return toggleSave(post);
  const rb = e.target.closest(".react");
  if (rb) {
    setReaction(post, rb.dataset.r);
    if (savedCat === "wow" && reacts[post.dataset.id]?.r !== "wow") renderSaved(); // aus „Meine Wows“ entfernt
    return;
  }
  if (e.target.closest(".more-btn, .detail") && !e.target.closest("a")) return post.querySelector(".detail")?.classList.add("open");
});

document.querySelectorAll(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    const v = t.dataset.view;
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    showView(v);
  })
);

$("#btn-streak").addEventListener("click", streakInfo);
$("#btn-shuffle").addEventListener("click", () => { resetFeed(); toast(t("shuffled")); });

new IntersectionObserver((entries) => {
  if (entries[0].isIntersecting && !$("#feed").hidden) loadMore(4);
}, { rootMargin: "800px" }).observe($("#sentinel"));

// ---------- Benachrichtigungen (Web Push über den Worker faktum-push) ----------
const PUSH_URL = "https://faktum-push.faktum-push.workers.dev"; // Cloudflare Worker (Ordner worker/)
const VAPID_PUBLIC = "BBWx8xhtrhFrR3dLPQnpUv19XLmRK02aC6J6yXj7SZzVJWo3LKR_Rb-pkP1v-fzRtxwNsN53AcdtgSYtUsrIBlQ";
const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

const urlB64ToBytes = (b64) => {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const currentSub = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
const postJSON = (path, data) =>
  fetch(PUSH_URL + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });

// Serienstand an den Worker melden – nur wenn Push an ist. Damit erinnert er abends,
// falls die Serie heute zu reißen droht. Fehler sind egal (nächster Abgleich holt es nach).
async function syncStreak() {
  try {
    if (!pushSupported || Notification.permission !== "granted") return;
    const sub = await currentSub();
    if (!sub) return;
    const s = getStreak();
    await postJSON("/streak", { endpoint: sub.endpoint, last: s.last, count: s.count, freeze: s.freeze, lang: LANG });
  } catch {}
}

// Schalter „Mitteilungen“ im Profil. Kann das Gerät kein Push, erklärt ein Tipp darauf den Grund.
async function updateBell() {
  const sw = $("#set-push");
  if (!sw) return;
  sw.classList.toggle("unsupported", !pushSupported);
  const on = pushSupported && Notification.permission === "granted" && !!(await currentSub());
  sw.classList.toggle("on", on);
  sw.setAttribute("aria-checked", on);
}

async function toggleBell() {
  if (!pushSupported) {
    const iosVersion = +(navigator.userAgent.match(/OS (\d+)_(\d+)/) || []).slice(1, 3).join(".") || 0;
    return toast(
      isIOS && !isStandalone ? t("iosHome")
      : isIOS && iosVersion && iosVersion < 16.4 ? t("iosOld", { v: iosVersion })
      : t("noPush")
    );
  }
  try {
    const existing = await currentSub();
    if (existing && Notification.permission === "granted") {
      await postJSON("/unsubscribe", { endpoint: existing.endpoint }).catch(() => {});
      await existing.unsubscribe();
      toast(t("pushOff"));
    } else {
      if ((await Notification.requestPermission()) !== "granted") {
        toast(t("pushDenied"));
        return updateBell();
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = existing || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToBytes(VAPID_PUBLIC) }));
      const res = await postJSON("/subscribe", { ...sub.toJSON(), lang: LANG });
      if (!res.ok) throw new Error(`Server antwortet ${res.status}`);
      toast(t("pushOn"));
      syncStreak();
    }
  } catch (err) {
    console.error("Push:", err);
    toast(t("pushFail"));
  }
  updateBell();
}

// ---------- Start ----------
(async function init() {
  const [own, wiki] = await Promise.all([loadFacts(), loadWiki(), loadQuiz()]);
  FACTS = [...own, ...wiki];
  // Gesehen-Liste aufräumen: alte Wikipedia-Beiträge (nach 7 Tagen weg) fliegen raus
  const ids = new Set(FACTS.map((f) => String(f.id)));
  for (const id of Object.keys(feedSeen)) if (!ids.has(id)) delete feedSeen[id];
  store.set("faktum-seen", feedSeen);
  DAILY = pickDaily();
  const rescued = Serie.bridge(); // verpasste Tage mit Serienschutz überbrücken
  renderStreak();
  renderStories();
  resetFeed();
  updateBell();
  syncStreak(); // bestehende Abos und Sprachwechsel nachtragen (Worker schreibt nur bei Änderung)
  countDay();
  checkBadges(true);
  renderMeTab();
  const fresh = FACTS.filter((f) => f.added === TODAY).length;
  if (rescued) toast(t(rescued === 1 ? "freezeUsed1" : "freezeUsed", { n: rescued, s: streakNow() }));
  else if (fresh) toast(t("freshToday", { n: fresh }));
})();

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("sw.js").then((reg) => reg.update()).catch(() => {});
  // Hat sich eine neue App-Version installiert: einmal neu laden, damit sie sofort sichtbar ist
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !sessionStorage.getItem("faktum-reloaded")) {
      sessionStorage.setItem("faktum-reloaded", "1");
      location.reload();
    }
  });
}
