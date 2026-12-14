"""Generate and round-trip the eight expansion toys, then photograph them in Cycles.

blender -b --factory-startup --python-exit-code 1 --python scripts/blender/generate_expansion_assets.py
"""
import io
import json
import math
import shutil
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "src/assets/models"
SHEET = ROOT / "assets/renders/expansion_sheet.png"


def layout(stream):
    from PIL import Image, ImageDraw, ImageFont

    sheet = Image.new("RGB", (1800, 1017), "#101c2b")
    draw = ImageDraw.Draw(sheet)
    fonts = Path("C:/Windows/Fonts")
    title = ImageFont.truetype(str(fonts / "bahnschrift.ttf"), 51)
    label = ImageFont.truetype(str(fonts / "bahnschrift.ttf"), 26)
    korean = ImageFont.truetype(str(fonts / "malgunbd.ttf"), 27)
    mono = ImageFont.truetype(str(fonts / "consola.ttf"), 18)
    cream, soft, gold = "#f7efd9", "#b2c4d2", "#ffcc64"
    draw.rounded_rectangle((40, 36, 110, 104), radius=15, fill=gold)
    draw.ellipse((56, 52, 93, 89), fill="#243448")
    draw.line((52, 86, 97, 57), fill=gold, width=6)
    draw.line((51, 90, 99, 60), fill="#243448", width=4)
    draw.text((131, 32), "Planetary Demolition Corp.", font=title, fill=cream)
    draw.text((134, 88), "행성철거공사", font=korean, fill=soft)
    draw.text((1758, 58), "EXPANSION MODEL SHEET", font=label, fill=gold, anchor="ra")
    draw.text((1758, 93), "EQUIPMENT  04   /   FAUNA  04", font=mono, fill=soft, anchor="ra")
    draw.line((40, 140, 1760, 140), fill="#485b6d", width=2)
    mask = Image.new("L", (421, 342))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 420, 341), radius=15, fill=255)
    for i in range(8):
        name = stream.readline().decode().strip()
        length, = struct.unpack("<I", stream.read(4))
        with Image.open(io.BytesIO(stream.read(length))) as frame:
            tile = frame.convert("RGB").resize(mask.size, Image.Resampling.LANCZOS)
        x, y = 40 + i % 4 * 433, 162 + i // 4 * 423
        sheet.paste(tile, (x, y), mask)
        draw.text((x + 4, y + 355), name.replace("_", " ").title(), font=label, fill=cream)
        draw.text((x + 416, y + 359), f"{i + 1:02}", font=mono,
                  fill=gold if i < 4 else "#8edbc5", anchor="ra")
        draw.line((x + 3, y + 400, x + 418, y + 400), fill="#394b5c")
    sheet.save(SHEET)
    with Image.open(SHEET) as check:
        assert check.size == sheet.size
        check.verify()


if __name__ == "__main__" and "--layout" in sys.argv:
    layout(sys.stdin.buffer)
    sys.exit(0)

import bpy
from mathutils import Euler, Vector

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from generate_assets import Toy, aim, eye, studio


def profile(t, center, levels, color, sides=8, rot=(0, 0, 0), phase=0):
    """Stack polygonal cross sections specified as (height, X radius, Y radius)."""
    angles = [math.tau * i / sides + math.radians(phase) for i in range(sides)]
    rings = [[(rx * math.cos(a), ry * math.sin(a), z) for a in angles]
             for z, rx, ry in levels]
    t.solid(center, rings, color, rot)


def disc(t, center, radius, height, color, sides=12, rot=(0, 0, 0)):
    bevel = min(.018, height / 4, radius / 7)
    r, h = radius, height / 2
    profile(t, center, [(-h, r-bevel, r-bevel), (-h+bevel, r, r),
                        (h-bevel, r, r), (h, r-bevel, r-bevel)], color, sides, rot)


def rim(t, center, outer, inner, height, color, sides=12, rot=(0, 0, 0), scallop=0):
    """A continuous polygonal hoop with a clear aperture and beveled lips."""
    rotation = Euler(tuple(math.radians(v) for v in rot)).to_matrix()
    start = len(t.vertices)
    edge = min(.014, height / 4, (outer-inner) / 4)
    half = height / 2
    section = [(outer-edge, -half), (outer, -half+edge), (outer, half-edge),
               (outer-edge, half), (inner+edge, half), (inner, half-edge),
               (inner, -half+edge), (inner+edge, -half)]
    offset = Vector(center)
    for radius, z in section:
        for i in range(sides):
            a = math.tau * i / sides
            r = radius - (scallop if i % 2 else 0)
            t.vertices.append(tuple(offset + rotation @ Vector((r*math.cos(a), r*math.sin(a), z))))
    if color not in t.palette:
        t.palette.append(color)
    for j in range(len(section)):
        row, nxt = start + j*sides, start + ((j+1) % len(section))*sides
        for i in range(sides):
            k = (i+1) % sides
            t.faces.append((row+i, row+k, nxt+k, nxt+i))
            t.colors.append(t.palette.index(color))


def seismic_thumper(t):
    for degrees in (-34, 90, 214):
        a = math.radians(degrees)
        x, y = math.cos(a), math.sin(a)
        t.block(.59*x, .59*y, .08, .36, .29, .16, "ink", .2, rot=(0, 0, degrees))
        t.block(.59*x, .59*y, .17, .29, .24, .085, "gold", .18, rot=(0, 0, degrees))
        t.rod((.57*x, .57*y, .19), (.25*x, .25*y, .64), .16, .19, "ocean")
        t.rod((.48*x, .48*y, .33), (.32*x, .32*y, .56), .185, .21, "gold")
    disc(t, (0, 0, .12), .18, .16, "brass", 8)
    disc(t, (0, 0, .36), .105, .48, "steel", 8)
    disc(t, (0, 0, .56), .35, .14, "ink", 8)
    disc(t, (0, 0, .65), .34, .10, "gold", 8)
    for x in (-.245, .245):
        t.block(x, .02, 1.01, .09, .14, .72, "ocean")
        t.block(x, .02, 1.23, .105, .16, .13, "amber")
    disc(t, (0, 0, .84), .135, .34, "brass", 8)
    t.block(0, -.015, 1.065, .40, .41, .35, "gold", .20)
    t.block(0, -.018, .942, .42, .43, .09, "brass", .18)
    for x in (-.104, .016, .136):
        t.block(x, -.225, 1.09, .045, .021, .13, "ink", rot=(0, -23, 0), bevel=0)
    disc(t, (0, 0, 1.26), .11, .20, "steel", 8)
    t.block(0, .01, 1.38, .64, .39, .16, "gold", .20)
    disc(t, (0, 0, 1.485), .15, .085, "ink")
    profile(t, (0, 0, 1.525), [(0,.102,.102),(.08,.10,.10),(.127,.07,.07)], "spark")


def nanite_hive(t):
    for z, r, h, col in [(.09,.51,.18,"brass"),(.20,.62,.12,"teal"),(.48,.58,.54,"teal"),
                         (.72,.63,.09,"brass"),(.79,.59,.09,"mint")]:
        disc(t, (0, 0, z), r, h, col, 6)
    # Seven glowing honeycomb cells inset into each of the six facet panels.
    for i in range(6):
        angle = i*60
        a = math.radians(angle)
        along, normal = Vector((math.cos(a), math.sin(a), 0)), Vector((math.sin(a), -math.cos(a), 0))
        panel = normal*.501 + Vector((0, 0, .478))
        t.block(*panel, .473, .035, .35, "ink", .18, rot=(0, 0, angle))
        for dx, dz in [(0,0),(-.112,0),(.112,0),(-.056,.097),(.056,.097),
                       (-.056,-.097),(.056,-.097)]:
            cell = panel + along*dx + normal*.022 + Vector((0,0,dz))
            # Local Y becomes vertical, so all cells have a point at top and bottom.
            profile(t, cell, [(0,.059,.059),(.016,.055,.055)],
                    "frost" if dz > 0 else "aqua", 6, (90,0,angle), 30)
    for x, y in [(-.215,-.12),(.215,-.12),(0,.235)]:
        disc(t, (x, y, .85), .157, .055, "brass", 8)
        profile(t, (x, y, .868), [(0,.133,.128),(.082,.124,.12),(.15,.068,.067)], "teal")
        t.block(x, y-.111, .919, .117, .042, .055, "ink", .18)
        t.block(x, y-.134, .922, .065, .014, .022, "frost", bevel=0)


def entropy_inverter(t):
    for z, r, h, col in [(.09,.46,.18,"ink"),(.203,.385,.085,"plum"),(.28,.30,.09,"violet")]:
        disc(t, (0, 0, z), r, h, col, 8)
    profile(t, (0,0,.29), [(0,.25,.24),(.20,.205,.20),(.97,.13,.14),(1.20,.16,.15)],
            "ink", 6)
    for s in (-1,1):
        t.rod((s*.19,.035,.33),(s*.115,.035,1.50),.095,.16,"plum")
    t.rod((0,-.202,.36),(0,-.126,1.48),.048,.041,"aqua")
    for x, z, r in [(-.21,.78,.49),(.16,1.24,.405)]:
        sign = 1 if x > 0 else -1
        t.rod((0,.045,z-.24),(x+sign*r*.87,.045,z),.080,.095,"violet")
        rim(t,(x,0,z),r,r-.092,.083,"aqua")
        rim(t,(x,0,z+.046),r-.015,r-.062,.022,"frost")
        for dx in (-r,r):
            t.block(x+dx,0,z,.104,.12,.106,"plum",.16)
    disc(t, (0,0,1.52), .225, .10, "violet", 8)
    disc(t, (0,0,1.595), .145, .065, "ink", 8)
    t.gem(0,0,1.765,.244,.225,.37,"frost")
    for x in (-.115,.115):
        t.gem(x,0,1.675,.105,.105,.215,"aqua",rot=(0,20 if x>0 else -20,0))


def cog(t, x, y, z, radius, width, color, phase):
    # Two vertices on the tip and two at the root of each broad gear tooth.
    def ring(level, scale):
        points = []
        for i in range(24):
            a = math.tau*i/24 + phase
            r = radius*scale*(1 if i%4 in (1,2) else .76)
            points.append((r*math.cos(a), r*math.sin(a), level))
        return points
    t.solid((x,y,z), [ring(-width/2, 1),ring(width/2-.014,1),
                       ring(width/2,.91)], color, (0,90,0))


def reality_shredder(t):
    for s in (-1,1):
        t.block(s*.835,0,.02,.24,1.22,.38,"ink",.22)
        t.block(s*.842,0,.202,.27,1.23,.105,"gold",.20)
        t.block(s*.847,0,-.183,.23,.91,.09,"plum",.22)
        for y in (-.265,.265):
            disc(t,(s*.967,y,.10),.107,.038,"brass",8,(0,90,0))
        t.block(0,s*.535,-.075,1.58,.16,.22,"plum",.18)
        t.block(0,s*.531,.046,1.53,.147,.064,"gold")
        for x in (-.48,-.16,.16,.48):
            t.block(x,s*.482,.126,.122,.126,.15,"cream",.13,rot=(-s*24,0,0))
    for j, y in enumerate((-.234,.234)):
        disc(t,(0,y,.065),.133,1.52,"ink",12,(0,90,0))
        for i,x in enumerate((-.60,-.36,-.12,.12,.36,.60)):
            cog(t,x + (.034 if j else -.034),y,.065,.209,.10,
                "brass" if (i+j)%2 else "plum", (j+i%2)*math.pi/6)
    t.block(0,0,.042,1.42,.070,.055,"spark")
    t.block(0,0,.080,1.36,.028,.029,"amber")
    # A docket in the rear jaw, with a header tab and two ruled lines.
    t.block(.34,.465,.282,.33,.042,.365,"white",rot=(-15,0,-6))
    t.block(.34,.426,.359,.214,.032,.039,"plum",rot=(-15,0,-6))
    t.block(.305,.410,.299,.145,.032,.018,"brass",rot=(-15,0,-6),bevel=0)


def alien_void_leech(t):
    # Overlapping, tapered body segments curl around to expose the far tail.
    for x,y,z,w,d,h,col,tilt in [
            (.50,.48,.18,.27,.32,.29,"violet",26),(.37,.39,.25,.38,.41,.40,"plum",31),
            (.19,.275,.32,.52,.45,.51,"violet",23),(.06,.12,.36,.62,.46,.57,"plum",11),
            (-.035,-.035,.385,.69,.43,.62,"violet",4),(-.087,-.204,.415,.73,.40,.62,"plum",-4)]:
        profile(t,(x,y,z),[(-d*.50,w*.35,h*.35),(-d*.33,w*.49,h*.48),
                            (0,w*.52,h*.52),(d*.36,w*.48,h*.47),(d*.50,w*.36,h*.36)],
                col,10,(90,0,tilt),18)
    t.block(-.09,-.312,.435,.74,.46,.57,"plum",.29,bevel=.061)
    # The cream scalloped lip projects past the head so its opening reads from above.
    disc(t,(-.09,-.555,.238),.166,.086,"plum",12,(70,0,0))
    rim(t,(-.09,-.599,.248),.171,.097,.073,"cream",20,(70,0,0),.017)
    for s in (-1,1):
        x = -.09+s*.192
        t.block(x,-.536,.507,.151,.060,.155,"ink",.28)
        t.block(x,-.569,.513,.105,.024,.106,"spark",.24)
        t.block(x-.017,-.584,.535,.049,.013,.048,"blush",bevel=0)
    for x,y,z,h in [(-.09,-.19,.754,.24),(-.026,.005,.727,.20),(.09,.196,.66,.16)]:
        t.gem(x,y,z,.12,.235,h,"violet",rot=(-25,0,0))
    t.block(.07,.08,.067,.52,.63,.134,"plum",.32,bevel=.027)


def alien_quantum_slime(t):
    # A single lopsided bubble, wide and pooled at the base, with a lifted apex.
    rings = []
    for z,rx,ry,dx,dy in [(0,.355,.29,0,0),(.065,.52,.39,0,0),(.24,.55,.415,0,0),
                          (.49,.49,.38,-.012,0),(.68,.37,.30,-.047,.012),
                          (.79,.22,.175,-.085,.025),(.83,.095,.085,-.12,.029)]:
        rings.append([(dx+rx*math.cos(math.tau*i/10),dy+ry*math.sin(math.tau*i/10),z)
                      for i in range(10)])
    t.solid((0,0,0),rings,"mint")
    for x, y, w in [(-.358,-.16,.33),(.351,-.19,.34),(.12,.27,.31)]:
        t.block(x,y,.088,w,.27,.176,"aqua",.30,bevel=.038)
    for s in (-1,1):
        eye(t,s*.177,-.370,.415,.155,.187)
        t.block(s*.261,-.359,.302,.09,.038,.044,"lilac",.25)
    t.block(0,-.396,.31,.071,.028,.043,"ink",.23)
    t.block(-.198,-.255,.662,.128,.036,.043,"frost",rot=(-32,-12,0))
    t.block(-.10,-.222,.705,.052,.03,.036,"white",rot=(-32,0,0))
    for x,y,z,size,rot in [(-.60,.01,.61,.154,(15,-22,12)),(.55,.115,.81,.185,(-9,22,19))]:
        t.block(x,y,z,size,size,size,"lilac",.14,rot=rot)
        t.block(x,y,z,size*1.09,size*1.09,size*.27,"aqua",rot=rot)
        t.gem(x+.025,y+.012,z+size*.71,.056,.054,.084,"frost")


def alien_chrono_turtle(t):
    for x in (-.33,.33):
        for y in (-.20,.31):
            t.block(x,y,.13,.234,.272,.26,"teal",.24)
            t.block(x,y-.087,.072,.214,.165,.12,"cream",.24)
    t.block(0,.067,.27,.83,.91,.31,"teal",.27)
    # Ramp the domed shell up toward the crown, just below the inclined dial.
    rings = []
    for z,rx,ry,slope in [(.3,.48,.51,0),(.399,.514,.535,.12),
                          (.505,.465,.475,.34),(.553,.388,.395,.445)]:
        ring = []
        for i in range(16):
            a = math.tau*i/16
            y = ry*math.sin(a)
            ring.append((rx*math.cos(a),y,z+slope*y))
        rings.append(ring)
    t.solid((0,.09,0),rings,"brass")
    t.block(0,-.419,.339,.442,.43,.32,"teal",.23,bevel=.030)
    t.block(0,-.558,.279,.424,.281,.135,"cream",.24)
    for s in (-1,1):
        eye(t,s*.124,-.627,.386,.094,.115)
    t.gem(0,.57,.266,.16,.26,.17,"mint",rot=(-62,0,0))
    # The watch face inclines toward the head. Hands and index marks follow its plane.
    tilt = 24
    origin = Vector((0,.09,.588))
    basis = Euler((math.radians(tilt),0,0)).to_matrix()
    def dial(x,y,z):
        return origin + basis @ Vector((x,y,z))
    disc(t,dial(0,0,0),.451,.129,"brass",16,(tilt,0,0))
    disc(t,dial(0,0,.071),.418,.048,"white",16,(tilt,0,0))
    rim(t,dial(0,0,.092),.442,.376,.055,"gold",16,(tilt,0,0))
    for i in range(12):
        a = i*math.tau/12
        start = .277 if i%3==0 else .308
        t.rod(dial(start*math.sin(a),start*math.cos(a),.106),
              dial(.348*math.sin(a),.348*math.cos(a),.106),
              .027 if i%3==0 else .016,.017,"brass")
    for x,y,z,w in [(-.160,.109,.127,.046),(.155,.199,.145,.032)]:
        t.rod(dial(0,0,z),dial(x,y,z),w,.032,"ink")
    disc(t,dial(0,0,.159),.049,.033,"gold",8,(tilt,0,0))
    t.rod(dial(0,.411,.008),dial(0,.516,.008),.068,.064,"ink")
    disc(t,dial(0,.53,.008),.093,.081,"gold",10,(tilt-90,0,0))


def alien_bureaucrat_crab(t):
    for s in (-1,1):
        for i,y in enumerate((-.12,.07,.26)):
            knee = (s*(.46+i*.033),y+.054,.24)
            t.rod((s*.28,y,.25),knee,.118,.111,"coral")
            t.rod(knee,(s*(.54+i*.051),y-.018,.046),.098,.100,"red")
            t.block(s*(.54+i*.051),y-.03,.039,.114,.125,.078,"cream",.24)
    t.block(0,.05,.338,.824,.59,.31,"red",.23,bevel=.033)
    t.block(0,.055,.468,.736,.50,.128,"coral",.25)
    t.block(0,-.177,.272,.535,.18,.118,"cream",.22)
    for s in (-1,1):
        x = s*.164
        t.rod((s*.136,-.065,.483),(x,-.106,.671),.082,.085,"coral")
        disc(t,(x,-.117,.668),.118,.125,"cream",12,(90,0,0))
        disc(t,(x+.01,-.19,.672),.043,.018,"ink",10,(90,0,0))
        rim(t,(x,-.201,.668),.132,.098,.045,"ink",12,(90,0,0))
        t.block(x,-.204,.69,.023,.018,.024,"white",bevel=0)
        t.rod((s*.337,-.055,.34),(s*.527,-.209,.44),.14,.145,"red")
        t.block(s*.551,-.236,.48,.217,.218,.209,"coral",.26)
        for dx in (-.062,.062):
            t.block(s*.551+dx,-.252,.566,.083,.16,.141,"red",.22,rot=(0,-dx*135,0))
    t.block(0,-.203,.685,.099,.045,.032,"ink")
    t.block(0,-.262,.356,.108,.029,.030,"wine",rot=(0,8,0))
    # Rubber stamp assembled from a sole, mounting block, spindle and red handle.
    t.block(-.557,-.281,.588,.289,.22,.045,"ink")
    t.block(-.557,-.28,.632,.277,.214,.058,"brass")
    disc(t,(-.557,-.28,.701),.047,.102,"brass",8)
    profile(t,(-.557,-.28,.742),[(0,.07,.07),(.041,.119,.109),(.111,.109,.10),(.128,.079,.07)],"red")
    # The board sits across the inside of the right claw, facing the viewer.
    t.block(.572,-.339,.649,.295,.055,.38,"brass",.10,rot=(0,9,0))
    t.block(.572,-.375,.649,.259,.023,.341,"cream",rot=(0,9,0))
    t.block(.595,-.396,.808,.133,.029,.054,"ink",rot=(0,9,0))
    for i,w in enumerate((.15,.134,.09)):
        t.block(.565-i*.012,-.393,.710-i*.049,w,.012,.014,"brass",rot=(0,9,0),bevel=0)
    t.block(.619,-.397,.549,.046,.016,.042,"red",rot=(0,9,0))


# Ground sizes are heights, and the orbital craft is sized by its beam.
SPECS = [
    (seismic_thumper,1.78,(3.3,-7.2,3.0)),
    (nanite_hive,1.10,(3.4,-7.2,3.85)),
    (entropy_inverter,2.05,(2.7,-7.2,3.35)),
    (reality_shredder,2.40,(2.8,-6.7,5.4)),
    (alien_void_leech,.89,(5.5,-6.8,3.25)),
    (alien_quantum_slime,.91,(1.8,-7.2,2.85)),
    (alien_chrono_turtle,.94,(4.2,-6.3,5.4)),
    (alien_bureaucrat_crab,.95,(1.55,-7.2,2.65)),
]


def bounds(points):
    return tuple((min(p[k] for p in points),max(p[k] for p in points)) for k in range(3))


def validate(path, size, floating):
    data = path.read_bytes()
    magic, version, file_size = struct.unpack_from("<4sII", data)
    assert (magic, version, file_size) == (b"glTF", 2, len(data))
    assert file_size < 50_000, (path, file_size)
    length, tag = struct.unpack_from("<I4s", data, 12)
    assert tag == b"JSON"
    gltf = json.loads(data[20:20+length])
    payload_size, tag = struct.unpack_from("<I4s", data, 20+length)
    payload = memoryview(data)[28+length:]
    assert tag == b"BIN\0" and len(payload) == payload_size
    assert len(gltf["meshes"]) == len(gltf["nodes"]) == 1
    assert not any(gltf.get(k) for k in ("textures","images","animations","skins","cameras"))
    assert not any(k in gltf["nodes"][0] for k in ("matrix","scale","translation","rotation"))

    def unpack(accessor_id, fmt):
        acc = gltf["accessors"][accessor_id]
        view = gltf["bufferViews"][acc["bufferView"]]
        offset = view.get("byteOffset",0) + acc.get("byteOffset",0)
        reader = struct.Struct("<"+fmt)
        stride = view.get("byteStride",reader.size)
        return [reader.unpack_from(payload,offset+i*stride) for i in range(acc["count"])]

    points = []
    triangles = 0
    for prim in gltf["meshes"][0]["primitives"]:
        assert set(prim["attributes"]) == {"POSITION"} and prim.get("mode",4) == 4
        assert 0 <= prim["material"] < len(gltf["materials"])
        pos_id = prim["attributes"]["POSITION"]
        assert gltf["accessors"][pos_id]["componentType"] == 5126
        positions = unpack(pos_id,"3f")
        idx_id = prim["indices"]
        idx_type = gltf["accessors"][idx_id]["componentType"]
        indices = unpack(idx_id,{5121:"B",5123:"H",5125:"I"}[idx_type])
        assert len(indices)%3 == 0 and max(i[0] for i in indices) < len(positions)
        triangles += len(indices)//3
        points.extend(positions)
    assert all(math.isfinite(v) for p in points for v in p)
    box = bounds(points)
    for axis in (0,2):
        assert abs(sum(box[axis])) < 1e-5
    assert abs(sum(box[1]) if floating else box[1][0]) < 1e-5
    axis = 0 if floating else 1
    assert abs(box[axis][1]-box[axis][0]-size) < 1e-5

    previous = set(bpy.context.scene.objects)
    assert bpy.ops.import_scene.gltf(filepath=str(path)) == {"FINISHED"}
    obj, = set(bpy.context.scene.objects)-previous
    mesh = obj.data
    mesh.calc_loop_triangles()
    assert len(mesh.loop_triangles) == triangles
    assert not any(p.use_smooth for p in mesh.polygons)
    assert not mesh.validate(verbose=True)
    # Blender world is Z-up, so map the imported mesh back to glTF for comparison.
    coords = [obj.matrix_world @ v.co for v in mesh.vertices]
    imported = bounds([(v.x,v.z,-v.y) for v in coords])
    assert all(abs(a-b) < 1e-5 for pair,other in zip(box,imported) for a,b in zip(pair,other))
    print("VERIFIED",json.dumps(dict(file=path.name,bytes=file_size,vertices=len(points),
                                     triangles=triangles,bounds_xyz=box)),flush=True)
    return obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.world = bpy.data.worlds.new("Expansion studio")
    toys = []
    for builder, size, direction in SPECS:
        name = builder.__name__
        floating = builder is reality_shredder
        toy = Toy()
        builder(toy)
        if floating:
            box = bounds(toy.vertices)
            height = size * (box[2][1]-box[2][0]) / (box[0][1]-box[0][0])
            obj = toy.finish(name,height)
            for v in obj.data.vertices:
                v.co.z -= height/2
            obj.data.update()
        else:
            obj = toy.finish(name,size)
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        path = MODELS / (name+".glb")
        assert bpy.ops.export_scene.gltf(
            filepath=str(path),export_format="GLB",use_selection=True,export_yup=True,
            export_normals=False,export_texcoords=False,export_animations=False,
            export_cameras=False,export_lights=False) == {"FINISHED"}
        bpy.data.objects.remove(obj,do_unlink=True)
        obj = validate(path,size,floating)
        obj.hide_render = True
        toys.append((name,obj,floating,direction))

    scene,camera = studio()
    frames = io.BytesIO()
    for name,obj,floating,direction in toys:
        factor = min(1.87/max(obj.dimensions.x,obj.dimensions.y),1.43/obj.dimensions.z)
        obj.scale = (factor,)*3
        bpy.context.view_layer.update()
        obj.location.z = obj.dimensions.z/2+.16 if floating else 0
        target = Vector((0,0,max(.40,(obj.location.z if floating else obj.dimensions.z/2)-.13)))
        camera.location = target + Vector(direction)
        aim(camera,target)
        camera.data.ortho_scale = 2.79
        obj.hide_render = False
        # Reuse the reserved sheet path as Cycles' output and keep individual tiles in RAM.
        scene.render.filepath = str(SHEET)
        assert bpy.ops.render.render(write_still=True) == {"FINISHED"}
        frame = SHEET.read_bytes()
        frames.write(name.encode()+b"\n"+struct.pack("<I",len(frame))+frame)
        obj.hide_render = True
    frames.seek(0)
    try:
        import PIL
    except ImportError:
        subprocess.run([shutil.which("python") or "python",__file__,"--layout"],
                       input=frames.read(),check=True)
    else:
        layout(frames)
    print(f"VERIFIED {SHEET.name} {SHEET.stat().st_size} bytes",flush=True)


if __name__ == "__main__":
    main()
