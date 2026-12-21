#!/usr/bin/env python3
"""Tiny JSON API for shared destination profiles, stored in SQLite. nginx proxies /api/ here.

Anyone with a profile's id can read it. Changing it needs the edit key, which is
returned once on creation and stored here only as a hash.
"""
import hashlib, hmac, json, os, re, secrets, sqlite3, unicodedata
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
DB = os.path.join(os.environ.get("DATA_DIR", "/data"), "profiles.db")
CANTONS = set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../geo/cantons.json"))))
MAX_BODY, MAX_PINS, MAX_PROFILES = 16384, 50, 20000

def db():
    c = sqlite3.connect(DB, timeout=5)
    c.execute("CREATE TABLE IF NOT EXISTS profile(id TEXT PRIMARY KEY, name TEXT NOT NULL, pins TEXT NOT NULL, key TEXT NOT NULL, updated TEXT DEFAULT CURRENT_TIMESTAMP)")
    return c
digest = lambda k: hashlib.sha256(k.encode()).hexdigest()

class Bad(Exception): pass
def clean(b):
    if not isinstance(b, dict) or not isinstance(b.get("name"), str) or not isinstance(b.get("pins"), list): raise Bad("name and pins are required")
    name = " ".join("".join(ch for ch in b["name"] if ch.isprintable()).split())
    if not 1 <= len(name) <= 60: raise Bad("Use a name of 1 to 60 characters")
    if len(b["pins"]) > MAX_PINS: raise Bad(f"A profile can hold up to {MAX_PINS} destinations")
    pins = []
    for p in b["pins"]:
        try: n, lat, lon, c = p["n"], float(p["lat"]), float(p["lon"]), p["c"]
        except (KeyError, TypeError, ValueError): raise Bad("Invalid destination")
        if not isinstance(n, str) or not 1 <= len(n) <= 120 or not isinstance(c, str) or c not in CANTONS or not (5 < lat < 12 and -88 < lon < -82): raise Bad("Invalid destination")
        pins.append(dict(n=n, lat=lat, lon=lon, c=c))
    return name, json.dumps(pins, ensure_ascii=False)

class H(BaseHTTPRequestHandler):
    def send(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def body(self):
        try: n = int(self.headers.get("Content-Length", 0))
        except ValueError: raise Bad("Bad length")
        if not 0 < n <= MAX_BODY: raise Bad("Request is empty or too large")
        try: return json.loads(self.rfile.read(n))
        except ValueError: raise Bad("Invalid JSON")
    def handle_api(self):
        m = re.fullmatch(r"/api/profiles(?:/([a-z0-9-]{1,80}))?", self.path)
        if not m: return self.send(404, {"error": "Not found"})
        pid, verb = m[1], self.command
        with closing(db()) as c, c:
            if verb == "POST" and not pid:
                name, pins = clean(self.body())
                if c.execute("SELECT count(*) FROM profile").fetchone()[0] >= MAX_PROFILES: return self.send(503, {"error": "Profile storage is full"})
                slug = re.sub(r"[^a-z0-9]+", "-", unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode().lower()).strip("-")[:40]
                pid, key = (slug + "-" if slug else "") + secrets.token_hex(5), secrets.token_urlsafe(24)
                c.execute("INSERT INTO profile(id,name,pins,key) VALUES(?,?,?,?)", (pid, name, pins, digest(key)))
                return self.send(201, {"id": pid, "name": name, "key": key})
            row = c.execute("SELECT name,pins,key,updated FROM profile WHERE id=?", (pid,)).fetchone() if pid else None
            if not row: return self.send(404, {"error": "Profile not found"})
            if verb == "GET": return self.send(200, {"id": pid, "name": row[0], "pins": json.loads(row[1]), "updated": row[3]})
            if not hmac.compare_digest(digest(self.headers.get("X-Edit-Key", "")), row[2]): return self.send(403, {"error": "Only the creator can change this profile"})
            if verb == "PUT":
                name, pins = clean(self.body())
                c.execute("UPDATE profile SET name=?,pins=?,updated=CURRENT_TIMESTAMP WHERE id=?", (name, pins, pid)); return self.send(200, {"id": pid, "name": name})
            if verb == "DELETE": c.execute("DELETE FROM profile WHERE id=?", (pid,)); return self.send(200, {})
        self.send(405, {"error": "Not allowed"})
    def do_GET(self):
        try: self.handle_api()
        except Bad as e: self.send(400, {"error": str(e)})
        except sqlite3.Error as e: print("db error", e); self.send(500, {"error": "Could not reach profile storage"})
    do_POST = do_PUT = do_DELETE = do_GET
    def log_message(self, *a): pass

if __name__ == "__main__":
    db().close(); ThreadingHTTPServer(("127.0.0.1", 8081), H).serve_forever()
