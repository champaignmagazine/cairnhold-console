"""Tests for tools/signin_relay.py. Standard library only; a fake GitHub runs on 127.0.0.1, no network.

Run: python3 -m unittest discover -s tests -p "test_*.py"
"""
import http.server
import io
import json
import sys
import threading
import unittest
import urllib.error
import urllib.request
from contextlib import redirect_stderr
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import signin_relay as sr  # noqa: E402

CLIENT = "Iv23liTestClient01"
DEVICE = "3584d83530557fdd1f46af8289938c8ef79f9dc5"
REFRESH = "ghr_" + "a" * 40
ORIGIN = "https://console.example.org"


def form(**kw):
    return "&".join(f"{k}={v}" for k, v in kw.items()).encode()


class CheckedForm(unittest.TestCase):
    def test_code_route_takes_only_the_client_id(self):
        self.assertEqual(sr.checked_form("/signin/code", form(client_id=CLIENT), {CLIENT}), {"client_id": CLIENT})
        with self.assertRaises(sr.Refused):
            sr.checked_form("/signin/code", form(client_id=CLIENT, scope="repo"), {CLIENT})

    def test_unknown_app_is_refused(self):
        with self.assertRaises(sr.Refused) as r:
            sr.checked_form("/signin/code", form(client_id="Iv23someoneElse"), {CLIENT})
        self.assertEqual(r.exception.status, 403)

    def test_token_route_device_and_refresh_grants_only(self):
        ok = sr.checked_form("/signin/token", form(client_id=CLIENT, grant_type=sr.DEVICE_GRANT.replace(":", "%3A"),
                                                   device_code=DEVICE), {CLIENT})
        self.assertEqual(ok["device_code"], DEVICE)
        ok = sr.checked_form("/signin/token", form(client_id=CLIENT, grant_type="refresh_token", refresh_token=REFRESH), {CLIENT})
        self.assertEqual(ok["refresh_token"], REFRESH)
        for bad in [form(client_id=CLIENT, grant_type="authorization_code", code="x" * 20),
                    form(client_id=CLIENT, grant_type="refresh_token", refresh_token=REFRESH, client_secret="s"),
                    form(client_id=CLIENT, grant_type="refresh_token", refresh_token="bad token"),
                    form(client_id=CLIENT, client_id2=CLIENT),
                    b"client_id=" + CLIENT.encode() + b"&client_id=" + CLIENT.encode(),
                    b"\xff\xfe", b"x" * 2000]:
            with self.assertRaises(sr.Refused, msg=bad[:60]):
                sr.checked_form("/signin/token", bad, {CLIENT})

    def test_other_routes_are_not_forwarded(self):
        with self.assertRaises(sr.Refused) as r:
            sr.checked_form("/login/oauth/authorize", form(client_id=CLIENT), {CLIENT})
        self.assertEqual(r.exception.status, 404)


class RateLimitTest(unittest.TestCase):
    def test_per_address_per_minute(self):
        limit = sr.RateLimit(per_minute=3)
        self.assertEqual([limit.allow("a", now=t) for t in (0, 1, 2, 3)], [True, True, True, False])
        self.assertTrue(limit.allow("b", now=3))
        self.assertTrue(limit.allow("a", now=61))


class FakeGitHub(http.server.BaseHTTPRequestHandler):
    seen = []

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"])).decode()
        FakeGitHub.seen.append((self.path, body, self.headers.get("Accept")))
        reply = {"/login/device/code": {"device_code": DEVICE, "user_code": "ABCD-1234", "interval": 5, "expires_in": 900,
                                        "verification_uri": "https://github.com/login/device"},
                 "/login/oauth/access_token": {"access_token": "ghu_secret_token_value", "expires_in": 28800,
                                               "refresh_token": REFRESH}}[self.path]
        data = json.dumps(reply).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


def serve(handler):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


class EndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.github = serve(FakeGitHub)
        relay = sr.Relay([CLIENT], [ORIGIN], github=f"http://127.0.0.1:{cls.github.server_port}", per_minute=1000)

        class Handler(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                relay.answer(self) if relay.handles(self.path) else self.send_error(404)
            do_OPTIONS = do_POST
            log_message = sr.quiet_log

        cls.log = io.StringIO()
        cls.relay = serve(Handler)
        cls.base = f"http://127.0.0.1:{cls.relay.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.github.shutdown()
        cls.relay.shutdown()

    def call(self, path, body, origin=ORIGIN, method="POST"):
        headers = {"Content-Type": "application/x-www-form-urlencoded"}
        if origin:
            headers["Origin"] = origin
        req = urllib.request.Request(self.base + path, data=body if method == "POST" else None, method=method, headers=headers)
        with redirect_stderr(self.log):
            try:
                with urllib.request.urlopen(req, timeout=5) as res:
                    return res.status, dict(res.headers), res.read()
            except urllib.error.HTTPError as e:
                return e.code, dict(e.headers), e.read()

    def test_device_flow_round_trip(self):
        status, headers, body = self.call("/signin/code", form(client_id=CLIENT))
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["user_code"], "ABCD-1234")
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), ORIGIN)
        status, _, body = self.call("/signin/token", form(client_id=CLIENT, grant_type=sr.DEVICE_GRANT.replace(":", "%3A"), device_code=DEVICE))
        self.assertEqual(json.loads(body)["access_token"], "ghu_secret_token_value")
        path, sent, accept = FakeGitHub.seen[-1]
        self.assertEqual(path, "/login/oauth/access_token")
        self.assertEqual(accept, "application/json")
        self.assertNotIn("client_secret", sent)

    def test_other_origins_are_refused_and_not_forwarded(self):
        before = len(FakeGitHub.seen)
        status, headers, _ = self.call("/signin/code", form(client_id=CLIENT), origin="https://evil.example")
        self.assertEqual(status, 403)
        self.assertNotIn("Access-Control-Allow-Origin", headers)
        self.assertEqual(len(FakeGitHub.seen), before)

    def test_preflight(self):
        status, headers, _ = self.call("/signin/token", None, method="OPTIONS")
        self.assertEqual(status, 204)
        self.assertEqual(headers.get("Access-Control-Allow-Methods"), "POST")

    def test_log_holds_no_codes_or_tokens(self):
        self.call("/signin/token", form(client_id=CLIENT, grant_type="refresh_token", refresh_token=REFRESH))
        text = self.log.getvalue()
        self.assertIn("/signin/token", text)
        for secret in (REFRESH, DEVICE, "ghu_secret_token_value", CLIENT):
            self.assertNotIn(secret, text)

    def test_github_down_gives_502(self):
        relay = sr.Relay([CLIENT], [ORIGIN], github="http://127.0.0.1:9")   # nothing listens on port 9
        status, payload = sr.forward("/signin/code", {"client_id": CLIENT}, relay.github)
        self.assertEqual(status, 502)
        self.assertEqual(json.loads(payload)["error"], "github_unreachable")


if __name__ == "__main__":
    unittest.main()
