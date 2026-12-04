// Day / night toggle for the hero. The choice is saved; without one the
// system setting decides (and changes follow it live).
(() => {
  const root = document.documentElement;
  const btn = document.querySelector(".theme-btn");
  const media = matchMedia("(prefers-color-scheme: dark)");
  const saved = () => { try { return localStorage.getItem("hero-theme"); } catch { return null; } };
  const show = () => {
    const dark = root.dataset.theme === "dark";
    if (!btn) return;
    btn.setAttribute("aria-pressed", String(dark));
    btn.title = dark ? "Day mode" : "Night mode";
    btn.querySelector(".tc-label").textContent = btn.title;
  };
  const apply = (t) => { root.dataset.theme = t; show(); };
  show();
  btn?.addEventListener("click", () => {
    const t = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("hero-theme", t); } catch {}
    apply(t);
  });
  media.addEventListener("change", (e) => { if (!saved()) apply(e.matches ? "dark" : "light"); });
})();
