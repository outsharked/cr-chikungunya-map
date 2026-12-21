#!/usr/bin/env python3
"""Refresh data.json from the Ministry of Health bulletins.

Fetches any bulletin not already cached, parses the chikungunya section of each
(needs pdftotext) and checks it against the Ministry's own totals and rates.
A bulletin that fails is skipped and reported, never published.

Writes data.json (the year the map opens on), data-<year>.json for every year,
and status.json. If ALERT_WEBHOOK is set, problems are POSTed there as
{"title", "message"}, once per problem and once when it clears.
"""
import datetime as dt, glob, json, os, re, subprocess, tempfile, time, unicodedata, urllib.error, urllib.request
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
OUT = os.environ.get("DATA_DIR", "site")          # where the json files go
NEW = os.environ.get("BULLETIN_DIR", "bulletins")  # where newly parsed bulletins are cached
STALE_DAYS = 28      # bulletins normally cover up to 13-20 days ago
FIRST_YEAR = 2026
TODAY = dt.date.fromisoformat(os.environ["TODAY"]) if "TODAY" in os.environ else dt.date.today()   # override for tests
H = os.environ.get("MINISTRY_URL", "https://www.ministeriodesalud.go.cr")
folder = lambda y: H + ("/index.php/biblioteca-de-archivos-left/documentos-ministerio-de-salud/material-informativo/"
     f"material-publicado/boletines/boletines-vigilancia-vs-enfermedades-de-transmision-vectorial/boletines-epidemiologicos-{y}")
def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/140"}), timeout=120).read()
def write(name, obj):
    with open(f"{OUT}/{name}.tmp", "w") as fh: json.dump(obj, fh, ensure_ascii=False, indent=0)
    os.replace(f"{OUT}/{name}.tmp", f"{OUT}/{name}")
def load(path, default):
    try: return json.load(open(path))
    except (OSError, ValueError): return default
problems = {}     # key -> message; keys identify a problem so it is alerted once

# ---- fetch
os.makedirs(NEW, exist_ok=True)
have = {}         # bulletin name -> (text file, folder year)
for d in ("bulletins", NEW):
    for f in glob.glob(d + "/*.txt"): have[os.path.basename(f)[:-4]] = (f, FIRST_YEAR)
    for f in glob.glob(d + "/20[0-9][0-9]/*.txt"): have[os.path.basename(f)[:-4]] = (f, int(f.split("/")[-2]))
def fetch(y):
    names = set()
    for s in (0, 20, 40, 60):
        try: page = get(f"{folder(y)}?limit=20&limitstart={s}").decode("utf8", "ignore")
        except urllib.error.HTTPError as e:
            if e.code == 404 and y == TODAY.year and TODAY.month <= 2: return    # folder not opened yet
            raise
        names |= set(re.findall(r'(\d{4,5}-boletin[^"/]*)/file', page))
    if not names: raise RuntimeError(f"no bulletins listed for {y}")
    dest = NEW if y == FIRST_YEAR else f"{NEW}/{y}"; os.makedirs(dest, exist_ok=True)
    for n in sorted(names - set(have)):
        print("new bulletin", n)
        b = get(f"{folder(y)}/{n}/file")
        if b[:4] != b"%PDF": raise RuntimeError(f"{n} is not a PDF")
        with tempfile.NamedTemporaryFile(suffix=".pdf") as p:
            p.write(b); p.flush()
            t = subprocess.run(["pdftotext", "-layout", p.name, "-"], capture_output=True, text=True, check=True).stdout
        L = [re.sub(r" {2,}", "  ", l.strip()) for l in t.split("\n")]
        k = next((i for i, l in enumerate(L) if re.fullmatch("(?i)chikungunya:?", l)), None)
        S = [next((l for l in L if re.fullmatch(r"\d+ de \w+ de 20\d\d", l)), "")]
        for l in L[k:k + 75] if k is not None else []:
            if re.search("(?i)malaria|acciones de control|influenza", l): break
            S.append(l)
        have[n] = (f"{dest}/{n}.txt", y); open(have[n][0], "w").write("\n".join(S) + "\n"); time.sleep(.3)
status = load(f"{OUT}/status.json", {})
try:
    # late 2026 weeks are published in both folders' issues, so keep checking last year's until March
    for y in range(max(FIRST_YEAR, TODAY.year - (TODAY.month <= 3)), TODAY.year + 1): fetch(y)
    status["reached"] = TODAY.isoformat()
except Exception as e:
    print("could not check the Ministry's site:", repr(e))
    since = (TODAY - dt.date.fromisoformat(status.get("reached", TODAY.isoformat()))).days
    status.setdefault("reached", TODAY.isoformat())
    if since >= 3: problems["unreachable"] = f"The Ministry's bulletin page has not been readable for {since} days ({type(e).__name__}: {e})."[:300]

fold = lambda s: unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower().strip()
# Health regions follow the Ministry's area-rectora library, not provinces.
REG = {
 "Chorotega": "501 502 503 504 505 506 507 508 509 510 511 213",
 "Central Norte": "201 203 205 208 216 401 402 403 404 405 406 407 408 409 410",
 "Central Sur": "101 102 103 104 106 107 108 109 110 111 112 113 114 115 116 118",
 "Pacífico Central": "601 602 604 606 609 611 612 204 209",
 "Huetar Caribe": "701 702 703 704 705 706",
 "Huetar Norte": "210 214 215",
 "Central Occidente": "202 206 207 211 212",
 "Central Este": "301 302 303 304 305 306 307 308 105 117 120",
 "Brunca": "119 603 605 607 608 610 613"}
REG = {k: v.split() for k, v in REG.items()}
# INEC population projections for 2026. Good to about 1% for 2027.
POP = dict(zip("101 102 103 104 105 106 107 108 109 110 111 112 113 114 115 116 117 118 119 120".split(),
 [354014,71476,245987,39367,18023,62991,28855,140608,62564,98220,72325,22032,85616,61682,61077,7442,7794,79629,133181,13558]))
POP |= dict(zip((str(i) for i in range(201, 217)), [330209,93039,81383,7582,30711,50576,42976,35882,25439,213483,14903,22942,57349,37921,20108,18279]))
POP |= dict(zip((str(i) for i in range(301, 309)), [163577,61643,114757,15716,68367,15208,48905,45365]))
POP |= dict(zip((str(i) for i in range(401, 411)), [147402,49209,50201,45465,57116,23603,26608,22301,30478,98224]))
POP |= dict(zip((str(i) for i in range(501, 512)), [82551,59232,74052,25828,50493,32892,20130,24907,11440,28354,7190]))
POP |= dict(zip((str(i) for i in range(601, 614)), [145587,35824,55458,15025,29437,35325,31952,35375,22823,53551,29434,4857,14253]))
POP |= dict(zip((str(i) for i in range(701, 707)), [91772,157218,57162,46659,45677,59387]))
CJ = json.load(open("geo/cantons.json"))
CN = {c: (v["n"], v["p"]) for c, v in CJ.items()}
R_OF = {c: r for r, cs in REG.items() for c in cs}
assert set(CN) == set(POP) == set(R_OF) and len(CN) == 84
BYNAME = {fold(n): c for c, (n, _) in CN.items()} | {"uruca": "101"}
RN = {fold(r): r for r in REG}

YEARS = {}
def put(y, w, reg, cant, total, complete, conf=None, src=None, pub=None):
    assert sum(reg.values()) == total, (w, src, reg, total)
    for r in reg:
        assert sum(v for c, v in cant.items() if R_OF[c] == r) <= reg[r], (w, r)
    YEARS.setdefault(y, {})[w] = dict(total=total, reg={r: reg.get(r, 0) for r in REG}, cant=cant, complete=complete, conf=conf, src=src, pub=pub)

def parse(n, f, fy):
    pub, *S = open(f).read().split("\n")
    if len(S) < 3: return                    # issue without a chikungunya section
    txt = " ".join(S)
    tab = re.search(r"epidemiol[oó]gica (\d+),? (?:de |del )?(?:a[nñ]o )?(20\d\d)", txt)
    if not tab: return                       # early prose-only issues, below
    w, y = int(tab[1]), int(tab[2]); src = f"{folder(fy)}/{n}/file"
    reg, cant = {}, {}
    cut = next((i for i, l in enumerate(S) if "mayor reporte" in l), len(S))
    for l in S[:cut]:
        m = re.match(r"([^\d]+?) +(\d+)(?: |$)(.*)", l)
        if not m: continue
        a, v, rest = fold(m[1]), int(m[2]), re.findall(r"\d+", m[3])
        if a in RN:
            # week 30 alone lists "suspected, confirmed" rather than total first
            if "Sospechosos" in txt: v += int(rest[0])
            reg[RN[a]] = v
        elif a in BYNAME: cant[BYNAME[a]] = cant.get(BYNAME[a], 0) + v
    for a, v in re.findall(r"([A-ZÁÉÍÓÚÑ][^\d•.]*?) +(\d+) casos", " ".join(S[cut + 1:])):
        a = fold(re.sub(r".*:", "", a)); 
        if a in BYNAME: cant[BYNAME[a]] = int(v)
    tm = re.search(r"un total de (\d+) casos", txt)
    if not tm: return                        # week 3 table of suspected cases, later withdrawn
    c = re.search(r"(\d+) *casos confirmados por prueba", txt)
    total = int(tm[1]); complete = not reg
    if complete:
        for q, v in cant.items(): reg[R_OF[q]] = reg.get(R_OF[q], 0) + v
    else:
        if cut < len(S): assert cant, (w, "no cantons read")
        m = re.search(r"Casos +Tasa", txt)
        if m:                                  # check region mapping against published rates
            for l in S[:cut]:
                q = re.match(r"([^\d]+?) +(\d+) +([\d.]+,\d)$", l)
                if q and fold(q[1]) in RN:
                    r = RN[fold(q[1])]; calc = int(q[2]) / sum(POP[x] for x in REG[r]) * 1e5
                    # Central Sur / Central Este differ by ~19k people: a boundary drawn below canton level
                    pubr = float(q[3].replace(".", "").replace(",", "."))
                    assert abs(calc - pubr) < max(.15, pubr * .04), (w, r, calc, q[3])
    put(y, w, reg, cant, total, complete, int(c[1]) if c else (total if "confirmados por" in txt else None), src, pub)
    return True

read = []
for n, (f, fy) in sorted(have.items()):
    try:
        if parse(n, f, fy): read.append(int(n.split("-")[0]))
    except Exception as e:
        print("cannot read", n, repr(e))
        problems["bulletin " + n] = f"Could not read bulletin {n}: {type(e).__name__} {e}"[:300]

# A weekly issue newer than the last one read should have had a table in it
for n in have:
    if int(n.split("-")[0]) > max(read, default=0) and "mensual" not in n and "bulletin " + n not in problems:
        problems["bulletin " + n] = f"Bulletin {n} is newer than the map's data, but no chikungunya table was recognised in it."

# Early issues are prose, transcribed by hand (bulletins 5-12 and 17).
B = {4: "10064-boletin-epidemiologico-n-5-6", 11: "10220-boletin-epidemiologico-n-12-7", 17: "10324-boletin-epidemiologico-n-17-7"}
put(2026, 4, {"Pacífico Central": 2}, {"602": 2}, 2, True, 2, f"{folder(2026)}/{B[4]}/file", "13 de febrero de 2026")
put(2026, 11, {"Pacífico Central": 2, "Chorotega": 1}, {"602": 2, "505": 1}, 3, True, 3, f"{folder(2026)}/{B[11]}/file", "10 de abril de 2026")
put(2026, 17, {"Pacífico Central": 2, "Chorotega": 1, "Central Sur": 3, "Central Norte": 1}, {}, 7, False, 7, f"{folder(2026)}/{B[17]}/file", "15 de mayo de 2026")

def end(y, w):          # epidemiological weeks end on Saturday; week 1 is the first with 4+ days in the year
    j4 = dt.date(y, 1, 4); return (j4 + dt.timedelta((5 - j4.weekday()) % 7 + 7 * (w - 1))).isoformat()
assert end(2026, 48) == "2026-12-05"
for y, wk in YEARS.items():
    W = sorted(wk)
    for a, b in zip(W, W[1:]):        # small downward revisions happen; a big drop means a misread table
        if wk[b]["total"] < .9 * wk[a]["total"]:
            problems[f"drop {y}-{b}"] = f"Week {b} of {y} fell from {wk[a]['total']} to {wk[b]['total']} cases, so it was left out."; del wk[b]; break
    for w in W:
        if w in wk and end(y, w) > TODAY.isoformat(): problems[f"future {y}-{w}"] = f"Week {w} of {y} is in the future, so it was left out."; del wk[w]
YEARS = {y: wk for y, wk in YEARS.items() if wk}

O = "https://observador.cr/"
outbreaks = [
 dict(n="Playa Langosta", lat=10.2856, lon=-85.8520, date="2026-07-01", canton="503", txt="First outbreak with local spread. 4 confirmed and 17 probable cases when announced.", url=O+"identifican-cuatro-casos-confirmados-y-17-probables-de-chikungunya-en-playa-langosta-de-santa-cruz/"),
 dict(n="El Coyol, Alajuela", lat=10.0013, lon=-84.2612, date="2026-07-22", canton="201", txt="Second outbreak with local spread. 13 confirmed cases by July 22.", url=O+"costa-rica-ya-registra-transmision-local-de-chikungunya-de-11-a-47-casos-estados-unidos-alerta-a-viajeros/"),
 dict(n="Pavas, San José", lat=9.9425, lon=-84.1336, date="2026-09", canton="101", txt="Local spread confirmed in September. No separate count given.", url=O+"casos-de-chikungunya-en-costa-rica-aumentaron-casi-un-50-y-se-acercan-a-los-mil/"),
 dict(n="La Carpio, San José", lat=9.9617, lon=-84.1501, date="2026-12-08", canton="101", txt="Newest outbreak, confirmed December 8. No separate count given.", url=O+"salud-confirma-brote-de-chikungunya-en-la-carpio-y-busca-a-personas-con-sintomas/")]

# Open on the newest year once it has a 4-week trend; until then last year is more useful.
years = sorted(YEARS); show = next((y for y in reversed(years) if len(YEARS[y]) >= 5), years[-1])
def data(y):
    wk = YEARS[y]; W = sorted(wk)
    return dict(year=y, years=years, latest=y == show, last=W[-1], index=folder(y), weeks=[dict(w=w, end=end(y, w), **wk[w]) for w in W], regions=REG,
      cantons={c: dict(n=CN[c][0], p=CN[c][1], r=R_OF[c], pop=POP[c], at=CJ[c]["at"]) for c in sorted(CN)},
      outbreaks=[o for o in outbreaks if o["date"].startswith(str(y))])
for y in years: write(f"data-{y}.json", data(y))
write("data.json", data(show))
newest = max(end(y, max(wk)) for y, wk in YEARS.items()); age = (TODAY - dt.date.fromisoformat(newest)).days
if age > STALE_DAYS: problems["stale"] = f"The newest case data ends {newest}, {age} days ago."
print("years", years, "showing", show, "| newest week ends", newest, YEARS[show][max(YEARS[show])]["total"], "| problems:", list(problems) or "none")

# ---- status and alerts
def alert(title, message):
    url = os.environ.get("ALERT_WEBHOOK")
    if not url: return False
    try:
        urllib.request.urlopen(urllib.request.Request(url, json.dumps(dict(title=title, message=message)).encode(), {"Content-Type": "application/json"}), timeout=20).read(); return True
    except Exception as e: print("alert failed:", type(e).__name__); return False
sent = status.get("alerted", {})
for k in [k for k in problems if k not in sent]:
    if alert("Chikungunya map needs attention", problems[k]): sent[k] = TODAY.isoformat()
cleared = [k for k in sent if k not in problems]
if cleared and alert("Chikungunya map is current again", f"Fixed: {', '.join(cleared)}. Data now runs to {newest}."):
    for k in cleared: del sent[k]
write("status.json", dict(checked=TODAY.isoformat(), reached=status.get("reached"), newest=newest, problems=problems, alerted=sent))
