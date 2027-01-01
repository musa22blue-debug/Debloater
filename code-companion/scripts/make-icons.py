"""Draw the Code Companion icon and installer artwork.

The mark is a deep-indigo tile with a cream "C" and a golden pencil
(amber barrel, pale wood cone, dark graphite tip, coral eraser, cream ferrule).
Rasters are drawn at 4x and downsampled so edges stay crisp. The installer
header (150x57) and sidebar (164x314) bitmaps are drawn from the same mark.

Run from the project folder:
    python scripts/make-icons.py
"""
from __future__ import annotations

import json
import math
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "assets" / "brand"
TAURI_ICONS = ROOT / "src-tauri" / "icons"
FONT_DIR = Path("C:/Windows/Fonts")


def app_meta() -> tuple[str, str]:
    """Version and codename from the files that own them, so the artwork never drifts."""
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    lib = (ROOT / "src-tauri" / "src" / "lib.rs").read_text(encoding="utf-8")
    match = re.search(r'pub const CODENAME: &str = "([^"]+)"', lib)
    return version, match.group(1) if match else ""


APP_VERSION, APP_CODENAME = app_meta()

# ---------- palette ----------
TILE_TL = (58, 66, 136)
TILE_MID = (29, 34, 80)
TILE_BR = (10, 12, 32)
CREAM = (251, 247, 238)
INK = (27, 24, 36)
MUTED = (110, 104, 122)
TEAL = (74, 218, 200)
GOLD = (255, 217, 140)

# ---------- geometry (on a 1024 canvas) ----------
TILE = 64
TILE_R = 232
C_CX, C_CY, C_R, C_W = 408, 512, 176, 112
C_A0, C_A1 = 44.0, 316.0
PEN_CENTER = (774, 480)
PEN_ANGLE = 45  # PIL rotates counter-clockwise; local +x points at the tip

# Pencil parts along its local axis (tip at +170, eraser end at -196).
PEN_HALF = 46


def _lerp(a, b, t):
    return a + (b - a) * t


def _stops_color(stops, t):
    t = max(0.0, min(1.0, t))
    for i in range(len(stops) - 1):
        p0, c0 = stops[i]
        p1, c1 = stops[i + 1]
        if t <= p1:
            u = 0.0 if p1 == p0 else (t - p0) / (p1 - p0)
            return tuple(round(_lerp(c0[k], c1[k], u)) for k in range(3))
    return stops[-1][1]


def _diag_gradient(size, stops, flip=False):
    """Diagonal gradient from a tiny buffer scaled up (fast and smooth)."""
    n = 64
    buf = Image.new("RGB", (n, n))
    px = buf.load()
    for y in range(n):
        for x in range(n):
            t = (x + y) / (2.0 * (n - 1))
            if flip:
                t = 1.0 - t
            px[x, y] = _stops_color(stops, t)
    return buf.resize((size, size), Image.BICUBIC)


def _vert_gradient(size, stops):
    n = 128
    buf = Image.new("RGB", (1, n))
    px = buf.load()
    for y in range(n):
        px[0, y] = _stops_color(stops, y / (n - 1))
    return buf.resize((size, size), Image.BICUBIC)


def _glow_mask(size, cx, cy, rx, ry, power=1.7):
    """Soft elliptical alpha mask, computed on a 96px buffer and scaled."""
    n = 96
    buf = Image.new("L", (n, n), 0)
    px = buf.load()
    sx, sy = cx / 1024.0 * n, cy / 1024.0 * n
    srx, sry = rx / 1024.0 * n, ry / 1024.0 * n
    for y in range(n):
        for x in range(n):
            d = math.hypot((x - sx) / srx, (y - sy) / sry)
            if d < 1.0:
                px[x, y] = round(255 * (1.0 - d) ** power)
    return buf.resize((size, size), Image.BICUBIC)


def _star_points(cx, cy, ro, ri, points=4):
    pts = []
    for i in range(points * 2):
        ang = math.radians(i * (180.0 / points) - 90)
        rad = ro if i % 2 == 0 else ri
        pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
    return pts


def draw_icon(size: int) -> Image.Image:
    factor = 4 if size <= 128 else 2
    s = size * factor
    k = s / 1024.0

    def px(v):
        return v * k

    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))

    # ---------- tile ----------
    tile_box = (px(TILE), px(TILE), px(1024 - TILE), px(1024 - TILE))
    tile_mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(tile_mask).rounded_rectangle(tile_box, radius=px(TILE_R), fill=255)

    grad = _diag_gradient(s, [(0.0, (64, 74, 150)), (0.46, TILE_MID), (1.0, TILE_BR)]).convert("RGBA")
    img.paste(grad, (0, 0), tile_mask)

    def add_glow(cx, cy, rx, ry, color, alpha):
        nonlocal img
        mask = _glow_mask(s, cx, cy, rx, ry)
        mask = ImageChops.multiply(mask, tile_mask)
        mask = mask.point(lambda v: round(v * alpha / 255.0))
        layer = Image.new("RGBA", (s, s), color + (0,))
        layer.putalpha(mask)
        img = Image.alpha_composite(img, layer)

    add_glow(120, 110, 560, 470, (132, 118, 255), 150)   # violet bloom, top-left
    add_glow(930, 930, 520, 470, (34, 201, 184), 118)    # teal bloom, bottom-right
    add_glow(700, 250, 300, 260, (255, 190, 100), 34)    # warm lift behind the spark

    # glossy top edge + rim
    rim = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim)
    rd.rounded_rectangle(
        (px(TILE + 5), px(TILE + 5), px(1024 - TILE - 5), px(1024 - TILE - 5)),
        radius=px(TILE_R - 5), outline=(255, 255, 255, 44), width=max(2, round(px(4))),
    )
    rd.rounded_rectangle(
        (px(TILE), px(TILE), px(1024 - TILE), px(1024 - TILE)),
        radius=px(TILE_R), outline=(6, 8, 22, 130), width=max(2, round(px(6))),
    )
    img = Image.alpha_composite(img, rim)

    # soft shadow under the letter and pencil, clipped to the tile
    shadow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    box_r = C_R + C_W / 2  # Pillow draws arcs inside the box, so the centre line sits at C_R
    box = (px(C_CX - box_r), px(C_CY - box_r + 18), px(C_CX + box_r), px(C_CY + box_r + 18))
    sd.arc(box, start=C_A0, end=C_A1, fill=(4, 6, 20, 150), width=round(px(C_W)))
    for ang in (C_A0, C_A1):
        cx = C_CX + C_R * math.cos(math.radians(ang))
        cy = C_CY + 18 + C_R * math.sin(math.radians(ang))
        r = C_W / 2
        sd.ellipse((px(cx - r), px(cy - r), px(cx + r), px(cy + r)), fill=(4, 6, 20, 150))
    shadow = shadow.filter(ImageFilter.GaussianBlur(px(16)))
    alpha = shadow.split()[3]
    shadow.putalpha(ImageChops.multiply(alpha, tile_mask))
    img = Image.alpha_composite(img, shadow)

    # ---------- the "C" ----------
    c_mask = Image.new("L", (s, s), 0)
    cd = ImageDraw.Draw(c_mask)
    box = (px(C_CX - box_r), px(C_CY - box_r), px(C_CX + box_r), px(C_CY + box_r))
    cd.arc(box, start=C_A0, end=C_A1, fill=255, width=round(px(C_W)))
    cap_r = px(C_W) / 2
    for ang in (C_A0, C_A1):
        cx = px(C_CX + C_R * math.cos(math.radians(ang)))
        cy = px(C_CY + C_R * math.sin(math.radians(ang)))
        cd.ellipse((cx - cap_r, cy - cap_r, cx + cap_r, cy + cap_r), fill=255)
    c_fill = _vert_gradient(s, [(0.0, (255, 253, 246)), (0.55, (250, 244, 231)), (1.0, (236, 226, 207))]).convert("RGBA")
    c_fill.putalpha(c_mask)
    img = Image.alpha_composite(img, c_fill)

    # ---------- pencil ----------
    cx0, cy0 = px(PEN_CENTER[0]), px(PEN_CENTER[1])

    def P(u, v):
        return (cx0 + px(u), cy0 + px(v))

    def rect(d, x0, y0, x1, y1, r, fill):
        d.rounded_rectangle((P(x0, y0), P(x1, y1)), radius=px(r), fill=fill)

    def make_pencil():
        layer = Image.new("RGBA", (s, s), (0, 0, 0, 0))

        def with_overlay(draw_fn):
            nonlocal layer
            over = Image.new("RGBA", (s, s), (0, 0, 0, 0))
            draw_fn(ImageDraw.Draw(over))
            layer = Image.alpha_composite(layer, over)

        # eraser (coral) with a soft highlight and shade
        d = ImageDraw.Draw(layer)
        rect(d, -196, -44, -132, 44, 24, (240, 124, 154, 255))
        with_overlay(lambda o: rect(o, -190, -38, -136, -10, 16, (255, 176, 196, 120)))
        with_overlay(lambda o: rect(o, -190, 20, -136, 38, 14, (196, 78, 110, 95)))

        # ferrule (cream metal) with two ridges
        d = ImageDraw.Draw(layer)
        rect(d, -150, -48, -112, 48, 9, (236, 225, 200, 255))
        with_overlay(lambda o: rect(o, -150, -48, -112, -22, 9, (255, 249, 232, 150)))
        with_overlay(lambda o: rect(o, -150, 24, -112, 48, 9, (190, 170, 132, 120)))
        with_overlay(lambda o: [o.line([P(u, -44), P(u, 44)], fill=(168, 148, 110, 190), width=max(1, round(px(3.4)))) for u in (-138, -126)])

        # barrel: mask + amber gradient
        b_mask = Image.new("L", (s, s), 0)
        ImageDraw.Draw(b_mask).rounded_rectangle((P(-118, -PEN_HALF), P(60, PEN_HALF)), radius=px(9), fill=255)
        barrel_grad = _vert_gradient(
            s,
            [(0.0, (255, 228, 150)), (0.16, (255, 207, 104)), (0.46, (246, 171, 62)),
             (0.74, (226, 137, 30)), (1.0, (180, 100, 16))],
        ).convert("RGBA")
        barrel_grad.putalpha(b_mask)
        layer = Image.alpha_composite(layer, barrel_grad)
        with_overlay(lambda o: rect(o, -110, -38, 52, -27, 6, (255, 255, 255, 95)))       # gloss
        with_overlay(lambda o: rect(o, -110, 20, 54, 26, 3, (122, 66, 8, 80)))            # facet line
        with_overlay(lambda o: rect(o, -116, -PEN_HALF, -106, PEN_HALF, 4, (140, 78, 12, 60)))  # joint

        # wood cone, lower shade and top highlight
        d = ImageDraw.Draw(layer)
        d.polygon([P(58, -PEN_HALF), P(58, PEN_HALF), P(170, 0)], fill=(247, 227, 192, 255))
        with_overlay(lambda o: o.polygon([P(58, 8), P(58, PEN_HALF), P(170, 0)], fill=(222, 186, 132, 185)))
        with_overlay(lambda o: o.polygon([P(58, -PEN_HALF), P(58, -24), P(120, -13)], fill=(255, 247, 228, 190)))
        with_overlay(lambda o: o.line([P(58, -PEN_HALF), P(58, PEN_HALF)], fill=(168, 108, 28, 105), width=max(1, round(px(4)))))

        # graphite tip with a glint
        d = ImageDraw.Draw(layer)
        d.polygon([P(132, -16), P(132, 16), P(170, 0)], fill=(34, 36, 60, 255))
        d.polygon([P(132, 3), P(132, 16), P(170, 0)], fill=(18, 20, 36, 255))
        with_overlay(lambda o: o.line([P(138, -9), P(156, -2)], fill=(255, 255, 255, 85), width=max(1, round(px(3)))))

        return layer.rotate(PEN_ANGLE, resample=Image.BICUBIC, center=(cx0, cy0))

    pencil = make_pencil()

    # pencil shadow, clipped to the tile
    p_shadow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(p_shadow).rounded_rectangle(
        (P(-192, -PEN_HALF + 14), P(160, PEN_HALF + 16)), radius=px(30), fill=(4, 6, 22, 130)
    )
    p_shadow = p_shadow.rotate(PEN_ANGLE, resample=Image.BICUBIC, center=(cx0, cy0))
    p_shadow = p_shadow.filter(ImageFilter.GaussianBlur(px(18)))
    p_alpha = ImageChops.multiply(p_shadow.split()[3], tile_mask)
    p_shadow.putalpha(p_alpha)
    img = Image.alpha_composite(img, p_shadow)
    img = Image.alpha_composite(img, pencil)

    # ---------- sparkles ----------
    d = ImageDraw.Draw(img)
    big = [(px(x), px(y)) for x, y in _star_points(840, 262, 44, 10.5)]
    d.polygon(big, fill=GOLD + (255,))
    d.line([(px(840), px(236)), (px(840), px(256))], fill=(255, 250, 235, 190), width=max(1, round(px(4))))
    small = [(px(x), px(y)) for x, y in _star_points(764, 222, 16, 4.2)]
    d.polygon(small, fill=(255, 232, 178, 210))

    return img.resize((size, size), Image.LANCZOS)


def write_svg(path: Path, with_tile: bool):
    a0, a1 = math.radians(C_A0), math.radians(C_A1)
    sx, sy = C_CX + C_R * math.cos(a0), C_CY + C_R * math.sin(a0)
    ex, ey = C_CX + C_R * math.cos(a1), C_CY + C_R * math.sin(a1)
    big = " ".join(f"{x:.1f},{y:.1f}" for x, y in _star_points(840, 262, 44, 10.5))
    small = " ".join(f"{x:.1f},{y:.1f}" for x, y in _star_points(764, 222, 16, 4.2))
    defs = """  <defs>
    <linearGradient id="tile" x1="0.08" y1="0" x2="0.92" y2="1">
      <stop offset="0" stop-color="#404a96"/>
      <stop offset="0.46" stop-color="#1d2250"/>
      <stop offset="1" stop-color="#0a0c20"/>
    </linearGradient>
    <radialGradient id="glowA" cx="0.12" cy="0.1" r="0.72">
      <stop offset="0" stop-color="#8476ff" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#8476ff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="0.92" cy="0.94" r="0.66">
      <stop offset="0" stop-color="#22c9b8" stop-opacity="0.44"/>
      <stop offset="1" stop-color="#22c9b8" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="tileClip"><rect x="64" y="64" width="896" height="896" rx="232"/></clipPath>
    <linearGradient id="cFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fffdf6"/>
      <stop offset="0.6" stop-color="#faf4e7"/>
      <stop offset="1" stop-color="#ece2cf"/>
    </linearGradient>
    <linearGradient id="barrel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffe496"/>
      <stop offset="0.16" stop-color="#ffcf68"/>
      <stop offset="0.46" stop-color="#f6ab3e"/>
      <stop offset="0.76" stop-color="#e2891e"/>
      <stop offset="1" stop-color="#b46410"/>
    </linearGradient>
    <linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fbe9c6"/>
      <stop offset="1" stop-color="#e2c08c"/>
    </linearGradient>
    <linearGradient id="graphite" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#33365a"/>
      <stop offset="1" stop-color="#121428"/>
    </linearGradient>
    <linearGradient id="eraser" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffa6bd"/>
      <stop offset="0.55" stop-color="#f07c9a"/>
      <stop offset="1" stop-color="#d65c80"/>
    </linearGradient>
    <linearGradient id="ferrule" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff8e6"/>
      <stop offset="0.6" stop-color="#ecdfc4"/>
      <stop offset="1" stop-color="#c8b28a"/>
    </linearGradient>
  </defs>
"""
    tile = """  <g clip-path="url(#tileClip)">
    <rect x="64" y="64" width="896" height="896" fill="url(#tile)"/>
    <rect x="64" y="64" width="896" height="896" fill="url(#glowA)"/>
    <rect x="64" y="64" width="896" height="896" fill="url(#glowB)"/>
  </g>
  <rect x="69" y="69" width="886" height="886" rx="227" fill="none" stroke="#ffffff" stroke-opacity="0.17" stroke-width="4"/>
  <rect x="64" y="64" width="896" height="896" rx="232" fill="none" stroke="#060816" stroke-opacity="0.5" stroke-width="6"/>
""" if with_tile else ""
    cx, cy = PEN_CENTER
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" role="img" aria-label="Code Companion">
{defs}{tile}  <path d="M {sx:.1f} {sy + 12:.1f} A {C_R} {C_R} 0 1 1 {ex:.1f} {ey + 12:.1f}" fill="none" stroke="#040614" stroke-opacity="0.3" stroke-width="{C_W}" stroke-linecap="round"/>
  <path d="M {sx:.1f} {sy:.1f} A {C_R} {C_R} 0 1 1 {ex:.1f} {ey:.1f}" fill="none" stroke="url(#cFill)" stroke-width="{C_W}" stroke-linecap="round"/>
  <g transform="translate({cx} {cy}) rotate(-45)">
    <rect x="-196" y="-44" width="64" height="88" rx="24" fill="url(#eraser)"/>
    <rect x="-190" y="-38" width="54" height="26" rx="13" fill="#ffffff" opacity="0.22"/>
    <rect x="-150" y="-48" width="40" height="96" rx="9" fill="url(#ferrule)"/>
    <path d="M-138-44V44M-126-44V44" stroke="#a8946e" stroke-opacity="0.7" stroke-width="3.4"/>
    <rect x="-118" y="-46" width="178" height="92" rx="9" fill="url(#barrel)"/>
    <rect x="-110" y="-38" width="162" height="11" rx="5.5" fill="#ffffff" opacity="0.36"/>
    <rect x="-110" y="20" width="164" height="6" rx="3" fill="#7a4208" opacity="0.3"/>
    <rect x="-116" y="-46" width="10" height="92" rx="4" fill="#965610" opacity="0.22"/>
    <polygon points="58,-46 58,46 170,0" fill="url(#wood)"/>
    <polygon points="58,8 58,46 170,0" fill="#d9ad6c" opacity="0.55"/>
    <polygon points="58,-46 58,-24 120,-13" fill="#fff5e0" opacity="0.6"/>
    <path d="M58-46V46" stroke="#b07422" stroke-opacity="0.4" stroke-width="4"/>
    <polygon points="132,-16 132,16 170,0" fill="url(#graphite)"/>
    <path d="M138-9L156-2" stroke="#ffffff" stroke-opacity="0.32" stroke-width="3"/>
  </g>
  <polygon points="{big}" fill="#ffd98c"/>
  <polygon points="{small}" fill="#ffe8b2" opacity="0.82"/>
</svg>
'''
    path.write_text(svg, encoding="utf-8")


# ---------- installer artwork ----------

def _font(name: str, size: int):
    for cand in (name, "segoeui.ttf", "arial.ttf"):
        path = FONT_DIR / cand
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def _fit_font(draw, text, name, start, minimum, max_width):
    size = start
    while size > minimum:
        font = _font(name, size)
        if draw.textlength(text, font=font) <= max_width:
            return font
        size -= 1
    return _font(name, minimum)


def draw_header() -> Image.Image:
    """150x57 MUI header: cream band with the mark and the product name."""
    img = Image.new("RGB", (150, 57), (250, 246, 236))
    draw = ImageDraw.Draw(img)
    icon = draw_icon(96).resize((42, 42), Image.LANCZOS)
    img.paste(icon, (6, 8), icon)
    title = "Code Companion"
    title_font = _fit_font(draw, title, "segoeuib.ttf", 12, 10, 87)
    draw.text((54, 14), title, font=title_font, fill=INK)
    sub_font = _font("segoeui.ttf", 8)
    draw.text((54, 31), f"v{APP_VERSION}  \u00b7  {APP_CODENAME}", font=sub_font, fill=MUTED)
    # thin accent rule under the text to tie into the app palette
    draw.rounded_rectangle((54, 45, 78, 47), radius=1, fill=(32, 190, 172))
    return img


def _check_mark(draw, x, y, color, scale=1):
    """Small teal check mark (no dots)."""
    pts = [(x + 1.0 * scale, y + 6.6 * scale), (x + 4.4 * scale, y + 10.0 * scale), (x + 11.2 * scale, y + 2.0 * scale)]
    draw.line(pts, fill=color, width=max(2, round(2.2 * scale)), joint="curve")


def draw_sidebar() -> Image.Image:
    """164x314 welcome/finish sidebar: deep indigo, mark, serif name, quiet facts."""
    w, h, ss = 164, 314, 3
    s = ss
    img = Image.new("RGBA", (w * s, h * s), (0, 0, 0, 255))

    # background gradient + blooms
    def small_grad():
        n = 64
        buf = Image.new("RGB", (n, n))
        p = buf.load()
        for yy in range(n):
            for xx in range(n):
                t = (xx * 0.65 + yy) / (n * 1.65)
                p[xx, yy] = _stops_color([(0.0, (52, 59, 128)), (0.42, (25, 29, 70)), (1.0, (9, 11, 28))], t)
        return buf.resize((w * s, h * s), Image.BICUBIC)

    bg = small_grad().convert("RGBA")
    img = bg

    def glow(cx, cy, rx, ry, color, alpha):
        nonlocal img
        n = 80
        m = Image.new("L", (n, n), 0)
        p = m.load()
        for yy in range(n):
            for xx in range(n):
                d = math.hypot((xx - cx / w * n) / (rx / w * n), (yy - cy / h * n) / (ry / h * n))
                if d < 1.0:
                    p[xx, yy] = round(255 * (1 - d) ** 1.8 * alpha / 255)
        m = m.resize((w * s, h * s), Image.BICUBIC)
        layer = Image.new("RGBA", (w * s, h * s), color + (0,))
        layer.putalpha(m)
        img = Image.alpha_composite(img, layer)

    glow(-6, 40, 150, 190, (128, 114, 255), 150)
    glow(170, 300, 170, 170, (30, 194, 178), 110)
    glow(120, 30, 90, 90, (255, 190, 110), 26)

    # mark
    icon = draw_icon(256).resize((82 * s, 82 * s), Image.LANCZOS)
    img.alpha_composite(icon, ((w - 82) // 2 * s, 26 * s))

    draw = ImageDraw.Draw(img)

    # serif wordmark
    word = "Code Companion"
    wf = _fit_font(draw, word, "georgiab.ttf", 18 * s, 12 * s, 140 * s)
    ww = draw.textlength(word, font=wf)
    draw.text(((w * s - ww) / 2, 122 * s), word, font=wf, fill=(251, 247, 238, 255))

    # accent rule (teal to gold)
    rx0, rx1, ry = 58 * s, 106 * s, 154 * s
    for xx in range(rx0, rx1):
        t = (xx - rx0) / max(1, rx1 - rx0 - 1)
        col = tuple(round(_lerp(a, b, t)) for a, b in zip((58, 214, 196), (255, 200, 112)))
        draw.line([(xx, ry), (xx, ry + 2 * s)], fill=col + (255,))

    # tagline
    tag_font = _font("segoeui.ttf", 10 * s)
    for i, line in enumerate(("Study studio for", "Python & Godot")):
        lw = draw.textlength(line, font=tag_font)
        draw.text(((w * s - lw) / 2, (168 + i * 15) * s), line, font=tag_font, fill=(201, 197, 224, 255))

    # facts with check badges (no dots)
    facts = ("Real Python playground", "89 guided lessons", "Quick games and revision")
    fact_font = _font("segoeui.ttf", 9 * s)
    base_y = 222
    for i, line in enumerate(facts):
        y = base_y + i * 20
        _check_mark(draw, 20 * s, y * s, (86, 222, 204), scale=s)
        draw.text((40 * s, (y + 1) * s), line, font=fact_font, fill=(220, 216, 236, 255))

    # footer version
    foot_font = _font("segoeui.ttf", 8 * s)
    foot = f"v{APP_VERSION}  \u00b7  {APP_CODENAME}"
    fw = draw.textlength(foot, font=foot_font)
    draw.text(((w * s - fw) / 2, 291 * s), foot, font=foot_font, fill=(139, 135, 170, 255))

    return img.resize((w, h), Image.LANCZOS).convert("RGB")


def main():
    BRAND.mkdir(parents=True, exist_ok=True)
    TAURI_ICONS.mkdir(parents=True, exist_ok=True)

    write_svg(BRAND / "icon.svg", True)
    write_svg(BRAND / "mark.svg", False)

    big = draw_icon(1024)
    big.save(BRAND / "icon-1024.png")
    for size in (512, 256, 180, 128, 64, 48, 32, 16):
        draw_icon(size).save(BRAND / f"icon-{size}.png")
    draw_icon(256).save(BRAND / "icon.png")

    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    icon256 = draw_icon(256)
    icon256.save(BRAND / "icon.ico", format="ICO", sizes=ico_sizes)
    icon256.save(TAURI_ICONS / "icon.ico", format="ICO", sizes=ico_sizes)
    draw_icon(32).save(TAURI_ICONS / "32x32.png")
    draw_icon(128).save(TAURI_ICONS / "128x128.png")
    draw_icon(256).save(TAURI_ICONS / "128x128@2x.png")

    header = draw_header()
    header.save(TAURI_ICONS / "nsis-header.bmp", format="BMP")
    sidebar = draw_sidebar()
    sidebar.save(TAURI_ICONS / "nsis-sidebar.bmp", format="BMP")

    print("icons written: brand + tauri + nsis header/sidebar")


if __name__ == "__main__":
    main()
