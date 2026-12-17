"""로컬 개발용 JANUS ONNX API 서버 (CORS 허용, ThreadingHTTPServer).

사용법:
  python scripts/local_api.py
  NEXT_PUBLIC_API_BASE=http://127.0.0.1:3001 npm run dev
"""
from http.server import ThreadingHTTPServer
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("JANUS_MODELS_DIR", os.path.abspath(os.path.join(ROOT, "..", "janus-demo", "models")))
sys.path.insert(0, os.path.join(ROOT, "api"))

import generate  # noqa: E402


class LocalCorsHandler(generate.handler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def log_message(self, fmt, *args):
        print(f"[local_api] {self.address_string()} {fmt % args}", flush=True)


def main():
    host = os.environ.get("JANUS_API_HOST", "127.0.0.1")
    port = int(os.environ.get("JANUS_API_PORT", "8787"))
    print(f"[local_api] JANUS_MODELS_DIR={generate.MODELS_DIR}", flush=True)
    print(f"[local_api] Listening on http://{host}:{port}", flush=True)
    ThreadingHTTPServer((host, port), LocalCorsHandler).serve_forever()


if __name__ == "__main__":
    main()
