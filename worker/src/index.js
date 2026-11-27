// faktum-push – kleiner Cloudflare Worker für Handy-Benachrichtigungen.
//
// POST /subscribe    Gerät meldet sich an (Push-Abo speichern) + Willkommens-Nachricht
// POST /unsubscribe  Gerät meldet sich ab
// Cron (morgens)     prüft facts.json; gibt es heute neue Fakten und wurde heute noch nicht
//                    benachrichtigt → Nachricht an alle Abos.
//
// Es gibt bewusst keinen "Sende an alle"-Endpunkt: Gesendet wird nur, wenn sich facts.json
// wirklich geändert hat. So kann niemand Fremdes Nachrichten auslösen.

import { buildPushHTTPRequest } from "@pushforge/builder";

const todayBerlin = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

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

async function sendPush(env, subscription, payload) {
  const { endpoint, headers, body } = await buildPushHTTPRequest({
    privateJWK: JSON.parse(env.VAPID_PRIVATE_KEY),
    subscription,
    message: { payload, adminContact: env.APP_URL, options: { ttl: 6 * 3600, urgency: "normal" } },
  });
  const res = await fetch(endpoint, { method: "POST", headers, body });
  return res.status;
}

async function notifyIfNew(env) {
  const today = todayBerlin();
  if ((await env.SUBS.get("last-notified")) === today) return "heute schon benachrichtigt";

  const res = await fetch(`${env.FACTS_URL}?v=${Date.now()}`, { cf: { cacheTtl: 0 } });
  if (!res.ok) return `facts.json nicht erreichbar (${res.status})`;
  const fresh = (await res.json()).filter((f) => f.added === today);
  if (!fresh.length) return "noch keine neuen Fakten";

  const payload = {
    title: "faktum",
    body: `${fresh.length} neue Fakten sind da. ${fresh[0].fact}`,
    url: env.APP_URL,
  };

  let sent = 0, removed = 0, cursor;
  do {
    const page = await env.SUBS.list({ prefix: "sub:", cursor });
    for (const { name } of page.keys) {
      const sub = await env.SUBS.get(name, "json");
      if (!sub) continue;
      const status = await sendPush(env, sub, payload).catch(() => 0);
      if (status === 404 || status === 410) { await env.SUBS.delete(name); removed++; } // Abo abgelaufen
      else if (status >= 200 && status < 300) sent++;
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);

  await env.SUBS.put("last-notified", today);
  return `gesendet: ${sent}, abgelaufen entfernt: ${removed}`;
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
      await env.SUBS.put(await keyFor(clean.endpoint), JSON.stringify(clean));
      const status = await sendPush(env, clean, {
        title: "faktum",
        body: "Benachrichtigungen sind an. Du hörst von mir, sobald morgens neue Fakten da sind.",
        url: env.APP_URL,
      }).catch(() => 0);
      return json({ ok: true, welcome: status }, 200, headers);
    }

    if (req.method === "POST" && pathname === "/unsubscribe") {
      const body = await req.json().catch(() => null);
      if (body?.endpoint) await env.SUBS.delete(await keyFor(body.endpoint));
      return json({ ok: true }, 200, headers);
    }

    return json({ ok: true, service: "faktum-push" }, 200, headers);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(notifyIfNew(env).then((r) => console.log("faktum-push:", r)));
  },
};
