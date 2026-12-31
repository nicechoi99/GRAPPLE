"use strict";
// 화면에 쌓인 튜플을 Turtle 로, 고른 값을 실행할 수 있는 Python 으로 옮긴다. 그래프의 점은 원본과 같은 주소를 쓴다
const DATA = "http://cepl.local/process-design/data/modeling/";
const VOCAB = { pd: "http://cepl.local/process-design#", ev: "http://cepl.local/process-design/evidence#", mat: "http://cepl.local/process-design/material#", rec: "http://cepl.local/process-design/recycling#", mdl: "http://cepl.local/process-design/modeling#", prov: "http://www.w3.org/ns/prov#", rdfs: "http://www.w3.org/2000/01/rdf-schema#" };
const RDF = { Process: "rec:RouteModel", UnitOperation: "pd:ProcessBlock", Stream: "pd:InternalStream", Parameter: "ev:Parameter", Evidence: "ev:Literature", ModelEquation: "mat:Law", Decision: "ev:ModelingDecision", Assumption: "ev:Assumption" };
let base = DATA;
const iri = (i) => "<" + base + i.replace(/[\s<>"{}|\\^`]/g, "-") + ">", str = (t) => JSON.stringify(String(t));
function ttl(B, ids, vals, picked) {
  base = B.base || DATA;
  const keep = new Set(ids), num = (x) => Number.isInteger(x) ? x + ".0" : /e/.test(String(x)) ? String(x) : String(x);
  const o = [...Object.entries(VOCAB).map(([k, v]) => `@prefix ${k}: <${v}> .`), "", "# Read from papers by a language model. Not checked by a person."];
  B.nodes.filter((x) => keep.has(x.id)).forEach((x) => {
    o.push(`${iri(x.id)} rdfs:label ${str(x.label)}@ko, ${str(x.label_en || x.label)}@en .`);
    if (typeof x.value === "number") o.push(`${iri(x.id)} ev:base ${num(x.value)} ; ev:unit ${str(x.unit || "1")} .`);
    if (RDF[x.type]) o.push(`${iri(x.id)} a ${x.type === "Evidence" && typeof x.value === "number" ? "ev:Parameter" : RDF[x.type]} .`);
    if ("runnable" in x) o.push(`${iri(x.id)} mdl:usableInModel ${!!x.runnable} .`);                      // CO2 논문 사례를 모델에 넣을 수 있는지
    if (x.why) o.push(`${iri(x.id)} rdfs:comment ${str(x.why)}@ko${x.why_en ? `, ${str(x.why_en)}@en` : ""} .`);
    if (x.doi) o.push(`${iri(x.id)} rdfs:seeAlso <https://doi.org/${x.doi.replace(/[^!-~]|[<>{}|^`"\\]/g, "")}> .`);
  });
  B.edges.filter((e) => keep.has(e.s) && keep.has(e.o)).forEach((e) => { const p = B.predicates[e.p], [a, z] = p.inverse ? [e.o, e.s] : [e.s, e.o]; o.push(`${iri(a)} ${p.rdf} ${iri(z)} .`); });
  if (vals) {
    o.push("", `${iri("build")} a prov:Entity ; prov:wasDerivedFrom ${iri(B.process)} ; rdfs:label "Model inputs assembled on screen"@en .`);
    Object.entries(vals).flatMap(([k, v]) => typeof v === "object" ? Object.entries(v).map(([p, q]) => [k, q, "." + p]) : [[k, v, ""]]).forEach(([k, v, part]) => { const s = B.slots.find((x) => x.key === k); o.push(`${iri("build/" + k + part)} a ev:Parameter ; prov:wasInfluencedBy ${iri("build")} ; ev:base ${num(v)} ; ${picked[k] ? `prov:wasDerivedFrom ${iri(picked[k])}` : s.node && (part ? s.value[part.slice(1)] : s.value) === v ? `prov:wasDerivedFrom ${iri(s.node)}` : 'rdfs:comment "entered by the user"@en'} .`); });
  }
  return o.join("\n") + "\n";
}
const input = (B, vals) => ({ ...B.flags, ...vals });
function python(code, B, vals) {
  const lit = "{" + Object.entries(input(B, vals)).map(([k, v]) => `${str(k)}: ${typeof v === "boolean" ? (v ? "True" : "False") : JSON.stringify(v)}`).join(", ") + "}";
  if (code.split("\nINPUT = None\n").length !== 2) throw new Error("simulate.py has changed");
  return code.replace("\nINPUT = None\n", () => `\nINPUT = ${lit}      # ${B.route}\n`);
}
if (typeof module !== "undefined") module.exports = { ttl, python, input };
