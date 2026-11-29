// Baut raetsel.json für das Tagesrätsel „Welches Land?“.
// Aufruf (im Ordner faktenfeed):  node tools/raetsel-build.mjs
//
// - order: feste Reihenfolge der Rätsel-Länder. Rätsel #1 ist START, #n ist order[(n-1) % Länge].
//   Bestehende Einträge bleiben, wo sie sind; neue Länder (≥3 Fakten mit `en`) werden hinten angehängt.
//   So ändert sich ein laufendes Rätsel nie, wenn die Routine neue Länder ergänzt.
// - geo: Kontinent + Mittelpunkt jedes Landes (für Entfernung und Richtung bei falschen Tipps).
// - hints: je Rätsel-Land 3 Fakten (de/en), Landesname und abgeleitete Wörter geschwärzt.
import fs from "node:fs";

const START = "2026-11-29";
const OUT = "raetsel.json";
const countries = JSON.parse(fs.readFileSync("countries.json", "utf8"));
const geojson = JSON.parse(fs.readFileSync("vendor/countries-110m.json", "utf8"));
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : { order: [] };

const dnDe = new Intl.DisplayNames(["de"], { type: "region" });
const dnEn = new Intl.DisplayNames(["en"], { type: "region" });

// --- Geo: gleiche ISO-Auflösung und Mittelpunkt wie welt.js ---
const A3_FIX = { FRA: "FR", NOR: "NO" };
const isoOf = (p) => A3_FIX[p.ADM0_A3] || ["ISO_A2_EH", "ISO_A2", "WB_A2"].map((k) => p[k]).find((v) => /^[A-Z]{2}$/.test(v || "")) || null;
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
    if (Math.abs(a) > bestA) { bestA = Math.abs(a); best = a ? [y / (3 * a), x / (3 * a)] : [ring[0][1], ring[0][0]]; }
  }
  return best.map((v) => Math.round(v * 10) / 10);
}
const CONT = { Africa: "AF", Asia: "AS", Europe: "EU", "North America": "NA", "South America": "SA", Oceania: "OC" };
const geo = {};
for (const f of geojson.features) {
  const iso = isoOf(f.properties);
  const c = CONT[f.properties.CONTINENT];
  if (!iso || !c || geo[iso]) continue;
  geo[iso] = [c, ...centerOf(f.geometry)];
}
// Kleinstaaten ohne Fläche in der 110m-Karte (wie SMALL in welt.js), dazu Kontinent
const SMALL = {
  AD: ["EU", 42.51, 1.52], AG: ["NA", 17.12, -61.85], BH: ["AS", 26.07, 50.55], BB: ["NA", 13.1, -59.6], CV: ["AF", 14.93, -23.51],
  KM: ["AF", -11.7, 43.26], DM: ["NA", 15.41, -61.37], GD: ["NA", 12.12, -61.68], KI: ["OC", 1.45, 173.0], LI: ["EU", 47.16, 9.55],
  MV: ["AS", 4.18, 73.51], MT: ["EU", 35.9, 14.45], MH: ["OC", 7.1, 171.38], MU: ["AF", -20.2, 57.5], FM: ["OC", 6.92, 158.16],
  MC: ["EU", 43.74, 7.42], NR: ["OC", -0.53, 166.92], PW: ["OC", 7.5, 134.62], KN: ["NA", 17.3, -62.73], LC: ["NA", 13.91, -60.98],
  VC: ["NA", 13.25, -61.2], WS: ["OC", -13.76, -172.1], SM: ["EU", 43.94, 12.46], ST: ["AF", 0.25, 6.6], SC: ["AF", -4.62, 55.45],
  SG: ["AS", 1.35, 103.82], TO: ["OC", -21.18, -175.2], TV: ["OC", -8.52, 179.2], VA: ["EU", 41.9, 12.45],
};
for (const [iso, v] of Object.entries(SMALL)) geo[iso] ??= v;
// Russland und die Türkei zählt Natural Earth zu Europa/Asien – für das Rätsel reicht eine Zuordnung
geo.RU && (geo.RU[0] = "EU");

// --- Schwärzen: Namen, Kurzformen und Ableitungen (japanisch, Japaner, French …) ---
// Wortanfänge, die zusätzlich zum Namen auf das Land verraten. Kleingeschrieben, ohne Akzente.
const EXTRA = {
  DE: ["deutsch", "german", "bundesrepublik"], FR: ["franzos", "frankreich", "french", "france", "franco"], GB: ["brit", "england", "englisch", "english", "schott", "scot", "wales", "walis", "welsh", "uk", "vereinigt", "united kingdom", "londo"],
  US: ["usa", "us-", "amerikan", "american", "vereinigte staaten", "united states"], NL: ["hollan", "nieder", "dutch", "netherland"], CH: ["schweiz", "swiss", "switzerland", "eidgen"],
  AT: ["osterreich", "austria"], ES: ["spani", "spain"], IT: ["italien", "ital"], GR: ["griech", "greek", "greece"], IE: ["irisch", "irland", "irish", "ireland"],
  IS: ["island", "iceland", "islandisch", "icelandic"], FI: ["finn", "finland"], SE: ["schwed", "swed"], NO: ["norweg", "norw"], DK: ["dan", "dane", "denmark"],
  PL: ["poln", "polish", "pole", "poland", "polen"], CZ: ["tschech", "czech"], HU: ["ungar", "hungar"], PT: ["portug"], BE: ["belgi"], RU: ["russl", "russis", "russe", "sowjet", "soviet"],
  UA: ["ukrain"], TR: ["turk", "turkiye"], CN: ["chines", "china", "chinese"], JP: ["japan"], KR: ["korea", "sudkorea"], KP: ["korea", "nordkorea"], IN: ["indisch", "indien", "indian", "india", "inder"],
  TH: ["thai"], VN: ["vietnam"], PH: ["philippin", "filipin"], ID: ["indones"], MY: ["malays"], NZ: ["neuseeland", "new zealand", "zealand", "maori"],
  AU: ["austral"], CA: ["kanad", "canad"], MX: ["mexik", "mexic"], BR: ["brasil", "brazil"], AR: ["argentin"], CL: ["chilen", "chile"], PE: ["peru"],
  EG: ["agypt", "egypt"], ZA: ["sudafrika", "south africa", "sudafrikan"], MA: ["marokk", "morocc"], KE: ["kenia", "kenya"], ET: ["athiop", "ethiop"],
  IL: ["israel"], IR: ["iran", "persi"], IQ: ["irak", "iraq"], SA: ["saudi"], AE: ["emirat", "vae", "uae"], CU: ["kuba", "cuba"], JM: ["jamaik", "jamaic"],
  VA: ["vatikan", "vatican", "papst", "pope", "papal", "heilige stuhl", "holy see"], MC: ["monegas", "monaco"], NP: ["nepal"], BT: ["bhutan"], MN: ["mongol"],
  CD: ["kongo", "congo"], VC: ["vincent", "grenadin"], KN: ["kitts", "nevis"], ST: ["sao tome", "principe", "tome"], TL: ["timor", "leste"],
  MD: ["moldau", "moldaw", "moldov"], KG: ["kirgis", "kyrgyz"], BA: ["bosni", "herzegowin", "herzegovin"], LA: ["laot", "lao"], MV: ["malediv", "maldiv"], KH: ["kambodsch", "khmer", "cambodi"], CG: ["kongo", "congo"], DO: ["dominikan", "dominican"], DM: ["dominica"], GE: ["georgi"], BO: ["bolivi"], CO: ["kolumbi", "colombi"],
};
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");
function stemsOf(iso) {
  const out = new Set(EXTRA[iso] || []);
  for (const n of [dnDe.of(iso), dnEn.of(iso)]) {
    const s = norm(n);
    out.add(s);
    // Ableitungen: Japan → japan|er|isch, Schweden → schwed|isch, Kenia → keni|aner. Endung kürzen, mind. 4 Zeichen
    const base = s.replace(/(en|ien|ia|a|e|land)$/, "");
    if (base.length >= 4) out.add(base);
  }
  return [...out].filter((s) => s.length >= 3);
}
const BLACK = "■■■";
function mask(text, stems) {
  // Wort für Wort prüfen (Bindestrich-Teile einzeln), damit Groß-/Kleinschreibung und Umlaute egal sind
  let out = text.replace(/[\p{L}\p{M}'’-]+/gu, (word) => {
    const parts = word.split("-");
    // Wortanfang reicht immer; ab 6 Zeichen auch mitten im Wort (Westnorwegen, Nordkorea)
    const hit = (p) => stems.some((s) => !s.includes(" ") && (norm(p).startsWith(s) || (s.length >= 6 && norm(p).includes(s))));
    return parts.map((p) => (hit(p) ? BLACK : p)).join("-");
  });
  // Mehrwort-Namen (United Kingdom, Holy See …) sind ASCII → direkt im Originaltext suchen
  for (const s of stems.filter((x) => x.includes(" ")))
    out = out.replace(new RegExp(`\\b${s.split(" ").map((w) => `${w}\\p{L}*`).join("\\s+")}`, "giu"), BLACK);
  return out.replace(/■■■(?:[\s-]*■■■)+/g, BLACK);
}

// --- Rätsel-Länder: ≥3 Fakten, alle mit englischer Fassung, Land im Geo-Datensatz ---
const eligible = Object.keys(countries).filter((iso) => {
  const fs3 = (countries[iso].facts || []).slice(0, 3);
  return fs3.length === 3 && fs3.every((f) => f.en?.fact) && geo[iso];
}).sort();
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0), 2166136261);
const order = old.order.filter((iso) => eligible.includes(iso));
// Beim allerersten Aufbau: zwei Wochen bekannte Länder zum Einstieg, danach gemischt
const EASY_FIRST = ["IT", "BR", "NZ", "CH", "US", "GR", "MX", "SE", "TH", "DK", "JM", "NO", "CU", "DE"];
const fresh = eligible.filter((iso) => !order.includes(iso)).sort((a, b) => hash(a + "faktum") - hash(b + "faktum"));
if (!order.length) fresh.sort((a, b) => (EASY_FIRST.indexOf(b) + 1 ? 100 - EASY_FIRST.indexOf(b) : 0) - (EASY_FIRST.indexOf(a) + 1 ? 100 - EASY_FIRST.indexOf(a) : 0));
order.push(...fresh);

const hints = {};
for (const iso of order) {
  const stems = stemsOf(iso);
  const h = countries[iso].facts.slice(0, 3).map((f) => ({ de: mask(f.fact, stems), en: mask(f.en.fact, stems) }));
  // Fakten ohne geschwärzten Namen nennen oft bekannte Orte (Venedig, Yellowstone) → die kommen zuletzt
  hints[iso] = h.sort((a, b) => b.de.includes(BLACK) - a.de.includes(BLACK));
}

fs.writeFileSync(OUT, JSON.stringify({ start: START, order, geo, hints }));
console.log(`raetsel.json: ${order.length} Rätsel-Länder (${fresh.length} neu), ${Object.keys(geo).length} Länder mit Koordinaten`);
if (process.argv.includes("--show")) for (const iso of order) hints[iso].forEach((h) => console.log(iso, "|", h.de, "|", h.en));
