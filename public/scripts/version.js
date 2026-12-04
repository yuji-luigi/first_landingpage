// Footer: which build of the site is live (from /version.json).
fetch("/version.json", { cache: "no-store" })
  .then((r) => (r.ok ? r.json() : null))
  .then((v) => {
    const el = document.getElementById("site-version");
    if (!v || !el) return;
    el.textContent = v.label;
    if (v.built) el.title = `built ${v.built}`;
  })
  .catch(() => {});
