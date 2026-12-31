"use strict";
// Cost and greenhouse gas are not part of this release. The page asks this object for them and gets nothing. T, S and $ belong to build.js.
const VALUE = {
  pages: [], st: { groups: null }, on: () => false, brief: () => null, sync() {}, draw() {}, start: async () => {},
  status() {
    const s = S.out?.status, c = s === "ok" ? ["ok", T("모델 풀림", "Model solved")] : s === "run" || (!s && S.B) ? ["run", T("모델 푸는 중", "Solving")] : s === "web" ? ["", T("바꾼 값은 풀지 않음", "Changed values not solved here")] : s ? ["bad", T("모델 안 풀림", "Not solved")] : ["", T("경로를 고르세요", "Choose a route")];
    $("#status").innerHTML = `<span class="lamp ${c[0]}">${c[1]}</span>`;
  },
};
