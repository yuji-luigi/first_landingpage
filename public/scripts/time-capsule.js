// Clock button in the nav: opens the time capsule (older versions of the site).
(() => {
  const btn = document.querySelector(".tc-btn");
  const pop = document.getElementById("time-capsule");
  if (!btn || !pop) return;
  const set = (open) => {
    pop.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    set(pop.hidden);
  });
  document.addEventListener("click", (e) => {
    if (!pop.hidden && !pop.contains(e.target)) set(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !pop.hidden) { set(false); btn.focus(); }
  });
})();
