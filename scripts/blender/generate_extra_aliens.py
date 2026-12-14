"""Generate the 4 additional cozy toy-voxel alien GLB models in Blender 4.5 LTS.

Run: blender -b --factory-startup --python-exit-code 1 --python scripts/blender/generate_extra_aliens.py
"""
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Euler, Vector

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "src" / "assets" / "models"

PAINT = {
    "ink": "172439",
    "white": "F2FFFB",
    "cream": "FFF2D2",
    "gold": "F5B700",
    "amber": "FFCB57",
    "brass": "BB773A",
    "red": "DF494B",
    "coral": "FF826B",
    "spark": "FF7050",
    "orange": "EE914E",
    "wine": "893946",
    "teal": "38A995",
    "mint": "79D7C0",
    "aqua": "52E4F1",
    "frost": "B5FFFF",
    "ice": "81C9F8",
    "ocean": "4A659F",
    "plum": "803E74",
    "violet": "A29AE8",
    "lilac": "D4C4FF",
    "blush": "F79D95",
}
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
    if key in ("aqua", "frost", "amber", "spark"):
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = 0.35
    MATERIALS[key] = mat
    return mat


class Toy:
    """Single flat-shaded beveled voxel mesh with indexed solid-color materials."""

    def __init__(self):
        self.vertices = []
        self.faces = []
        self.colors = []
        self.palette = []

    def solid(self, center, rings, color, rot=(0, 0, 0)):
        rotation = Euler(tuple(math.radians(d) for d in rot)).to_matrix()
        offset = Vector(center)
        start = len(self.vertices)
        n = len(rings[0])
        for ring in rings:
            self.vertices.extend(tuple(rotation @ Vector(p) + offset) for p in ring)
        faces = [tuple(start + k for k in reversed(range(n)))]
        for j in range(len(rings) - 1):
            a = start + j * n
            for k in range(n):
                t = (k + 1) % n
                faces.append((a + k, a + t, a + n + t, a + n + k))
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
            return [
                (px, py, level)
                for px, py in [
                    (-u + q, -v),
                    (u - q, -v),
                    (u, -v + q),
                    (u, v - q),
                    (u - q, v),
                    (-u + q, v),
                    (-u, v - q),
                    (-u, -v + q),
                ]
            ]

        rings = (
            [ring(bevel, -c), ring(0, -c + bevel), ring(0, c - bevel), ring(bevel, c)]
            if bevel
            else [ring(0, -c), ring(0, c)]
        )
        self.solid((x, y, z), rings, color, rot)

    def gem(self, x, y, z, w, d, h, color, rot=(0, 0, 0)):
        def ring(scale, level):
            return [(px * w * scale, py * d * scale, h * level) for px, py in [(0, -0.5), (0.5, 0), (0, 0.5), (-0.5, 0)]]

        self.solid((x, y, z), [ring(0.18, -0.5), ring(1, -0.06), ring(0.8, 0.12), ring(0.09, 0.5)], color, rot)

    def finish(self, name, height):
        low = [min(p[k] for p in self.vertices) for k in range(3)]
        hi = [max(p[k] for p in self.vertices) for k in range(3)]
        mid = [(a + b) / 2 for a, b in zip(low, hi)]
        mid[2] = low[2]
        scale = height / (hi[2] - low[2])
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


def eye(t, x, y, z, w=0.13, h=0.16):
    t.block(x, y, z, w, 0.045, h, "ink", 0.23, bevel=0.004)
    t.block(x - w * 0.17, y - 0.026, z + h * 0.22, w * 0.30, 0.014, h * 0.24, "white", bevel=0)


def build_thermovore(t):
    b = t.block
    # 4 stubby lava-boot legs
    for s in (-1, 1):
        for ky in (-0.20, 0.18):
            b(s * 0.36, ky, 0.14, 0.20, 0.22, 0.28, "wine", 0.18)
    # Chunky charcoal/red furnace body
    b(0, 0.02, 0.42, 0.94, 0.92, 0.56, "red", 0.22)
    b(0, -0.45, 0.36, 0.58, 0.08, 0.24, "amber", 0.18)  # warm stove grate grille
    b(0, 0.04, 0.72, 0.78, 0.76, 0.24, "coral", 0.24)
    # Glowing dorsal heat fins / exhaust vents
    for vy in (-0.14, 0.16):
        b(0, vy, 0.88, 0.54, 0.16, 0.18, "spark", 0.20)
        b(0, vy, 0.98, 0.32, 0.10, 0.10, "amber", 0.25)
    # Eyes and grumpy brows facing -Y -> +Z in glTF
    for s in (-1, 1):
        eye(t, s * 0.20, -0.45, 0.56, 0.14, 0.16)
        b(s * 0.21, -0.46, 0.68, 0.20, 0.05, 0.06, "wine", rot=(0, -s * 14, 0))


def build_hoarder(t):
    b = t.block
    for s in (-1, 1):
        b(s * 0.18, -0.10, 0.11, 0.18, 0.24, 0.22, "ink", 0.16)
        b(s * 0.18, 0.16, 0.11, 0.18, 0.24, 0.22, "ink", 0.16)
    # Teal collector body + mint head
    b(0, 0.04, 0.38, 0.68, 0.76, 0.44, "teal", 0.20)
    b(0, -0.34, 0.48, 0.56, 0.42, 0.42, "mint", 0.20)
    # Golden treasure pouch & crystal heap on back
    b(0, 0.12, 0.68, 0.66, 0.56, 0.30, "brass", 0.18)
    t.gem(-0.14, 0.06, 0.96, 0.26, 0.26, 0.44, "gold", rot=(8, -12, 10))
    t.gem(0.16, 0.16, 0.94, 0.22, 0.22, 0.38, "aqua", rot=(-6, 14, 15))
    t.gem(0.02, 0.28, 0.90, 0.20, 0.20, 0.34, "amber", rot=(16, 4, -8))
    for s in (-1, 1):
        eye(t, s * 0.15, -0.56, 0.52, 0.13, 0.15)
        b(s * 0.23, -0.53, 0.40, 0.10, 0.03, 0.05, "blush")


def build_frost_mite(t):
    b = t.block
    # 6 icy spider-mite legs
    for s in (-1, 1):
        for ky in (-0.22, 0.0, 0.22):
            b(s * 0.42, ky, 0.12, 0.28, 0.11, 0.14, "ocean", 0.15, rot=(0, -s * 22, 0))
    # Hex-like icy body & frost dome
    b(0, 0, 0.34, 0.72, 0.76, 0.38, "ice", 0.26)
    b(0, -0.02, 0.56, 0.56, 0.60, 0.28, "frost", 0.28)
    # Back crystal icicle spikes
    t.gem(0, 0.12, 0.84, 0.24, 0.24, 0.44, "aqua", rot=(14, 0, 0))
    t.gem(-0.18, 0.02, 0.78, 0.18, 0.18, 0.34, "frost", rot=(6, -18, 0))
    t.gem(0.18, 0.02, 0.78, 0.18, 0.18, 0.34, "frost", rot=(6, 18, 0))
    for s in (-1, 1):
        eye(t, s * 0.15, -0.39, 0.42, 0.12, 0.14)


def build_sonic_mole(t):
    b = t.block
    # Hind feet
    for s in (-1, 1):
        b(s * 0.24, 0.14, 0.12, 0.24, 0.30, 0.22, "plum", 0.18)
    # Plump mole torso + cream vest belly
    b(0, 0.02, 0.48, 0.82, 0.78, 0.68, "violet", 0.24)
    b(0, -0.34, 0.40, 0.50, 0.12, 0.40, "cream", 0.22)
    b(0, 0.02, 0.84, 0.60, 0.56, 0.22, "plum", 0.24)
    # Golden heavy-duty digging claws on both sides
    for s in (-1, 1):
        b(s * 0.46, -0.14, 0.34, 0.20, 0.38, 0.26, "brass", 0.16)
        b(s * 0.48, -0.38, 0.26, 0.18, 0.26, 0.14, "gold", 0.30, rot=(18, 0, 0))
        b(s * 0.32, -0.10, 0.78, 0.14, 0.22, 0.22, "plum", 0.25)  # acoustic ear cones
        eye(t, s * 0.16, -0.39, 0.64, 0.11, 0.12)
    # Concentric sonic snout
    b(0, -0.44, 0.52, 0.32, 0.16, 0.22, "blush", 0.28)
    b(0, -0.53, 0.52, 0.16, 0.06, 0.12, "amber", 0.30)


SPECS = [
    ("alien_thermovore", build_thermovore, 0.88),
    ("alien_hoarder", build_hoarder, 0.85),
    ("alien_frost_mite", build_frost_mite, 0.75),
    ("alien_sonic_mole", build_sonic_mole, 0.90),
]


def validate_glb(path: Path, expected_height: float):
    data = path.read_bytes()
    assert data[:4] == b"glTF"
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + length])
    offset = 20 + length
    bin_len = struct.unpack_from("<I", data, offset)[0]
    blob = data[offset + 8 : offset + 8 + bin_len]

    def unpack(accessor_id, fmt, n):
        acc = gltf["accessors"][accessor_id]
        view = gltf["bufferViews"][acc["bufferView"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = view.get("byteStride") or struct.calcsize("<" + fmt * n)
        return [struct.unpack_from("<" + fmt * n, blob, start + i * stride) for i in range(acc["count"])]

    points = []
    for prim in gltf["meshes"][0]["primitives"]:
        pos = unpack(prim["attributes"]["POSITION"], "f", 3)
        points.extend(pos)
    bounds = [(min(p[k] for p in points), max(p[k] for p in points)) for k in range(3)]
    assert abs(bounds[1][0]) < 1e-5, f"{path.name}: Y min={bounds[1][0]}"
    assert abs((bounds[1][1] - bounds[1][0]) - expected_height) < 1e-4
    assert len(data) < 50000
    print(f"VERIFIED {path.name:24} {len(data):6} bytes, {len(points):4} verts", flush=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MODELS.mkdir(exist_ok=True, parents=True)
    for name, builder, height in SPECS:
        toy = Toy()
        builder(toy)
        obj = toy.finish(name, height)
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        path = MODELS / f"{name}.glb"
        res = bpy.ops.export_scene.gltf(
            filepath=str(path),
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_normals=False,
            export_texcoords=False,
            export_animations=False,
            export_cameras=False,
            export_lights=False,
        )
        assert res == {"FINISHED"}
        validate_glb(path, height)


if __name__ == "__main__":
    main()
