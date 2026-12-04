// Parallax hero: every [data-depth] layer shifts with the pointer (deeper =
// less), the whole scene tilts a little, the sun rays lean towards the
// pointer, and the pull-up man swings on his bar like a pendulum.
// The loop runs only while the pointer moves (and until things settle).
(() => {
  const stage = document.querySelector("[data-scene]");
  if (!stage) return;

  const scene = stage.querySelector(".scene");
  const layers = [...stage.querySelectorAll("[data-depth]")].map((el) => ({
    el,
    d: parseFloat(el.dataset.depth),
  }));
  const rays = stage.querySelector(".sun-tilt");
  const swing = stage.querySelector(".pullup-swing");
  const man = stage.querySelector(".person-2");
  const bar = stage.querySelector(".pullup-bar");
  const ground = stage.querySelector(".ground-plane");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = () => window.innerWidth <= 780;

  // Small seeded random so leaves land in the same place on every visit.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const between = (a, b) => a + (b - a) * rnd();

  // --- leaves: clusters at the edges, bigger and blurrier in front ---------
  const leafLayer = stage.querySelector(".layer-leaves");
  const clusters = [
    // x%, y%, base angle, spread, count, min size, max size
    [-4, 92, -40, 70, 9, 90, 190],   // bottom left bush
    [104, 95, 210, 70, 9, 90, 200],  // bottom right bush
    [-6, -4, 30, 60, 7, 70, 150],    // top left branch
    [60, -8, 100, 50, 4, 60, 110],   // top, hanging
  ];
  const greens = ["#3aa57a", "#2f8f5b", "#4cb36b", "#6cc25a", "#24774a", "#8bcf5f"];
  const frag = document.createDocumentFragment();
  for (const [x, y, ang, spread, count, smin, smax] of clusters) {
    for (let i = 0; i < count; i++) {
      const leaf = document.createElement("span");
      const s = between(smin, smax) * (small() ? 0.6 : 1);
      leaf.className = "leaf" + (s > smax * 0.85 ? " blur" : "");
      leaf.style.cssText = [
        `--x:${x + between(-3, 3)}%`,
        `--y:${y + between(-4, 4)}%`,
        `--r:${ang + between(-spread / 2, spread / 2)}deg`,
        `--s:${s.toFixed(0)}`,
        `--c:${greens[Math.floor(rnd() * greens.length)]}`,
        `--amp:${between(2, 6).toFixed(1)}deg`,
        `--dur:${between(3, 6).toFixed(1)}s`,
        `--delay:${(-between(0, 6)).toFixed(1)}s`,
      ].join(";");
      leaf.innerHTML = '<svg viewBox="0 0 100 40"><use href="#leaf"/></svg>';
      frag.appendChild(leaf);
    }
  }
  leafLayer.appendChild(frag);

  // --- the sun: ONE place to set it; light and shadows are computed from it --
  // x, y: where the sun's centre is, as a fraction of the hero (0..1, may go
  // past the edge). elevation: how high it stands in the sky, in degrees
  // (90 = overhead = short shadows, 20 = low = long shadows). lean: how far
  // shadows tilt (degrees) for something at the far edge from the sun.
  // depthLean: extra tilt to the left for something at the horizon.
  // depthSquash: how much shorter (flatter) a shadow at the horizon looks.
  const SUN = { x: 0.96, y: 0.04, elevation: 50, lean: 65, depthLean: 45, depthSquash: 0.5 };
  const sunLight = window.ShadowEngine.create(stage, SUN);
  const casters = (window.sceneCasters = {});

  // --- trees on the hills ----------------------------------------------------
  const hills = stage.querySelector(".layer-hills");
  const trees = [];
  const front = stage.querySelector(".layer-front");
  const groundLayer = stage.querySelector(".layer-land");
  const treeSpots = [
    // x%, y% (where the trunk stands), size, near?
    [9, 36, 34], [16, 38, 24], [27, 35.5, 18], [63, 37, 22], [74, 36, 30], [86, 37.5, 40],
    [5, 104, 190, true], [34, 108, 130, true], // the two foreground trees
  ];
  for (const [x, y, sz, near] of treeSpots) {
    const tree = document.createElement("span");
    tree.className = near ? "tree near" : "tree";
    tree.style.cssText = `--x:${x}%;--y:${y}%;--s:${small() ? sz * 0.6 : sz}`;
    if (near) {
      front.appendChild(tree);
    } else {
      // back trees are objects on the ground like the guy and the rabbit:
      // same layer, stacked by where the trunk stands (奥行き)
      tree.style.zIndex = window.sceneDepth.zAt(y / 100);
      groundLayer.appendChild(tree);
    }
    trees.push(sunLight.cast({ source: tree, self: true, x: () => (x / 100) * stage.clientWidth, depth: () => window.sceneDepth.depthAt(y / 100) }));
  }

  // --- floating light specks --------------------------------------------------
  const specks = stage.querySelector(".specks");
  for (let i = 0; i < (small() ? 10 : 18); i++) {
    const p = document.createElement("span");
    p.style.cssText = [
      `left:${between(30, 100)}%`,
      `top:${between(0, 75)}%`,
      `--sz:${between(4, 12).toFixed(0)}px`,
      `--dx:${between(-40, 40).toFixed(0)}px`,
      `--dy:${between(-50, 10).toFixed(0)}px`,
      `--dur:${between(5, 11).toFixed(1)}s`,
      `--delay:${(-between(0, 10)).toFixed(1)}s`,
    ].join(";");
    specks.appendChild(p);
  }

  // --- animals: now and then one crosses the scene ---------------------------
  seed = 1 + Math.floor(Math.random() * 2147483645); // layout was seeded; animals are random
  // Each is an SVG moved by the Web Animations API (runs on the compositor)
  // and removed when it has crossed.
  const clouds = stage.querySelector(".layer-clouds");
  const land = stage.querySelector(".layer-land");
  const light = stage.querySelector(".layer-light");
  const make = (kind, html, parent) => {
    const el = document.createElement("span");
    el.className = `animal ${kind}`;
    el.innerHTML = html;
    parent.appendChild(el);
    return el;
  };
  const fly = (el, frames, duration) =>
    el.animate(frames, { duration, easing: "linear", fill: "both" }).finished.then(() => el.remove());

  // butterfly seen from above: two wings hinged on the body, flapping
  const WING = `<path d="M0 -2C6 -20 26 -24 30 -12C32 -4 18 0 0 1Z"/>
    <path d="M0 1C12 0 24 8 18 17C12 22 4 14 0 4Z"/>
    <circle cx="19" cy="-12" r="3" fill="#fff" opacity=".55"/>
    <circle cx="12" cy="9" r="2" fill="#fff" opacity=".45"/>`;
  const BUTTERFLY = `<svg viewBox="-32 -22 64 44">
    <g class="w r" fill="url(#wing)" stroke="#7a3d0c" stroke-width=".8">${WING}</g>
    <g class="w l" fill="url(#wing)" stroke="#7a3d0c" stroke-width=".8">${WING}</g>
    <path d="M-1 -9Q-5 -18 -9 -19M1 -9Q5 -18 9 -19" fill="none" stroke="#3a2410" stroke-width=".9" stroke-linecap="round"/>
    <ellipse cx="0" cy="2" rx="1.8" ry="9" fill="#3a2410"/>
    <circle cx="0" cy="-8" r="2.2" fill="#3a2410"/>
  </svg>`;

  const animals = {
    birds() {
      const w = stage.clientWidth, h = stage.clientHeight;
      const ltr = rnd() < 0.5, n = 1 + Math.floor(rnd() * 3);
      const y0 = between(0.08, 0.28) * h, dur = between(9000, 14000);
      for (let i = 0; i < n; i++) {
        const el = make("bird", '<svg><use href="#bird"/></svg>', clouds);
        const s = between(0.6, 1.1), dx = i * 34, dy = (i % 2 ? 1 : -1) * i * 12;
        const a = ltr ? -80 - dx : w + 80 + dx, b = ltr ? w + 80 - dx : -80 + dx;
        el.firstChild.style.animationDelay = `${-rnd()}s`;
        fly(el, [
          { transform: `translate(${a}px, ${y0 + dy}px) scale(${s})` },
          { transform: `translate(${(a + b) / 2}px, ${y0 + dy - between(10, 40)}px) scale(${s})` },
          { transform: `translate(${b}px, ${y0 + dy + between(-20, 20)}px) scale(${s})` },
        ], dur);
      }
    },
    butterfly() {
      const w = stage.clientWidth, h = stage.clientHeight;
      const el = make("butterfly", BUTTERFLY, light);
      const ltr = rnd() < 0.5, frames = [];
      for (let i = 0; i <= 6; i++) {
        const x = ltr ? -40 + ((w + 80) * i) / 6 : w + 40 - ((w + 80) * i) / 6;
        frames.push({ transform: `translate(${x}px, ${between(0.45, 0.85) * h}px) rotate(${between(-20, 20)}deg)` });
      }
      fly(el, frames, between(11000, 16000));
    },
    rabbit() {
      const w = stage.clientWidth, h = stage.clientHeight;
      // any depth from the far hills to up close; sized by the shared depth
      // model so it matches the guy (a rabbit is about a quarter his height)
      const depth = window.sceneDepth;
      const feet = between(depth.horizon + 0.04, 0.95);
      const s = Math.max(0.05, 0.77 * depth.scaleAt(feet));
      const ltr = rnd() < 0.5, y = feet * h - 24 - 24 * s; // box top, so its feet sit at `feet`
      const el = make("rabbit", '<span class="hop"><svg viewBox="0 0 64 48"><use href="#rabbit"/></svg></span>', land);
      if (!ltr) el.querySelector("svg").style.transform = "scaleX(-1)";
      // its hop is mirrored into a cast shadow; feet at the bottom of the box
      const caster = sunLight.cast({ source: el, foot: "50% 96%", x: () => w / 2, depth: () => depth.depthAt(feet) });
      // depth (奥行き): its feet are at the bottom of the box (scaled around the centre)
      el.style.zIndex = depth.zAt(feet);
      const a = ltr ? -90 : w + 90, b = ltr ? w + 90 : -90;
      fly(el, [
        { transform: `translate(${a}px, ${y}px) scale(${s})` },
        { transform: `translate(${b}px, ${y}px) scale(${s})` },
      ], between(7000, 11000) / Math.max(0.35, s)).then(() => caster.dispose());
    },
  };
  const kinds = Object.keys(animals);
  let heroVisible = true;
  new IntersectionObserver(([e]) => (heroVisible = e.isIntersecting)).observe(stage);
  const spawn = () => {
    if (heroVisible && !document.hidden && !reduceMotion) animals[kinds[Math.floor(Math.random() * kinds.length)]]();
    setTimeout(spawn, 6000 + Math.random() * 9000);
  };
  setTimeout(spawn, 2500);
  window.sceneSpawnAnimal = (kind) => animals[kind]?.(); // handy for testing in the console

  // --- measurements: cached in page coordinates, never read inside a frame ---
  let stageBox = { left: 0, top: 0, width: 1, height: 1 };
  let barCenterX = 0, barStageX = 0, barDepth = 0;
  const measure = () => {
    const r = stage.getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    stageBox = { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height };
    barCenterX = b.left + scrollX + b.width / 2;
    barStageX = b.left + b.width / 2 - r.left;
    barDepth = window.sceneDepth.depthAt((b.bottom - r.top) / r.height);
    // depth (奥行き): stacked by where its feet stand, like the walker and rabbit
    bar.closest(".positioner-pullup-bar").style.zIndex = window.sceneDepth.zAt((b.bottom - r.top) / r.height);
    sunLight.updateAll();
  };
  measure();
  // the bar, with the man hanging from it, casts one shadow from the posts' feet
  casters.bar = sunLight.cast({
    source: bar,
    pick: (c) => c.matches(".bars, .pullup-swing"),
    foot: "50% 100%",
    x: () => barStageX,
    depth: () => barDepth,
  });
  // the walker: shadow drawn inside him, so it shrinks with him on the hills
  casters.walker = sunLight.cast({
    source: stage.querySelector(".person-1 .runner"),
    mount: stage.querySelector(".person-1"),
    self: "deep",
    foot: "50% 113%",
    x: () => window.walkerX ?? 0,
    depth: () => window.walkerDepth ?? 0,
  });
  addEventListener("resize", measure);
  addEventListener("load", measure);

  // reduced motion: the shadows above are still placed (static), only the
  // pointer-driven parallax / tilt / swing below is skipped
  if (reduceMotion) return;

  // --- pointer: events only store numbers, the frame does the work ---------
  let tx = 0, ty = 0;           // target, -1..1 relative to the stage
  let cx = 0, cy = 0;           // smoothed
  let pageX = null;             // last pointer x in page coordinates
  let lastMove = -1e9;
  const clamp = (v) => Math.max(-1, Math.min(1, v));

  const point = (x, y) => {
    pageX = x + scrollX;
    tx = clamp(((pageX - stageBox.left) / stageBox.width) * 2 - 1);
    ty = clamp(((y + scrollY - stageBox.top) / stageBox.height) * 2 - 1);
    lastMove = performance.now();
    wake();
  };
  addEventListener("pointermove", (e) => point(e.clientX, e.clientY), { passive: true });
  stage.addEventListener("touchmove", (e) => point(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
  stage.addEventListener("touchstart", (e) => point(e.touches[0].clientX, e.touches[0].clientY), { passive: true });

  // --- the loop only runs while the hero is on screen -----------------------
  let visible = true, running = false;
  const wake = () => {
    if (visible && !running) {
      running = true;
      requestAnimationFrame(frame);
    }
  };
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) measure();
    wake();
  }).observe(stage);

  // last written values, so unchanged styles are not written again
  const last = new Map();
  const put = (el, value) => {
    if (last.get(el) !== value) {
      last.set(el, value);
      el.style.transform = value;
    }
  };

  let ang = 0, vel = 0, prevPageX = null;

  function frame(t) {
    if (!visible) {
      running = false;
      return;
    }
    cx += (tx - cx) * 0.06;
    cy += (ty - cy) * 0.06;

    put(scene, `rotateY(${(cx * 5).toFixed(2)}deg) rotateX(${(-cy * 3).toFixed(2)}deg)`);
    // the floor swivels with the pointer
    put(ground, `perspective(420px) rotateX(${(58 + cy * 4).toFixed(1)}deg) rotateZ(${(-cx * 1.5).toFixed(2)}deg) translateX(${(-cx * 60).toFixed(0)}px)`);
    for (const { el, d } of layers) {
      put(el, `translate3d(${(-cx * d * 38).toFixed(1)}px, ${(-cy * d * 20).toFixed(1)}px, 0)`);
    }
    put(rays, `rotate(${(cx * 10 - cy * 4).toFixed(1)}deg)`);

    // The man is only on the bar while the pointer is there: swing him then,
    // otherwise let the pendulum rest.
    let swingTarget = 0;
    if (man.classList.contains("hovering") && pageX !== null) {
      const half = Math.max(240, stageBox.width / 2);
      const target = (swingTarget = -clamp((pageX - barCenterX) / half) * 16);
      if (prevPageX !== null) vel -= (pageX - prevPageX) * 0.012;
      prevPageX = pageX;
      vel += (target - ang) * 0.018;
      vel *= 0.95;
      ang = Math.max(-22, Math.min(22, ang + vel));
    } else {
      ang = vel = 0;
      prevPageX = null;
    }
    put(swing, `perspective(600px) rotate(${ang.toFixed(1)}deg) rotateY(${(cx * 28).toFixed(0)}deg)`);

    // Mouse still and everything settled: stop. The next pointermove wakes
    // the loop again; until then only the CSS animations run.
    const settled =
      Math.abs(tx - cx) < 0.002 && Math.abs(ty - cy) < 0.002 &&
      Math.abs(vel) < 0.01 && Math.abs(ang - swingTarget) < 0.05;
    if (settled && t - lastMove > 200) {
      running = false;
      return;
    }
    requestAnimationFrame(frame);
  }
})();
