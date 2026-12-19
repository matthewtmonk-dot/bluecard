#!/usr/bin/env python3
"""
Run the trainer on the station network, with no internet.

    python serve.py

Then open the address it prints on the proctor's computer, and have everyone
else type the same address into their phone. On a local network like this the
QR code and the room code still work, because the relay is only needed when
people are on different networks.

Nothing to install. Any Python 3 will do.
"""
import http.server
import socket
import socketserver
import sys
import os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8099
ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        # never cache during a drill — you want edits to scenarios to show up
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass        # quiet


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))     # no packets actually sent
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    ip = lan_ip()
    print("\n  Blue Card Command Trainer")
    print("  " + "-" * 44)
    print(f"  On this computer : http://localhost:{PORT}")
    print(f"  On phones/tablets: http://{ip}:{PORT}")
    print("\n  Everyone must be on the same wifi.")
    print("  Press Ctrl+C to stop.\n")
    try:
        with Server(("0.0.0.0", PORT), Handler) as httpd:
            httpd.serve_forever()
    except KeyboardInterrupt:
        print("  Stopped.\n")
    except OSError as e:
        print(f"  Could not start on port {PORT}: {e}")
        print(f"  Try a different one:  python serve.py {PORT + 1}\n")
