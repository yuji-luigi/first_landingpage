// Tiny cast-shadow engine: no packages, just DOM + one CSS matrix.
//
// Light model: one sun. Its position (x, y as fractions of the stage) and its
// elevation (degrees above the horizon) are the only inputs. Every caster is
// a flat object standing on the ground (a "billboard"); its shadow is the
// planar projection of its silhouette onto the ground:
//
//   a point at height h above the foot line lands at  foot + h * L
//
// where L = (Lx, Ly) is the light direction projected on screen:
//   Ly = (1 / tan(elevation)) * GROUND   longer when the sun is low; GROUND
//                                         squashes it because we see the
//                                         ground at a slant
//   Lx = tan(theta) * Ly                  theta = angle between the caster
//                                         and the sun, seen from the front
//
// As an affine map around the foot line that is  matrix(1, 0, -Lx, -Ly, 0, 0)
// with transform-origin on the foot line. The shadow is a live copy of the
// caster (classes and inline styles mirrored by a MutationObserver), so CSS
// animations and JS poses of the original show up in its shadow too.
(() => {
  const GROUND = 0.42;

  function create(stage, sun) {
    stage.style.setProperty("--sun-x", `${sun.x * 100}%`);
    stage.style.setProperty("--sun-y", `${sun.y * 100}%`);
    const length = Math.min(2.5, 1 / Math.tan((sun.elevation * Math.PI) / 180));
    stage.style.setProperty("--shadow-len", length.toFixed(2));

    // theta for something standing at x (px from the stage's left edge):
    // 0 right under the sun (the shadow points straight at the screen), and
    // leaning more the further it stands from the sun, up to sun.lean
    // degrees at the far edge. Left of the sun it leans left, right of it right.
    // depth: 0 up close .. 1 at the horizon. The further back, the more the
    // shadow turns left (up to sun.depthLean extra degrees).
    const theta = (x, depth = 0) => {
      const w = stage.clientWidth;
      const sunX = sun.x * w;
      const span = x < sunX ? sunX : Math.max(1, w - sunX);
      const f = Math.max(-1, Math.min(1, (x - sunX) / span));
      const d = Math.max(0, Math.min(1, depth));
      return Math.max(-80, Math.min(80, f * (sun.lean ?? 30) - d * (sun.depthLean ?? 0)));
    };
    // further back = seen flatter: the shadow's reach shrinks (sun.depthSquash)
    const matrixAt = (x, depth = 0) => {
      const d = Math.max(0, Math.min(1, depth));
      const ly = length * GROUND * (1 - (sun.depthSquash ?? 0) * d);
      const lx = Math.tan((theta(x, depth) * Math.PI) / 180) * ly;
      return `matrix(1, 0, ${(-lx).toFixed(3)}, ${(-ly).toFixed(3)}, 0, 0)`;
    };

    const casters = [];

    // source: element whose children make up the silhouette
    // mount:  element the shadow is drawn in (shares the source's coordinates)
    // pick:   which children of source to copy
    // foot:   transform-origin of the projection: the foot line, in mount coords
    // x:      () => the caster's x in stage pixels (decides the light direction)
    // depth:  () => 0 (up close) .. 1 (at the horizon); further = turns more left
    // self:   true = copy the source element itself without children (things
    //         drawn with ::before/::after); "deep" = copy it with everything
    //         inside, keeping its own transform (e.g. a mirrored, leaning runner)
    function cast({ source, mount = source, pick = () => true, foot = "50% 100%", x, depth = () => 0, self = false }) {
      const shadow = document.createElement("div");
      shadow.className = "cast-shadow";
      shadow.setAttribute("aria-hidden", "true");
      shadow.style.transformOrigin = foot;

      // copy the chosen children, remembering original -> copy for every node
      const twin = new Map();
      const pair = (a, b) => {
        twin.set(a, b);
        for (let i = 0; i < a.children.length; i++) pair(a.children[i], b.children[i]);
      };
      if (self === "deep") {
        const copy = source.cloneNode(true);
        copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
        shadow.appendChild(copy);
        pair(source, copy);
      } else if (self) {
        const copy = source.cloneNode(false);
        copy.removeAttribute("id");
        copy.classList.add("cast-self");
        shadow.appendChild(copy);
        twin.set(source, copy);
      }
      for (const child of self ? [] : [...source.children]) {
        if (child.classList.contains("cast-shadow") || !pick(child)) continue;
        const copy = child.cloneNode(true);
        copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
        shadow.appendChild(copy);
        pair(child, copy);
      }
      mount.insertBefore(shadow, mount.firstChild);

      // mirror class/style changes (poses, swing, walking, hovering)
      const observer = new MutationObserver((records) => {
        for (const r of records) {
          const copy = twin.get(r.target);
          if (!copy) continue;
          const v = r.target.getAttribute(r.attributeName);
          if (copy.getAttribute(r.attributeName) !== v) {
            v === null ? copy.removeAttribute(r.attributeName) : copy.setAttribute(r.attributeName, v);
          }
        }
      });
      observer.observe(source, { subtree: true, attributes: true, attributeFilter: ["class", "style"] });

      let last = "";
      const caster = {
        shadow,
        update() {
          const m = matrixAt(x(), depth());
          if (m !== last) shadow.style.transform = last = m;
        },
        dispose() {
          observer.disconnect();
          shadow.remove();
          casters.splice(casters.indexOf(caster), 1);
        },
      };
      caster.update();
      casters.push(caster);
      return caster;
    }

    return {
      sun,
      length,
      theta,
      cast,
      updateAll: () => casters.forEach((c) => c.update()),
    };
  }

  window.ShadowEngine = { create };
})();
