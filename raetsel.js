// faktum – Tagesrätsel „Welches Land?“: jeden Tag ein Land, für alle gleich.
// Hinweise: 3 geprüfte Fakten (Name geschwärzt), dann Kontinent und Anfangsbuchstabe. 6 Tipps.
// Daten: raetsel.json (gebaut mit tools/raetsel-build.mjs) + countries.json für die Auflösung.
const $ = (s) => document.querySelector(s);
const LANG = localStorage.getItem("faktum-lang") || (/^de\b/i.test(navigator.language || "") ? "de" : "en");
const MAX = 6;
const APP_URL = "https://webora-development.github.io/faktum/raetsel.html";

const TXT = {
  de: {
    back: "Zurück zu faktum", title: "Welches Land?", no: (n) => `Rätsel #${n}`,
    intro: "Ein Land, drei geprüfte Fakten. Jeder falsche Tipp deckt einen neuen Hinweis auf.",
    ph: "Land tippen …", nothing: "Kein Land gefunden", left: (n) => (n === 1 ? "Letzter Tipp!" : `Noch ${n} Tipps`),
    continent: "Kontinent", letter: "Anfangsbuchstabe", letters: (n) => `${n} Buchstaben`,
    locked: (k) => `Hinweis ${k} kommt nach dem nächsten falschen Tipp`,
    twice: "Das hast du schon getippt",
    won: ["Volltreffer beim ersten Tipp!", "Stark – nach zwei Tipps!", "Gut gemacht!", "Geschafft!", "Knapp, aber geschafft!", "Puh – im letzten Moment!"],
    lost: "Diesmal nicht", wasIt: (c) => `Gesucht war ${c}.`,
    share: "Ergebnis teilen", copied: "Ergebnis kopiert – jetzt einfügen und teilen",
    globe: "Auf dem Globus ansehen", factsAbout: (c) => `Das steckte hinter ${c}`, source: "Quelle",
    played: "Gespielt", winRate: "Gelöst", cur: "Serie", best: "Rekord",
    freezeEarned: "🧊 Serienschutz verdient – er rettet einen verpassten Tag",
    next: "Nächstes Rätsel in", streak: (n) => `🔥 Zählt für deine Serie: ${n} ${n === 1 ? "Tag" : "Tage"}`,
    error: "Das Rätsel konnte nicht geladen werden. Bist du online?",
    cont: { AF: "Afrika", AS: "Asien", EU: "Europa", NA: "Nord- und Mittelamerika", SA: "Südamerika", OC: "Ozeanien" },
  },
  en: {
    back: "Back to faktum", title: "Which country?", no: (n) => `Puzzle #${n}`,
    intro: "One country, three verified facts. Every wrong guess reveals a new clue.",
    ph: "Type a country …", nothing: "No country found", left: (n) => (n === 1 ? "Last guess!" : `${n} guesses left`),
    continent: "Continent", letter: "First letter", letters: (n) => `${n} letters`,
    locked: (k) => `Clue ${k} unlocks after your next wrong guess`,
    twice: "You already guessed that",
    won: ["Bullseye on the first guess!", "Great – two guesses!", "Well done!", "Got it!", "Close, but you got it!", "Phew – just in time!"],
    lost: "Not this time", wasIt: (c) => `The answer was ${c}.`,
    share: "Share result", copied: "Result copied – paste it anywhere",
    globe: "See it on the globe", factsAbout: (c) => `The facts about ${c}`, source: "Source",
    played: "Played", winRate: "Solved", cur: "Streak", best: "Best",
    freezeEarned: "🧊 Streak freeze earned – it saves one missed day",
    next: "Next puzzle in", streak: (n) => `🔥 Counts for your streak: ${n} ${n === 1 ? "day" : "days"}`,
    error: "The puzzle couldn't be loaded. Are you online?",
    cont: { AF: "Africa", AS: "Asia", EU: "Europe", NA: "North & Central America", SA: "South America", OC: "Oceania" },
  },
}[LANG];

const store = {
  get: (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
const flag = (iso) => String.fromCodePoint(...[...iso].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
const dn = (lang) => { try { const d = new Intl.DisplayNames([lang], { type: "region" }); return (iso) => d.of(iso); } catch { return (iso) => iso; } };
const nameOf = dn(LANG), enName = dn("en"), deName = dn("de");

const dayStr = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString("sv-SE"); };
const TODAY = dayStr(), YESTERDAY = dayStr(-1);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// Zusätzliche Suchbegriffe (wie auf der Welt-Seite)
const ALIAS = {
  US: ["usa", "amerika", "america", "vereinigte staaten"], GB: ["uk", "england", "großbritannien", "grossbritannien", "britain", "schottland", "wales"],
  AE: ["vae", "uae", "dubai"], NL: ["holland"], CZ: ["tschechei"], KR: ["korea", "südkorea", "sudkorea"], KP: ["nordkorea"],
  CI: ["elfenbeinküste", "ivory coast"], MM: ["birma", "burma"], CD: ["kongo", "congo"], SZ: ["swasiland", "swaziland"],
  RU: ["russland"], TR: ["turkey", "turkiye"], CH: ["schweiz"], VA: ["vatikan", "vatican"], CV: ["kap verde", "cape verde"],
  FM: ["mikronesien", "micronesia"], TL: ["osttimor", "east timor"], MK: ["mazedonien", "macedonia"], PS: ["palästina", "palestine"],
};

// Entfernung (km) und Himmelsrichtung zwischen zwei Mittelpunkten [lat, lng]
const rad = (d) => (d * Math.PI) / 180;
function distance([la1, lo1], [la2, lo2]) {
  const a = Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(a)));
}
function arrow([la1, lo1], [la2, lo2]) {
  const y = Math.sin(rad(lo2 - lo1)) * Math.cos(rad(la2));
  const x = Math.cos(rad(la1)) * Math.sin(rad(la2)) - Math.sin(rad(la1)) * Math.cos(rad(la2)) * Math.cos(rad(lo2 - lo1));
  const deg = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  return ["⬆️", "↗️", "➡️", "↘️", "⬇️", "↙️", "⬅️", "↖️"][Math.round(deg / 45) % 8];
}
const band = (km) => (km === 0 ? "hit" : km < 1000 ? "near" : km < 3000 ? "mid" : "far");
const SQUARE = { hit: "🟩", near: "🟨", mid: "🟧", far: "🟥" };

let R, COUNTRY_FACTS = {}, N, TARGET, LIST = [];

// Spielstand: { n, guesses: [iso], over, won }
const getGame = () => { const g = store.get("faktum-raetsel", null); return g && g.n === N ? g : { n: N, guesses: [], over: false, won: false }; };
const getStats = () => ({ played: 0, won: 0, cur: 0, best: 0, lastWon: 0, dist: [0, 0, 0, 0, 0, 0], ...store.get("faktum-raetsel-stats", {}) });

// Gelöstes oder gespieltes Rätsel zählt wie der Fakt des Tages für die Serie (gleiche Logik wie app.js)
function markLearned() {
  const s = Serie.learn(); // inkl. Serienschutz, siehe serie.js
  if (s.earned) setTimeout(() => toast(TXT.freezeEarned), 2800);
  return s.count;
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 2600);
}

// ---------- Anzeige ----------
function hintsFor(wrong) {
  const facts = R.hints[TARGET].map((h) => h[LANG] || h.de);
  const name = nameOf(TARGET);
  const all = [
    ...facts.map((f) => ({ fact: true, html: esc(f).replace(/■■■/g, '<span class="blk">■■■</span>') })),
    { html: `<b>${TXT.continent}:</b> ${TXT.cont[R.geo[TARGET][0]]}` },
    { html: `<b>${TXT.letter}:</b> ${esc(name[0])} · ${TXT.letters(name.replace(/[^\p{L}]/gu, "").length)}` },
  ];
  return all.slice(0, Math.min(wrong + 1, all.length));
}

function render() {
  const g = getGame();
  const wrong = g.guesses.filter((i) => i !== TARGET).length;
  const shown = g.over ? hintsFor(MAX) : hintsFor(wrong);
  const total = hintsFor(MAX).length;
  $("#r-hints").innerHTML =
    shown.map((h, i) => `<li class="r-hint ${h.fact ? "fact" : ""}" data-n="${i + 1}">${h.html}</li>`).join("") +
    (!g.over && shown.length < total ? `<li class="r-hint locked" data-n="${shown.length + 1}">${TXT.locked(shown.length + 1)}</li>` : "");

  $("#r-rows").innerHTML = g.guesses.map((iso) => {
    const km = iso === TARGET ? 0 : distance(R.geo[iso].slice(1), R.geo[TARGET].slice(1));
    return `<li class="r-row ${band(km)}"><span class="flag">${flag(iso)}</span><span class="name">${esc(nameOf(iso))}</span>
      <span class="km">${km ? `${km.toLocaleString(LANG)} km` : "✓"}</span><span class="dir">${km ? arrow(R.geo[iso].slice(1), R.geo[TARGET].slice(1)) : "🎉"}</span></li>`;
  }).reverse().join("");

  $("#r-guess").hidden = g.over;
  $("#r-left").hidden = g.over;
  $("#r-left").textContent = TXT.left(MAX - g.guesses.length);
  if (g.over) renderEnd(g);
}

function shareText(g) {
  const squares = g.guesses.map((iso) => SQUARE[band(iso === TARGET ? 0 : distance(R.geo[iso].slice(1), R.geo[TARGET].slice(1)))]).join("");
  return `faktum #${N} 🌍 ${g.won ? g.guesses.length : "X"}/${MAX}\n${squares}\n${APP_URL}`;
}

let countdownTimer;
function renderEnd(g) {
  const s = getStats();
  const name = nameOf(TARGET);
  const facts = (COUNTRY_FACTS[TARGET]?.facts || []).slice(0, 3).map((f) => (LANG === "en" && f.en ? { ...f, ...f.en } : f));
  const streak = store.get("faktum-streak", { count: 0 }).count;
  $("#r-end").hidden = false;
  $("#r-end").innerHTML = `
    <span class="big-flag">${flag(TARGET)}</span>
    <h2>${g.won ? TXT.won[g.guesses.length - 1] : TXT.lost}</h2>
    <p>${TXT.wasIt(`<b>${esc(name)}</b>`)}</p>
    <div class="r-squares">${esc(shareText(g).split("\n")[1])}</div>
    <button class="r-share" id="r-share">${TXT.share}</button>
    <a class="r-globe" href="welt.html#${TARGET}">🌍 ${TXT.globe}</a>
    <p>${TXT.streak(streak)}</p>
    <div class="r-stats">
      <div><b>${s.played}</b><span>${TXT.played}</span></div>
      <div><b>${s.played ? Math.round((s.won / s.played) * 100) : 0}%</b><span>${TXT.winRate}</span></div>
      <div><b>${s.cur}</b><span>${TXT.cur}</span></div>
      <div><b>${s.best}</b><span>${TXT.best}</span></div>
    </div>
    <p class="r-next">${TXT.next} <b id="r-countdown"></b></p>
    ${facts.length ? `<ul class="r-facts">${facts.map((f) => `<li>${esc(f.fact)}${f.url ? ` <a href="${esc(f.url)}" target="_blank" rel="noopener">${TXT.source}: ${esc(f.source)}</a>` : ""}</li>`).join("")}</ul>` : ""}`;
  const tick = () => {
    if (dayStr() !== TODAY) { clearInterval(countdownTimer); return location.reload(); } // Mitternacht: neues Rätsel
    const mid = new Date(); mid.setHours(24, 0, 0, 0);
    const left = mid - Date.now();
    const h = Math.floor(left / 3.6e6), m = Math.floor((left % 3.6e6) / 6e4), sec = Math.floor((left % 6e4) / 1e3);
    $("#r-countdown").textContent = `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  };
  clearInterval(countdownTimer);
  tick();
  countdownTimer = setInterval(tick, 1000);
}

async function share() {
  const text = shareText(getGame());
  try {
    if (navigator.share) return await navigator.share({ text });
  } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); toast(TXT.copied); } catch { prompt("", text); }
}

// ---------- Tippen ----------
function guess(iso) {
  const g = getGame();
  if (g.over || !R.geo[iso]) return;
  if (g.guesses.includes(iso)) { toast(TXT.twice); return; }
  g.guesses.push(iso);
  g.won = iso === TARGET;
  g.over = g.won || g.guesses.length >= MAX;
  store.set("faktum-raetsel", g);
  if (g.over) {
    const s = getStats();
    s.played++;
    if (g.won) {
      s.won++;
      s.dist[g.guesses.length - 1]++;
      s.cur = s.lastWon === N - 1 ? s.cur + 1 : 1;
      s.best = Math.max(s.best, s.cur);
      s.lastWon = N;
    } else s.cur = 0;
    store.set("faktum-raetsel-stats", s);
    markLearned();
  } else {
    $("#r-guess").classList.remove("shake"); void $("#r-guess").offsetWidth; $("#r-guess").classList.add("shake");
  }
  $("#r-q").value = "";
  closeList();
  render();
  if (g.over) $("#r-end").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- Ländersuche ----------
let matches = [], active = 0;
const closeList = () => { $("#r-list").hidden = true; matches = []; };
function renderList() {
  const q = norm($("#r-q").value.trim());
  if (!q) return closeList();
  const used = getGame().guesses;
  matches = LIST.filter((c) => c.alt.some((a) => a.startsWith(q)))
    .concat(LIST.filter((c) => q.length > 2 && !c.alt.some((a) => a.startsWith(q)) && c.alt.some((a) => a.includes(q))))
    .slice(0, 8);
  active = 0;
  $("#r-list").hidden = false;
  $("#r-list").innerHTML = matches.length
    ? matches.map((c, i) => `<li role="option" data-iso="${c.iso}" aria-selected="${i === active}" class="${used.includes(c.iso) ? "used" : ""}">${flag(c.iso)} ${esc(c.name)}</li>`).join("")
    : `<li class="empty">${TXT.nothing}</li>`;
}
$("#r-q").addEventListener("input", renderList);
$("#r-q").addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    if (!matches.length) return;
    e.preventDefault();
    active = (active + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length;
    [...$("#r-list").children].forEach((li, i) => li.setAttribute("aria-selected", i === active));
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (matches[active]) guess(matches[active].iso);
  } else if (e.key === "Escape") closeList();
});
$("#r-list").addEventListener("click", (e) => { const li = e.target.closest("li[data-iso]"); if (li) guess(li.dataset.iso); });
document.addEventListener("click", (e) => { if (!e.target.closest("#r-guess")) closeList(); });
$("#r-end").addEventListener("click", (e) => { if (e.target.closest("#r-share")) share(); });

// ---------- Start ----------
document.documentElement.lang = LANG;
document.title = `faktum – ${TXT.title}`;
$("#r-back").setAttribute("aria-label", TXT.back);
$("#r-title").textContent = TXT.title;
$("#r-intro").textContent = TXT.intro;
$("#r-q").placeholder = TXT.ph;

(async () => {
  try {
    [R, COUNTRY_FACTS] = await Promise.all([
      fetch("raetsel.json", { cache: "no-cache" }).then((r) => r.json()),
      fetch("countries.json", { cache: "no-cache" }).then((r) => r.json()).catch(() => ({})),
    ]);
  } catch {
    $("#r-hints").innerHTML = `<li class="r-hint">${TXT.error}</li>`;
    $("#r-guess").hidden = true;
    return;
  }
  N = Math.max(1, daysBetween(R.start, TODAY) + 1);
  TARGET = R.order[(N - 1) % R.order.length];
  $("#r-no").textContent = TXT.no(N);
  LIST = Object.keys(R.geo)
    .map((iso) => ({ iso, name: nameOf(iso), alt: [...new Set([nameOf(iso), enName(iso), deName(iso), iso, ...(ALIAS[iso] || [])].map(norm))] }))
    .sort((a, b) => a.name.localeCompare(b.name, LANG));
  render();
})();
