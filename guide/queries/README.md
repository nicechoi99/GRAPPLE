# Example queries

Run one from the top folder (needs `pip install rdflib`):

```
python guide/queries/run_query.py guide/queries/06_cases_of_a_co2_product.rq
```

| Query | Question | Rows |
|---|---|---|
| `02_inputs_without_source.rq` | Which values have no source, or no number at all? | 11 |
| `03_units_and_streams_of_a_route.rq` | What are the units of a route and how are they connected, in order? | 12 |
| `04_papers_in_several_routes.rq` | Which papers serve more than one route? | 4 |
| `06_cases_of_a_co2_product.rq` | Which paper cases does the graph hold for one CO2 product, with their operating conditions? | 11 |
| `07_everything_from_one_paper.rq` | What did one paper contribute? | 20 |
| `08_refused_values.rq` | Which values were refused, and why? | 9 |
| `09_evidence_grades.rq` | How many values rest on a paper, on a calculation or table, on a chosen basis, or on nothing? | 4 |
| `10_trace_an_input_to_its_papers.rq` | From which values and papers does a model input come? | 2 |
