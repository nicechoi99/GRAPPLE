# Add a paper case

**Read this first.** The repository holds the same facts in three places, and nothing keeps them in step:

| Place | Used by |
|---|---|
| `process_graph_co2.ttl` | the queries, and anybody who loads the graph |
| the input of `simulate_co2.py` (JSON) | the model |
| `docs/data/co2/*.json` | the web page |

The page and the model do not read the Turtle files. A fact that you add to the graph changes neither. The authors build all three from tables of readings with one program. The tables and that program are not part of this release, so a change here has to be made in each of the three places.

Keep your triples in a file of your own, for example `additions.ttl`. A new release replaces `process_graph_co2.ttl`. The query runner reads several files: `python guide/queries/run_query.py guide/queries/06_cases_of_a_co2_product.rq process_graph_co2.ttl additions_case.ttl`.

The numbers below are invented, and `10.0000/example` is not a DOI. Do not copy them into a real graph. Start all commands in the folder of `simulate_co2.py`. The model needs the environment of the README, the rest needs Python and rdflib.

## A. One paper case for a CO₂ route

You need temperature, pressure, feed ratio at the reactor inlet, conversion in a single pass and the selectivities, **all from the same run of one paper**. If one is missing, the case cannot enter the model. Convert the selectivities to all carbon with CO included: if the paper leaves CO out, multiply each by one minus the share of CO. They must add up to 1.

**1. Solve it.** Save the input as `case.json`:

```json
{"reactant": "H2", "feed_co2_kg_h": 10000, "ratio_reactant_co2": 3, "T_C": 240, "P_bar": 50,
 "conversion_co2": 0.12, "selectivity": {"CH3OH": 0.70, "CO": 0.30},
 "T_sep_C": 35, "purge_fraction": 0.01, "product_recovery": 0.99}
```

```
python simulate_co2.py < case.json
```

The last three numbers are not from the paper. They are the values that the page uses. The answer starts with `RESULT`. `"status": "ok"` means solved, here with 6,187 kg/h of methanol. `"refused"` comes with a reason, for example a by-product beyond chemical equilibrium.

**2. Add the triples.** Save as `additions_case.ttl`:

```turtle
@prefix ev: <http://cepl.local/process-design/evidence#> .
@prefix mdl: <http://cepl.local/process-design/modeling#> .
@prefix prov: <http://www.w3.org/ns/prov#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@base <http://cepl.local/process-design/data/modeling-co2/> .

<paper/10.0000-example> a ev:Literature ; rdfs:label "10.0000/example"@en ; rdfs:seeAlso <https://doi.org/10.0000/example> .
<CO2-H2-methanol/P> ev:derivedFrom <CO2-H2-methanol/case/X01> .
<CO2-H2-methanol/case/X01> a ev:Parameter ; rdfs:label "X01: invented example, 240 °C, 50 bar, conversion 12 %"@en ;
  rdfs:comment "Can enter the model as it is"@en ; ev:base 0.12 ; ev:unit "1" ; mdl:usableInModel true ; rdfs:seeAlso <https://doi.org/10.0000/example> ;
  ev:derivedFrom <paper/10.0000-example> ; prov:wasGeneratedBy <decision/one-case> .
<CO2-H2-methanol/case/X01/T_C> a ev:Parameter ; rdfs:label "Reactor temperature (X01)"@en ; ev:base 240.0 ; ev:unit "°C" ; ev:derivedFrom <CO2-H2-methanol/case/X01> .
<CO2-H2-methanol/case/X01/P_bar> a ev:Parameter ; rdfs:label "Reactor pressure (X01)"@en ; ev:base 50.0 ; ev:unit "bar" ; ev:derivedFrom <CO2-H2-methanol/case/X01> .
<CO2-H2-methanol/case/X01/ratio_reactant_co2> a ev:Parameter ; rdfs:label "Reactant to CO₂ ratio (X01)"@en ; ev:base 3.0 ; ev:unit "mol/mol" ; ev:derivedFrom <CO2-H2-methanol/case/X01> .
<CO2-H2-methanol/case/X01/conversion_co2> a ev:Parameter ; rdfs:label "Single-pass CO₂ conversion (X01)"@en ; ev:base 0.12 ; ev:unit "1" ; ev:derivedFrom <CO2-H2-methanol/case/X01> .
<CO2-H2-methanol/case/X01/sel-CH3OH> a ev:Parameter ; rdfs:label "Selectivity to methanol (X01)"@en ; ev:base 0.70 ; ev:unit "1" ; ev:derivedFrom <CO2-H2-methanol/case/X01> .
<CO2-H2-methanol/case/X01/sel-CO> a ev:Parameter ; rdfs:label "Selectivity to CO (X01)"@en ; ev:base 0.30 ; ev:unit "1" ; ev:derivedFrom <CO2-H2-methanol/case/X01> .
```

**3. Check.** Query 06 must show one row more than before, 12 instead of 11, and the row of your case must have no empty cell except `equilibrium`:

```
python guide/queries/run_query.py guide/queries/06_cases_of_a_co2_product.rq process_graph_co2.ttl additions_case.ttl
```

**4. Show it on the page (optional).** Save as `page_case.py` and run it once. The installed version (`python run.py`) then offers the case and solves it. The version without a solver shows no solution for it.

```python
import json
from pathlib import Path

f = Path("docs/data/co2/CO2_H2_methanol.json")
b, case = json.loads(f.read_text(encoding="utf-8")), json.loads(Path("case.json").read_text(encoding="utf-8"))
home, doi, name = "CO2-H2-methanol/", "10.0000/example", "X01: invented example, 240 °C, 50 bar"
node = dict(id=home + "case/X01", type="Evidence", label=name, label_en=name, value=case["conversion_co2"], unit="1", doi=doi, status="used")
b["nodes"].append(node)
b["edges"].append(dict(s=b["process"], p="hasSource", o=node["id"]))
b["cases"].append(dict(id="X01", node=node["id"], label=name, label_en=name, doi=doi,
                       inputs={k: case[k] for k in ("T_C", "P_bar", "ratio_reactant_co2", "conversion_co2", "selectivity")}))
f.write_text(json.dumps(b, ensure_ascii=False), encoding="utf-8")
```
