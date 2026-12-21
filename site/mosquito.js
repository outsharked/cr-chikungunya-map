// A mosquito flies in every 1 to 5 minutes. Add ?mosquito to the address to see one after another,
// or ?mosquito=visit, buzz, return or circle to see one kind.
(() => {
  const KEY = "cr-chik-mosquito", still = matchMedia("(prefers-reduced-motion: reduce)"), btn = document.querySelector("#mq");
  const ask = new URLSearchParams(location.search).get("mosquito"), now = ask !== null;
  let on = true, timer, flying = null; try { on = localStorage.getItem(KEY) != "off"; } catch {}
  const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const art = fetch("mosquito.svg").then(r => { if (!r.ok) throw 0; return r.text(); });
  const plan = ms => { clearTimeout(timer); if (on && !still.matches) timer = setTimeout(fly, ms ?? (now ? 2500 : R(60e3, 300e3))); };
  const land = () => { if (!flying) return; cancelAnimationFrame(flying.raf); flying.el.remove(); flying = null; };
  // A flight is a list of points [x, y, size] with the seconds between them. x and y are fractions
  // of the window; size 1 is right at the glass, .05 a speck in the distance.
  function route(kind) {
    const side = pick([-1, 1]), out = pick(["left", "right", "up", "down", "back"]), hx = R(.28, .72), hy = R(.32, .62), near = R(.65, 1.2), P = [], T = [];
    const go = (x, y, z, dt) => { P.push([x, y, z]); T.push(P.length > 1 ? T.at(-1) + dt : 0); };
    const wander = n => { for (let i = 0; i < n; i++) go(R(.15, .85), R(.15, .75), .08 * (near * .5 / .08) ** ((i + R(.3, .9)) / n), R(.8, 1.4)); };
    const hover = (x, y, z, secs) => { go(x, y, z, R(.8, 1.2)); for (let s = secs; s > 0; s -= .7) go(x + R(-.03, .03), y + R(-.03, .03), z * R(.95, 1.08), .7); };
    pick([() => go(.5 + side * .56, R(.05, .7), .05), () => go(R(.2, .8), -.06, .05), () => go(R(.2, .8), R(.15, .5), .02)])();
    if (!["visit", "buzz", "return", "circle"].includes(kind)) kind = pick(["visit", "visit", "buzz", "return", "circle"]);
    if (kind == "visit") { wander(pick([1, 2, 3])); hover(hx, hy, near, R(.7, 2.8)); }
    if (kind == "buzz") {                               // straight past the viewer's nose
      wander(1); go(.5 + side * .3, R(.3, .7), .35, 1); go(.5, R(.35, .6), near * 1.1, .6); go(.5 - side * 1.4, R(.1, .8), 1.7, .7);
      return finish();
    }
    if (kind == "return") {                             // has a look, backs off, comes in closer
      wander(1); hover(hx, hy, near * .5, R(.5, 1)); go(R(.2, .8), R(.15, .4), .12, 1.1); hover(1 - hx, R(.32, .62), near, R(.7, 1.6));
    }
    if (kind == "circle") {                             // spirals in
      const n = pick([6, 8, 10]), a = R(0, 6.3);
      for (let i = 0; i < n; i++) go(hx + side * Math.cos(a + i * 1.05) * .26 * (1 - i / n * .6), hy + Math.sin(a + i * 1.05) * .24 * (1 - i / n * .6), .08 * (near * .8 / .08) ** (i / n), .45);
      hover(hx, hy, near, R(.5, 1.5));
    }
    ({left: () => go(-.9, R(-.1, 1), 1.7, .8), right: () => go(1.9, R(-.1, 1), 1.7, .8), up: () => go(R(.1, .9), -1.1, 1.6, .8), down: () => go(R(.1, .9), 2.1, 1.6, .8),
      back: () => { go(R(.2, .8), R(.2, .5), .2, .9); go(R(.1, .9), R(.1, .4), .02, 1.1); }})[out]();
    return finish();
    function finish() { const q = R(.75, 1.25); return {kind, P: P.map(([x, y, z]) => [x, y, Math.log(z)]), T: T.map(t => t * q)}; }
  }
  async function fly() {
    // not while the tab is hidden or someone is typing
    if (document.hidden || document.activeElement?.matches("input:not([type=range])")) return plan(15e3);
    let svg; try { svg = await art; } catch { return; }
    if (!on || flying) return;
    const el = document.createElement("div"); el.id = "mosq"; el.setAttribute("aria-hidden", "true"); el.innerHTML = svg; document.body.append(el);
    const W = innerWidth, H = innerHeight, big = Math.min(W * .8, H * .95, 760) / 400, a = R(0, 9), {P, T} = route(ask), end = T.at(-1);
    const slope = P.map((_, i) => { const l = Math.max(0, i - 1), r = Math.min(P.length - 1, i + 1); return P[i].map((_, c) => (P[r][c] - P[l][c]) / (T[r] - T[l])); });
    const at = s => {                                    // smooth curve through the points: x, y, log size
      const i = Math.min(T.findLastIndex(x => x <= s), P.length - 2), h = T[i + 1] - T[i], k = (s - T[i]) / h, k2 = k * k, k3 = k2 * k;
      return P[i].map((v, c) => (2 * k3 - 3 * k2 + 1) * v + (k3 - 2 * k2 + k) * h * slope[i][c] + (3 * k2 - 2 * k3) * P[i + 1][c] + (k3 - k2) * h * slope[i + 1][c]);
    };
    const t0 = performance.now(); let last = 0, tilt = 0, dir = at(.1)[0] < P[0][0] ? 1 : -1, face = dir;   // the drawing faces left
    flying = {el};
    const step = t => {
      const s = Math.max(0, t - t0) / 1e3, dt = Math.min(.1, s - last); last = s; if (s >= end) { land(); return plan(); }
      const [px, py, lz] = at(s), z = Math.exp(lz), j = 5 + 16 * z, v = (at(Math.min(end, s + .05))[0] - px) / .05;
      const x = px * W + j * (Math.sin(s * 7 + a) + .6 * Math.sin(s * 17)), y = py * H + j * (Math.cos(s * 9 + a) + .5 * Math.sin(s * 23));
      if (Math.abs(v) > .12) dir = v < 0 ? 1 : -1;
      face += (dir - face) * Math.min(1, dt * 14); tilt += (Math.max(-16, Math.min(16, v * 22)) - tilt) * Math.min(1, dt * 7);
      el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${tilt}deg) scale(${face * z * big},${z * big})`;
      el.style.opacity = Math.min(1, .35 + z * 2.5, s * 3, (end - s) * 5);
      flying.raf = requestAnimationFrame(step);
    };
    flying.raf = requestAnimationFrame(step);
  }
  const label = () => { btn.textContent = on ? "Turn off the mosquito" : "Turn on the mosquito"; btn.hidden = still.matches; };
  btn.onclick = () => { on = !on; try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {} label(); if (on) plan(1e3); else { clearTimeout(timer); land(); } };
  addEventListener("keydown", e => { if (e.key == "Escape" && flying) { land(); plan(); } });
  still.addEventListener("change", () => { label(); land(); plan(); });
  label(); plan(now ? 1500 : undefined);
})();
