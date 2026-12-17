"""Owner-only editor backend. Run behind HTTPS in hosted mode."""
import base64
import json
import os
from pathlib import Path
import secrets
import subprocess
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from http.cookies import SimpleCookie
from urllib.request import Request, urlopen
from urllib.parse import urlparse, urlencode, parse_qs
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1]
REPO = "/repos/Fazwalrus/android-releases"
CONTENT = "/contents/content/site.json"
LIMIT = 96000
sessions = {}
states = {}

def request(url, token=None, body=None, method=None):
    headers = {"Accept": "application/json", "User-Agent": "Foles-site-editor"}
    if token:
        headers['Authorization'] = "Bearer " + token
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = Request(url, None if body is None else json.dumps(body).encode(), headers, method=method)
    with urlopen(req, timeout=15) as response:
        return json.load(response)

def api(path, token, body=None, method=None):
    return request("https://api.github.com" + path, token, body, method)

def load_content(token):
    # Read the content and its exact parent from the same main snapshot.
    commit = api(REPO + "/git/ref/heads/main", token)["object"]["sha"]
    entry = api(REPO + CONTENT + "?ref=" + commit, token)
    return json.loads(base64.b64decode(entry["content"])), entry["sha"], commit

def validate(data, baseline):
    def fields(value, names):
        if not isinstance(value, dict) or set(value) != set(names):
            raise ValueError("Unexpected content fields")
    def string(value, limit):
        if not isinstance(value, str) or len(value) > limit or "\0" in value:
            raise ValueError("Invalid text field")
    fields(data, {"text", "links", "steps"})
    fields(data["text"], baseline["text"])
    fields(data["links"], baseline["links"])
    for value in data["text"].values():
        string(value, 6000)
    for item in data["links"].values():
        fields(item, {"label", "url"})
        string(item["label"], 300)
        string(item["url"], 2000)
        url = urlparse(item["url"])
        if url.scheme != "https" or not url.hostname or url.username or url.password or any(c.isspace() or c == "\\" for c in item["url"]):
            raise ValueError("Only HTTPS links are supported")
    if not isinstance(data["steps"], list) or len(data["steps"]) > 50:
        raise ValueError("Too many steps")
    for item in data["steps"]:
        fields(item, {"text", "command"})
        string(item["text"], 3000)
        string(item["command"], 1000)

def draft(token, content, base_sha):
    baseline, current_sha, commit = load_content(token)
    if base_sha != current_sha:
        raise ValueError("The published site changed. Reload before saving.")
    validate(content, baseline)
    if content == baseline:
        raise ValueError("There are no changes to save.")
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    branch = "site-draft/" + stamp + "-" + secrets.token_hex(4)
    api(REPO + "/git/refs", token, {"ref": "refs/heads/" + branch, "sha": commit})
    api(REPO + CONTENT, token, {
        "message": "Edit website content",
        "content": base64.b64encode((json.dumps(content, indent=2, ensure_ascii=False) + "\n").encode()).decode(),
        "sha": current_sha, "branch": branch,
    }, "PUT")
    result = api(REPO + "/pulls", token, {"title": "Website copy and instructions",
        "head": branch, "base": "main", "draft": True,
        "body": "Draft from the visual editor. Review wording, links, and flashing steps before merging."})
    return {"url": result["html_url"]}

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, fmt, *args):
        # OAuth callback query contains a one-time code. Never log it.
        pass

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        path = urlparse(self.path).path
        preview = path in {"/", "/index.html"} or path.startswith("/devices/")
        self.send_header("X-Frame-Options", "SAMEORIGIN" if preview else "DENY")
        self.send_header("Content-Security-Policy", "frame-ancestors 'self'" if preview else "frame-ancestors 'none'")
        if self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def cookie(self, key):
        cookies = SimpleCookie()
        cookies.load(self.headers.get("Cookie", ""))
        return cookies[key].value if key in cookies else ""

    def set_cookie(self, key, value, age):
        secure = "" if LOCAL else "; Secure"
        self.send_header("Set-Cookie", f"{key}={value}; Path=/; Max-Age={age}; HttpOnly; SameSite=Lax" + secure)

    def token(self):
        value = sessions.get(self.cookie("editor_session"))
        if value and value[1] > datetime.now().timestamp():
            return value[0]

    def send_json(self, status, data):
        content = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def redirect(self, url, cookie=None):
        self.send_response(303)
        self.send_header("Location", url)
        if cookie:
            self.set_cookie(*cookie)
        self.end_headers()

    def do_GET(self):
        if self.headers.get("Host") != urlparse(ORIGIN).netloc:
            return self.send_json(403, {"error": "Invalid host"})
        path, query = urlparse(self.path).path, parse_qs(urlparse(self.path).query)
        try:
            if path == "/api/session":
                return self.send_json(200, {"authenticated": bool(self.token()), "loginUrl": "/api/login"})
            if path == "/api/login":
                if LOCAL:
                    token = subprocess.check_output(["gh", "auth", "token", "--hostname", "github.com"], text=True, timeout=5).strip()
                    return self.accept_token(token)
                now = datetime.now().timestamp()
                for key, value in tuple(states.items()):
                    if value < now:
                        states.pop(key, None)
                if len(states) >= 500:
                    return self.send_json(429, {"error": "Too many login attempts"})
                state = secrets.token_urlsafe(32)
                states[state] = now + 300
                return self.redirect("https://github.com/login/oauth/authorize?" + urlencode({
                    "client_id": CLIENT, "redirect_uri": ORIGIN + "/api/callback", "state": state
                }), ("editor_state", state, 300))
            if path == "/api/callback" and not LOCAL:
                state = query.get("state", [""])[0]
                if not state or not secrets.compare_digest(state, self.cookie("editor_state")) or states.pop(state, 0) < datetime.now().timestamp():
                    return self.send_json(403, {"error": "Invalid or expired login"})
                code = query.get("code", [""])[0]
                if not code:
                    return self.send_json(400, {"error": "Missing GitHub code"})
                exchange = request("https://github.com/login/oauth/access_token", body={
                    "client_id": CLIENT, "client_secret": SECRET, "code": code, "redirect_uri": ORIGIN + "/api/callback"
                })
                return self.accept_token(exchange["access_token"])
            if path == "/api/content":
                token = self.token()
                if not token:
                    return self.send_json(401, {"error": "Sign in first"})
                content, base_sha, _ = load_content(token)
                return self.send_json(200, {"content": content, "baseSha": base_sha})
        except (OSError, KeyError, ValueError, subprocess.SubprocessError):
            return self.send_json(502, {"error": "GitHub request failed; check editor setup and app permissions"})
        # Serve public preview files only, never repository metadata/backend files.
        # No directory listings, traversal, dotfiles, or symlink escape.
        from urllib.parse import unquote
        rel = unquote(path).lstrip("/")
        if not rel or path.endswith("/"):
            rel += "index.html"
        target = (ROOT / rel).resolve()
        allowed = rel == "index.html" or rel.startswith(("edit/", "devices/", "content/", "assets/"))
        if not allowed or not target.is_relative_to(ROOT) or not target.is_file() or any(x.startswith(".") for x in rel.split("/")):
            return self.send_error(404)
        return super().do_GET()

    def do_HEAD(self):
        # Do not inherit the file handler's unrestricted metadata responses.
        self.send_response(405)
        self.send_header("Allow", "GET, POST")
        self.end_headers()

    def do_POST(self):
        if self.path != "/api/draft":
            return self.send_error(404)
        if (self.headers.get("Host") != urlparse(ORIGIN).netloc
                or self.headers.get("Origin") != ORIGIN
                or self.headers.get_content_type() != "application/json"):
            return self.send_json(403, {"error": "Untrusted request"})
        token = self.token()
        if not token:
            return self.send_json(401, {"error": "Sign in first"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= LIMIT:
                return self.send_json(413, {"error": "Content exceeds limit"})
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict) or set(data) != {"content", "baseSha"}:
                raise ValueError("Invalid draft")
            return self.send_json(201, draft(token, data["content"], data["baseSha"]))
        except ValueError as exc:
            return self.send_json(400, {"error": str(exc)})
        except (OSError, KeyError):
            return self.send_json(502, {"error": "GitHub could not create the draft. Check for an existing draft before retrying."})

    def accept_token(self, token):
        if not token or api("/user", token).get("id") != OWNER:
            return self.send_json(403, {"error": "This editor is owner-only"})
        current = datetime.now().timestamp()
        for key, value in tuple(sessions.items()):
            if value[1] < current:
                sessions.pop(key, None)
        if len(sessions) > 40:
            return self.send_json(429, {"error": "Too many sessions"})
        session = secrets.token_urlsafe(32)
        sessions[session] = (token, current + 3600)
        return self.redirect("/edit/", ("editor_session", session, 3600))

if __name__ == "__main__":
    LOCAL = os.environ.get("EDITOR_LOCAL") == "1"
    OWNER = 94541768
    PORT = int(os.environ.get("PORT", "8765"))
    ORIGIN = (f"http://127.0.0.1:{PORT}" if LOCAL else os.environ["EDITOR_ORIGIN"].rstrip("/"))
    if not LOCAL and (urlparse(ORIGIN).scheme != "https" or not urlparse(ORIGIN).netloc or urlparse(ORIGIN).path):
        raise SystemExit("Hosted mode requires a root HTTPS EDITOR_ORIGIN")
    CLIENT = "" if LOCAL else os.environ["EDITOR_GITHUB_CLIENT_ID"]
    SECRET = "" if LOCAL else os.environ["EDITOR_GITHUB_CLIENT_SECRET"]
    server = ThreadingHTTPServer(("127.0.0.1" if LOCAL else os.environ.get("BIND", "127.0.0.1"), PORT), Handler)
    server.serve_forever()
