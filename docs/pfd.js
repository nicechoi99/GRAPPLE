"use strict";
// 공정도: 장치와 흐름의 이음만 받아 자리를 스스로 정해 PFD 로 그린다. 공정도와 풀린 모델이 같이 쓴다
// units: [{id, tag, name, kind, note}]   streams: [{id, label, source, target, recycle, main, value, w}]
// 규칙 (저자 논문 공정도): 입구가 둘 이상이면 삼각형 혼합기의 평평한 밑면으로 모은다. 되돌리는 흐름은 위나 아래 통로로 돈다. 장치는 네모가 아니라 모양으로 그린다
const PFD = (() => {
  const INK = "#14202e", HOT = "#e4572e", P = 'stroke="#14202e" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"';
  // [반 너비, 반 높이, 그림]
  const KIND = {
    reactor: [27, 36, `<path d="M0-46V-36M-8-46H8" fill="none" ${P}/><path d="M-27-24q0-12 27-12t27 12V24q0 12-27 12T-27 24z" fill="#cfe6f5" ${P}/><path d="M-27-6H27" stroke="#5f93b0" stroke-width="1.2" stroke-dasharray="4 3"/><path d="M0-36V14M0 14q-7-9-14 0 7 9 14 0 7-9 14 0-7 9-14 0" fill="#fff" ${P}/>`],
    tank: [27, 34, `<path d="M0-44V12M-8-44H8" fill="none" ${P}/><path d="M-27-30V20q0 14 27 14T27 20V-30" fill="#dfeaf6" ${P}/><path d="M-27-16H27" stroke="#5f93b0" stroke-width="1.2" stroke-dasharray="4 3"/><path d="M0 12q-7-9-14 0 7 9 14 0 7-9 14 0-7 9-14 0" fill="#fff" ${P}/>`],
    drum: [17, 36, `<path d="M-17-25a17 11 0 0 1 34 0V25a17 11 0 0 1-34 0z" fill="#ffe9bd" ${P}/><path d="M-17 7q8.500-6 17 0t17 0" fill="none" stroke="#a87a1c" stroke-width="1.5"/>`],
    bed: [17, 36, `<path d="M-17-25a17 11 0 0 1 34 0V25a17 11 0 0 1-34 0z" fill="#cfe6f5" ${P}/><path d="M-17-14H17M-17 16H17" stroke="#5f93b0" stroke-width="1.2"/><path d="M-17 4L1-14M-17 16L13-14M-5 16L17-6M7 16L17 6" fill="none" stroke="#5f93b0" stroke-width="1.2"/>`],
    sorber: [17, 36, `<path d="M-17-25a17 11 0 0 1 34 0V25a17 11 0 0 1-34 0z" fill="#ffe9bd" ${P}/><path d="M-17-14H17M-17 16H17" stroke="#a87a1c" stroke-width="1.2"/><path d="M-17 4L1-14M-17 16L13-14M-5 16L17-6M7 16L17 6" fill="none" stroke="#a87a1c" stroke-width="1.2"/>`],
    film: [17, 36, `<path d="M-17-25a17 11 0 0 1 34 0V25a17 11 0 0 1-34 0z" fill="#ffe9bd" ${P}/><path d="M-9-24V24M9-24V24M0-34V24" fill="none" stroke="#a87a1c" stroke-width="1.5"/>`],
    column: [15, 48, `<path d="M-15-38a15 10 0 0 1 30 0V38a15 10 0 0 1-30 0z" fill="#d9ecd3" ${P}/><path d="M-15-24H9M15-12H-9M-15 0H9M15 12H-9M-15 24H9" stroke="#56844a" stroke-width="1.5"/>`],
    exchanger: [20, 20, `<circle r="20" fill="#fff" ${P}/><path d="M-20 0H-10L-4-10 4 10 10 0H20" fill="none" ${P}/>`],
    heater: [20, 20, `<circle r="20" fill="#ffe0d6" ${P}/><path d="M-20 0H-10L-4-10 4 10 10 0H20" fill="none" ${P}/>`],
    filter: [30, 27, `<path d="M-30-12V27H30V-12" fill="none" stroke="#14202e" stroke-width="3.500"/><circle cy="4" r="17" fill="#e6eae9" ${P}/><path d="M0-13V21M-17 4H17" stroke="#7d8f90" stroke-width="1.2"/>`],
    dryer: [34, 17, `<rect x="-34" y="-14" width="68" height="28" rx="6" fill="#ece4f3" ${P}/><path d="M-20-14V14M20-14V14" ${P}/><circle cx="-20" cy="18" r="4" fill="#fff" ${P}/><circle cx="20" cy="18" r="4" fill="#fff" ${P}/>`],
    compressor: [22, 22, `<path d="M-22-10V10L22 22V-22z" fill="#e6eae9" ${P}/>`],
    splitter: [9, 9, `<circle r="9" fill="#fff" ${P}/>`]
  };
  const kind = (tag, en) => /splitter/i.test(en) ? "splitter" : /compressor/i.test(en) ? "compressor" : /precipit/i.test(en) ? "tank" : /filter/i.test(en) ? "filter" : /dryer/i.test(en) ? "dryer" : /condenser|cooler|exchanger/i.test(en) ? "exchanger" : /heater/i.test(en) ? "heater" : /column/i.test(en) ? "column" : /short-path/i.test(en) ? "film" : /reactor/i.test(en) ? "reactor" : "drum";
  const wide = (s, f = 14) => [...s].reduce((z, c) => z + (c.charCodeAt(0) > 0x2e80 ? f * .94 : f * .56), 0);
  const fold = (s, max) => s.split(" ").reduce((L, w) => { const t = L.length ? L.at(-1) + " " + w : w; if (L.length && wide(t) <= max) L[L.length - 1] = t; else L.push(w); return L; }, []);

  function layout(U, S) {
    const by = new Map(U.map((u) => [u.id, u])), fwd = S.filter((s) => s.source && s.target && !s.recycle), kids = (id) => fwd.filter((s) => s.source === id).map((s) => s.target);
    const cell = new Map(), used = (c, r) => [...cell.values()].some((p) => p[0] === c && p[1] === r);
    // 가운데 줄: 원료에서 제품까지 가장 긴 길
    const goal = S.find((s) => s.main)?.source, road = (id, seen) => { if (id === goal) return [id]; let best = null; for (const k of kids(id)) if (!seen.has(k)) { const p = road(k, new Set([...seen, k])); if (p && (!best || p.length >= best.length)) best = [id, ...p]; } return best; };
    const main = road(U[0].id, new Set([U[0].id])) || [U[0].id];
    main.forEach((id, i) => cell.set(id, [i, 0]));
    const over = (u) => ["drum", "film", "column"].includes(u.kind);
    const put = (id) => {
      const [c, r] = cell.get(id), K = kids(id).filter((k) => !cell.has(k)), cool = (k) => ["exchanger", "heater"].includes(by.get(k).kind);
      K.sort((a, b) => cool(a) - cool(b));
      for (const k of K) {
        const want = r === 0 ? ((over(by.get(id)) && cool(k)) || by.get(k).kind === "compressor" ? [[c, -1], [c, 1]] : [[c, 1], [c, -1]]) : cool(k) && K.length > 1 ? [[c - 1, r], [c + 1, r]] : [];
        let q = want.find((p) => !used(...p));
        if (!q) { let x = c + 1; while (used(x, r || 1)) x++; q = [x, r || 1]; }
        cell.set(k, q);
      }
      K.forEach(put);
    };
    main.forEach(put);
    // 다른 원료가 들어오는 장치: 이어지는 장치의 왼쪽 아래
    U.forEach((u) => { const t = !cell.has(u.id) && kids(u.id).find((k) => cell.has(k)); if (t) { const c = Math.max(0, cell.get(t)[0] - 1), r = [1, -1, 2].find((q) => !used(c, q)); if (r) cell.set(u.id, [c, r]); } });
    U.forEach((u) => { if (!cell.has(u.id)) { let x = main.length; while (used(x, 0)) x++; cell.set(u.id, [x, 0]); } });
    return { cell, main };
  }

  function draw(units, streams, o = {}) {
    if (!units.length) return "";
    const by = new Map(units.map((u) => [u.id, u])), S = streams.map((s) => ({ ...s })), { cell } = layout(units, S);
    const row = (id) => cell.get(id)[1], col = (id) => cell.get(id)[0], cols = Math.max(...[...cell.values()].map((p) => p[0])) + 1;
    // 아래 줄 장치로 위에서 떨어지는 흐름은 혼합기 없이 꼭대기로
    const drop = (s) => s.source && s.target && row(s.target) === 1 && row(s.source) === 0;
    const lift = (s) => s.source && s.target && row(s.target) === -1 && row(s.source) === 0 && col(s.source) === col(s.target);
    const into = (id) => S.filter((s) => s.target === id && !drop(s) && !lift(s)), mixed = (id) => into(id).length > 1;
    // 칸 너비: 혼합기 자리를 더한다
    const text = new Map(units.map((u) => [u.id, fold(u.name, 104)])), X = [], step = 114;
    let x = 0;
    for (let c = 0; c < cols; c++) { if (c) x += step; if (units.some((u) => col(u.id) === c && mixed(u.id))) x += c ? 42 : 0; X.push(x); }
    const at = new Map(units.map((u) => [u.id, [X[col(u.id)], row(u.id) * 190]])), hw = (id) => KIND[by.get(id).kind][0], hh = (id) => KIND[by.get(id).kind][1];
    const busy = new Map(units.map((u) => [u.id, new Set()])), out = [], line = [], box = [];
    const say = (t, tx, ty, an, c = INK, b = 600, f = 14) => { const w = wide(t, f), l = an === "middle" ? tx - w / 2 : an === "end" ? tx - w : tx; box.push([l, ty - f, l + w, ty + 4]); return `<text x="${tx}" y="${ty}" text-anchor="${an}" font-size="${f}" font-weight="${b}" fill="${c}">${o.esc(t)}</text>`; };
    const label = (s, tx, ty, an, c) => say(s.label, tx, ty, an, c) + (s.value ? say(s.value, tx, ty + 18, an, c, 800, 15) : "");
    const pipe = (p, s) => line.push([p.filter((q, i) => !i || Math.abs(q[0] - p[i - 1][0]) + Math.abs(q[1] - p[i - 1][1]) > .5), s]);
    // ---- 나가는 쪽: 어느 변에서 나갈지
    const side = new Map(), take = (id, d) => busy.get(id).add(d);
    S.forEach((s) => { if (lift(s)) { side.set(s, "up"); take(s.source, "up"); take(s.target, "down"); } else if (drop(s)) { side.set(s, "down"); take(s.source, "down"); take(s.target, "up"); } });
    S.filter((s) => s.source && s.target && !s.recycle && !side.has(s)).forEach((s) => { const d = col(s.target) > col(s.source) ? "right" : "left"; side.set(s, d); take(s.source, d); take(s.target, d === "right" ? "left" : "right"); });
    units.forEach((u) => { if (mixed(u.id)) take(u.id, "left"); });
    S.filter((s) => s.main).forEach((s) => { side.set(s, busy.get(s.source).has("right") ? "down" : "right"); take(s.source, side.get(s)); });
    S.filter((s) => s.source && !s.target && !side.has(s)).sort((a, b) => !!b.right - !!a.right || !!a.up - !!b.up).forEach((s) => { const b = busy.get(s.source), d = s.right && !b.has("right") ? "right" : s.up && !b.has("up") ? "up" : s.up === 2 ? "up2" : !s.up && !b.has("down") ? "down" : s.down ? "down2" : !b.has("right") ? "right" : !b.has("down") ? "down" : !b.has("up") ? "up" : "down2"; side.set(s, d); take(s.source, d.replace("2", "")); });
    const free = (id) => ![...cell.values()].some((p) => p[1] === row(id) && p[0] < col(id));
    const rec = S.filter((s) => s.recycle && !side.has(s) && s.source && s.target);
    rec.forEach((s) => { const b = busy.get(s.source), r = row(s.source); const d = r === -1 ? (free(s.source) && !b.has("left") ? "left" : "up") : r === 1 && !b.has("left") && free(s.source) ? "left" : r === 0 && !b.has("down") ? "down" : r === 1 ? "down" : "down2"; side.set(s, d); take(s.source, d.replace("2", "")); });
    // ---- 통로: 되돌리는 흐름이 도는 높이. 짧은 것을 안쪽에
    const rows = [...cell.values()].map((p) => p[1]), top = Math.min(...rows) * 190 - 78, low = Math.max(...rows) * 190 + (S.some((s) => side.get(s)?.startsWith("down") && !s.target) || Math.max(...rows) === 1 ? 118 : 104);
    const above = rec.filter((s) => row(s.source) === -1), below = rec.filter((s) => row(s.source) !== -1), span = (s) => Math.abs(col(s.source) - col(s.target));
    above.sort((a, b) => (side.get(a) === "up") - (side.get(b) === "up") || span(a) - span(b)); below.sort((a, b) => span(a) - span(b));
    const lane = new Map(); let k = 0;
    above.forEach((s) => lane.set(s, side.get(s) === "left" ? at.get(s.source)[1] : top - 24 * k++)); below.forEach((s, i) => lane.set(s, side.get(s) === "left" ? at.get(s.source)[1] : low + 24 * i));
    // ---- 들어가는 쪽
    const port = new Map();
    units.forEach((u) => {
      const [ux, uy] = at.get(u.id), I = into(u.id), L = ux - hw(u.id);
      if (I.length < 2) { I.forEach((s) => port.set(s, { x: L, y: uy, dir: "left" })); return; }
      const t = I.filter((s) => lane.has(s) && lane.get(s) < uy).sort((a, b) => lane.get(a) - lane.get(b)), b = I.filter((s) => lane.has(s) && lane.get(s) >= uy).sort((p, q) => lane.get(p) - lane.get(q)), f = I.filter((s) => !lane.has(s) && s.source), n = I.filter((s) => !s.source);
      n.sort((p, q) => !!q.feed - !!p.feed);
      const first = f.length === 0, mid = first ? n : f, drops = first ? [] : n, all = [...t, ...drops, ...mid, ...b], gap = 19, at0 = first ? (all.length - 1) / 2 : all.indexOf(f[0]), H = gap * (Math.max(at0, all.length - 1 - at0) + .5) + 3, tip = L - 26, base = tip - 25;
      // 앞 장치에서 오는 흐름이 꺾이지 않게 그 자리를 장치와 같은 높이에 둔다
      const c = uy;
      out.push(`<path d="M${base},${c - H} V${c + H} L${tip},${c} z" fill="#f1f4f3" ${P}/>`); box.push([base, c - H, tip, c + H]);
      line.push([[[tip, c], [L, uy]], { w: o.w ? Math.max(...all.map((s) => s.w || 0)) : 0 }]);
      all.forEach((s, i) => port.set(s, { x: base, y: c + gap * (i - at0), dir: t.includes(s) ? "top" : b.includes(s) ? "bottom" : drops.includes(s) ? "drop" : "left", k: t.includes(s) ? t.length - t.indexOf(s) : b.includes(s) ? b.indexOf(s) + 1 : drops.indexOf(s) + 1, n: t.length }));
    });
    // ---- 선
    const exit = (s) => { const [ux, uy] = at.get(s.source), w = hw(s.source), h = hh(s.source), d = side.get(s), v = d.slice(0, 2), many = S.filter((q) => q.source === s.source && side.get(q)?.startsWith(v)), straight = (q) => lift(q) || (drop(q) && col(q.source) === col(q.target)), i = many.indexOf(s), off = many.length < 2 || straight(s) ? 0 : many.some(straight) ? 13 : (i - (many.length - 1) / 2) * 24; return d === "right" ? [ux + w, uy] : d === "left" ? [ux - w, uy] : v === "up" ? [ux + off, uy - h] : [ux + off, uy + h]; };
    const fall = new Map();
    S.forEach((s) => {
      if (!s.source) {
        const q = port.get(s);
        if (!q) { const [ux, uy] = at.get(s.target); pipe([[ux, uy - hh(s.target) - 34], [ux, uy - hh(s.target)]], s); out.push(label(s, ux, uy - hh(s.target) - 42, "middle")); return; }
        if (q.dir === "drop") { const px = q.x - 16 - 20 * (q.n + q.k - 1), py = at.get(s.target)[1] - 86; pipe([[px, py], [px, q.y], [q.x, q.y]], s); out.push(label(s, px, py - 8 - (s.value ? 18 : 0), "middle")); return; }
        pipe([[q.x - 58, q.y], [q.x, q.y]], s); out.push(s.value ? say(`${s.label} ${s.value}`, q.x - 64, q.y + 5, "end", INK, s.feed ? 800 : 600) : say(s.label, q.x - 64, q.y + 5, "end", INK, s.feed ? 800 : 600)); return;
      }
      const e = exit(s), d = side.get(s);
      if (!s.target) {
        const c = s.main ? "#0a625e" : INK;
        if (d === "right") { pipe([e, [e[0] + 46, e[1]]], s); const L = fold(s.label, 112), y = e[1] + (s.value ? -3 : 5); L.slice(0, -1).reverse().forEach((t, i) => out.push(say(t, e[0] + 53, y - 17 * (i + 1), "start", c))); out.push(label({ ...s, label: L.at(-1) }, e[0] + 53, y, "start", c)); return; }
        if (d.startsWith("up")) { pipe([e, [e[0], e[1] - 32]], s); const last = d === "up2" || ![...cell.values()].some((q) => q[1] === row(s.source) && q[0] > col(s.source)); fold(s.label, 126).reverse().forEach((t, i) => out.push(last ? say(t, e[0] + 9, e[1] - 12 - 17 * i, "start", c) : say(t, e[0], e[1] - 40 - 17 * i, "middle", c))); return; }
        const many = S.filter((q) => q.source === s.source && side.get(q)?.startsWith("down")).length > 1, n = fold(s.label, 126), right = many && e[0] > at.get(s.source)[0];
        pipe([e, [e[0], e[1] + 32]], s); n.forEach((t, i) => out.push(say(t, many ? e[0] + (right ? -8 : 8) : e[0], e[1] + 47 + 17 * i, many ? (right ? "start" : "end") : "middle", c))); if (s.value) out.push(say(s.value, e[0], e[1] + 47 + 17 * n.length, many ? (right ? "start" : "end") : "middle", c, 800, 15)); return;
      }
      if (drop(s)) { const [tx, ty] = at.get(s.target), n = fall.get(s.target) || 0, px = tx + n * 14; fall.set(s.target, n + 1); const m = ty - hh(s.target) - (n ? 46 + 14 * n : 24); pipe(Math.abs(e[0] - px) < 1 ? [e, [px, ty - hh(s.target)]] : [e, [e[0], m], [px, m], [px, ty - hh(s.target)]], s); return; }
      if (lift(s)) { const [tx, ty] = at.get(s.target); pipe([e, [tx, ty + (by.get(s.target).kind === "compressor" ? 16 : hh(s.target))]], s); return; }
      const q = port.get(s) || { x: at.get(s.target)[0] + hw(s.target), y: at.get(s.target)[1], dir: "left" };
      if (!lane.has(s)) { if (side.get(s) === "left") { pipe([e, [at.get(s.target)[0] + hw(s.target), at.get(s.target)[1]]], s); return; } const m = q.x - 9; pipe(Math.abs(e[1] - q.y) < .6 ? [e, [q.x, q.y]] : [e, [m, e[1]], [m, q.y], [q.x, q.y]], s); return; }
      const y = lane.get(s), px = q.dir === "left" ? q.x - 14 : q.x - 16 - 14 * (q.k - 1);
      pipe([e, [e[0], y], [px, y], [px, q.y], [q.x, q.y]], s);
      if (s.label) out.push(label(s, (Math.min(e[0], at.get(s.target)[0] + 400) + px) / 2, y - 7 - (s.w || 0) / 2 - (s.value ? 18 : 0), "middle", "#b33a14"));
    });
    // ---- 장치와 이름: 선이 없는 변에
    const body = units.map((u) => {
      const [ux, uy] = at.get(u.id), [w, h, g] = KIND[u.kind], b = busy.get(u.id), L = [u.tag, ...text.get(u.id), ...(u.note ? [u.note] : [])].filter(Boolean), n = L.length, tall = 17 * n;
      const by_ = (k) => [...cell.values()].some((p) => p[0] === col(u.id) + k && p[1] === row(u.id)), d = ["down", "up", ...(by_(1) && !by_(-1) ? ["left", "right"] : ["right", "left"])].find((v) => !b.has(v)) || "corner", y0 = d === "down" ? uy + h + 18 : d === "up" || d === "corner" ? uy - h - (/reactor|tank/.test(u.kind) ? 18 : 8) - tall + 17 : uy - tall / 2 + 13, tx = d === "right" ? ux + w + 9 : d === "left" ? ux - w - 9 : d === "corner" ? ux - 10 : ux, an = d === "right" ? "start" : d === "left" || d === "corner" ? "end" : "middle";      // 네 변에 모두 선이 있으면 위로 나가는 선의 왼쪽
      box.push([ux - w, uy - h - (/reactor|tank/.test(u.kind) ? 10 : 0), ux + w, uy + h]);
      return `<g ${u.pick ? `data-id="${o.esc(u.id)}" tabindex="0" role="button" aria-label="${o.esc(u.tag + " " + u.name)}"` : ""} class="u"><g transform="translate(${ux} ${uy})${u.kind === "compressor" && b.has("right") && !streams.some((s) => s.recycle && s.source === u.id) ? " scale(-1 1)" : ""}">${g}</g>${L.map((t, i) => say(t, tx, y0 + 17 * i, an, i > text.get(u.id).length ? "#b33a14" : INK, i ? 500 : 800, i ? 14 : 15)).join("")}</g>`;
    });
    const arrows = line.map(([p, s]) => { const c = s.recycle ? HOT : s.main ? "#0d7d78" : INK, w = s.w || (s.recycle ? 2.4 : 1.9), a = p.at(-2), b = p.at(-1), dx = Math.sign(Math.round(b[0] - a[0])), dy = Math.sign(Math.round(b[1] - a[1])), h = 7 + w * .9; return `<polyline points="${[...p.slice(0, -1), [b[0] - dx * h, b[1] - dy * h]].map((q) => q.map((z) => +z.toFixed(1)).join()).join(" ")}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/><path d="M${b[0]},${b[1]}l${-dx * h * 1.25 - dy * h * .6},${-dy * h * 1.25 - dx * h * .6}l${dy * h * 1.2},${dx * h * 1.2}z" fill="${c}"/>`; });
    const pts = line.flatMap(([p]) => p), x0 = Math.min(...pts.map((q) => q[0]), ...box.map((q) => q[0])) - 8, x1 = Math.max(...pts.map((q) => q[0]), ...box.map((q) => q[2])) + 8, y0 = Math.min(...pts.map((q) => q[1]), ...box.map((q) => q[1])) - 8, y1 = Math.max(...pts.map((q) => q[1]), ...box.map((q) => q[3])) + 8, W = x1 - x0, H = y1 - y0;
    const z = Math.max(o.min || 1, Math.min(1.3, o.width / W, (o.height || 1e9) / H));
    return `<svg width="${(W * z).toFixed(0)}" height="${(H * z).toFixed(0)}" viewBox="${x0} ${y0} ${W} ${H}" role="img" aria-label="${o.esc(o.title || "")}">${arrows.join("")}${out.join("")}${body.join("")}</svg>`;
  }
  return { draw, kind };
})();
