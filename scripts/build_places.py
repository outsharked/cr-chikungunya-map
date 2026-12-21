#!/usr/bin/env python3
"""One-off: site/places.json (search index) and geo/cantons.json from GeoNames and INEC/OCHA boundaries."""
import json, os, unicodedata
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
fold = lambda s: unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower().strip()
G = json.load(open("geo/cantons.geojson"))["features"]
CN = {f["properties"]["id"]: (f["properties"]["n"], f["properties"]["p"]) for f in G}
# ---- places
polys = []
for f in G:
    g = f["geometry"]
    for p in ([g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]):
        r = p[0]; xs = [q[0] for q in r]; ys = [q[1] for q in r]
        polys.append((f["properties"]["id"], r, min(xs), max(xs), min(ys), max(ys)))
def canton(x, y):
    for c, r, a, b, s, n in polys:
        if a <= x <= b and s <= y <= n:
            i = False; q = r[-1]
            for p in r:
                if (p[1] > y) != (q[1] > y) and x < (q[0]-p[0])*(y-p[1])/(q[1]-p[1])+p[0]: i = not i
                q = p
            if i: return c
    d, c = min((min((q[0]-x)**2+(q[1]-y)**2 for q in r), c) for c, r, *_ in polys)
    return c if d < .08**2 else None        # beaches just outside the simplified coast
TOP = [("Monteverde (Santa Elena)",10.3180,-84.8250),("Playas del Coco",10.5505,-85.6970),("Playa Langosta",10.2856,-85.8520),
 ("Santa Teresa (Cóbano)",9.6472,-85.1710),("Drake Bay",8.6945,-83.6640),("San José Airport (SJO)",9.9939,-84.2088),("Liberia Airport (LIR)",10.5933,-85.5444),
 ("Arenal Volcano",10.4622,-84.7032),("Manuel Antonio",9.4087,-84.1558),("Playa Conchal",10.4010,-85.8060),("Puerto Viejo de Talamanca",9.6569,-82.7545)]
FAM = "tamarindo|jaco|uvita|dominical|tortuguero|samara|nosara|montezuma|cahuita|la fortuna|playa flamingo|playa grande|quepos|puerto jimenez|playa hermosa|sardinal|puntarenas|san jose|liberia|la cruz|limon"
FAM = set(FAM.split("|"))
P = [[n, a, o, canton(o, a), 9] for n, a, o in TOP]
seen = {(fold(n), round(a, 1), round(o, 1)) for n, a, o in TOP}
skip = {"PPLH", "PPLQ", "PPLW"}
rows = [l.rstrip("\n").split("\t") for l in open("geo/geonames_CR.txt", encoding="utf8")]
seat = {"505": [10.4446, -85.5515]}  # Filadelfia
for r in sorted(rows, key=lambda r: -int(r[14] or 0)):
    n, a, o, cl, code, pop = r[1], float(r[4]), float(r[5]), r[6], r[7], int(r[14] or 0)
    if not ((cl == "P" and code not in skip) or code in ("BCH", "VLC") or (code == "RESN" and "National Park" in n)) or a < 7: continue
    c = canton(o, a)
    if not c: continue
    fam = fold(n) in FAM and (pop > 0 or fold(n) in {"uvita", "dominical", "nosara", "montezuma", "playa grande", "tortuguero", "playa flamingo", "playa hermosa", "puerto jimenez"}) and code != "BCH"
    isseat = fold(n) == fold(CN[c][0]) and cl == "P" and c not in seat
    if isseat: seat[c] = [round(a, 4), round(o, 4)]
    key = (fold(n), round(a, 1), round(o, 1))
    if key in seen: continue
    seen.add(key)
    P.append([n, round(a, 4), round(o, 4), c, 8 if isseat else 7 if fam else 5 if pop > 1000 else 3 if pop or code in ("RESN", "VLC") else 2 if code == "BCH" else 1])
for c, r, *_ in sorted(polys, key=lambda p: -len(p[1])):
    if c not in seat:
        print("no town match, using centre:", CN[c][0]); seat[c] = [round(sum(q[1] for q in r)/len(r), 4), round(sum(q[0] for q in r)/len(r), 4)]
open("site/places.json", "w").write("[\n" + ",\n".join(json.dumps(p, ensure_ascii=False) for p in P) + "\n]")
json.dump({c: dict(n=CN[c][0], p=CN[c][1], at=seat[c]) for c in sorted(CN)}, open("geo/cantons.json", "w"), ensure_ascii=False, indent=0)
print(len(P), "places")
