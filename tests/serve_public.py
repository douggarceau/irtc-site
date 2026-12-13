"""Serve only the disposable build for browser acceptance on loopback."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class Site(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.js':'text/javascript','.webmanifest':'application/manifest+json'}

    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(Path('public').resolve()),**kwargs)

    def send_head(self):
        # The update probes replace the worker more than once per second.
        # Last-Modified alone cannot distinguish these builds.
        if 'If-Modified-Since' in self.headers:
            del self.headers['If-Modified-Since']
        return super().send_head()

    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        super().end_headers()


class Server(ThreadingHTTPServer):
    request_queue_size=128


if __name__=='__main__':
    with Server(('127.0.0.1',8132),Site) as server:
        server.serve_forever()
