#!/usr/bin/env python3
"""Preview the console locally with the same security headers a production host should send.

Usage:  python3 tools/serve.py [--port 8000] [--signin --client-id Iv23xxxxxxxx]
Then open http://127.0.0.1:8000/?repo=OWNER/REPOSITORY

--signin turns on "Sign in with GitHub" (docs/design/sign-in.md): the page and the sign-in relay
(tools/signin_relay.py) are served from the same origin, and /signin.json tells the page the app's
public client ID. Without it, readers paste a token, as before.

Python 3 standard library only. Serves this repository's files, read-only, on 127.0.0.1 only;
refuses dotfiles and anything outside the folder; sends .js as text/javascript (some systems
otherwise serve it as text/plain, which browsers refuse to run as a module).
"""
import argparse
import io
import http.server
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from signin_relay import Relay, quiet_log  # noqa: E402  (same folder, standard library only)

ROOT = Path(__file__).resolve().parents[1]
CSP = ("default-src 'self'; connect-src 'self' https://api.github.com; img-src 'self' data:; style-src 'self'; "
       "script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
                      ".html": "text/html", ".json": "application/json"}

    relay = None          # a Relay when --signin is on
    signin_config = None  # the bytes of /signin.json when --signin is on

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def send_head(self):
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if path == "/signin.json" and self.signin_config is not None:
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(self.signin_config)))
            self.end_headers()
            return io.BytesIO(self.signin_config)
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
        if self.relay and self.relay.handles(self.path):
            self.relay.answer(self)
        else:
            self.send_error(405)

    do_OPTIONS = do_POST

    def do_PUT(self):
        self.send_error(405)

    do_DELETE = do_PATCH = do_PUT


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--signin", action="store_true", help='turn on "Sign in with GitHub" (needs --client-id)')
    ap.add_argument("--client-id", help="public client ID of your read-only GitHub App (device flow enabled)")
    args = ap.parse_args()
    port = args.port
    if args.signin:
        if not args.client_id:
            ap.error("--signin needs --client-id (see docs/SIGN-IN.md)")
        Handler.relay = Relay([args.client_id], [f"http://127.0.0.1:{port}", f"http://localhost:{port}"])
        Handler.signin_config = json.dumps({"client_id": args.client_id, "relay": "/signin"}).encode()
        Handler.log_message = quiet_log
        print("Sign in with GitHub: on (relay at /signin/, nothing stored)")
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Console preview at http://127.0.0.1:{port}/?repo=OWNER/REPOSITORY  (Ctrl-C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
