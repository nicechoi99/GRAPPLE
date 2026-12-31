"use strict";      // out.js 를 먼저 부른다
// 화면의 상태는 누른 차례 (acts) 하나로 정해진다. 되돌리기 = 앞쪽 차례만 다시 밟기
const $ = (q) => document.querySelector(q);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let en = !/^ko/i.test(navigator.language);                  // 한국어 브라우저가 아니면 영어로 연다
try { const l = localStorage.getItem("lang"); if (l) en = l === "en"; } catch { /* 저장이 막힌 창 */ }
const T = (k, e) => en ? e : k;
const lab = (n) => (n.type === "ModelEquation" ? (en && n.label_en || n.label).split(" = ").slice(0, 2).join(" = ") : (en && n.label_en) || n.label.replace("글리콜리시스", "글리콜분해").replace("둘째로 되돌리는", "둘째").replace("되돌리는 ", "재순환 ")).replace(/\d+\.\d{2,}(?= %)/g, (x) => +(+x).toFixed(1));
const { FACET, facetName, KEY, UNIT, pc, SRC } = D;      // 자료마다 다른 것은 plastic.js, co2.js 에 있다
// 한국어 화면에서는 이름 옆에 영어 이름을 같이 적는다
const other = ([k, e]) => { const x = e.replace(/ \((.+)\)$/, (m) => k.includes(m.trim()) ? "" : m); return en || x === k ? "" : x[0].toUpperCase() + x.slice(1); };
const bi = (v) => esc(v[+en]) + (other(v) ? `<small class="en" lang="en">${esc(other(v))}</small>` : "");
// 공정 규모: 원료나 제품의 양과 1년 운전 시간. 모델의 흐름, 열, 동력은 투입량에 비례하므로 (selftest scale) 기준 투입량으로 푼 답을 늘리거나 줄인다
const PER = { "kt/yr": 1e6, "t/yr": 1e3 }, kgh = (c) => c.u === "kg/h" ? c.v : c.v * PER[c.u] / c.h, yearly = (x) => { const q = x * S.scale.h / 1e6; return q >= 1 ? num(q) + " kt/yr" : num(q * 1e3) + " t/yr"; };
const sized = (o, k) => ({ ...Object.fromEntries(Object.entries(o).map(([n, v]) => [n, typeof v === "number" && /(_kW|^mass_in|^mass_out)$/.test(n) ? v * k : v])), streams: Object.fromEntries(Object.entries(o.streams).map(([n, s]) => [n, Object.fromEntries(Object.entries(s).map(([c, v]) => [c, c === "T_C" || c === "P_bar" ? v : v * k]))])) });
const scaleText = (c) => `${num(c.v)} ${c.u} ${c.b === "feed" ? T("투입", "feed") : T("생산", "product")}`;
function scaleForm() {
  const c = S.scale, o = (n, L) => `<select id="${n}" aria-label="${n === "sc_u" ? T("단위", "Unit") : T("무엇의 양인지", "Quantity")}">${L.map(([v, t]) => `<option value="${v}" ${v === c[n[3]] ? "selected" : ""}>${t}</option>`).join("")}</select>`;
  return `<form class="scale" data-scale><div><input id="sc_v" type="number" step="any" min="0.000001" required value="${+c.v.toPrecision(6)}" aria-label="${T("공정 규모", "Plant scale")}">${o("sc_u", [["kt/yr", "kt/yr"], ["t/yr", "t/yr"], ["kg/h", "kg/h"]])}${o("sc_b", [["feed", T("원료 투입", "of feed")], ["product", T("제품 생산", "of product")]])}</div><div><label for="sc_h">${T("1년 운전 시간", "Operating hours per year")}</label><input id="sc_h" type="number" min="1" max="8784" required value="${c.h}"><button type="submit">${T("적용", "Apply")}</button></div><p>${T("흐름, 열, 동력이 규모에 비례합니다. 이 모델에서 수율과 전환율은 규모에 따라 달라지지 않습니다.", "Flows, heat and power scale in proportion. Yield and conversion do not depend on scale in this model.")}</p></form>`;
}
const readScale = () => ({ v: parseFloat($("#sc_v").value), u: $("#sc_u").value, b: $("#sc_b").value, h: parseFloat($("#sc_h").value) });
const same = (a, b) => a === b || typeof a === "object" && JSON.stringify(a) === JSON.stringify(b);
const src = (n) => en ? SRC[n.source] || D.srcEn(n.source) : n.source;
const TYPE = () => ({ Process: T("공정", "Process"), UnitOperation: T("장치", "Unit"), Stream: T("흐름", "Stream"), Parameter: T("값", "Value"), Evidence: T("근거", "Evidence"), ModelEquation: T("식", "Equation"), Decision: T("결정", "Decision"), Assumption: T("출처 없는 가정", "Unsourced"), refused: T("거부한 값", "Refused") });
const PRED = { hasUnit: "has unit", hasInput: "input", hasOutput: "output", hasEquation: "equation", usesValue: "uses", hasSource: "source", hasCandidate: "value printed in", derivedFrom: "derived from", decidedBy: "decided by", refusedBy: "refused by", gives: "gives", dependsOn: "depends on" };
// 값마다 근거의 수준. 모델 입력을 고를 때와 띠 그림에 같이 쓴다
const LEVEL = () => ({ paper: T("논문값", "from papers"), calc: T("계산이나 표", "calculated or tabulated"), basis: T("고르는 값", "your choice"), guess: T("출처 없는 가정", "unsourced assumption"), mine: T("내가 넣음", "entered by you"), none: T("비어 있음", "empty") });
function level(x) {
  const v = S.vals[x.key];
  if (v === undefined) return "none";
  if (x.key === D.basis) return "basis";
  if (S.picked[x.key]) return "paper";
  if (x.value === null || !same(v, x.value)) return "mine";
  return x.grade || (x.key === D.basis ? "basis" : x.status === "assumed" ? "guess" : x.options.length || x.key === "T_C" ? "paper" : "calc");
}
const num = (x) => Math.abs(x) >= 1000 ? Math.round(x).toLocaleString("en-US") : String(+Number(x).toPrecision(3));
// 용매 1 kg 을 날리는 열 (J/kg). 원가 계산과 같은 용매별 값. 용해 경로에는 둘이 있는데 모델에 흐르는 것은 톨루엔이다 (침전제 메탄올은 넣지 않았다)
const latentOf = () => { const L = S.B.nodes.filter((x) => /\/latent-[^/]+$/.test(x.id)); return (S.B.flags.aqueous ? S.N.get("common/dhv_w") : L.find((x) => x.id.endsWith("-toluene")) || L[0] || S.N.get("common/q_sol"))?.value; };
const show = (k, x) => x === null || x === undefined ? "" : typeof x === "object" ? D.object(x) : pc(k) ? +(x * 100).toFixed(1) + " %" : num(x) + " " + UNIT[k];
const val = (n) => n.key && UNIT[n.key] !== undefined | pc(n.key) ? show(n.key, n.value) : typeof n.value === "number" ? (n.type === "Evidence" && n.value <= 1.0001 ? +(n.value * 100).toFixed(1) + " %" : num(n.value) + (n.unit ? " " + n.unit : "")) : "";
const doi = (d) => /^10\.\d{4,9}\/\S+$/.test(d || "") ? `<a href="https://doi.org/${esc(encodeURI(d))}" target="_blank" rel="noopener noreferrer">${esc(d)}</a>` : "";

let R = [], acts = [], S, view = "net", ltab = "rows", sel = null, open = null, playing = 0, job = 0, more = false, big = false;
const cache = new Map();
// 웹 열람판, 설치판, 저자 PC 가 같은 화면을 쓴다. 이 컴퓨터의 서버가 있으면 풀이를 맡기고, 없으면 미리 푼 답을 보인다
let HOST = {};
// 이 컴퓨터에서만 나오는 더한 화면. panels/<key>.js 가 하나씩 넣는다: { key, group: [ko, en], name: [ko, en], icon: [채움, 선], wide, on(), html(), after(el) }. 규칙은 panels/README.md
const PANELS = [], panel = (k) => PANELS.find((p) => p.key === k), shown = () => PANELS.filter((p) => p.on?.() ?? true), PAGES = () => ["home", ...VALUE.pages, ...PANELS.map((p) => p.key)];
const load = (src) => new Promise((ok) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => { console.error("panel not loaded: " + src); ok(); }; document.head.append(s); });
const css = (href) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = href; document.head.append(l); };
function drawPanel(p) { const el = $("#" + p.key), top = el.scrollTop; try { el.innerHTML = `<div class="sheet">${p.html()}</div>`; p.after?.(el); } catch (e) { console.error(e); el.innerHTML = `<div class="sheet"><p class="flagline">${T("이 화면을 그리지 못했습니다.", "This page could not be drawn.")} ${esc(e.message)}</p></div>`; } el.scrollTop = top; }
const slug = (r) => r.replaceAll("|", "_");
const toTop = () => { if (matchMedia("(max-width:700px)").matches) scrollTo(0, 0); };      // 휴대폰에서는 한 줄로 쌓이므로 결과부터 보인다
async function get(path, text) { const r = await fetch(path); if (!r.ok) throw new Error(path + " " + r.status); return text ? r.text() : r.json(); }
async function post(path, body) { const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), d = await r.json(); if (!r.ok) throw new Error(d.error); return d; }
async function stored(s) {
  const k = D.storedKey(s);
  if (k === null) return { status: "web" };
  const all = await get(`${D.data}solved/${slug(s.B.route)}.json`);
  return all[k] ? { ...all[k], stored: true } : { status: "web" };
}
const fresh = () => ({ facet: {}, B: null, N: null, have: new Set(), seen: new Set(), groups: [], vals: {}, picked: {}, out: null, scale: { v: D.scale, u: "kt/yr", b: "feed", h: 8000 } });
const left = (f) => R.filter((r) => Object.entries(f).every(([k, v]) => r[k][0] === v));

// ---------------------------------------------------------------- 누름 하나를 상태에 더한다
async function apply(s, a) {
  const g = { title: "", rows: [] }, add = (x, p, o, sid, oid) => g.rows.push({ s: x, p, o, sid, oid });
  const me = [T("내 공정", "My process")];
  if (a.facet) {
    s.facet[a.facet] = a.value;
    const c = left(s.facet), r0 = c[0], name = r0[a.facet][+en];
    g.title = `${facetName(a.facet)}: ${name}`;
    add(me[0], facetName(a.facet), name);
    c.forEach((r) => add(name, T("이어진 경로", "linked route"), FACET.map((f) => r[f][+en]).join(", ")));
    s.groups.push(g);
    if (c.length === 1) {
      FACET.forEach((f) => { s.facet[f] = r0[f][0]; });
      if (!cache.has(r0.id)) cache.set(r0.id, await get(`${D.data}${slug(r0.id)}.json`));
      s.B = cache.get(r0.id); s.N = new Map(s.B.nodes.map((n) => [n.id, n]));
      const h = { title: T("하나로 정해짐: ", "Route found: ") + lab(s.N.get(s.B.process)), rows: [] };
      grow(s, h, [s.B.process]);
      s.groups.push(h);
      const k = { title: T("모델에 넣은 그래프 기준값", "Graph defaults put into the model"), rows: [] };
      s.B.slots.filter((x) => x.value !== null).forEach((x) => { s.vals[x.key] = x.value; if (x.key === D.basis) feed(s); k.rows.push({ s: T("내 모델", "My model"), p: KEY(x.key), o: show(x.key, s.vals[x.key]), oid: x.node }); if (x.node) grow(s, k, [x.node]); });
      s.groups.push(k);
      if (s.B.cases) take(s, k, s.B.cases.find((c) => c.id === s.B.default_case));
    }
    return;
  }
  if (a.scale) {
    s.scale = a.scale; g.title = `${T("공정 규모", "Plant scale")}: ${scaleText(a.scale)}`;
    add(T("내 모델", "My model"), T("공정 규모", "Plant scale"), scaleText(a.scale)); add(T("내 모델", "My model"), T("1년 운전 시간", "Operating hours"), num(a.scale.h) + " h/yr");
    if (s.B) feed(s);
  }
  if (a.node) { g.title = `${TYPE()[s.N.get(a.node).type]}: ${lab(s.N.get(a.node))}`; grow(s, g, [a.node]); }
  if (a.all) { g.title = T("모두 펼치기", "Expand everything"); grow(s, g, s.B.nodes.map((n) => n.id)); }
  if (a.case) { const c = s.B.cases.find((x) => x.id === a.case); g.title = `${T("논문 사례", "Paper case")}: ${lab(c)}`; take(s, g, c); }
  if (a.key) {
    const x = s.B.slots.find((q) => q.key === a.key);
    s.vals[a.key] = a.value; delete s.picked[a.key];
    if (a.from) s.picked[a.key] = a.from;
    g.title = `${KEY(a.key)}: ${show(a.key, a.value)}`;
    add(T("내 모델", "My model"), KEY(a.key), show(a.key, a.value), null, a.from || x.node);
    if (a.typed) add(show(a.key, a.value), T("출처", "source"), T("내가 넣은 값", "entered by me"));
    if (x.node) grow(s, g, [x.node]);
    if (a.from) grow(s, g, [a.from]);
  }
  s.groups.push(g);
}
// 제품 기준이면 푼 답이 있어야 투입량을 안다. 그때까지는 그래프의 기준 투입량
const base0 = (s) => s.B.slots.find((x) => x.key === D.basis).value;
function feed(s) { s.vals[D.basis] = s.scale.b === "feed" ? kgh(s.scale) : base0(s); }
// 논문 사례 하나가 여러 값을 함께 정한다
function take(s, g, c) {
  s.case = c.id;
  Object.entries(c.inputs).forEach(([k, v]) => { s.vals[k] = v; s.picked[k] = c.node; g.rows.push({ s: T("내 모델", "My model"), p: KEY(k), o: show(k, v), oid: c.node }); });
  grow(s, g, [c.node]);
}
// 점을 펼친다: 이웃을 데려오고, 데려온 점들 사이의 튜플과 값, DOI 를 모두 적는다
function grow(s, g, ids) {
  const put = (id) => {
    if (s.have.has(id)) return;
    s.have.add(id);
    const n = s.N.get(id), v = val(n);
    if (v && !lab(n).includes(v)) g.rows.push({ s: lab(n), p: T("값", "value"), o: v, sid: id });
    if (n.doi && lab(n) !== n.doi) g.rows.push({ s: lab(n), p: "DOI", o: n.doi, sid: id, doi: n.doi });
  };
  const want = new Set(ids);
  ids.forEach(put);
  s.B.edges.forEach((e) => { if (want.has(e.s) || want.has(e.o)) { put(e.s); put(e.o); } });
  s.B.edges.forEach((e, i) => { if (!s.seen.has(i) && s.have.has(e.s) && s.have.has(e.o)) { s.seen.add(i); g.rows.push({ s: lab(s.N.get(e.s)), p: en ? PRED[e.p] || e.p : s.B.predicates[e.p].label, o: lab(s.N.get(e.o)), sid: e.s, oid: e.o }); } });
}
const ready = () => S.B && S.B.slots.every((x) => S.vals[x.key] !== undefined);
let queue = Promise.resolve();
const act = (a) => (queue = queue.then(async () => {
  if (a.scale && acts.at(-1)?.scale) { acts.pop(); S.groups.pop(); }              // 규모를 잇달아 고치면 마지막 것만 남긴다
  try { await apply(S, a); acts.push(a); } catch (e) { fail(e); return; }
  if (!a.node) sel = null; else sel = a.node;
  if (!a.node && !a.all) S.out = null;
  draw(true);
  if (ready() && !S.out) solve();
}));
async function back(n) {
  playing = 0; job++;
  const s = fresh();
  for (const a of acts.slice(0, n)) await apply(s, a);
  acts = acts.slice(0, n); S = s; sel = open = null; if (!S.B && ["flow", "model"].includes(view)) view = "home";
  draw();
  if (ready()) solve();
}
function fail(e) { S.out = { status: "error", termination: e.message }; bar(); }
let solved = {};                                                               // 마지막으로 푼 답. 규모만 바꾸면 다시 풀지 않는다
async function solve() {
  const me = ++job, s = S;
  s.out = { status: "run" }; bar();
  let o;                                                                     // 미리 푼 답이 있으면 기다리지 않는다
  const at = { ...s, vals: { ...s.vals, [D.basis]: base0(s) } }, key = s.B.route + JSON.stringify(at.vals);
  try { o = solved.key === key ? solved.o : await stored(at).catch(() => ({ status: "web" })); if (o.status === "web" && HOST.solver) o = await post(D.api, input(s.B, at.vals)); } catch (e) { o = { status: "error", termination: e.message }; }
  if (me !== job || s !== S) return;
  if (o.status === "ok") {
    if (view === "net") toTop();
    solved = { key, o };
    const k = kgh(s.scale) / (s.scale.b === "feed" ? base0(s) : o.streams.product.total), w = base0(s) * k, [lo, hi] = s.B.slots.find((x) => x.key === D.basis).limit;
    if (w >= lo && w <= hi) { s.vals[D.basis] = w; o = sized(o, k); } else o = { status: "error", termination: T(`투입량이 ${num(w)} kg/h 가 됩니다. ${num(lo)} 에서 ${num(hi)} kg/h 사이여야 합니다`, `the feed would be ${num(w)} kg/h; it must lie between ${num(lo)} and ${num(hi)} kg/h`) };
  }
  s.out = o;
  if (o.status !== "ok" && view === "model") view = "flow";
  draw();
}

// ---------------------------------------------------------------- 그리기
function draw(added) {
  const f = document.activeElement, d = f?.dataset || {}, mark = f?.id === "own" ? `[data-slot="${f.form.dataset.own}"]` : f?.id && f.tagName !== "BODY" ? "#" + f.id : ["slot", "view", "ltab", "back", "node", "id", "key", "facet", "out"].filter((k) => d[k]).slice(0, 1).map((k) => `[data-${k}="${CSS.escape(d[k])}"]${d.value ? `[data-value="${CSS.escape(d.value)}"]` : ""}`)[0];
  paint(added);
  if (mark && !document.contains(f)) (document.querySelector(mark) || $("#pick button:not(:disabled)"))?.focus({ preventScroll: true });
}
function paint(added) {
  document.documentElement.lang = en ? "en" : "ko";
  document.title = D.title(); $("#name").innerHTML = `<a href="${typeof COVER === "undefined" ? "./" : "#"}" title="${T("홈으로", "Home")}">${esc(D.title())}</a>`;
  $("#trail").innerHTML = S.groups.length ? acts.map((a, i) => `<li><button type="button" data-back="${i + 1}" title="${T("여기까지 되돌리기", "Go back to here")}">${esc(chip(a))}</button></li>`).join("") : "";
  $("#trail").scrollLeft = 1e6;
  $("#tools").innerHTML = `<div class="apps">${D.apps.map(([h, k, e]) => h ? `<a href="${h}">${T(k, e)}</a>` : `<b aria-current="page">${T(k, e)}</b>`).join("")}</div><button type="button" id="play">${playing ? T("멈추기", "Stop") : T("시연 재생", "Play demo")}</button><button type="button" id="reset" ${acts.length ? "" : "disabled"}>${T("처음부터", "Start over")}</button><button type="button" id="lang">${T("English", "한국어")}</button>${HOST.app ? `<button type="button" id="quit">${T("끄기", "Quit")}</button>` : ""}`;
  pick(); tabs(); bar(); stage(); ledger(added); VALUE.status(); VALUE.sync(); if (typeof COVER !== "undefined") COVER.draw();
}
function chip(a) {
  if (a.facet) return R.find((r) => r[a.facet][0] === a.value)[a.facet][+en];
  if (a.node) return lab(S.N.get(a.node));
  if (a.key) return `${KEY(a.key)} ${show(a.key, a.value)}`;
  if (a.scale) return scaleText(a.scale);
  if (a.case) return a.case;
  return T("모두 펼치기", "Expand all");
}
function pick() {
  const top = $("#pick").scrollTop;
  if (!S.B) {
    $("#pick").innerHTML = `<h2>${D.start()[0]}</h2><p>${D.start()[1]}</p><h3>${T("공정 규모", "Plant scale")}</h3>${scaleForm()}` + FACET.map((f) => {
      const rest = { ...S.facet }; delete rest[f];
      const ok = left(rest), all = [...new Map(R.map((r) => [r[f][0], r[f]])).values()];
      return `<h3>${facetName(f)}</h3><div class="opts">${all.map((v) => { const c = ok.filter((r) => r[f][0] === v[0]).length, on = S.facet[f] === v[0]; return `<button type="button" data-facet="${f}" data-value="${esc(v[0])}" aria-pressed="${on}" ${c && !on ? "" : on ? "" : "disabled"}>${bi(v)}${c && !on ? `<small>${c}</small>` : ""}</button>`; }).join("")}</div>`;
    }).join("");
    return;
  }
  const P = S.N.get(S.B.process), L = LEVEL(), order = ["none", "paper", "calc", "basis", "guess", "mine"], G_ = S.B.slots.map(level).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const card_ = (x) => {
    if (x.key === D.basis) return `<div class="slot done"><button type="button" data-slot="${x.key}" aria-expanded="${open === x.key}"><i class="dot"></i><b>${T("공정 규모", "Plant scale")}</b><span class="v">${scaleText(S.scale)}</span><small>${KEY(x.key)} ${S.scale.b === "feed" || S.out?.status === "ok" ? show(x.key, S.vals[x.key]) : "..."}, ${T(`연 ${num(S.scale.h)} 시간`, `${num(S.scale.h)} h/yr`)}</small></button>${open === x.key ? `<div class="open">${scaleForm()}</div>` : ""}</div>`;
    const v = S.vals[x.key], done = v !== undefined, pk = S.picked[x.key], n = pk && S.N.get(pk);
    const why = n ? n.doi || T("논문값, DOI 없음", "Paper value, no DOI") : done && !same(v, x.value) ? T("내가 넣은 값", "Entered by me") : x.status === "missing" ? T("논문에서 찾지 못함. 넣어 주세요", "Not found in papers. Enter it") : x.key === D.basis ? T("정하는 값", "Your basis") : x.status === "assumed" ? T("출처 없는 가정", "Assumption without a source") + (x.options.length ? T(`, 논문값 ${x.options.length}개`, `, ${x.options.length} printed in papers`) : "") : x.options.length ? T(`문헌값 ${x.options.length}개`, `${x.options.length} literature values`) : src(S.N.get(x.node));
    const warn = !n && (x.status === "assumed" && x.key !== D.basis || x.status === "missing" || (done && !same(v, x.value)));
    const opt = open !== x.key ? "" : typeof x.value === "object" && x.value ? `<div class="open"><p>${esc(show(x.key, v))}</p><p>${T("논문 사례를 바꾸면 같이 바뀝니다.", "Changes together with the paper case.")}</p></div>` : `<div class="open">${x.value !== null ? `<button type="button" data-key="${x.key}" data-v="${x.value}" aria-pressed="${done && !pk && v === x.value}"><b>${show(x.key, x.value)}</b><span>${T("그래프 기준값", "Graph default")}</span></button>` : ""}${x.options.map((o) => `<button type="button" data-key="${x.key}" data-v="${o.value}" data-from="${esc(o.id)}" aria-pressed="${pk === o.id}"><b>${show(x.key, o.value)}</b><span>${esc(o.doi || T("DOI 없음", "no DOI"))}</span></button>`).join("")}<form class="own" data-own="${x.key}"><input id="own" type="number" step="any" required min="${x.limit[0] * (pc(x.key) ? 100 : 1)}" max="${x.limit[1] * (pc(x.key) ? 100 : 1)}" placeholder="${T("직접 넣기", "Your own")} (${pc(x.key) ? "%" : UNIT[x.key]})" aria-label="${KEY(x.key)}"><button>${T("넣기", "Use")}</button></form>${HOST.solver ? "" : `<p>${T("웹 열람판은 넣은 값을 풀지 않습니다. 모델 파일을 받거나 설치판을 쓰세요.", "The web version does not solve typed values. Download the model or use the installed version.")}</p>`}${x.key === "yield" ? `<p>${T("한 논문의 수율을 골라도 반응 온도는 여러 논문의 중앙값 그대로입니다. 그 논문의 온도가 아닐 수 있습니다.", "Choosing one paper's yield keeps the median temperature of all papers, which may not be that paper's own.")}</p>` : ""}</div>`;
    return `<div class="slot ${done ? "done" : ""}"><button type="button" data-slot="${x.key}" aria-expanded="${open === x.key}"><i class="dot"></i><b>${KEY(x.key)}</b><span class="v">${typeof v === "object" ? D.main(v) : show(x.key, done ? v : x.value)}</span><small class="${warn ? "warn" : ""}">${esc(why)}</small></button>${opt}</div>`;
  };
  const first = (x) => x.value === null || D.first.includes(x.key), rest = S.B.slots.filter((x) => !first(x)), gap = S.B.slots.some((x) => x.value === null);
  $("#pick").innerHTML = `<h2>${bi([lab(P), P.label_en || P.label])}</h2><p>${gap ? T("값 하나가 논문에 없어 멈춰 있습니다. 넣으면 바로 풀립니다.", "One value is not in the papers. Enter it to solve the model.") : S.out?.status === "web" ? T("웹에서는 바꾼 값을 풀지 않습니다.", "The web version does not solve changed values.") : S.out && !["ok", "run"].includes(S.out.status) ? T("이 값으로는 풀리지 않습니다. 까닭은 아래에 있습니다.", "These values do not solve. The reason is below.") : S.B.slots.some((x) => x.value !== null && x.key in S.vals && !same(x.value, S.vals[x.key])) ? T("고른 값으로 풀었습니다. 바꿔 보고 싶은 값만 누르세요.", "Solved with the values chosen here. Click only what you want to change.") : T("그래프 기준값으로 풀었습니다. 바꿔 보고 싶은 값만 누르세요.", "Solved with graph defaults. Click only what you want to change.")}</p>
    <div class="proof"><b>${T("근거 수준", "Evidence")}</b><div aria-hidden="true">${G_.map((k) => `<i class="${k}"></i>`).join("")}</div><ul>${order.filter((k) => G_.includes(k)).map((k) => `<li><i class="${k}"></i>${L[k]} ${G_.filter((q) => q === k).length}</li>`).join("")}</ul></div>`
    + (S.B.cases ? cases() : "") + S.B.slots.filter(first).sort((a, b) => (b.value === null) - (a.value === null) || D.first.indexOf(a.key) - D.first.indexOf(b.key)).map(card_).join("")
    + `<button type="button" id="more" class="wide" aria-expanded="${more}">${more ? T("나머지 접기", "Hide the rest") : T(`기준값을 쓴 나머지 ${rest.length}개`, `${rest.length} more at graph defaults`)}</button>` + (more ? rest.map(card_).join("") : "")
    + (S.have.size < S.N.size ? `<button type="button" class="wide" id="all">${T(`그래프 모두 펼치기 (점 ${S.N.size}개)`, `Expand the whole graph (${S.N.size} nodes)`)}</button>` : "");
  $("#pick").scrollTop = top;
}
function cases() {
  const c = S.B.cases.find((x) => x.id === S.case), kept = Object.entries(c.inputs).every(([k, v]) => same(v, S.vals[k]));
  return `<div class="slot done"><button type="button" data-slot="case" aria-expanded="${open === "case"}"><i class="dot"></i><b>${T("논문 사례", "Paper case")}</b><span class="v">${T(`사례 ${c.id}`, `case ${c.id}`)}</span><small class="${kept ? "" : "warn"}">${esc(kept ? c.doi : T("고친 값이 있음", "some values changed"))}</small></button>${open !== "case" ? "" : `<div class="open cases">${S.B.cases.map((x) => `<button type="button" data-case="${esc(x.id)}" aria-pressed="${kept && x.id === S.case}"><b>${esc(lab(x).replace(/^\S+: /, ""))}</b><span>${esc(x.doi)}</span></button>`).join("")}</div>`}</div>`;
}
// 위의 메뉴: 일하는 차례. 기준, 원가, 온실가스, 최적화는 이 컴퓨터의 원가 계산기가 있을 때만 있다. 아이콘은 [칠, 선]
const ICON = {
  home: ["M5 5h20v8H5z", "M5 5h20v8H5zM5 17h8.500v8H5zM16.500 17H25v8h-8.500z"],
  basis: ["M4 5h22v6H4zM4 19h22v6H4z", "M4 8h22M4 15h22M4 22h22M10 5v6M20 12v6M14 19v6"],
  map: ["M4 5h9v8H4z", "M4 5h9v8H4zM18 4h8v7h-8zM18 19h8v7h-8zM13 9h5M13 11l5 10"],
  net: ["M15 10a5 5 0 1 0 0 10a5 5 0 1 0 0-10", "M15 10a5 5 0 1 0 0 10a5 5 0 1 0 0-10M11.5 11.5L7 7M18.5 11.5L23 7M11.5 18.5L7 23M18.5 18.5L23 23M6 4a2 2 0 1 0 0 4a2 2 0 1 0 0-4M24 4a2 2 0 1 0 0 4a2 2 0 1 0 0-4M6 22a2 2 0 1 0 0 4a2 2 0 1 0 0-4M24 22a2 2 0 1 0 0 4a2 2 0 1 0 0-4"],
  flow: ["M10 10q0-4 5-4t5 4v11q0 4-5 4t-5-4z", "M10 10q0-4 5-4t5 4v11q0 4-5 4t-5-4zM3 16h7M20 16h7M24 13l3 3-3 3M15 3v3"],
  model: ["M4 4h22v7H4z", "M4 4h22v22H4zM4 11h22M4 18.5h22M12 4v22M19 11v15"],
  tea: ["M5 17h5v8H5zM13 11h5v14h-5zM21 6h5v19h-5z", "M5 17h5v8H5zM13 11h5v14h-5zM21 6h5v19h-5zM3 25h25"],
  lca: ["M7 22C4 11 12 5 26 5c0 14-6 20-16 18z", "M7 22C4 11 12 5 26 5c0 14-6 20-16 18zM4 27C9 19 14 14 20 11"],
  opt: ["M19 18a3 3 0 1 0 0 6a3 3 0 1 0 0-6", "M4 3v23h23M8 6c1 9 6 14 17 15M14 8v.01M19 7v.01M21 12v.01M15 13v.01"],
  onto: ["M11 3h8v6h-8z", "M11 3h8v6h-8zM3 20h7v6H3zM12 20h7v6h-7zM21 20h6v6h-6zM15 9v11M6.5 20v-5h17.5v5"],
};
const viewName = (k) => ({ home: T("한눈에", "Overview"), basis: T("기준", "Basis"), map: D.mapName?.(), net: VALUE.on() ? T("경로", "Route") : T("지식그래프", "Knowledge graph"), flow: T("공정도", "Flowsheet"), model: T("모델", "Model"), tea: T("원가", "Cost"), lca: T("온실가스", "Climate"), opt: T("최적화", "Optimize"), onto: T("온톨로지", "Ontology") })[k] ?? (panel(k) && T(...panel(k).name));
function tabs() {
  const v = VALUE.on(), M = [[T("시작", "Start"), ["home", ...(v ? ["basis"] : [])]], [T("공정", "Process"), [...(D.map ? ["map"] : []), "net", "flow", "model"]], [T("평가", "Evaluation"), v ? ["tea", "lca", "opt"] : []], [T("지식", "Knowledge"), HOST.onto ? ["onto"] : []], ...[...new Map(shown().map((p) => [p.group[0], p.group])).values()].map((g) => [T(...g), shown().filter((p) => p.group[0] === g[0]).map((p) => p.key)])].filter(([, L]) => L.length);
  $("#tabs").innerHTML = M.map(([g, L]) => `<div class="grp" role="presentation" data-name="${g}">${L.map((k) => `<button type="button" role="tab" data-view="${k}" aria-selected="${k === view}" ${k === "flow" && !S.B || k === "model" && S.out?.status !== "ok" ? "disabled" : ""}><svg viewBox="0 0 30 30" aria-hidden="true"><path class="f" d="${(ICON[k] || panel(k).icon)[0]}"/><path d="${(ICON[k] || panel(k).icon)[1]}"/></svg>${en && { layers: "Three layers", edit: "Edit PFD", map: "Products", check: "Check" }[k] || viewName(k)}</button>`).join("")}</div>`).join("");
  $("main").dataset.page = view; if (panel(view)) $("main").dataset.panel = panel(view).wide ? "wide" : "pick"; else delete $("main").dataset.panel;
  $("main").toggleAttribute("data-free", !S.B);
  $("#pick").dataset.title = T("입력", "Inputs"); $("#ledger").dataset.title = T("지식그래프 자료", "Graph data"); $("#stage").dataset.title = [viewName(view), S.B && !["home", "basis", "opt"].includes(view) ? lab(S.N.get(S.B.process)) : ""].filter(Boolean).join(": ");
  const bt = big ? T("옆 칸 보이기", "Show side panels") : T("크게 보기", "Enlarge"); $("#big").innerHTML = `<svg viewBox="0 0 30 30" aria-hidden="true"><path d="${big ? "M12 5v7H5M18 5v7h7M12 25v-7H5M18 25v-7h7" : "M5 12V5h7M25 12V5h-7M5 18v7h7M25 18v7h-7"}"/></svg>`; $("#big").title = bt; $("#big").setAttribute("aria-label", bt); $("#tabs [aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" }); $("#big").setAttribute("aria-pressed", big);
}
function stage() {
  for (const k of ["net", "flow", "model", "map", ...PAGES()]) $("#" + k)?.toggleAttribute("hidden", view !== k);
  if (PAGES().includes(view)) { panel(view) ? drawPanel(panel(view)) : view === "home" ? drawHome() : VALUE.draw(view); $("#legend").hidden = $("#empty").hidden = $("#card").hidden = true; return; }
  if (view === "map") get(D.data + D.map).then((m) => { $("#map").innerHTML = D.mapHtml(m); }).catch(fail);
  $("#legend").hidden = view !== "net" || !S.B;
  $("#empty").hidden = !!S.B || view !== "net";
  if (!S.B) $("#empty").innerHTML = fan();
  net(); card();
  if (view === "flow") flow();
  if (view === "model") { const ok = S.out?.status === "ok"; if (ok) model(); $("#model").classList.toggle("stale", !ok); }      // 다시 푸는 동안에는 앞의 그림을 흐리게 둔다
}
// 경로가 정해지기 전: 원료, 방법, 제품을 잇는 경로. 남은 것만 진하게
function fan() {
  const ok = new Set(left(S.facet).map((r) => r.id)), col = FACET.map((f) => [...new Set(R.map((r) => r[f][0]))]), W = 860, H = 540, X = [170, 420, 630], y = (f, v) => 20 + (col[f].indexOf(v) + .5) * (H - 40) / col[f].length;
  const wave = (a, b, c, d) => `M${a},${b} C${(a + c) / 2},${b} ${(a + c) / 2},${d} ${c},${d}`;
  const line = R.map((r) => { const q = FACET.map((f, i) => y(i, r[f][0])), on = ok.has(r.id); return `<path d="${wave(X[0] + 6, q[0], X[1] - 78, q[1])} ${wave(X[1] + 78, q[1], X[2] - 6, q[2])}" fill="none" stroke="${on ? "#1463d8" : "#dde4ed"}" stroke-width="${on ? 2.4 : 1.2}" stroke-opacity="${on ? .75 : 1}"/>`; });
  const text = FACET.flatMap((f, i) => col[i].map((v) => {
    const r = R.find((q) => q[f][0] === v), on = R.some((q) => q[f][0] === v && ok.has(q.id)), two = other(r[f]), tall = (H - 40) / col[i].length > 34, a = y(i, v) + (two && tall ? -2 : 5);
    return `<text ${on && S.facet[f] !== v ? `data-facet="${f}" data-value="${esc(v)}" class="can"` : ""} x="${X[i]}" y="${a}" text-anchor="${["end", "middle", "start"][i]}" font-size="15" stroke="#fff" stroke-width="8" paint-order="stroke" font-weight="${S.facet[f] === v ? 800 : 500}" fill="${on ? "#14202e" : "#a3aebe"}">${esc(r[f][+en])}${two ? `<tspan ${tall ? `x="${X[i]}" dy="16"` : 'dx="6"'} font-size="12.5" font-weight="400" fill="${on ? "#526077" : "#a3aebe"}">${esc(two)}</tspan>` : ""}</text>`;
  }));
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${T("경로의 연결", "Links of the routes")}">${line.join("")}${text.join("")}</svg>`;
}

// ---- 힘으로 자리 잡는 그래프. 점은 300개 남짓이라 모든 쌍을 센다
const pos = new Map();
let cam = null, heat = 0, frame = 0, G = { n: [], e: [] };
const radius = (n) => ({ Process: 17, UnitOperation: 12, Parameter: n.key && !n.case_id ? 11 : 7, Stream: 7, ModelEquation: 8 })[n.type] || 6;
function net() {
  if (!S.B) { $("#net").innerHTML = $("#legend").innerHTML = ""; pos.clear(); G = { n: [], e: [] }; return; }
  const near = new Map();
  S.B.edges.forEach((e) => { if (S.have.has(e.s) && S.have.has(e.o)) { near.set(e.s, [...near.get(e.s) || [], e.o]); near.set(e.o, [...near.get(e.o) || [], e.s]); } });
  let fresh_ = 0;
  [...pos.keys()].forEach((i) => { if (!S.have.has(i)) pos.delete(i); });
  [...S.have].forEach((i, k) => { if (!pos.has(i)) { const p = (near.get(i) || []).map((j) => pos.get(j)).find(Boolean) || { x: 0, y: 0 }, a = k * 2.4; pos.set(i, { x: p.x + 30 * Math.cos(a), y: p.y + 30 * Math.sin(a), vx: 0, vy: 0 }); fresh_++; } });
  G = { n: [...S.have].map((i) => ({ n: S.N.get(i), p: pos.get(i), d: (near.get(i) || []).length })), e: S.B.edges.filter((e) => S.have.has(e.s) && S.have.has(e.o)), near };
  const cls = (n) => n.status === "refused" ? "refused" : n.type, chosen = new Set([...Object.values(S.picked), ...S.B.slots.filter((x) => S.vals[x.key] !== undefined).map((x) => x.node)]);
  $("#net").innerHTML = `<g id="cam">${G.e.map(() => "<line/>").join("")}${G.n.map(({ n }) => `<g data-id="${esc(n.id)}" tabindex="0" role="button" aria-label="${esc(TYPE()[n.type] + ": " + lab(n))}"><circle class="${cls(n)} ${chosen.has(n.id) ? "set" : ""}" r="${radius(n)}"/></g>`).join("")}</g><g id="names"></g>`;
  const count = {}; G.n.forEach(({ n }) => { count[cls(n)] = (count[cls(n)] || 0) + 1; });
  $("#legend").innerHTML = Object.entries(TYPE()).filter(([k]) => count[k]).map(([k, v]) => `<span><svg viewBox="0 0 12 12"><circle class="${k}" cx="6" cy="6" r="5.5"/></svg>${v} ${count[k]}</span>`).join("");
  if (fresh_) heat = 1;
  if (matchMedia("(prefers-reduced-motion:reduce)").matches || document.hidden) { while (heat > .02) step(); place(); } else { cancelAnimationFrame(frame); tick(); }
}
function step() {
  const n = G.n;
  for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) {
    const a = n[i].p, b = n[j].p; let dx = a.x - b.x || .1, dy = a.y - b.y || .1; const q = Math.max(60, dx * dx + dy * dy), f = heat * 1500 / q / Math.sqrt(q);
    dx *= f; dy *= f; a.vx += dx; a.vy += dy; b.vx -= dx; b.vy -= dy;
  }
  const D = new Map(n.map((x) => [x.n.id, x.d]));
  G.e.forEach((e) => { const a = pos.get(e.s), b = pos.get(e.o), dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = heat * .5 * (d - 62) / d, u = f / Math.max(1, D.get(e.s) * .7), w = f / Math.max(1, D.get(e.o) * .7); a.vx += dx * u; a.vy += dy * u; b.vx -= dx * w; b.vy -= dy * w; });      // 이웃이 많은 점은 이웃 수로 나눈다: 안 나누면 튀어 한 점으로 뭉친다
  n.forEach(({ p }) => { p.vx -= p.x * .012 * heat; p.vy -= p.y * .02 * heat; p.vx *= .6; p.vy *= .6; const v = Math.hypot(p.vx, p.vy); if (v > 40) { p.vx *= 40 / v; p.vy *= 40 / v; } p.x += p.vx; p.y += p.vy; });
  heat *= .978;
}
function tick() { step(); step(); place(); if (heat > .02) frame = requestAnimationFrame(tick); }
function place() {
  const el = $("#net"), W = el.clientWidth, H = el.clientHeight;
  if (!W || !G.n.length) return;
  const xs = G.n.map((x) => x.p.x), ys = G.n.map((x) => x.p.y), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys), k0 = Math.min(1.7, (W - 130) / (b - a || 1), (H - 70) / (d - c || 1));
  const { k, x, y } = cam || { k: k0, x: W / 2 - k0 * (a + b) / 2, y: H / 2 - k0 * (c + d) / 2 };
  place.now = { k, x, y };
  const s = Math.max(.55, Math.min(1.25, k)), at = (p) => [k * p.x + x, k * p.y + y], hot = sel && new Set([sel, ...(G.near.get(sel) || [])]);
  el.querySelectorAll("line").forEach((l, i) => { const e = G.e[i], p = at(pos.get(e.s)), q = at(pos.get(e.o)), on = sel && (e.s === sel || e.o === sel); l.setAttribute("x1", p[0]); l.setAttribute("y1", p[1]); l.setAttribute("x2", q[0]); l.setAttribute("y2", q[1]); l.setAttribute("class", on ? "on" : sel ? "dim" : ""); });
  el.querySelectorAll("#cam>g").forEach((g, i) => { const { n, p } = G.n[i], q = at(p); g.setAttribute("transform", `translate(${q[0]} ${q[1]}) scale(${s})`); g.setAttribute("class", hot && !hot.has(n.id) ? "dim" : ""); });
  // 이름은 겹치지 않는 것만: 고른 점과 이웃, 공정, 장치, 모델 값, 나머지 차례
  const rank = ({ n }) => n.id === sel ? 0 : hot && hot.has(n.id) ? 1 : n.type === "Process" ? 2 : n.key && !n.case_id ? 3 : n.type === "UnitOperation" ? 4 : n.type === "Evidence" || n.type === "Decision" ? 9 : 6;
  const box = G.n.map(({ n, p }) => { const q = at(p), r = radius(n) * s; return [q[0] - r, q[1] - r, q[0] + r, q[1] + r]; }), put = [];
  const hit = (u, L) => L.some((v) => u[0] < v[2] && u[2] > v[0] && u[1] < v[3] && u[3] > v[1]);
  const out = [];
  [...G.n].sort((p, q) => rank(p) - rank(q)).forEach((g) => {
    if (hot && !hot.has(g.n.id) || rank(g) > (k > 1.1 ? 9 : 6)) return;
    let t = lab(g.n); if (t.length > 26) t = t.slice(0, 25) + "…";
    const q = at(g.p), w = [...t].reduce((z, ch) => z + (ch.charCodeAt(0) > 0x2e80 ? 12.5 : 7.4), 0), r = radius(g.n) * s + 4;
    for (const [u, an] of [[[q[0] + r, q[1] - 9, q[0] + r + w, q[1] + 9], "start"], [[q[0] - r - w, q[1] - 9, q[0] - r, q[1] + 9], "end"], [[q[0] - w / 2, q[1] + r - 2, q[0] + w / 2, q[1] + r + 16], "middle"], [[q[0] - w / 2, q[1] - r - 16, q[0] + w / 2, q[1] - r + 2], "middle"]]) {
      if (u[0] < 4 || u[2] > W - 4 || u[1] < 2 || u[3] > H - 2 || hit(u, put) || hit(u, box)) continue;
      put.push(u); out.push(`<text x="${an === "start" ? u[0] : an === "end" ? u[2] : q[0]}" y="${(u[1] + u[3]) / 2 + 4.5}" text-anchor="${an}">${esc(t)}</text>`); return;
    }
  });
  $("#names").innerHTML = out.join("");
}
function card() {
  const n = sel && S.N?.get(sel), c = $("#card");
  c.hidden = !n || view === "model";
  if (!n) return;
  const why = (en && n.why_en) || n.why, v = val(n);
  c.innerHTML = `<button type="button" class="x" id="shut" aria-label="${T("닫기", "Close")}">×</button><p class="k">${TYPE()[n.status === "refused" ? "refused" : n.type]}</p><h2>${esc(lab(n))}</h2>${v && !lab(n).includes(v) ? `<p><b>${esc(v)}</b></p>` : ""}${why ? `<p>${esc(why)}</p>` : ""}${n.doi ? `<p>${doi(n.doi)}</p>` : ""}<p class="k">${T("이어진 사실", "Linked triples")} ${S.B.edges.filter((e) => e.s === sel || e.o === sel).length}</p>${view === "flow" ? `<button type="button" data-view="net">${T("그래프에서 보기", "Show in the graph")}</button>` : ""}`;
}

// ---- 공정도와 풀린 모델: 그리기는 pfd.js
const box = () => ({ esc, width: $("#view").clientWidth - 44, height: $("#view").clientHeight - 40 });
function drawHome() { const el = $("#home"), top = el.scrollTop; el.innerHTML = `<div class="sheet">${HOME.html()}</div>`; el.scrollTop = top; const p = el.querySelector(".pf .scroll"); if (p) p.scrollLeft = (p.scrollWidth - p.clientWidth) * .45; }      // 좁은 화면에서는 반응기가 먼저 보이게
function pfdSvg(size) {
  const f = S.B.flow, o = S.out?.status === "ok" ? S.out.streams : null;
  const U = f.units.map((u) => { const [tag, ...n] = lab(u).split(" "); return { id: u.id, tag, name: n.join(" "), kind: (D.kind || PFD.kind)(tag, u.label_en), pick: true, note: tag === "R101" && S.vals.T_C !== undefined ? num(S.vals.T_C) + " °C" : "" }; });
  const X = f.streams.map((s) => { const k = s.id.split("/").at(-1), q = o && D.flows(k, s, f, o); return { id: s.id, label: lab(s), source: s.source, target: s.target, recycle: s.recycle, main: k === "product", feed: k === "feed", ...D.sides(k), value: q ? num(q.total) + " kg/h" : "" }; });
  return PFD.draw(U, X, { ...box(), ...size, title: T("공정도", "Flowsheet") });
}
function flow() {
  $("#flow").innerHTML = pfdSvg() + `<p class="note">${T("장치를 누르면 설명과 근거가 나옵니다. 삼각형은 흐름이 모이는 곳입니다. 유량은 풀린 모델의 값이고, 모델이 따로 풀지 않는 흐름에는 적지 않았습니다.", "Click a unit for its description and sources. Triangles are mixing points. Flows come from the solved model; streams the model does not resolve carry no number.")}</p>`;
}
// ---- 풀린 모델: 선 굵기 = 흐름의 크기
function model() {
  const o = S.out, Q = o.streams, top = Math.max(...Object.values(Q).map((x) => x.total)), w = (k) => 1.8 + 8 * Math.sqrt(Q[k].total / top), n1 = (x) => Math.abs(x) < .05 ? "0" : x.toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const u = (id, kind, k, e, note) => ({ id, tag: T(k, e), name: "", kind, note }), s = (k, source, target, more_) => ({ id: k, label: "", source, target, w: w(k), ...more_ }), end = (k, source, target, more_) => s(k, source, target, { label: D.name(k), value: num(Q[k].total) + " kg/h", ...more_ });
  const m = D.model(o, u, s, end);
  $("#model").innerHTML = `<p class="note">${m.head} <button type="button" data-out="python">${T("모델 받기 (Python)", "Model (Python)")}</button></p>${PFD.draw(m.U, m.X, { ...box(), height: 380, title: T("풀린 흐름도", "Solved flowsheet") })}<div class="scroll"><table><caption>${T("<b>흐름 표.</b> 단위 kg/h, 온도 °C", "<b>Stream table.</b> kg/h, temperature in °C")}</caption><thead><tr><th>${T("흐름", "Stream")}</th>${o.components.map((c) => `<th>${m.C[c] || c}</th>`).join("")}<th>${T("합", "Total")}</th><th>${T("온도", "Temp.")}</th></tr></thead><tbody>${Object.keys(Q).map((k) => `<tr><td>${D.name(k)}</td>${o.components.map((c) => `<td>${n1(Q[k][c])}</td>`).join("")}<td><b>${n1(Q[k].total)}</b></td><td>${Math.round(Q[k].T_C)}</td></tr>`).join("")}</tbody></table></div><p class="note">${m.foot} IDAES ${esc(o.versions.idaes)}${o.stored ? T("로 미리 푼 답입니다", ", stored answer") : T("으로 풀었습니다", "")}. ${T("물질수지 오차", "Mass balance error")} ${o.mass_error < 1e-9 ? "&lt; 10⁻⁹" : o.mass_error.toExponential(1)}.</p>`;
}
function bar() {
  const b = $("#bar"), o = S.out;
  b.className = o?.status === "ok" ? "ok" : o && o.status !== "run" ? "bad" : "";
  if (!S.B) { const n = left(S.facet).length; b.innerHTML = `<p>${T(`이어진 경로 <b>${n}</b>개. 하나가 남으면 그래프가 펼쳐집니다.`, `<b>${n}</b> linked routes. The graph opens when one is left.`)}</p>`; return; }
  const n = S.B.slots.filter((x) => S.vals[x.key] === undefined);
  if (!o) { b.innerHTML = `<p>${n.length ? T("이 값만 넣으면 풀립니다: ", "Enter this value to solve: ") + `<b>${n.map((x) => KEY(x.key)).join(", ")}</b>` : ""}</p>`; return; }
  if (o.status === "run") { b.innerHTML = `<div class="spin"></div><p><b>${T("모델을 만들고 풉니다.", "Building and solving the model.")}</b> ${T("5초쯤 걸립니다.", "About 5 seconds.")}</p>`; return; }
  if (o.status === "web") { b.className = ""; b.innerHTML = `<p>${T("<b>값이 다 모였습니다.</b> 웹에서는 바꾼 값을 풀지 않습니다. 모델 (Python) 을 받거나 설치판에서 푸세요.", "<b>All values are in.</b> The web version does not solve changed values. Download the Python model or use the installed version.")}</p>`; return; }
  if (o.status !== "ok") { b.innerHTML = `<p><b>${T("풀지 못했습니다.", "Not solved.")}</b> ${esc({ timeout: T("시간이 넘었습니다", "timed out"), busy: T("앞의 계산이 아직 돕니다", "another run is active") }[o.status] || D.say(o.reason) || o.termination || o.missing?.map(KEY).join(", "))}</p>`; return; }
  b.innerHTML = `<dl class="facts">${D.facts(o).map(([k, v], i) => `<div><dt>${k}</dt><dd>${v}${i ? "" : `<small>${yearly(o.streams.product.total)}</small>`}</dd></div>`).join("")}</dl>${view === "model" ? "" : `<button type="button" class="go" data-view="model">${T("풀린 모델 보기", "See the model")}</button>`}`;
}
function ledger(added) {
  const total = S.groups.reduce((a, g) => a + g.rows.length, 0), last = S.groups.length - 1;
  $("#ltabs").innerHTML = [["rows", `${T("그래프의 사실", "Triples")} ${total}`], ["map", T("모델 입력", "Model inputs")]].map(([k, n]) => `<button type="button" role="tab" data-ltab="${k}" aria-selected="${k === ltab}">${n}</button>`).join("");
  const el = $("#rows");
  if (ltab === "rows") {
    el.innerHTML = S.groups.map((g, i) => `<h3>${i + 1}. ${esc(g.title)}<span>+${g.rows.length}</span></h3>` + g.rows.map((r) => `<${r.sid || r.oid ? `button type="button" data-node="${esc(r.oid && r.oid !== sel ? r.oid : r.sid || r.oid)}"` : "div"} class="tr ${added && i === last ? "new" : ""}"><span>${esc(r.s)}</span><span class="p">${esc(r.p)}</span><span>${esc(r.o)}</span></${r.sid || r.oid ? "button" : "div"}>`).join("")).join("") || `<p class="hint">${T("고를 때마다 지식그래프의 사실이 여기에 쌓입니다. 한 줄이 사실 하나 (튜플) 이고 주어, 관계, 목적어 차례입니다.", "Each choice lists linked facts here. One line is one triple: subject, relation, object.")}</p>`;
    if (added && S.groups.length) { const h = [...el.querySelectorAll("h3")].at(-1); let y = 0; for (let e = el.firstElementChild; e !== h; e = e.nextElementSibling) y += e.offsetHeight; el.scrollTop = y + 4; }
  } else {
    el.innerHTML = S.B ? S.B.slots.map((x) => { const v = S.vals[x.key], n = S.picked[x.key] ? S.N.get(S.picked[x.key]) : null, node = S.N.get(x.node); return `<div class="map"><code>${x.key} = ${v === undefined ? "?" : typeof v === "object" ? esc(JSON.stringify(v)) : +Number(v).toPrecision(6)}</code>${v === undefined ? `<span>${T("아직 고르지 않음", "not chosen yet")}</span>` : n ? doi(n.doi) || `<span>${esc(lab(n))}</span>` : x.key === D.basis ? `<span>${T("공정 규모에서 계산함", "from the plant scale")}</span>` : !same(v, x.value) ? `<span class="own2">${T("내가 넣은 값", "entered by me")}</span>` : x.key !== D.basis && x.status === "assumed" ? `<span class="own2">${T("출처 없는 가정", "assumption without a source")}</span>` : `<span>${esc(src(node))}</span>`}</div>`; }).join("") : `<p class="hint">${T("경로가 정해지면 모델 코드에 들어갈 값과 그 출처가 한 줄씩 나옵니다.", "Once a route is found, each model input appears here with its source.")}</p>`;
  }
  $("#save").innerHTML = `<button type="button" data-out="ttl" ${S.B ? "" : "disabled"}>${T("그래프 받기 (RDF)", "Graph (RDF)")}</button><button type="button" data-out="python" ${ready() ? "" : "disabled"}>${T("모델 받기 (Python)", "Model (Python)")}</button><p>${T("RDF 는 그래프 도구에서 읽는 파일이고, 모델은 IDAES 가 깔린 Python 에서 도는 파일입니다. 자료는 언어 모델이 논문에서 옮겼고 사람이 아직 확인하지 않았습니다.", "Triples open in graph tools. The model runs in Python with IDAES. Data were read from papers by a language model and not yet checked by a person.")}</p>`;
}
async function save(kind) {
  try {
    const t = kind === "ttl" ? ttl(S.B, [...S.have], S.vals, S.picked) : python(await get(D.data + "simulate.py", true), S.B, S.vals), a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([t])); a.download = slug(S.B.route) + (kind === "ttl" ? ".ttl" : ".py"); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { fail(e); }
}
// 시연: 누르는 차례를 그대로 밟는다
async function play() {
  const me = Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await back(0); playing = me; view = "net"; draw();
  const go = async (a, ms = 1700) => { if (playing !== me) return false; await act(a); await wait(ms); return playing === me; };
  for (const f of D.demo) if (!await go(...f())) return;
  view = "flow"; draw(); await wait(3500); if (playing !== me) return;
  playing = 0; view = "model"; draw();
}

document.addEventListener("click", (e) => {
  const q = (s) => e.target.closest(s); let b;
  if (e.isTrusted && playing && !q("#play")) playing = 0;
  if (!S.B && q("[data-facet]") && $("form.scale").checkValidity() && !same(readScale(), S.scale)) act({ scale: readScale() });      // 적용을 누르지 않고 바로 고른 때
  if (q("#map [data-facet]")) { view = "net"; if (S.B) { const a = { facet: "product", value: q("[data-facet]").dataset.value }; back(0).then(() => act(a)); return; } }
  if ((b = q("[data-facet]"))) { if (b.getAttribute("aria-pressed") === "true") back(acts.findIndex((a) => a.facet === b.dataset.facet)); else { const i = acts.findIndex((a) => a.facet === b.dataset.facet); const a = { facet: b.dataset.facet, value: b.dataset.value }; if (i >= 0) back(i).then(() => act(a)); else act(a); } }
  else if ((b = q("[data-slot]"))) { open = open === b.dataset.slot ? null : b.dataset.slot; const x = open === "case" ? { node: `${S.B.process.slice(0, -1)}case/${S.case}` } : S.B.slots.find((s) => s.key === b.dataset.slot); if (open && x.node && S.have.has(x.node)) sel = x.node; pick(); place(); card(); }
  else if ((b = q("[data-key]"))) { open = null; act({ key: b.dataset.key, value: +b.dataset.v, from: b.dataset.from }); }
  else if ((b = q("[data-case]"))) { open = null; act({ case: b.dataset.case }); }
  else if (q("#big")) { big = !big; $("main").classList.toggle("big", big); cam = null; tabs(); stage(); $("#big").focus(); }
  else if (q("#more")) { more = !more; pick(); $("#more").focus(); }
  else if (q("#all")) act({ all: true });
  else if ((b = q("[data-node]"))) { sel = b.dataset.node; view = view === "model" || PAGES().includes(view) ? "net" : view; tabs(); stage(); }
  else if ((b = q("[data-id]"))) { if (moved) return; const id = b.dataset.id; if (acts.some((a) => a.node === id || a.all)) { sel = sel === id ? null : id; place(); card(); } else act({ node: id }); }
  else if ((b = q("[data-view]"))) { view = b.dataset.view; tabs(); bar(); stage(); toTop(); }
  else if ((b = q("[data-ltab]"))) { ltab = b.dataset.ltab; ledger(); $("#rows").scrollTop = 0; }
  else if ((b = q("[data-back]"))) back(+b.dataset.back);
  else if ((b = q("[data-out]"))) save(b.dataset.out);
  else if (q("#shut")) { sel = null; place(); card(); }
  else if (q("#play")) { if (playing) { playing = 0; draw(); } else play(); }
  else if (q("#reset")) back(0);
  else if (q("#quit")) post("api/stop", {}).then(() => { document.body.textContent = T("앱을 껐습니다. 이 창을 닫으세요.", "The app has stopped. You can close this window."); });
  else if (q("#lang")) { en = !en; try { localStorage.setItem("lang", en ? "en" : "ko"); } catch { /* 저장이 막힌 창 */ } const a = acts; acts = a; const o = S.out; back(a.length).then(() => { if (o?.status === "ok") { job++; S.out = o; draw(); } }); }
});
document.addEventListener("change", (e) => { if (e.target.matches(".scale select")) e.target.form.requestSubmit(); });
document.addEventListener("submit", (e) => { e.preventDefault(); if (e.target.id === "optform" || e.target.dataset.basisOwn) return; if (e.target.matches("[data-scale]")) { const c = readScale(); if (!same(c, S.scale)) act({ scale: c }); return; } const k = e.target.dataset.own, v = parseFloat($("#own").value); if (Number.isFinite(v)) { open = null; act({ key: k, value: pc(k) ? v / 100 : v, typed: true }); } });
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("g[data-id],g[data-cls],circle[data-apply]")) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent("click", { bubbles: true })); } });
// 끌어서 옮기기, 바퀴나 두 손가락으로 키우기, 두 번 눌러 맞추기
let drag = null, moved = false, pinch = null;
const touch = new Map(), gap2 = () => { const [a, b] = [...touch.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
function zoom(c, k, cx, cy, dx = 0, dy = 0) { const r = $("#net").getBoundingClientRect(), x = cx - r.left, y = cy - r.top; k = Math.min(5, Math.max(.2, k)); const f = k / c.k; cam = { k, x: x + dx - f * (x - c.x), y: y + dy - f * (y - c.y) }; place(); }
const lift = (e) => { touch.delete(e.pointerId); drag = pinch = null; };
$("#net").addEventListener("pointerdown", (e) => { if (e.isPrimary) touch.clear(); touch.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touch.size === 2) { const [a, b] = [...touch.values()]; drag = null; moved = true; pinch = { d: gap2(), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, c: { ...place.now } }; return; } moved = false; drag = { x: e.clientX, y: e.clientY, c: { ...place.now } }; });
addEventListener("pointermove", (e) => { if (touch.has(e.pointerId)) touch.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pinch && touch.size === 2) { const [a, b] = [...touch.values()]; return zoom(pinch.c, pinch.c.k * gap2() / pinch.d, pinch.x, pinch.y, (a.x + b.x) / 2 - pinch.x, (a.y + b.y) / 2 - pinch.y); } if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 5) { moved = true; cam = { ...drag.c, x: drag.c.x + dx, y: drag.c.y + dy }; place(); } });
addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
$("#net").addEventListener("wheel", (e) => { e.preventDefault(); zoom(place.now, place.now.k * Math.exp(-e.deltaY / 500), e.clientX, e.clientY); }, { passive: false });
$("#net").addEventListener("dblclick", () => { cam = null; place(); });
let lastW = innerWidth;      // 휴대폰에서 주소창이 접히는 것은 넘긴다
addEventListener("resize", () => { place(); if (S?.B && view === "flow") flow(); if (S && PAGES().includes(view) && innerWidth !== lastW) { lastW = innerWidth; stage(); } if (S?.out?.status === "ok" && view === "model") model(); });

// 주소로 바로 가기: #plastic?r=경로&v=화면&n=점 (co2.html 은 #co2?...)
async function arrive() {
  if (typeof COVER !== "undefined" && COVER.draw()) return;
  draw();
  const q = new URLSearchParams(location.hash.split("?")[1] || ""), r = R.find((x) => x.id === q.get("r")), v = q.get("v"), n = q.get("n");
  if (!r) return;
  if (S.B?.route !== r.id) await HOME.run(r.id);
  if (v) view = v;
  if (n && S.N.has(n)) sel = n;
  draw(); toTop();
}
addEventListener("hashchange", arrive);

(async () => {
  S = fresh();
  if (["127.0.0.1", "localhost"].includes(location.hostname)) try { HOST = await get("api/ping"); } catch { /* 서버 없이 연 웹 열람판 */ }
  for (const k of HOST.panels || []) { css(`panels/${k}.css`); await load(`panels/${k}.js`); if (!panel(k)) continue; const d = document.createElement("div"); d.id = k; d.className = "page"; d.tabIndex = -1; d.hidden = true; $("#view").append(d); }
  try { R = await get(D.data + "routes.json"); view = "home"; draw(); VALUE.start().catch(fail); arrive(); } catch { document.body.textContent = "자료를 읽지 못했습니다. 앱이 꺼져 있으면 다시 켜세요. / Could not load the data. If the app has stopped, start it again."; }
})();
