// faktum – Serie und Serienschutz, gemeinsam für app.js und raetsel.js.
// faktum-streak: { last, count, best, freeze, saved }
//   freeze = vorrätige Schutztage (höchstens FREEZE_MAX); alle FREEZE_EVERY Tage am Stück gibt es einen dazu.
//   saved  = wie viele Tage der Schutz insgesamt schon gerettet hat.
// Fehlt ein Tag, springt beim nächsten Öffnen pro verpasstem Tag ein Schutz ein. Die Serie bleibt
// stehen, wächst für diese Tage aber nicht. Reicht der Vorrat nicht, reißt sie wie bisher.
const FREEZE_MAX = 2, FREEZE_EVERY = 7;

const Serie = (() => {
  const KEY = "faktum-streak";
  const day = (off = 0) => { const d = new Date(); d.setDate(d.getDate() + off); return d.toLocaleDateString("sv-SE"); };
  const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  const read = () => {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
    return { last: "", count: 0, best: 0, freeze: 0, saved: 0, ...s };
  };
  const write = (s) => localStorage.setItem(KEY, JSON.stringify(s));

  // Verpasste Tage mit Serienschutz überbrücken. Gibt zurück, wie viele Tage gerettet wurden.
  function bridge() {
    const s = read(), yest = day(-1);
    if (!s.last || s.count < 1 || s.last >= yest) return 0;
    const missed = gap(s.last, day(0)) - 1;
    if (missed < 1 || missed > s.freeze) return 0; // zu viele Lücken: Serie ist weg, Vorrat bleibt
    s.freeze -= missed;
    s.saved += missed;
    s.last = yest;
    write(s);
    return missed;
  }

  // Heute als gelernt markieren. earned = heute gab es einen neuen Serienschutz.
  function learn() {
    bridge();
    const s = read(), today = day(0);
    if (s.last === today) return { ...s, already: true, earned: false };
    s.count = s.last === day(-1) ? s.count + 1 : 1;
    s.best = Math.max(s.best, s.count);
    s.last = today;
    const earned = s.count % FREEZE_EVERY === 0 && s.freeze < FREEZE_MAX;
    if (earned) s.freeze++;
    write(s);
    return { ...s, already: false, earned };
  }

  return { read, bridge, learn };
})();
