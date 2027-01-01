"""Package the current release for the update feed.

Run after `npm run app:installer`:
    python scripts/release-feed.py
    python scripts/release-feed.py --package exe

Use --package exe when the feed must offer the setup installer instead of the zip
(for example, when older installs cannot run the zip swap helper; the app then opens
the setup wizard). The default, zip, swaps the app exe in place and restarts it.

Reads the version from package.json, and the codename, published date and release notes
from src-tauri/src/lib.rs (the same date and notes the app shows in its What's new
window). The published date comes from the app's own PUBLISHED constant; --published may
restate that date, but a different value stops the script, so the app, the feed and the
page stay in step. The zip entry uses a fixed timestamp from the published date, so the
same build always produces the same zip bytes and SHA-256.
It copies the built exe and setup exe from src-tauri/target/release into releases/,
zips Code Companion.exe into releases/code-companion-<version>-windows-x64.zip, copies the
zip (or, with --package exe, the setup exe) into the update site, writes
updates-site/public/updates/latest.json with the file size and SHA-256, and
regenerates updates-site/public/index.html from the same version, date, package
size, package name and notes so the page never drifts from the feed. After that,
deploy the preview environment of the updates site and check the feed and package
over HTTPS.
"""
from __future__ import annotations

import argparse
import datetime
import hashlib
import html
import json
import re
import shutil
import zipfile
from pathlib import Path
from string import Template

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://code-companion-updates-57erjf-preview.freebuff.site"
REL = ROOT / "releases"
EXE = REL / "Code Companion.exe"
EXE_SRC = ROOT / "src-tauri" / "target" / "release" / "Code Companion.exe"
SETUP_DIR = ROOT / "src-tauri" / "target" / "release" / "bundle" / "nsis"
LIB = ROOT / "src-tauri" / "src" / "lib.rs"
SITE_UPDATES = ROOT / "updates-site" / "public" / "updates"
SITE_INDEX = ROOT / "updates-site" / "public" / "index.html"

PAGE_TEMPLATE = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Code Companion — Updates</title>
<meta name="description" content="Update feed for the Code Companion desktop app.">
<link rel="icon" type="image/png" href="icon.png">
<style>
  :root { --ink: #171a30; --muted: #5b6078; --paper: #faf6ec; --line: rgba(23, 26, 48, 0.12); --teal: #0f9a8c; --gold: #c97a10; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 32px 18px; color: var(--ink); background: radial-gradient(60% 60% at 15% 0%, #d9d2ff 0%, transparent 60%), radial-gradient(50% 50% at 100% 100%, #bdeee2 0%, transparent 60%), var(--paper); font: 15px/1.6 "Segoe UI", system-ui, -apple-system, sans-serif; }
  main { width: min(680px, 100%); background: rgba(255, 253, 247, 0.86); border: 1px solid var(--line); border-radius: 26px; padding: 34px 32px 28px; box-shadow: 0 40px 80px -50px rgba(16, 18, 40, 0.5); backdrop-filter: blur(16px); }
  .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 22px; }
  .brand img { width: 46px; height: 46px; border-radius: 13px; box-shadow: 0 14px 24px -14px rgba(14, 16, 36, 0.6); }
  .brand b { display: block; font-size: 15px; letter-spacing: -0.01em; }
  .brand small { color: var(--teal); font-size: 10.5px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
  .eyebrow { color: var(--teal); font-size: 11px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; }
  h1 { margin: 6px 0 6px; font-family: Georgia, "Times New Roman", serif; font-weight: 400; font-size: clamp(32px, 5vw, 44px); line-height: 1.05; letter-spacing: -0.02em; }
  h1 em { font-style: italic; color: #5546e8; }
  p.lead { color: var(--muted); margin: 0 0 20px; max-width: 52ch; }
  .meta { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 22px; }
  .pill { padding: 5px 11px; border-radius: 999px; border: 1px solid var(--line); font-size: 11.5px; font-weight: 650; color: var(--ink); background: rgba(255, 255, 255, 0.6); }
  .pill.teal { color: var(--teal); border-color: rgba(15, 154, 140, 0.3); background: rgba(15, 154, 140, 0.08); }
  h2 { margin: 0 0 12px; color: var(--teal); font-size: 11.5px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; display: flex; align-items: center; gap: 7px; }
  h2::before { content: ""; width: 7px; height: 7px; background: var(--teal); transform: rotate(45deg); border-radius: 1.5px; }
  ul { list-style: none; margin: 0 0 24px; padding: 0; display: grid; gap: 11px; }
  li { position: relative; padding-left: 22px; font-size: 14px; color: #2a2e4a; }
  li::before { content: ""; position: absolute; left: 2px; top: 8px; width: 6px; height: 6px; background: var(--teal); transform: rotate(45deg); border-radius: 1px; }
  footer { border-top: 1px solid var(--line); padding-top: 16px; display: flex; flex-wrap: wrap; gap: 8px 18px; justify-content: space-between; align-items: center; color: var(--muted); font-size: 12px; }
  code, a { font-family: ui-monospace, "Cascadia Code", Consolas, monospace; }
  a { color: var(--teal); font-weight: 600; text-decoration: none; }
  a:hover { text-decoration: underline; }
</style>
</head>
<body>
<main>
  <div class="brand">
    <img src="icon.png" alt="Code Companion icon" width="46" height="46">
    <div><b>Code Companion</b><small>Software updates</small></div>
  </div>
  <div class="eyebrow">Latest stable release</div>
  <h1>Version ${version} <em>${codename}.</em></h1>
  <p class="lead">This page is the public update feed for the Code Companion desktop app. The app reads <code>updates/latest.json</code> every time it launches, and the owner can install this release from inside the app.</p>
  <div class="meta">
    <span class="pill teal">Stable channel</span>
    <span class="pill">Codename ${codename}</span>
    <span class="pill">Published ${published_human}</span>
    <span class="pill">Windows x64 · Rust + Tauri</span>
    <span class="pill">${package_label} ${size_mb}</span>
  </div>
  <h2>What's new</h2>
  <ul>
${notes_html}
  </ul>
  <footer>
    <span>Feed file: <a href="updates/latest.json">updates/latest.json</a></span>
    <span>${package_label}: <a href="updates/${package_name}">${package_name}</a> (${size_mb})</span>
    <span>Updates are verified with SHA-256 before install.</span>
  </footer>
</main>
</body>
</html>
"""


def rust_strings(block: str) -> list[str]:
    """Read plain Rust string literals (JSON-compatible escapes) from a source block."""
    return [json.loads(literal) for literal in re.findall(r'"(?:[^"\\]|\\.)*"', block)]


def release_date(value: str, source: str) -> datetime.date:
    """Parse a YYYY-MM-DD release date or stop with a clear message."""
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise SystemExit(f"{source} must be a date in YYYY-MM-DD form")
    try:
        return datetime.date.fromisoformat(value)
    except ValueError:
        raise SystemExit(f"{source} must be a valid date in YYYY-MM-DD form")


def app_meta() -> tuple[str, str, list[str], str]:
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    lib = LIB.read_text(encoding="utf-8")
    codename_match = re.search(r'pub const CODENAME: &str = ("(?:[^"\\]|\\.)*");', lib)
    published_match = re.search(r'pub const PUBLISHED: &str = ("(?:[^"\\]|\\.)*");', lib)
    notes_match = re.search(r"pub const CURRENT_NOTES: &\[&str\] = &\[(.*?)\];", lib, re.S)
    if not codename_match or not published_match or not notes_match:
        raise SystemExit("CODENAME, PUBLISHED or CURRENT_NOTES not found in src-tauri/src/lib.rs")
    codename = rust_strings(codename_match.group(1))[0]
    published = rust_strings(published_match.group(1))[0]
    release_date(published, "PUBLISHED in src-tauri/src/lib.rs")
    notes = [note for note in rust_strings(notes_match.group(1)) if note.strip()]
    if not notes:
        raise SystemExit("CURRENT_NOTES is empty in src-tauri/src/lib.rs")
    return version, codename, notes, published


def format_size_mb(size_bytes: int) -> str:
    """Package size in MB with one decimal, the same number the page shows in every place."""
    return f"{size_bytes / (1024 * 1024):.1f} MB"


def format_published(published: str) -> str:
    """Turn an ISO date (YYYY-MM-DD) into a readable date such as 30 December 2026."""
    try:
        day = datetime.date.fromisoformat(published)
    except ValueError:
        return published
    return f"{day.day} {day.strftime('%B %Y')}"


def package_word(package_name: str) -> str:
    """Installer for the setup exe, package for the zip swap."""
    return "Installer" if package_name.lower().endswith(".exe") else "Package"


def render_release_page(version: str, codename: str, published: str, package_name: str, size_bytes: int, notes: list[str]) -> str:
    """Render updates-site/public/index.html from the same data written to latest.json."""
    notes_html = "\n".join(f"    <li>{html.escape(note)}</li>" for note in notes)
    return Template(PAGE_TEMPLATE).substitute(
        version=html.escape(version),
        codename=html.escape(codename),
        published=published,
        published_human=html.escape(format_published(published)),
        package_name=html.escape(package_name),
        package_label=html.escape(package_word(package_name)),
        size_mb=html.escape(format_size_mb(size_bytes)),
        notes_html=notes_html,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Build the update package, feed entry and release page for the current version.")
    parser.add_argument("--published", default=None, help="release date (YYYY-MM-DD); must match PUBLISHED in src-tauri/src/lib.rs")
    parser.add_argument("--min-version", default="1.0.0", help="oldest version this update supports")
    parser.add_argument("--package", choices=("zip", "exe"), default="zip", help="update file the feed offers: the zip swap (default) or the setup exe")
    args = parser.parse_args()

    version, codename, notes, app_published = app_meta()
    published = args.published or app_published
    release_day = release_date(published, "--published")
    if published != app_published:
        raise SystemExit(
            f"--published {published} differs from the app's built-in PUBLISHED date {app_published}. "
            "Set PUBLISHED in src-tauri/src/lib.rs, rebuild the installer, and run this script again."
        )
    setup_src = SETUP_DIR / f"Code Companion_{version}_x64-setup.exe"
    if not EXE_SRC.exists() or not setup_src.exists():
        raise SystemExit("The release build is missing. Run `npm run app:installer` first.")
    REL.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(EXE_SRC, EXE)
    shutil.copyfile(setup_src, REL / f"Code Companion Setup {version}.exe")
    for old in REL.glob("Code Companion Setup *.exe"):
        if old.name != f"Code Companion Setup {version}.exe":
            old.unlink()

    zip_name = f"code-companion-{version}-windows-x64.zip"
    zip_path = REL / zip_name
    for old in REL.glob("code-companion-*-windows-x64.zip"):
        if old != zip_path:
            old.unlink()
    # Use the published date as the zip entry's timestamp (not the exe's file time) so the
    # same build always gives the same zip bytes and a recorded SHA-256 stays true.
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as archive:
        info = zipfile.ZipInfo("Code Companion.exe", date_time=(release_day.year, release_day.month, release_day.day, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.create_system = 0
        info.external_attr = 0o600 << 16
        with EXE.open("rb") as source, archive.open(info, "w") as entry:
            shutil.copyfileobj(source, entry)

    SITE_UPDATES.mkdir(parents=True, exist_ok=True)
    if args.package == "exe":
        package_name = f"code-companion-{version}-windows-x64-setup.exe"
        package_path = SITE_UPDATES / package_name
        shutil.copyfile(setup_src, package_path)
    else:
        package_name = zip_name
        package_path = SITE_UPDATES / zip_name
        shutil.copyfile(zip_path, package_path)
    for old in SITE_UPDATES.iterdir():
        if old.name != package_name and old.name.startswith("code-companion-"):
            old.unlink()
    data = package_path.read_bytes()
    sha = hashlib.sha256(data).hexdigest()

    feed = {
        "schema": 1,
        "app": "code-companion",
        "channels": {
            "stable": {
                "version": version,
                "codename": codename,
                "published": published,
                "sizeBytes": len(data),
                "downloadUrl": f"{SITE}/updates/{package_name}",
                "sha256": sha,
                "minVersion": args.min_version,
                "notes": notes,
                "url": f"{SITE}/",
            }
        },
    }
    (SITE_UPDATES / "latest.json").write_text(json.dumps(feed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    SITE_INDEX.write_text(
        render_release_page(version, codename, published, package_name, len(data), notes),
        encoding="utf-8",
        newline="\n",
    )

    print(f"release {version} {codename} ({published})")
    print(f"package {package_path.relative_to(ROOT)}  {len(data)} bytes  ({args.package})")
    print(f"zip     {zip_path.relative_to(ROOT)}")
    print(f"sha256  {sha}")
    print(f"feed    updates-site/public/updates/latest.json ({len(notes)} notes)")
    print(f"page    updates-site/public/index.html ({package_word(package_name).lower()} {format_size_mb(len(data))})")
    print("next    deploy the preview environment of the updates site, then check the feed and package over HTTPS")


if __name__ == "__main__":
    main()
