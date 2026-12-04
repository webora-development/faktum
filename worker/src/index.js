// faktum-push – kleiner Cloudflare Worker für Handy-Benachrichtigungen.
//
// POST /subscribe    Gerät meldet sich an (Push-Abo speichern) + Willkommens-Nachricht
// POST /unsubscribe  Gerät meldet sich ab
// POST /streak       Gerät meldet seinen Serienstand (nur für schon gespeicherte Abos)
// Cron (morgens)     prüft facts.json; gibt es heute neue Fakten und wurde heute noch nicht
//                    benachrichtigt → Nachricht an alle Abos.
// Cron (abends)      erinnert Geräte, deren Serie (ggf. mit Serienschutz) noch lebt und heute
//                    reißen würde.
//
// Es gibt bewusst keinen "Sende an alle"-Endpunkt: Gesendet wird nur, wenn sich facts.json
// wirklich geändert hat. So kann niemand Fremdes Nachrichten auslösen.

import { buildPushHTTPRequest } from "@pushforge/builder";

const dayBerlin = (offset = 0) =>
  new Date(Date.now() + offset * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const todayBerlin = () => dayBerlin(0);
const EVENING_CRON = "0 18 * * *";

function cors(req, env) {
  const origin = req.headers.get("origin") || "";
  if (!env.ALLOWED_ORIGINS.split(",").includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "origin",
  };
}

const json = (data, status, headers) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", ...headers } });

async function keyFor(endpoint) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return "sub:" + [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function isValidSubscription(s) {
  try {
    return new URL(s.endpoint).protocol === "https:" && s.endpoint.length < 1000 &&
      typeof s.keys?.p256dh === "string" && typeof s.keys?.auth === "string";
  } catch {
    return false;
  }
}

async function sendPush(env, subscription, payload, ttl = 6 * 3600) {
  const { endpoint, headers, body } = await buildPushHTTPRequest({
    privateJWK: JSON.parse(env.VAPID_PRIVATE_KEY),
    subscription,
    message: { payload, adminContact: env.APP_URL, options: { ttl, urgency: "normal" } },
  });
  const res = await fetch(endpoint, { method: "POST", headers, body });
  return res.status;
}

// Alle Abos durchgehen; pick(record) gibt die Nachricht zurück oder null (= überspringen)
async function sendToAll(env, pick, ttl) {
  let sent = 0, removed = 0, cursor;
  do {
    const page = await env.SUBS.list({ prefix: "sub:", cursor });
    for (const { name } of page.keys) {
      const rec = await env.SUBS.get(name, "json");
      const payload = rec && pick(rec);
      if (!payload) continue;
      const sub = { endpoint: rec.endpoint, keys: rec.keys };
      const status = await sendPush(env, sub, payload, ttl).catch(() => 0);
      if (status === 404 || status === 410) { await env.SUBS.delete(name); removed++; } // Abo abgelaufen
      else if (status >= 200 && status < 300) sent++;
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return `gesendet: ${sent}, abgelaufen entfernt: ${removed}`;
}

// Abends: Serie lief zuletzt gestern weiter, heute noch nichts gelernt → sie reißt um Mitternacht
async function remindStreaks(env) {
  const today = todayBerlin();
  if ((await env.SUBS.get("last-reminded")) === today) return "heute schon erinnert";
  const result = await sendToAll(env, (rec) => {
    const s = rec.streak;
    if (!s || !(s.count >= 1) || !s.last) return null;
    // Tage seit dem letzten Lernen (1 = gestern). Mit Serienschutz darf die Lücke größer sein.
    const gap = Math.round((Date.parse(today) - Date.parse(s.last)) / 864e5);
    const freeze = s.freeze || 0;
    if (gap < 1 || gap > 1 + freeze) return null;
    const safe = gap <= freeze; // Schutz reicht auch für heute noch
    const en = rec.lang === "en";
    const n = s.count;
    return {
      title: en ? `🔥 Your ${n}-day streak is at risk` : `🔥 Deine ${n}-Tage-Serie wackelt`,
      body: safe
        ? en
          ? "Your streak freeze will cover today – but one fact keeps it for later."
          : "Dein Serienschutz fängt heute noch ab – mit einem Fakt sparst du ihn dir auf."
        : en
          ? "It ends at midnight. One fact is all it takes."
          : "Um Mitternacht reißt sie. Ein Fakt reicht, um sie zu retten.",
      url: env.APP_URL,
      tag: "faktum-serie",
    };
  }, 5 * 3600); // nach Mitternacht ist die Nachricht sinnlos
  await env.SUBS.put("last-reminded", today);
  return "Serien-Erinnerung " + result;
}

async function notifyIfNew(env) {
  const today = todayBerlin();
  if ((await env.SUBS.get("last-notified")) === today) return "heute schon benachrichtigt";

  const res = await fetch(`${env.FACTS_URL}?v=${Date.now()}`, { cf: { cacheTtl: 0 } });
  if (!res.ok) return `facts.json nicht erreichbar (${res.status})`;
  const fresh = (await res.json()).filter((f) => f.added === today);
  if (!fresh.length) return "noch keine neuen Fakten";

  const de = { title: "faktum", body: `${fresh.length} neue Fakten sind da. ${fresh[0].fact}`, url: env.APP_URL };
  // Englisch nur mit Fakten, die eine Übersetzung haben (ohne `en` blendet die App sie dort aus)
  const freshEn = fresh.filter((f) => f.en?.fact);
  const en = freshEn.length
    ? { title: "faktum", body: `${freshEn.length} new facts are in. ${freshEn[0].en.fact}`, url: env.APP_URL }
    : null;

  const result = await sendToAll(env, (rec) => (rec.lang === "en" ? en : de));
  await env.SUBS.put("last-notified", today);
  return result;
}

export default {
  async fetch(req, env) {
    const headers = cors(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const { pathname } = new URL(req.url);

    if (req.method === "POST" && pathname === "/subscribe") {
      const sub = await req.json().catch(() => null);
      if (!sub || !isValidSubscription(sub)) return json({ ok: false, error: "ungültiges Abo" }, 400, headers);
      const clean = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
      const key = await keyFor(clean.endpoint);
      const old = await env.SUBS.get(key, "json");
      if (old?.streak) clean.streak = old.streak;
      clean.lang = sub.lang === "en" || sub.lang === "de" ? sub.lang : old?.lang || "de";
      await env.SUBS.put(key, JSON.stringify(clean));
      const status = await sendPush(env, clean, {
        title: "faktum",
        body: clean.lang === "en"
          ? "Notifications are on. You'll hear from me when new facts arrive in the morning – and in the evening if your streak is about to break."
          : "Benachrichtigungen sind an. Du hörst von mir, wenn morgens neue Fakten da sind – und abends, falls deine Serie zu reißen droht.",
        url: env.APP_URL,
      }).catch(() => 0);
      return json({ ok: true, welcome: status }, 200, headers);
    }

    if (req.method === "POST" && pathname === "/unsubscribe") {
      const body = await req.json().catch(() => null);
      if (body?.endpoint) await env.SUBS.delete(await keyFor(body.endpoint));
      return json({ ok: true }, 200, headers);
    }

    if (req.method === "POST" && pathname === "/streak") {
      const body = await req.json().catch(() => null);
      const last = String(body?.last || ""), count = Number(body?.count);
      const freeze = Math.min(2, Math.max(0, Number(body?.freeze) | 0)); // Serienschutz-Vorrat
      // last = "" heißt: noch keine Serie – dann nur die Sprache abgleichen
      const noStreak = last === "" && count === 0;
      if (!body?.endpoint || (!noStreak && !/^\d{4}-\d{2}-\d{2}$/.test(last)) || !Number.isInteger(count) || count < 0 || count > 100000)
        return json({ ok: false, error: "ungültig" }, 400, headers);
      const key = await keyFor(body.endpoint);
      const rec = await env.SUBS.get(key, "json");
      if (!rec) return json({ ok: false, error: "kein Abo" }, 404, headers); // nur bekannte Geräte
      const lang = body.lang === "en" ? "en" : "de";
      if ((noStreak || (rec.streak?.last === last && rec.streak?.count === count && (rec.streak?.freeze || 0) === freeze)) && rec.lang === lang)
        return json({ ok: true, unchanged: true }, 200, headers); // spart KV-Schreibvorgänge
      if (!noStreak) rec.streak = { last, count, freeze };
      rec.lang = lang;
      await env.SUBS.put(key, JSON.stringify(rec));
      return json({ ok: true }, 200, headers);
    }

    return json({ ok: true, service: "faktum-push" }, 200, headers);
  },

  async scheduled(event, env, ctx) {
    const job = event.cron === EVENING_CRON ? remindStreaks(env) : notifyIfNew(env);
    ctx.waitUntil(job.then((r) => console.log("faktum-push:", r)));
  },
};
