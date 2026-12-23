"""Gravity Sumo local server for playing over your home Wi-Fi.

Run:  python serve.py   (or double-click play-lan.bat)
Then open the address it prints on every device on the same Wi-Fi.

Besides serving the game files, it answers /__lan with this computer's
Wi-Fi address so the lobby's "Copy invite link" button gives a link that
works on other devices even if you opened the game at localhost.

For troubleshooting, each open game also reports a small status snapshot
(screen, round, phase, fighters) to /__state; open http://localhost:PORT/__state
to see the latest one from every device. Nothing leaves this computer.
"""
import json
import os
import socket
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT = os.path.dirname(os.path.abspath(__file__))


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # no packet is sent; just picks the outgoing interface
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


STATES = {}  # client id -> latest status snapshot (debug only, in memory)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def do_GET(self):
        if self.path.split("?")[0] == "/__lan":
            body = json.dumps({"ip": lan_ip(), "port": PORT}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.split("?")[0] == "/__state":
            body = json.dumps(STATES, indent=1).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/__state":
            self.send_error(404); return
        n = min(int(self.headers.get("Content-Length") or 0), 65536)
        try:
            d = json.loads(self.rfile.read(n) or b"{}")
            STATES[str(d.get("id", "?"))[:40]] = d
        except ValueError:
            pass
        self.send_response(204); self.end_headers()

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    ip = lan_ip()
    print("Gravity Sumo is running!")
    print(f"  This computer:          http://localhost:{PORT}")
    print(f"  Other devices on Wi-Fi: http://{ip}:{PORT}")
    print("Keep this window open while you play. Ctrl+C to stop.")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
