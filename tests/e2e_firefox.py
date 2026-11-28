"""End-to-end test Rozpis.html v headless Firefoxu (přes Marionette).

Potřebuje: Firefox, pip install marionette_driver
Spuštění z kořene projektu:  python tests/e2e_firefox.py [složka_pro_screenshoty]

1. Verze otevřená ze souboru (file://): tests/e2e.js.
2. Online verze s Google Diskem (http://127.0.0.1, Google nahrazen tests/fake_google.js):
   tests/e2e_online.js po krocích A–E (dvě „zařízení“, konflikt, znovunačtení, odpojení,
   kolega se sdíleným souborem jen ke čtení).

Používá dočasný profil tests/tmp-ffprofile (po testu se smaže), v němž je povoleno
čtení souborů z file:// (security.fileuri.strict_origin_policy = false).
"""
import functools
import http.server
import pathlib
import shutil
import subprocess
import sys
import threading
import time

from marionette_driver.marionette import Marionette

ROOT = pathlib.Path(__file__).resolve().parent.parent
PROFILE = ROOT / "tests" / "tmp-ffprofile"
PREFS = """
user_pref("security.fileuri.strict_origin_policy", false);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("print.always_print_silent", true);
user_pref("dom.disable_beforeunload", true);
"""


def wait_result(m, name, timeout=120):
    return m.execute_async_script(f"""
        const done = arguments[arguments.length - 1], t0 = Date.now();
        (function w() {{
            const W = window.wrappedJSObject || window;
            if (W.{name}) done(String(W.{name}));
            else if (Date.now() - t0 > {timeout * 1000}) done('TIMEOUT');
            else setTimeout(w, 200);
        }})();
    """, script_timeout=(timeout + 10) * 1000)


class FakeGoogleHandler(http.server.SimpleHTTPRequestHandler):
    """Statické soubory projektu; do Rozpis.html vloží náhradu Googlu."""

    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path.split("?")[0] == "/Rozpis.html":
            html = (ROOT / "Rozpis.html").read_text(encoding="utf-8")
            html = html.replace("<head>", '<head>\n<script src="tests/fake_google.js"></script>', 1)
            data = html.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)
        else:
            super().do_GET()


def inject(m, code):
    m.execute_script("const s = document.createElement('script'); s.textContent = arguments[0]; document.body.appendChild(s);",
                     script_args=[code])


def online(m):
    """Online verze s náhradou Google Disku. Vrací True při chybě."""
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(FakeGoogleHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_address[1]}/Rozpis.html"
    failed = False
    # před každým krokem: co smazat (nová karta / nové zařízení) a pak znovu načíst stránku
    prepare = {
        "A": "Storage.prototype.setItem = function () {}; localStorage.clear(); sessionStorage.clear();",
        "B": """const set = Storage.prototype.setItem;
                Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('rozpis.') !== 0) set.call(this, k, v); };
                Object.keys(localStorage).filter(k => k.indexOf('rozpis.') === 0).forEach(k => localStorage.removeItem(k));
                sessionStorage.clear();""",
        "C": """const t = JSON.parse(sessionStorage.getItem('rozpis.gtoken.v1'));
                t.exp = Date.now() + 3 * 60000; sessionStorage.setItem('rozpis.gtoken.v1', JSON.stringify(t));""",
        "D": "sessionStorage.clear();",
        "E": """const set = Storage.prototype.setItem;
                const d = JSON.parse(localStorage.getItem('fake.drive')); d.as = 'reader'; set.call(localStorage, 'fake.drive', JSON.stringify(d));
                Storage.prototype.setItem = function (k, v) { if (String(k).indexOf('rozpis.') !== 0) set.call(this, k, v); };
                Object.keys(localStorage).filter(k => k.indexOf('rozpis.') === 0).forEach(k => localStorage.removeItem(k));
                sessionStorage.clear();""",
    }
    try:
        m.navigate(url)
        for phase, code in prepare.items():
            inject(m, code)
            m.navigate(url)
            inject(m, f"window.__PHASE__ = '{phase}';")
            m.execute_script("const s = document.createElement('script'); s.src = 'tests/e2e_online.js'; document.body.appendChild(s);")
            result = wait_result(m, "__E2E__", timeout=60)
            if result == "TIMEOUT":
                part = m.execute_script("const W = window.wrappedJSObject || window; return String(W.__E2E_PARTIAL__ && W.__E2E_PARTIAL__.join('\\n'));")
                result = f"[{phase}] TIMEOUT po:\n{part}\nFAIL vypršel čas"
            print(result)
            failed = failed or "FAIL" in result or result == "TIMEOUT"
    finally:
        server.shutdown()
    return failed


def main(shots_dir=None):
    PROFILE.mkdir(parents=True, exist_ok=True)
    (PROFILE / "user.js").write_text(PREFS)
    proc = subprocess.Popen(["firefox", "--headless", "--no-remote", "--marionette", "--profile", str(PROFILE)],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    m = None
    try:
        for _ in range(60):
            try:
                m = Marionette(host="127.0.0.1", port=2828)
                m.start_session()
                break
            except Exception:
                m = None
                time.sleep(1)
        if m is None:
            raise SystemExit("Firefox/Marionette se nespustil")
        m.set_window_rect(width=1500, height=1000)
        url = (ROOT / "Rozpis.html").as_uri()
        m.navigate(url)
        # vymazat data; zákaz zápisu, aby je stránka při odchodu znovu neuložila (test 1. spuštění)
        m.execute_script("""
            const s = document.createElement('script');
            s.textContent = 'Storage.prototype.setItem = function () {}; localStorage.clear();';
            document.body.appendChild(s);
        """)
        m.navigate(url)
        m.execute_script("""
            const s = document.createElement('script');
            s.src = 'tests/e2e.js';
            document.body.appendChild(s);
        """)
        result = wait_result(m, "__E2E__")
        print(result)
        failed = "FAIL" in result or result == "TIMEOUT"
        failed = online(m) or failed
        if shots_dir:
            out = pathlib.Path(shots_dir)
            out.mkdir(parents=True, exist_ok=True)
            for tab in ["abs", "svc", "roster", "stats", "settings"]:
                m.execute_script(f"window.wrappedJSObject.RozpisApp.setTab('{tab}');")
                time.sleep(0.3)
                (out / f"{tab}.png").write_bytes(m.screenshot(format="binary", full=True))
            print("screenshoty:", out)
        return 1 if failed else 0
    finally:
        if m is not None:
            try:
                m.delete_session()
            except Exception:
                pass
        proc.kill()
        proc.wait()
        shutil.rmtree(PROFILE, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else None))
