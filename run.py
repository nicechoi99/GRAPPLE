"""Serve the builder on this computer only (127.0.0.1) and solve models with IDAES.
usage: python run.py [--no-browser] [--port N]      python run.py --check   (solve one model and compare with the stored answer)
Standard library only. Without IDAES the pages still open and show the stored solutions.
"""
import importlib.util, json, os, subprocess, sys, threading, urllib.error, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

SITE = HERE / ("docs" if (HERE / "docs").is_dir() else "web")
PORT = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 7840
KIND = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".py": "text/plain", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml"}
MODEL = {"/api/solve/co2": HERE / "simulate_co2.py"}                           # the whole model and its input check
PY = sys.executable if importlib.util.find_spec("idaes") else None              # the interpreter that has IDAES
LOCK = threading.Lock()


class Bad(ValueError):
    """the request holds a wrong value"""


_M = {}


def module(f):
    if f not in _M:
        s = importlib.util.spec_from_file_location(f.stem, f)
        _M[f] = importlib.util.module_from_spec(s)
        s.loader.exec_module(_M[f])
    return _M[f]


def solve(d, path="/api/solve/co2", limit=120):
    """one model at a time, in its own process"""
    simulate = module(MODEL[path])
    try:
        d = simulate.clean(d)
        lost = simulate.missing(d)
        if lost:
            return dict(status="missing", missing=lost)
        simulate.check(d)
    except (ValueError, TypeError) as e:
        raise Bad(str(e)) from None
    if not PY:
        return dict(status="failed", termination="IDAES is not installed in this Python")
    if not LOCK.acquire(timeout=30):
        return dict(status="busy")
    try:
        r = subprocess.run([str(PY), "-s", str(MODEL[path])], input=json.dumps(d).encode(), capture_output=True, timeout=limit, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        x = [z for z in r.stdout.decode("utf-8", "replace").splitlines() if z.startswith("RESULT ")]
        return json.loads(x[-1][7:]) if x else dict(status="failed", termination=(r.stderr.decode("utf-8", "replace").strip().splitlines() or ["no output"])[-1][:300])
    except subprocess.TimeoutExpired:
        return dict(status="timeout")
    finally:
        LOCK.release()


class H(BaseHTTPRequestHandler):
    server_version, sys_version = "KG", ""
    bad, img = (Bad,), "'self'"

    def log_message(self, *a):
        pass

    def send(self, code, body, kind="application/json", name=None):
        b = body if isinstance(body, bytes) else (body if isinstance(body, str) else json.dumps(body, ensure_ascii=False)).encode("utf-8")
        self.send_response(code)
        for k, v in {"Content-Type": kind + "; charset=utf-8", "Content-Length": len(b), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY",
                     "Content-Security-Policy": f"default-src 'self'; img-src {self.img}; frame-ancestors 'none'"}.items():
            self.send_header(k, str(v))
        if name:
            self.send_header("Content-Disposition", f'attachment; filename="{name}"')
        self.end_headers()
        self.wfile.write(b)

    def local(self):
        """other web pages must not be able to call this server"""
        host = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
        o = self.headers.get("Origin")
        return self.headers.get("Host") in host and (o is None or o in {"http://" + h for h in host})

    def run(self, f):
        try:
            if not self.local():
                return self.send(403, {"error": "local use only"})
            f()
        except self.bad as e:
            self.send(400, {"error": str(e)})
        except ConnectionError:
            pass
        except Exception:
            self.trouble()
            self.send(500, {"error": "internal error"})

    def trouble(self):
        import traceback
        traceback.print_exc()

    def do_GET(self):
        self.run(self.get)

    def do_POST(self):
        self.run(self.post)

    def get(self):
        p = self.path.split("?")[0]
        if p == "/api/ping":
            return self.send(200, {"app": "kg-demo", "solver": bool(PY), "lab": False})
        if p == "/favicon.ico":
            return self.send(204, b"")
        f = (SITE / (p.lstrip("/") or "index.html")).resolve()
        if f.is_relative_to(SITE.resolve()) and f.is_file() and f.suffix in KIND:
            return self.send(200, f.read_bytes(), KIND[f.suffix])
        self.send(404, {"error": "not found"})

    def body(self):
        if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            raise Bad("JSON only")
        try:
            n = int(self.headers.get("Content-Length", 0))
            if not 0 <= n <= 4000:
                raise ValueError
            d = json.loads(self.rfile.read(n) or b"{}")
            assert isinstance(d, dict)
        except (ValueError, AssertionError):
            raise Bad("unreadable input") from None
        return d

    def post(self):
        d = self.body()
        if self.path in MODEL:
            return self.send(200, solve(d, self.path))
        if self.path == "/api/stop":
            self.send(200, {"ok": True})
            return threading.Thread(target=self.server.shutdown).start()
        self.send(404, {"error": "not found"})


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64                                                     # 기본 5 로는 화면 여러 개가 함께 열릴 때 연결이 거절된다
    allow_reuse_address = os.name != "nt"                                       # on Windows True would let two servers share the port


def running():
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/ping", timeout=2) as r:
            return json.load(r).get("app") == "kg-demo"
    except (OSError, ValueError):
        return False


def check():
    b = json.loads((SITE / "data/co2/CO2_H2_methanol.json").read_text(encoding="utf-8"))
    c = b["cases"][0]
    d = {**b["flags"], **{s["key"]: s["value"] for s in b["slots"]}, **c["inputs"]}
    old = json.loads((SITE / "data/co2/solved/CO2_H2_methanol.json").read_text(encoding="utf-8"))[c["id"]]
    new = solve(d)
    assert new["status"] == "ok", new
    for k, x in old["streams"].items():
        assert abs(x["total"] - new["streams"][k]["total"]) < 1e-3 * max(1, x["total"]), k
    print("OK: product", round(new["streams"]["product"]["total"], 1), "kg/h, recycle", round(new["streams"]["recycle"]["total"], 1), "kg/h, same as the stored solution")


if __name__ == "__main__":
    if "--check" in sys.argv:
        sys.exit(check())
    show = lambda: "--no-browser" in sys.argv or webbrowser.open(f"http://127.0.0.1:{PORT}/")      # noqa: E731
    if running():
        show()
        sys.exit()
    s = Server(("127.0.0.1", PORT), H)
    print(f"http://127.0.0.1:{PORT}/   " + ("IDAES found" if PY else "IDAES not found: stored solutions only") + ". Ctrl+C to stop.")
    show()
    try:
        s.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        s.server_close()
