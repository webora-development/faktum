// faktum – Welt: drehbare Erde, Land antippen oder suchen → geprüfte Fakten zu diesem Land.
// Daten: countries.json (eigene Fakten, Schlüssel = ISO-Code wie "JP") + Ländergrenzen von Natural Earth (gemeinfrei).
const $ = (s) => document.querySelector(s);
const LANG = localStorage.getItem("faktum-lang") || (/^de\b/i.test(navigator.language || "") ? "de" : "en");
const GEO_URL = "vendor/countries-110m.json";

const TXT = {
  de: {
    search: "Land suchen", hint: "Dreh die Erde und tippe auf ein Land", loading: "Erde wird geladen …",
    back: "Zurück zu faktum", dice: "Zufälliges Land", close: "Schließen",
    facts: (n) => (n === 1 ? "1 Fakt" : `${n} Fakten`), noFacts: "Noch keine Fakten",
    empty: (c) => `Zu ${c} gibt es noch keine geprüften Fakten.`,
    nothing: "Kein Land gefunden", source: "Quelle", error: "Die Erde konnte nicht geladen werden. Bist du online?",
  },
  en: {
    search: "Search a country", hint: "Spin the globe and tap a country", loading: "Loading the globe …",
    back: "Back to faktum", dice: "Random country", close: "Close",
    facts: (n) => (n === 1 ? "1 fact" : `${n} facts`), noFacts: "No facts yet",
    empty: (c) => `There are no verified facts about ${c} yet.`,
    nothing: "No country found", source: "Source", error: "The globe couldn't be loaded. Are you online?",
  },
}[LANG];

const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const flag = (iso) => (/^[A-Z]{2}$/.test(iso) ? String.fromCodePoint(...[...iso].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "🏳️");
const regionName = (() => {
  try { const dn = new Intl.DisplayNames([LANG], { type: "region" }); return (iso) => dn.of(iso); } catch { return () => null; }
})();

// Texte der Seite in der gewählten Sprache
document.documentElement.lang = LANG;
$("#w-q").placeholder = TXT.search;
$("#w-hint").textContent = TXT.hint;
$("#w-loading").textContent = TXT.loading;
$("#w-back").setAttribute("aria-label", TXT.back);
$("#w-dice").setAttribute("aria-label", TXT.dice);
$("#w-close").setAttribute("aria-label", TXT.close);

// Globusfarben je nach Hell/Dunkel (theme.js setzt data-theme schon im <head>)
const LIGHT = document.documentElement.dataset.theme === "light";
const COLORS = LIGHT ? {
  land: "#cbc5b9", landFacts: "#ff4d6d", hover: "#f2b632", selected: "#f2b632",
  stroke: "rgba(246,244,239,.95)", side: "rgba(0,0,0,.12)", ocean: "#e7e3da", glow: "#ff8fa3", emissive: "#55524b",
} : {
  land: "#34323f", landFacts: "#ff4d6d", hover: "#ffd166", selected: "#ffd166",
  stroke: "rgba(11,11,15,.9)", side: "rgba(0,0,0,.35)", ocean: "#12131b", glow: "#ff4d6d", emissive: "#0e0f16",
};

let FACTS = {};
let COUNTRIES = []; // { iso, name, alt: [Namen zum Suchen], feature, lat, lng }
let hovered = null, selected = null, globe;

// Englische Fassung eines Fakts, sonst deutsch
const pick = (f) => (LANG === "en" && f.en ? { ...f, ...f.en } : f);
const factsOf = (iso) => (FACTS[iso]?.facts || []).filter((f) => LANG === "de" || f.en);

// Natural Earth markiert Frankreich und Norwegen in ISO_A2 mit -99 → über den Drei-Buchstaben-Code auflösen
const A3_FIX = { FRA: "FR", NOR: "NO" };
function isoOf(p) {
  if (A3_FIX[p.ADM0_A3]) return A3_FIX[p.ADM0_A3];
  for (const k of ["ISO_A2_EH", "ISO_A2", "WB_A2"]) if (/^[A-Z]{2}$/.test(p[k] || "")) return p[k];
  return null;
}

// Zusätzliche Suchbegriffe, die man tippt, die aber kein offizieller Name sind
const ALIAS = {
  US: ["usa", "amerika", "america", "vereinigte staaten"], GB: ["uk", "england", "großbritannien", "grossbritannien", "britain", "schottland", "wales"],
  AE: ["vae", "uae", "dubai"], NL: ["holland"], CZ: ["tschechei"], KR: ["korea", "südkorea", "sudkorea"], KP: ["nordkorea"],
  CI: ["elfenbeinküste", "ivory coast"], MM: ["birma", "burma"], CD: ["kongo", "congo"], SZ: ["swasiland", "swaziland"],
  RU: ["russland"], TR: ["turkey", "turkiye"], CH: ["schweiz"], VA: ["vatikan", "vatican"], CV: ["kap verde", "cape verde"],
  FM: ["mikronesien", "micronesia"], TL: ["osttimor", "east timor"], MK: ["mazedonien", "macedonia"], PS: ["palästina", "palestine"],
};

// Kleinstaaten, die in der groben Natural-Earth-Karte (110m) fehlen → als Punkt auf der Erde (Hauptstadt, lat/lng)
const SMALL = {
  AD: [42.51, 1.52], AG: [17.12, -61.85], BH: [26.07, 50.55], BB: [13.1, -59.6], CV: [14.93, -23.51], KM: [-11.7, 43.26],
  DM: [15.41, -61.37], GD: [12.12, -61.68], KI: [1.45, 173.0], LI: [47.16, 9.55], MV: [4.18, 73.51], MT: [35.9, 14.45],
  MH: [7.1, 171.38], MU: [-20.2, 57.5], FM: [6.92, 158.16], MC: [43.74, 7.42], NR: [-0.53, 166.92], PW: [7.5, 134.62],
  KN: [17.3, -62.73], LC: [13.91, -60.98], VC: [13.25, -61.2], WS: [-13.76, -172.1], SM: [43.94, 12.46], ST: [0.25, 6.6],
  SC: [-4.62, 55.45], SG: [1.35, 103.82], TO: [-21.18, -175.2], TV: [-8.52, 179.2], VA: [41.9, 12.45],
};

// Mittelpunkt des größten Teilstücks (Fläche gewichtet) – dorthin fliegt die Kamera
function centerOf(geom) {
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  let best = null, bestA = -1;
  for (const poly of polys) {
    const ring = poly[0];
    let a = 0, x = 0, y = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x0, y0] = ring[j], [x1, y1] = ring[i], k = x0 * y1 - x1 * y0;
      a += k; x += (x0 + x1) * k; y += (y0 + y1) * k;
    }
    if (Math.abs(a) > bestA) { bestA = Math.abs(a); best = a ? { lng: x / (3 * a), lat: y / (3 * a) } : { lng: ring[0][0], lat: ring[0][1] }; }
  }
  return best;
}
const enName = (() => { try { const dn = new Intl.DisplayNames(["en"], { type: "region" }); return (iso) => dn.of(iso); } catch { return () => null; } })();

function capColor(f) {
  const c = f.__c;
  if (c === selected) return COLORS.selected;
  if (c === hovered) return COLORS.hover;
  return factsOf(c.iso).length ? COLORS.landFacts : COLORS.land;
}

function refreshColors() {
  globe.polygonCapColor(capColor).polygonAltitude((f) => (f.__c === selected ? 0.035 : f.__c === hovered ? 0.018 : 0.006));
  globe.pointColor(capColor).pointAltitude((p) => (p.__c === selected ? 0.05 : p.__c === hovered ? 0.03 : 0.012));
}

function buildGlobe(features, points) {
  const el = $("#globe");
  globe = new Globe(el, { animateIn: true })
    .backgroundColor("rgba(0,0,0,0)")
    .showGraticules(false)
    .showAtmosphere(true)
    .atmosphereColor(COLORS.glow)
    .atmosphereAltitude(0.14)
    .polygonsData(features)
    .polygonCapColor(capColor)
    .polygonSideColor(() => COLORS.side)
    .polygonStrokeColor(() => COLORS.stroke)
    .polygonAltitude(0.006)
    .polygonsTransitionDuration(260)
    .polygonLabel((f) => `<div class="w-tip">${flag(f.__c.iso)} ${esc(f.__c.name)}</div>`)
    .onPolygonHover((f) => {
      hovered = f ? f.__c : null;
      el.style.cursor = f ? "pointer" : "";
      refreshColors();
    })
    .onPolygonClick((f) => select(f.__c))
    .pointsData(points)
    .pointLat((p) => p.__c.lat)
    .pointLng((p) => p.__c.lng)
    .pointRadius(0.45)
    .pointResolution(16)
    .pointColor(capColor)
    .pointAltitude(0.012)
    .pointsTransitionDuration(260)
    .pointLabel((p) => `<div class="w-tip">${flag(p.__c.iso)} ${esc(p.__c.name)}</div>`)
    .onPointHover((p) => {
      hovered = p ? p.__c : null;
      el.style.cursor = p ? "pointer" : "";
      refreshColors();
    })
    .onPointClick((p) => select(p.__c))
    .onGlobeClick(() => closeSheet());

  // Ozean: schlichte dunkle Kugel statt Satellitenfoto
  const mat = globe.globeMaterial();
  mat.color?.set(COLORS.ocean);
  if (mat.emissive) { mat.emissive.set(COLORS.emissive); }
  if ("shininess" in mat) mat.shininess = 4;

  const controls = globe.controls();
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.45;
  controls.enableDamping = true;
  controls.minDistance = 140;
  controls.maxDistance = 520;
  el.addEventListener("pointerdown", () => { controls.autoRotate = false; $("#w-hint").classList.add("gone"); }, { once: true });

  globe.pointOfView({ lat: 25, lng: 10, altitude: 2.4 });
  const fit = () => globe.width(innerWidth).height(innerHeight);
  fit();
  addEventListener("resize", fit);
}

// Angesehene Länder mit Fakten merken (für die Welt-Abzeichen im Profil)
function markSeen(iso) {
  if (!factsOf(iso).length) return;
  let seen; try { seen = JSON.parse(localStorage.getItem("faktum-welt-seen")) || []; } catch { seen = []; }
  if (!seen.includes(iso)) { seen.push(iso); localStorage.setItem("faktum-welt-seen", JSON.stringify(seen)); }
}

function select(c, fly = true) {
  selected = c;
  refreshColors();
  globe.controls().autoRotate = false;
  $("#w-hint").classList.add("gone");
  if (fly) globe.pointOfView({ lat: c.lat - 8, lng: c.lng, altitude: 1.55 }, 1100); // etwas nach unten versetzt, damit das Land über dem Blatt liegt
  renderSheet(c);
  markSeen(c.iso);
  history.replaceState(null, "", `#${c.iso}`);
}

function renderSheet(c) {
  const facts = factsOf(c.iso).map(pick);
  $("#w-flag").textContent = flag(c.iso);
  $("#w-name").textContent = c.name;
  $("#w-count").textContent = facts.length ? TXT.facts(facts.length) : TXT.noFacts;
  $("#w-facts").innerHTML = facts.length
    ? facts.map((f) => `
      <article class="w-card">
        <p class="fact">${esc(f.fact)}</p>
        ${f.detail ? `<p class="detail">${esc(f.detail)}</p>` : ""}
        <span class="source">${TXT.source}: ${f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.source)}</a>` : esc(f.source)}</span>
      </article>`).join("")
    : `<p class="w-empty">${esc(TXT.empty(c.name))}</p>`;
  const sheet = $("#w-sheet");
  sheet.hidden = false;
  sheet.scrollTop = 0;
  // Animation bei jedem Land neu starten
  sheet.style.animation = "none"; void sheet.offsetWidth; sheet.style.animation = "";
}

function closeSheet() {
  if ($("#w-sheet").hidden) return;
  $("#w-sheet").hidden = true;
  selected = null;
  refreshColors();
  history.replaceState(null, "", location.pathname + location.search);
}

// ---------- Suche ----------
const q = $("#w-q"), list = $("#w-list");
let hits = [], cursor = -1;

function search(term) {
  const t = norm(term.trim());
  if (!t) return [];
  const scored = [];
  for (const c of COUNTRIES) {
    let best = Infinity;
    for (const n of c.alt) {
      const i = n.indexOf(t);
      if (n === t) best = -1; // exakter Treffer („uk“ → Vereinigtes Königreich vor Ukraine)
      else if (i === 0) best = Math.min(best, 0);
      else if (i > 0) best = Math.min(best, n[i - 1] === " " || n[i - 1] === "-" ? 1 : 2);
    }
    if (best < Infinity) scored.push([best, factsOf(c.iso).length ? 0 : 1, c]);
  }
  scored.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2].name.localeCompare(b[2].name, LANG));
  return scored.slice(0, 8).map((s) => s[2]);
}

function renderList() {
  if (!q.value.trim()) { list.hidden = true; return; }
  list.hidden = false;
  list.innerHTML = hits.length
    ? hits.map((c, i) => {
        const n = factsOf(c.iso).length;
        return `<li role="option" data-i="${i}" aria-selected="${i === cursor}"><span class="f">${flag(c.iso)}</span><span class="n">${esc(c.name)}</span>${n ? `<span class="c">${TXT.facts(n)}</span>` : ""}</li>`;
      }).join("")
    : `<li class="none">${TXT.nothing}</li>`;
}

function choose(c) {
  if (!c) return;
  q.value = "";
  list.hidden = true;
  q.blur();
  select(c);
}

q.addEventListener("input", () => { hits = search(q.value); cursor = hits.length ? 0 : -1; renderList(); });
q.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!hits.length) return;
    cursor = (cursor + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
    renderList();
  } else if (e.key === "Enter") { e.preventDefault(); choose(hits[cursor]); }
  else if (e.key === "Escape") { q.value = ""; list.hidden = true; }
});
list.addEventListener("pointerdown", (e) => {
  const li = e.target.closest("li[data-i]");
  if (li) { e.preventDefault(); choose(hits[+li.dataset.i]); }
});
q.addEventListener("blur", () => setTimeout(() => (list.hidden = true), 120));
q.addEventListener("focus", () => q.value.trim() && renderList());

$("#w-close").addEventListener("click", closeSheet);
$("#w-dice").addEventListener("click", () => {
  // Zufall bevorzugt Länder mit Fakten – sonst landet man fast immer auf leeren Ländern
  const withFacts = COUNTRIES.filter((c) => factsOf(c.iso).length && c !== selected);
  const pool = withFacts.length ? withFacts : COUNTRIES;
  select(pool[Math.floor(Math.random() * pool.length)]);
});

// ---------- Start ----------
(async function init() {
  try {
    const [geo, facts] = await Promise.all([
      fetch(GEO_URL).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
      fetch(`countries.json?v=${Date.now()}`).then((r) => r.json()).catch(() => ({})),
    ]);
    FACTS = facts;
    const features = geo.features.filter((f) => isoOf(f.properties) && isoOf(f.properties) !== "AQ");
    for (const f of features) {
      const p = f.properties, iso = isoOf(p);
      const name = regionName(iso) || p.NAME;
      const alt = [...new Set([name, enName(iso), p.NAME, p.NAME_LONG, p.FORMAL_EN, iso, ...(ALIAS[iso] || [])].filter(Boolean).map(norm))];
      const c = { iso, name, alt, ...centerOf(f.geometry) };
      f.__c = c;
      COUNTRIES.push(c);
    }
    const have = new Set(COUNTRIES.map((c) => c.iso));
    const points = [];
    for (const [iso, [lat, lng]] of Object.entries(SMALL)) {
      if (have.has(iso)) continue;
      const name = regionName(iso) || iso;
      const c = { iso, name, alt: [...new Set([name, enName(iso), iso, ...(ALIAS[iso] || [])].filter(Boolean).map(norm))], lat, lng };
      points.push({ __c: c });
      COUNTRIES.push(c);
    }
    buildGlobe(features, points);
    $("#w-loading").classList.add("gone");
    // Direktlink wie welt.html#JP öffnet gleich das Land
    const start = COUNTRIES.find((c) => c.iso === location.hash.slice(1).toUpperCase());
    if (start) setTimeout(() => select(start), 600);
  } catch (err) {
    console.error(err);
    $("#w-loading").textContent = TXT.error;
  }
})();
