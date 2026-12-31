"use strict";
// CO2 열화학 자료에만 해당하는 것. 나머지 화면은 build.js 가 폐플라스틱과 같이 쓴다. T, S, num 은 build.js 의 것이고 그릴 때 부른다
const GAS = { CO2: "CO₂", H2: "H₂", CO: "CO", CH4: "CH₄", H2O: "H₂O", CH3OH: ["메탄올", "Methanol"], DME: "DME", C2H4: "C₂H₄", C3H6: "C₃H₆", C4H8: "C₄H₈", C2H6: "C₂H₆", C3H8: "C₃H₈", C5plus: "C₅+", aromatics: ["방향족", "Aromatics"], C2H5OH: ["에탄올", "Ethanol"] };
const ga = (w) => { const k = w.charCodeAt(w.length - 1) - 44032; return w + (k >= 0 && k < 11172 && k % 28 ? "이" : " 가"); };      // 받침이 있으면 "이"
const gas = (c) => { const g = GAS[c] || c; return Array.isArray(g) ? T(...g) : g; };
const pct = (x) => +(x * 100).toFixed(1) + " %";
const D = {
  value: "co2", data: "data/co2/", api: "api/solve/co2", apps: [], lab: false, basis: "feed_co2_kg_h", scale: 80, first: ["feed_co2_kg_h", "T_C", "P_bar", "conversion_co2", "selectivity"],
  title: () => T("CO₂ 열화학 지식그래프 기반 모델링", "Knowledge-graph-based modeling of thermochemical CO₂ conversion"),
  start: () => [T("CO₂ 로 만들 제품을 고르세요", "Choose what to make from CO₂"), T("고르면 끝입니다. 논문 사례 하나의 반응 조건으로 재순환을 닫은 공정을 풀어 보여 줍니다. 방법부터 골라도 됩니다.", "That is all you need to do. The process with its recycle closed is solved at the conditions of one paper. You can also start from the method.")],
  FACET: ["reactant", "process", "product"],
  facetName: (f) => ({ reactant: T("CO₂ 와 반응할 원료", "Reactant with CO₂"), process: T("전환 방법", "Method"), product: T("제품", "Product") })[f],
  KEY: (k) => k.startsWith("selectivity.") ? `${gas(k.slice(12))} ${T("선택도", "selectivity")}` : ({ feed_co2_kg_h: T("CO₂ 투입량", "CO₂ feed"), ratio_reactant_co2: T("반응기 입구의 반응물/CO₂", "Reactant/CO₂ at reactor inlet"), T_C: T("반응 온도", "Reaction temperature"), P_bar: T("반응 압력", "Reaction pressure"), conversion_co2: T("한 번 통과 CO₂ 전환율", "Single-pass CO₂ conversion"), selectivity: T("선택도 (탄소 기준)", "Selectivity (carbon)"), T_sep_C: T("분리기 온도", "Separator temperature"), purge_fraction: T("퍼지 비율", "Purge fraction"), product_recovery: T("제품 회수율", "Product recovery"), reactant: T("반응물", "Reactant") })[k],
  UNIT: { feed_co2_kg_h: "kg/h", ratio_reactant_co2: "mol/mol", T_C: "°C", P_bar: "bar", T_sep_C: "°C" },
  pc: (k) => ["conversion_co2", "purge_fraction", "product_recovery"].includes(k) || k.startsWith("selectivity."),
  object: (x) => Object.entries(x).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${gas(k)} ${pct(v)}`).join(", "),
  main: (x) => { const [k, v] = Object.entries(x).sort((a, b) => b[1] - a[1])[0]; return `${gas(k)} ${pct(v)}`; },
  SRC: { "출처 없는 가정": "Assumption without a source", "연구의 비교 기준": "Basis of this study", "평형 계산": "Equilibrium calculation" },
  srcEn: (t) => t,
  // 미리 푼 답은 논문 사례마다 하나. 사례의 값과 나머지 기준값이 그대로일 때만 쓴다
  storedKey(s) {
    const c = s.B.cases.find((x) => x.id === s.case), base = Object.fromEntries(s.B.slots.map((x) => [x.key, x.value]));
    return Object.entries({ ...base, ...c.inputs }).every(([k, v]) => same(v, s.vals[k])) ? c.id : null;
  },
  // 모델이 영어로 말하는 까닭과 주의를 옮긴다. 모르는 문장은 그대로 둔다
  say(t) {
    if (!t || en) return t;
    const hint = (h) => h ? " " + h.replace(/^\. (Recycled by-product counts as well\. )?/, "").replace(/Possible with /, "이렇게 하면 풀립니다: ").replace(/purge_fraction of at least ([\d.]+)/g, (_, x) => `퍼지 비율 ${pct(+x)} 이상`).replace(/(\S+) selectivity of at most ([\d.]+)/g, (_, k, x) => `${gas(k)} 선택도 ${pct(+x)} 이하`).replace(/ or with /g, ", 또는 ").replace(/No purge makes it possible: lower conversion_co2 or change T_C, P_bar or the ratio.*/, "가스를 빼내는 것으로는 안 되고 전환율, 온도, 압력, 원료 비를 바꿔야 합니다") + "." : "";
    return [
      [/^(\S+) is beyond chemical equilibrium already in a single pass of CO2 and H2 at ([\d.]+) C, ([\d.]+) bar with conversion ([\d.]+) \(ln[^)]*\)\.?(.*)$/s, (m) => `${ga(gas(m[1]))} 재순환 없이 한 번 통과에서도 화학 평형을 넘습니다 (${m[2]} °C, ${m[3]} bar, 전환율 ${pct(+m[4])}).${hint(". " + m[5].trim())}`],
      [/^(\S+) is beyond chemical equilibrium: at ([\d.]+) C, ([\d.]+) bar and this reactor inlet the requested products allow a conversion of ([\d.]+), ([\d.]+) was requested \(ln Q\/K = [^)]*\)(; within the uncertainty of the formation enthalpies, so solved)?(.*)$/, (m) => m[6] ? `${ga(gas(m[1]))} 화학 평형을 조금 넘습니다. 물성값의 오차 안이라 풀었습니다.` : `${ga(gas(m[1]))} 화학 평형을 넘습니다. ${m[2]} °C, ${m[3]} bar 에서 이 제품 비로는 전환율 ${pct(+m[4])} 까지인데 ${pct(+m[5])} 를 넣었습니다.${hint(m[7])}`],
      [/^by-products fill (\d+) % of the reactor feed \((\S+) most\)/, (m) => `부산물이 반응기 입구의 ${m[1]} % 를 차지합니다 (${gas(m[2])} 가 가장 많음).`],
      [/^CH4 and CO2 react 1:1 here/, () => "메탄과 CO₂ 가 1:1 로 반응한다고 봅니다. 실제로는 역수성가스 전환 반응으로 물이 생기고 H₂/CO 가 낮아지며 탄소가 쌓일 수 있습니다."],
      [/^by-product (.+) returns to the reactor and slows its own formation\. conversion_co2 ([\d.]+) is the single-pass value, ([\d.]+) holds in the loop/, (m) => `되돌아온 부산물이 다시 반응합니다: ${m[1].replace(/(\S+) \(([-\d.e]+) of the converted CO2 in a single pass, ([-\d.e]+) in the loop\)/g, (_, k, a, b) => `${gas(k)} 선택도가 한 번 통과 ${pct(+a)} 에서 재순환 안 ${pct(+b)} 로`).replace(/ and /g, ", ")} 바뀝니다. CO₂ 전환율은 한 번 통과 ${pct(+m[2])}, 재순환 안에서는 ${pct(+m[3])} 입니다.`],
      [/^the other products alone use up/, () => "CO 말고 다른 제품만으로도 입구의 반응물이 모자랍니다. 원료 비를 늘리거나 전환율을 줄이세요."],
      [/^the recycle calculation did not settle/, () => "재순환 계산이 수렴하지 않았습니다."],
      [/^C5plus is calculated as n-octane/, () => "C₅+ 는 n-옥테인으로 계산했습니다."],
      [/^aromatics is calculated as p-xylene/, () => "방향족은 파라자일렌으로 계산했습니다."],
      [/^nothing condenses at T_sep_C/, () => "분리기 온도에서 응축하는 것이 없어 제품은 넣은 회수율로만 나눕니다."],
      [/^no steady state/, () => "재순환 가스에 빠져나갈 길이 없는 성분이 있어 정상 상태가 없습니다. 퍼지 비율을 늘리세요."],
      [/^no practical steady state: the recycle would be (\d+) times/, (m) => `재순환량이 원료의 ${m[1]} 배가 됩니다. 퍼지 비율이나 전환율을 늘리세요.`],
      [/^the requested conversion and products need ([\d.]+) mol \S+ per mol CO2, more than the ([\d.]+)/, (m) => `이 전환율과 제품에는 CO₂ 1 mol 당 반응물 ${m[1]} mol 이 드는데 입구에 ${m[2]} mol 만 있습니다.`],
      [/^the products would partly condense/, () => "이 온도와 압력에서는 제품이 반응기 안에서 응축합니다. 모델의 반응기는 기체만 다룹니다."],
      [/^T_sep_C must be below T_C/, () => "분리기 온도는 반응 온도보다 낮아야 합니다."],
    ].reduce((a, [q, f]) => a || (q.exec(t) && f(q.exec(t))), null) || t;
  },
  kind: (tag, e) => tag === "R101" ? "bed" : tag === "G101" ? "sorber" : PFD.kind(tag, e),
  sides: (k) => ({ up: k === "purge" ? 2 : 0, right: k === "byproduct", down: k === "water" || k === "byproduct" }),
  flows: (k, s, f, o) => o[{ feed: "co2_feed", feed_h2: "reactant_feed", feed_ch4: "reactant_feed", product: "product", recycle: "recycle", purge: "purge" }[k]],
  name: (k) => ({ co2_feed: T("CO₂ 원료", "CO₂ feed"), reactant_feed: S.B.flags.reactant === "H2" ? T("수소 원료", "Hydrogen feed") : T("메탄 원료", "Methane feed"), reactor_in: T("반응기 입구", "Reactor in"), reactor_out: T("반응기 출구", "Reactor out"), vapour: T("분리기 가스", "Separator gas"), liquid: T("분리기 액", "Separator liquid"), organic: T("분리기 기름", "Separator oil"), recycle: T("재순환 가스", "Recycle"), purge: T("퍼지 가스", "Purge"), product: T("제품", "Product"), residue: T("물, 녹은 가스, 부산물", "Water, dissolved gas, by-products") })[k] || k,
  model(o, u, s, end) {
    const Q = o.streams;
    return {
      U: [u("K101", "compressor", "압축", "Compress"), u("H101", "heater", "가열", "Heat"), u("R101", "bed", "반응", "React", `${num(Q.reactor_out.T_C)} °C`), u("E201", "exchanger", "냉각", "Cool"), u("V201", "drum", "분리", "Separate"), u("K201", "compressor", "재순환 압축", "Recycle")],
      X: [end("co2_feed", null, "K101", { feed: true }), end("reactant_feed", null, "K101"), { id: "fresh", label: "", source: "K101", target: "H101", w: 3 }, s("reactor_in", "H101", "R101"), s("reactor_out", "R101", "E201"), s("reactor_out", "E201", "V201", { id: "cooled" }), s("recycle", "V201", "K201", { id: "gas" }), end("recycle", "K201", "H101", { recycle: true }), end("product", "V201", null, { main: true }), end("purge", "V201", null, { up: 2 }), end("residue", "V201", null, { down: true })],
      C: Object.fromEntries(o.components.map((c) => [c, gas(c)])),
      head: T("공정도의 장치를 묶어 줄인 모델입니다. 분리기와 제품 회수는 하나로 그렸습니다. 선이 굵을수록 흐름이 큽니다.", "A lumped version of the flowsheet. Separation and product recovery are drawn as one unit. Thicker lines carry more flow."),
      foot: `${o.warnings.map((w) => esc(D.say(w).replace(/\.?$/, "."))).join(" ")} ${T("반응기 온도는 일정하다고 보고, 제품 회수는 넣은 비율로 나눕니다. 수소와 메탄은 30 bar 로 들어온다고 가정했습니다. 증류와 막에 드는 에너지, 열 회수는 넣지 않았습니다.", "Isothermal reactor, product recovery as a given share, hydrogen and methane supplied at 30 bar (assumed). Energy for distillation or membranes and heat recovery are not included.")}`,
    };
  },
  facts(o) {
    // 논문의 한 번 통과 값과 재순환을 닫은 답은 다르다. 되돌아온 부산물이 제 생성을 늦추기 때문이다. 둘을 나란히 적는다
    const Q = o.streams, v = S.vals, X = o.equilibrium?.conversion_same_products, free = o.equilibrium?.conversion_free_products, x = o.conversion_in_loop ?? v.conversion_co2, [k] = Object.entries(v.selectivity).sort((a, b) => b[1] - a[1])[0], y = o.selectivity_in_loop?.[k];
    const both = (a, b) => `${pct(a)} → ${pct(b)}`;
    return [[T("제품", "Product"), num(Q.product.total) + " kg/h"], [T("재순환 가스", "Recycle"), num(Q.recycle.total) + " kg/h"], [T("전체 CO₂ 전환율", "Overall CO₂ conversion"), pct(o.conversion_overall)], [T("CO₂ 전환율: 논문의 한 번 통과 → 재순환 안", "CO₂ conversion: paper, single pass → in the loop"), both(v.conversion_co2, x)], ...(y ? [[T(`${gas(k)} 선택도: 논문의 한 번 통과 → 재순환 안`, `${gas(k)} selectivity: paper, single pass → in the loop`), both(v.selectivity[k], y)]] : []), ...(X ? [[T("평형 한계: 이 제품 비를 지킬 때", "Equilibrium limit at this product split"), `${pct(X)}${free ? `<small>${T(`제품 비를 풀어 주면 ${pct(free)}`, `${pct(free)} with a free split`)}${x > X ? T(". 넘은 폭은 물성값의 오차 안", "; the excess is within property error") : ""}</small>` : ""}`]] : []), [T("압축 전력", "Compression power"), num(o.power_kW) + " kW"]];
  },
  // 이 앱이 푸는 것과 풀지 못하는 것
  map: "map.json", mapName: () => T("CO₂ 제품 전체", "All CO₂ products"),
  mapHtml(m) {
    const st = { industrial: T("상업", "industrial"), pilot: T("실증", "pilot"), lab: T("실험실", "laboratory") }, way = { one_step: T("한 단계", "one step"), via_CO: T("CO 를 거침", "via CO"), via_methanol: T("메탄올을 거침", "via methanol"), via_ethylene_carbonate: T("에틸렌카보네이트를 거침", "via ethylene carbonate"), via_formate: T("포름산염을 거침", "via formate") };
    const kind = { yes: T("기체 순환 모델로 풀 수 있음, 아직 자료 없음", "Fits the gas loop model, no data yet"), liquid: T("액상 모델이 있어야 함", "Needs a liquid-phase model"), solid: T("고체 모델이 있어야 함", "Needs a solids model") };
    const t = (x, k) => sub(esc(x[k + (en ? "_en" : "_ko")])), sub = (x) => x.replace(/([A-Za-z)])(\d+)(?![\d-])/g, "$1<sub>$2</sub>"), name = (x) => bi([x.name_ko, x.name_en].map((n) => n.replace(/CO2/g, "CO₂"))), of = Object.fromEntries(m.products.map((x) => [x.id, x]));
    const link = (d, title, text) => doi(d).replace("<a ", `<a title="${esc(title + ", " + d)}" `).replace(/>[^<]*<\/a>/, `>${text}</a>`);
    const table = (cap, head, rows) => `<div class="scroll"><table><caption>${cap}</caption><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
    const go = (x) => { const r = R.find((q) => q.id === x.route); return r ? `<button type="button" class="go" data-facet="product" data-value="${esc(r.product[0])}">${T("풀기", "Solve")}</button>` : `<b>${kind[x.model]}.</b>${x.model === "yes" ? "" : " " + t(x, "why")}`; };
    const list = [...m.products].sort((a, b) => !!b.route - !!a.route), n = list.filter((x) => R.some((r) => r.id === x.route)).length;
    return table(T(`<b>열과 촉매로 CO₂ 에서 만드는 제품 ${list.length} 가지.</b> 이 앱은 ${n} 가지를 풉니다. 언어 모델이 정리했고 사람이 확인하지 않았습니다. * 는 논문에서 읽지 않은 일반적인 조건입니다.`, `<b>${list.length} products made from CO₂ by heat and catalysts.</b> This app solves ${n}. Compiled by a language model, not checked by a person. * marks typical conditions not read in the cited paper.`),
        [T("제품", "Product"), T("반응", "Reaction"), T("조건", "Conditions"), T("거치는 길", "Steps"), T("단계", "Status"), T("이 앱", "This app"), T("논문", "Paper")],
        list.map((x) => [name(x), sub(esc(x.reaction)).replace(/-&gt;/g, "→"), `${esc(x.T_C)} °C, ${esc(x.P_bar)} bar${x.cond_basis === "general" ? " *" : ""}`, x.steps.map((k) => way[k]).join(", "), st[x.status], go(x), link(x.doi, x.doi_title, T("논문", "Paper"))]))
      + table(T("<b>CO₂ 가 반응기에 들어오는 방식.</b> 이 앱이 푸는 경로는 모두 '포집 후 전환' 입니다. 포집을 마친 순수한 CO₂ 에서 시작하고 포집 공정은 넣지 않았습니다.", "<b>How CO₂ reaches the reactor.</b> Every route solved here is of the kind 'capture, then convert': it starts from pure, captured CO₂ and leaves the capture plant out."),
      [T("방식", "Way"), T("뜻", "Meaning"), T("알려진 제품", "Products shown"), T("단계", "Status"), T("이 모델에서 빠지는 것", "What this model misses"), T("논문", "Papers")],
      m.entry.map((x) => [name(x), t(x, "definition"), x.products.map((k) => sub(esc(of[k][en ? "name_en" : "name_ko"].replace(/ \(.*/, "")))).join(", "), st[x.status], t(x, "why"), x.papers.map((q, i) => link(q.doi, q.title, T(`논문 ${i + 1}`, `Paper ${i + 1}`))).join("<br>")]))
      + (m.ways ? table(T("<b>열화학이 아닌 길과, 순수한 CO₂ 를 쓰지 않는 길.</b> 이 앱의 모델로는 풀리지 않습니다. 단계는 논문 초록에 적힌 것입니다.", "<b>Ways other than heat, or without pure CO₂.</b> The model of this app does not solve them. Status as stated in the abstracts."),
      [T("제품", "Product"), T("들어오는 방식", "How CO₂ arrives"), T("전환 방식", "Driven by"), T("단계", "Status"), T("풀리지 않는 까닭", "Why not solved"), T("논문", "Paper")],
      m.ways.filter((w) => w.read !== "v1").map((w) => [sub(esc(w[en ? "name_en" : "name_ko"] || of[w.product][en ? "name_en" : "name_ko"])), { separated: T("포집 후", "captured first"), bound: T("포집제에 붙은 채로", "bound to the capture agent"), dilute: T("묽은 기체 그대로", "dilute gas as it is") }[w.entry],
        { thermochemical: T("열", "heat"), electrochemical: T("전기", "electricity"), biological: T("미생물", "microbes"), photochemical: T("빛", "light") }[w.drive], st[w.status], t(w, "reason"), link(w.doi, w.title, T("논문", "Paper"))])) : "");
  },
  examples: [["CO2|H2|methanol", "수소와 반응", "With hydrogen"], ["CO2|H2|DME", "수소와 반응, 메탄올을 거침", "With hydrogen, via methanol"], ["CO2|H2|methane", "수소와 반응", "With hydrogen"]],
  demo: [
    () => [{ facet: "product", value: R.find((r) => r.id === "CO2|H2|methanol").product[0] }, 2600], () => [{ node: S.B.process.slice(0, -1) + "U/R101" }, 2200], () => [{ node: S.B.process.slice(0, -1) + "U/F101" }, 2200],
    () => [{ case: "M04" }, 4500],
  ],
};
