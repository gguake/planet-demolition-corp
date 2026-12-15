"""Generate the 10 T6+ cosmic-entity GLB models in the house cozy toy-voxel style (Blender 4.5 LTS).

Run: blender -b --factory-startup --python-exit-code 1 --python scripts/blender/generate_cosmic_entities.py

Same construction as generate_extra_aliens.py: one flat-shaded mesh of beveled blocks with solid
palette materials, comic googly eyes and a bureaucratic prop per entity. Blender -Y is the front
(glTF +Z). Each model is centered on its bounding box with its largest side scaled to 1.5, matching
the centered `normalized()` path for cosmic entities in src/render/AssetLoader.ts.
"""
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Euler, Vector

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "src" / "assets" / "models"
SIZE = 1.5

PAINT = {
    "ink": "172439", "white": "F2FFFB", "cream": "FFF2D2", "gold": "F5B700", "amber": "FFCB57",
    "brass": "BB773A", "red": "DF494B", "coral": "FF826B", "spark": "FF7050", "wine": "893946",
    "teal": "38A995", "mint": "79D7C0", "aqua": "52E4F1", "frost": "B5FFFF", "ice": "81C9F8",
    "ocean": "4A659F", "plum": "803E74", "violet": "A29AE8", "lilac": "D4C4FF", "blush": "F79D95",
    # cosmic additions, keyed to each entity's accent colour in src/data/cosmicEntities.ts
    "navy": "2A3B55", "sun": "FFD963", "pink": "FF95D8", "magenta": "C8479E", "cyan": "62EFFF",
    "lavender": "A09FFF", "crimson": "FF4F6E", "lime": "AAFA69", "moss": "4E8F3A", "indigo": "2F3A8F",
    "royal": "437AFA", "rose": "FF91BD", "peach": "FFC68A", "tomato": "FF7757", "charcoal": "3A3446",
    "pearl": "E1E7FF", "star": "FFF6C8",
}
# Self-lit accents read against dark space (there is no environment map in the game).
GLOW = {"aqua": 0.6, "frost": 0.45, "amber": 0.6, "spark": 0.6, "sun": 0.55, "pink": 0.45, "cyan": 0.6,
        "crimson": 0.7, "lime": 0.55, "star": 0.7, "tomato": 0.45, "rose": 0.3}
MATERIALS = {}


def linear(n):
    n = int(n, 16) / 255
    return n / 12.92 if n <= 0.04045 else ((n + 0.055) / 1.055) ** 2.4


def material(key):
    if key in MATERIALS:
        return MATERIALS[key]
    value = PAINT[key]
    color = tuple(linear(value[i : i + 2]) for i in (0, 2, 4)) + (1,)
    mat = bpy.data.materials.new(key.title())
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = 0.52
    bsdf.inputs["Metallic"].default_value = 0.25 if key in ("brass", "gold") else 0
    bsdf.inputs["Emission Color"].default_value = color
    bsdf.inputs["Emission Strength"].default_value = GLOW.get(key, 0.16)
    MATERIALS[key] = mat
    return mat


class Toy:
    """Single flat-shaded beveled voxel mesh with indexed solid-color materials."""

    def __init__(self):
        self.vertices, self.faces, self.colors, self.palette = [], [], [], []

    def solid(self, center, rings, color, rot=(0, 0, 0)):
        rotation = Euler(tuple(math.radians(d) for d in rot)).to_matrix()
        offset = Vector(center)
        start, n = len(self.vertices), len(rings[0])
        for ring in rings:
            self.vertices.extend(tuple(rotation @ Vector(p) + offset) for p in ring)
        faces = [tuple(start + k for k in reversed(range(n)))]
        for j in range(len(rings) - 1):
            a = start + j * n
            faces.extend((a + k, a + (k + 1) % n, a + n + (k + 1) % n, a + n + k) for k in range(n))
        faces.append(tuple(start + (len(rings) - 1) * n + k for k in range(n)))
        self.faces.extend(faces)
        if color not in self.palette:
            self.palette.append(color)
        self.colors.extend([self.palette.index(color)] * len(faces))

    def block(self, x, y, z, w, d, h, color, cut=0.08, rot=(0, 0, 0), bevel=0.013):
        a, b, c = w / 2, d / 2, h / 2
        cut = min(cut * min(w, d), min(a, b) * 0.88)
        bevel = min(bevel, c * 0.35, a * 0.18, b * 0.18)

        def ring(inset, level):
            u, v = a - inset, b - inset
            q = max(0.001, cut * (1 - inset / min(a, b)))
            return [(px, py, level) for px, py in [
                (-u + q, -v), (u - q, -v), (u, -v + q), (u, v - q), (u - q, v), (-u + q, v), (-u, v - q), (-u, -v + q)]]

        rings = ([ring(bevel, -c), ring(0, -c + bevel), ring(0, c - bevel), ring(bevel, c)]
                 if bevel else [ring(0, -c), ring(0, c)])
        self.solid((x, y, z), rings, color, rot)

    def gem(self, x, y, z, w, d, h, color, rot=(0, 0, 0)):
        def ring(scale, level):
            return [(px * w * scale, py * d * scale, h * level) for px, py in [(0, -0.5), (0.5, 0), (0, 0.5), (-0.5, 0)]]

        self.solid((x, y, z), [ring(0.18, -0.5), ring(1, -0.06), ring(0.8, 0.12), ring(0.09, 0.5)], color, rot)

    # --- voxel helpers -------------------------------------------------------------------
    def blob(self, x, y, z, rx, ry, rz, color, layers=5, cut=0.28):
        """Chunky voxel ellipsoid: stacked octagonal slabs."""
        h = 2 * rz / layers
        for k in range(layers):
            t = -1 + (2 * k + 1) / layers
            s = math.sqrt(max(0.12, 1 - t * t))
            self.block(x, y, z + t * rz, 2 * rx * s, 2 * ry * s, h * 1.02, color, cut)

    def ring(self, x, y, z, radius, n, size, color, plane="xy", tilt=0, length=None, colors=None):
        """Ring of blocks around Z (plane 'xy', horizontal) or Y (plane 'xz', facing front)."""
        length = length or 2 * math.pi * radius / n * 0.72
        bevel = 0.013 if size >= 0.08 else 0
        for i in range(n):
            a = 2 * math.pi * i / n
            c = colors[i % len(colors)] if colors else color
            if plane == "xy":
                p = Vector((radius * math.cos(a), radius * math.sin(a), 0))
                p.rotate(Euler((math.radians(tilt), 0, 0)))
                self.block(x + p.x, y + p.y, z + p.z, size, length, size, c, 0.2, rot=(tilt, 0, math.degrees(a)), bevel=bevel)
            else:
                self.block(x + radius * math.cos(a), y, z + radius * math.sin(a), size, size, length, c, 0.2,
                           rot=(0, -math.degrees(a), 0), bevel=bevel)

    def trail(self, points, size, color, step=None, tip=None, tip_size=None):
        """Cubes stepped along a polyline (voxel tendrils, horns, antennae, staffs)."""
        step = step or size * 0.8
        pts = [Vector(p) for p in points]
        for a, b in zip(pts, pts[1:]):
            n = max(1, round((b - a).length / step))
            for i in range(n):
                p = a.lerp(b, i / n)
                self.block(p.x, p.y, p.z, size, size, size, color, 0.18, bevel=0)  # bevels vanish at this size
        end = pts[-1]
        self.block(end.x, end.y, end.z, tip_size or size, tip_size or size, tip_size or size, tip or color, 0.25)

    def googly(self, x, y, z, r, iris="ink", look=(0.0, 0.0)):
        """Comic googly eye facing -Y: white disc, dark pupil, tiny highlight."""
        self.block(x, y, z, 2 * r, 2 * r, 0.05, "white", 0.3, rot=(90, 0, 0), bevel=0.006)
        px, pz = x + look[0] * r * 0.35, z + look[1] * r * 0.35
        self.block(px, y - 0.03, pz, r, r, 0.03, iris, 0.3, rot=(90, 0, 0), bevel=0)
        self.block(px - r * 0.18, y - 0.05, pz + r * 0.2, r * 0.28, r * 0.28, 0.012, "white", 0.3, rot=(90, 0, 0), bevel=0)

    def finish(self, name):
        lo = [min(p[k] for p in self.vertices) for k in range(3)]
        hi = [max(p[k] for p in self.vertices) for k in range(3)]
        mid = [(a + b) / 2 for a, b in zip(lo, hi)]
        scale = SIZE / max(b - a for a, b in zip(lo, hi))
        points = [tuple((p[k] - mid[k]) * scale for k in range(3)) for p in self.vertices]
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(points, [], self.faces)
        for col in self.palette:
            mesh.materials.append(material(col))
        mesh.polygons.foreach_set("material_index", self.colors)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj


def build_stellar_grazer(t):
    """Star-grazing space whale-ox: navy body, gold horns, halo ring, chewing a star."""
    b = t.block
    t.blob(0, 0.05, 0, 0.46, 0.62, 0.36, "navy", 6)
    b(0, -0.05, -0.26, 0.62, 0.86, 0.14, "cream", 0.3)          # pale belly
    b(0, -0.55, -0.02, 0.56, 0.22, 0.40, "ocean", 0.3)           # blunt snout
    b(0, -0.67, -0.12, 0.40, 0.06, 0.07, "ink")                   # grin
    b(0.06, -0.70, -0.13, 0.16, 0.12, 0.16, "star", 0.3, rot=(0, 45, 0))  # star being chewed
    for s in (-1, 1):
        t.googly(s * 0.17, -0.62, 0.17, 0.11, look=(0, -0.4))
        t.trail([(s * 0.22, -0.36, 0.30), (s * 0.38, -0.38, 0.40), (s * 0.44, -0.42, 0.54)], 0.15, "gold", step=0.1, tip="sun", tip_size=0.13)
        b(s * 0.50, -0.20, -0.24, 0.30, 0.20, 0.08, "ocean", 0.3, rot=(0, s * 25, 0))  # flippers
    t.trail([(0, 0.60, 0.04), (0, 0.80, 0.16)], 0.14, "navy")
    for s in (-1, 1):
        b(s * 0.18, 0.88, 0.24, 0.34, 0.14, 0.08, "ocean", 0.3, rot=(0, s * 18, 0))     # tail fluke
    t.ring(0, 0.05, 0.06, 0.70, 18, 0.06, "gold", tilt=14)       # orbital halo
    for x, y, z in ((0.22, -0.10, 0.34), (-0.26, 0.20, 0.30), (0.10, 0.36, 0.30), (-0.08, -0.30, 0.34)):
        b(x, y, z, 0.07, 0.07, 0.04, "star", 0.3)                  # star speckles


def build_accretion_moth(t):
    """Fuzzy cosmic moth whose wings are little accretion disks."""
    b = t.block
    t.blob(0, 0, -0.06, 0.16, 0.16, 0.44, "plum", 6)
    t.blob(0, -0.02, 0.36, 0.20, 0.18, 0.16, "violet", 3)
    b(0, -0.03, 0.24, 0.34, 0.24, 0.10, "lilac", 0.3)             # fluffy collar
    for s in (-1, 1):
        t.googly(s * 0.09, -0.20, 0.38, 0.08, look=(s * 0.3, 0))
        for zc, r, sz in ((0.18, 0.44, 1.0), (-0.24, 0.30, 0.7)):
            cx = s * (0.20 + r)
            b(cx, 0.03, zc, 2 * r, 0.06, 1.5 * r, "magenta", 0.32)
            b(cx, 0.00, zc, 1.6 * r, 0.04, 1.18 * r, "pink", 0.32)
            t.ring(cx, -0.03, zc, 0.36 * r, 10, 0.05 * sz + 0.02, "amber", plane="xz")
            b(cx, -0.04, zc, 0.34 * r, 0.03, 0.34 * r, "ink", 0.3)      # tiny black hole
        t.trail([(s * 0.06, -0.08, 0.50), (s * 0.12, -0.12, 0.66), (s * 0.22, -0.14, 0.72), (s * 0.26, -0.14, 0.64)],
                0.045, "lilac", tip="pink", tip_size=0.07)
    b(0, -0.22, 0.27, 0.10, 0.03, 0.03, "ink")


def build_echo_mimic(t):
    """Reply-only signal entity: glowing prism core with eyes inside concentric sound rings."""
    b = t.block
    t.gem(0, 0, 0, 0.42, 0.42, 0.62, "cyan")
    for s in (-1, 1):
        t.googly(s * 0.07, -0.17, 0.05, 0.055, look=(0, 0.3))
    for r, n, c in ((0.42, 16, "aqua"), (0.58, 20, "ocean"), (0.74, 26, "frost")):
        t.ring(0, 0.0, 0, r, n, 0.06, c, plane="xz")
    # speech bubble with "..." (it only ever answers)
    b(0.52, -0.06, 0.62, 0.40, 0.08, 0.24, "white", 0.3)
    b(0.40, -0.06, 0.48, 0.08, 0.08, 0.08, "white", 0.3)
    for k in (-1, 0, 1):
        b(0.52 + k * 0.10, -0.11, 0.62, 0.05, 0.02, 0.05, "ink", 0.3, bevel=0)


def build_silent_sniper(t):
    """Hooded sentinel with one huge crimson lens and floating sensor blades."""
    b = t.block
    for k, (w, c) in enumerate(((0.44, "indigo"), (0.52, "lavender"), (0.56, "indigo"), (0.50, "indigo"), (0.42, "lavender"))):
        b(0, 0.02, -0.52 + k * 0.17, w, w * 0.9, 0.17, c, 0.28)
    b(0, 0.05, 0.40, 0.62, 0.58, 0.40, "charcoal", 0.3)           # hood
    t.gem(0, 0.06, 0.70, 0.46, 0.46, 0.34, "charcoal")
    b(0, -0.22, 0.38, 0.40, 0.06, 0.32, "ink", 0.3)                # hood shadow
    t.googly(0, -0.27, 0.38, 0.15, iris="crimson", look=(0.3, 0))
    t.ring(0, -0.30, 0.38, 0.19, 12, 0.03, "crimson", plane="xz")  # scope reticle
    for s in (-1, 1):
        t.gem(s * 0.52, -0.02, 0.18, 0.12, 0.12, 0.62, "lavender", rot=(0, s * 10, 0))
        b(s * 0.52, -0.08, 0.18, 0.06, 0.04, 0.06, "crimson", 0.3)
    b(0, -0.28, 0.12, 0.26, 0.04, 0.05, "ink")                       # "shh" zipped mouth
    for k in (-1, 0, 1):
        b(k * 0.08, -0.30, 0.12, 0.03, 0.03, 0.09, "lavender", bevel=0)


def build_web_nerve(t):
    """Cosmic-web ganglion: lime soma with a sleepy face, voxel synapses tipped with glowing nodes."""
    t.blob(0, 0, 0, 0.30, 0.26, 0.30, "lime", 5)
    t.blob(0, -0.03, 0, 0.22, 0.24, 0.22, "moss", 3)
    t.block(0, -0.27, 0, 0.36, 0.06, 0.30, "lime", 0.3)
    for s in (-1, 1):
        t.googly(s * 0.09, -0.31, 0.05, 0.07, look=(0, -0.5))
        t.block(s * 0.09, -0.33, 0.12, 0.13, 0.03, 0.04, "moss")     # droopy lids
    t.block(0, -0.31, -0.08, 0.08, 0.02, 0.03, "ink")
    for i in range(9):
        a = math.pi / 2 + 2 * math.pi * i / 9
        bend = 0.18 if i % 2 else -0.18
        p1 = (0.38 * math.cos(a), 0.06 * bend, 0.38 * math.sin(a))
        p2 = (0.58 * math.cos(a + bend), 0.10 * bend, 0.58 * math.sin(a + bend))
        p3 = (0.72 * math.cos(a + bend * 0.5), 0.0, 0.72 * math.sin(a + bend * 0.5))
        t.trail([(0.24 * math.cos(a), 0, 0.24 * math.sin(a)), p1, p2, p3], 0.055, "moss",
                tip="aqua" if i % 3 == 0 else "lime", tip_size=0.12)


def build_void_angler(t):
    """Abyssal angler fish: armored indigo body, huge toothy grin, fake-galaxy lantern."""
    b = t.block
    t.blob(0, 0.10, 0, 0.32, 0.46, 0.34, "indigo", 5)
    b(0, -0.30, 0.02, 0.58, 0.20, 0.62, "royal", 0.3)              # big head plate
    b(0, -0.42, -0.04, 0.46, 0.06, 0.34, "ink", 0.3)               # open maw
    b(0, -0.43, -0.16, 0.36, 0.08, 0.08, "wine", 0.3)              # tongue
    for k in range(5):
        x = -0.17 + k * 0.085
        t.gem(x, -0.45, 0.10, 0.07, 0.05, 0.14, "white", rot=(180, 0, 0))
        t.gem(x + 0.04, -0.45, -0.20, 0.06, 0.05, 0.12, "white")
    for s in (-1, 1):
        t.googly(s * 0.17, -0.40, 0.24, 0.08, look=(-s * 0.4, 0.2))
        b(s * 0.34, 0.06, -0.10, 0.18, 0.24, 0.06, "royal", 0.3, rot=(0, s * 30, 0))
    for k in range(4):
        t.gem(0, -0.12 + k * 0.14, 0.34, 0.08, 0.10, 0.18, "royal")  # dorsal spikes
    b(0, 0.58, 0.02, 0.08, 0.20, 0.10, "indigo", 0.3)
    b(0, 0.72, 0.02, 0.06, 0.16, 0.46, "royal", 0.3)                # tail fin
    t.trail([(0, -0.22, 0.34), (0, -0.30, 0.56), (0.08, -0.46, 0.66), (0.16, -0.56, 0.60)], 0.04, "ocean")
    b(0.16, -0.58, 0.50, 0.16, 0.16, 0.18, "brass", 0.3)            # lantern frame
    b(0.16, -0.58, 0.50, 0.20, 0.10, 0.12, "amber", 0.3)
    t.ring(0.16, -0.58, 0.50, 0.14, 8, 0.03, "sun", tilt=30)       # tiny galaxy swirl


def build_vacuum_gardener(t):
    """Crystal lotus with a pollen face, icy halo and a little watering can."""
    b = t.block
    t.trail([(0, 0, -0.70), (0, 0, -0.30)], 0.10, "teal")
    for s in (-1, 1):
        b(s * 0.18, 0, -0.42, 0.30, 0.10, 0.04, "mint", 0.4, rot=(0, -s * 20, 0))
    b(0, 0, -0.22, 0.30, 0.30, 0.12, "teal", 0.3)
    for ring_r, n, tilt, c, size in ((0.40, 10, 28, "magenta", 1.0), (0.30, 8, 52, "rose", 0.85)):
        for i in range(n):
            a = 2 * math.pi * (i + 0.5 * (n == 8)) / n
            x, y = ring_r * math.cos(a), ring_r * math.sin(a)
            t.gem(x, y, -0.06, 0.22 * size, 0.12, 0.42 * size, c, rot=(0, tilt, math.degrees(a)))
    t.blob(0, 0, 0.04, 0.20, 0.20, 0.10, "gold", 3)
    b(0, 0, 0.10, 0.28, 0.28, 0.08, "sun", 0.35)
    for s in (-1, 1):
        t.googly(s * 0.07, -0.15, 0.13, 0.05)
    b(0, -0.16, 0.05, 0.08, 0.02, 0.025, "ink")
    t.ring(0, 0, 0.48, 0.24, 14, 0.05, "frost")                    # icy halo
    # watering can held out on a leaf
    b(0.42, -0.10, -0.38, 0.24, 0.12, 0.04, "mint", 0.4, rot=(0, -14, 0))
    b(0.44, -0.10, -0.28, 0.14, 0.10, 0.12, "ice", 0.25)
    t.trail([(0.36, -0.10, -0.26), (0.30, -0.10, -0.20)], 0.03, "ice")


def build_causality_clerk(t):
    """Clockwork astrolabe angel: clock-face head, calendar rings, rubber stamp core."""
    b = t.block
    b(0, 0, 0.18, 0.52, 0.52, 0.12, "brass", 0.3, rot=(90, 0, 0))
    b(0, -0.05, 0.18, 0.44, 0.44, 0.05, "cream", 0.3, rot=(90, 0, 0))
    for i in range(12):
        a = 2 * math.pi * i / 12
        b(0.18 * math.cos(a), -0.08, 0.18 + 0.18 * math.sin(a), 0.03, 0.02, 0.03, "ink", bevel=0)
    for s in (-1, 1):
        t.googly(s * 0.08, -0.09, 0.24, 0.05, look=(0, 0.4))
    b(0.05, -0.09, 0.12, 0.13, 0.02, 0.03, "cyan", rot=(0, -20, 0), bevel=0)   # hands as moustache
    b(-0.05, -0.09, 0.12, 0.13, 0.02, 0.03, "cyan", rot=(0, 20, 0), bevel=0)
    b(0, 0, 0.47, 0.10, 0.10, 0.08, "gold", 0.3)                    # winding crown
    b(0, 0, -0.14, 0.26, 0.20, 0.18, "peach", 0.25)                  # robe body
    b(0, 0, -0.30, 0.22, 0.22, 0.10, "brass", 0.3)                    # stamp handle
    b(0, 0, -0.44, 0.36, 0.30, 0.16, "red", 0.2)                      # stamp pad
    b(0, 0, -0.53, 0.30, 0.24, 0.03, "wine", 0.2, bevel=0)
    for s in (-1, 1):
        for k, (dx, dz, w) in enumerate(((0.36, 0.30, 0.34), (0.44, 0.16, 0.28), (0.40, 0.02, 0.20))):
            b(s * dx, 0.06, dz, w, 0.05, 0.10, "peach" if k % 2 else "sun", 0.3, rot=(0, s * (18 + k * 12), 0))
    t.ring(0, 0, -0.05, 0.58, 20, 0.05, "gold", tilt=12)            # calendar ring
    for i in range(6):
        a = 2 * math.pi * i / 6 + 0.3
        b(0.58 * math.cos(a), 0.58 * math.sin(a), -0.05 + 0.58 * math.sin(a) * math.sin(math.radians(12)),
          0.10, 0.10, 0.10, "cream", 0.2)                              # calendar pages


def build_boltzmann_auditor(t):
    """Fluctuation brain in reading glasses, auditing a ledger inside a ring of statistic cubes."""
    b = t.block
    t.blob(0, 0, 0.22, 0.42, 0.36, 0.34, "blush", 5)
    for s in (-1, 1):
        t.blob(s * 0.20, 0, 0.30, 0.20, 0.32, 0.26, "coral", 4)
    b(0, 0.04, 0.46, 0.03, 0.62, 0.22, "wine", 0.2, bevel=0)             # brain fold
    for s in (-1, 1):
        t.googly(s * 0.13, -0.36, 0.16, 0.08, look=(0, -0.5))
        t.ring(s * 0.13, -0.39, 0.16, 0.10, 10, 0.025, "ink", plane="xz")  # glasses
    b(0, -0.39, 0.17, 0.08, 0.02, 0.02, "ink", bevel=0)
    b(0, 0.0, -0.18, 0.28, 0.24, 0.20, "charcoal", 0.25)                  # little suit
    b(0, -0.12, -0.14, 0.06, 0.02, 0.14, "tomato", bevel=0)               # tie
    for s in (-1, 1):
        b(s * 0.07, 0, -0.38, 0.08, 0.08, 0.22, "charcoal", 0.2)
        t.trail([(s * 0.14, -0.04, -0.16), (s * 0.18, -0.18, -0.22)], 0.05, "charcoal")
    b(0, -0.24, -0.24, 0.40, 0.06, 0.24, "cream", 0.2, rot=(-20, 0, 0))     # open ledger
    b(0, -0.27, -0.24, 0.02, 0.02, 0.24, "brass", bevel=0, rot=(-20, 0, 0))
    for k in range(3):
        b(-0.10, -0.28, -0.18 - k * 0.05, 0.12, 0.01, 0.015, "ink", bevel=0, rot=(-20, 0, 0))
    t.ring(0, 0, 0.10, 0.66, 12, 0.12, "tomato", tilt=18, length=0.12, colors=["tomato", "spark", "amber"])


def build_universe_shepherd(t):
    """Robed cosmic shepherd: starry face, ram horns, crook, baby-universe flock."""
    b = t.block
    for k, w in enumerate((0.62, 0.54, 0.46, 0.38, 0.30)):
        b(0, 0.02, -0.56 + k * 0.17, w, w * 0.85, 0.18, "pearl" if k % 2 == 0 else "lilac", 0.3)
    b(0, 0.04, 0.34, 0.34, 0.32, 0.32, "lilac", 0.35)                    # hood
    b(0, -0.10, 0.32, 0.24, 0.08, 0.24, "ink", 0.35)                     # starry face
    for x, z in ((-0.06, 0.40), (0.08, 0.27), (-0.08, 0.24)):
        b(x, -0.15, z, 0.025, 0.01, 0.025, "star", bevel=0)
    for s in (-1, 1):
        t.googly(s * 0.055, -0.16, 0.33, 0.04, iris="indigo")
        t.trail([(s * 0.16, 0, 0.46), (s * 0.28, -0.02, 0.52), (s * 0.34, -0.04, 0.42), (s * 0.28, -0.06, 0.34)],
                0.075, "gold", tip="sun", tip_size=0.08)
        b(s * 0.26, -0.06, -0.02, 0.12, 0.12, 0.30, "pearl", 0.3, rot=(0, s * 12, 0))  # sleeves
    t.ring(0, 0.06, 0.62, 0.14, 10, 0.03, "sun")                          # halo
    t.trail([(0.38, -0.16, -0.66), (0.38, -0.16, 0.50), (0.42, -0.16, 0.62), (0.52, -0.16, 0.62), (0.56, -0.16, 0.52)],
            0.05, "brass", tip="star", tip_size=0.08)                     # crook
    for i, c in enumerate(("aqua", "pink", "amber", "lime", "frost", "rose")):
        a = 2 * math.pi * i / 6
        t.blob(0.56 * math.cos(a), 0.46 * math.sin(a), -0.38 + 0.08 * math.sin(2 * a), 0.06, 0.06, 0.06, c, 3)


SPECS = [
    ("stellar_grazer", build_stellar_grazer),
    ("accretion_moth", build_accretion_moth),
    ("echo_mimic", build_echo_mimic),
    ("silent_sniper", build_silent_sniper),
    ("web_nerve", build_web_nerve),
    ("void_angler", build_void_angler),
    ("vacuum_gardener", build_vacuum_gardener),
    ("causality_clerk", build_causality_clerk),
    ("boltzmann_auditor", build_boltzmann_auditor),
    ("universe_shepherd", build_universe_shepherd),
]


def validate_glb(path: Path):
    data = path.read_bytes()
    assert data[:4] == b"glTF" and struct.unpack_from("<I", data, 4)[0] == 2
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + length])
    lo, hi, tris = [1e9] * 3, [-1e9] * 3, 0
    for prim in gltf["meshes"][0]["primitives"]:
        acc = gltf["accessors"][prim["attributes"]["POSITION"]]
        lo = [min(a, b) for a, b in zip(lo, acc["min"])]
        hi = [max(a, b) for a, b in zip(hi, acc["max"])]
        tris += gltf["accessors"][prim["indices"]]["count"] // 3
    dims = [b - a for a, b in zip(lo, hi)]
    assert abs(max(dims) - SIZE) < 1e-3 and all(abs(a + b) < 1e-3 for a, b in zip(lo, hi)), (path.name, lo, hi)
    assert len(data) < 120000, (path.name, len(data))
    print(f"VERIFIED {path.name:24} {len(data):6} bytes, {tris:5} tris, dims {[round(d, 3) for d in dims]}", flush=True)


def main():
    MODELS.mkdir(exist_ok=True, parents=True)
    for name, builder in SPECS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        MATERIALS.clear()
        toy = Toy()
        builder(toy)
        obj = toy.finish(name)
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        path = MODELS / f"{name}.glb"
        res = bpy.ops.export_scene.gltf(
            filepath=str(path), export_format="GLB", use_selection=True, export_yup=True,
            export_normals=False, export_texcoords=False, export_animations=False,
            export_cameras=False, export_lights=False,
        )
        assert res == {"FINISHED"}
        validate_glb(path)


if __name__ == "__main__":
    main()
