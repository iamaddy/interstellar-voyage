import http.server, sys, os, urllib.parse
ROOT = os.getcwd()
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a): pass
    def do_POST(self):
        # promo capture: POST /__frame?dir=frames&name=f00001.jpg  (body = file bytes)
        u = urllib.parse.urlparse(self.path)
        if u.path != '/__frame':
            self.send_response(404); self.end_headers(); return
        q = urllib.parse.parse_qs(u.query)
        d = os.path.basename(q.get('dir', ['frames'])[0]); name = os.path.basename(q.get('name', ['x.bin'])[0])
        out = os.path.join(ROOT, 'promo', d); os.makedirs(out, exist_ok=True)
        n = int(self.headers.get('Content-Length', 0))
        with open(os.path.join(out, name), 'wb') as f: f.write(self.rfile.read(n))
        self.send_response(200); self.end_headers(); self.wfile.write(b'ok')
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
