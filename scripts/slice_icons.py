"""Slice the 3 generated 4x2 icon sheets into 24 crisp 96x96 RGBA WebP UI icons.

Removes the uniform dark-navy (#14182d) outer background via border flood-fill
with smooth edge feathering, preserves all interior dark details, trims and
centers each icon cleanly with uniform padding, and generates a visual contact
sheet at assets/renders/icons_sliced_sheet.png.
"""
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
ARTIFACT_DIR = Path(
    r"C:\Users\User\.t3\userdata\providers\antigravity\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32\antigravity-acp\brain\96bebf74-b1a6-4831-bd17-9b5ab04aebf7"
)
RENDERS_DIR = ROOT / "assets" / "renders"
OUT_DIR = ROOT / "src" / "assets" / "icons"
OUT_DIR.mkdir(parents=True, exist_ok=True)
RENDERS_DIR.mkdir(parents=True, exist_ok=True)

SHEETS = [
    (
        ARTIFACT_DIR / "icons_resources_raw_1797300289564.jpg",
        RENDERS_DIR / "icons_resources_raw.png",
        [
            "res_silicate", "res_carbon", "res_metal", "res_ice",
            "res_volatile", "res_plasma", "res_exotic", "res_civilization",
        ],
    ),
    (
        ARTIFACT_DIR / "icons_hq_upgrades_raw_1797300307792.jpg",
        RENDERS_DIR / "icons_hq_upgrades_raw.png",
        [
            "hq_support", "upg_cargo_magnet", "upg_ore_purity", "upg_containment_bay",
            "upg_market_negotiation", "upg_power", "upg_speed", "upg_radius",
        ],
    ),
    (
        ARTIFACT_DIR / "icons_tool_upgrades_raw_v2_1797300347527.jpg",
        RENDERS_DIR / "icons_tool_upgrades_raw.png",
        [
            "upg_pierce", "upg_capacity", "upg_chain", "upg_discount",
            "upg_cryo", "upg_armor_pierce", "upg_yield", "upg_utility",
        ],
    ),
]


def remove_bg_cell(cell: Image.Image) -> Image.Image:
    rgba = cell.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    # Estimate exact cell background color from the 4 corners (5x5 average)
    samples = []
    for cx in (2, w - 3):
        for cy in (2, h - 3):
            for dx in range(-2, 3):
                for dy in range(-2, 3):
                    r, g, b, _ = px[cx + dx, cy + dy]
                    samples.append((r, g, b))
    bg_r = sum(s[0] for s in samples) / len(samples)
    bg_g = sum(s[1] for s in samples) / len(samples)
    bg_b = sum(s[2] for s in samples) / len(samples)

    def dist(r, g, b):
        dr, dg, db = r - bg_r, g - bg_g, b - bg_b
        return (dr * dr + dg * dg + db * db) ** 0.5

    # Flood-fill outer background starting from all border pixels
    hard_thresh = 24.0
    soft_thresh = 46.0
    visited = [[False] * h for _ in range(w)]
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _ = px[x, y]
            if dist(r, g, b) < soft_thresh:
                visited[x][y] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[x][y]:
                r, g, b, _ = px[x, y]
                if dist(r, g, b) < soft_thresh:
                    visited[x][y] = True
                    q.append((x, y))

    bg_mask = [[False] * h for _ in range(w)]
    while q:
        x, y = q.popleft()
        r, g, b, _ = px[x, y]
        d = dist(r, g, b)
        if d <= hard_thresh:
            bg_mask[x][y] = True
            px[x, y] = (r, g, b, 0)
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h and not visited[nx][ny]:
                    visited[nx][ny] = True
                    q.append((nx, ny))
        elif d < soft_thresh:
            # Soft anti-aliased halo pixel next to outer background
            t = (d - hard_thresh) / (soft_thresh - hard_thresh)
            alpha = int(max(0, min(255, round(t * t * 255))))
            # Gently un-premultiply toward foreground so dark halo doesn't muddy edges
            if t > 0.15:
                nr = int(max(0, min(255, round((r - bg_r * (1 - t)) / t))))
                ng = int(max(0, min(255, round((g - bg_g * (1 - t)) / t))))
                nb = int(max(0, min(255, round((b - bg_b * (1 - t)) / t))))
            else:
                nr, ng, nb = r, g, b
            px[x, y] = (nr, ng, nb, alpha)
            # Continue only if fairly close to bg so faint glows fade cleanly
            if d < 32.0:
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < w and 0 <= ny < h and not visited[nx][ny]:
                        nr2, ng2, nb2, _ = px[nx, ny]
                        if dist(nr2, ng2, nb2) < 34.0:
                            visited[nx][ny] = True
                            q.append((nx, ny))

    # Tight bounding box based on alpha > 24
    min_x, min_y, max_x, max_y = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 24:
                if x < min_x: min_x = x
                if y < min_y: min_y = y
                if x > max_x: max_x = x
                if y > max_y: max_y = y

    if max_x < min_x:
        return rgba.resize((96, 96), Image.Resampling.LANCZOS)

    cropped = rgba.crop((min_x, min_y, max_x + 1, max_y + 1))
    cw, ch = cropped.size
    target = 96
    inner = 84  # ~6px clean breathing margin on each side
    scale = min(inner / cw, inner / ch)
    nw, nh = max(1, round(cw * scale)), max(1, round(ch * scale))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (target, target), (0, 0, 0, 0))
    canvas.paste(resized, ((target - nw) // 2, (target - nh) // 2), resized)
    return canvas


def main():
    saved = []
    for src, raw_copy, names in SHEETS:
        img = Image.open(src).convert("RGB")
        img.save(raw_copy)
        w, h = img.size
        cw, ch = w / 4.0, h / 2.0
        for idx, name in enumerate(names):
            col, row = idx % 4, idx // 4
            # Slight inner inset (2% margin) avoids accidental edge artifacts
            x0 = int(round(col * cw))
            y0 = int(round(row * ch))
            x1 = int(round((col + 1) * cw))
            y1 = int(round((row + 1) * ch))
            cell = img.crop((x0, y0, x1, y1))
            icon = remove_bg_cell(cell)
            out_path = OUT_DIR / f"{name}.webp"
            icon.save(out_path, format="WEBP", quality=92, method=6)
            saved.append((name, icon, out_path.stat().st_size))

    # Build verification contact sheet over dark navy UI panel color (#1d2340)
    cols = 6
    rows = (len(saved) + cols - 1) // cols
    tile_w, tile_h = 160, 148
    sheet = Image.new("RGB", (cols * tile_w + 32, rows * tile_h + 64), "#14182d")
    draw = ImageDraw.Draw(sheet)
    try:
        font = ImageFont.truetype("C:/Windows/Fonts/consola.ttf", 13)
        title_font = ImageFont.truetype("C:/Windows/Fonts/bahnschrift.ttf", 22)
    except Exception:
        font = ImageFont.load_default()
        title_font = font

    draw.text((20, 18), "SLICED UI ICONS (24 WEBP, 96x96 RGBA)", fill="#f5b700", font=title_font)
    for i, (name, icon, sz) in enumerate(saved):
        r, c = divmod(i, cols)
        x = 16 + c * tile_w
        y = 56 + r * tile_h
        draw.rounded_rectangle((x + 8, y + 4, x + tile_w - 8, y + tile_h - 8), radius=10, fill="#1d2340", outline="#323b5e")
        sheet.paste(icon, (x + (tile_w - 96) // 2, y + 12), icon)
        draw.text((x + tile_w // 2, y + 116), name, fill="#fff8e7", font=font, anchor="mt")

    sheet_path = RENDERS_DIR / "icons_sliced_sheet.png"
    sheet.save(sheet_path)
    total_kb = sum(s[2] for s in saved) / 1024
    print(f"Saved {len(saved)} icons ({total_kb:.1f} KB total) -> {OUT_DIR}")
    print(f"Contact sheet -> {sheet_path}")


if __name__ == "__main__":
    main()
