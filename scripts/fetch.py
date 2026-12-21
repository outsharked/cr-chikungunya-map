#!/usr/bin/env python3
"""Copy published data from DATA_URL into DATA_DIR, for hosts the Ministry's site refuses.

scripts/publish.sh puts the files there. If anything is missing or malformed, the
current files stay. status.json is written last and only after the data, so an old
"checked" date in it means the publisher, or this copy, has stopped.
"""
import json, os, re, urllib.request
URL, OUT = os.environ["DATA_URL"].rstrip("/"), os.environ.get("DATA_DIR", "site")
def get(name):
    r = urllib.request.Request(f"{URL}/{name}", headers={"User-Agent": "cr-chikungunya-map"})
    b = urllib.request.urlopen(r, timeout=30).read(8 << 20); return b, json.loads(b)
files = {"data.json": get("data.json")}
years = files["data.json"][1]["years"]
for y in years:
    assert re.fullmatch(r"20\d\d", str(y)), y
    files[f"data-{y}.json"] = get(f"data-{y}.json")
for n, (_, d) in files.items():
    assert d["weeks"] and d["regions"] and d["cantons"] and all(isinstance(w["total"], int) for w in d["weeks"]), n
files["status.json"] = get("status.json"); assert re.fullmatch(r"\d{4}-\d\d-\d\d", files["status.json"][1]["checked"])
for n in sorted(files, key=lambda n: (n == "status.json", n == "data.json")):
    with open(f"{OUT}/{n}.tmp", "wb") as fh: fh.write(files[n][0])
    os.replace(f"{OUT}/{n}.tmp", f"{OUT}/{n}")
print("copied", years, "checked", files["status.json"][1]["checked"])
