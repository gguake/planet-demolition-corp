"""Build the Planetary Demolition Corp. toy roster in Blender 4.5 LTS.

Run blender -b --factory-startup --python-exit-code 1 --python generate_assets.py
The contact sheet uses Pillow, either in Blender or in the system Python.
"""
import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MODELS = ROOT / "models"
NAMES = (
    "slave_robot", "bomb", "cryo_bomb", "cryo_tower", "dyson_cooler", "demolition_barge",
    "alien_intelligent", "alien_entropy", "alien_predator", "alien_lithovore", "alien_breeder", "alien_boomer",
)
SHEET = ROOT / "asset_sheet.png"


def contact_sheet(directory):
    from PIL import Image, ImageDraw, ImageFont
    sheet = Image.new("RGB", (1800, 1440), "#101c2b")
    draw = ImageDraw.Draw(sheet)
    fonts = Path("C:/Windows/Fonts")

    def font(name, size):
        return ImageFont.truetype(str(fonts / name), size)

    cream = "#f7efd9"
    soft = "#b2c4d2"
    gold = "#ffcc64"
    title = font("bahnschrift.ttf", 51)
    korean = font("malgunbd.ttf", 27)
    mono = font("consola.ttf", 18)
    label = font("bahnschrift.ttf", 26)
    # A striped corporate pennant shares the safety markings on the machines.
    draw.rounded_rectangle((40, 36, 110, 104), radius=15, fill=gold)
    draw.ellipse((56, 52, 93, 89), fill="#243448")
    draw.line((52, 86, 97, 57), fill=gold, width=6)
    draw.line((51, 90, 99, 60), fill="#243448", width=4)
    draw.text((131, 32), "Planetary Demolition Corp.", font=title, fill=cream)
    draw.text((134, 88), "행성철거공사", font=korean, fill=soft)
    draw.text((1758, 58), "MODEL SHEET", font=label, fill=gold, anchor="ra")
    draw.text((1758, 93), "EQUIPMENT  06   /   FAUNA  06", font=mono, fill=soft, anchor="ra")
    draw.line((40, 140, 1760, 140), fill="#485b6d", width=2)
    for i, name in enumerate(NAMES):
        x = 40 + (i % 4) * 433
        y = 162 + (i // 4) * 423
        with Image.open(Path(directory) / (name + ".png")) as tile:
            tile = tile.convert("RGB").resize((421, 342), Image.Resampling.LANCZOS)
        mask = Image.new("L", tile.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, 420, 341), radius=15, fill=255)
        sheet.paste(tile, (x, y), mask)
        draw.text((x + 4, y + 355), name.replace("_", " ").title(), font=label, fill=cream)
        draw.text((x + 416, y + 359), f"{i + 1:02}", font=mono,
                  fill=gold if i < 6 else "#8edbc5", anchor="ra")
        draw.line((x + 3, y + 400, x + 418, y + 400), fill="#394b5c")
    sheet.save(SHEET)
    with Image.open(SHEET) as check:
        assert check.size == (1800, 1440)
        check.verify()


if __name__ == "__main__" and "--layout" in sys.argv:
    contact_sheet(sys.argv[-1])
    sys.exit(0)


import bpy
from mathutils import Euler, Vector

# Hex values are paint swatches in sRGB. Principled expects linear RGB.
PAINT = {
    "ink": "172439", "navy": "32435A", "steel": "66859A", "mist": "A3C6CE",
    "black": "121925", "cream": "FFF2D2", "white": "F2FFFB", "gold": "F5B700",
    "butter": "FFE48A", "brass": "BB773A", "leather": "875238", "copper": "CD8156",
    "aqua": "52E4F1", "frost": "B5FFFF", "lagoon": "237EAA", "ice": "81C9F8",
    "mint": "79D7C0", "teal": "38A995", "blush": "F79D95", "ivory": "DFE4D6",
    "red": "DF494B", "coral": "FF826B", "wine": "893946", "orange": "EE914E",
    "umber": "834D3A", "ochre": "BD7547", "amber": "FFCB57", "lime": "BDE982",
    "leaf": "73BA8A", "pale": "E9F7AF", "rose": "D951A0", "pink": "FF91C5",
    "plum": "803E74", "violet": "A29AE8", "lilac": "D4C4FF", "ocean": "4A659F",
    "spark": "FF7050", "studio": "52677D", "plinth": "758997", "trim": "394D62",
}
MATERIALS = {}


def linear(n):
    n = int(n, 16) / 255
    return n / 12.92 if n <= 0.04045 else ((n + 0.055) / 1.055) ** 2.4


def material(key):
    if key in MATERIALS:
        return MATERIALS[key]
    value = PAINT[key]
    color = tuple(linear(value[i:i+2]) for i in (0, 2, 4)) + (1,)
    mat = bpy.data.materials.new(key.title())
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = 0.52
    bsdf.inputs["Metallic"].default_value = 0.25 if key in ("brass", "steel", "copper") else 0
    if key in ("aqua", "frost", "amber", "spark"):
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = 0.35
    MATERIALS[key] = mat
    return mat


class Toy:
    """A single flat-shaded mesh with indexed solid-color material regions."""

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
        for j in range(len(rings)-1):
            a = start + j*n
            for k in range(n):
                t = (k+1) % n
                faces.append((a+k, a+t, a+n+t, a+n+k))
        faces.append(tuple(start+(len(rings)-1)*n+k for k in range(n)))
        self.faces.extend(faces)
        if color not in self.palette:
            self.palette.append(color)
        self.colors.extend([self.palette.index(color)] * len(faces))

    def block(self, x, y, z, w, d, h, color, cut=0.08, rot=(0, 0, 0), bevel=0.013):
        # Octagonal corner cuts and a narrow top and bottom bevel are baked in.
        a, b, c = w/2, d/2, h/2
        cut = min(cut * min(w, d), min(a, b)*0.88)
        bevel = min(bevel, c*0.35, a*0.18, b*0.18)
        def ring(inset, level):
            u, v = a-inset, b-inset
            q = max(0.001, cut*(1-inset/min(a,b)))
            return [(px, py, level) for px, py in
                    [(-u+q,-v),(u-q,-v),(u,-v+q),(u,v-q),(u-q,v),(-u+q,v),(-u,v-q),(-u,-v+q)]]
        rings = [ring(bevel,-c),ring(0,-c+bevel),ring(0,c-bevel),ring(bevel,c)] if bevel else [ring(0,-c),ring(0,c)]
        self.solid((x,y,z), rings, color, rot)

    def gem(self, x, y, z, w, d, h, color, rot=(0,0,0)):
        def ring(scale, level):
            return [(px*w*scale, py*d*scale, h*level) for px,py in
                    [(0,-0.5),(0.5,0),(0,0.5),(-0.5,0)]]
        self.solid((x,y,z), [ring(0.18,-0.5),ring(1,-0.06),ring(0.8,0.12),ring(0.09,0.5)], color, rot)

    def rod(self, p, q, w, d, color):
        a, b = Vector(p), Vector(q)
        v = b-a
        euler = v.to_track_quat('Z','Y').to_euler()
        self.block(*((a+b)/2), w, d, v.length, color, rot=tuple(math.degrees(r) for r in euler))

    def finish(self, name, length=None):
        low = [min(p[k] for p in self.vertices) for k in range(3)]
        hi = [max(p[k] for p in self.vertices) for k in range(3)]
        mid = [(a+b)/2 for a,b in zip(low,hi)]
        if name not in ("dyson_cooler","demolition_barge"):
            mid[2] = low[2]
        axis = 0 if name in ("dyson_cooler","demolition_barge") else 2
        scale = length/(hi[axis]-low[axis]) if length else 1
        points = [tuple((p[k]-mid[k])*scale for k in range(3)) for p in self.vertices]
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
    t.block(x,y,z,w,0.045,h,"ink",0.23,bevel=0.004)
    t.block(x-w*0.17,y-0.026,z+h*0.22,w*0.30,0.014,h*0.24,"white",bevel=0)


def robot(t):
    b=t.block
    for s in (-1,1):
        b(s*.205,.02,.19,.21,.25,.26,"steel")
        b(s*.205,-.055,.10,.32,.46,.19,"ink",.16)
        b(s*.205,-.239,.13,.23,.07,.075,"brass")
    b(0,.015,.52,.66,.43,.5,"navy",.14)
    b(0,-.216,.53,.45,.047,.23,"steel")
    b(-.065,-.246,.55,.17,.026,.085,"gold")
    b(.108,-.247,.54,.062,.026,.062,"aqua")
    b(0,-.01,.795,.33,.30,.14,"brass")
    b(0,-.03,.997,.81,.58,.43,"steel",.14)
    b(0,-.322,1.003,.67,.065,.24,"ink",.17)
    for s in (-1,1):
        b(s*.157,-.361,1.007,.133,.024,.115,"aqua",.16)
        b(s*.415,-.004,1.016,.09,.23,.20,"brass")
        b(s*.434,.004,.663,.22,.29,.23,"gold",.20)
        b(s*.47,-.047,.50,.16,.20,.23,"steel",rot=(0,-s*10,0))
        b(s*.49,-.09,.39,.19,.22,.17,"ink")
    b(0,-.045,1.225,.97,.75,.095,"gold",.17)
    b(0,0,1.315,.76,.57,.20,"gold",.22)
    b(0,.005,1.409,.20,.51,.058,"butter")
    b(0,-.32,1.27,.17,.06,.125,"brass")
    b(0,-.356,1.28,.096,.024,.077,"butter")
    t.rod((.48,-.14,.20),(.75,-.14,.88),.082,.082,"leather")
    t.rod((.56,-.14,.88),(.82,-.14,.79),.095,.10,"steel")
    t.rod((.82,-.14,.79),(.94,-.14,.66),.072,.079,"mist")
    t.rod((.55,-.14,.88),(.45,-.14,.86),.08,.076,"mist")


def bomb(t):
    b=t.block
    for z,w,d,h,col in [(.10,.66,.63,.20,"ink"),(.27,.93,.88,.24,"navy"),
                          (.47,1.08,1.01,.25,"ink"),(.55,1.10,1.03,.115,"gold"),
                          (.72,.99,.94,.23,"navy"),(.86,.73,.70,.13,"navy")]:
        b(0,0,z,w,d,h,col,.28)
    for x in (-.21,0,.21):
        b(x,-.519,.55,.062,.014,.093,"ink",rot=(0,-24,0),bevel=0)
    b(-.18,-.45,.745,.13,.028,.045,"steel")
    b(0,0,.95,.40,.38,.13,"brass",.25)
    b(0,0,1.016,.26,.24,.065,"butter",.24)
    t.rod((0,0,1.03),(.07,0,1.18),.07,.07,"leather")
    t.rod((.07,0,1.18),(.24,0,1.24),.07,.07,"copper")
    t.gem(.26,0,1.25,.19,.16,.21,"spark",rot=(0,-22,0))
    b(.274,-.055,1.27,.058,.045,.08,"amber")


def cryo_bomb(t):
    b=t.block
    b(0,0,.13,.68,.64,.24,"lagoon",.25)
    b(0,0,.52,.74,.70,.73,"ice",.27)
    for z,col,w,h in [(.22,"white",.82,.115),(.68,"frost",.82,.09),(.84,"white",.80,.14),(.95,"lagoon",.52,.12)]:
        b(0,0,z,w,w*.94,h,col,.26)
    for s in (-1,1):
        b(s*.248,-.29,.46,.081,.09,.36,"cream")
        t.gem(s*.435,-.012,.56,.21,.21,.65,"aqua",rot=(0,s*25,0))
    b(0,-.361,.46,.30,.052,.29,"lagoon",.20)
    for a in (0,60,-60):
        b(0,-.396,.46,.036,.018,.204,"frost",rot=(0,a,0),bevel=0)
    t.gem(0,0,1.08,.26,.24,.33,"aqua")

def tower(t):
    b=t.block
    for a in (30,150,270):
        x,y=math.cos(math.radians(a)), math.sin(math.radians(a))
        b(.44*x,.44*y,.085,.29,.29,.17,"navy",.22)
        t.rod((.44*x,.44*y,.12),(.21*x,.21*y,.43),.16,.16,"steel")
    b(0,0,.41,.67,.60,.17,"navy",.22)
    b(0,0,.72,.32,.29,.57,"ink")
    for a in (0,120,240):
        x,y=.215*math.sin(math.radians(a)),-.215*math.cos(math.radians(a))
        b(x,y,.72,.20,.21,.53,"aqua",.26)
        for z in (.54,.91):
            b(x,y,z,.22,.23,.06,"mist",.26)
    for i in range(3):
        b(0,0,1.005+i*.082,.76-i*.08,.64-i*.065,.046,"steel" if i==1 else "navy",.21)
    b(0,0,1.24,.21,.19,.17,"brass")
    b(0,0,1.318,.54,.46,.08,"ice",.23)
    for s in (-1,1):
        b(s*.241,0,1.37,.13,.33,.095,"white",rot=(0,-s*21,0))
    t.gem(0,0,1.53,.25,.23,.31,"frost")


def station(t):
    b=t.block
    # A continuous twelve-link ring, with four bridges directed toward its center.
    for i in range(12):
        a=math.tau*i/12
        b(.82*math.cos(a),.82*math.sin(a),0,.48,.19,.16,
          "brass" if i%3 else "navy",.12,rot=(0,0,90+math.degrees(a)))
        b(.82*math.cos(a),.82*math.sin(a),.093,.35,.14,.038,
          "gold" if i%3 else "steel",rot=(0,0,90+math.degrees(a)))
    for i in range(4):
        a=math.pi*i/2
        c,s=math.cos(a),math.sin(a)
        b(.62*c,.62*s,.01,.37,.19,.18,"navy",rot=(0,0,i*90))
        b(.44*c,.44*s,.01,.19,.155,.13,"aqua",rot=(0,0,i*90))
        b(.342*c,.342*s,.01,.08,.09,.08,"frost",rot=(0,0,i*90))
        # Inclined, segmented solar radiator panels on the diagonal outriggers.
        q=a+math.pi/4
        c,s=math.cos(q),math.sin(q)
        b(.98*c,.98*s,0,.51,.35,.085,"steel",rot=(0,0,math.degrees(q)))
        for k in (-1,0,1):
            r=.99+k*.145
            b(r*c,r*s,.059,.12,.32,.05,"ice" if k!=0 else "frost",rot=(0,0,math.degrees(q)))


def barge(t):
    b=t.block
    b(-.03,0,-.04,2.50,.90,.42,"navy",.23)
    b(-.06,0,.13,2.49,.99,.18,"gold",.17)
    b(.06,0,.235,2.04,.73,.105,"brass")
    for s in (-1,1):
        b(.40,s*.53,-.04,1.28,.28,.31,"steel",.18)
        b(.50,s*.54,-.018,.81,.32,.26,"gold",.15)
        b(1.04,s*.54,-.025,.25,.31,.28,"ink")
        b(1.175,s*.54,-.025,.038,.22,.17,"aqua")
        for i in range(3):
            b(.24+i*.125,s*.707,-.024,.052,.016,.13,"navy",rot=(0,-23,0),bevel=0)
        b(-.88,s*.39,-.12,.57,.20,.15,"brass")
    b(-1.22,0,-.12,.27,1.16,.45,"gold",.12,rot=(0,-9,0))
    b(-1.35,0,-.302,.11,1.20,.095,"steel")
    for y in (-.39,-.17,.05,.27):
        b(-1.355,y,-.12,.045,.108,.225,"ink",rot=(-22,0,0))
    b(-.46,0,.42,.85,.74,.34,"gold",.11)
    b(-.48,0,.61,.75,.68,.17,"ink",.12)
    for s in (-1,1):
        for x in (-.66,-.44,-.22):
            b(x,s*.348,.61,.165,.029,.108,"aqua")
    for y in (-.16,.16):
        b(-.864,y,.61,.032,.25,.105,"frost")
    b(-.47,0,.729,.89,.82,.085,"butter")
    b(-.25,.13,.80,.14,.14,.082,"brass")
    b(-.25,.13,.87,.082,.083,.08,"spark")
    b(.59,.06,.34,.49,.52,.16,"navy",.18)
    b(.62,.06,.51,.27,.28,.30,"gold")
    t.rod((.61,.06,.54),(.97,.06,.91),.135,.16,"brass")
    t.rod((.96,.06,.91),(1.27,.06,.86),.125,.15,"gold")
    t.rod((1.26,.06,.87),(1.26,.06,.68),.047,.052,"ink")
    b(1.26,.06,.655,.17,.13,.09,"steel")
    for s in (-1,1):
        b(1.26+s*.069,.06,.60,.042,.09,.095,"navy",rot=(0,-s*17,0))


def citizen(t):
    b=t.block
    for s in (-1,1):
        b(s*.16,.005,.16,.18,.21,.26,"navy")
        b(s*.16,-.047,.064,.22,.31,.12,"leather",.18)
    b(0,.015,.46,.50,.34,.48,"cream",.12)
    b(0,-.166,.51,.145,.038,.26,"white")
    b(0,-.194,.50,.068,.027,.19,"gold")
    for s in (-1,1):
        b(s*.102,-.180,.595,.115,.033,.145,"ivory",rot=(0,-s*31,0))
        b(s*.296,.00,.485,.14,.20,.30,"cream",rot=(0,-s*9,0))
        b(s*.315,-.014,.337,.122,.16,.12,"teal")
    b(0,-.025,.946,.88,.59,.50,"mint",.19)
    b(0,-.016,1.195,.73,.48,.075,"mint",.20)
    for s in (-1,1):
        b(s*.445,-.022,.94,.132,.21,.16,"teal",rot=(0,-s*14,0))
        eye(t,s*.202,-.33,.988,.172,.187)
        b(s*.286,-.31,.882,.106,.023,.047,"blush")
    b(0,-.33,.865,.098,.021,.028,"teal")
    t.rod((-.12,.02,1.22),(-.19,.04,1.36),.055,.059,"teal")
    b(-.195,.04,1.39,.138,.123,.11,"gold",.22)
    b(.34,-.048,.278,.13,.095,.093,"brass")
    b(.34,-.052,.165,.30,.17,.21,"leather")
    b(.34,-.145,.199,.28,.031,.075,"copper")
    b(.34,-.164,.178,.052,.02,.051,"butter")


def entropy(t):
    b=t.block
    # Spirals broaden around the heart, then taper into the hovering tail.
    for i in range(11):
        a=.55+i*.85
        rad=.12+.027*i
        q=.09+.009*i
        b(rad*math.cos(a),rad*math.sin(a),.075+i*.093,q,q,q*1.13,
          ["ice","lilac","violet"][i%3],.14,rot=(7,i*13,i*17))
    b(0,.015,.78,.58,.45,.48,"ocean",.24)
    b(0,-.144,.80,.46,.21,.31,"navy",.24)
    for s in (-1,1):
        b(s*.12,-.258,.82,.090,.023,.095,"frost",.22)
        t.gem(s*.325,.018,.86,.18,.20,.40,"violet",rot=(0,s*35,0))
    b(0,-.259,.721,.044,.013,.033,"ice")
    t.gem(-.12,0,1.10,.29,.22,.46,"lilac",rot=(0,-18,0))
    t.gem(.115,.021,1.12,.24,.19,.39,"ice",rot=(0,19,0))
    t.gem(.365,-.015,1.223,.10,.10,.16,"frost",rot=(0,24,0))
    t.gem(-.39,.02,.49,.14,.15,.20,"ice",rot=(0,-29,0))


def predator(t):
    b=t.block
    b(0,.17,.53,.62,.71,.54,"red",.19)
    b(0,.49,.50,.40,.49,.26,"red",rot=(16,0,0))
    b(0,.79,.565,.25,.29,.18,"coral",rot=(18,0,0))
    for s in (-1,1):
        b(s*.25,.16,.34,.26,.35,.40,"wine",.20)
        b(s*.25,.05,.145,.20,.26,.23,"coral")
        b(s*.25,-.015,.08,.26,.38,.145,"red",.18)
        for dx in (-.06,.06):
            b(s*.25+dx,-.202,.06,.074,.11,.063,"cream")
        b(s*.35,-.091,.53,.14,.28,.145,"coral",rot=(17,0,0))
    b(0,-.13,.88,.72,.69,.44,"red",.18)
    b(0,-.37,.851,.64,.47,.23,"coral",.20)
    b(0,-.37,.71,.58,.44,.105,"wine",.15)
    b(0,-.35,.64,.61,.45,.092,"coral",.17)
    for x in (-.19,0,.19):
        b(x,-.566,.735,.075,.066,.086,"cream")
    for s in (-1,1):
        b(s*.284,-.414,.96,.15,.14,.17,"butter",.17)
        b(s*.282,-.49,.953,.059,.025,.092,"ink")
        b(s*.28,-.468,1.042,.162,.085,.045,"wine",rot=(0,-s*15,0))
        b(s*.146,-.613,.90,.070,.020,.04,"wine")
    for i in range(4):
        t.gem(0,-.12+i*.19,1.165-i*.083,.17,.20,.26-i*.025,"orange",rot=(-23,0,0))

def lithovore(t):
    b=t.block
    for s in (-1,1):
        for y in (-.13,.21):
            b(s*.41,y,.18,.25,.20,.19,"umber",rot=(0,-s*16,0))
            b(s*.46,y-.03,.089,.23,.24,.13,"ochre")
    b(0,0,.45,.88,.75,.43,"ochre",.23)
    b(0,.08,.69,.82,.68,.20,"orange",.23)
    b(0,.08,.82,.50,.44,.11,"amber",.22)
    for s in (-1,1):
        b(s*.308,.10,.733,.18,.40,.15,"copper",rot=(0,s*22,0))
    b(0,-.343,.56,.66,.20,.22,"umber",.21)
    for s in (-1,1):
        b(s*.171,-.449,.57,.197,.045,.136,"amber",.25)
        b(s*.147,-.475,.58,.051,.013,.054,"butter")
        b(s*.46,-.22,.35,.22,.27,.18,"leather")
        b(s*.57,-.34,.39,.29,.31,.25,"orange",.22,rot=(0,s*12,0))
        for k in (-1,1):
            t.gem(s*.57+k*.073,-.50,.474,.134,.16,.22,"frost" if k==s else "mist",rot=(22,-k*14,0))
    b(0,-.412,.38,.22,.07,.09,"leather")
    for s in (-1,1):
        b(s*.059,-.454,.367,.087,.042,.084,"cream")


def breeder(t):
    b=t.block
    b(0,.022,.16,.73,.66,.26,"leaf",.24)
    b(0,.01,.425,.90,.75,.45,"mint",.27)
    b(-.024,.008,.68,.79,.64,.24,"lime",.26)
    b(-.04,.024,.819,.53,.45,.095,"pale",.3)
    # Lemon-lime crown folds and two budding offspring at different stages.
    for x,y,z,w in [(-.48,-.042,.32,.34),(.438,-.074,.52,.39),(.30,.157,.78,.18)]:
        b(x,y,z,w,w*.85,w*.80,"leaf",.27)
        b(x,y,z+w*.19,w*.92,w*.80,w*.52,"lime",.25)
        if w>.2:
            for s in (-1,1):
                b(x+s*w*.205,y-w*.435,z+.008,w*.115,.022,w*.15,"ink",.20)
    for s in (-1,1):
        eye(t,s*.177,-.373,.458,.128,.145)
        b(s*.258,-.349,.355,.095,.037,.044,"blush")
    b(0,-.378,.366,.122,.028,.044,"teal")
    b(-.198,-.285,.688,.112,.060,.062,"pale")
    b(-.098,-.31,.73,.047,.046,.041,"cream")
    for s in (-1,1):
        b(s*.235,-.19,.084,.21,.27,.125,"mint",.25)


def boomer(t):
    b=t.block
    for s in (-1,1):
        b(s*.19,-.041,.09,.20,.25,.14,"plum",.22)
    b(0,0,.234,.71,.66,.25,"plum",.27)
    b(0,0,.506,.93,.85,.44,"rose",.27)
    b(0,0,.771,.80,.73,.22,"pink",.25)
    b(0,.008,.884,.54,.49,.10,"rose",.26)
    for s in (-1,1):
        b(s*.54,.042,.48,.23,.23,.17,"plum",rot=(0,-s*20,0))
        b(s*.63,.042,.52,.115,.21,.12,"pink",rot=(0,-s*20,0))
        t.gem(s*.34,.01,.901,.13,.14,.24,"amber",rot=(0,s*32,0))
        b(s*.138,-.433,.565,.123,.044,.142,"cream",.23)
        b(s*.132,-.46,.565,.048,.017,.072,"ink")
        b(s*.15,-.406,.678,.093,.042,.034,"plum",rot=(0,-s*15,0))
        for x,y,z,w in [(s*.284,-.366,.427,.102),(s*.373,-.265,.601,.089),
                          (s*.466,-.075,.498,.09),(s*.386,.230,.66,.086)]:
            b(x,y,z,w,.088,w,"amber",.25,rot=(0,35,0))
    b(0,-.432,.422,.087,.036,.096,"plum",.28)
    b(0,-.455,.419,.040,.016,.050,"ink",.25)
    t.gem(-.05,.025,.990,.16,.16,.23,"amber",rot=(0,-12,0))
    t.gem(.124,.204,.935,.10,.12,.16,"pink",rot=(-17,12,0))


BUILDERS = (robot,bomb,cryo_bomb,tower,station,barge,citizen,entropy,predator,lithovore,breeder,boomer)
SIZES = (1.35,1.04,1.10,1.58,2.30,2.80,1.36,1.29,1.24,1.01,1.03,1.11)


def validate(path, obj):
    data = path.read_bytes()
    magic, version, byte_length = struct.unpack_from("<4sII", data)
    assert magic == b"glTF" and version == 2 and byte_length == len(data)
    assert 0 < len(data) < 50000, (path.name,len(data))
    length, tag = struct.unpack_from("<I4s",data,12)
    assert tag == b"JSON"
    gltf = json.loads(data[20:20+length])
    payload_size, tag = struct.unpack_from("<I4s",data,20+length)
    start = 28+length
    assert tag == b"BIN\x00" and start+payload_size == len(data)
    assert len(gltf["meshes"]) == len(gltf["nodes"]) == 1
    points = []
    def unpack(accessor_id, code, count):
        acc = gltf["accessors"][accessor_id]
        view = gltf["bufferViews"][acc["bufferView"]]
        offset = start+view.get("byteOffset",0)+acc.get("byteOffset",0)
        stride = view.get("byteStride",struct.calcsize("<"+code*count))
        return [struct.unpack_from("<"+code*count,data,offset+i*stride) for i in range(acc["count"])]
    for primitive in gltf["meshes"][0]["primitives"]:
        pos_id = primitive["attributes"]["POSITION"]
        assert gltf["accessors"][pos_id]["componentType"] == 5126
        pos = unpack(pos_id,"f",3)
        points.extend(pos)
        idx_id = primitive["indices"]
        index_type = gltf["accessors"][idx_id]["componentType"]
        indices = unpack(idx_id,{5121:"B",5123:"H",5125:"I"}[index_type],1)
        assert len(indices)%3 == 0 and max(i[0] for i in indices) < len(pos)
    assert all(math.isfinite(n) for p in points for n in p)
    bounds = [(min(p[k] for p in points),max(p[k] for p in points)) for k in range(3)]
    for k in (0,2):
        assert abs(sum(bounds[k])) < 1e-5
    floating = obj.name in ("dyson_cooler","demolition_barge")
    assert abs(sum(bounds[1]) if floating else bounds[1][0]) < 1e-5
    axis = 0 if floating else 1
    assert abs(bounds[axis][1]-bounds[axis][0]-SIZES[NAMES.index(obj.name)]) < 1e-5
    print(f"VERIFIED {path.name:24} {len(data):6} bytes, {len(points):4} vertices", flush=True)


def aim(obj, target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()


def studio():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 510
    scene.render.resolution_y = 414
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value=(.48,.58,.78,1)
    bg.inputs[1].default_value=.45
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.115))
    bpy.context.object.data.materials.append(material("studio"))
    # Shared two-piece display plinth. The models themselves contain no display geometry.
    for z,r,h,col in [(-.088,1.14,.053,"trim"),(-.036,1.17,.072,"plinth")]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=r,depth=h,location=(0,0,z))
        obj=bpy.context.object
        obj.data.materials.append(material(col))
        bevel=obj.modifiers.new("Soft plinth edge","BEVEL")
        bevel.width=.016
        bevel.segments=2
    for pos, energy, size, color in [
        ((-3.6,-4.5,5.8),550,4.0,(1,.82,.62)),
        ((3,-3,3.4),230,4,(.76,.85,1)),
        ((1.9,2.9,4.2),650,3,(.61,.84,1)),
    ]:
        bpy.ops.object.light_add(type="AREA",location=pos)
        lamp=bpy.context.object
        lamp.data.energy=energy
        lamp.data.shape="DISK"
        lamp.data.size=size
        lamp.data.color=color
        aim(lamp,(0,0,.48))
    bpy.ops.object.camera_add()
    camera=bpy.context.object
    scene.camera=camera
    camera.data.type="ORTHO"
    return scene,camera


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.world = bpy.data.worlds.new("Model studio")
    MODELS.mkdir(exist_ok=True,parents=True)
    toys=[]
    for name, build, size in zip(NAMES,BUILDERS,SIZES):
        toy=Toy()
        build(toy)
        obj=toy.finish(name,size)
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active=obj
        obj.select_set(True)
        path=MODELS/(name+".glb")
        result=bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",
            use_selection=True,export_yup=True,export_normals=False,export_texcoords=False,
            export_animations=False,export_cameras=False,export_lights=False)
        assert result == {"FINISHED"}
        validate(path,obj)
        obj.hide_render=True
        toys.append(obj)
    scene,camera=studio()
    with tempfile.TemporaryDirectory(prefix="pdc_contact_") as tmp:
        for obj in toys:
            name=obj.name
            floating=name in ("dyson_cooler","demolition_barge")
            # Normalize for photography only, after export. Preserve relative game units in GLB.
            extent=max(obj.dimensions.x,obj.dimensions.y)
            factor=min(1.87/extent,1.43/obj.dimensions.z)
            obj.scale=(factor,)*3
            bpy.context.view_layer.update()
            obj.location.z=(obj.dimensions.z/2+.16) if floating else 0
            height=obj.dimensions.z
            target=(0,0,max(.40,(obj.location.z if floating else height/2)-.13))
            direction=(-3.0,-6.3,2.65) if name=="demolition_barge" else (2.70,-7.2,2.85)
            if name=="alien_predator":
                direction=(5.9,-6.0,2.85)
            if name=="dyson_cooler":
                direction=(2.5,-5,5.0)
                target=(0,0,.12)
            camera.location=Vector(target)+Vector(direction)
            aim(camera,target)
            camera.data.ortho_scale=2.79
            obj.hide_render=False
            scene.render.filepath=str(Path(tmp)/(name+".png"))
            assert bpy.ops.render.render(write_still=True) == {"FINISHED"}
            obj.hide_render=True
        try:
            import PIL
        except ImportError:
            python=shutil.which("python")
            if not python:
                raise RuntimeError("Install Pillow in Blender or a system Python on PATH.")
            subprocess.run([python,str(Path(__file__).resolve()),"--layout",tmp],check=True)
        else:
            contact_sheet(tmp)
    print(f"VERIFIED {SHEET} ({SHEET.stat().st_size} bytes)",flush=True)


if __name__ == "__main__":
    main()
