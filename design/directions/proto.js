// Shared behaviour for the design prototypes: navigation, set logging and the rest timer.
const icons = {
  Today: '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4"/><path d="M8 13h4v4H8z" fill="currentColor"/>',
  Plan: '<path d="M4 6h4M4 12h4M4 18h4M11 6h9M11 12h6M11 18h9"/>',
  Diet: '<path d="M3 11h18a9 9 0 0 1-6 8.5V21H9v-1.500A9 9 0 0 1 3 11zM9 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4"/>',
  Progress: '<path d="M4 20V13M10 20V9M16 20v-5M21 20V4"/>',
  Coach: '<path d="M4 4h16v12h-9l-5 4v-4H4z"/>',
};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

$("nav.tabs").innerHTML = Object.entries(icons)
  .map(([name, d], i) => `<a href="#today"${i ? "" : ' aria-current="page"'}><svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>${name}</a>`)
  .join("");

function route() {
  const player = location.hash === "#player";
  $("#today").hidden = player;
  $("#player").hidden = !player;
  scrollTo(0, 0);
  document.dispatchEvent(new Event("screen"));
}
addEventListener("hashchange", route);

const REST = 90;
const start = document.body.dataset;
const state = { kg: Number(start.kg ?? 12), reps: 11, set: 2, restEnds: Date.now() + 58_000 };
const steps = { kg: Number(start.kgStep ?? 0.5), reps: 1 };
const limits = { kg: [0, 60], reps: [0, 40] };

function paint() {
  for (const key of ["kg", "reps"]) $$(`[data-v=${key}]`).forEach((el) => (el.textContent = state[key]));
  $$("[data-set]").forEach((el) => (el.textContent = Math.min(state.set, 3)));
  $$("[data-sets] > *").forEach((el, i) => {
    el.dataset.state = i + 1 < state.set ? "done" : i + 1 === state.set ? "now" : "next";
  });
  $$("[data-finish]").forEach((el) => (el.textContent = state.set > 3 ? "Next: straight-arm pulldown" : `Finish set ${state.set}`));
  document.dispatchEvent(new Event("paint"));
}
function change(key, value) {
  state[key] = Math.min(limits[key][1], Math.max(limits[key][0], value));
  paint();
}
function tick() {
  const left = Math.max(0, Math.ceil((state.restEnds - Date.now()) / 1000));
  const text = left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Go";
  $$("[data-rest]").forEach((el) => (el.textContent = text));
  document.documentElement.style.setProperty("--rest", Math.min(1, left / REST));
}
document.addEventListener("click", (event) => {
  const step = event.target.closest("[data-step]");
  if (step) {
    const [key, sign] = step.dataset.step.split(":");
    change(key, state[key] + Number(sign) * steps[key]);
  }
  if (event.target.closest("[data-finish]") && state.set <= 3) {
    state.set += 1;
    state.restEnds = Date.now() + REST * 1000;
    paint();
    tick();
  }
  const water = event.target.closest("[data-water]");
  if (water) $("[data-litres]").textContent = (Number($("[data-litres]").textContent) + 0.25).toFixed(2).replace(/0$/, "");
  const log = event.target.closest("[data-log]");
  if (log) log.textContent = "Logged";
});

// Eight-frame figure strip: plays forward and back, pauses on tap, stays still for reduced motion.
const figure = $("[data-strip]");
let frame = 7, direction = -1, playing = !matchMedia("(prefers-reduced-motion: reduce)").matches && !location.search.includes("still");
const showFrame = () => (figure.style.backgroundPosition = `${(frame / 7) * 100}% 0`);
figure.addEventListener("click", () => {
  playing = !playing;
  figure.setAttribute("aria-label", playing ? "Pause movement" : "Play movement");
});
setInterval(() => {
  if (!playing || $("#player").hidden) return;
  if (frame + direction < 0 || frame + direction > 7) direction *= -1;
  frame += direction;
  showFrame();
}, 130);
showFrame();
setInterval(tick, 250);
