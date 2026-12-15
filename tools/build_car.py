"""
Apex Dusk hero car, built from code in Blender (works in 3.x to 5.x).

Run headless:   blender -b -P build_car.py -- out.glb
Run in the Blender MCP: exec(open('build_car.py').read())

Conventions (match the game):
  Blender Z-up, car FRONT points to -Y.  glTF export converts to Y-up, FRONT = +Z.
  Origin is on the ground, centred between the wheels.
  Wheel axle = X axis. Left wheels (FL, RL) are +X.
All sizes are metres. Edit the PARAMS block to change the car.
"""
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

# ----------------------------- PARAMS ------------------------------------
P = dict(
    length=4.4, wheel_r=0.38, wheel_w=0.28,
    front_axle=1.38, rear_axle=1.35, half_track=0.92,
    paint=(0.92, 0.17, 0.07), paint_name="paint",
)
L = P["length"]; Y0 = -L / 2; Y1 = L / 2

# ----------------------------- helpers -----------------------------------
def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def lin(tab, u):
    if u <= tab[0][0]: return tab[0][1]
    for (a, va), (b, vb) in zip(tab, tab[1:]):
        if u <= b:
            t = (u - a) / (b - a); t = t * t * (3 - 2 * t)  # smoothstep
            return va + (vb - va) * t
    return tab[-1][1]

def smooth_tab(tab, n=80, k=3):
    xs = [i / (n - 1) for i in range(n)]
    ys = [lin(tab, x) for x in xs]
    for _ in range(k):
        ys = [ys[0]] + [(ys[i - 1] + 2 * ys[i] + ys[i + 1]) / 4 for i in range(1, n - 1)] + [ys[-1]]
    return lambda u: ys[min(n - 1, max(0, round(u * (n - 1))))] if False else _pl(xs, ys, u)

def _pl(xs, ys, u):
    u = min(1, max(0, u)); f = u * (len(xs) - 1); i = min(int(f), len(xs) - 2); t = f - i
    return ys[i] * (1 - t) + ys[i + 1] * t

def mat(name, color, metal=0.0, rough=0.5, emit=None, coat=0.0, alpha=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if coat:
        for k in ("Coat Weight", "Clearcoat"):
            if k in b.inputs: b.inputs[k].default_value = coat; break
    if emit:
        b.inputs["Emission Color"].default_value = (*emit[0], 1)
        b.inputs["Emission Strength"].default_value = emit[1]
    return m

M = {}
def make_materials():
    M["paint"] = mat("paint", P["paint"], 0.55, 0.28, coat=1.0)
    M["roof"] = mat("roof_carbon", (0.02, 0.02, 0.025), 0.6, 0.3, coat=0.8)
    M["glass"] = mat("glass", (0.02, 0.03, 0.045), 0.9, 0.06)
    M["trim"] = mat("trim_black", (0.015, 0.015, 0.018), 0.2, 0.55)
    M["rubber"] = mat("tire_rubber", (0.012, 0.012, 0.014), 0.0, 0.85)
    M["rim"] = mat("rim_alloy", (0.62, 0.64, 0.68), 1.0, 0.22)
    M["rimdark"] = mat("rim_dark", (0.05, 0.05, 0.06), 0.9, 0.35)
    M["disc"] = mat("brake_disc", (0.35, 0.35, 0.37), 1.0, 0.4)
    M["caliper"] = mat("brake_caliper", (0.9, 0.7, 0.05), 0.3, 0.4)
    M["head"] = mat("headlight", (1, 0.95, 0.8), 0.0, 0.1, emit=((1, 0.9, 0.6), 2.0))
    M["tail"] = mat("taillight", (1, 0.05, 0.03), 0.0, 0.2, emit=((1, 0.05, 0.03), 1.3))
    M["boost"] = mat("boost_glow", (0.22, 0.74, 0.97), 0.0, 0.2, emit=((0.22, 0.74, 0.97), 0.25))

def new_obj(name, bm, mats, parent=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    if parent: ob.parent = parent
    return ob

def smooth(ob, angle=40):
    for p in ob.data.polygons: p.use_smooth = True
    if hasattr(ob.data, "use_auto_smooth"): ob.data.use_auto_smooth = True
    try:
        ob.modifiers.new("smooth", 'WEIGHTED_NORMAL') if False else None
    except Exception: pass

def assign(bm, fn):
    for f in bm.faces: f.material_index = fn(f)

def superellipse(cx, zc, w, h, n, npts, n_bot=None):
    pts = []
    for i in range(npts):
        a = 2 * math.pi * i / npts
        c, s = math.cos(a), math.sin(a)
        nn = n if s >= 0 or n_bot is None else n_bot
        pts.append((cx + w * math.copysign(abs(c) ** (2 / nn), c), zc + h * math.copysign(abs(s) ** (2 / nn), s)))
    return pts

def loft(rings, cap=True):
    """rings: list of (y, [(x,z),...]) all with same point count. Returns bmesh."""
    bm = bmesh.new(); vr = []
    for y, pts in rings: vr.append([bm.verts.new((x, y, z)) for x, z in pts])
    n = len(vr[0])
    for a, b in zip(vr, vr[1:]):
        for i in range(n):
            try: bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
            except ValueError: pass
    if cap:
        for r in (vr[0], vr[-1]):
            try: bm.faces.new(r)
            except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def box(bm, c, s, rot=0.0):
    r = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=s, verts=r["verts"])
    if rot: bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(rot, 3, 'X'), verts=r["verts"])
    bmesh.ops.translate(bm, vec=c, verts=r["verts"])
    return r["verts"]

def lathe(profile, seg=40, mirror=False):
    """profile: [(x_along_axle, radius)] revolved about the X axis."""
    bm = bmesh.new(); rows = []
    for x, r in profile:
        rows.append([bm.verts.new((x, r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg))) for i in range(seg)])
    for a, b in zip(rows, rows[1:]):
        for i in range(seg):
            try: bm.faces.new((a[i], b[i], b[(i + 1) % seg], a[(i + 1) % seg]))
            except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

# ----------------------------- body --------------------------------------
# u runs 0 (nose) .. 1 (tail)
ZT = smooth_tab([(0, .46), (.05, .56), (.12, .70), (.20, .86), (.40, .88), (.62, .89), (.82, .90), (.94, .88), (1, .80)])
ZB = smooth_tab([(0, .28), (.05, .24), (.12, .22), (.5, .22), (.9, .23), (1, .28)])
HW = smooth_tab([(0, .80), (.04, .90), (.10, .98), (.19, 1.02), (.45, 1.0), (.70, 1.0), (.86, .99), (1, .93)])
NN = lambda u: 4.6 + 1.6 * min(1, u / .2)

def build_body():
    rings = []
    N = 72
    st = 96
    for i in range(st):
        u = i / (st - 1)
        w, zt, zb = HW(u), ZT(u), ZB(u)
        s = 1.0
        # round the nose; rear stays a flat Kamm tail
        if u < 0.04: s = 0.72 + 0.28 * math.sqrt(max(0, 1 - ((0.04 - u) / 0.04) ** 2))
        if u > 0.985: s = 1 - 0.1 * (u - 0.985) / 0.015
        zc = (zt + zb) / 2; h = (zt - zb) / 2 * (s ** 0.5)
        rings.append((Y0 + u * L, superellipse(0, zc, w * s, h, NN(u), N, 4.2)))
    return loft(rings)

def build_cabin():
    N = 40; rings = []; u0, u1 = 0.35, 0.77; st = 44
    roof = lambda t: lin([(0, 0.0), (.10, .20), (.30, .30), (.5, .31), (.7, .30), (.88, .20), (1, 0.0)], t)
    for i in range(st):
        t = i / (st - 1); u = u0 + t * (u1 - u0)
        base = 0.84
        top = base + 0.05 + max(0.0, roof(t)) * 1.0 + 0.0
        top = base + 0.02 + 0.40 * lin([(0, 0), (.12, .55), (.30, 1.0), (.55, 1.0), (.72, .93), (.88, .5), (1, 0)], t)
        wi = 0.86 - 0.05 * (1 - abs(2 * t - 1))
        wid = wi * (0.78 + 0.22 * (1 - lin([(0, 1), (.2, 0), (.8, 0), (1, 1)], t)))
        rings.append((Y0 + u * L, superellipse(0, (top + base - 0.1) / 2, wid, (top - base + 0.1) / 2, 4.2, N, 3.2)))
    bm = loft(rings)
    def mi(f):
        n = f.normal
        return 1 if n.z > 0.62 else 0  # roof carbon vs glass
    assign(bm, mi)
    return bm

body_bm = None

def cut_arches(body):
    cutters = []
    for sx in (1, -1):
        for y in (-P["front_axle"], P["rear_axle"]):
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, segments=36, radius1=0.415, radius2=0.415, depth=0.56)
            bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'), verts=bm.verts)
            bmesh.ops.translate(bm, vec=(sx * (P["half_track"] + 0.02), y, P["wheel_r"] + 0.005), verts=bm.verts)
            ob = new_obj("cutter", bm, []); cutters.append(ob)
    bpy.context.view_layer.objects.active = body
    for c in cutters:
        m = body.modifiers.new("cut", 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        bpy.ops.object.modifier_apply(modifier=m.name)
    for c in cutters: bpy.data.objects.remove(c)

# --------------------------- wheel ---------------------------------------
def build_wheel_parts(side):
    """returns list of (name, bmesh, material) in wheel-local space, outer face at +x*side."""
    r, w = P["wheel_r"], P["wheel_w"]; hw = w / 2
    tire = lathe([(-hw, r * .62), (-hw * .96, r * .86), (-hw * .8, r * .98), (-hw * .5, r), (hw * .5, r), (hw * .8, r * .98), (hw * .96, r * .86), (hw, r * .62),
                  (hw * .9, r * .58), (-hw * .9, r * .58), (-hw, r * .62)], 40)
    rimr = r * .66
    barrel = lathe([(-hw * .8, rimr), (hw * .85, rimr), (hw * .95, rimr * .96), (hw * .95, rimr * .70), (hw * .55, rimr * .66), (-hw * .5, rimr * .62), (-hw * .8, rimr)], 40)
    spokes = bmesh.new()
    for k in range(5):
        a = 2 * math.pi * k / 5
        # tapered spoke as a box rotated about X
        v = bmesh.ops.create_cube(spokes, size=1.0)["verts"]
        bmesh.ops.scale(spokes, vec=(0.03, rimr * .78, 0.07), verts=v)
        bmesh.ops.translate(spokes, vec=(hw * .72, rimr * .42, 0), verts=v)
        bmesh.ops.rotate(spokes, cent=(0, 0, 0), matrix=Matrix.Rotation(a, 3, 'X'), verts=v)
    cap = lathe([(hw * .70, 0.001), (hw * .78, rimr * .20), (hw * .86, rimr * .17), (hw * .9, 0.001)], 24)
    disc = lathe([(-hw * .2, rimr * .96), (hw * .05, rimr * .96), (hw * .05, rimr * .34), (-hw * .2, rimr * .34), (-hw * .2, rimr * .96)], 40)
    cal = bmesh.new()
    v = bmesh.ops.create_cube(cal, size=1.0)["verts"]
    bmesh.ops.scale(cal, vec=(0.07, rimr * .42, 0.16), verts=v)
    bmesh.ops.translate(cal, vec=(-hw * .1, rimr * .72, 0), verts=v)
    bmesh.ops.rotate(cal, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(20), 3, 'X'), verts=v)
    parts = [("tire", tire, M["rubber"]), ("rim", barrel, M["rim"]), ("spokes", spokes, M["rim"]), ("hubcap", cap, M["rimdark"]),
             ("brake_disc", disc, M["disc"]), ("caliper", cal, M["caliper"])]
    if side < 0:  # mirror so the face points to -x
        for _, bm, _m in parts: bmesh.ops.scale(bm, vec=(-1, 1, 1), verts=bm.verts); bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return parts

def build_wheels(root):
    out = {}
    for name, sx, y in (("FL", 1, -P["front_axle"]), ("FR", -1, -P["front_axle"]), ("RL", 1, P["rear_axle"]), ("RR", -1, P["rear_axle"])):
        steer = bpy.data.objects.new(f"wheel_{name}", None); bpy.context.scene.collection.objects.link(steer)
        steer.parent = root; steer.location = (sx * P["half_track"], y, P["wheel_r"])
        spin = bpy.data.objects.new(f"wheel_{name}_spin", None); bpy.context.scene.collection.objects.link(spin); spin.parent = steer
        for pn, bm, m in build_wheel_parts(sx):
            ob = new_obj(f"{pn}_{name}", bm, [m], parent=spin); smooth(ob)
        out[name] = steer
    return out

# --------------------------- details -------------------------------------
def build_details(root):
    objs = []
    wellbm = bmesh.new()
    for sx in (1, -1):
        for y in (-P["front_axle"], P["rear_axle"]):
            tmp = bmesh.new()
            bmesh.ops.create_cone(tmp, cap_ends=True, segments=28, radius1=0.40, radius2=0.40, depth=0.34)
            bmesh.ops.rotate(tmp, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'), verts=tmp.verts)
            bmesh.ops.translate(tmp, vec=(sx * (P["half_track"] - 0.22), y, P["wheel_r"]), verts=tmp.verts)
            me = bpy.data.meshes.new("t"); tmp.to_mesh(me); tmp.free(); wellbm.from_mesh(me); bpy.data.meshes.remove(me)
    objs.append(new_obj("wheel_wells", wellbm, [M["trim"]], root))

    # underbody floor so nothing is see-through
    fb = bmesh.new(); box(fb, (0, 0.0, 0.21), (1.5, 3.4, 0.05)); objs.append(new_obj("underbody", fb, [M["trim"]], root))

    # front splitter, rear diffuser, side skirts
    sb = bmesh.new()
    box(sb, (0, Y0 + 0.10, 0.24), (1.45, 0.34, 0.04))
    box(sb, (0, Y1 - 0.12, 0.25), (1.3, 0.3, 0.04))
    for sx in (1, -1): box(sb, (sx * 0.97, 0.0, 0.27), (0.05, 1.3, 0.08))
    objs.append(new_obj("aero_kit", sb, [M["trim"]], root))

    # front intake + grille
    ib = bmesh.new()
    box(ib, (0, Y0 - 0.01, 0.40), (0.95, 0.05, 0.10))
    for sx in (1, -1): box(ib, (sx * 0.66, Y0 + 0.0, 0.36), (0.26, 0.05, 0.09))
    objs.append(new_obj("intakes", ib, [M["trim"]], root))

    # headlights: slim, swept, emissive
    hb = bmesh.new()
    for sx in (1, -1):
        r = bmesh.ops.create_uvsphere(hb, u_segments=20, v_segments=10, radius=0.5)
        bmesh.ops.scale(hb, vec=(0.30, 0.32, 0.05), verts=r["verts"])
        bmesh.ops.rotate(hb, cent=(0, 0, 0), matrix=Matrix.Rotation(sx * math.radians(-10), 3, 'Z'), verts=r["verts"])
        bmesh.ops.translate(hb, vec=(sx * 0.66, Y0 + 0.40, 0.74), verts=r["verts"])
    objs.append(new_obj("headlights", hb, [M["head"]], root))

    # tail light bar + brake lights
    tb = bmesh.new()
    box(tb, (0, Y1 + 0.005, 0.70), (1.30, 0.06, 0.055))
    for sx in (1, -1): box(tb, (sx * 0.62, Y1 + 0.005, 0.62), (0.20, 0.06, 0.08))
    objs.append(new_obj("taillights", tb, [M["tail"]], root))

    # boost glow strip under the tail (the game drives this material)
    gb = bmesh.new(); box(gb, (0, Y1 + 0.01, 0.38), (0.70, 0.05, 0.05)); objs.append(new_obj("boost_glow", gb, [M["boost"]], root))

    # exhaust tips
    eb = bmesh.new()
    for sx in (1, -1):
        r = bmesh.ops.create_cone(eb, cap_ends=True, segments=16, radius1=0.065, radius2=0.065, depth=0.2)
        bmesh.ops.rotate(eb, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'), verts=r["verts"])
        bmesh.ops.translate(eb, vec=(sx * 0.42, Y1 + 0.02, 0.34), verts=r["verts"])
    objs.append(new_obj("exhaust", eb, [M["rimdark"]], root))

    # spoiler: wing + swan-neck struts
    wb = bmesh.new()
    box(wb, (0, Y1 - 0.30, 1.08), (1.70, 0.30, 0.035))
    for sx in (1, -1):
        box(wb, (sx * 0.30, Y1 - 0.32, 0.98), (0.05, 0.14, 0.22))
        box(wb, (sx * 0.86, Y1 - 0.30, 1.10), (0.035, 0.34, 0.12))  # endplates
    objs.append(new_obj("spoiler", wb, [M["roof"]], root))

    # mirrors
    mb = bmesh.new()
    for sx in (1, -1):
        r = bmesh.ops.create_uvsphere(mb, u_segments=14, v_segments=8, radius=0.5)
        bmesh.ops.scale(mb, vec=(0.22, 0.12, 0.12), verts=r["verts"])
        bmesh.ops.translate(mb, vec=(sx * 0.93, Y0 + 0.36 * L + 0.05, 0.93), verts=r["verts"])
    objs.append(new_obj("mirrors", mb, [M["paint"]], root))

    # hood vent
    vb = bmesh.new()
    for k in range(4): box(vb, (0, Y0 + 0.62 + k * 0.09, ZT(0.19) + 0.005), (0.62, 0.03, 0.015))
    objs.append(new_obj("hood_vents", vb, [M["trim"]], root))
    return objs

# ----------------------------- assemble -----------------------------------
def main(out):
    clear(); make_materials()
    root = bpy.data.objects.new("car_root", None); bpy.context.scene.collection.objects.link(root)
    body = new_obj("body", build_body(), [M["paint"]], root); smooth(body)
    cut_arches(body)
    cabin = new_obj("cabin", build_cabin(), [M["glass"], M["roof"]], root); smooth(cabin)
    for o in build_details(root): smooth(o) if o.name in ("headlights", "exhaust", "mirrors") else None
    wheels = build_wheels(root)
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            for p in ob.data.polygons: p.use_smooth = ob.name not in ("underbody", "aero_kit", "intakes", "taillights", "spoiler", "hood_vents", "boost_glow", "caliper")
    tris = sum(len(p.vertices) - 2 for ob in bpy.context.scene.objects if ob.type == 'MESH' for p in ob.data.polygons)
    print("TRIANGLES (single car, 4 wheels counted):", tris)
    if out:
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True,
                                  export_cameras=False, export_lights=False, export_extras=False)
        print("exported", out)

if __name__ == "__main__":
    argv = sys.argv; out = argv[argv.index("--") + 1] if "--" in argv else None
    main(out)
