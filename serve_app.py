#!/usr/bin/env python3
"""
60 SECONDS TO BETRAYAL — Zero-Dependency Local & Wi-Fi PWA Server
Strictly serves ./app/ with accurate PWA MIME types, /favicon.ico mapping,
and auto-detected LAN Wi-Fi IP for instant mobile play.
"""

from __future__ import annotations

import argparse
import os
import posixpath
import socket
import sys
import urllib.parse
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
APP_DIR = ROOT_DIR / "app"

PWA_MIME_OVERRIDES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".ico": "image/png",
}


def detect_lan_ip() -> str:
    """Detect local Wi-Fi LAN IPv4 address without sending external traffic."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        ip = sock.getsockname()[0]
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    finally:
        sock.close()

    try:
        ip = socket.gethostbyname(socket.gethostname())
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    return "127.0.0.1"


class SecurePwaHandler(SimpleHTTPRequestHandler):
    """Strictly serves files inside APP_DIR with PWA headers and /favicon.ico mapping."""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        **PWA_MIME_OVERRIDES,
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(APP_DIR), **kwargs)

    def translate_path(self, path: str) -> str:
        parsed = urllib.parse.urlsplit(path)
        clean_path = posixpath.normpath(urllib.parse.unquote(parsed.path))

        # Map /favicon.ico directly to generated PWA app icon
        if clean_path == "/favicon.ico":
            return str(APP_DIR / "icons" / "icon-192.png")

        if clean_path in ("/", ""):
            return str(APP_DIR / "index.html")

        parts = [p for p in clean_path.split("/") if p and p not in (".", "..")]
        candidate = (APP_DIR.joinpath(*parts)).resolve()

        # Hard containment check strictly inside APP_DIR
        try:
            candidate.relative_to(APP_DIR.resolve())
        except ValueError:
            return str(APP_DIR / "__blocked__")

        if candidate.is_dir():
            return str(candidate / "index.html")
        return str(candidate)

    def guess_type(self, path: str) -> str:
        ext = Path(path).suffix.lower()
        if ext in PWA_MIME_OVERRIDES:
            return PWA_MIME_OVERRIDES[ext]
        return super().guess_type(path)

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-cache")
        if self.path.split("?", 1)[0].endswith("/sw.js") or self.path == "/sw.js":
            self.send_header("Service-Worker-Allowed", "/")
        super().end_headers()

    def list_directory(self, path: str):
        self.send_error(HTTPStatus.FORBIDDEN, "Directory listing disabled")
        return None


def bind_server(host: str, port: int, explicit_port: bool) -> tuple[ThreadingHTTPServer, int]:
    candidates = [port] if explicit_port else [port, 8081, 8088, 8000, 8888, 0]
    last_err: OSError | None = None
    for p in candidates:
        try:
            srv = ThreadingHTTPServer((host, p), SecurePwaHandler)
            return srv, srv.server_address[1]
        except OSError as err:
            last_err = err
    raise RuntimeError(f"Could not bind HTTP server: {last_err}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Serve 60 SECONDS TO BETRAYAL PWA over localhost & Wi-Fi")
    parser.add_argument("--host", default="0.0.0.0", help="Bind host (default: 0.0.0.0 for LAN Wi-Fi)")
    parser.add_argument("--port", type=int, default=8080, help="Port number (default: 8080)")
    parser.add_argument("--no-open", action="store_true", help="Do not auto-open browser window")
    args = parser.parse_args()

    if not APP_DIR.is_dir() or not (APP_DIR / "index.html").is_file():
        print(f"ERROR: Missing app directory or index.html at {APP_DIR}", file=sys.stderr)
        return 1

    explicit_port = "--port" in sys.argv
    server, actual_port = bind_server(args.host, args.port, explicit_port)
    lan_ip = detect_lan_ip()
    local_url = f"http://localhost:{actual_port}"
    wifi_url = f"http://{lan_ip}:{actual_port}"

    print("=" * 64)
    print("  60 SECONDS TO BETRAYAL // LOCAL + WI-FI PWA SERVER")
    print("=" * 64)
    print(f"  Serving strictly : {APP_DIR}")
    print(f"  PC Browser URL   : {local_url}")
    print(f"  Mobile Wi-Fi URL : {wifi_url}")
    print("  Tip: Open Mobile Wi-Fi URL on your phone (same Wi-Fi) and")
    print("       tap 'Add to Home Screen' to install as a full-screen app!")
    print("  Press Ctrl+C to stop.")
    print("=" * 64, flush=True)

    if not args.no_open:
        try:
            webbrowser.open(local_url)
        except Exception:
            pass

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
