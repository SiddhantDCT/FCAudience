"""Portable data, scripts, fonts and the local detector, with attribution."""

import base64
import html
import json
import re
import sys
from pathlib import Path

web = Path(__file__).resolve().parents[1] / "web"


def encode(path):
    return base64.b64encode((web / path).read_bytes()).decode()


def bundle():
    css = (web / "style.css").read_text()
    for name in ("font", "mono", "display"):
        asset = name + ".woff2"
        css = css.replace(
            f"url({asset})", "url(data:font/woff2;base64," + encode(asset) + ")"
        )
    doc = re.sub(
        r'<link rel="stylesheet" href="style.css"\s*/?>',
        lambda _: f"<style>{css}</style>",
        (web / "index.html").read_text(),
    )
    scripts = []

    def capture(m):
        scripts.append((web / m.group(1)).read_text())
        return ""

    doc = re.sub(r'<script src="([^"]+)"></script>', capture, doc)
    files = [
        web / name
        for name in [
            "weights.json",
            "report.json",
            "match.json",
            "index.json",
            "validation.json",
            "xg.json",
        ]
    ] + sorted((web / "plays").glob("*.json"))
    data = {
        p.relative_to(web).with_suffix("").as_posix(): json.loads(p.read_text())
        for p in files
    }
    assets = dict(
        model=encode("vision/yolox_nano.onnx"),
        module=encode("vision/ort-wasm-simd-threaded.mjs"),
        binary=encode("vision/ort-wasm-simd-threaded.wasm"),
    )
    notices = "\n".join(p.read_text() for p in sorted(web.rglob("*.txt")))
    tags = "<pre hidden>" + html.escape(notices) + "</pre>"
    tags += (
        "<script>window.offlineData="
        + json.dumps(data, separators=(",", ":")).replace("<", r"\u003c")
        + ";window.visionAssets="
        + json.dumps(assets)
        + "</script>"
    )
    for src in [(web / "vision/ort.wasm.min.js").read_text(), *scripts]:
        tags += "<script>" + src.replace("</script", r"<\/script") + "\n</script>"
    return doc.replace("</body>", tags + "</body>")


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(bundle())
