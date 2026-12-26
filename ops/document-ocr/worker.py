"""Local-only PP-OCR worker. No request data is persisted or logged."""
import io
import re
from contextlib import closing
import json
import os
import socketserver
import time
from http.server import BaseHTTPRequestHandler

import cv2
import numpy as np
import pypdfium2 as pdfium
from PIL import Image, ImageOps
from paddleocr import PaddleOCR

SOCKET = "/ipc/ocr.sock"
DET, REC = "PP-OCRv6_medium_det", "PP-OCRv6_medium_rec"
ocr = PaddleOCR(
    text_detection_model_name=DET, text_detection_model_dir="./" + DET,
    text_recognition_model_name=REC, text_recognition_model_dir="./" + REC,
    use_doc_orientation_classify=False, use_doc_unwarping=False,
    use_textline_orientation=False, device="cpu", cpu_threads=2,
    enable_mkldnn=False, text_recognition_batch_size=6,
)


def decode(data, mime):
    if mime == "application/pdf":
        with closing(pdfium.PdfDocument(data)) as doc:
            for i in range(min(2, len(doc))):
                page = doc[i]
                w, h = page.get_size()
                if not (1 <= min(w, h) <= max(w, h) <= 20000):
                    raise ValueError()
                bitmap = page.render(scale=min(3, 1750 / max(w, h)))
                yield bitmap.to_pil().convert("RGB")
                bitmap.close()
                page.close()
    else:
        with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as im:
            if im.width * im.height > 16000000 or max(im.size) > 12000:
                raise ValueError()
            yield ImageOps.exif_transpose(im).convert("RGB")


def recognize(im):
    # Registration certificates put the ID in the header. Avoid transcribing
    # dozens of unrelated lines if the header already contains the GSTIN.
    if im.height > im.width:
        header = read_lines(im.crop((0, 0, im.width, round(im.height * 0.33))))
        if any(re.search(r"\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]", line["text"].upper()) for line in header):
            return header
    return read_lines(im)


def read_lines(im):
    w, h = im.size
    scale = min(2, max(720, min(1750, max(w, h))) / max(w, h))
    if scale != 1:
        im = im.resize((round(w * scale), round(h * scale)), Image.Resampling.LANCZOS)
    bgr = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR)
    result = ocr.predict(bgr, text_det_limit_side_len=960, text_det_limit_type="max")[0]
    return [{"text": t[:300], "score": round(float(s), 5)}
            for t, s in zip(result["rec_texts"][:300], result["rec_scores"])]


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, status, body):
        data = json.dumps(body, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.respond(200, {"models": [DET, REC]})

    def do_POST(self):
        start = time.monotonic()
        try:
            length = int(self.headers.get("Content-Length", 0))
            mime = self.headers.get_content_type()
            if self.path != "/read" or not 0 < length <= 4500000 or mime not in (
                "application/pdf", "image/jpeg", "image/png", "image/webp"
            ):
                return self.respond(400, {})
            data = self.rfile.read(length)
            pages = [recognize(im) for im in decode(data, mime)]
            self.respond(200, {"pages": pages, "ms": round(1000 * (time.monotonic() - start))})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:
            print("OCR failed", type(exc).__name__)
            self.respond(422, {})


class Server(socketserver.UnixStreamServer):
    def get_request(self):
        sock, peer = super().get_request()
        sock.settimeout(12)
        return sock, peer

    def handle_error(self, request, client_address):
        pass


if __name__ == "__main__":
    os.umask(0o077)
    if os.path.exists(SOCKET):
        os.unlink(SOCKET)
    with Server(SOCKET, Handler) as server:
        print("Ready", DET, REC)
        server.serve_forever()

