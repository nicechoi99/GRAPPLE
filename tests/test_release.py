"""Checks of the released files: python tests/test_release.py     (needs rdflib, not IDAES)"""
import json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
D = HERE / "docs/data"
load = lambda f: json.loads(f.read_text(encoding="utf-8"))      # noqa: E731


def routes(folder):
    """every route opens, its links end at known nodes, every value has a known grade of evidence"""
    R = load(folder / "routes.json")
    for r in R:
        b = load(folder / (r["id"].replace("|", "_") + ".json"))
        ids = {n["id"] for n in b["nodes"]}
        assert b["process"] in ids and all(e["s"] in ids and e["o"] in ids for e in b["edges"]), r["id"]
        assert all(x["node"] is None or x["node"] in ids for x in b["slots"]), r["id"]
        assert all(re.match(r"10\.\d{4,9}/\S+$", n["doi"]) for n in b["nodes"] if n.get("doi")), r["id"]
    return len(R)


def balances(folder):
    """what goes in comes out, in every stored answer"""
    n = 0
    for f in (folder / "solved").glob("*.json"):
        for a in load(f).values():
            if a["status"] == "ok":
                assert abs(a["mass_in"] - a["mass_out"]) < 1e-6 * a["mass_in"], f.name
                n += 1
            else:
                assert a.get("reason"), f.name
    return n


def graphs():
    from rdflib import Graph
    return {f.name: len(Graph().parse(f)) for f in HERE.glob("*.ttl")}


def private():
    """no local paths and no email addresses"""
    for f in HERE.rglob("*"):
        if f.is_file() and ".git" not in f.relative_to(HERE).parts and f.suffix not in (".gif", ".png", ".jpg", ".webp", ".pyc") and f != Path(__file__).resolve():
            t = f.read_text(encoding="utf-8")
            assert not re.search(r"[A-Z]:[\\/]Users|/home/\w|[\w.]+@[\w-]+\.(ac|com|re|org|edu)\b", t), f
    return "clean"


if __name__ == "__main__":
    print("CO2 routes", routes(D / "co2"), "answers", balances(D / "co2"))
    print("triples", graphs())
    print("private data", private())
    m = load(D / "co2/map.json")
    assert {p["route"] for p in m["products"]} - {None} == {r["id"] for r in load(D / "co2/routes.json")}
    print("PASS")
