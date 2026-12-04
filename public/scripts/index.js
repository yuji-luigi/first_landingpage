// REFACTOR WHERE CALCULATE THE DISTANCES AND RESPONSIVE DISTANCE PART!!!
const topBoiler = document.getElementsByClassName("top-boiler")[0];
const message = document.getElementsByClassName("resize-alert")[0];
const pullmsg = document.getElementsByClassName("pullup-bar-msg")[0];
const legLeft = document.querySelector("[data-leg-l]");
const legRight = document.querySelector("[data-leg-r]");
const armLeft = document.querySelector("[data-arm-l]");
const armRight = document.querySelector("[data-arm-r]");
const wordOnBar = document.querySelector(".pullup-bar h5");
const positionerPerson1 = document.getElementsByClassName(
  "positioner-person-1"
)[0];

const person1 = document.getElementsByClassName("person-1")[0];
const personPullup = document.getElementsByClassName("person-2")[0];

// --- depth (奥行き): ONE perspective model for everything on the ground ------
// The hero is a picture with a horizon at the top of the farthest hills.
// y (fraction of the hero's height, where something's feet are) decides
// how far away it is: its size and its stacking order. The walker, the
// rabbit and the bar all use this, so they agree on who is in front.
const DEPTH = {
  horizon: 0.27,  // top of the far hills: as far as anyone can go
  edge: 0.4,      // where the meadow ends and the hills begin
  near: 0.98,     // closest to us
  // Size of a person-sized thing whose feet are at y, in two parts:
  // - on the meadow (edge..near) a gentle change, like the original site:
  //   from 0.6 at the back of the meadow to 1.6 up close;
  // - on the hills behind it (horizon..edge) a steep drop to tiny, so it is
  //   obvious he has gone far away into the mountains.
  meadow: [0.6, 1.6],
  hillsMin: 0.04,
  scaleAt(y) {
    if (y >= this.edge) {
      const k = Math.min(1, (y - this.edge) / (this.near - this.edge));
      return this.meadow[0] + (this.meadow[1] - this.meadow[0]) * k;
    }
    const k = Math.max(0, (y - this.horizon) / (this.edge - this.horizon));
    return this.hillsMin + (this.meadow[0] - this.hillsMin) * Math.pow(k, 2.2);
  },
  // 0 up close .. 1 at the horizon (used to turn shadows further back)
  depthAt(y) { return Math.max(0, Math.min(1, (this.near - y) / (this.near - this.horizon))); },
  // stacking order: lower feet = closer = in front
  zAt(y) { return String(Math.round(y * 1000)); },
};
window.sceneDepth = DEPTH;
const BOX_W = 75, BOX_H = 130, FEET = 147; // person box and where his feet are

let stageBox;
const measureStage = () => {
  const r = topBoiler.getBoundingClientRect();
  stageBox = { left: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height };
};
measureStage();
window.addEventListener("resize", measureStage);
window.addEventListener("load", measureStage);

const runner = person1.querySelector(".runner");

// Mouse events can fire several times per frame: keep only the latest one
// and handle it once, in the next animation frame.
let pendingPoint = null;
const queuePoint = (clientX, clientY) => {
  if (!pendingPoint) requestAnimationFrame(() => {
    const p = pendingPoint;
    pendingPoint = null;
    walkTo(p.clientX, p.clientY);
  });
  pendingPoint = { clientX, clientY };
};
document.addEventListener("mousemove", (e) => queuePoint(e.clientX, e.clientY), { passive: true });
topBoiler.addEventListener("touchstart", (e) => queuePoint(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
topBoiler.addEventListener("touchmove", (e) => queuePoint(e.touches[0].clientX, e.touches[0].clientY), { passive: true });

// The pointer is where his feet go.
function walkTo(clientX, clientY) {
  showPullup(clientX, clientY);
  const x = clientX + scrollX - stageBox.left;
  const y = clientY + scrollY - stageBox.top;
  const h = stageBox.height;
  if (x < 0 || x > stageBox.width || y < DEPTH.horizon * h || y > DEPTH.near * h) {
    addOutClass();
    return;
  }
  const scale = DEPTH.scaleAt(y / h);
  person1.classList.add("in");
  removeOutClass();
  person1.style.transform = `scale(${scale.toFixed(3)})`;
  // the box scales around its centre: put the scaled feet on the pointer
  // person-1 scales around his feet (CSS transform-origin), so the feet land
  // exactly on the pointer whatever his size
  setPersonOnCursor(x - BOX_W / 2, y - FEET, x, y / h);
  runStep(x, y, scale);
}

// Is the pointer (client coords) near the pull-up bar? Measured live, because
// the parallax scene moves the bar around.
// The bar's box is measured once (page coordinates) and again on resize,
// not on every mouse move.
const pullupBar = personPullup.closest(".pullup-bar");
let barBox;
const measureBar = () => {
  const r = pullupBar.getBoundingClientRect();
  barBox = { left: r.left + scrollX, right: r.right + scrollX, top: r.top + scrollY, bottom: r.bottom + scrollY };
};
measureBar();
window.addEventListener("resize", measureBar);
window.addEventListener("load", measureBar);
let atBar = null;
// Workout zone: between the two posts, from a little above the crossbar
// down to the feet of the posts.
const ABOVE_BAR = 30; // px above the crossbar that still counts
const nearBar = (cx, cy) => {
  const x = cx + scrollX, y = cy + scrollY;
  return x > barBox.left && x < barBox.right && y > barBox.top - ABOVE_BAR && y < barBox.bottom;
};

const showPullup = (cx, cy) => {
  const now = nearBar(cx, cy);
  if (now === atBar) return;
  atBar = now;
  if (now) {
    person1.classList.add("hide");
    personPullup.classList.add("hovering");
    wordOnBar.classList.add("hovering");
    pullmsg.textContent = "WORKOUT!!";
  } else {
    personPullup.classList.remove("hovering");
    person1.classList.remove("hide");
    wordOnBar.classList.remove("hovering");
    pullmsg.textContent = "Workout???";
  }
};

let walking = null;

// transform instead of top/left: moving him no longer re-lays out the page.
// His shadow is cast by the shadow engine (scene.js) from his x position.
const setPersonOnCursor = (left, top, feetX, feetYFraction) => {
  positionerPerson1.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
  const z = DEPTH.zAt(feetYFraction);
  if (positionerPerson1.style.zIndex !== z) positionerPerson1.style.zIndex = z;
  window.walkerX = feetX;
  window.walkerDepth = DEPTH.depthAt(feetYFraction);
  window.sceneCasters?.walker?.update();
};

// --- running direction ------------------------------------------------------
// From how his feet moved since the last frame:
// - sideways: he faces that way (mirror) and leans forward into the run,
//   more when faster; one eye on the side he is heading to;
// - up the screen (into the hills): we see the back of his head;
// - down the screen (towards us): we see his face, both eyes.
// Arms and legs swing like a runner: left leg forward while right leg goes
// back, arms opposite to legs. STRIDE sets how fast they swing.
const STRIDE = 1;        // bigger = faster steps
const LEG_SWING = 34;    // degrees
const ARM_SWING = 40;    // degrees
const MAX_LEAN = 14;     // degrees, at full speed
let prevX = null, prevY = null, vx = 0, vy = 0;
let facing = 1;          // 1 right, -1 left
let view = "side";       // side | back | front
let phase = 0;
let restTimer = 0;

function runStep(x, y, scale) {
  if (prevX === null) { prevX = x; prevY = y; }
  // movement measured in "his" size, so far away small steps still count
  const k = 1 / Math.max(0.15, scale);
  const dx = (x - prevX) * k, dy = (y - prevY) * k;
  prevX = x; prevY = y;
  vx = vx * 0.7 + dx * 0.3;
  vy = vy * 0.7 + dy * 0.3;
  const speed = Math.hypot(vx, vy);

  if (speed > 1.5) { // dead zone against jitter
    if (Math.abs(vy) > 1.3 * Math.abs(vx)) view = vy < 0 ? "back" : "front";
    else { view = "side"; facing = vx < 0 ? -1 : 1; }
  }
  const lean = view === "side" ? Math.min(MAX_LEAN, speed * 0.9) : 0;
  setRunner(facing, lean, view);

  phase += STRIDE * (0.35 + Math.min(speed, 30) * 0.025);
  const swing = Math.sin(phase);
  legLeft.style.setProperty("--rotation", (LEG_SWING * swing).toFixed(1));
  legRight.style.setProperty("--rotation", (-LEG_SWING * swing).toFixed(1));
  armLeft.style.setProperty("--rotation", (-ARM_SWING * swing).toFixed(1));
  armRight.style.setProperty("--rotation", (ARM_SWING * swing).toFixed(1));

  // when the pointer stops, he stops: stand up straight
  clearTimeout(restTimer);
  restTimer = setTimeout(() => {
    vx = vy = 0;
    setRunner(facing, 0, view);
    for (const limb of [legLeft, legRight, armLeft, armRight]) limb.style.setProperty("--rotation", "0");
  }, 160);
}

let lastRunner = "";
function setRunner(face, lean, v) {
  const t = `scaleX(${face}) rotate(${lean.toFixed(1)}deg)`;
  const key = t + v;
  if (key === lastRunner) return;
  lastRunner = key;
  runner.style.transform = t;
  runner.dataset.view = v;
}

window.addEventListener("resize", () => {
  message.classList.add("active");
});

const addOutClass = () => {
  if (walking === false) return;
  walking = false;
  armLeft.classList.add("out");
  armRight.classList.add("out");
  legLeft.classList.add("out");
  legRight.classList.add("out");
};
const removeOutClass = () => {
  if (walking === true) return;
  walking = true;
  armLeft.classList.remove("out");
  armRight.classList.remove("out");
  legLeft.classList.remove("out");
  legRight.classList.remove("out");
};

// --- click to jump -----------------------------------------------------------
// The body goes up (CSS `translate`, so it adds to his facing/lean transform);
// his shadow stays on the ground and gets lighter while he is in the air.
topBoiler.addEventListener("click", (e) => {
  if (e.target.closest("a, button") || !person1.classList.contains("in") || runner.classList.contains("jump")) return;
  runner.classList.add("jump");
  person1.classList.add("airborne");
});
runner.addEventListener("animationend", (e) => {
  if (e.animationName !== "jump") return;
  runner.classList.remove("jump");
  person1.classList.remove("airborne");
});
