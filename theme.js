// Hell / Dunkel: "system" (folgt dem Handy), "light" oder "dark".
// Steht im <head>, damit beim Laden nichts in der falschen Farbe aufblitzt.
(function () {
  const KEY = "faktum-theme";
  const mq = window.matchMedia("(prefers-color-scheme: light)");
  const get = () => { try { return localStorage.getItem(KEY) || "system"; } catch { return "system"; } };

  function apply() {
    const pref = get();
    const mode = pref === "system" ? (mq.matches ? "light" : "dark") : pref;
    const root = document.documentElement;
    root.dataset.theme = mode;
    root.style.colorScheme = mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = mode === "light" ? "#f6f4ef" : "#0b0b0f";
  }

  window.THEME = {
    get,
    set(v) { try { localStorage.setItem(KEY, v); } catch {} apply(); },
    mode: () => document.documentElement.dataset.theme,
  };
  mq.addEventListener?.("change", () => { if (get() === "system") apply(); });
  apply();
})();
