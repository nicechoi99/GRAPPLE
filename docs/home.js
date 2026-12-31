"use strict";
// 처음 보이는 화면. 경로 하나를 누르면 기본값으로 모델, 원가, 온실가스까지 한 장에 보인다. T, S, R, num 은 build.js 의 것이고 그릴 때 부른다
const HOME = (() => {
  const chips = (L) => `<div class="opts">${L.join("")}</div>`;
  const go = (r, name) => `<button type="button" data-go="${esc(r.id)}">${name}</button>`;
  function start() {
    const first = FACET[0], name = (r) => D.value === "co2" ? bi(r.product) : bi(r.process) + (R.filter((x) => x[first][0] === r[first][0] && x.process[0] === r.process[0]).length > 1 ? `<small>${esc(r.product[+en])}</small>` : "");
    const pick = D.examples.map(([id, k, e]) => [R.find((r) => r.id === id), T(k, e)]).filter(([r]) => r);
    const groups = [...new Map(R.map((r) => [r[first][0], r[first]])).values()];
    return `<div class="hero"><h2>${D.start()[0]}</h2><p class="lead">${VALUE.on() ? T("하나만 누르면 됩니다. 논문에서 모은 값으로 공정을 풀고 원가와 온실가스까지 한 장에 보여 줍니다.", "One click is enough. The process is solved with values collected from papers, and its cost and greenhouse gas appear on one page.") : T("하나만 누르면 됩니다. 논문에서 모은 값으로 공정도와 물질수지를 풀어 보여 줍니다.", "One click is enough. The flowsheet and mass balance are solved with values collected from papers.")}</p>
      <div class="cards">${pick.map(([r, t]) => `<button type="button" class="ex1" data-go="${esc(r.id)}"><b>${esc(r[D.value === "co2" ? "product" : "polymer"][+en])}</b><span>${esc(t)}</span><i>${T("결과 보기", "See the result")}</i></button>`).join("")}</div></div>
      <div class="panel"><h3>${T(`모든 경로 ${R.length}개`, `All ${R.length} routes`)}</h3>${groups.map((g) => `<div class="line"><b>${esc(g[+en])}</b>${chips(R.filter((r) => r[first][0] === g[0]).map((r) => go(r, name(r))))}</div>`).join("")}</div>
      <div class="two"><div class="panel"><h3>${T("직접 정할 것은 하나", "The one thing you decide")}</h3><p>${T("위에서 고르는 경로뿐입니다. 규모와 지역은 기본값이 있고, 결과를 본 뒤에 바꿀 수 있습니다.", "Only the route above. Scale and region have defaults, and you can change them after seeing the result.")}</p></div>
      <div class="panel"><h3>${T("저절로 정해지는 것", "Set for you")}</h3><p>${T("반응 온도, 수율, 전환율, 용매의 양은 논문값에서, 물성은 표에서 가져옵니다. 값마다 출처가 붙고, 출처가 없는 가정은 따로 표시합니다.", "Temperature, yield, conversion and solvent use come from papers, and properties from tables. Every value carries its source; assumptions without one are marked.")}</p></div></div>`;
  }
  // 정한 것과 저절로 정해진 것
  function decided() {
    const L = LEVEL(), by = {}; S.B.slots.filter((x) => x.key !== D.basis).forEach((x) => (by[level(x)] ||= []).push(x));
    const G = VALUE.st.groups, now = G && ["base", "us", "kr", "de", "eu", "jp", "cn"].filter((k) => k === "base" || G.some((g) => g.options.some((o) => o.id === k && o.value !== null)));
    const mine = `<li><span>${T("경로", "Route")}</span><b>${esc(lab(S.N.get(S.B.process)))}</b><button type="button" data-again>${T("다시 고르기", "Choose again")}</button></li><li><span>${T("규모", "Scale")}</span><b>${scaleText(S.scale)}, ${num(S.scale.h)} ${T("시간", "h")}</b><button type="button" data-home-scale>${T("바꾸기", "Change")}</button></li>${VALUE.on() && now ? `<li class="full"><span>${T("지역", "Region")}</span>${chips(now.map((k) => `<button type="button" data-region="${k}" aria-pressed="${VALUE.isRegion(k)}">${VALUE.regionName(k)}</button>`))}</li>` : ""}`;
    return `<div class="two"><div class="panel"><h3>${T("직접 정하는 것", "What you decide")}</h3><ul class="fix">${mine}</ul>${VALUE.on() ? `<p class="note"><button type="button" class="text" data-view="basis">${T("가격, 할인율, 운송비를 하나씩 고치려면 기준 화면으로", "Edit prices, discount rate or transport one by one on the basis page")}</button></p>` : ""}</div>
      <div class="panel"><h3>${T("저절로 정해진 것", "Set for you")}</h3><ul class="auto">${["paper", "calc", "guess", "mine", "none"].filter((k) => by[k]).map((k) => `<li><i class="${k}"></i><b>${L[k]} ${by[k].length}</b><span>${by[k].map((x) => `${KEY(x.key)} ${esc(typeof S.vals[x.key] === "object" ? D.main(S.vals[x.key]) : show(x.key, S.vals[x.key]))}`).join(", ")}</span></li>`).join("")}</ul></div></div>`;
  }
  function html() {
    if (!S.B) return start();
    const o = S.out, v = VALUE.brief(), P = o?.status === "ok" ? o.streams.product.total : null, wait_ = `<span class="spin"></span>`;
    const K = [[T("제품", "Product"), P === null ? wait_ : yearly(P).split(" ")[0], P === null ? "" : yearly(P).split(" ")[1], P === null ? "" : num(P) + " kg/h", "model"], ...(v ? v.kpi : [])];
    return `<h2>${bi([lab(S.N.get(S.B.process)), S.N.get(S.B.process).label_en || S.N.get(S.B.process).label])}</h2>${o && !["ok", "run"].includes(o.status) ? `<p class="flagline">${T("이 값으로는 풀리지 않습니다.", "These values do not solve.")} ${esc(D.say(o.reason) || o.termination || "")}</p>` : ""}${v?.say ? `<ul class="say">${v.say.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}
      <dl class="kpi">${K.map(([t, x, u, s, to]) => `<div data-view="${to}" class="to"><dt>${t}</dt><dd>${x}${u ? `<i>${u}</i>` : ""}</dd>${s ? `<small>${s}</small>` : ""}</div>`).join("")}</dl>
      <div class="panel pf"><h3>${T("공정도", "Flowsheet")}<button type="button" data-view="flow">${T("크게 보기", "Open")}</button></h3><div class="scroll">${pfdSvg({ width: Math.max(300, $("#view").clientWidth - 90), height: 420 })}</div></div>${decided()}
      <h3 class="g">${T("더 보기", "Go further")}</h3><div class="cards small">${[["tea", T("원가의 구성, 현금흐름, 민감도", "Cost make-up, cash flow, sensitivity")], ["lca", T("온실가스가 어디서 나오는지", "Where the greenhouse gas comes from")], ["opt", T("더 나은 조건과 규모 찾기", "Find better conditions and scale")], ["model", T("흐름표와 물질수지", "Stream table and mass balance")], ["check", T("물질수지, 자유도, 설계 규칙 점검", "Mass balance, degrees of freedom, design rules")], ["cases", T("저장해서 견주고 보고서로 인쇄", "Save, compare, print a report")]].filter(([k]) => ["model"].includes(k) || (VALUE.on() && ["tea", "lca", "opt"].includes(k)) || (panel(k) && shown().includes(panel(k)))).map(([k, t]) => `<button type="button" data-view="${k}"><b>${viewName(k)}</b><span>${t}</span></button>`).join("")}</div>`;
  }
  // 한 번 누르면 경로를 끝까지 정한다
  async function run(id) { const r = R.find((x) => x.id === id); view = "home"; if (acts.some((a) => !a.scale)) await back(0); for (const f of FACET) if (!S.B) await act({ facet: f, value: r[f][0] }); toTop(); }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-go]");
    if (b) { $("#home").scrollTop = 0; scrollTo(0, 0); run(b.dataset.go); }
    else if (e.target.closest("[data-again]")) { view = "home"; back(0); }
    else if (e.target.closest("[data-home-scale]")) { open = D.basis; pick(); const x = $("#sc_v"); x.scrollIntoView({ block: "center" }); x.focus(); }
  });
  return { html, run };
})();
