"""Bundle the static replay with its fonts and all clips into one offline file."""

import base64
import json
import sys
from pathlib import Path

web = Path(__file__).resolve().parents[1] / "web"


def bundle():
    css = (web / "style.css").read_text()
    for font in ("font", "mono"):
        payload = base64.b64encode((web / f"{font}.woff2").read_bytes()).decode()
        css = css.replace(
            f"url({font}.woff2)", f"url(data:font/woff2;base64,{payload})"
        )
        css += "/*" + (web / f"{font}-license.txt").read_text() + "*/"
    html = (
        (web / "index.html")
        .read_text()
        .replace('<link rel="stylesheet" href="style.css" />', f"<style>{css}</style>")
        .replace('<script src="app.js" defer></script>', "")
    )
    files = [
        web / "report.json",
        web / "index.json",
        *sorted((web / "plays").glob("*.json")),
    ]
    data = {
        p.relative_to(web).with_suffix("").as_posix(): json.loads(p.read_text())
        for p in files
    }
    js = (
        "window.offlineData="
        + json.dumps(data, separators=(",", ":")).replace("<", r"\u003c")
        + ";\n"
    )
    return html.replace(
        "</body>", "<script>" + js + (web / "app.js").read_text() + "</script></body>"
    )


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(bundle())
