"""Run one SPARQL file on the released graph and print the rows, separated by tabs.
usage: python run_query.py 06_cases_of_a_co2_product.rq [graph.ttl ...]      without a graph the released file is read
needs: pip install rdflib
"""
import sys
from pathlib import Path

from rdflib import Graph

HOME = Path(__file__).resolve().parent
ROOT = next((p for p in HOME.parents if (p / "process_graph_co2.ttl").exists()), HOME.parent)      # the folder that holds the graph


def run(query, files=()):
    g = Graph()
    for f in files or (ROOT / "process_graph_co2.ttl",):
        g.parse(f, format="turtle")
    r = g.query(Path(query).read_text(encoding="utf-8"))
    return [str(v) for v in r.vars], [["" if x is None else str(x) for x in row] for row in r]


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    sys.stdout.reconfigure(encoding="utf-8")
    names, rows = run(sys.argv[1], sys.argv[2:])
    print("\t".join(names), *("\t".join(r) for r in rows), f"{len(rows)} rows", sep="\n")
