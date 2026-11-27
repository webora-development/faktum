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
let likes = new Set(store.get("faktum-likes").map(String));
let saves = new Set(store.get("faktum-saves").map(String));
let activeCat = "alle";
let queue = [];
let firstPass = true;
let shownCount = 0;
let DAILY = null; // Fakt des Tages – für alle gleich

const ICON = {
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.4C1.4 7.6 3.6 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.6 0 5.8 3.6 4.5 7.1-1.8 4.8-9.3 9.4-9.3 9.4z"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/></svg>',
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

// Stabile Pseudo-Likezahl pro Fakt, damit der Feed lebendig wirkt
const hash = (id) => [...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const baseLikes = (id) => (hash(id) % 9000) + 400;
const fmt = (n) => n.toLocaleString("de-DE");
const gradient = (c) => `linear-gradient(150deg, ${c.grad[0]}, ${c.grad[1]})`;
const findFact = (id) => FACTS.find((x) => String(x.id) === String(id)) || store.get("faktum-saved-data", {})[id];

// ---------- Daten laden ----------
async function loadFacts() {
  try {
    const r = await fetch("facts.json", { cache: "no-cache" });
    return await r.json();
  } catch {
    return [];
  }
}

async function loadWiki() {
  const cache = store.get("faktum-wiki", {});
  if (cache[TODAY]?.length) return cache[TODAY];
  try {
    const [y, m, d] = TODAY.split("-");
    const r = await fetch(`https://api.wikimedia.org/feed/v1/wikipedia/de/onthisday/selected/${m}/${d}`);
    const j = await r.json();
    const items = (j.selected || []).map((e, i) => {
      const p = e.pages?.find((p) => p.thumbnail) || e.pages?.[0] || {};
      // Wikimedia liefert nur feste Thumbnail-Größen – darum Original (wenn klein genug) oder das gelieferte Thumbnail unverändert
      const img = p.originalimage?.width <= 1200 ? p.originalimage.source : p.thumbnail?.source;
      const yearLabel = e.year < 0 ? `${-e.year} vor Christus` : e.year;
      return {
        id: `w${TODAY}-${i}`,
        cat: "heute",
        kicker: `Heute vor ${+y - e.year} Jahren · ${yearLabel}`,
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
    store.set("faktum-wiki", cache);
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
const getStreak = () => store.get("faktum-streak", { last: "", count: 0, best: 0 });
const streakNow = () => { const s = getStreak(); return s.last === TODAY || s.last === YESTERDAY ? s.count : 0; };
const doneToday = () => getStreak().last === TODAY;

function markLearned() {
  const s = getStreak();
  if (s.last === TODAY) return;
  s.count = s.last === YESTERDAY ? s.count + 1 : 1;
  s.best = Math.max(s.best || 0, s.count);
  s.last = TODAY;
  store.set("faktum-streak", s);
  renderStreak(true);
  const btn = $("#feed .post.daily .learn");
  if (btn) { btn.classList.add("done"); btn.textContent = `🔥 Erledigt – ${s.count} ${s.count === 1 ? "Tag" : "Tage"} am Stück`; }
  toast(s.count === 1 ? "Serie gestartet! Komm morgen wieder." : s.count === s.best && s.count > 1 ? `Neuer Rekord: ${s.count} Tage!` : `${s.count} Tage am Stück!`);
}

function renderStreak(pop = false) {
  const b = $("#btn-streak");
  const n = streakNow();
  b.querySelector("b").textContent = n;
  b.classList.toggle("lit", doneToday());
  b.setAttribute("aria-label", `Serie: ${n} Tage`);
  if (pop) { b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
}

function streakInfo() {
  const s = getStreak(), n = streakNow();
  const msg = doneToday()
    ? `🔥 ${n} ${n === 1 ? "Tag" : "Tage"} am Stück · Rekord ${s.best}`
    : n ? `Noch nicht gelernt heute – sonst reißt deine Serie von ${n} Tagen`
    : "Lerne den Fakt des Tages oder schaffe die Mythos-Runde, um eine Serie zu starten";
  toast(msg);
  if (!doneToday()) { showView("feed"); if (activeCat !== "alle") { activeCat = "alle"; renderStories(); resetFeed(); } }
}

// ---------- Rendering ----------
function renderStories() {
  const cats = [["alle", { name: "Alle", emoji: "✨", grad: ["#ff4d6d", "#ffd166"] }], ...Object.entries(CATS)];
  $("#stories").innerHTML = cats
    .filter(([key]) => key === "alle" || FACTS.some((f) => f.cat === key))
    .map(([key, c]) => `
      <button class="story ${key === activeCat ? "active" : ""}" data-cat="${key}">
        <span class="ring ${key === "heute" ? "fresh" : ""}"><span class="bubble" style="background:${gradient(c)}">${c.emoji}</span></span>
        ${c.name}
      </button>`)
    .join("");
}

// Jeder Fakt kommt genau einmal: Neues von heute zuerst, danach der Rest gemischt.
function refill() {
  const pool = FACTS.filter((f) => (activeCat === "alle" || f.cat === activeCat) && !(activeCat === "alle" && f === DAILY));
  queue = [...shuffle(pool.filter((f) => f.added === TODAY)), ...shuffle(pool.filter((f) => f.added !== TODAY))];
  shownCount = 0;
  firstPass = false;
}

// Ende des Feeds statt Endlosschleife
function showEnd() {
  if ($("#feed .feed-end")) return;
  const where = activeCat === "alle" ? "" : ` aus „${CATS[activeCat].name}“`;
  $("#feed").insertAdjacentHTML("beforeend", `
    <div class="feed-end">
      <div class="check">✓</div>
      <b>Du hast alle ${shownCount} Beiträge${where} gesehen</b>
      <p>Morgen früh kommen neue Fakten dazu.</p>
      <button class="again">Nochmal von vorn</button>
    </div>`);
}

function splitDetail(text) {
  // Erster Satz als Vorschau – Satzende = Buchstabe + Punkt + Großbuchstabe (nicht "27. August")
  const cut = text.search(/(?<=[a-zäöüß)])\.\s(?=[A-ZÄÖÜ])/);
  return cut < 0 ? [text, ""] : [text.slice(0, cut + 1), text.slice(cut + 2)];
}

function postHTML(f, daily = false) {
  const c = CATS[f.cat];
  const id = String(f.id);
  const liked = likes.has(id), saved = saves.has(id);
  const isNew = f.added === TODAY;
  const [head, rest] = splitDetail(f.detail || "");
  const bg = f.image
    ? `linear-gradient(180deg, rgba(0,0,0,.25), rgba(0,0,0,.8)), url('${esc(f.image)}') center/cover, ${gradient(c)}`
    : gradient(c);
  const sourceHTML = f.url
    ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.source)}</a>`
    : esc(f.source);
  return `
  <article class="post ${daily ? "daily" : ""}" data-id="${esc(id)}">
    <div class="post-head">
      <span class="avatar" style="background:${gradient(c)}">${c.emoji}</span>
      <div><b>${c.name}${isNew ? '<span class="new">NEU</span>' : ""}</b><small>Quelle: ${esc(f.source)}</small></div>
    </div>
    <div class="card ${f.image ? "photo" : ""}" style="background:${bg}">
      <span class="kicker">${daily ? `★ Fakt des Tages · ${new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long" })}` : esc(f.kicker || "Wusstest du?")}</span>
      <p class="fact">${esc(f.fact)}</p>
      ${typeof f.id === "number" ? `<span class="num">Fakt #${String(f.id).padStart(3, "0")}</span>` : ""}
      ${f.image ? "" : `<span class="emoji">${c.emoji}</span>`}
      <div class="burst">${ICON.heart}</div>
    </div>
    <div class="actions">
      <button class="like ${liked ? "on" : ""}" aria-label="Gefällt mir">${ICON.heart}</button>
      <button class="share" aria-label="Teilen">${ICON.share}</button>
      <span class="spacer"></span>
      <button class="save ${saved ? "on" : ""}" aria-label="Speichern">${ICON.save}</button>
    </div>
    <div class="likes">${fmt(baseLikes(id) + (liked ? 1 : 0))} Gefällt mir</div>
    <p class="detail"><b>faktum</b> ${esc(head)}<span class="more-text"> ${esc(rest)}</span>
      ${rest ? '<button class="more-btn">… mehr</button>' : ""}
      <span class="source">Quelle: ${sourceHTML}</span>
    </p>
    ${daily ? `<button class="learn ${doneToday() ? "done" : ""}">${doneToday() ? `🔥 Erledigt – ${streakNow()} ${streakNow() === 1 ? "Tag" : "Tage"} am Stück` : "✓ Gelernt – Serie weiterführen"}</button>` : ""}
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

function resetFeed() {
  queue = [];
  firstPass = true;
  $("#feed").innerHTML = activeCat === "alle" && DAILY ? postHTML(DAILY, true) : "";
  if ($("#feed .post.daily")) seenObserver.observe($("#feed .post.daily"));
  window.scrollTo({ top: 0 });
  loadMore(4);
}

// ---------- Aktionen ----------
function toggleLike(post, forceOn = false) {
  const id = post.dataset.id;
  if (likes.has(id) && !forceOn) likes.delete(id); else likes.add(id);
  store.set("faktum-likes", [...likes]);
  const on = likes.has(id);
  post.querySelector(".like").classList.toggle("on", on);
  post.querySelector(".likes").textContent = `${fmt(baseLikes(id) + (on ? 1 : 0))} Gefällt mir`;
}

function toggleSave(post) {
  const id = post.dataset.id;
  const data = store.get("faktum-saved-data", {}); // Kopie, damit Wikipedia-Beiträge auch morgen noch da sind
  if (saves.has(id)) { saves.delete(id); delete data[id]; }
  else { saves.add(id); data[id] = findFact(id); }
  store.set("faktum-saves", [...saves]);
  store.set("faktum-saved-data", data);
  post.querySelector(".save").classList.toggle("on", saves.has(id));
  toast(saves.has(id) ? "Gespeichert" : "Entfernt");
}

async function share(post) {
  const f = findFact(post.dataset.id);
  const text = `${f.kicker || "Wusstest du?"} ${f.fact} (Quelle: ${f.source}${f.url ? " " + f.url : ""})`;
  try {
    if (navigator.share) await navigator.share({ title: "faktum", text });
    else { await navigator.clipboard.writeText(text); toast("Kopiert – jetzt einfügen und teilen"); }
  } catch { /* Teilen abgebrochen */ }
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 1800);
}

function renderSaved() {
  const items = [...saves].map(findFact).filter(Boolean);
  $("#saved-empty").hidden = items.length > 0;
  $("#saved-grid").innerHTML = items
    .map((f) => `<button class="tile" data-id="${esc(f.id)}" style="background:${gradient(CATS[f.cat])}">${esc(f.fact)}</button>`)
    .join("");
}

function showView(view) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === view));
  const inFeed = view === "feed";
  $("#saved").hidden = view !== "saved";
  $("#quiz").hidden = view !== "quiz";
  $("#myth").hidden = view !== "myth";
  $("#feed").hidden = $("#stories").hidden = $("#sentinel").hidden = !inFeed;
  if (view === "saved") renderSaved();
  if (view === "myth") startMyths();
  if (view === "quiz") startQuiz();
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
    QUIZ = Object.fromEntries(list.map((q) => [String(q.id), q]));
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
  if (!QUIZ[id]) return;
  if (!sessionSeen.includes(id)) sessionSeen.push(id);
  const l = learn();
  if (!l[id]) { l[id] = { box: 0, due: TODAY }; store.set("faktum-learn", l); }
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
  const next = right ? (c.box >= SURE_BOX ? "Sitzt! Wir fragen erst in " + INTERVALS[c.box] + " Tagen wieder." : `Nächste Wiederholung in ${INTERVALS[c.box]} ${INTERVALS[c.box] === 1 ? "Tag" : "Tagen"}.`) : "Kommt morgen nochmal dran.";
  after.innerHTML = `
    <b class="${right ? "right" : "wrong"}">${right ? "Richtig!" : "Nicht ganz."}</b>
    ${f ? `<p>${esc(f.fact)}</p>` : ""}
    <small>${next}</small>
    ${box.dataset.where === "page" ? `<button class="learn quiz-next">Weiter →</button>` : ""}`;
  if (box.dataset.where === "page") quizSession.answered++, right && quizSession.right++;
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
    <div class="post-head">
      <span class="avatar quiz-avatar">🧠</span>
      <div><b>Kurz-Quiz</b><small>Erinnerst du dich?</small></div>
    </div>
    ${quizHTML(id, "feed")}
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
    <div><b>${fmt(l.length)}</b><span>gelesen</span></div>
    <div><b>${fmt(sure)}</b><span>sicher gemerkt</span></div>
    <div><b>${fmt(due)}</b><span>heute fällig</span></div>`;
}

function nextQuiz() {
  renderQuizStats();
  const stage = $("#quiz-stage");
  const id = quizSession.ids.shift();
  if (id && QUIZ[id]) {
    const f = findFact(id), c = CATS[f?.cat] || CATS.alltag;
    stage.innerHTML = `
      <div class="quiz-card" style="background:${gradient(c)}">
        <span class="kicker">${c.emoji} ${c.name}${quizSession.free ? " · Freies Üben" : ""}</span>
        ${quizHTML(id, "page")}
      </div>`;
    return;
  }
  const read = Object.keys(learn()).filter((x) => QUIZ[x]);
  const l = learn();
  const tomorrow = read.filter((x) => l[x].due === addDays(1)).length;
  if (!read.length) {
    stage.innerHTML = `<div class="feed-end"><div class="check">🧠</div><b>Noch nichts zum Abfragen</b>
      <p>Lies ein paar Fakten im Feed. Danach fragen wir dich hier ab, damit sie hängen bleiben.</p></div>`;
    return;
  }
  const result = quizSession.answered ? `<p>${quizSession.right} von ${quizSession.answered} richtig.</p>` : "";
  stage.innerHTML = `
    <div class="feed-end">
      <div class="check">✓</div>
      <b>${quizSession.free ? "Übungsrunde fertig" : "Alles wiederholt"}</b>
      ${result}
      <p>${tomorrow ? `Morgen ${tomorrow === 1 ? "ist 1 Frage" : `sind ${tomorrow} Fragen`} fällig.` : "Lies im Feed weiter – neue Fakten kommen dann hier dran."}</p>
      <button class="again quiz-free">Freies Üben (10 Fragen)</button>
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
    try { MYTHS = await (await fetch("myths.json", { cache: "no-cache" })).json(); } catch { MYTHS = []; }
  }
  if (!MYTHS.length) { $("#myth-stage").innerHTML = `<p class="empty">Gerade keine Verbindung. Versuch es gleich nochmal.</p>`; return; }
  renderMyth();
}

function renderMythStats(round) {
  const done = Object.keys(round.answers).length;
  const right = Object.values(round.answers).filter(Boolean).length;
  const s = mythStats();
  $("#myth-score").innerHTML = done ? `Heute <b>${right} von ${done}</b> richtig` : `Heute <b>${round.ids.length} Aussagen</b>`;
  $("#myth-total").textContent = s.answered ? `Insgesamt ${fmt(s.right)} von ${fmt(s.answered)} richtig (${Math.round((s.right / s.answered) * 100)} %)` : "Fünf Aussagen pro Tag – um Mitternacht kommt eine neue Runde.";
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
      <span class="kicker">${c.emoji} ${c.name} · ${pos} von ${round.ids.length}</span>
      <p class="fact">${esc(m.claim)}</p>
      ${answered ? `<span class="myth-stamp ${m.answer ? "yes" : "no"}">${m.answer ? "Fakt" : "Mythos"}</span>` : ""}
    </div>
    ${answered ? `
    <div class="myth-result">
      <b class="${right ? "right" : "wrong"}">${right ? "Richtig!" : "Leider daneben."}</b>
      <p>${esc(m.explain)}</p>
      <span class="source">Quelle: ${m.url ? `<a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.source)}</a>` : esc(m.source)}</span>
      <button class="learn myth-next">${pos === round.ids.length ? "Runde abschließen →" : "Nächste Aussage →"}</button>
    </div>` : `
    <div class="myth-choices">
      <button class="myth-btn no" data-guess="false">✗ Mythos</button>
      <button class="myth-btn yes" data-guess="true">✓ Fakt</button>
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
  if (Object.keys(round.answers).length === round.ids.length) markLearned(); // geschaffte Runde zählt für die Serie
}

let countdownTimer;
function renderRoundEnd(round) {
  const right = Object.values(round.answers).filter(Boolean).length;
  const n = round.ids.length;
  const msg = right === n ? "Perfekt, alles richtig!" : right >= n - 1 ? "Stark!" : right >= n / 2 ? "Gut gemacht!" : "Morgen klappt es besser!";
  const streak = streakNow();
  $("#myth-stage").innerHTML = `
    <div class="round-end">
      <div class="check">${right}/${n}</div>
      <b>${msg}</b>
      <p>Die Tagesrunde ist geschafft${doneToday() ? ` · 🔥 ${streak} ${streak === 1 ? "Tag" : "Tage"} am Stück` : ""}.</p>
      <p class="next-round">Neue Runde in <b id="myth-countdown"></b></p>
      <ul class="round-list">
        ${round.ids.map((id) => {
          const m = MYTHS.find((x) => x.id === id);
          return m ? `<li class="${round.answers[id] ? "ok" : "bad"}"><span>${round.answers[id] ? "✓" : "✗"}</span><p>${esc(m.claim)} <em>${m.answer ? "Fakt" : "Mythos"}</em></p></li>` : "";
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
    el.textContent = `${h} Std. ${String(mnt).padStart(2, "0")} Min. ${String(sec).padStart(2, "0")} Sek.`;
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

// ---------- Events ----------
$("#stories").addEventListener("click", (e) => {
  const b = e.target.closest(".story");
  if (!b) return;
  activeCat = b.dataset.cat;
  renderStories();
  resetFeed();
});

let lastTap = 0;
$("#feed").addEventListener("click", (e) => {
  if (e.target.closest(".again")) { resetFeed(); toast("Neu gemischt"); return; }
  const post = e.target.closest(".post");
  if (!post) return;
  if (e.target.closest(".like")) return toggleLike(post);
  if (e.target.closest(".save")) return toggleSave(post);
  if (e.target.closest(".share")) return share(post);
  if (e.target.closest(".learn")) return markLearned();
  if (e.target.closest(".more-btn")) return post.querySelector(".detail").classList.add("open");
  if (e.target.closest(".card")) {
    const now = Date.now();
    if (now - lastTap < 320) { // Doppeltipp = Like
      toggleLike(post, true);
      const burst = post.querySelector(".burst");
      burst.classList.remove("go"); void burst.offsetWidth; burst.classList.add("go");
    }
    lastTap = now;
  }
});

$("#saved-grid").addEventListener("click", (e) => {
  const tile = e.target.closest(".tile");
  if (!tile) return;
  const f = findFact(tile.dataset.id);
  showView("feed");
  $("#feed").insertAdjacentHTML("afterbegin", postHTML(f));
});

document.querySelectorAll(".tab").forEach((t) =>
  t.addEventListener("click", () => {
    const v = t.dataset.view;
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    showView(v);
  })
);

$("#btn-streak").addEventListener("click", streakInfo);
$("#btn-shuffle").addEventListener("click", () => { resetFeed(); toast("Neu gemischt"); });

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

async function updateBell() {
  const bell = $("#btn-bell");
  // Glocke immer zeigen – kann das Gerät kein Push, erklärt ein Tipp darauf den Grund
  bell.hidden = false;
  bell.classList.toggle("unsupported", !pushSupported);
  const on = pushSupported && Notification.permission === "granted" && !!(await currentSub());
  bell.classList.toggle("on", on);
  bell.setAttribute("aria-label", on ? "Benachrichtigungen ausschalten" : "Benachrichtigungen einschalten");
}

async function toggleBell() {
  if (!pushSupported) {
    const iosVersion = +(navigator.userAgent.match(/OS (\d+)_(\d+)/) || []).slice(1, 3).join(".") || 0;
    return toast(
      isIOS && !isStandalone ? "Öffne faktum über das Icon auf dem Home-Bildschirm"
      : isIOS && iosVersion && iosVersion < 16.4 ? `Braucht iOS 16.4 oder neuer (du hast ${iosVersion})`
      : "Dieser Browser kann keine Benachrichtigungen"
    );
  }
  try {
    const existing = await currentSub();
    if (existing && Notification.permission === "granted") {
      await postJSON("/unsubscribe", { endpoint: existing.endpoint }).catch(() => {});
      await existing.unsubscribe();
      toast("Benachrichtigungen aus");
    } else {
      if ((await Notification.requestPermission()) !== "granted") {
        toast("Benachrichtigungen sind nicht erlaubt");
        return updateBell();
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = existing || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToBytes(VAPID_PUBLIC) }));
      const res = await postJSON("/subscribe", sub.toJSON());
      if (!res.ok) throw new Error(`Server antwortet ${res.status}`);
      toast("Benachrichtigungen an");
    }
  } catch (err) {
    console.error("Push:", err);
    toast("Hat nicht geklappt – bitte später nochmal");
  }
  updateBell();
}
$("#btn-bell").addEventListener("click", toggleBell);

// ---------- Start ----------
(async function init() {
  const [own, wiki] = await Promise.all([loadFacts(), loadWiki(), loadQuiz()]);
  FACTS = [...own, ...wiki];
  DAILY = pickDaily();
  renderStreak();
  renderStories();
  resetFeed();
  updateBell();
  const fresh = FACTS.filter((f) => f.added === TODAY).length;
  if (fresh) toast(`${fresh} neue Beiträge heute`);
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
