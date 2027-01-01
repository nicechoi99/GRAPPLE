# <img src="media/logo.svg" alt="GRAPPLE logo" width="48" align="top"> GRAPPLE

### End-to-End Knowledge Graph for Process Design: Linking Materials, Processes and Evaluation

[![Python](https://img.shields.io/badge/python-3.12-blue)](environment.yml)
[![Solver](https://img.shields.io/badge/solver-IDAES%202.13-0d7d78)](https://idaes-pse.readthedocs.io/)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-blue)](#installation)
[![License](https://img.shields.io/badge/license-free%20for%20academic%20use-lightgrey)](LICENSE)
[![DOI](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.25826715-blue)](https://doi.org/10.5281/zenodo.25826715)

**GRAPPLE designs chemical processes from an ontology.** One knowledge graph holds what a process engineer
puts into a simulator: substances, reactions, units, streams, input values and the paper behind each value. Design
rules read the graph, lay out the flowsheet, list the alternatives and write the simulation model. The work is
semi-automatic, and all agents share the one graph: a language model reads papers, rules assemble, a simulator solves,
checks can stop the work, and a person approves. CO₂ conversion and waste plastic recycling are the first two fields it has been
applied to, and the ontology is not tied to either. This release shows CO₂ conversion.
The name comes from **GRAP**h for **P**rocess design, **L**inking materials, processes and **E**valuation.

<img src="media/fig_overview.png" width="100%" alt="Papers on the left feed one knowledge graph, rules turn the graph into a converged flowsheet, and the analyses read the same graph. A red line follows 315 °C from its paper, through the graph, to reactor R101">

*Methanol from CO₂. Panel b is drawn from the data: it is the methanol part of
[`process_graph_co2.ttl`](process_graph_co2.ttl), without class labels and plain numbers. Of its 314 relations, 87 lead to the DOI of a paper. The flowsheet is from the research
version, which uses Aspen Plus. Feed compressors are left out.*

See the [tour video](https://github.com/nicechoi99/GRAPPLE/releases/download/v0.1.1/GRAPPLE_tour.mp4)
(1 min, MP4), recorded from the web app, or [open the web app](https://nicechoi99.github.io/GRAPPLE/) in
your browser.

> **Version 0.1** is the first build, a research preview. It contains the knowledge graph of 8 CO₂ routes, the web app
> and the IDAES model. The plastic routes follow in a later release. The full ontology, the Aspen Plus assembly and the superstructure generator are shown
> here with their results but are not in this build (see [Integrated features](#integrated-features)). A language model
> read the values from papers and **no person has checked them yet**. Open the DOI before you rely on a number.

## What is new

**To our knowledge, this is the first process ontology in which every relation used to build a simulation model has been
tested by taking it away.** Across 8 processes, all 2,503 relations were removed one at a time. The assembly stopped and
named the missing relation 2,332 times, and the other 171 were source notes. Without the checks, 778 removals gave a
different model with no warning. With them, none did.

<img src="media/fig_removal_test.png" width="100%" alt="Of 2,503 relations removed one at a time, 2,332 stop the assembly with the missing relation named, 171 are source notes that leave the model unchanged, and none changes the model without a warning. With the checks off, 778 did">

*Run on the research version, which uses Aspen Plus. The test covers missing relations, not wrong values (see
[Limits](#limits)).*

- **From papers to a converged Aspen Plus recycle by rules alone.** Once the values are in the graph, no language model
  takes part. The same graph always gives the same model.
- **One rule file, many superstructures.** The same generator gave 340 flowsheets for three chemistries: methanolysis,
  hydrolysis and glycolysis. Every option names the rules that allow it.
- **A reason for every input.** Each value leads back to a paper, a calculation or a stated choice, and a missing
  value stops the work before the simulator runs.

| Line of work | What it gave the field | This work |
|---|---|---|
| Process ontologies, [OntoCAPE](https://doi.org/10.1016/j.engappai.2006.06.010) | A shared vocabulary for process engineering | Rules turn the vocabulary into converged Aspen Plus models, and each relation they use is tested |
| Ontology-based synthesis, [Pacheco-López et al. 2023](https://doi.org/10.1016/j.compchemeng.2023.108255), [Seidenberg et al. 2023](https://doi.org/10.1016/j.compchemeng.2022.108097) | Superstructures and learning agents guided by an ontology | Written design rules span the superstructure, and each option carries its rule codes |
| Language model agents, [Laub et al. 2026](https://doi.org/10.1039/D6DD00060F), [ChemE-as-Code](https://doi.org/10.48550/arXiv.2611.07947) | Text to Aspen Plus, and agents whose values keep their origin and whose checks were tried on 35 planted faults, wrong values included | Assembly and convergence by fixed rules, with no language model call. Every relation the assembly used was removed, not a selection |

## From Aspen Plus to the graph

Building a model in Aspen Plus means filling in forms: components, property method, blocks, reactions, streams,
convergence. Each form asks for facts, and each fact is a relation in the graph. The rules follow those relations and
write the same input an engineer would type.

<img src="media/fig_design_steps.png" width="100%" alt="Nine steps of building a methanol model in Aspen Plus, from choosing components to optimization, each shown beside the growing flowsheet and the relation in the graph that matches it">

*Read a row from left to right: the step you know, what it adds to the model, and the relation that a rule reads to do it. Red
marks the same thing in both. Research version, not in this release: Aspen Plus runs steps 1 to 6 and a separate
calculator runs steps 7 to 9.*

**The graph builds the model, step by step**: a replay of the 141 recorded steps for methanol. The recycle agrees after 23
rounds, with no language model call (*research version, not in this release*)

<img src="media/clip_assemble.webp" width="100%" alt="A methanol flowsheet grows step by step as relations are read from the graph, until its recycle is solved">

**What the rules write**: the lines on the right are from the Aspen Plus input file of the same model

<img src="media/aspen_to_graph.png" width="100%" alt="Six steps of an Aspen Plus model, the relations the graph stores for each step, and the input lines the rules write from them">

**Follow one value**: 315 °C goes from its paper into the temperature cell of reactor R101. The same links lead from a
result back to the paper

<img src="media/fig_one_value.png" width="100%" alt="One temperature, 315 °C, is followed from its paper through the graph into the temperature cell of reactor R101 in Aspen Plus, and back from the result to the paper">

<details><summary>The steps and their relations as a table</summary>

| Step | Question it answers | Relations in the graph | Done by |
|---|---|---|---|
| 1. Choose components | Which substances take part? | `hasReaction`, `hasTerm`, `termComponent` | Rules |
| 2. Set method and pairs | How do pairs of substances interact? | `hasParameter`, `componentI`, `componentJ` | Rules, solver for fitted constants |
| 3. Place blocks | Which unit does which duty? | `hasBlock`, `type` | Rules |
| 4. Connect streams | What leaves one unit and enters the next? | `outputStream`, `inputStream` | Rules |
| 5. Conditions, reactions | At what conditions, with which reactions? | `setsVariable`, `ofBlock`, `derivedFrom`, `usedIn` | Rules, with values a language model read |
| 6. Tear and converge | Which stream is torn to close the recycle? | `tears`, `inputStream`, `inModel` | Rules, Aspen Plus |
| 7. Run a sensitivity | How far may a value move? | `low`, `high` | Calculator |
| 8. Cost and emissions | What does the product cost and emit? | `forStream` | Calculator |
| 9. Optimize | Which choices may change? | `hasDecision`, `ofParameter` | Calculator |

</details>

## Ontology, rules and agents

**Three layers.** The ontology has 423 classes in 27 modules. It describes what exists (substances, units, streams,
values), what is done (12 actions, from reading a paper to correcting a flowsheet, each with the relations it reads and
writes) and what is decided (7 checks that stop, warn or ask). It is written in OWL and aligned with
[OntoCAPE](https://doi.org/10.1016/j.engappai.2006.06.010).

<img src="media/fig_ontology.png" width="100%" alt="Three stacked layers answer what is decided, what is done and what exists. A modeling step reads and writes process knowledge and is guarded by a check that can stop it">

**Agents with limits.** The ontology also states what each agent may not do.

<img src="media/fig_rules_agents.png" width="100%" alt="A language model passes values from papers to the graph, a person approves, rule code checks the relations and builds the flowsheet, and Aspen Plus or IDAES solves it. If a relation is missing, the rules stop and say why. A chat agent may only ask">

| Agent | Does | May not |
|---|---|---|
| Rules | Read relations and write the next ones. The same graph always gives the same model | Fill in a value that is not in the graph |
| Simulator (Aspen Plus or IDAES) | Solve balances and phase equilibrium, close the recycle | Judge whether the connections make sense |
| Language model | Read values from papers, propose evidence for gaps | Take part in assembly or convergence, approve its own proposal |
| Chat agent | Ask the graph through four tools: find a design rule, check a value, find evidence, find a model | Change the graph |
| Person | Correct the flowsheet, accept or refuse a proposal with a reason (none recorded yet) | |

**Superstructure from rules.** A design rule says when a unit is needed, allowed or ruled out. Applied to the reactor
outlet, the rules span the possible flowsheets, and each option keeps the codes of the rules behind it.

<img src="media/superstructure.png" width="100%" alt="Superstructure of the separation section of PET methanolysis: six decisions, fourteen options, eighty-four flowsheets, with one of the lowest-cost structures highlighted">

## What has been shown

| Test | Result |
|---|---|
| Assemble Aspen Plus models from the graph | 8 CO₂ processes, all converged with the recycle and the mass balance closed. No language model call during assembly or convergence |
| Remove every relation the assembly uses, one at a time | 2,503 removals. 2,332 stopped with the missing relation named. 171 were source notes and left the model unchanged. Different model without a warning: 778 with the checks off, 0 with them on |
| Put in a wrong relation | 1,263 links pointed at another object: 844 stopped with the reason, 234 gave a different model with no warning, 171 gave the same model, 14 ended in a program error. 483 numbers made ten times larger: none was named before the simulation |
| Generate superstructures from rules | 84 flowsheets for PET methanolysis, 152 for PA6 hydrolysis and 104 for PC glycolysis, from one generator and one rule file |
| Compare with structures listed by hand | 80 of the 117 hand-listed structures that meet the product grade were generated (PA6 and PC). A rule forbids 21 of the others, and 16 need a vacuum flash that the rule file does not have yet |

## Feature tour

Short clips of the web app, recorded from this release.

**One click**: pick a product. The flowsheet is drawn and solved with values from papers

<img src="media/clip_one_click.webp" width="100%" alt="One click on methanol returns a drawn flowsheet with its recycle solved.">

**Knowledge graph**: units, values, equations and papers are one graph, and every value opens into its paper

<img src="media/clip_graph.webp" width="100%" alt="The knowledge graph of CO2 to methanol, where a value opens into the paper behind it.">

**Evidence**: take the run of another paper, and the model is solved again with it

<img src="media/clip_sources.webp" width="100%" alt="Swapping the run of one paper for another solves the model again. Methanol has 7 runs.">

**Your own values**: type a temperature, and IDAES solves the flowsheet again on your computer

<img src="media/clip_own_value.webp" width="100%" alt="Typing a reaction temperature solves the flowsheet again and changes the equilibrium limit.">

**Recycle loops**: papers report one pass through the reactor. The model closes the loop around it

<img src="media/clip_co2_recycle.webp" width="100%" alt="CO2 to methanol, where the recycle carries 21 times the product flow.">

**Checks that stop**: a conversion far beyond chemical equilibrium is refused, with the reason

<img src="media/clip_refuse.webp" width="100%" alt="A CO2 conversion of 60 percent is refused because it is beyond chemical equilibrium.">

**Products from CO₂**: one row per product. If one cannot be solved here, the table says why

<img src="media/clip_products.webp" width="100%" alt="A table of 43 products from CO2 with reaction, typical conditions and maturity.">

## Integrated features

| Feature | What it does | 0.1 |
|---|---|---|
| **Knowledge graph of processes** | Units, streams, values, equations and papers of 8 CO₂ routes, as RDF | Included |
| **Evidence for every value** | Each input is marked as literature, calculation, choice or assumption, with the DOI | Included |
| **Flowsheet from the graph** | The process flow diagram is drawn from the connections in the graph | Included |
| **Equation-based simulation** | An IDAES and Pyomo model with closed recycle and the Peng-Robinson equation of state | Included |
| **Input checks** | CO₂ conversions clearly beyond chemical equilibrium are refused. The tolerance is stated in the model file | Included |
| **Product map** | 43 products from CO₂ with reaction, typical conditions and maturity | Included |
| **Export** | The graph as RDF, the model as a Python file that runs on its own | Included |
| **Plastic recycling routes** | 27 routes for 10 polymers. They work in the research version | Later release |
| **Ontology** | The full OWL modules with the action and decision layers. The graph in 0.1 uses part of the vocabulary | Later release |
| **Aspen Plus assembly** | Rules write the input file from the graph, run it and read the result back | Later release |
| **Superstructure generator** | Design rules span the alternative flowsheets | Later release |
| **Chat tools** | Four tools let a chat agent question the graph | Later release |
| **Evidence agent and approval** | A language model proposes sources for gaps, a person accepts or refuses | Later release |
| **Cost and greenhouse gas** | Minimum selling price and climate impact of the solved flowsheet. Works in the research version, left out here while the terms of use of the price and emission data are checked | Later release |

### Files

| | |
|---|---|
| `process_graph_co2.ttl` | The graph as RDF |
| `simulate_co2.py` | The whole model and its input check |
| `run.py` | Local server of the web app |
| `docs/` | The web app and its data |
| `guide/` | Data dictionary, how values were read, how to add a paper case, example queries |
| `tests/test_release.py` | Checks links, DOIs, balances and stored answers |

### Limits

- Agreement between two readings by language models is not independent evidence. Values still need a person.
- The checks find what is missing, not what is wrong. A number that is ten times too large passes them, and so do some
  swapped unit types and substances.
- The rules cover the units they name. A new kind of unit needs its rule first.
- The superstructure generator has been run on plastic routes and the graph-to-Aspen Plus assembly on CO₂ routes. The two
  have not yet been run as one chain on the same process.
- CO₂ routes: the reactor is isothermal with the conversion of one paper, not a kinetic model. They start from pure,
  captured CO₂. Hydrogen and methane are assumed to arrive at 30 bar. Energy for distillation or membranes is not
  included.
- The rule for by-product CO and methane in the recycle was compared with a rate law for copper methanol synthesis only.
- Temperatures and pressures marked * in the product map are typical values that were not read in the cited paper.

## Roadmap

- **0.x releases (now)**: a person checks the values shown first, and more routes are added (CO₂ to ethanol is next).
- **1.0 and later**: the full ontology, the Aspen Plus assembly and the superstructure generator.

## Installation

**Look only.** Any Python 3.10 or newer shows the graph and the stored answers:

```
git clone https://github.com/nicechoi99/GRAPPLE.git
cd GRAPPLE
python run.py
```

**Solve your own values.** You need [conda](https://conda-forge.org/download/):

```
git clone https://github.com/nicechoi99/GRAPPLE.git
cd GRAPPLE
conda env create -f environment.yml
conda activate GRAPPLE
idaes get-extensions
python run.py --check
python run.py
```

`--check` solves one model and compares it with the stored answer. `run.py` opens http://127.0.0.1:7840/ and accepts
connections from your own computer only. Nothing is sent anywhere. On Ubuntu, first run
`sudo apt install liblapack3 libblas3`, which the solver needs. On Ubuntu newer than 24.04, use
`idaes get-extensions --distro ubuntu2204`.

Aspen Plus is not part of this repository and is not needed for version 0.1.

## License

The source is open to read, and its use is licensed (see [LICENSE](LICENSE)).

- Free for academic research, teaching and personal non-commercial use.
- Commercial use requires a separate license. Contact: https://github.com/nicechoi99
- Third-party components: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Citation

If you publish results obtained with GRAPPLE, please cite:

Jaehyeong Choi, *GRAPPLE: End-to-End Knowledge Graph for Process Design: Linking Materials, Processes and Evaluation*, version 0.1.0,
Zenodo, 2026. https://doi.org/10.5281/zenodo.25826716

The DOI [10.5281/zenodo.25826715](https://doi.org/10.5281/zenodo.25826715) always leads to the latest version.
The archived files are restricted, and this repository shows their CO₂ part.
Version 0.1.0 was first posted as kg-process-builder, and the archived file keeps that name.

Values taken from the graph should also cite the paper named next to them.

Copyright (c) 2026 Jaehyeong Choi. All rights reserved.
