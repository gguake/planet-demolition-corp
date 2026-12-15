"""Render one molecular / lattice icon per material in Blender 4.5 LTS.

Run blender -b --factory-startup --python-exit-code 1 --python scripts/blender/generate_molecules.py

Blender renders 384px transparent PNGs into a scratch folder; the system
Python (Pillow) then crops, adds glow, writes src/assets/molecules/<id>.webp
(160px RGBA) and the contact sheet assets/renders/molecules_sheet.png.

Optional environment variables for iterating:
  MOLECULE_ONLY     comma separated ids to re-render (others keep their webp)
  MOLECULE_RAW_DIR  keep the raw PNGs in this folder instead of a temp dir
"""
import math
import os
import random
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src" / "assets" / "molecules"
SHEET = ROOT / "assets" / "renders" / "molecules_sheet.png"
RAW_SIZE = 384
ICON_SIZE = 160
FILL = 0.84

# id -> (formula label, glow strength used by the post process)
SPECS = {
    "regolith": ("SiO₂·FeO·Al₂O₃", 0.0),
    "carbonaceous_chondrite": ("C + silicate·OH", 0.0),
    "olivine": ("Mg₂SiO₄", 0.0),
    "basalt": ("CaAl₂Si₂O₈+(Mg,Fe)SiO₃", 0.0),
    "quartz": ("SiO₂", 0.0),
    "iron_oxide_sand": ("Fe₂O₃", 0.0),
    "bridgmanite": ("MgSiO₃", 0.15),
    "iron_nickel": ("Fe-Ni", 0.0),
    "platinum_group": ("Pt-Ir-Os-Pd", 0.2),
    "dense_iron_core": ("Fe (hcp)", 0.7),
    "sulfur": ("S₈", 0.0),
    "tholin": ("CxHyNz", 0.0),
    "biosphere": ("C₆H₁₀O₅", 0.0),
    "silicon_carbide": ("SiC", 0.0),
    "diamond": ("C (diamond)", 0.45),
    "city_block": ("CaO·SiO₂ + Fe", 0.3),
    "tech_core": ("Ti-Hf-C + ⁿX", 1.0),
    "neutronium": ("n⁰", 0.7),
    "coprolite_slag": ("(Fe,Si)Oₓ", 0.0),
    "obsidian_glass": ("SiO₂ (glass)", 0.15),
    "ice_crystal": ("H₂O (Ice VII)", 0.15),
    "bismuth_crystal": ("Bi", 0.2),
    "pyrite_vein": ("FeS₂", 0.1),
    "neutron_crust": ("n⁰ (pasta)", 0.6),
    "ancient_monolith": ("1 : 4 : 9", 0.8),
    "magma": ("SiO₂-MgO-FeO", 0.9),
    "water": ("H₂O", 0.0),
    "ammonia": ("NH₃", 0.0),
    "methane": ("CH₄", 0.0),
    "metallic_hydrogen": ("H (metallic)", 0.6),
    "liquid_sulfur": ("S₈ (melt)", 0.7),
    "superfluid_helium": ("⁴He (He-II)", 0.7),
    "carbon_dioxide": ("CO₂", 0.0),
    "air": ("N₂/O₂", 0.0),
    "hydrogen_helium": ("H₂/He", 0.25),
    "nebula_gas": ("H₂ + CO + dust", 0.7),
    "dark_matter": ("χ (WIMP?)", 0.9),
    "stellar_plasma": ("H⁺/e⁻", 1.0),
    "fusion_core_plasma": ("⁴He²⁺ + H⁺", 1.0),
    "star_cluster": ("10⁴~10⁶ ★", 1.0),
    "event_horizon": ("r = 2GM/c²", 1.0),
    "icm_plasma": ("H⁺ + He²⁺", 0.8),
    "carbon_diamond_core": ("C", 0.6),
    "dyson_panel": ("Si + Al", 0.25),
    "cosmic_web_strand": ("H⁺ · He²⁺", 0.9),
    "axion_mist": ("a", 0.8),
    "exotic_negative_matter": ("−m", 0.7),
    "higgs_condensate": ("Φ", 0.3),
    "topological_defect": ("π₁", 0.6),
    "cmb_fossil_crust": ("SiO₂ · γ", 0.4),
    "chronon_lattice": ("Δt", 0.9),
    "bureaucratic_paperwork": ("(C₆H₁₀O₅)ₙ", 0.0),
    "primordial_singularity": ("t₀", 1.0),
}
assert len(SPECS) == 53


# ───────────────────────── post process (system Python + Pillow) ─────────────────────────
def finish_icon(src, dst, glow):
    import numpy as np
    from PIL import Image, ImageFilter
    img = Image.open(src).convert("RGBA")
    box = img.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox()
    assert box, f"blank render: {src}"
    w, h = box[2] - box[0], box[3] - box[1]
    side = max(w, h)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.paste(img.crop(box), ((side - w) // 2, (side - h) // 2))
    inner = round(ICON_SIZE * FILL)
    # Resize premultiplied so transparent edges do not bleed dark fringes.
    arr = np.asarray(square, dtype=np.float32) / 255
    arr[..., :3] *= arr[..., 3:]
    pre = Image.fromarray((arr * 255 + 0.5).astype(np.uint8), "RGBA").resize((inner, inner), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (ICON_SIZE, ICON_SIZE), (0, 0, 0, 0))
    off = (ICON_SIZE - inner) // 2
    canvas.paste(pre, (off, off))
    arr = np.asarray(canvas, dtype=np.float32) / 255
    rgb, a = arr[..., :3], arr[..., 3:]
    if glow > 0:
        weight = np.clip((rgb.max(axis=2, keepdims=True) - 0.5) / 0.5, 0, 1) ** 1.4
        hot = Image.fromarray((rgb * weight * 255).astype(np.uint8), "RGB")
        near = np.asarray(hot.filter(ImageFilter.GaussianBlur(2.2)), dtype=np.float32) / 255
        far = np.asarray(hot.filter(ImageFilter.GaussianBlur(6)), dtype=np.float32) / 255
        halo = (near * 0.7 + far * 1.0) * glow
        rgb = rgb + halo * (1 - a) + halo * 0.22 * a
        a = a + np.clip(halo.max(axis=2, keepdims=True), 0, 1) * (1 - a)
    a = np.clip(a, 0, 1)
    straight = np.clip(rgb / np.maximum(a, 1e-4), 0, 1)
    out = np.concatenate([straight, a], axis=2)
    Image.fromarray((out * 255 + 0.5).astype(np.uint8), "RGBA").save(dst, "WEBP", quality=88, method=6)


def contact_sheet():
    from PIL import Image, ImageDraw, ImageFont
    fonts = Path("C:/Windows/Fonts")

    def font(name, size):
        try:
            return ImageFont.truetype(str(fonts / name), size)
        except OSError:
            return ImageFont.load_default()

    cols, cw, ch, pad, top = 9, 196, 226, 18, 64
    rows = math.ceil(len(SPECS) / cols)
    sheet = Image.new("RGB", (cols * cw + pad * 2, top + rows * ch + pad), "#182038")
    draw = ImageDraw.Draw(sheet)
    draw.text((pad + 4, 16), "Planetary Demolition Corp. — material structure icons", font=font("bahnschrift.ttf", 28), fill="#f7efd9")
    draw.text((sheet.width - pad - 4, 26), f"{len(SPECS)} × {ICON_SIZE}px RGBA WebP   (inset: 32px)", font=font("consola.ttf", 15), fill="#ffcc64", anchor="ra")
    ident, formula = font("consola.ttf", 12), font("seguisym.ttf", 13)
    for i, (name, (label, _)) in enumerate(SPECS.items()):
        x, y = pad + (i % cols) * cw, top + (i // cols) * ch
        draw.rounded_rectangle((x + 8, y + 4, x + cw - 8, y + 184), radius=12, fill="#10152c")
        draw.rounded_rectangle((x + cw - 52, y + 8, x + cw - 12, y + 48), radius=6, fill="#1d2340")
        with Image.open(OUT / f"{name}.webp") as icon:
            icon = icon.convert("RGBA")
            assert icon.size == (ICON_SIZE, ICON_SIZE)
            sheet.paste(icon, (x + (cw - ICON_SIZE) // 2 - 6, y + 16), icon)
            small = icon.resize((32, 32), Image.Resampling.LANCZOS)
            sheet.paste(small, (x + cw - 48, y + 12), small)
        draw.text((x + cw // 2, y + 189), name, font=ident, fill="#f7efd9", anchor="ma")
        draw.text((x + cw // 2, y + 204), label, font=formula, fill="#9fb2d8", anchor="ma")
    SHEET.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(SHEET)


if __name__ == "__main__" and "--layout" in sys.argv:
    raw = Path(sys.argv[-1])
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (_, glow) in SPECS.items():
        png = raw / f"{name}.png"
        if png.exists():
            finish_icon(png, OUT / f"{name}.webp", glow)
    contact_sheet()
    sys.exit(0)


import bmesh
import bpy
import numpy as np
from mathutils import Euler, Quaternion, Vector

V = lambda *a: Vector(a)
CAM_DIR = V(1.0, -1.25, 0.8).normalized()          # from the subject toward the camera
CAM_RIGHT = (-CAM_DIR).cross(V(0, 0, 1)).normalized()
CAM_UP = CAM_RIGHT.cross(-CAM_DIR).normalized()
TET = [V(1, 1, 1).normalized(), V(1, -1, -1).normalized(), V(-1, 1, -1).normalized(), V(-1, -1, 1).normalized()]
MOL = None      # collection that holds the current structure
CUR = []        # objects of the current structure
MATS = {}

# CPK-ish swatches (sRGB), lifted a little so they read on dark navy.
H, O, N, C, S = "f2f4fb", "ff5a52", "5b82ff", "5c6377", "f4d94e"


def linear(n):
    n = int(n, 16) / 255
    return n / 12.92 if n <= 0.04045 else ((n + 0.055) / 1.055) ** 2.4


def rgb(value):
    value = value.lstrip("#")
    return tuple(linear(value[i:i + 2]) for i in (0, 2, 4))


def mat(color, rough=0.28, metal=0.0, emit=None, es=0.0, alpha=1.0, spec=0.6, dim=1.0):
    key = (color, rough, metal, emit, es, alpha, spec, dim)
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(color)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = tuple(c * dim for c in rgb(color)) + (1,)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Specular IOR Level"].default_value = spec
    if emit:
        b.inputs["Emission Color"].default_value = rgb(emit) + (1,)
        b.inputs["Emission Strength"].default_value = es
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    MATS[key] = m
    return m


def glow(color, es=2.5, emit=None, **kw):
    """Self-lit swatch. Strength is compressed so hues survive the Standard view transform;
    the lit base is dimmed for the same reason, and the bloom is added by the post process."""
    kw.setdefault("dim", 0.45)
    return mat(color, emit=emit or color, es=min(0.24 * es, 0.9), **kw)


# ───────────────────────── geometry helpers ─────────────────────────
def add(data, m, loc=(0, 0, 0), quat=None):
    ob = bpy.data.objects.new("part", data)
    data.materials.append(m)
    MOL.objects.link(ob)
    ob.location = loc
    if quat is not None:
        ob.rotation_mode = "QUATERNION"
        ob.rotation_quaternion = quat
    CUR.append(ob)
    return ob


def from_bm(bm, smooth=True):
    for f in bm.faces:
        f.smooth = smooth if isinstance(smooth, bool) else smooth(f)
    me = bpy.data.meshes.new("mesh")
    bm.to_mesh(me)
    bm.free()
    return me


def ball(p, r, m, seg=28, squash=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    ob = add(from_bm(bm), m, p)
    if squash:
        ob.scale = squash
    return ob


def cone(a, b, r1, r2, m, seg=16):
    a, b = Vector(a), Vector(b)
    d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=d.length)
    me = from_bm(bm, lambda f: len(f.verts) == 4 or (r2 == 0 and len(f.verts) == 3))
    return add(me, m, (a + b) / 2, V(0, 0, 1).rotation_difference(d.normalized()))


def rod(a, b, r, m, seg=16):
    return cone(a, b, r, r, m, seg)


def bond(a, b, m, r=0.09, order=1, gap=0.22, n=None):
    a, b = Vector(a), Vector(b)
    side = (b - a).cross(Vector(n) if n is not None else CAM_DIR).normalized()
    for k in range(order):
        shift = side * gap * (k - (order - 1) / 2)
        rod(a + shift, b + shift, r if order == 1 else r * 0.8, m)


def disc(c, r, h, m, seg=6, axis=(0, 0, 1), spin=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=h)
    q = V(0, 0, 1).rotation_difference(Vector(axis).normalized()) @ Quaternion((0, 0, 1), spin)
    return add(from_bm(bm, seg > 12 and (lambda f: len(f.verts) == 4)), m, c, q)


def poly(verts, faces, m, smooth=False, bevel=0.0):
    bm = bmesh.new()
    vs = [bm.verts.new(v) for v in verts]
    for f in faces:
        bm.faces.new([vs[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = add(from_bm(bm, smooth), m)
    if bevel:
        mod = ob.modifiers.new("bevel", "BEVEL")
        mod.width, mod.segments = bevel, 2
    return ob


def box(c, size, m, euler=None, bevel=0.0):
    sx, sy, sz = (s / 2 for s in size)
    verts = [(x * sx, y * sy, z * sz) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = poly(verts, faces, m, bevel=bevel)
    ob.location = c
    if euler:
        ob.rotation_euler = Euler([math.radians(v) for v in euler])
    return ob


def tetra(c, s, m, quat=None, oxy=None, ro=0.16, bevel=0.0):
    """Coordination tetrahedron; returns its corner positions."""
    c = Vector(c)
    q = quat or Quaternion()
    pts = [c + q @ t * s for t in TET]
    poly(pts, [(0, 1, 2), (0, 3, 1), (0, 2, 3), (1, 3, 2)], m, bevel=bevel)
    if oxy:
        for p in pts:
            ball(p, ro, oxy, 20)
    return pts


def octa(c, s, m, bevel=0.0):
    c = Vector(c)
    pts = [c + V(*d) * s for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
    faces = [(a, b, t) for t in (4, 5) for a, b in ((0, 2), (2, 1), (1, 3), (3, 0))]
    poly(pts, faces, m, bevel=bevel)
    return pts


def rock(c, r, m, seed, jag=0.3, sub=2, squash=(1, 1, 1)):
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    for v in bm.verts:
        v.co *= 1 + rnd.uniform(-jag, jag)
    ob = add(from_bm(bm, False), m, c)
    ob.scale = squash
    ob.rotation_euler = Euler((rnd.uniform(0, 6), rnd.uniform(0, 6), rnd.uniform(0, 6)))
    return ob


def tube(pts, r, m, cyclic=False):
    cu = bpy.data.curves.new("tube", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 5
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for point, p in zip(sp.points, pts):
        point.co = (*p, 1)
    sp.use_cyclic_u = cyclic
    return add(cu, m)


def ring(c, R, r, m, normal=(0, 0, 1), wave=0, amp=0.0, n=96, arc=(0, 360), phase=0.0):
    c = Vector(c)
    q = V(0, 0, 1).rotation_difference(Vector(normal).normalized())
    full = arc == (0, 360)
    count = n if full else max(8, int(n * (arc[1] - arc[0]) / 360))
    pts = []
    for i in range(count if full else count + 1):
        t = math.radians(arc[0] + (arc[1] - arc[0]) * i / count)
        z = amp * math.sin(wave * t + phase) if wave else 0
        pts.append(c + q @ V(R * math.cos(t), R * math.sin(t), z))
    return tube(pts, r, m, cyclic=full)


def arc_between(a, b, bulge, r, m, n=24):
    a, b, bulge = Vector(a), Vector(b), Vector(bulge)
    mid = (a + b) / 2 + bulge
    pts = [(1 - t) ** 2 * a + 2 * t * (1 - t) * mid + t * t * b for t in (i / n for i in range(n + 1))]
    return tube(pts, r, m)


def cube_frame(half, r, m, c=(0, 0, 0)):
    c = Vector(c)
    corners = [V(x, y, z) * half + c for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    for i, a in enumerate(corners):
        for b in corners[i + 1:]:
            if abs((a - b).length - 2 * half) < 1e-5:
                rod(a, b, r, m, 12)
    return corners


def surface(fn, nu, nv, m, thick=0.05, cyclic_u=False):
    verts = [fn(i / (nu if cyclic_u else nu - 1), j / (nv - 1)) for i in range(nu) for j in range(nv)]
    faces = []
    for i in range(nu if cyclic_u else nu - 1):
        for j in range(nv - 1):
            a, b = i * nv + j, ((i + 1) % nu) * nv + j
            faces.append((a, b, b + 1, a + 1))
    ob = poly(verts, faces, m, smooth=True)
    mod = ob.modifiers.new("solid", "SOLIDIFY")
    mod.thickness, mod.offset = thick, 0
    return ob


def group(objs=None, quat=None, loc=(0, 0, 0)):
    empty = bpy.data.objects.new("group", None)
    MOL.objects.link(empty)
    empty.rotation_mode = "QUATERNION"
    empty.rotation_quaternion = quat or Quaternion()
    empty.location = loc
    for ob in (CUR if objs is None else objs):
        if ob.parent is None:
            ob.parent = empty
    CUR.append(empty)
    return empty


def pitch(deg, objs=None):
    """Tip the top of the structure toward the camera (shows flat things from above)."""
    return group(objs, Quaternion(CAM_RIGHT, math.radians(deg)))


def yaw(deg, objs=None):
    return group(objs, Quaternion((0, 0, 1), math.radians(deg)))


def roll(deg, objs=None):
    return group(objs, Quaternion(CAM_DIR, math.radians(deg)))


FACE = 38.7     # yaw that turns the XZ plane (normal -Y) toward the camera
XZ = (0, -1, 0)


# ───────────────────────── simple molecules ─────────────────────────
def build_water():
    stick = mat("4fb6e8", 0.25, 0.7)
    o = V(0, 0, 0.3)
    half = math.radians(104.5 / 2)
    ball(o, 0.62, mat(O, 0.2))
    for s in (-1, 1):
        h = o + V(s * math.sin(half), 0, -math.cos(half)) * 1.12
        bond(o, h, stick, 0.13, n=XZ)
        ball(h, 0.42, mat(H, 0.2))
    yaw(FACE - 14)


def build_ammonia():
    stick = mat("c9a8f0", 0.25, 0.7)
    n = V(0, 0, 0.42)
    ball(n, 0.6, mat(N, 0.2))
    for k in range(3):
        t = math.radians(65 + 120 * k)
        h = V(0.98 * math.cos(t), 0.98 * math.sin(t), -0.38)
        bond(n, h, stick, 0.12)
        ball(h, 0.38, mat(H, 0.2))
    pitch(-16)


def build_methane():
    stick = mat("3fc6b4", 0.25, 0.7)
    ball((0, 0, 0), 0.58, mat(C, 0.22))
    q = Quaternion(V(1, 1, 0).normalized(), math.radians(-54.7)) @ Quaternion((0, 0, 1), math.radians(20))
    for t in TET:
        h = q @ t * 1.08
        bond((0, 0, 0), h, stick, 0.12)
        ball(h, 0.38, mat(H, 0.2))


def build_carbon_dioxide():
    stick = mat("dfe6f2", 0.22, 0.8)
    ball((0, 0, 0), 0.46, mat(C, 0.22))
    for s in (-1, 1):
        bond((0, 0, 0), (s * 1.22, 0, 0), stick, 0.1, 2, 0.27, n=XZ)
        ball((s * 1.22, 0, 0), 0.54, mat(O, 0.2))
    group(None, Quaternion((0, 1, 0), math.radians(-22)))
    yaw(FACE)


def build_air():
    stick = mat("a9d8ff", 0.22, 0.8)
    for centre, axis, colour, order, r in ((V(-0.2, 0, 0.62), V(1, 0, 0.28), N, 3, 0.46), (V(0.25, 0, -0.62), V(1, 0, -0.22), O, 2, 0.5)):
        axis = axis.normalized() * 0.62
        bond(centre - axis, centre + axis, stick, 0.085, order, 0.2, n=XZ)
        ball(centre - axis, r, mat(colour, 0.2))
        ball(centre + axis, r, mat(colour, 0.2))
    yaw(FACE)


def build_hydrogen_helium():
    a, b = V(-0.95, 0, -0.55), V(-0.2, 0, -0.95)
    bond(a, b, mat("f2c48d", 0.25, 0.8), 0.12, n=XZ)
    ball(a, 0.4, mat(H, 0.2))
    ball(b, 0.4, mat(H, 0.2))
    he = V(0.45, 0, 0.45)
    ball(he, 0.56, mat("f6c78c", 0.18, 0.15, "f2c48d", 0.25))
    normal = V(0.25, -1, 0.45)
    ring(he, 0.92, 0.035, glow("ffe9b0", 1.6), normal)
    q = V(0, 0, 1).rotation_difference(normal.normalized())
    for t in (0.6, 3.9):
        ball(he + q @ V(0.92 * math.cos(t), 0.92 * math.sin(t), 0), 0.09, glow("fff6dc", 3))
    yaw(FACE)


def build_nebula_gas():
    pink = glow("ff9ec7", 0.9, "c84f8f", rough=0.2)
    stick = glow("ffd0e4", 1.2)
    a, b = V(-0.75, 0, 0.55), V(-0.05, 0, 0.8)
    bond(a, b, stick, 0.1, n=XZ)
    ball(a, 0.36, pink)
    ball(b, 0.36, pink)
    c, o = V(0.0, 0, -0.5), V(0.85, 0, -0.3)
    bond(c, o, stick, 0.065, 3, 0.17, n=XZ)
    ball(c, 0.37, mat("7a6a8c", 0.22))
    ball(o, 0.43, glow("ff6f91", 0.5, rough=0.2))
    rnd = random.Random(5)
    for i in range(18):
        t = rnd.uniform(0, 6.283)
        d = rnd.uniform(0.95, 1.4)
        p = V(d * math.cos(t), rnd.uniform(-0.3, 0.3), d * math.sin(t) * 0.85)
        ball(p, rnd.uniform(0.035, 0.085), glow(rnd.choice(("ffe7f3", "ffd27a", "ffb3d6")), 3), 12)
    ring((0, 0, 0), 1.2, 0.03, glow("ff9ec7", 1.5, alpha=0.6), XZ, arc=(20, 150))
    ring((0, 0, 0), 1.26, 0.025, glow("ffc4dd", 1.5, alpha=0.6), XZ, arc=(200, 320))
    yaw(FACE)


def crown(R, dz, r, atom, stick, rb):
    pts = [V(R * math.cos(math.radians(45 * k)), R * math.sin(math.radians(45 * k)), dz if k % 2 else -dz) for k in range(8)]
    for k, p in enumerate(pts):
        ball(p, r, atom)
        rod(p, pts[(k + 1) % 8], rb, stick)


def build_sulfur():
    crown(1.0, 0.24, 0.36, mat(S, 0.25), mat("c9a520", 0.3, 0.5), 0.12)
    pitch(38)


def build_liquid_sulfur():
    atom = glow("f0a22c", 1.1, "ff7a1a", rough=0.2)
    stick = glow("ffc24d", 1.6)
    pts = []
    for k in range(8):
        t = math.radians(25 + 40 * k)
        R = 0.82 + 0.05 * k
        pts.append(V(R * math.cos(t), R * math.sin(t), 0.22 * math.sin(2.4 * t) + 0.05 * k - 0.2))
    for k, p in enumerate(pts):
        ball(p, 0.34 - 0.008 * k, atom)
        if k:
            rod(pts[k - 1], p, 0.12, stick)
    ball(pts[0] + V(0.42, -0.36, -0.1), 0.15, atom)
    ball(pts[0] + V(0.62, -0.74, -0.2), 0.09, atom)
    ball(pts[-1] + V(0.4, 0.36, 0.2), 0.11, atom)
    pitch(38)


# ───────────────────────── silicates & rocks ─────────────────────────
def build_regolith():
    rnd = random.Random(11)
    tones = ("b9b3a8", "d8d2c6", "9a948c", "c9a27a", "7b7680", "e6dfd0")
    spots = [V(0, 0, 0)] + [V(rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.8, 0.8)) for _ in range(9)]
    for i, p in enumerate(spots):
        rock(p * 0.8, rnd.uniform(0.38, 0.6), mat(tones[i % 6], 0.75), i, 0.3, 1 + i % 2)
    for i in range(14):
        d = V(rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1)).normalized() * rnd.uniform(1.25, 1.6)
        rock(d, rnd.uniform(0.07, 0.15), mat(tones[i % 6], 0.75), 40 + i, 0.3, 1)
    for p in ((0.55, -0.75, 0.45), (-0.35, -0.85, -0.25), (0.9, -0.3, -0.3)):
        ball(p, 0.13, mat("3d3a4a", 0.05, spec=1), 16)     # agglutinate glass spherules
    ball((0.1, -0.9, 0.2), 0.12, mat("c9773f", 0.3, 0.8), 16)   # nanophase iron


def build_carbonaceous_chondrite():
    carbon = mat("6f6880", 0.18, spec=1)
    stick = mat("a79fc0", 0.25, 0.6)
    R = 0.66
    atoms = {}
    for cx in (-R * math.sqrt(3) / 2, R * math.sqrt(3) / 2):
        hexagon = [V(cx + R * math.cos(math.radians(30 + 60 * k)), R * math.sin(math.radians(30 + 60 * k)), 0) for k in range(6)]
        for k, p in enumerate(hexagon):
            atoms[(round(p.x, 3), round(p.y, 3))] = p
            q = hexagon[(k + 1) % 6]
            if not (abs(p.x) < 1e-3 and abs(q.x) < 1e-3 and cx > 0):
                bond(p, q, stick, 0.1, 2 if k % 2 == 0 and abs(p.x + q.x) > 0.3 else 1, 0.2, n=(0, 0, 1))
    for p in atoms.values():
        ball(p, 0.3, carbon)
    left = min(atoms.values(), key=lambda p: (p.x, -p.y))
    o = left + V(-0.62, 0.42, 0.1)
    bond(left, o, stick, 0.09)
    ball(o, 0.3, mat(O, 0.2))
    ball(o + V(-0.36, 0.3, 0.05), 0.2, mat(H, 0.2))
    right = max(atoms.values(), key=lambda p: (p.x, p.y))
    si = right + V(0.75, 0.5, 0.15)
    bond(right, si, stick, 0.09)
    tetra(si, 0.46, mat("b7c58a", 0.3), Quaternion((1, 0.3, 0.2), 0.6), mat("e9f2c4", 0.25), 0.15)
    low = min(atoms.values(), key=lambda p: (p.y, -p.x))
    mg = low + V(0.5, -0.72, 0.05)
    bond(low, mg, stick, 0.08)
    ball(mg, 0.3, mat("d9a05f", 0.25, 0.7))
    pitch(38)


def build_olivine():
    face = mat("8fd05c", 0.2, spec=0.9)
    oxy = mat("efffd0", 0.2)
    mg = mat("f3e27a", 0.2, 0.55)
    stick = mat("5fae52", 0.3, 0.5)
    a = tetra((-0.62, 0, 0.42), 0.62, face, Quaternion((0, 0, 1), 0.5), oxy, 0.19)
    b = tetra((0.62, 0, -0.42), 0.62, face, Quaternion((1, 0, 0), math.pi) @ Quaternion((0, 0, 1), 0.2), oxy, 0.19)
    for p in (V(0.5, -0.2, 0.75), V(-0.5, -0.3, -0.75), V(1.35, 0.5, 0.35), V(-1.35, 0.3, -0.3)):
        ball(p, 0.3, mg)
        for corner in sorted(a + b, key=lambda c: (c - p).length)[:2]:
            rod(p, corner, 0.06, stick, 10)
    yaw(15)


def build_quartz():
    face = mat("f0dcae", 0.22, spec=0.9)
    oxy = mat("ff7a5c", 0.2)
    s = 0.56
    q0 = Quaternion((1, 0, 0), 0.35) @ Quaternion((0, 0, 1), 0.3)
    tetra((0, 0, 0), s, face, q0)
    # Neighbours are point-inverted copies so they truly share the bridging oxygen.
    seen = []
    for t in TET:
        corner = q0 @ t * s
        centre = corner * 2
        pts = [centre - q0 @ u * s for u in TET]
        poly(pts, [(0, 1, 2), (0, 3, 1), (0, 2, 3), (1, 3, 2)], face)
        seen += pts
    unique = []
    for p in seen:
        if all((p - u).length > 1e-3 for u in unique):
            unique.append(p)
    for p in unique:
        ball(p, 0.18, oxy, 20)


def build_basalt():
    face = mat("7f92b0", 0.22, spec=0.9)
    oxy = mat("dbe6f7", 0.2)
    for i in range(4):
        flip = Quaternion((1, 0, 0), math.pi) if i % 2 else Quaternion()
        tetra((-1.14 + 0.76 * i, 0.15 * (-1) ** i, 0.5 + 0.1 * (-1) ** i), 0.5, face, flip @ Quaternion((0, 0, 1), 0.4), oxy, 0.15)
    box((0, 0.1, -0.62), (2.9, 0.62, 0.42), mat("c9d5e6", 0.2, spec=0.9), bevel=0.05)
    for x in (-0.75, -0.05, 0.7):
        box((x, 0.1, -0.62), (0.09, 0.64, 0.44), mat("5f7190", 0.3))
    for x, colour in ((-0.78, "b9744f"), (-0.02, "8fb36a"), (0.76, "b9744f")):
        ball((x, -0.38, -0.08), 0.21, mat(colour, 0.25, 0.6), 20)
    group(None, Quaternion((0, 1, 0), math.radians(-12)))
    yaw(FACE - 8)


def build_iron_oxide_sand():
    fe = mat("e08a5b", 0.22, 0.75)
    oxy = mat("ff4e45", 0.2)
    stick = mat("b85f3a", 0.3, 0.6)
    layers = []
    for z, shift in ((0.55, 0), (-0.55, 1)):
        layer = [(V(1.05 * math.cos(math.radians(60 * k)), 1.05 * math.sin(math.radians(60 * k)), z), (k + shift) % 2) for k in range(6)]
        for k, (p, kind) in enumerate(layer):
            ball(p, 0.34 if kind == 0 else 0.24, fe if kind == 0 else oxy)
            rod(p, layer[(k + 1) % 6][0], 0.085, stick)
        layers.append(layer)
    for (p, _), (q, _) in zip(*layers):
        rod(p, q, 0.085, stick)
    ball((0, 0, 0), 0.36, fe)
    for layer in layers:
        for p, kind in layer:
            if kind == 1:
                rod((0, 0, 0), p, 0.065, stick, 10)
    pitch(18)


def build_bridgmanite():
    face = mat("d2916d", 0.22, spec=0.9)
    oxy = mat("ff6a55", 0.2)
    a = 0.78
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-1, 1):
                if (x, y, z) != (1, -1, 1):
                    octa(V(x, y, z) * a, a * 0.985, face)
    for i in range(3):
        for u in (-1, 1):
            for v in (-1, 1):
                p = [0, 0, 0]
                p[(i + 1) % 3], p[(i + 2) % 3] = u * a, v * a
                ball(p, 0.13, oxy, 16)
    ball((0, 0, 0), 0.5, mat("fff1d6", 0.12, 0.1, "ffd9a8", 0.5))
    ball(V(1, -1, 1) * a, 0.2, mat("ffe1c4", 0.2, 0.2))    # Si of the removed front octahedron


def build_coprolite_slag():
    rnd = random.Random(3)
    tones = ("6e5b45", "5d4d3c", "7d6850", "544738")
    lumps = [(0, 0, -0.75, 0.75), (0.6, 0.3, -0.7, 0.6), (-0.55, -0.2, -0.72, 0.62), (0.1, -0.5, -0.78, 0.55),
             (0.12, 0.1, -0.05, 0.6), (-0.3, -0.15, 0.05, 0.5), (0.0, 0.0, 0.6, 0.42), (0.1, -0.05, 1.0, 0.24)]
    for i, (x, y, z, r) in enumerate(lumps):
        rock((x, y, z), r, mat(tones[i % 4], 0.85, spec=0.4), i, 0.2, 2, (1, 1, 0.72))
    for i in range(7):
        d = V(rnd.gauss(0, 1), rnd.gauss(0, 1) - 0.8, rnd.gauss(0, 0.6)).normalized()
        ball(V(d.x * 0.85, d.y * 0.85, d.z * 0.6 - 0.45), rnd.uniform(0.07, 0.13), mat(rnd.choice(("b08c52", "8f9aa8")), 0.35, 0.9), 14)


def build_obsidian_glass():
    face = mat("5b4f8c", 0.04, 0.35, "3a2f6a", 0.35, spec=1.0)
    edge = glow("cbbcff", 2.2)
    node = mat("8d7fd6", 0.08, spec=1)
    rnd = random.Random(21)
    centres = [V(-0.9, 0, -0.35), V(-0.25, 0.3, 0.45), V(0.55, -0.2, 0.05), V(1.05, 0.35, 0.8), V(0.2, -0.3, -0.85), V(-0.75, 0.1, 1.0)]
    cells = []
    for c in centres:
        q = Quaternion(V(rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1)).normalized(), rnd.uniform(0, 3))
        pts = tetra(c, rnd.uniform(0.55, 0.72), face, q)
        cells.append(pts)
        for i in range(4):
            for j in range(i + 1, 4):
                rod(pts[i], pts[j], 0.032, edge, 8)
    for i, j in ((0, 1), (1, 2), (2, 3), (2, 4), (1, 5), (0, 4)):
        a, b = min(((p, q) for p in cells[i] for q in cells[j]), key=lambda pq: (pq[0] - pq[1]).length)
        rod(a, b, 0.05, node, 10)
        ball(a, 0.12, node, 16)
        ball(b, 0.12, node, 16)


def build_magma():
    lava = glow("ff8a3d", 2.2, "ff5a1f", rough=0.3)
    hot = glow("ffc061", 2.6, "ff8a2a")
    for x, y, r in ((0, 0, 0.8), (-0.75, 0.2, 0.6), (0.8, -0.1, 0.62), (0.2, -0.6, 0.5), (-0.3, 0.6, 0.5), (1.3, 0.3, 0.36), (-1.25, -0.2, 0.34)):
        ball((x, y, -0.8), r, lava, squash=(1, 1, 0.45))
    crust = mat("6a4038", 0.55)
    ember = glow("fff0a8", 4)
    tetra((-0.6, 0, 0.25), 0.52, crust, Quaternion((1, 0.2, 0), 0.5), ember, 0.16)
    tetra((0.55, -0.1, 0.55), 0.46, hot, Quaternion((0.2, 1, 0.3), 1.1), ember, 0.14)
    tetra((0.25, 0.2, -0.2), 0.34, hot, Quaternion((0, 0.4, 1), 2.0))
    for p, r in (((-0.1, -0.3, 1.15), 0.1), ((1.15, 0.1, 0.1), 0.09), ((-1.15, 0.1, -0.1), 0.11), ((0.1, 0, 0.95), 0.07)):
        ball(p, r, ember, 14)
    pitch(12)


def build_tholin():
    carbon = mat("dd8a4c", 0.22)
    nitro = mat("8b63e6", 0.2)
    hyd = mat("ffe9c9", 0.2)
    stick = mat("a85f32", 0.3, 0.55)
    c = [V(-1.35, 0.1, -0.25), V(-0.68, -0.1, 0.22), V(0, 0.1, -0.2), V(0.68, -0.1, 0.28), V(1.35, 0.1, -0.12)]
    for a, b in zip(c, c[1:]):
        bond(a, b, stick, 0.1)
    n1, c5, n2, c6, n3 = V(-0.82, 0.15, 1.0), V(0.08, -0.15, -0.98), V(0.2, -0.25, -1.72), V(0.86, 0.2, 1.05), V(1.55, 0.05, 1.4)
    bond(c[1], n1, stick, 0.09)
    bond(c[2], c5, stick, 0.09)
    bond(c5, n2, stick, 0.055, 3, 0.15)
    bond(c[3], c6, stick, 0.09)
    bond(c6, n3, stick, 0.075, 2, 0.2)
    for p in c + [c5, c6]:
        ball(p, 0.3, carbon)
    for p in (n1, n2, n3):
        ball(p, 0.29, nitro)
    for a, d in ((c[0], V(-0.45, -0.1, -0.4)), (c[0], V(-0.4, 0.2, 0.42)), (c[4], V(0.5, 0, -0.3)), (n1, V(-0.45, 0, 0.3)), (n1, V(0.35, 0.1, 0.4)), (c[2], V(-0.1, 0.45, 0.3)), (c6, V(-0.4, 0.2, 0.35))):
        bond(a, a + d, stick, 0.06)
        ball(a + d, 0.17, hyd, 18)
    yaw(FACE - 10)


def build_biosphere():
    carbon = mat("3fcf6a", 0.22)
    oxy = mat(O, 0.2)
    hyd = mat(H, 0.2)
    stick = mat("2f9a52", 0.3, 0.5)
    link = V(0, 0, 0)
    for side in (-1, 1):
        centre = V(side * 0.98, 0, side * -0.12)
        pts = [centre + V(0.62 * math.cos(math.radians(60 * k)), 0.62 * math.sin(math.radians(60 * k)), 0.13 * (-1) ** k) for k in range(6)]
        for k, p in enumerate(pts):
            rod(p, pts[(k + 1) % 6], 0.1, stick)
            ball(p, 0.27, oxy if k == (1 if side < 0 else 4) else carbon)
        rod(pts[0 if side < 0 else 3], link, 0.09, stick)
        for k in ((2, 4) if side < 0 else (1, 5)):
            out = (pts[k] - centre).normalized()
            o = pts[k] + out * 0.52 + V(0, 0, 0.1 * (-1) ** k)
            rod(pts[k], o, 0.07, stick, 10)
            ball(o, 0.2, oxy, 18)
            ball(o + out * 0.27 + V(0, 0, 0.12), 0.12, hyd, 14)
    ball(link, 0.25, oxy)
    pitch(38)


# ───────────────────────── metals & crystals ─────────────────────────
def build_iron_nickel():
    a = 0.85
    corners = cube_frame(a, 0.045, mat("7f93ab", 0.3, 0.8))
    stick = mat("c9d6e6", 0.22, 0.9)
    for p in corners:
        rod((0, 0, 0), p, 0.07, stick, 12)
        ball(p, 0.33, mat("aebccb", 0.2, 0.9))
    ball((0, 0, 0), 0.46, mat("f0a868", 0.2, 0.85))
    yaw(-12)


def build_platinum_group():
    a = 0.78
    tones = {"pt": "ecd9a4", "ir": "fff3cf", "os": "b9c8e6", "pd": "e0b25e"}
    shine = lambda k: mat(tones[k], 0.16, 1.0, "6b5a2a", 0.25)
    for x in (-1, 1):
        for y in (-1, 1):
            for z in (-1, 1):
                ball(V(x, y, z) * a, 0.52, shine("pt"))
    for axis, kind in ((0, "ir"), (1, "os"), (2, "pd")):
        for s in (-1, 1):
            p = [0, 0, 0]
            p[axis] = s * a
            ball(p, 0.52, shine(kind))
    yaw(-10)


def build_dense_iron_core():
    iron = mat("d99a66", 0.25, 0.9)
    frame = glow("ffb86b", 0.8, "c2551e", metal=0.6)
    core = glow("ffb347", 3.5, "ff6a1a")
    a, h = 0.9, 0.72
    rings = []
    for z in (h, -h):
        pts = [V(a * math.cos(math.radians(60 * k)), a * math.sin(math.radians(60 * k)), z) for k in range(6)]
        rings.append(pts)
        for k, p in enumerate(pts):
            rod(p, pts[(k + 1) % 6], 0.05, frame, 10)
            ball(p, 0.35, iron)
        ball((0, 0, z), 0.35, glow("ffc27a", 0.9, "ff7a2a", metal=0.6))
    for p, q in zip(*rings):
        rod(p, q, 0.05, frame, 10)
    for k in range(3):
        t = math.radians(30 + 120 * k)
        ball((a / math.sqrt(3) * math.cos(t), a / math.sqrt(3) * math.sin(t), 0), 0.37, core)
    pitch(14)


def adamantane(scale):
    ch = [V(1, 1, 1), V(1, -1, -1), V(-1, 1, -1), V(-1, -1, 1)]
    ch2 = [V(2, 0, 0), V(-2, 0, 0), V(0, 2, 0), V(0, -2, 0), V(0, 0, 2), V(0, 0, -2)]
    bonds = [(a, b) for a in ch for b in ch2 if abs((a - b).length - math.sqrt(3)) < 1e-4]
    return [p * scale for p in ch], [p * scale for p in ch2], [(a * scale, b * scale) for a, b in bonds]


def build_silicon_carbide():
    ch, ch2, bonds = adamantane(0.56)
    stick = mat("c8fff6", 0.22, 0.6)
    for a, b in bonds:
        rod(a, b, 0.09, stick)
    for p in ch2:
        ball(p, 0.4, mat("5fd8c8", 0.18, 0.35))
    for p in ch:
        ball(p, 0.28, mat("2b6f7c", 0.2))
    group(None, Quaternion((0, 0, 1), math.radians(18)))


def build_diamond():
    s = 0.5
    atom = mat("bfeaff", 0.1, 0.0, "4f9fd6", 0.35, spec=1)
    inner = glow("f2fbff", 1.3, "9fd8ff", rough=0.1)
    stick = mat("8fd0ff", 0.15, 0.7)
    cube_frame(2 * s, 0.03, mat("6fb8e8", 0.3, 0.5))
    lattice = [V(x, y, z) for x in (0, 4) for y in (0, 4) for z in (0, 4)]
    lattice += [V(*p) for p in ((2, 2, 0), (2, 2, 4), (2, 0, 2), (2, 4, 2), (0, 2, 2), (4, 2, 2))]
    centre = V(2, 2, 2)
    for p in lattice:
        ball((p - centre) * s, 0.2, atom, 20)
    for p in (V(1, 1, 1), V(3, 3, 1), V(3, 1, 3), V(1, 3, 3)):
        for d in (V(-1, -1, -1), V(1, 1, -1), V(1, -1, 1), V(-1, 1, 1)):
            rod((p - centre) * s, (p + d - centre) * s, 0.07, stick, 10)
        ball((p - centre) * s, 0.24, inner, 20)
    yaw(-14)


def build_carbon_diamond_core():
    lit = glow("8dffe9", 3.0, "5ff2d6")
    stick = glow("d8fff8", 1.5)
    ball((0, 0, 0), 0.26, lit)
    for t in TET:
        rod((0, 0, 0), t * 0.58, 0.07, stick, 10)
        ball(t * 0.58, 0.19, lit, 18)
    pts = octa((0, 0, 0), 1.35, mat("99d5ce", 0.05, 0.0, "3fbfb0", 0.25, alpha=0.42, spec=1))
    edge = glow("d8fff8", 1.0, "99d5ce")
    for i, a in enumerate(pts):
        for b in pts[i + 1:]:
            if (a - b).length < 2.0:
                rod(a, b, 0.05, edge, 10)
        ball(a, 0.11, edge, 14)
    yaw(-18)


def build_ice_crystal():
    a = 0.82
    deep, pale = mat("5fd4ff", 0.12, spec=1), mat("e6fbff", 0.12, spec=1)
    hyd = mat("ffffff", 0.15)
    stick = mat("8ce4ff", 0.2, 0.6)
    ball((0, 0, 0), 0.36, deep)
    first = [t * math.sqrt(3) * a for t in TET]
    for i, p in enumerate(first):
        rod((0, 0, 0), p, 0.085, stick)
        ball(p, 0.32, deep)
        ball(p * (0.36 if i < 2 else 0.66), 0.15, hyd, 16)
    for i, p in enumerate(first):
        q = -p
        ball(q, 0.32, pale)
        rod(q, q * 1.5, 0.075, mat("cfefff", 0.2, 0.6))
        ball(q * (1.28 if i < 2 else 1.52), 0.14, hyd, 16)
    cube_frame(a, 0.022, mat("4aa8d8", 0.3, 0.4))
    yaw(-14)


def build_bismuth_crystal():
    tones = ("9d7ce8", "5f8cf0", "45d6c4", "e9c95a", "f58ab2", "9d7ce8")

    def hopper(origin, size, steps, turn):
        start = len(CUR)
        for i in range(steps):
            s = size * (1 - 0.17 * i)
            w = size * 0.15
            z = i * size * 0.24
            m = mat(tones[i % 6], 0.16, 1.0, tones[i % 6], 0.1)
            for sign in (-1, 1):
                box((0, sign * (s - w / 2), z), (2 * s, w, size * 0.3), m, bevel=0.025)
                box((sign * (s - w / 2), 0, z), (w, 2 * s - 2 * w, size * 0.3), m, bevel=0.025)
        s = size * (1 - 0.17 * steps)
        box((0, 0, (steps - 2.2) * size * 0.24), (2 * s, 2 * s, size * 0.3), mat(tones[steps % 6], 0.16, 1.0, tones[steps % 6], 0.1))
        group(CUR[start:], Quaternion((0, 0, 1), math.radians(turn)), origin)

    hopper((0, 0, 0), 1.15, 5, 0)
    hopper((1.0, 0.95, 0.0), 0.55, 3, 30)
    pitch(10)


def build_pyrite_vein():
    a = 0.85
    fe = mat("d6b44c", 0.16, 1.0)
    sulf = mat("fff08a", 0.2)
    stick = mat("b8952e", 0.25, 0.8)
    corners = cube_frame(a, 0.045, mat("a8862e", 0.25, 0.9))
    for p in corners:
        ball(p, 0.25, fe)
    for axis in range(3):
        for s in (-1, 1):
            p = [0, 0, 0]
            p[axis] = s * a
            ball(p, 0.25, fe)
    spots = [(V(0, 0, 0), V(1, 1, 1)), (V(a, 0, a), V(1, -1, -1)), (V(-a, 0, -a), V(1, -1, -1)), (V(0, -a, -a), V(-1, 1, -1)),
             (V(0, a, a), V(-1, 1, -1)), (V(a, -a, 0), V(-1, -1, 1)), (V(-a, a, 0), V(-1, -1, 1))]
    for c, d in spots:
        d = d.normalized() * 0.25
        rod(c - d, c + d, 0.08, stick, 10)
        ball(c - d, 0.19, sulf, 18)
        ball(c + d, 0.19, sulf, 18)
    yaw(-12)


# ───────────────────────── civilization ─────────────────────────
def build_city_block():
    concrete = mat("f2c4d6", 0.65)
    rebar = mat("f0a58c", 0.2, 1.0)
    cap = glow("ffd98a", 3.0)
    c = 0.42
    for x in (-c, c):
        for y in (-c, c):
            for z in (-c, c):
                box((x, y, z), (0.7, 0.7, 0.7), concrete, bevel=0.05)
    for u in (-c, c):
        for v in (-c, c):
            for axis in range(3):
                a, b = [0, 0, 0], [0, 0, 0]
                a[axis], b[axis] = -1.15, 1.15
                a[(axis + 1) % 3] = b[(axis + 1) % 3] = u
                a[(axis + 2) % 3] = b[(axis + 2) % 3] = v
                rod(a, b, 0.065, rebar, 12)
                ball(b, 0.095, cap, 14)
    yaw(-14)


def build_tech_core():
    beam = mat("46536b", 0.25, 0.9)
    block = mat("6b7c99", 0.2, 0.9)
    h = 0.95
    for axis in range(3):
        for u in (-h, h):
            for v in (-h, h):
                c, size = [0, 0, 0], [0.2, 0.2, 0.2]
                c[(axis + 1) % 3], c[(axis + 2) % 3] = u, v
                size[axis] = 2 * h
                box(c, size, beam, bevel=0.03)
                strip = [0.06, 0.06, 0.06]
                strip[axis] = 0.9
                box([k * 1.085 for k in c], strip, glow("8fe3ff", 2.5, "38c8ff"))
    for x in (-h, h):
        for y in (-h, h):
            for z in (-h, h):
                box((x, y, z), (0.34, 0.34, 0.34), block, bevel=0.04)
    ball((0, 0, 0), 0.5, glow("d6f6ff", 5.0, "38c8ff"))
    for normal, R in ((V(0.3, -0.5, 1), 0.72), (V(1, 0.6, 0.2), 0.72)):
        ring((0, 0, 0), R, 0.035, glow("8fe3ff", 3.0, "38c8ff"), normal)
        q = V(0, 0, 1).rotation_difference(normal.normalized())
        for t in (0.9, 3.8):
            ball(q @ V(R * math.cos(t), R * math.sin(t), 0), 0.1, glow("ffffff", 5, "8fe3ff"), 14)
    yaw(-14)


def build_ancient_monolith():
    slab = mat("2c3048", 0.22, 0.3, spec=1.0)
    box((0, 0, 0), (0.92, 0.23, 2.07), slab, bevel=0.012)
    gold = glow("ffd166", 3.0)
    ring((0, 0, -0.35), 1.0, 0.03, gold, (0.15, -0.1, 1))
    ring((0, 0, 0.1), 0.82, 0.026, gold, (-0.3, 0.2, 1))
    ring((0, 0, 0.55), 0.66, 0.022, gold, (0.25, 0.25, 1))
    for p in ((1.0, -0.05, -0.2), (-0.6, -0.55, 0.3), (0.2, 0.62, 0.72)):
        ball(p, 0.06, glow("fff3c4", 5), 12)
    yaw(FACE - 22)


def build_dyson_panel():
    frame = mat("8a5a20", 0.3, 1.0)
    cell = mat("ffd77f", 0.08, 1.0, "e0a040", 0.45)
    alu = mat("dfe6f0", 0.2, 1.0)
    centres = [V(0, 0, 0)] + [V(0.9 * math.cos(math.radians(30 + 60 * k)), 0.9 * math.sin(math.radians(30 + 60 * k)), 0) for k in range(6)]
    for i, c in enumerate(centres):
        disc(c, 0.51, 0.12, frame)
        disc(c + V(0, 0, 0.05), 0.4, 0.08, cell)
        if i:
            rod(c * 1.5 + V(0, 0, -0.05), (0, 0, -1.15), 0.055, alu, 10)
            ball(c * 1.5 + V(0, 0, -0.02), 0.12, alu, 14)
    ball((0, 0, -1.15), 0.2, alu)
    rod((0, 0, -0.05), (0, 0, -1.15), 0.07, alu, 10)
    pitch(26)


def build_bureaucratic_paperwork():
    paper = mat("f3e7b8", 0.55)
    edge = mat("b9964f", 0.45)
    turns, R, width = 2.0, 0.64, 0.44

    def strip(u, v):
        ang = u * 2 * math.pi * turns
        return V(R * math.cos(ang), R * math.sin(ang), -1.1 + 2.2 * u + (v - 0.5) * width)

    surface(strip, 120, 2, paper, 0.05)
    for k in range(12):
        p = strip((k + 0.5) / 12, 0.5)
        outward = V(p.x, p.y, 0).normalized()
        disc(p + outward * 0.03, 0.15, 0.05, edge, 6, outward)
        disc(p - outward * 0.03, 0.15, 0.05, edge, 6, outward)
    seal = len(CUR)
    wax = mat("d2303c", 0.25, spec=0.9)
    disc((0, 0, 0), 0.5, 0.14, wax, 32)
    for k in range(12):
        t = math.radians(30 * k)
        ball((0.5 * math.cos(t), 0.5 * math.sin(t), 0), 0.13, wax, 14, squash=(1, 1, 0.55))
    ring((0, 0, 0.07), 0.31, 0.035, mat("ff7b72", 0.3))
    star = mat("ffd166", 0.2, 0.9, "ffd166", 0.4)
    for k in range(5):
        t = math.radians(90 + 72 * k)
        cone((0, 0, 0.09), (0.25 * math.cos(t), 0.25 * math.sin(t), 0.09), 0.07, 0.0, star, 4)
    ball((0, 0, 0.08), 0.08, star, 12, squash=(1, 1, 0.5))
    group(CUR[seal:], V(0, 0, 1).rotation_difference(CAM_DIR), CAM_DIR * 1.0 + CAM_RIGHT * 0.5 - CAM_UP * 0.72)


# ───────────────────────── dense & plasma matter ─────────────────────────
def build_neutronium():
    n0 = glow("e9e4ff", 1.0, "9d8cff", rough=0.15)
    phi = (1 + math.sqrt(5)) / 2
    ball((0, 0, 0), 0.5, n0)
    for a in (-1, 1):
        for b in (-phi, phi):
            for p in ((0, a, b), (a, b, 0), (b, 0, a)):
                ball(V(*p).normalized() * 0.8, 0.44, n0 if (a > 0) == (b > 0) else glow("cfc4ff", 1.0, "7d66ff", rough=0.15))
    group(None, Quaternion((1, 0, 0), 0.3))


def build_neutron_crust():
    sheet = glow("9fb6ff", 0.7, "6388ff", rough=0.25)
    noodle = glow("cfdcff", 1.0, "6388ff", rough=0.25)
    for k, z in enumerate((-0.85, -0.35, 0.15)):
        surface(lambda u, v, z=z, k=k: V(-1.15 + 2.3 * u, -1.15 + 2.3 * v, z + 0.11 * math.sin(5 * u + k * 1.7) * math.cos(4.2 * v + k)), 22, 22, sheet, 0.14)
    for i in range(5):
        x = -0.92 + 0.46 * i
        tube([V(x + 0.05 * math.sin(6 * t + i), -1.15 + 2.3 * t, 0.72 + 0.06 * math.cos(7 * t + i * 2)) for t in (j / 40 for j in range(41))], 0.14, noodle)
    pitch(10)


def build_metallic_hydrogen():
    proton = glow("c6d1ff", 1.3, "6d86ff", rough=0.15)
    d = 0.33
    for x in (-d, d):
        for y in (-d, d):
            for z in (-d, d):
                ball((x, y, z), 0.3, proton)
    silver = mat("e6eefc", 0.1, 1.0)
    for normal in (V(0, 0.25, 1), V(1, 0.6, 0.35), V(-1, 0.75, 0.35)):
        ring((0, 0, 0), 1.2, 0.06, silver, normal)
    yaw(20)


def build_superfluid_helium():
    ball((0, 0, 0), 0.46, glow("e4f6ff", 2.2, "a6d8ff", rough=0.1))
    swirl = glow("a6d8ff", 1.4, "7cc4ff", rough=0.15)
    for start in (0, math.pi):
        pts = []
        for i in range(141):
            t = i / 140
            ang = start + t * 2 * math.pi * 1.6
            R = 0.3 + 1.0 * t ** 1.3
            pts.append(V(R * math.cos(ang), R * math.sin(ang), -1.05 + 1.9 * t))
        tube(pts, 0.065, swirl)
    ring((0, 0, 0.95), 1.36, 0.045, glow("d9f2ff", 2.0, "a6d8ff"))
    ring((0, 0, -1.12), 0.3, 0.04, glow("d9f2ff", 2.0, "a6d8ff"))
    pitch(22)


def build_stellar_plasma():
    ball((0, 0, 0), 0.64, glow("ffd76a", 3.2, "ffb52e"))
    spark = glow("fff0b0", 4.0, "ffd76a")
    rnd = random.Random(2)
    for i in range(12):
        d = V(rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1)).normalized()
        cone(d * 0.6, d * rnd.uniform(0.85, 1.0), 0.09, 0.0, spark, 8)
    cyan = glow("7df0ff", 3.0, "38d8ff")
    for normal, R in ((V(0.5, -0.4, 1), 1.3), (V(-0.9, -0.2, 0.6), 1.12)):
        ring((0, 0, 0), R, 0.04, cyan, normal)
        q = V(0, 0, 1).rotation_difference(normal.normalized())
        for t in (0.4, 3.3):
            ball(q @ V(R * math.cos(t), R * math.sin(t), 0), 0.13, glow("e6fdff", 5, "7df0ff"), 14)


def build_fusion_core_plasma():
    for i, t in enumerate(TET):
        ball(t * 0.3, 0.37, glow("fffaf0", 3.5, "fff6d8") if i < 2 else glow("ffd08a", 1.6, "ffb347"))
    hot = glow("ffc46b", 3.0, "ff9a3d")
    for d in (V(1, -0.5, 0.7), V(-1, -0.4, 0.2), V(0.1, -0.3, -1), V(-0.4, 0.8, 0.9)):
        d = d.normalized()
        cone(d * 1.2, d * 1.85, 0.13, 0.0, glow("ffe3b0", 2.0, alpha=0.75), 12)
        ball(d * 1.2, 0.17, hot, 16)


def build_star_cluster():
    rnd = random.Random(7)
    tones = (("9fd8ff", "bfe6ff"), ("eaf6ff", "ffffff"), ("ffd76a", "ffc23d"), ("c4e6ff", "9fd8ff"))
    ball((0, 0, 0), 0.2, glow("ffffff", 5, "eaf6ff"), 16)
    for i in range(54):
        p = V(rnd.gauss(0, 0.5), rnd.gauss(0, 0.5), rnd.gauss(0, 0.5))
        if p.length > 1.3:
            p = p.normalized() * 1.3
        base, light = tones[i % 4]
        ball(p, rnd.uniform(0.055, 0.15) * (1.2 - 0.3 * p.length), glow(base, 4, light), 12)
    arc = glow("bfe6ff", 1.4)
    ring((0, 0, 0), 1.38, 0.022, arc, (0.3, -0.2, 1), arc=(10, 170))
    ring((0, 0, 0), 1.3, 0.022, arc, (1, 0.5, 0.2), arc=(60, 230))
    ring((0, 0, 0), 1.42, 0.022, arc, (-0.6, 1, 0.5), arc=(200, 330))


def build_event_horizon():
    ball((0, 0, 0), 0.62, mat("020104", 0.6, spec=0.0))
    disk = len(CUR)
    for r0, r1, colour, light, es in ((0.82, 1.0, "fff3c8", "ffe6a0", 7), (1.0, 1.28, "ffb04a", "ff9a35", 4.5), (1.28, 1.62, "ff7b39", "ff5a1f", 2.6), (1.62, 1.85, "c8431a", "c8431a", 1.2)):
        surface(lambda u, v, r0=r0, r1=r1: V((r0 + (r1 - r0) * v) * math.cos(u * 2 * math.pi), (r0 + (r1 - r0) * v) * math.sin(u * 2 * math.pi), 0), 72, 2, glow(colour, es, light), 0.03, cyclic_u=True)
    group(CUR[disk:], Quaternion(CAM_DIR, math.radians(-14)) @ Quaternion(CAM_RIGHT, math.radians(-8)))
    ring((0, 0, 0), 0.67, 0.03, glow("fff0cf", 6, "ffd9a0"), CAM_DIR)
    ring(CAM_DIR * -0.2, 0.98, 0.075, glow("ff9a4a", 3, "ff7b39"), CAM_DIR, arc=(8, 172))


def build_icm_plasma():
    proton = glow("ed79a6", 1.4, "ff4f93", rough=0.2)
    arc = glow("ffb9d6", 2.2, "ff8fc0")
    nodes = [V(-1.1, 0, -0.5), V(-0.45, 0.2, 0.85), V(0.75, -0.1, 0.7), V(1.15, 0.1, -0.45), V(0, -0.2, -0.95)]
    for i, p in enumerate(nodes):
        if i % 2 == 0:
            for j, t in enumerate(TET):
                ball(p + t * 0.17, 0.2, glow("ffd0e3", 1.6, "ff9ac4") if j < 2 else proton, 18)
        else:
            ball(p, 0.24, proton)
    for i, p in enumerate(nodes):
        q = nodes[(i + 1) % 5]
        out = ((p + q) / 2).normalized()
        arc_between(p, q, out * 0.55, 0.04, arc)
        arc_between(p, q, out * 0.95, 0.028, arc)
    arc_between(nodes[1], nodes[4], V(0.15, 0, 0), 0.03, arc)
    yaw(FACE)


def build_cosmic_web_strand():
    node = glow("e4dcff", 3.0, "a88dea")
    strand = glow("a88dea", 1.6, "8f6fe6")
    nodes = [(V(0, 0, 0.1), 0.32), (V(-1.15, 0.2, 0.75), 0.2), (V(1.1, -0.3, 0.8), 0.24), (V(-0.9, -0.4, -0.9), 0.22), (V(1.0, 0.5, -0.8), 0.18), (V(0.1, 0.6, 1.3), 0.14), (V(-0.1, -0.7, -1.35), 0.13)]
    for p, r in nodes:
        ball(p, r, node, 20)
    rnd = random.Random(4)
    for i, j in ((0, 1), (0, 2), (0, 3), (0, 4), (1, 5), (2, 5), (3, 6), (4, 6), (1, 3), (2, 4)):
        a, b = nodes[i][0], nodes[j][0]
        bulge = V(rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2))
        arc_between(a, b, bulge, 0.04, strand)
        for t in (0.35, 0.65):
            mid = (1 - t) ** 2 * a + 2 * t * (1 - t) * ((a + b) / 2 + bulge) + t * t * b
            ball(mid, 0.065, node, 12)
    yaw(FACE - 10)


# ───────────────────────── exotic ─────────────────────────
def build_dark_matter():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.25)
    cage = add(from_bm(bm, False), glow("9a8cff", 1.8, "7b6cff"))
    wire = cage.modifiers.new("wire", "WIREFRAME")
    wire.thickness = 0.05
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.22)
    add(from_bm(bm, False), mat("5a4fb0", 0.2, 0.0, "3b2f8f", 0.6, alpha=0.3))
    core = glow("d9a8ff", 4.0, "b45cff")
    ball((0, 0, 0), 0.24, core)
    ring((0, 0, 0), 0.6, 0.07, core, CAM_DIR + CAM_UP * 0.5, wave=5, amp=0.16)
    ring((0, 0, 0), 0.42, 0.05, glow("f0d4ff", 4.0, "c77dff"), CAM_RIGHT, wave=4, amp=0.12)


def build_axion_mist():
    for R, r, wave, amp, colour, light, normal, phase in ((1.3, 0.07, 7, 0.15, "8178c8", "6f7dff", V(0, 0, 1), 0), (0.92, 0.065, 5, 0.14, "a59cff", "8178ff", V(0.2, 0.1, 1), 1.0), (0.55, 0.06, 4, 0.12, "cad2ff", "9fb0ff", V(-0.2, -0.15, 1), 2.0)):
        ring((0, 0, 0), R, r, glow(colour, 2.2, light, rough=0.2), normal, wave, amp, 144, phase=phase)
    ball((0, 0, 0), 0.16, glow("ffffff", 5, "cad2ff"), 16)
    pitch(36)


def build_exotic_negative_matter():
    teal = mat("4fb3ad", 0.18, 0.5, "449292", 0.2, spec=1)
    edge = glow("a8fff2", 1.6, "5eead4")
    s = 1.0
    axes = [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)]
    verts = [a * s for a in axes]
    faces = []
    for t in (4, 5):
        for a, b in ((0, 2), (2, 1), (1, 3), (3, 0)):
            dent = (verts[a] + verts[b] + verts[t]) / 3 * 0.2
            verts.append(dent)
            k = len(verts) - 1
            faces += [(a, b, k), (b, t, k), (t, a, k)]
            rod(verts[a], verts[b], 0.05, edge, 10)
            rod(verts[a], verts[t], 0.05, edge, 10)
    poly(verts, faces, teal)
    needle = glow("8dffe9", 3.5, "5eead4")
    for a in axes:
        cone(a * 1.08, a * 1.42, 0.2, 0.0, needle, 4)
        cone(a * 1.46, a * 1.85, 0.13, 0.0, needle, 4)
    group(None, Quaternion((0, 0, 1), math.radians(-16)) @ Quaternion((1, 0, 0), math.radians(12)))


def higgs_z(r):
    return 0.72 * ((r / 0.9) ** 2 - 1) ** 2


def build_higgs_condensate():
    skin = glow("d98fe0", 0.5, "b050c8", rough=0.35, dim=0.75)
    line = glow("fde2f9", 1.6, "ffc4f6", dim=0.8)
    surface(lambda u, v: V(1.15 * v * math.cos(u * 2 * math.pi), 1.15 * v * math.sin(u * 2 * math.pi), higgs_z(1.15 * v)), 72, 22, skin, 0.05, cyclic_u=True)
    for r in (0.5, 0.9, 1.15):
        ring((0, 0, higgs_z(r) + 0.035), r, 0.022, line)
    for k in range(8):
        t = math.radians(45 * k)
        tube([V(r * math.cos(t), r * math.sin(t), higgs_z(r) + 0.035) for r in (1.15 * j / 20 for j in range(21))], 0.018, line)
    t = math.radians(-35)
    ball((0.9 * math.cos(t), 0.9 * math.sin(t), 0.25), 0.24, glow("fff6d0", 4.5, "ffd76a"))
    pitch(8)


def build_topological_defect():
    pts = []
    for i in range(240):
        t = 2 * math.pi * i / 240
        pts.append(V(math.sin(t) + 2 * math.sin(2 * t), math.cos(t) - 2 * math.cos(2 * t), -math.sin(3 * t)) * 0.42)
    tube(pts, 0.19, glow("e86a76", 0.8, "ff4d5e", rough=0.15, spec=1), cyclic=True)
    pitch(42)


def build_cmb_fossil_crust():
    ball((0, 0, 0), 1.0, mat("cbbb83", 0.35, 0.55), 40)
    rnd = random.Random(9)
    tones = ("e8873a", "f2c85a", "5a9ad6", "7fd0c8", "d9643a", "f7e6a8")
    for i in range(46):
        d = V(rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1)).normalized()
        rho = rnd.uniform(0.12, 0.3)
        ball(d * (1.0 - rho * 0.78), rho, mat(tones[i % 6], 0.45, 0.2), 16)
    wave = glow("ffe9a8", 2.2, "ffd166")
    ring((0, 0, 0), 1.3, 0.032, wave, (0.2, -0.1, 1), wave=12, amp=0.06, n=192)
    ring((0, 0, 0), 1.42, 0.026, wave, (-0.7, 0.5, 1), wave=14, amp=0.05, n=192)
    pitch(18)


def build_chronon_lattice():
    outer_m = glow("67cad1", 2.2, "3fd8e6")
    inner_m = glow("cbfff6", 2.8, "8dfff0")
    outer = cube_frame(1.0, 0.055, outer_m)
    inner = cube_frame(0.48, 0.05, inner_m)
    for a, b in zip(outer, inner):
        rod(a, b, 0.032, outer_m, 10)
        ball(a, 0.13, glow("eafffb", 4, "8dfff0"), 16)
        ball(b, 0.1, glow("ffffff", 4, "cbfff6"), 14)
    ball((0, 0, 0), 0.14, glow("ffffff", 6, "cbfff6"), 14)
    yaw(-13)


def build_primordial_singularity():
    ball((0, 0, 0), 0.3, glow("fff6dc", 9, "ffe6a0"))
    ball((0, 0, 0), 0.5, glow("b070ff", 2.0, alpha=0.4))
    rings = ((0.62, 0.06, "c080ff", V(0, 0, 1)), (0.88, 0.05, "ffd76a", V(0.12, 0.05, 1)), (1.14, 0.045, "a060e8", V(-0.1, 0.14, 1)), (1.4, 0.038, "ffd76a", V(0.16, -0.12, 1)), (1.66, 0.03, "8a52d6", V(-0.08, -0.08, 1)))
    for R, r, colour, normal in rings:
        ring((0, 0, 0), R, r, glow(colour, 3.0), normal, n=128)
    spike = glow("ffe9a8", 4.5, "ffd76a")
    for d in (V(0, 0, 1), V(0, 0, -1), V(1, 0.3, 0.5), V(-1, -0.3, 0.5), V(0.4, -1, -0.5), V(-0.4, 1, -0.5)):
        d = d.normalized()
        cone(d * 0.25, d * 1.05, 0.06, 0.0, spike, 8)
    pitch(34)


# ───────────────────────── studio, fit & render ─────────────────────────
def studio():
    scene = bpy.context.scene
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 64
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = RAW_SIZE
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    world = bpy.data.worlds.new("studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.42, 0.5, 0.68, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.85
    scene.world = world
    cam_data = bpy.data.cameras.new("camera")
    cam_data.type = "ORTHO"
    cam_data.clip_end = 200
    cam = bpy.data.objects.new("camera", cam_data)
    scene.collection.objects.link(cam)
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (-CAM_DIR).to_track_quat("-Z", "Y")
    scene.camera = cam
    # Key, fill and two crisp rims; suns keep the lighting identical for every framing.
    rigs = (
        ("key", CAM_DIR + CAM_UP * 0.9 - CAM_RIGHT * 0.8, 3.6, (1.0, 0.97, 0.92), 8),
        ("fill", CAM_DIR + CAM_RIGHT * 1.1 - CAM_UP * 0.25, 1.3, (0.8, 0.88, 1.0), 20),
        ("rim_top", -CAM_DIR * 0.75 + CAM_UP * 1.0 + CAM_RIGHT * 0.45, 6.0, (1.0, 1.0, 1.0), 4),
        ("rim_low", -CAM_DIR * 0.7 - CAM_RIGHT * 1.0 - CAM_UP * 0.35, 4.5, (0.72, 0.84, 1.0), 4),
    )
    for name, origin, energy, colour, angle in rigs:
        data = bpy.data.lights.new(name, "SUN")
        data.energy, data.color, data.angle = energy, colour, math.radians(angle)
        light = bpy.data.objects.new(name, data)
        scene.collection.objects.link(light)
        light.rotation_mode = "QUATERNION"
        light.rotation_quaternion = (-origin).to_track_quat("-Z", "Y")
    global MOL
    MOL = bpy.data.collections.new("structure")
    scene.collection.children.link(MOL)
    return cam


def clear():
    for ob in list(MOL.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for pool in (bpy.data.meshes, bpy.data.curves):
        for data in list(pool):
            if data.users == 0:
                pool.remove(data)
    CUR.clear()


def fit(cam):
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    clouds = []
    for ob in MOL.objects:
        if ob.type not in {"MESH", "CURVE"}:
            continue
        ev = ob.evaluated_get(graph)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        world = np.array(ev.matrix_world)
        clouds.append(co.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3])
        ev.to_mesh_clear()
    points = np.concatenate(clouds)
    assert len(points) and np.isfinite(points).all()
    x, y = points @ np.array(CAM_RIGHT), points @ np.array(CAM_UP)
    cam.data.ortho_scale = max(x.max() - x.min(), y.max() - y.min()) * 1.1
    cam.location = CAM_DIR * 60 + CAM_RIGHT * float(x.max() + x.min()) / 2 + CAM_UP * float(y.max() + y.min()) / 2


def system_python():
    for name in ("python", "python3", "py"):
        exe = shutil.which(name)
        if not exe:
            continue
        probe = subprocess.run([exe, "-c", "import numpy; from PIL import features; raise SystemExit(0 if features.check('webp') else 1)"], capture_output=True)
        if probe.returncode == 0:
            return exe
    return None


def native_webp(raw, names):
    """Fallback without Pillow: Blender writes the WebP itself (no crop, glow or sheet)."""
    scene = bpy.context.scene
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 88
    for name in names:
        image = bpy.data.images.load(str(raw / f"{name}.png"))
        image.scale(ICON_SIZE, ICON_SIZE)
        image.save_render(str(OUT / f"{name}.webp"), scene=scene)
        bpy.data.images.remove(image)


def main():
    only = [n for n in os.environ.get("MOLECULE_ONLY", "").split(",") if n]
    names = only or list(SPECS)
    missing = [n for n in names if f"build_{n}" not in globals()]
    assert not missing, f"no builder for {missing}"
    keep = os.environ.get("MOLECULE_RAW_DIR")
    raw = Path(keep) if keep else Path(tempfile.mkdtemp(prefix="pdc_molecules_"))
    raw.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    cam = studio()
    for name in names:
        clear()
        globals()[f"build_{name}"]()
        fit(cam)
        bpy.context.scene.render.filepath = str(raw / f"{name}.png")
        bpy.ops.render.render(write_still=True)
        assert (raw / f"{name}.png").stat().st_size > 2000, name
    exe = system_python()
    if exe:
        subprocess.run([exe, str(Path(__file__).resolve()), "--layout", str(raw)], check=True)
    else:
        print("Pillow with WebP not found; using Blender's WebP writer without crop/glow/sheet.")
        native_webp(raw, names)
    if not keep:
        shutil.rmtree(raw, ignore_errors=True)
    produced = sorted(p.stem for p in OUT.glob("*.webp"))
    if not only:
        assert produced == sorted(SPECS), set(SPECS) ^ set(produced)
    print(f"molecules: {len(names)} rendered, {len(produced)} icons, {sum(p.stat().st_size for p in OUT.glob('*.webp')) / 1024:.0f} KB")


if __name__ == "__main__":
    main()
