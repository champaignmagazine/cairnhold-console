#!/usr/bin/env python3
"""Preview the console locally with the same security headers a production host should send.

Usage:  python3 tools/serve.py [--port 8000]
Then open http://127.0.0.1:8000/?repo=OWNER/REPOSITORY

Python 3 standard library only. Serves this repository's files, read-only, on 127.0.0.1 only;
refuses dotfiles and anything outside the folder; sends .js as text/javascript (some systems
otherwise serve it as text/plain, which browsers refuse to run as a module).
"""
import argparse
import http.server
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CSP = ("default-src 'self'; connect-src 'self' https://api.github.com; img-src 'self' data:; style-src 'self'; "
       "script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
                      ".html": "text/html", ".json": "application/json"}

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def send_head(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if any(part.startswith(".") for part in path.split("/") if part):
            self.send_error(404)
            return None
        return super().send_head()

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        self.send_error(405)

    do_PUT = do_DELETE = do_PATCH = do_POST


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, default=8000)
    port = ap.parse_args().port
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Console preview at http://127.0.0.1:{port}/?repo=OWNER/REPOSITORY  (Ctrl-C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
