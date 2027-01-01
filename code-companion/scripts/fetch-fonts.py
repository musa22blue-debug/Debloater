"""Download the latin woff2 files for the app fonts and write assets/fonts.css.

The app ships its fonts locally so it looks the same offline as it does online.
Run from the project folder:  python scripts/fetch-fonts.py
"""
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "fonts"
CSS_URL = (
    "https://fonts.googleapis.com/css2?"
    "family=Inter:wght@400;500;600;700;800&"
    "family=Instrument+Serif:ital@0;1&"
    "family=JetBrains+Mono:wght@400;500;700&display=swap"
)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"


def fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def main() -> int:
    css = fetch(CSS_URL).decode("utf-8")
    OUT.mkdir(parents=True, exist_ok=True)
    blocks = re.findall(r"/\*\s*([\w-]+)\s*\*/\s*(@font-face\s*\{[^}]+\})", css)
    out = ["/* Code Companion local fonts (Inter, Instrument Serif, JetBrains Mono) — SIL OFL 1.1. */"]
    seen = {}
    for subset, block in blocks:
        if subset != "latin":
            continue
        family = re.search(r"font-family:\s*'([^']+)'", block).group(1)
        style = re.search(r"font-style:\s*(\w+)", block).group(1)
        weight = re.search(r"font-weight:\s*(\d+)", block).group(1)
        url = re.search(r"url\((https://[^)]+\.woff2)\)", block).group(1)
        name = f"{family.lower().replace(' ', '-')}-{weight}{'-italic' if style == 'italic' else ''}.woff2"
        if name not in seen:
            seen[name] = fetch(url)
            (OUT / name).write_bytes(seen[name])
            print(f"saved {name} ({len(seen[name]) // 1024} KB)")
        local = block.replace(f"url({url})", f"url(./fonts/{name})")
        local = re.sub(r"\s+", " ", local)
        out.append(local)
    (ROOT / "assets" / "fonts.css").write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"{len(seen)} font files, assets/fonts.css written")
    return 0


if __name__ == "__main__":
    sys.exit(main())
