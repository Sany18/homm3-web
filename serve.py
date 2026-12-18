#!/usr/bin/env python3
"""Local server for the HoMM3 web build: http://127.0.0.1:8080/

    python3 serve.py [port]

- /homm-3/game -> homm-3/index.html, the rest of /homm-3/ from homm-3/ (shell, engine) and homm-3/data/ (your game files).
- COOP/COEP headers: the engine uses threads (SharedArrayBuffer) and needs a cross-origin isolated page.
- Range requests (the launcher reads big files in parts).
- No service worker (sw.js is a 404): the page loads everything straight from this server.
- offline.json is made on the fly from the files that are really there (the launcher finds music by it).
- / sets the flag the page needs to start without a worker, then opens the game (English: ?lang=en).
"""
import http.server, json, os, sys, urllib.parse

ROOT = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.join(ROOT, 'homm-3')
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
ISOLATION = {'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp',
             'Cross-Origin-Resource-Policy': 'same-origin', 'Cache-Control': 'no-store'}
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
         '.wasm': 'application/wasm', '.png': 'image/png', '.ogg': 'audio/ogg', '.webmanifest': 'application/manifest+json'}
START = b"""<!doctype html><meta charset="utf-8"><title>HoMM3 local</title>
<script>sessionStorage.setItem('alter-sw-reload-homm-3', String(Date.now()));
location.replace('/homm-3/game' + (location.search || '?lang=en'));</script>"""


def offline_json():
    files = []
    for base, _, names in os.walk(GAME, followlinks=True):
        for n in names:
            full = os.path.join(base, n)
            rel = os.path.relpath(full, GAME).replace(os.sep, '/')
            if rel == 'offline.json' or n.startswith('.'):
                continue
            files.append([rel, os.path.getsize(full)])
    files.sort()
    return json.dumps({'files': files}).encode()


class Handler(http.server.BaseHTTPRequestHandler):
    def send(self, status, body=b'', ctype='text/plain', extra=None):
        self.send_response(status)
        for k, v in {**ISOLATION, 'Content-Type': ctype, 'Content-Length': str(len(body)), **(extra or {})}.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if path == '/':
            return self.send(200, START, 'text/html; charset=utf-8')
        if not path.startswith('/homm-3/'):
            return self.send(404)
        rel = path[len('/homm-3/'):]
        if rel in ('', 'game'):
            rel = 'index.html'
        if rel == 'sw.js':
            return self.send(404)
        if rel == 'offline.json':
            return self.send(200, offline_json(), 'application/json')
        file = os.path.normpath(os.path.join(GAME, rel))   # data/ may be a link to your game folder: no realpath
        if not file.startswith(GAME + os.sep) or not os.path.isfile(file):
            return self.send(404)
        size = os.path.getsize(file)
        start, end, status = 0, size - 1, 200
        rng = self.headers.get('Range', '')
        if rng.startswith('bytes='):
            a, _, b = rng[6:].partition('-')
            if a:
                start = int(a)
                if b:
                    end = min(int(b), size - 1)
            elif b:
                start = max(0, size - int(b))
            if start > end:
                return self.send(416, extra={'Content-Range': 'bytes */%d' % size})
            status = 206
        self.send_response(status)
        headers = {**ISOLATION, 'Content-Type': TYPES.get(os.path.splitext(file)[1].lower(), 'application/octet-stream'),
                   'Content-Length': str(end - start + 1), 'Accept-Ranges': 'bytes'}
        if status == 206:
            headers['Content-Range'] = 'bytes %d-%d/%d' % (start, end, size)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command == 'HEAD':
            return
        with open(file, 'rb') as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(left, 1 << 20))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError):
                    return
                left -= len(chunk)

    def log_message(self, fmt, *args):
        if args and str(args[1])[:1] in '45':
            sys.stderr.write('%s %s\n' % (args[1], args[0]))


print('HoMM3: http://127.0.0.1:%d/  (Ukrainian: /?lang=uk, needs homm-3/vcmi/uk.data)' % PORT)
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
