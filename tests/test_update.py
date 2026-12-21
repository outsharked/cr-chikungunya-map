#!/usr/bin/env python3
"""python3 tests/test_update.py: runs scripts/update.py against a fake Ministry site and alert receiver."""
import datetime, json, os, re, subprocess, sys, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
KNOWN = [f[:-4] for f in os.listdir(ROOT + "/bulletins") if f.endswith(".txt")]
def bulletin(w, y, total, rows, top):
    return "\n".join([f"8 de enero de {y}", "Chikungunya", f"A la semana epidemiológica {w} se notifica un total de {total} casos de chikungunya", "acumulados.",
      f"Costa Rica: Casos de chikungunya por región notificados a la semana", f"epidemiológica {w}, {y}", "Región  Casos  Tasa", *[f"{r}  {n}" for r, n in rows], f"Total  {total}", "x", "x", "x",
      "Los cantones con mayor reporte de casos son:", *[f"• {c} {n} casos" for c, n in top], ""])

class T(unittest.TestCase):
    def setUp(self):
        t = self; t.index, t.alerts, t.down = {2026: list(KNOWN)}, [], False
        class H(BaseHTTPRequestHandler):
            def do_GET(s):
                y = int(re.search(r"boletines-epidemiologicos-(\d+)", s.path)[1]); ok = y in t.index and not t.down
                s.send_response(200 if ok else 503 if t.down else 404); s.end_headers()
                if ok: s.wfile.write("".join(f'<a href="/x/{n}/file">' for n in t.index[y]).encode())
            def do_POST(s):
                t.alerts.append(json.loads(s.rfile.read(int(s.headers["Content-Length"])))); s.send_response(200); s.end_headers()
            def log_message(s, *a): pass
        t.srv = ThreadingHTTPServer(("127.0.0.1", 0), H); threading.Thread(target=t.srv.serve_forever, daemon=True).start()
        t.dir = tempfile.TemporaryDirectory(); t.url = f"http://127.0.0.1:{t.srv.server_port}"
    def tearDown(self): self.srv.shutdown(); self.srv.server_close(); self.dir.cleanup()
    def add(self, y, name, text):
        d = f"{self.dir.name}/b" + ("" if y == 2026 else f"/{y}"); os.makedirs(d, exist_ok=True); open(f"{d}/{name}.txt", "w").write(text); self.index.setdefault(y, []).append(name)
    def run_it(self, today):
        r = subprocess.run([sys.executable, "scripts/update.py"], cwd=ROOT, capture_output=True, text=True, timeout=30, env={**os.environ, "TODAY": today, "MINISTRY_URL": self.url,
            "DATA_DIR": self.dir.name, "BULLETIN_DIR": self.dir.name + "/b", "ALERT_WEBHOOK": self.url + "/hook"})
        self.assertEqual(r.returncode, 0, r.stderr); L = lambda n: json.load(open(f"{self.dir.name}/{n}.json")); return L("data"), L("status")

    def test_normal(self):
        d, s = self.run_it("2026-12-21")
        self.assertEqual((d["year"], d["weeks"][-1]["total"], s["problems"], self.alerts), (2026, 1796, {}, []))
    def test_new_year(self):
        d, s = self.run_it("2027-01-02"); self.assertEqual((d["year"], s["problems"]), (2026, {}))   # no 2027 folder yet
        # first 2027 issue still reports the last week of 2026
        self.add(2027, "11500-boletin-epidemiologico-n-1", bulletin(52, 2026, 2100, [("Chorotega", 1300), ("Central Sur", 800)], [("La Cruz", 470), ("Carrillo", 300)]))
        d, s = self.run_it("2027-01-10"); self.assertEqual((d["year"], d["weeks"][-1]["w"], d["weeks"][-1]["end"], s["problems"]), (2026, 52, "2027-01-02", {}))
        self.assertIn("epidemiologicos-2027/", d["weeks"][-1]["src"])
        for w in range(1, 6):
            self.add(2027, f"1151{w}-boletin-epidemiologico-n-{w + 1}", bulletin(w, 2027, 10 * w, [("Chorotega", 8 * w), ("Central Sur", 2 * w)], [("La Cruz", 5 * w)]))
            d, s = self.run_it((datetime.date(2027, 1, 22) + datetime.timedelta(7 * (w - 1))).isoformat()); self.assertEqual(s["problems"], {}); self.assertEqual(d["year"], 2027 if w == 5 else 2026)
        self.assertEqual((d["years"], d["weeks"][0]["end"], d["outbreaks"]), ([2026, 2027], "2027-01-09", []))
        self.assertEqual(json.load(open(self.dir.name + "/data-2026.json"))["weeks"][-1]["total"], 2100); self.assertEqual(self.alerts, [])
    def test_bad_bulletins_are_skipped_and_reported_once(self):
        self.add(2026, "11600-boletin-epidemiologico-n-48", bulletin(49, 2026, 1900, [("Chorotega", 1000), ("Central Sur", 300)], [("La Cruz", 470)]))   # does not add up
        for _ in 2, 3: d, s = self.run_it("2026-12-26")
        self.assertEqual((d["weeks"][-1]["total"], len(s["problems"]), len(self.alerts)), (1796, 1, 1))
        self.add(2026, "11601-boletin-epidemiologico-n-49", "1 de enero de 2027\nChikungunya\nnuevo formato\nsin tabla\n")
        d, s = self.run_it("2026-12-30"); self.assertEqual((d["weeks"][-1]["total"], len(s["problems"]), len(self.alerts)), (1796, 2, 2))
    def test_stale_then_recovers(self):
        self.assertEqual(self.run_it("2027-01-02")[1]["problems"], {})
        self.assertIn("stale", self.run_it("2027-01-03")[1]["problems"]); self.run_it("2027-01-04"); self.assertEqual(len(self.alerts), 1)
        self.add(2026, "11700-boletin-epidemiologico-n-50", bulletin(51, 2026, 2000, [("Chorotega", 1200), ("Central Sur", 800)], [("La Cruz", 470)]))
        self.assertEqual(self.run_it("2027-01-05")[1]["problems"], {}); self.assertEqual((len(self.alerts), "current again" in self.alerts[-1]["title"]), (2, True))
    def test_site_down(self):
        self.run_it("2026-12-21"); self.down = True
        d, s = self.run_it("2026-12-22"); self.assertEqual((s["problems"], d["weeks"][-1]["total"]), ({}, 1796))
        self.assertIn("unreachable", self.run_it("2026-12-24")[1]["problems"]); self.run_it("2026-12-25"); self.assertEqual(len(self.alerts), 1)
class Fetch(unittest.TestCase):
    def test_copy_and_reject(self):
        import shutil, functools; from http.server import SimpleHTTPRequestHandler
        with tempfile.TemporaryDirectory() as src, tempfile.TemporaryDirectory() as out:
            class Q(SimpleHTTPRequestHandler):
                def log_message(s, *a): pass
            for f in "data.json", "data-2026.json", "status.json": shutil.copy(f"{ROOT}/site/{f}", src)
            srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=src)); threading.Thread(target=srv.serve_forever, daemon=True).start()
            go = lambda: subprocess.run([sys.executable, "scripts/fetch.py"], cwd=ROOT, capture_output=True, env={**os.environ, "DATA_DIR": out, "DATA_URL": f"http://127.0.0.1:{srv.server_port}"}).returncode
            read = lambda d: {f: open(f"{d}/{f}", "rb").read() for f in sorted(os.listdir(d))}
            self.assertEqual(go(), 0); good = read(out); self.assertEqual(good, read(src))
            for name, text in ("data-2026.json", "<html>"), ("data.json", '{"years": [2026], "weeks": []}'), ("status.json", "{}"):
                keep = open(f"{src}/{name}", "rb").read(); open(f"{src}/{name}", "w").write(text)
                self.assertNotEqual(go(), 0, name); self.assertEqual(read(out), good); open(f"{src}/{name}", "wb").write(keep)
            srv.shutdown(); srv.server_close()

if __name__ == "__main__": unittest.main()
