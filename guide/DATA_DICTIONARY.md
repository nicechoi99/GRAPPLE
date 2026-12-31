# Data dictionary

This file describes every class, property and kind of value in `process_graph_co2.ttl` (8 CO₂ routes, 11,941 triples). All counts were made with rdflib.

Language models read the values from papers, and no person has checked them. See `HOW_VALUES_WERE_READ.md`.

## 1. Addresses

**The host `cepl.local` is a placeholder.** It is not a website, and no address that contains it opens in a browser. The addresses are only names, and they will change if the graph gets a permanent address.

| Prefix | Address | Content | Placeholder |
|---|---|---|---|
| `pd:` | `http://cepl.local/process-design#` | units and streams | yes |
| `ev:` | `http://cepl.local/process-design/evidence#` | values and sources | yes |
| `mat:` | `http://cepl.local/process-design/material#` | equations | yes |
| `rec:` | `http://cepl.local/process-design/recycling#` | routes | yes |
| `mdl:` | `http://cepl.local/process-design/modeling#` | whether a case can enter the model | yes |
| none | `http://cepl.local/process-design/data/modeling-co2/` | data | yes |
| `prov:` | `http://www.w3.org/ns/prov#` | W3C provenance terms | no |
| `rdfs:` | `http://www.w3.org/2000/01/rdf-schema#` | labels, comments, links | no |

The file declares no definitions for the `pd:`, `ev:`, `mat:`, `rec:` and `mdl:` terms. This document is their definition.

An address of data is built from the route and the item. A route is named `CO2`, second reactant, product. Examples:

| Item | Address after `.../data/modeling-co2/` |
|---|---|
| Route | `CO2-H2-methanol/P` |
| Unit | `CO2-H2-methanol/U/R101` |
| Stream | `CO2-H2-methanol/S/recycle` |
| Equation | `CO2-H2-methanol/eq/product` |
| Value of a route | `CO2-H2-methanol/T_C` |
| Case, and a value of it | `CO2-H2-methanol/case/M05`, `CO2-H2-methanol/case/M05/T_C` |
| Value shared by all routes | `common/feed_co2` |
| Paper | `paper/` and the DOI with `/` replaced by `-` |
| Source that is not a paper | `src/properties` |

## 2. Classes

| Class | Count | Meaning | Example |
|---|---:|---|---|
| `rec:RouteModel` | 8 | one route, from a feed to a product | `CO2-H2-methanol/P`, "CO₂ hydrogenation to methanol" |
| `pd:ProcessBlock` | 57 | one unit of the flow diagram | `CO2-CH4-syngas/U/R101`, "R101 Reactor" |
| `pd:InternalStream` | 99 | one stream, including feeds and products. It has no amount: the solved model gives the flows | `CO2-CH4-syngas/S/s2`, "Reactor inlet" |
| `mat:Law` | 48 | one equation of the model, written as text in the label | `CO2-H2-CO/eq/conversion`, "converted CO₂ = CO₂ into the reactor × single-pass conversion" |
| `ev:Parameter` | 1,007 | one value with a unit: a model input, or a number read from a paper | `CO2-H2-methanol/T_C`, 315.0 °C |
| `ev:Literature` | 94 | one source. 90 are papers, one is the set of property data, and three are cases without a conversion | `paper/10.1126-sciadv.1701290` |
| `ev:Assumption` | 2 | the mark for "no source" or "chosen basis", used as a source | `src/assumed`, "Assumption without a source" |
| `ev:ModelingDecision` | 3 | a rule by which values were chosen or refused | `decision/one-case`, "Keep the conditions of one paper together" |

Every item has exactly one class.

## 3. Properties

| Property | Count | From, to | Meaning | Example |
|---|---:|---|---|---|
| `rdf:type` | 1,318 | item, class | the class of an item (`a` in Turtle) | `common/feed_co2` a `ev:Parameter` |
| `rdfs:label` | 2,636 | item, text | name, once in Korean (`@ko`) and once in English (`@en`) | "Reactor temperature"@en |
| `rdfs:comment` | 2,636 | item, text | why the value was chosen, how it was read, or why it was refused, in both languages | "Can enter the model as it is"@en |
| `rdfs:seeAlso` | 998 | item, address | the DOI link | `paper/10.1126-sciadv.1701290` to `https://doi.org/10.1126/sciadv.1701290` |
| `ev:base` | 1,007 | value, decimal | the number, in the unit of `ev:unit` | `common/feed_co2` 10000.0 |
| `ev:unit` | 1,007 | value, text | the unit. `"1"` is a number without unit, mostly a fraction from 0 to 1 | `common/feed_co2` "kg/h" |
| `ev:derivedFrom` | 1,191 | value or route, its origin | the source of a value, or the values from which it was formed. Follow it to reach the paper | `CO2-H2-methanol/case/M05/T_C` to `CO2-H2-methanol/case/M05` |
| `ev:dependsOn` | 270 | value, value | the value was calculated at this condition | `CO2-H2-methanol/case/M03/x-eq` to `CO2-H2-methanol/case/M03/P_bar` |
| `mat:lawParameter` | 122 | equation, value | the equation uses this value | `CO2-H2-methanol/eq/product` to `CO2-H2-methanol/product_recovery` |
| `pd:hasBlock` | 57 | route, unit | the route contains this unit | `CO2-H2-methanol/P` to `CO2-H2-methanol/U/K102` |
| `pd:inputStream` | 73 | unit, stream | the stream enters the unit | `CO2-H2-methanol/U/R101` to `CO2-H2-methanol/S/s2` |
| `pd:outputStream` | 83 | unit, stream | the stream leaves the unit | `CO2-H2-methanol/U/K102` to `CO2-H2-methanol/S/recycle` |
| `prov:wasDerivedFrom` | 202 | unit, stream, route or value, equation | this equation calculates the item | `CO2-H2-methanol/S/recycle` to `CO2-H2-methanol/eq/recycle` |
| `prov:wasGeneratedBy` | 221 | value or case, decision | the value was accepted under this rule | `CO2-H2-methanol/case/M02` to `decision/one-case` |
| `prov:wasInvalidatedBy` | 9 | case, decision | the case was refused under this rule and enters no input | `CO2-CH4-syngas/case/D08` to `decision/refuse` |
| `mdl:usableInModel` | 111 | case, true or false | true for the 49 cases that have every input the model needs and do not exceed equilibrium. It does not say that the model solves: 46 of the 49 do | `CO2-H2-methanol/case/M05` true |

A stream with no `pd:outputStream` triple enters the plant, and one with no `pd:inputStream` triple leaves it. The graph stores no order of the units. The stream names give one: the feeds, then the main line `s1`, `s2` and so on, where some numbers are skipped.

## 4. Kinds of values

A **case** is one set of operating conditions from one paper. The route takes temperature, pressure, feed ratio, conversion and selectivity together from one case.

`{route}` stands for the name of a route. The counts add up to 1,007.

| Address | Count | Unit | Meaning | Example |
|---|---:|---|---|---|
| `common/feed_co2` | 1 | kg/h | CO₂ feed of all routes | 10000.0 |
| `{route}/case/{id}` | 108 | 1 | one case. Its number repeats the CO₂ conversion. Three more cases have no conversion and are `ev:Literature` | `CO2-H2-methanol/case/M05`, 0.1 |
| `{route}/case/{id}/T_C`, `/P_bar` | 107, 98 | °C, bar | reactor temperature and pressure | 315.0, 50.0 |
| `{route}/case/{id}/ratio_reactant_co2` | 99 | mol/mol | H₂ or CH₄ per CO₂ at the reactor inlet | 4.0 |
| `{route}/case/{id}/conversion_co2`, `/conversion_ch4` | 108, 15 | 1 | conversion in a single pass | 0.1 |
| `{route}/case/{id}/sel-{species}` | 207 | 1 | selectivity on a carbon basis with CO included | `sel-CO` of case L01, 0.056 |
| `{route}/case/{id}/x-eq` | 90 | 1 | equilibrium conversion that we calculated at the conditions of the case | case M01, 0.2236 |
| `{route}/case/{id}/ghsv` | 91 | several | space velocity in the unit of the paper. The model does not use it | 30000.0 with "1/h", case R08 |
| `{route}/T_C`, `P_bar`, `ratio_reactant_co2`, `conversion_co2` | 8 each | as above | the values of the case that the page shows first | methanol 315.0 °C |
| `{route}/conversion_ch4` | 1 | 1 | the same, for dry reforming | 0.89 |
| `{route}/sel/{species}` | 26 | 1 | selectivity of the same case | `CO2-H2-liquid-hydrocarbons/sel/CO`, 0.056 |
| `{route}/T_sep_C` | 8 | °C | temperature of the separator | 30.0 for dry reforming |
| `{route}/purge_fraction` | 8 | 1 | share of the recycled gas that is purged | 0.02 for dry reforming |
| `{route}/product_recovery` | 8 | 1 | share of the product that the separation recovers | 0.99 for dry reforming |

Species: `CO`, `CH4`, `CH3OH`, `DME`, and four groups counted as one species each: `aromatics`, `C3H6` for C2 to C4 olefins, `C3H8` for C2 to C4 paraffins, `C5plus` for C5 and heavier.

**Units that occur.** `1`, `°C`, `bar`, `mol/mol`, `kg/h`, and for space velocity `mL/gcat/h`, `mL/g/h`, `mL/gFe/h`, `1/h`, `NL/kgcat/h`, `L/kg/s` and four with a note in words, for example "1/h or mL/gcat/h, not clear". Units are plain text and not QUDT or UCUM codes.

## 5. Evidence grades

The file holds no property for the grade. It follows from the source of a value. Take the first line that applies:

| Grade | Rule | Values | Example |
|---|---|---:|---|
| assumed without a source | `ev:derivedFrom` leads to `src/assumed` | 11 | `CO2-H2-methanol/product_recovery` |
| chosen basis | `ev:derivedFrom` leads to `src/basis` | 1 | `common/feed_co2` |
| paper | `ev:derivedFrom`, in one or more steps, leads to an address with `/paper/` | 905 | `CO2-H2-methanol/case/M05/T_C` |
| calculated or tabulated | `ev:derivedFrom` leads to another source | 90 | `CO2-H2-methanol/case/M03/x-eq` |

The web page uses the same grades and adds "entered by you". Query 09 applies the rule. For the 72 inputs of the page it gives 53 paper, 11 assumed and 8 chosen basis, also as on the page.

"Paper" means that the number was read from a paper. It does not mean that the number is right or that the model uses it.

`src/properties` stands for the property data named in `simulate_co2.py`.

## 6. From a value to its source

`CO2-H2-methanol/T_C` is 315.0. `ev:derivedFrom` leads to `CO2-H2-methanol/case/M05/T_C`, then to the case `CO2-H2-methanol/case/M05`, then to `paper/10.1126-sciadv.1701290`. `rdfs:seeAlso` leads from there to the DOI. The case that all inputs share is the case that the page shows first.

Queries 07 and 10 in `queries/` do this for any paper and any value.

## 7. Known problems

1. **Whether a value is used is only partly visible.** `prov:wasInvalidatedBy` marks the cases that were refused, and `mdl:usableInModel` marks the cases that can enter the model. Other values carry no mark. The page data `docs/data/co2/*.json` hold a field `status` for every item (`used`, `not used`, `refused`, `computed`, `assumed`, `basis`, `missing`).
2. **The parts of a refused case carry no mark.** Nine cases are refused, and their 43 temperatures, pressures and other values look like any other value. Look at the case first.
3. **Ranges are not in the Turtle file.** The page data hold `low` and `high` for the inputs.
