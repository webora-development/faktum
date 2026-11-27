// Kategorien (name = Deutsch, name_en = Englisch). Fakten selbst liegen in facts.json (wird täglich ergänzt).
window.CATS = {
  "weltall":    { "name": "Weltall",    "name_en": "Space",    "emoji": "🪐", "grad": ["#1e1b4b", "#7c3aed"] },
  "tiere":      { "name": "Tiere",      "name_en": "Animals",  "emoji": "🐙", "grad": ["#064e3b", "#10b981"] },
  "koerper":    { "name": "Körper",     "name_en": "Body",     "emoji": "🧠", "grad": ["#7f1d1d", "#f43f5e"] },
  "geschichte": { "name": "Geschichte", "name_en": "History",  "emoji": "🏛️", "grad": ["#78350f", "#d97706"] },
  "natur":      { "name": "Natur",      "name_en": "Nature",   "emoji": "🌋", "grad": ["#14532d", "#65a30d"] },
  "technik":    { "name": "Technik",    "name_en": "Tech",     "emoji": "💾", "grad": ["#0c4a6e", "#0ea5e9"] },
  "essen":      { "name": "Essen",      "name_en": "Food",     "emoji": "🍌", "grad": ["#9a3412", "#fb923c"] },
  "sprache":    { "name": "Sprache",    "name_en": "Language", "emoji": "💬", "grad": ["#581c87", "#d946ef"] },
  "alltag":     { "name": "Alltag",     "name_en": "Everyday", "emoji": "💡", "grad": ["#1f2937", "#64748b"] },
  "heute":      { "name": "Heute",      "name_en": "Today",    "emoji": "📅", "grad": ["#111827", "#be123c"] }
};

if (window.LANG === "en") for (const c of Object.values(window.CATS)) c.name = c.name_en || c.name;
