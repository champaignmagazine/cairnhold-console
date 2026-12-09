#!/usr/bin/env python3
"""Sign-in relay for the Cairnhold Console: forwards GitHub's device-flow sign-in, nothing else.

Why it exists: a web page cannot read replies from github.com/login/... (GitHub sends no CORS headers
there), so the page asks this relay to make the two calls for it. See docs/design/sign-in.md.

What it does:   POST /signin/code   -> https://github.com/login/device/code
                POST /signin/token  -> https://github.com/login/oauth/access_token
                                       (device-code grant, or refresh of a device-flow token)
What it never does: hold a secret, store or log a token or code, forward anything else, or answer
                    origins and GitHub Apps it was not told about.

Usage (separate origin, behind an HTTPS reverse proxy):
    python3 tools/signin_relay.py --client-id Iv23xxxxxxxx --allow-origin https://console.example.org
Or same origin, with the page:  python3 tools/serve.py --signin --client-id Iv23xxxxxxxx

Python 3.8+ standard library only.
"""
import argparse
import http.server
import json
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

GITHUB = "https://github.com"
ROUTES = {"/signin/code": "/login/device/code", "/signin/token": "/login/oauth/access_token"}
DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"
MAX_BODY = 1024
TIMEOUT_S = 10
CLIENT_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")
DEVICE_CODE = re.compile(r"^[A-Za-z0-9]{8,100}$")
REFRESH_TOKEN = re.compile(r"^[A-Za-z0-9_]{20,200}$")


class Refused(Exception):
    """A request the relay will not forward. status is the HTTP status to answer with."""

    def __init__(self, status, error):
        super().__init__(error)
        self.status, self.error = status, error


def checked_form(route, body, client_ids):
    """Returns the exact form to send to GitHub for this route, or raises Refused. Pure: easy to test."""
    if route not in ROUTES:
        raise Refused(404, "not_found")
    if len(body) > MAX_BODY:
        raise Refused(413, "too_large")
    try:
        fields = urllib.parse.parse_qs(body.decode("ascii"), strict_parsing=True, max_num_fields=4)
    except (UnicodeDecodeError, ValueError):
        raise Refused(400, "bad_form")
    if any(len(v) != 1 for v in fields.values()):
        raise Refused(400, "bad_form")
    form = {k: v[0] for k, v in fields.items()}
    client_id = form.get("client_id", "")
    if not CLIENT_ID.match(client_id) or client_id not in client_ids:
        raise Refused(403, "unknown_client")
    if route == "/signin/code":
        if set(form) != {"client_id"}:
            raise Refused(400, "bad_form")
        return {"client_id": client_id}
    grant = form.get("grant_type")
    if grant == DEVICE_GRANT and set(form) == {"client_id", "grant_type", "device_code"} \
            and DEVICE_CODE.match(form["device_code"]):
        return {"client_id": client_id, "grant_type": grant, "device_code": form["device_code"]}
    if grant == "refresh_token" and set(form) == {"client_id", "grant_type", "refresh_token"} \
            and REFRESH_TOKEN.match(form["refresh_token"]):
        return {"client_id": client_id, "grant_type": grant, "refresh_token": form["refresh_token"]}
    raise Refused(400, "bad_form")


def forward(route, form, github=GITHUB, opener=urllib.request.urlopen):
    """Posts the form to GitHub and returns (status, JSON bytes). Only ever calls the two fixed URLs."""
    req = urllib.request.Request(github + ROUTES[route], data=urllib.parse.urlencode(form).encode("ascii"),
                                 method="POST", headers={"Accept": "application/json",
                                                         "Content-Type": "application/x-www-form-urlencoded",
                                                         "User-Agent": "cairnhold-console-signin-relay"})
    try:
        with opener(req, timeout=TIMEOUT_S) as res:
            payload = res.read(64 * 1024)
            status = res.status
    except urllib.error.HTTPError as e:
        payload, status = e.read(64 * 1024), e.code
    except (urllib.error.URLError, OSError, TimeoutError):
        return 502, b'{"error":"github_unreachable"}'
    try:
        json.loads(payload)
    except ValueError:
        return 502, b'{"error":"bad_upstream_reply"}'
    return status, payload


class RateLimit:
    """At most `per_minute` requests per client address. Counts only, kept in memory, never written."""

    def __init__(self, per_minute=30):
        self.per_minute, self.hits, self.lock = per_minute, {}, threading.Lock()

    def allow(self, addr, now=None):
        now = time.monotonic() if now is None else now
        with self.lock:
            recent = [t for t in self.hits.get(addr, []) if now - t < 60]
            if len(recent) >= self.per_minute:
                self.hits[addr] = recent
                return False
            recent.append(now)
            self.hits[addr] = recent
            if len(self.hits) > 10000:   # forget old addresses so memory stays small
                self.hits = {a: ts for a, ts in self.hits.items() if ts and now - ts[-1] < 60}
            return True


class Relay:
    """Everything a server needs to answer /signin/* requests. Shared by this script and tools/serve.py."""

    def __init__(self, client_ids, allow_origins, github=GITHUB, per_minute=30):
        self.client_ids = frozenset(client_ids)
        self.allow_origins = frozenset(o.rstrip("/") for o in allow_origins)
        self.github, self.limit = github, RateLimit(per_minute)

    def handles(self, path):
        return path.split("?", 1)[0] in ROUTES

    def answer(self, handler):
        """Answers a POST or OPTIONS on a /signin/ route. handler is a BaseHTTPRequestHandler."""
        route = handler.path.split("?", 1)[0]
        origin = handler.headers.get("Origin")
        cors = origin if origin and origin.rstrip("/") in self.allow_origins else None
        if origin and not cors:
            return self._send(handler, 403, b'{"error":"origin_not_allowed"}', None)
        if handler.command == "OPTIONS":
            return self._send(handler, 204, b"", cors, preflight=True)
        if handler.command != "POST":
            return self._send(handler, 405, b'{"error":"method_not_allowed"}', cors)
        if not self.limit.allow(handler.client_address[0]):
            return self._send(handler, 429, b'{"error":"slow_down_relay"}', cors)
        try:
            length = int(handler.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if length < 0 or length > MAX_BODY:
            return self._send(handler, 413, b'{"error":"too_large"}', cors)
        try:
            form = checked_form(route, handler.rfile.read(length), self.client_ids)
        except Refused as r:
            return self._send(handler, r.status, json.dumps({"error": r.error}).encode(), cors)
        status, payload = forward(route, form, self.github)
        return self._send(handler, status, payload, cors)

    @staticmethod
    def _send(handler, status, body, cors, preflight=False):
        handler.send_response(status)
        handler.send_header("Content-Type", "application/json")
        handler.send_header("Cache-Control", "no-store")
        handler.send_header("X-Content-Type-Options", "nosniff")
        if cors:
            handler.send_header("Access-Control-Allow-Origin", cors)
            handler.send_header("Vary", "Origin")
            if preflight:
                handler.send_header("Access-Control-Allow-Methods", "POST")
                handler.send_header("Access-Control-Allow-Headers", "Content-Type")
                handler.send_header("Access-Control-Max-Age", "600")
        handler.send_header("Content-Length", str(len(body)))
        handler.end_headers()
        if body:
            handler.wfile.write(body)


def quiet_log(handler, fmt, *args):
    """Logs time, method, route and status only: never query strings, bodies, codes or tokens."""
    status = args[1] if len(args) > 1 and fmt.startswith('"') else ""
    sys.stderr.write(f"{time.strftime('%Y-%m-%dT%H:%M:%S')} {handler.command} "
                     f"{(handler.path or '').split('?', 1)[0]} {status}\n")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--client-id", action="append", required=True,
                    help="client ID of a GitHub App this relay may sign in for (repeat for more)")
    ap.add_argument("--allow-origin", action="append", required=True,
                    help="origin of a page allowed to use the relay, e.g. https://console.example.org")
    ap.add_argument("--host", default="127.0.0.1", help="address to listen on (default 127.0.0.1)")
    ap.add_argument("--port", type=int, default=8740)
    ap.add_argument("--per-minute", type=int, default=30, help="requests per minute per address")
    args = ap.parse_args(argv)
    relay = Relay(args.client_id, args.allow_origin, per_minute=args.per_minute)

    class Handler(http.server.BaseHTTPRequestHandler):
        server_version = "signin-relay"
        sys_version = ""

        def do_POST(self):
            if relay.handles(self.path):
                relay.answer(self)
            else:
                self.send_error(404)

        do_OPTIONS = do_POST

        def do_GET(self):
            self.send_error(404)

        log_message = quiet_log

    server = http.server.ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Sign-in relay on http://{args.host}:{args.port}/signin/ for {', '.join(sorted(relay.allow_origins))} "
          f"(put HTTPS in front of it; Ctrl-C to stop)", file=sys.stderr)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
