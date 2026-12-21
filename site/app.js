{
const $ = s => document.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const nf = n => n.toLocaleString("en-US"), rate = n => n >= 10 ? nf(Math.round(n)) : n.toFixed(1);
const day = (s, y) => new Date(s + (s.length < 8 ? "-01" : "") + "T12:00").toLocaleDateString("en-US", s.length < 8 ? {month: "long"} : {month: "short", day: "numeric", ...(y && {year: "numeric"})});
const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const CUTS = {all: [5, 15, 50, 150, 500], new: [5, 15, 50, 150, 500], wk: [1, 3, 10, 30, 100]}, SPAN = {new: 4, wk: 1}, COL = ["#fde3d8", "#f7bca9", "#ec8a74", "#d4544a", "#a3222f", "#5c0a1f"], ZERO = "#e4e6df";
const colour = r => r <= 0 ? ZERO : COL[d3.bisectRight(CUTS[mode], r)];
const KEY = "cr-chik-destinations";
let D, W, wi, mode = "all", places, pins = [], timer, example = false, undo, path, k = 1, px = 1, hover;

const at = i => D.weeks[i];
const back = (i, n = 4) => { const w = at(i).w - n; let j = i; while (j >= 0 && at(j).w > w) j--; return j; };   // the bulletin n weeks earlier
const span = () => SPAN[mode] || 4, gap = i => { const j = back(i, 1); return j < 0 ? 0 : at(i).w - at(j).w; };     // some weeks had no bulletin
const during = (i, m) => m == "wk" ? (gap(i) > 1 ? `in the ${gap(i)} weeks to ${day(at(i).end)}` : `in the week to ${day(at(i).end)}`) : `in the 4 weeks to ${day(at(i).end)}`;
const sumPop = cs => d3.sum(cs, c => D.cantons[c].pop);
// Figures for a canton in week i: its own count if published, else what is left of its region.
function fig(c, i, m = mode) {
  const w = at(i), r = D.cantons[c].r, own = w.cant[c];
  const b = m != "all" ? back(i, SPAN[m]) : -1, p = b >= 0 ? at(b) : null;
  const zero = !p && m != "all";
  const shared = m != "all" && p ? Object.keys(w.cant).filter(x => x in p.cant || p.complete) : Object.keys(w.cant);
  const prev = x => p ? p.cant[x] ?? 0 : 0;
  if (own != null && shared.includes(c) || w.complete) {
    const n = (own ?? 0) - prev(c); return {own: true, n, rate: Math.max(0, n) / D.cantons[c].pop * 1e5, zero};
  }
  const named = shared.filter(x => D.cantons[x].r == r), rest = D.regions[r].filter(x => !named.includes(x));
  const n = w.reg[r] - (p ? p.reg[r] : 0) - d3.sum(named, x => w.cant[x] - prev(x));
  return {own: false, n, rest, named, region: r, total: w.reg[r] - (p ? p.reg[r] : 0), rate: Math.max(0, n) / sumPop(rest) * 1e5};
}
const km = (a, b, c, d) => { const R = Math.PI / 180, x = (d - b) * R * Math.cos((a + c) / 2 * R), y = (c - a) * R; return 6371 * Math.hypot(x, y); };

// When did cases rise fastest? Uses consecutive published weeks only.
function peak(c, i) {
  let best = null;
  for (let j = 1; j <= i; j++) {
    const a = at(j - 1), b = at(j); if (b.w - a.w != 1 || D.year == 2026 && b.w == 29) continue;   // week 29: probable cases added to the count
    const reg = D.cantons[c].r, own = at(i).cant[c] != null;
    const x = own ? [a.cant[c], b.cant[c]] : [a.reg[reg], b.reg[reg]];
    if (x[0] == null || x[1] == null) continue;
    if (x[1] - x[0] > (best?.n ?? 0)) best = {n: x[1] - x[0], end: b.end};
  }
  return best;
}
function lastSeen(c, i) { for (let j = i - 1; j >= 0; j--) if (at(j).cant[c]) return {n: at(j).cant[c], end: at(j).end}; }

function near(lat, lon, c, i) {
  const w = at(i), L = [];
  for (const [x, n] of Object.entries(w.cant)) if (x != c && n) { const a = D.cantons[x].at; L.push({d: km(lat, lon, ...a), t: `${esc(D.cantons[x].n)} canton: ${nf(n)} cases`}); }
  for (const o of D.outbreaks) if ((o.date + "-01").slice(0, 10) <= w.end || o.date <= w.end) L.push({d: km(lat, lon, o.lat, o.lon), t: `Outbreak at ${esc(o.n)}, ${day(o.date)}`, o: true});
  return L.filter(x => x.d <= 60).sort((a, b) => a.d - b.d).slice(0, 4);
}
const signed = n => n > 0 ? `${nf(n)} new` : n < 0 ? `Revised down by ${nf(-n)}` : "No new cases";

function info(c, lat, lon) {
  const C = D.cantons[c], i = wi, w = at(i), a = fig(c, i, "all"), bm = mode == "wk" ? "wk" : "new", b = fig(c, i, bm), pk = peak(c, i), old = back(i, SPAN[bm]);
  let h = "";
  if (a.own) h += `<div><span class="big">${nf(a.n)}</span> ${a.n == 1 ? "case" : "cases"} in ${esc(C.n)} canton</div><p class="sub">${rate(a.rate)} per 100,000 people, Jan 1 to ${day(w.end)}</p>`;
  else {
    const top5 = Object.values(w.cant).length ? d3.min(Object.values(w.cant)) : null, ls = lastSeen(c, i);
    h += `<div><span class="big">${nf(a.n)}</span> ${a.n == 1 ? "case" : "cases"} across ${a.rest.length} cantons</div><p class="sub">${esc(C.n)} has no separate count. This is the ${esc(C.r)} region${a.named.length ? " outside " + a.named.map(x => esc(D.cantons[x].n)).join(", ") : ""}: ${rate(a.rate)} per 100,000, Jan 1 to ${day(w.end)}.</p>`;
    if (top5 && a.n > top5) h += `<p class="sub">${esc(C.n)} has at most ${nf(top5)}, or it would be on the Ministry’s top list.</p>`;
    if (ls) h += `<p class="sub">Last published for ${esc(C.n)}: ${nf(ls.n)} on ${day(ls.end)}.</p>`;
  }
  if (old >= 0) h += `<p><b>${signed(b.n)}</b> ${b.own ? "" : a.own ? `in the rest of ${esc(C.r)} ` : "in that area "}${during(i, bm)}</p>`;
  if (pk && pk.n > 2) h += `<p>Fastest rise${a.own ? "" : ` in ${esc(C.r)}`}: ${nf(pk.n)} in the week to ${day(pk.end)}</p>`;
  const N = near(lat, lon, c, i);
  h += N.length ? `<ul class="near"><li><b>Within 60 km</b></li>${N.map(x => `<li>${x.d < 1.5 ? "Here" : Math.round(x.d) + " km"}: ${x.t}</li>`).join("")}</ul>` : `<p class="sub">No other high-count canton or named outbreak within 60 km.</p>`;
  return h;
}

// ---- map
const svg = d3.select("#map"), root = svg.append("g"), gB = root.append("g"), gC = root.append("g"), gE = root.append("g"), gL = root.append("g"), gO = root.append("g"), gP = root.append("g");
const VW = 1000, VH = 950, cosl = Math.cos(9.7 * Math.PI / 180), S = VW / (3.62 * cosl);
const X = lon => (lon + 86.05) * cosl * S, Y = lat => (11.32 - lat) * S;
svg.attr("viewBox", `0 0 ${VW} ${VH}`);
svg.append("defs").append("pattern").attr("id", "hx").attr("width", 6).attr("height", 6).attr("patternUnits", "userSpaceOnUse").attr("patternTransform", "rotate(45)").append("rect").attr("width", 1.6).attr("height", 6).attr("fill", "#7a1024").attr("fill-opacity", .28);
const zoom = d3.zoom().scaleExtent([.7, 24]).translateExtent([[-700, -500], [VW + 700, VH + 500]]).on("zoom", e => {
  k = e.transform.k; root.attr("transform", e.transform); d3.select("#hx").attr("patternTransform", `rotate(45) scale(${1 / (k * px)})`); hideTip(); rescale();
});
svg.call(zoom);
$("#zin").onclick = () => svg.transition().duration(250).call(zoom.scaleBy, 1.7);
$("#zout").onclick = () => svg.transition().duration(250).call(zoom.scaleBy, 1 / 1.7);
$("#zfit").onclick = () => svg.transition().duration(400).call(zoom.transform, d3.zoomIdentity);
// At the zoom limits d3 lets the wheel through and the page would scroll instead
svg.node().addEventListener("wheel", e => e.preventDefault(), {passive: false});
// Reloading starts at the top rather than at the old scroll position
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
const goto = (lat, lon, z = 5) => svg.transition().duration(600).call(zoom.transform, d3.zoomIdentity.translate(VW / 2, VH / 2).scale(z).translate(-X(lon), -Y(lat)));
const fix = d => `translate(${d.x},${d.y}) scale(${1 / (k * px)})`;
function rescale() {
  for (const g of [gL, gO, gP]) g.selectAll(":scope>g").attr("transform", fix);
  // hide canton labels, then pin labels, that would collide; pins win
  const boxes = [];
  const hit = (x, y, w, h) => { const b = [x, y, x + w, y + h]; if (boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return true; boxes.push(b); };
  const f = k * px;
  gP.selectAll(":scope>g").each(function (d) { boxes.push([d.x * f - 11, d.y * f - 30, d.x * f + 11, d.y * f]); });
  gP.selectAll(":scope>g").each(function (d) {
    const t = this.querySelector("text"), w = d.n.length * 8; let placed = false;
    for (const [dx, dy, a] of [[14, -13, "start"], [-14, -13, "end"], [0, 16, "middle"]]) {
      const x = d.x * f + dx - (a == "end" ? w : a == "middle" ? w / 2 : 0);
      if (!hit(x, d.y * f + dy - 12, w, 16)) { t.setAttribute("x", dx); t.setAttribute("y", dy); t.setAttribute("text-anchor", a); placed = true; break; }
    }
    t.style.display = placed ? "" : "none";
  });
  gL.selectAll(":scope>g").style("display", function (d) { const w = d.s.length * 7.4; return hit(d.x * f - w / 2, d.y * f - 13, w, 17) ? "none" : null; });
}
function size() { const r = $("#map").getBoundingClientRect(); px = Math.min(r.width / VW, r.height / VH) || 1; d3.select("#hx").attr("patternTransform", `rotate(45) scale(${1 / (k * px)})`); rescale(); bars(); }

function paint() {
  const w = at(wi);
  const F = {}; for (const c in D.cantons) F[c] = fig(c, wi);
  gC.selectAll("path.c").attr("fill", d => colour(F[d.id].rate)).classed("on", d => d.id == hover);
  gC.selectAll("path.h").attr("fill", d => !F[d.id].own && F[d.id].n > 0 ? "url(#hx)" : "none");
  const L = Object.keys(w.cant).filter(c => F[c].own).map(c => { const [a, o] = D.cantons[c].at; return {x: X(o), y: Y(a), s: `${D.cantons[c].n} ${mode != "all" && F[c].n > 0 ? "+" : ""}${nf(F[c].n)}`, n: F[c].n}; }).sort((a, b) => b.n - a.n);
  gL.selectAll("g").data(L).join(e => { const g = e.append("g"); g.append("text").attr("class", "lab"); return g; }).select("text").text(d => d.s);
  gO.selectAll("g").data(D.outbreaks.filter(o => (o.date.length < 8 ? o.date + "-01" : o.date) <= w.end || o.date.slice(0, 10) <= w.end).map(o => ({...o, x: X(o.lon), y: Y(o.lat)})), d => d.n)
    .join(e => { const g = e.append("g").attr("class", "ob"); g.append("circle").attr("r", 13).style("fill", "transparent").style("stroke", "none"); g.append("circle").attr("r", 5.5); return g; })
    .on("pointermove", (e, d) => { e.stopPropagation(); tip(e, `<h3>${esc(d.n)}</h3><p>${esc(d.txt)}</p><p class="sub">Reported ${day(d.date, 1)}</p>`); }).on("pointerleave", hideTip);
  rescale();
  $("#when").textContent = (mode == "new" ? "4 weeks to " : mode == "wk" ? (gap(wi) > 1 ? `${gap(wi)} weeks to ` : "Week to ") : "Jan 1 to ") + day(w.end, 1) + (mode == "wk" ? `: ${nf(w.total - (wi ? at(wi - 1).total : 0))} new` : "");
  $("#keyt").textContent = mode == "new" ? "New cases per 100,000, last 4 weeks" : mode == "wk" ? "New cases per 100,000, one week" : "Cases per 100,000 people"; ramp();
  $("#thn").textContent = mode == "wk" ? "This week" : "Last 4 weeks"; $("#prev").disabled = !wi; $("#next").disabled = wi == D.weeks.length - 1;
  $("#week").value = wi; $("#week").setAttribute("aria-valuetext", `Week to ${day(w.end, 1)}, ${nf(w.total)} cases`);
  const o = back(wi, span());
  $("#tab tbody").innerHTML = Object.keys(D.regions).sort((a, b) => w.reg[b] - w.reg[a]).map(r => `<tr data-r="${esc(r)}" tabindex="0"><td>${esc(r)}</td><td>${nf(w.reg[r])}</td><td>${rate(w.reg[r] / sumPop(D.regions[r]) * 1e5)}</td><td>${o < 0 ? "" : (w.reg[r] - at(o).reg[r] > 0 ? "+" : "") + nf(w.reg[r] - at(o).reg[r])}</td></tr>`).join("") + `<tr><th>Total</th><th>${nf(w.total)}</th><th>${rate(w.total / sumPop(Object.keys(D.cantons)) * 1e5)}</th><th>${o < 0 ? "" : "+" + nf(w.total - at(o).total)}</th></tr>`;
  bars(); cards();
}
function bars() {
  if (!D) return;
  const el = $("#bars"), w = el.clientWidth, h = 84, W0 = at(0).w, W1 = at(D.weeks.length - 1).w, x = d3.scaleBand(d3.range(W0, W1 + 1), [0, w]).paddingInner(.18);
  const v = D.weeks.map((q, i) => ({i, w: q.w, n: q.total - (i ? at(i - 1).total : 0)})), y = d3.scaleLinear([0, d3.max(v, d => d.n)], [h - 20, 16]), s = d3.select(el).attr("viewBox", `0 0 ${w} ${h}`);
  s.selectAll("rect").data(v).join("rect").attr("x", d => x(d.w)).attr("width", x.bandwidth()).attr("y", d => Math.min(y(d.n), h - 21)).attr("height", d => Math.max(1, h - 20 - y(d.n)))
    .attr("fill", d => d.i > wi ? "#2b6f7c" : mode != "all" && at(d.i).w <= at(wi).w - span() && d.i != wi ? "#4b8b97" : "#ffb8a3").style("cursor", "pointer").on("click", (e, d) => { stop(); wi = d.i; paint(); })
    .on("pointermove", (e, d) => tip(e, `<h3>${nf(d.n)} new cases</h3><p class="sub">Reported in the week to ${day(at(d.i).end)}. ${nf(at(d.i).total)} so far this year.</p>`)).on("pointerleave", hideTip);
  const m = d3.range(1, 13).map(i => new Date(D.year, i - 1, 1)).map(d => ({d, w: W1 - (new Date(at(D.weeks.length - 1).end + "T12:00") - d) / 6048e5 + 1})).filter(q => q.w > W0 && q.w < W1);
  s.selectAll("text.m").data(m.filter((_, i) => w > 600 || i % 2)).join("text").attr("class", "m").attr("y", h - 4).attr("x", q => (q.w - W0) * x.step()).text(q => q.d.toLocaleDateString("en-US", {month: "short"}));
  s.selectAll("text.t").data([0]).join("text").attr("class", "t").attr("y", 13).attr("x", 0).text("New cases reported each week");
}

// ---- tooltip
function tip(e, html) {
  const t = $("#tip"); t.innerHTML = `<div class="card">${html}</div>`; t.hidden = false;
  const r = t.getBoundingClientRect(), x = e.clientX + 18 + r.width > innerWidth ? e.clientX - 18 - r.width : e.clientX + 18;
  t.style.left = Math.max(12, Math.min(x, innerWidth - r.width - 12)) + "px"; t.style.top = Math.max(8, Math.min(e.clientY - 20, innerHeight - r.height - 8)) + "px";
}
function hideTip() { $("#tip").hidden = true; if (hover) { hover = null; gC.selectAll("path.c").classed("on", false); } }

// ---- destinations
const PKEY = "cr-chik-profiles", qs = new URLSearchParams(location.search), pid = qs.get("p"), yr = /^20\d\d$/.test(qs.get("y")) ? qs.get("y") : "";
let prof = null, owned = [], saveT, busy = Promise.resolve();       // prof.key is set only in the creator's browser
try { owned = JSON.parse(localStorage.getItem(PKEY)) || []; } catch {}
const keepOwned = () => { try { localStorage.setItem(PKEY, JSON.stringify(owned)); return true; } catch { return false; } };
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(pins)); } catch {} };
const smsg = t => { $("#smsg").textContent = t; };
async function api(method, id, body, key) {
  const r = await fetch("api/profiles" + (id ? "/" + encodeURIComponent(id) : ""), {method, keepalive: method == "PUT", headers: {"Content-Type": "application/json", ...(key && {"X-Edit-Key": key})}, body: body && JSON.stringify(body)});
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(Error(j.error || "The server did not respond. Try again."), {status: r.status}); return j;
}
const bare = () => pins.map(({n, lat, lon, c}) => ({n, lat, lon, c}));
function push() {
  clearTimeout(saveT); saveT = null;
  const body = {name: prof.name, pins: bare()};
  busy = busy.then(() => api("PUT", prof.id, body, prof.key)).then(() => smsg("Changes saved to the shared profile."), e => smsg("Not saved: " + e.message));
  return busy;
}
const save = () => { if (!prof) return store(); if (prof.key) { smsg("Saving…"); clearTimeout(saveT); saveT = setTimeout(push, 500); } };
addEventListener("pagehide", () => { if (saveT) push(); });
function panel() {
  const mine = !!prof?.key, view = prof && !mine;
  $("#ttl").textContent = prof ? prof.name : "Your destinations"; $("#by").hidden = !prof;
  if (prof) $("#by").innerHTML = (mine ? "Your shared profile. Changes save automatically. " : "Shared profile, view only. ") + `<a href="./">Go to my own list</a>`;
  $("#find").hidden = view; $("#mk").hidden = !!prof; $("#own").hidden = !mine; $("#fork").hidden = !view;
  if (mine) $("#link").value = `${location.origin}${location.pathname}?p=${prof.id}`;
  const L = owned.filter(o => o.id != prof?.id);
  $("#mine").innerHTML = L.length ? `<b>Your saved profiles</b>` + L.map(o => `<a href="?p=${encodeURIComponent(o.id)}">${esc(o.name)}</a>`).join("") : "";
}
$("#mk").onsubmit = async e => {
  e.preventDefault(); const b = e.submitter || $("#mk button");
  if (!pins.length) return smsg("Add a destination first.");
  b.disabled = true; smsg("Saving…");
  try {
    const r = await api("POST", null, {name: $("#pname").value, pins: bare()});
    prof = r; owned.push(r); const kept = keepOwned(); example = false; history.replaceState(null, "", "?p=" + r.id); $("#pname").value = ""; say(""); panel();
    smsg(kept ? "Saved. Copy the link to share it." : "Saved, but this browser blocks storage, so you can only edit it until you close this page.");
  } catch (x) { smsg("Not saved: " + x.message); }
  b.disabled = false;
};
$("#copy").onclick = async () => { try { await navigator.clipboard.writeText($("#link").value); smsg("Link copied."); } catch { $("#link").select(); smsg(document.execCommand("copy") ? "Link copied." : "Press Ctrl+C or Cmd+C to copy the selected link."); } };
$("#ren").onclick = () => {
  const h = $("#ttl"); if (h.querySelector("input")) return;
  h.innerHTML = `<input id="rn" maxlength="60" aria-label="Profile name">`; const i = $("#rn"); i.value = prof.name; i.focus(); i.select();
  let done; const end = ok => { if (done) return; done = true; const v = i.value.trim(); if (ok && v && v != prof.name) { prof.name = v; const o = owned.find(q => q.id == prof.id); if (o) o.name = v; keepOwned(); push(); } panel(); };
  i.onkeydown = e => { if (e.key == "Enter") end(true); if (e.key == "Escape") end(false); }; i.onblur = () => end(true);
};
let sure; $("#del").onclick = async e => {
  const b = e.target; if (!sure) { b.textContent = "Delete for everyone? Click again"; sure = setTimeout(() => { sure = null; b.textContent = "Delete profile"; }, 5000); return; }
  clearTimeout(sure); sure = null; b.textContent = "Delete profile"; clearTimeout(saveT); saveT = null;
  try { await busy; await api("DELETE", prof.id, null, prof.key); } catch (x) { if (x.status != 404) return smsg("Not deleted: " + x.message); }
  owned = owned.filter(o => o.id != prof.id); keepOwned(); location.href = location.pathname;
};
$("#fork").onclick = () => {
  let own = []; try { own = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}
  const add = pins.filter(p => !own.some(q => q.n == p.n && q.lat == p.lat)); pins = [...own, ...add]; prof = null; store(); history.replaceState(null, "", location.pathname);
  panel(); drawPins(); cards(); smsg(`${add.length} added to your destinations.`);
};
const say = (t, b) => { $("#note").textContent = t; if (b) { const x = document.createElement("button"); x.id = "act"; x.textContent = b[0]; x.onclick = b[1]; $("#note").append(" ", x); } };
function drawPins() {
  gP.selectAll("g").data(pins.map(p => ({...p, x: X(p.lon), y: Y(p.lat)})), d => d.n + d.lat).join(e => { const g = e.append("g").attr("class", "pin"); g.append("path").attr("d", "M0 0C-3-7-10-11-10-19a10 10 0 0 1 20 0C10-11 3-7 0 0z"); g.append("circle").attr("cy", -19).attr("r", 3.5).attr("fill", "#2b2100"); g.append("text"); return g; })
    .on("pointermove", (e, d) => { e.stopPropagation(); tip(e, `<h3>${esc(d.n)}</h3>` + info(d.c, d.lat, d.lon)); }).on("pointerleave", hideTip).select("text").text(d => d.n);
  rescale();
}
function cards() {
  $("#pins").innerHTML = pins.map((p, i) => `<li><h3 data-go="${i}">${esc(p.n)}</h3>${prof && !prof.key ? "" : `<button data-rm="${i}" aria-label="Remove ${esc(p.n)}">Remove</button>`}<div class="card">${info(p.c, p.lat, p.lon)}</div></li>`).join("");
}
function add(p) {
  if (example) { pins = []; example = false; }
  if (pins.some(q => q.n == p[0] && q.lat == p[1])) { say(`${p[0]} is already on your list.`); return goto(p[1], p[2]); }
  pins.push({n: p[0], lat: p[1], lon: p[2], c: p[3]}); save(); drawPins(); cards(); goto(p[1], p[2], 3); say(`${p[0]} pinned.`);
}
$("#pins").onclick = e => {
  const g = e.target.dataset;
  if (g.go) { const p = pins[g.go]; goto(p.lat, p.lon); }
  if (g.rm) { const i = +g.rm, [p] = pins.splice(i, 1); example = false; save(); drawPins(); cards(); say(`${p.n} removed.`, ["Undo", () => { pins.splice(i, 0, p); save(); drawPins(); cards(); say(""); }]); }
};
let found = [], sel = 0;
function search() {
  const q = fold($("#q").value), H = $("#hits");
  const open = q.length > 1; H.hidden = !open; $("#q").setAttribute("aria-expanded", open); if (!open) { found = []; return; }
  found = places.map(p => { const i = p.f.indexOf(q); return i < 0 ? null : {p, s: p[4] * 3 + (p.f == q ? 40 : i == 0 ? 20 : /[ (]/.test(p.f[i - 1]) ? 10 : 0) - p.f.length / 10}; }).filter(Boolean).sort((a, b) => b.s - a.s).slice(0, 8).map(x => x.p);
  sel = 0; H.innerHTML = found.length ? found.map((p, i) => { const C = D.cantons[p[3]]; return `<li role="option" id="o${i}" data-i="${i}" aria-selected="${!i}">${esc(p[0])}<small>${esc(C.n == C.p ? C.p : C.n + ", " + C.p)}</small></li>`; }).join("") : `<li class="none">No match in Costa Rica. Try the nearest town.</li>`;
  $("#q").setAttribute("aria-activedescendant", found.length ? "o0" : "");
}
const pick = i => { if (!found[i]) return; add(found[i]); $("#q").value = ""; search(); };
$("#q").oninput = search;
$("#q").onkeydown = e => {
  if (e.key == "Enter") { e.preventDefault(); pick(sel); } else if (e.key == "Escape") { $("#q").value = ""; search(); }
  else if (/^Arrow(Up|Down)$/.test(e.key) && found.length) { e.preventDefault(); sel = (sel + (e.key == "ArrowDown" ? 1 : -1) + found.length) % found.length; document.querySelectorAll("#hits li").forEach((l, i) => l.setAttribute("aria-selected", i == sel)); $("#q").setAttribute("aria-activedescendant", "o" + sel); $("#o" + sel).scrollIntoView({block: "nearest"}); }
};
$("#hits").onpointerdown = e => { e.preventDefault(); const l = e.target.closest("[data-i]"); if (l) pick(+l.dataset.i); };
$("#q").onblur = () => { $("#hits").hidden = true; }; $("#q").onfocus = search;

// ---- timeline
function stop() { clearInterval(timer); timer = null; $("#play").textContent = "Play"; }
$("#play").onclick = () => { if (timer) return stop(); if (wi == D.weeks.length - 1) wi = 0; $("#play").textContent = "Pause"; paint(); timer = setInterval(() => { if (wi >= D.weeks.length - 1) return stop(); wi++; paint(); }, 450); };
$("#week").oninput = e => { stop(); wi = +e.target.value; paint(); };
const setMode = m => { mode = m; $("#mall").setAttribute("aria-pressed", m == "all"); $("#mnew").setAttribute("aria-pressed", m == "new"); $("#mwk").setAttribute("aria-pressed", m == "wk"); paint(); };
$("#mall").onclick = () => setMode("all"); $("#mnew").onclick = () => setMode("new"); $("#mwk").onclick = () => setMode("wk");
const step = n => { stop(); wi = Math.max(0, Math.min(D.weeks.length - 1, wi + n)); paint(); };
$("#prev").onclick = () => step(-1); $("#next").onclick = () => step(1);

function ramp() { $("#ramp").innerHTML = [ZERO, ...COL].map((c, i) => `<span><i style="background:${c}"></i><em>${i ? [">0", ...CUTS[mode].map(x => x + "+")][i - 1] : "0"}</em></span>`).join(""); }
ramp();
const J = u => fetch(u).then(r => { if (!r.ok) throw Error(u + " " + r.status); return r.json(); });
Promise.all([yr ? `data-${yr}.json` : "data.json", "cr.topo.json", "neighbours.json", "places.json"].map(J)).then(async ([d, topo, nb, pl]) => {
  D = d; wi = D.weeks.length - 1; places = pl.map(p => Object.assign(p, {f: fold(p[0])}));
  path = d3.geoPath(d3.geoTransform({point(x, y) { this.stream.point(X(x), Y(y)); }}));
  const o = topo.objects.cantons, fs = topojson.feature(topo, o).features.map(f => ({...f, id: f.properties.id})), reg = g => D.cantons[g.properties.id].r;
  const shapes = nb.type == "FeatureCollection" ? nb.features : nb.geometries.map(g => ({type: "Feature", geometry: g}));
  gB.selectAll("path").data(shapes).join("path").attr("class", "nb").attr("d", path);
  gB.selectAll("text").data([["Nicaragua", 11.2, -84.75], ["Panama", 8.75, -82.62]]).join("text").attr("x", q => X(q[2])).attr("y", q => Y(q[1])).attr("fill", "#b9d8dc").attr("font-size", 20).text(q => q[0]);
  gC.selectAll("path.c").data(fs).join("path").attr("class", "c").attr("d", path)
    .on("pointermove", (e, f) => { if (e.buttons) return; const m = d3.pointer(e, root.node()), lon = m[0] / (cosl * S) - 86.05, lat = 11.32 - m[1] / S; if (hover != f.id) { hover = f.id; gC.selectAll("path.c").classed("on", q => q.id == hover); } tip(e, `<h3>${esc(D.cantons[f.id].n)}</h3>` + info(f.id, lat, lon)); })
    .on("pointerleave", e => { if (e.pointerType == "mouse") hideTip(); });
  gC.selectAll("path.h").data(fs).join("path").attr("class", "h").attr("d", path);
  gE.append("path").attr("class", "edge").attr("d", path(topojson.mesh(topo, o, (a, b) => a !== b && reg(a) != reg(b))));
  // outline a region while its table row is hovered, focused or tapped
  const ring = {}, hc = gE.append("path").attr("class", "hi hi0"), hl = gE.append("path").attr("class", "hi");
  const outline = r => { if (r && !ring[r]) ring[r] = path(topojson.mesh(topo, o, (a, b) => a === b ? reg(a) == r : (reg(a) == r) != (reg(b) == r))); hc.attr("d", r ? ring[r] : null); hl.attr("d", r ? ring[r] : null); };
  const show = r => { $("#pr").hidden = !r; $("#pd").hidden = r; $("#vr").setAttribute("aria-pressed", r); $("#vd").setAttribute("aria-pressed", !r); outline(); };
  $("#vr").onclick = () => show(true); $("#vd").onclick = () => show(false);
  const tb = $("#tab tbody"), row = e => e.target.closest("tr")?.dataset.r;
  tb.addEventListener("pointerover", e => outline(row(e))); tb.addEventListener("focusin", e => outline(row(e)));
  tb.addEventListener("pointerleave", e => { if (e.pointerType == "mouse") outline(tb.querySelector("tr:focus-visible")?.dataset.r); }); tb.addEventListener("focusout", () => outline());
  tb.addEventListener("click", e => { if (row(e) && $("#stage").getBoundingClientRect().bottom < 200) $("#stage").scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"}); });   // phones: the map is above the table
  const L = at(wi), p4 = back(wi), top = Object.entries(L.cant).sort((a, b) => b[1] - a[1])[0];
  const lead = Object.keys(L.reg).sort((a, b) => L.reg[b] - L.reg[a])[0], done = D.year < Math.max(...D.years);
  $("#lede").textContent = `${nf(L.total)} ${L.total == 1 ? "case" : "cases"} reported by ${day(L.end, 1)}${p4 >= 0 ? `, ${nf(L.total - at(p4).total)} of them in the ${done ? "final" : "last"} 4 weeks` : ""}.` + (L.total ? ` ${Math.round(L.reg[lead] / L.total * 100)}% are in ${lead == "Chorotega" ? "the northwest (Chorotega region)" : `the ${lead} region`}${top ? `; ${D.cantons[top[0]].n} canton has the most, ${nf(top[1])}` : ""}.` : "");
  $("#h1").textContent = `Chikungunya in Costa Rica, ${D.year}`; document.title = `Costa Rica chikungunya map ${D.year}`; $("#n26").hidden = D.year != 2026;
  if (D.years.length > 1) { $("#years").hidden = false; $("#years").innerHTML = D.years.map(y => { const u = new URLSearchParams(qs); u.set("y", y); return `<a href="?${esc(u)}"${y == D.year ? ' aria-current="page"' : ""}>${y}</a>`; }).join(""); }
  if (!yr || D.latest) J("status.json").then(s => {
    const age = Math.floor((Date.now() - new Date(L.end + "T12:00")) / 864e5), unread = Object.keys(s.problems || {}).some(k => k.startsWith("bulletin ") || k.startsWith("drop "));
    const lost = s.reached && (Date.now() - new Date(s.reached + "T12:00")) / 864e5 > 4;
    const t = unread ? "The Ministry has published a newer bulletin that this map could not read." : age > 28 ? "No newer bulletin has been found." : lost ? `The Ministry’s site has not been reachable since ${day(s.reached)}.` : "";
    $("#stale").hidden = !t; if (t) { $("#stale").textContent = `These figures may be out of date. ${t} The data shown ends ${day(L.end, 1)}. `; const a = document.createElement("a"); a.href = D.index; a.textContent = "See the Ministry’s bulletins"; a.style.color = "inherit"; $("#stale").append(a); }
    if (s.reached) $("#chk").textContent = ` Last checked for a new bulletin ${day(s.reached, 1)}.`;
  }).catch(() => {});
  const s = $("#src"); s.innerHTML = `Data: <a href="${esc(L.src)}">Ministry of Health bulletin, ${day(L.end)} cutoff</a> and <a href="${esc(D.index)}">all ${D.year} bulletins</a>.${D.outbreaks.length ? ` Outbreaks: ${D.outbreaks.map(q => `<a href="${esc(q.url)}">${esc(q.n)}</a>`).join("; ")}.` : ""} Boundaries: INEC via OCHA. Populations: INEC 2026 projections. Place names: GeoNames. <span id="chk"></span>`;
  $("#week").max = wi; $("#week").min = 0;
  if (pid) try {
    const r = await api("GET", pid); prof = {id: r.id, name: r.name, key: owned.find(o => o.id == r.id)?.key}; pins = r.pins.filter(p => D.cantons[p.c]);
  } catch (e) { smsg(e.status == 404 ? "That shared profile no longer exists. Showing your own list." : "The shared profile could not be loaded: " + e.message); }
  let saved = null; if (!prof) try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (prof) say(pins.length ? "" : "This profile has no destinations yet.");
  else if (Array.isArray(saved)) pins = saved.filter(p => D.cantons[p.c]);
  else { example = true; pins = ["Tamarindo", "La Fortuna", "Manuel Antonio"].map(n => places.find(p => p[0] == n)).map(p => ({n: p[0], lat: p[1], lon: p[2], c: p[3]})); say("Three examples to start. Adding your first place replaces them."); }
  panel(); drawPins(); size(); paint(); new ResizeObserver(size).observe($("#stage"));
}).catch(e => { $("#lede").textContent = "The map data could not be loaded. Reload to try again."; console.error(e); });
}
