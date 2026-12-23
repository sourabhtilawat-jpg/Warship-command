# Detailed guided-missile destroyer (original design), modelled + texture-baked in Blender, exported as a GLB for the game.
#   python3 tools/blender/destroyer.py <out.glb> [bakeRes=2048]     (pip install bpy)
# Blender axes: X starboard, Y forward, Z up, waterline Z=0, metres. glTF export turns that into the game's x / -z forward / y up.
# Materials after baking: Paint (tinted in game by the player's paint), Fixed (own colours), Glass, Rail. One shared atlas: albedo, ORM, normal.
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix
OUT = sys.argv[1]; RES = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
TMP = os.path.dirname(os.path.abspath(OUT)); R = math.radians
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
L, B, KEEL = 120.0, 14.5, -6.0
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))
def dk(y): return 6.0 + 3.2 * sm(5, 60, y) ** 1.3 - 0.3 * sm(-20, -60, y) if True else 0     # deck height (sheer)
def hb(y):                                                                                   # half beam at deck
    t = (y + 60) / 120; return 7.25 * (0.86 + 0.14 * sm(0, .28, t)) * (1 if t < .55 else max(0.0, 1 - ((t - .55) / .45) ** 2.6))
def hw(y):                                                                                   # half beam at waterline (finer bow)
    t = (y + 60) / 120; return 6.7 * (0.84 + 0.16 * sm(0, .3, t)) * (1 if t < .5 else max(0.0, 1 - ((t - .5) / .5) ** 1.75))
def keel(y): return KEEL + 4.9 * sm(-22, -60, y)

# ---------------------------------------------------------------- materials (procedural sources, baked later)
SRC = {}  # name: (linear colour, roughness, metal, tinted, bump, rust)
def M(n, c, r, m=0.0, tint=False, bump=1.0, rust=1.0): SRC[n] = (c, r, m, tint, bump, rust)
M('hull', (.93, .93, .93), .52, .1, True); M('sup', (.96, .96, .96), .5, .1, True, .6, .55); M('dark', (.035, .04, .045), .6, .3, False, .3, .2)
M('anti', (.2, .028, .02), .72, 0, False, .8, .6); M('boot', (.02, .02, .022), .6, 0, False, .8, .5); M('deck', (.085, .095, .105), .9, 0, False, .5, .35)
M('heli', (.07, .08, .09), .92, 0, False, .5, .2); M('steel', (.42, .43, .45), .35, .9, False, .2, .3); M('dome', (.75, .76, .76), .45, 0, False, .1, .15)
M('soot', (.03, .03, .03), .85, .2, False, .2, 0); M('orange', (.75, .16, .02), .6, 0, False, .1, .1); M('white', (.8, .8, .8), .6, 0, False, .1, .3)
M('panel', (.24, .26, .28), .42, .2, False, .1, .1); M('rubber', (.03, .03, .032), .8, 0, False, .1, 0); M('bronze', (.55, .33, .12), .35, .9, False, .1, 0)
M('glass', (.01, .02, .03), .08, .6); M('rail', (.5, .52, .54), .5, .3)
NAMES = list(SRC); mats = {n: bpy.data.materials.new(n) for n in NAMES}

class Obj:
    def __init__(s, name, loc=(0, 0, 0)):
        s.bm = bmesh.new(); s.name = name; s.loc = Vector(loc)
    def face(s, vs, mat):
        try: f = s.bm.faces.new(vs); f.material_index = NAMES.index(mat); return f
        except ValueError: return None
    def add(s, verts, faces, mat, mx=None):
        vs = [s.bm.verts.new(mx @ Vector(v) if mx else Vector(v)) for v in verts]
        return [s.face([vs[i] for i in f], mat if isinstance(mat, str) else mat[k]) for k, f in enumerate(faces)]
    def loft(s, poly0, poly1, z0, z1, side, top=None, bev=0.0, mx=None):      # prism between two matching footprints
        n = len(poly0); top = top or side; z1s = z1 if isinstance(z1, (list, tuple)) else [z1] * n; z0s = z0 if isinstance(z0, (list, tuple)) else [z0] * n
        V = [(p[0], p[1], z0s[i]) for i, p in enumerate(poly0)] + [(p[0], p[1], z1s[i]) for i, p in enumerate(poly1)]
        F = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n))]
        fs = [f for f in s.add(V, F, [side] * n + [top], mx) if f]
        if bev:
            es = {e for e in fs[-1].edges} | {e for f in fs[:-1] for e in f.edges if len(e.link_faces) == 2}
            bmesh.ops.bevel(s.bm, geom=list(es), offset=bev, segments=2, profile=.5, affect='EDGES', material=-1)
    def box(s, c, d, mat, rz=0, rx=0, ry=0, bev=0.0, top=None, taper=1.0):
        mx = Matrix.Translation(c) @ Matrix.Rotation(R(rz), 4, 'Z') @ Matrix.Rotation(R(rx), 4, 'X') @ Matrix.Rotation(R(ry), 4, 'Y'); a, b, h = d[0] / 2, d[1] / 2, d[2] / 2
        p = [(-a, -b), (a, -b), (a, b), (-a, b)]; q = [(x * taper, y * taper) for x, y in p]
        s.loft(p, q, -h, h, mat, top, bev, mx); s.add([(x, y, -h) for x, y in p], [(3, 2, 1, 0)], mat, mx)
    def cyl(s, a, b, r0, r1, mat, n=10, caps=True):
        a, b = Vector(a), Vector(b); q = (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4(); h = (b - a).length; mx = Matrix.Translation(a) @ q
        V = [(r0 * math.cos(2 * math.pi * i / n), r0 * math.sin(2 * math.pi * i / n), 0) for i in range(n)] + [(r1 * math.cos(2 * math.pi * i / n), r1 * math.sin(2 * math.pi * i / n), h) for i in range(n)]
        s.add(V, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + ([tuple(range(n, 2 * n)), tuple(reversed(range(n)))] if caps else []), mat, mx)
    def dome(s, c, r, mat, n=16, m=8, lo=-.35, sz=1.0):
        V, F = [], []
        for j in range(m + 1):
            a = lo * math.pi / 2 + (1 - lo) * math.pi / 2 * j / m
            for i in range(n): t = 2 * math.pi * i / n; V.append((c[0] + r * math.cos(a) * math.cos(t), c[1] + r * math.cos(a) * math.sin(t), c[2] + r * math.sin(a) * sz))
        for j in range(m):
            for i in range(n): F.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
        s.add(V, F, mat)
    def done(s):
        bmesh.ops.remove_doubles(s.bm, verts=s.bm.verts, dist=1e-4); bmesh.ops.dissolve_degenerate(s.bm, edges=s.bm.edges, dist=1e-4)
        bmesh.ops.split_edges(s.bm, edges=[e for e in s.bm.edges if len({f.material_index for f in e.link_faces}) > 1])   # own UV island per colour band: no bleeding across the waterline
        me = bpy.data.meshes.new(s.name); s.bm.to_mesh(me); s.bm.free(); o = bpy.data.objects.new(s.name, me); scene.collection.objects.link(o); o.location = s.loc
        for n in NAMES: me.materials.append(mats[n])
        bpy.context.view_layer.objects.active = o; [x.select_set(False) for x in scene.objects]; o.select_set(True); bpy.ops.object.shade_smooth_by_angle(angle=R(32)); return o
def oct_(y0, y1, w, cf, cb): return [(w - cb, y0), (w, y0 + cb), (w, y1 - cf), (w - cf, y1), (-w + cf, y1), (-w, y1 - cf), (-w, y0 + cb), (-w + cb, y0)]   # footprint with cut corners, CCW

# ---------------------------------------------------------------- hull
H = Obj('Hull'); NS = 72; rings = []
for i in range(NS + 1):
    u = i / NS; y = -60 + 120 * (1 - (1 - u) ** 1.25 if u > .5 else u * (1 - .5 ** 1.25) / .5 ); y = min(y, 59.9); d, w, k, wd = dk(y), hw(y), keel(y), hb(y); pts = []
    for j in range(9): a = j / 8 * math.pi / 2; pts.append((w * math.sin(a) ** .62, k * math.cos(a) ** .8 if j < 8 else 0.0))
    kn = d * .62; wk = w + (wd - w) * .72
    pts += [(w + (wk - w) * (.75 / kn), .75), (w + (wk - w) * .5, .75 + (kn - .75) * .5), (wk, kn), (wk + (wd - wk) * .5, (kn + d) / 2), (wd, d)]
    bow = sm(.72, 1, (y + 60) / 120)
    rings.append([(x, y - (1 - (z - KEEL) / (d - KEEL)) ** 1.15 * 9 * bow, z) for x, z in pts])
nP = len(rings[0]); bands = ['anti'] * 8 + ['boot'] + ['hull'] * 4
for sd in (1, -1):
    G = [[H.bm.verts.new((sd * p[0], p[1], p[2])) for p in r] for r in rings]
    for i in range(NS):
        for j in range(nP - 1):
            q = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]]; H.face(q if sd > 0 else q[::-1], bands[j])
    H.face([v for v in (G[0] if sd > 0 else G[0][::-1])] + [H.bm.verts.new((0, G[0][-1].co.y, G[0][-1].co.z))], 'hull')
bmesh.ops.remove_doubles(H.bm, verts=H.bm.verts, dist=1e-3)
for i in range(NS):                                                                           # weather deck
    a, b = rings[i][-1], rings[i + 1][-1]; H.add([(-a[0], a[1], a[2]), (0, a[1], a[2] + .12), (a[0], a[1], a[2]), (b[0], b[1], b[2]), (0, b[1], b[2] + .12), (-b[0], b[1], b[2])], [(0, 1, 4, 5), (1, 2, 3, 4)], 'heli' if b[1] < -42.6 else 'deck')
_n0 = set(H.bm.verts); H.dome((0, 0, 0), 1.0, 'anti', 16, 12, -1)                             # bow sonar bulb
for v in H.bm.verts:
    if v not in _n0: v.co = Vector((v.co.x * 1.45, 48.6 + v.co.y * 5.2, -5.0 + v.co.z * 1.35))
for sd in (1, -1):                                                                            # bilge keels, shafts, rudders, anchors, scuppers
    H.box((sd * 6.0, 0, -4.4), (.9, 38, .12), 'anti', ry=sd * 42); H.cyl((sd * 2.6, -30, -4.2), (sd * 2.6, -51, -3.7), .22, .22, 'steel', 8); H.box((sd * 2.6, -55, -3.2), (.4, 2.8, 4.0), 'anti', bev=.08, taper=.85); H.cyl((sd * 2.6, -49, -3.7), (sd * 2.6, -49, -1.6), .25, .3, 'anti', 6)
    yy = 47; x = hb(yy) * .84; H.box((sd * (x + .05), yy, 6.1), (.5, 1.3, 1.5), 'dark', ry=sd * 18, bev=.1); H.cyl((sd * (x + .15), yy, 6.9), (sd * (x + .2), yy, 5.0), .16, .16, 'dark', 6); H.box((sd * (x + .25), yy, 4.9), (.35, 2.0, .35), 'dark')
    for y in range(-52, 40, 9): H.box((sd * (hb(y) + .02), y, dk(y) - .55), (.12, .5, .22), 'dark')

# ---------------------------------------------------------------- superstructure
S = Obj('Super'); z0 = 5.6
def block(y0, y1, w0, w1, a, b, cf=1.6, cb=1.0, inF=.6, inB=.3, side='sup', top='deck', bev=.09): S.loft(oct_(y0, y1, w0, cf, cb), oct_(y0 + inB, y1 - inF, w1, cf * .92, cb * .92), a, b, side, top, bev)
block(-3, 25.5, 6.5, 5.95, z0, 11.6, 3.2, 1.2, 1.6, .2); block(2.5, 19.6, 5.6, 4.95, 11.5, 16.2, 3.0, 2.6, 1.2, .9); block(4, 13, 3.2, 2.5, 16.1, 18.3, 1.4, 1.2, .8, .5)
block(-29.5, -2.5, 5.0, 4.7, z0, 9.0, .6, .6, .1, .1); block(-42.6, -28, 6.2, 5.8, z0 - .2, 11.4, 1.2, .5, .5, .05)
block(-12.5, -4.2, 3.4, 2.5, 8.9, 14.6, 1.2, 1.2, 1.3, .7); block(-26.5, -18.2, 3.4, 2.5, 8.9, 13.8, 1.2, 1.2, 1.3, .7)
for y, z in ((-8.7, 14.6), (-22.7, 13.8)):                                                    # funnels: black caps, uptakes, louvres
    S.loft(oct_(y - 2.9, y + 2.5, 2.3, 1, 1), oct_(y - 2.7, y + 2.2, 2.05, .9, .9), z - .05, z + 1.0, 'soot', 'soot', .06)
    for k in (-1.5, 0, 1.4): S.cyl((0, y + k - .2, z + .8), (0, y + k - .5, z + 1.9), .6, .55, 'soot', 14, False); S.cyl((0, y + k - .5, z + 1.9), (0, y + k - .45, z + 1.2), .5, .48, 'soot', 14)
    for sd in (1, -1):
        for r in range(7): S.box((sd * (3.12 - r * .08), y, z - 4.2 + r * .42), (.1, 3.2, .16), 'dark', ry=sd * 30)
        S.box((sd * 3.0, y - 2.9, z - 3), (.5, .9, 1.4), 'sup', bev=.05)
# bridge windows: slanted glass panes with mullions, wrapped round front and cut corners
def panes(p0, p1, n, z, h, lean, frame=True):
    a, b = Vector((*p0, 0)), Vector((*p1, 0)); d = (b - a) / n; nrm = Vector((d.y, -d.x, 0)).normalized()
    for i in range(n):
        q0, q1 = a + d * (i + .08), a + d * (i + .92); o = nrm * .06
        v = [q0 + o + Vector((0, 0, z)), q1 + o + Vector((0, 0, z)), q1 + o - nrm * lean + Vector((0, 0, z + h)), q0 + o - nrm * lean + Vector((0, 0, z + h))]; S.add(v, [(0, 1, 2, 3)], 'glass')
        for e0, e1 in ((v[0], v[1]), (v[1], v[2]), (v[2], v[3]), (v[3], v[0])): S.cyl(e0, e1, .05, .05, 'dark', 4, False)
zw = 14.35; f = (zw - 11.5) / 4.7; P = [(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for a, b in zip(oct_(2.5, 19.6, 5.6, 3.0, 2.6), oct_(3.4, 18.4, 4.95, 2.76, 2.4))]
le = 1.15 / 4.7; panes(P[3], P[4], 7, zw, 1.15, 1.2 * le); panes(P[2], P[3], 4, zw, 1.15, .8 * le); panes(P[4], P[5], 4, zw, 1.15, .8 * le)
mid = lambda a, b, t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); panes(mid(P[1], P[2], .45), P[2], 5, zw, 1.15, .65 * le); panes(P[5], mid(P[6], P[5], .45), 5, zw, 1.15, .65 * le)
S.loft(oct_(3.4, 19.0, 5.25, 2.9, 2.4), oct_(3.5, 18.8, 5.2, 2.85, 2.4), 16.1, 16.35, 'sup', 'deck', .04)                     # brow above windows
for sd in (1, -1):                                                                            # bridge wings, array panels, doors, ladders
    S.box((sd * 6.3, 13.5, 13.0), (2.4, 3.2, .18), 'sup', top='deck'); 
    for c, d in (((sd * 7.45, 13.5, 13.6), (.1, 3.2, 1.1)), ((sd * 6.4, 15.05, 13.6), (2.2, .1, 1.1)), ((sd * 6.4, 11.95, 13.6), (2.2, .1, 1.1))): S.box(c, d, 'sup')
    S.cyl((sd * 7.0, 14.2, 13.1), (sd * 7.0, 14.2, 14.4), .09, .09, 'dark', 6); S.box((sd * 7.0, 14.3, 14.5), (.5, .35, .35), 'dark', bev=.05); S.cyl((sd * 6.3, 13.5, 13), (sd * 5.4, 13.5, 11.4), .12, .12, 'sup', 6)
    for ang, px, py in ((45, 4.42, 17.2), (135, 4.6, 4.6)):                                   # octagonal radar arrays on the four cut corners
        nx, ny = sd * math.sin(R(ang)), math.cos(R(ang)); c = Vector((sd * px, py, 12.95)); n_ = Vector((nx, ny, .17)).normalized(); S.cyl(c - n_ * .3, c + n_ * .1, 1.42, 1.42, 'sup', 8); S.cyl(c + n_ * .1, c + n_ * .16, 1.22, 1.22, 'panel', 8)
    for y, x, z in ((20.5, 6.05, 7.6), (6, 6.42, 7.6), (-1, 6.42, 7.6), (-14, 5.0, 7.2), (-27.5, 5.0, 7.2), (-33, 6.17, 7.2)): S.box((sd * x, y, z), (.14, .95, 1.95), 'sup', bev=.04); S.box((sd * (x + .09), y, z), (.05, .7, 1.7), 'panel'); S.box((sd * (x + .14), y - .22, z), (.06, .08, .3), 'steel')
    for y, x, a, b in ((0.8, 6.35, 6.6, 11.6), (-3.6, 3.1, 9, 14.2), (-30, 6.1, 6, 11.4), (3.2, 4.4, 11.6, 16.2)):
        for k in (-.22, .22): S.cyl((sd * (x + .12), y + k, a), (sd * (x - .1), y + k, b), .03, .03, 'steel', 4, False)
        for r in range(int((b - a) / .4)): S.box((sd * (x + .12 - .22 * r * .4 / (b - a)), y, a + r * .4 + .2), (.04, .44, .04), 'steel')
    for y in (23, 17, 11, 9.5, 3, -10, -21, -36.5, -39.5): S.box((sd * ((6.28 if y > -4 else 4.9 if y > -28 else 6.0) + .1), y, 9.6 if y > -4 else 8.2 if y > -28 else 9.4), (.35, .9, .6), 'sup', bev=.04); S.box((sd * ((6.28 if y > -4 else 4.9 if y > -28 else 6.0) + .29), y, 9.6 if y > -4 else 8.2 if y > -28 else 9.4), (.03, .7, .42), 'dark')
    for y in range(-24, 0, 3):                                                                # life-raft canisters in cradles
        for dy in (-.75, .75): S.cyl((sd * 6.3, y + dy - .62, dk(y) + 1.0), (sd * 6.3, y + dy + .62, dk(y) + 1.0), .36, .36, 'white', 12)
        S.box((sd * 6.3, y, dk(y) + .45), (.6, 2.4, .5), 'dark')
    for y in (-15.5,):                                                                         # quad missile canisters, angled outboard
        for i in range(2):
            for j in range(2): S.box((sd * (.9 + i * .0) , y + (i - .5) * .95 + sd * 1.05, 10.6 + j * .92), (4.6, .82, .82), 'sup', ry=-sd * 22, bev=.07); S.box((sd * 3.1, y + (i - .5) * .95 + sd * 1.05, 11.5 + j * .92), (.12, .7, .7), 'panel', ry=-sd * 22)
        S.box((sd * 1.0, y + sd * 1.05, 9.5), (3, 1.9, .9), 'dark')
    # RHIB on davit
    zB = 10.3; yB = -13.6; S.loft([(sd * 5.6 - .8, yB - 2.6), (sd * 5.6 + .8, yB - 2.6), (sd * 5.6 + .8, yB + 1.4), (sd * 5.6, yB + 3.2), (sd * 5.6 - .8, yB + 1.4)], [(sd * 5.6 - 1.05, yB - 2.7), (sd * 5.6 + 1.05, yB - 2.7), (sd * 5.6 + 1.05, yB + 1.7), (sd * 5.6, yB + 3.7), (sd * 5.6 - 1.05, yB + 1.7)], zB, zB + .6, 'dark', 'panel')
    tb = [(-1.05, -2.8), (-1.08, 1.5), (0, 3.7), (1.08, 1.5), (1.05, -2.8)]
    for a, b in zip(tb, tb[1:]): S.cyl((sd * 5.6 + a[0], yB + a[1], zB + .65), (sd * 5.6 + b[0], yB + b[1], zB + .65 + (.2 if b[1] > 3 else 0) - (0)), .3, .3, 'orange', 10)
    S.box((sd * 5.6, yB - .5, zB + 1.0), (.7, .9, .8), 'panel', bev=.08); S.box((sd * 5.6, yB - 2.7, zB + .9), (.5, .4, .9), 'dark', bev=.08)
    for dy in (-1.8, 1.4): S.cyl((sd * 4.6, yB + dy, 8.9), (sd * 4.7, yB + dy, 12.4), .16, .13, 'sup', 8); S.cyl((sd * 4.7, yB + dy, 12.4), (sd * 5.8, yB + dy, 12.7), .13, .1, 'sup', 8); S.cyl((sd * 5.7, yB + dy, 12.6), (sd * 5.6, yB + dy, 11), .025, .025, 'dark', 4)
    for y, z, h in ((-1, 11.6, 6), (-29, 11.4, 7.5), (24, 11.5, 4.5)): S.cyl((sd * 5.3, y, z), (sd * 5.7, y - .5, z + h), .06, .02, 'dome', 5)
    S.cyl((sd * 3.6, -.8, 11.5), (sd * 3.6, -.8, 12.7), .5, .45, 'sup', 10); S.dome((sd * 3.6, -.8, 13.6), 1.15, 'dome'); S.cyl((sd * 4.3, -30.5, 11.4), (sd * 4.3, -30.5, 12.0), .4, .4, 'sup', 10); S.dome((sd * 4.3, -30.5, 12.7), .9, 'dome')
    for y in (54, 44, -44, -57): 
        for q in (-.45, .45): S.cyl((sd * (hb(y) * .8 - .1), y + q, dk(y)), (sd * (hb(y) * .8 - .1), y + q, dk(y) + .75), .2, .24, 'dark', 8)
    S.cyl((sd * 1.1, 47.5, dk(47)), (sd * 1.1, 47.5, dk(47) + 1.0), .55, .42, 'dark', 12)
    for k in range(14): S.box((sd * (1.1 + k * .06), 48.3 + k * .42, dk(48 + k * .4) + .17), (.14, .3, .1), 'dark', rz=(k % 2) * 60)
    S.box((sd * 2.3, 44.6, dk(44) + .55), (4.6, .12, 1.2), 'sup', rz=-sd * 24)                 # breakwater
    for y in range(-58, -43, 2): S.box((sd * (hb(y) + .55), y + .4, dk(y) - .12), (1.1, 1.85, .05), 'dark', ry=-sd * 8)          # flight-deck nets
# mast: tapered faceted tower with yards, domes and lights
S.loft(oct_(5.6, 11.4, 2.0, .9, .9), oct_(7.4, 9.6, .7, .35, .35), 18.2, 25.0, 'sup', 'sup', .05); S.cyl((0, 8.5, 25), (0, 8.5, 29), .22, .07, 'sup', 8)
for z, w, y in ((21.2, 4.4, 8.9), (23.4, 3.3, 8.7)):
    S.box((0, y, z), (w * 2, .28, .22), 'sup'); S.cyl((-w, y, z), (0, y, z - 1.5), .05, .05, 'sup', 4); S.cyl((w, y, z), (0, y, z - 1.5), .05, .05, 'sup', 4)
    for k in (-1, -.55, .55, 1): S.cyl((w * k, y, z), (w * k, y, z + .9), .13, .1, 'dome', 8); S.cyl((w * k * .85, y, z), (w * k * .85, y, z - .7), .1, .1, 'dark', 6)
S.box((0, 10.9, 20.6), (2.2, 1.6, .16), 'sup'); S.dome((0, 12.4, 19.1), .75, 'dome', 14, 6); S.cyl((0, 12.4, 18.2), (0, 12.4, 19), .45, .45, 'sup', 10)
S.cyl((0, -29.2, 11.3), (0, -29.2, 17.5), .45, .22, 'sup', 8); S.box((0, -29.2, 15.6), (4.2, .2, .16), 'sup'); S.dome((0, -29.2, 17.6), .5, 'dome', 12, 5)
# launch cells: forward block and hangar roof
def vls(cx, cy, nx, ny, z, w=1.02):
    S.box((cx, cy, z), (nx * w + .7, ny * w + .9, .55), 'sup', bev=.05, top='panel')
    for i in range(nx):
        for j in range(ny):
            x, y = cx + (i - (nx - 1) / 2) * w, cy + (j - (ny - 1) / 2) * w; S.box((x, y, z + .32), (w * .86, w * .86, .13), 'sup', bev=.03); S.box((x, y + w * .3, z + .41), (.34, .09, .07), 'dark')
vls(0, 31.2, 6, 8, dk(31) + .3); vls(0, -35.6, 6, 4, 11.65)
# hangar doors, landing-grid, deck clutter
for sd in (1, -1):
    S.box((sd * 2.7, -42.62, 7.9), (4.5, .14, 4.1), 'panel')
    for r in range(9): S.box((sd * 2.7, -42.72, 6.05 + r * .46), (4.4, .08, .06), 'dark')
    S.box((sd * 2.7, -42.7, 10.15), (4.9, .35, .3), 'sup', bev=.04)
S.box((0, -42.4, 11.9), (1.8, 1.2, 1.1), 'sup', bev=.06); panes((-.8, -43.02), (.8, -43.02), 3, 11.7, .6, 0)
import random; rnd = random.Random(7)
for y in (-24.5, -32): 
    for _ in range(4): x = rnd.uniform(-3.6, 3.6); z = 11.6 if y > 20 or y < -28 else 9.0; h = rnd.uniform(.35, .9); S.box((x, y + rnd.uniform(-1, 1), z + h / 2), (rnd.uniform(.5, 1.2), rnd.uniform(.5, 1.1), h), rnd.choice(['sup', 'panel', 'sup']), bev=.04) if abs(y) != 1.5 else None
for y in (38.0, 52.0, 37): S.box((2.6 if y != 52 else 0, y, dk(y) + .22), (1.1, 1.1, .28), 'deck', bev=.05)

# ---------------------------------------------------------------- guard rails (own untextured material)
RL = Obj('Rails')
def rail(pts, h=1.05, step=2.0):
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b); n = max(1, round((b - a).length / step))
        for k in range(3): z = Vector((0, 0, h * (k + 1) / 3)); RL.cyl(a + z, b + z, .022, .022, 'rail', 3, False)
        for i in range(n): p = a + (b - a) * i / n; RL.cyl(p, p + Vector((0, 0, h)), .032, .032, 'rail', 4, False)
for sd in (1, -1):
    ys = [-42 + i * 4 for i in range(25)] + [57.2]; rail([(sd * (hb(y) - .12), y, dk(y)) for y in ys])
    rail([(sd * 5.75, -2.4, 11.6), (sd * 5.75, 2.2, 11.6)]); rail([(sd * 5.7, -41.8, 11.4), (sd * 5.7, -33, 11.4)]); rail([(sd * 5.1, 4.8, 16.35), (sd * 5.1, 15.8, 16.35), (sd * 2.4, 18.6, 16.35)])
    rail([(sd * 4.6, -28, 9), (sd * 4.6, -17.5, 9)])
rail([(-2.4, 18.6, 16.35), (2.4, 18.6, 16.35)])

# ---------------------------------------------------------------- moving parts (separate nodes)
def gun_main():
    T = Obj('Turret_main', (0, 39.6, dk(39.6) + .1)); T.cyl((0, 0, -.2), (0, 0, .35), 2.0, 1.95, 'dark', 24)
    T.loft([(-1.7, -2.4), (1.7, -2.4), (1.9, .6), (1.1, 2.6), (-1.1, 2.6), (-1.9, .6)], [(-1.15, -1.9), (1.15, -1.9), (1.2, .1), (.6, 1.0), (-.6, 1.0), (-1.2, .1)], .35, 2.55, 'sup', 'sup', .1)
    T.box((0, -1.2, 2.6), (.8, .8, .16), 'panel', bev=.03); T.box((1.62, -1.2, 1.3), (.1, .8, 1.1), 'panel', ry=-14)
    G = Obj('Barrel_main', (0, 40.9, dk(39.6) + 1.45)); G.box((0, .35, 0), (.8, 1.6, .85), 'dark', bev=.08); G.cyl((0, 1, 0), (0, 3.2, 0), .27, .22, 'steel', 14); G.cyl((0, 3.2, 0), (0, 7.4, 0), .17, .14, 'steel', 14); G.cyl((0, 7.2, 0), (0, 7.75, 0), .2, .2, 'steel', 14); return [T, G]
def ciws(i, y, z):
    T = Obj(f'Turret_ciws{i}', (0, y, z)); T.cyl((0, 0, 0), (0, 0, .4), .95, .9, 'sup', 16); T.box((0, 0, .95), (1.5, 1.2, 1.1), 'sup', bev=.08, taper=.9); T.cyl((0, -.1, 1.7), (0, -.1, 2.7), .62, .62, 'dome', 16); T.dome((0, -.1, 2.7), .62, 'dome', 16, 6, 0); T.box((0, -.75, 1.3), (.9, .5, .9), 'panel', bev=.05)
    G = Obj(f'Barrel_ciws{i}', (0, y + .3, z + 1.35)); G.cyl((0, 0, 0), (0, .9, 0), .28, .26, 'dark', 12)
    for k in range(6): a = k * math.pi / 3; G.cyl((.11 * math.cos(a), .8, .11 * math.sin(a)), (.11 * math.cos(a), 2.3, .11 * math.sin(a)), .045, .045, 'steel', 6)
    return [T, G]
mv = gun_main() + ciws(1, 22.6, 11.6) + ciws(2, -31.2, 11.4)
RD = Obj('Radar_spin', (0, 10.9, 20.7)); RD.cyl((0, 0, 0), (0, 0, .5), .2, .2, 'dark', 8); RD.box((0, 0, .7), (3.2, .22, .45), 'dome', bev=.06); mv.append(RD)
for sd in (1, -1):
    Pn = Obj('Prop_R' if sd > 0 else 'Prop_L', (sd * 2.6, -51.6, -3.7)); Pn.cyl((0, .5, 0), (0, -.7, 0), .42, .12, 'bronze', 10)
    for k in range(5):
        a = k * 2 * math.pi / 5; mx = Matrix.Rotation(a, 4, 'Y'); Pn.add([(-.18, .25, .3), (.18, -.25, .3), (.75, -.3, 1.4), (.35, -.1, 2.0), (-.35, .25, 1.9), (-.55, .4, 1.1)], [(0, 1, 2, 3, 4, 5), (5, 4, 3, 2, 1, 0)], 'bronze', mx)
    mv.append(Pn)
hull, sup, rails = H.done(), S.done(), RL.done(); moving = [o.done() for o in mv]
print('tris', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects})

# ---------------------------------------------------------------- one shared UV atlas
tex = [hull, sup] + moving
for o in tex:
    o.data.uv_layers.new(name='UVMap')
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in tex]; bpy.context.view_layer.objects.active = hull
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=R(60), island_margin=0.0, area_weight=.2, correct_aspect=True, scale_to_bounds=False)
bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin_method='ADD', margin=.0012, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- bake
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 12; scene.cycles.use_denoising = False; scene.render.bake.margin = 6
def nodes(name, mode, img):
    c, rough, metal, tint, bump, rust = SRC[name]; mt = mats[name]; mt.use_nodes = True; nt = mt.node_tree; nt.nodes.clear(); N, K = nt.nodes, nt.links
    def n(t, **k):
        x = N.new(t); [setattr(x, a, b) for a, b in k.items()]; return x
    def math_(op, a, b=0.0, clamp=False):
        x = n('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            else: K.new(v, x.inputs[i])
        return x.outputs[0]
    def ramp(v, lo, hi): x = n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); K.new(v, x.inputs[0]); x.inputs[1].default_value = lo; x.inputs[2].default_value = hi; return x.outputs[0]
    def comb(x, y, z=0.0):
        q = n('ShaderNodeCombineXYZ')
        for i, v in enumerate((x, y, z)):
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: K.new(v, q.inputs[i])
        return q.outputs[0]
    def noise(vec, sc, det=4.0): x = n('ShaderNodeTexNoise'); K.new(vec, x.inputs['Vector']); x.inputs['Scale'].default_value = sc; x.inputs['Detail'].default_value = det; return x.outputs[0]
    def mix(a, b, fac): 
        x = n('ShaderNodeMix', data_type='RGBA'); K.new(fac, x.inputs[0]) if not isinstance(fac, (int, float)) else setattr(x.inputs[0], 'default_value', fac)
        for i, v in ((6, a), (7, b)):
            if isinstance(v, tuple): x.inputs[i].default_value = (*v, 1)
            else: K.new(v, x.inputs[i])
        return x.outputs[2]
    geo = n('ShaderNodeNewGeometry'); sp = n('ShaderNodeSeparateXYZ'); K.new(geo.outputs['Position'], sp.inputs[0]); X, Y, Z = sp.outputs; sn = n('ShaderNodeSeparateXYZ'); K.new(geo.outputs['Normal'], sn.inputs[0])
    vert = math_('SUBTRACT', 1.0, ramp(math_('ABSOLUTE', sn.outputs[2]), .45, .8)); u = math_('ADD', X, Y)
    side = comb(u, Z); topv = comb(X, Y); vec = n('ShaderNodeMix', data_type='VECTOR'); K.new(vert, vec.inputs[0]); K.new(topv, vec.inputs[4]); K.new(side, vec.inputs[5]); vec = vec.outputs[1]
    br = n('ShaderNodeTexBrick'); K.new(vec, br.inputs['Vector']); br.inputs['Scale'].default_value = 1; br.inputs['Mortar Size'].default_value = .035; br.inputs['Mortar Smooth'].default_value = .6; br.inputs['Brick Width'].default_value = 6 if name in ('hull', 'anti', 'boot', 'deck', 'heli') else 3; br.inputs['Row Height'].default_value = 2.1 if name in ('hull', 'anti', 'boot') else 1.7
    seam = br.outputs['Fac']; big = noise(geo.outputs['Position'], .35, 5); fine = noise(geo.outputs['Position'], 6, 3)
    if mode == 'normal':                                                                      # weld seams + plates pushed in between the frames ("hungry horse")
        fr = math_('ABSOLUTE', math_('SINE', math_('MULTIPLY', u, math.pi / 1.5))); dent = math_('MULTIPLY', math_('MULTIPLY', fr, noise(geo.outputs['Position'], .8, 1)), vert)
        h = math_('ADD', math_('MULTIPLY', seam, .03), math_('SUBTRACT', math_('MULTIPLY', fine, .008 if name in ('deck', 'heli') else .002), math_('MULTIPLY', dent, .05 if name in ('hull', 'anti', 'boot') else .02)))
        b = n('ShaderNodeBump'); b.inputs['Strength'].default_value = 1; b.inputs['Distance'].default_value = bump; K.new(h, b.inputs['Height']); bs = n('ShaderNodeBsdfDiffuse'); K.new(b.outputs[0], bs.inputs['Normal'])
        out = n('ShaderNodeOutputMaterial'); K.new(bs.outputs[0], out.inputs[0])
    else:
        ao = n('ShaderNodeAmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = 2.6; aof = math_('POWER', ao.outputs['AO'], 1.15)
        streak = noise(comb(math_('MULTIPLY', u, 1.7), math_('MULTIPLY', Z, .09)), 1, 5); spots = noise(geo.outputs['Position'], .22, 3)
        rm = math_('MULTIPLY', math_('MULTIPLY', ramp(streak, .56, .74), ramp(spots, .44, .62)), math_('MULTIPLY', vert, .75 * rust)); edge = math_('MULTIPLY', math_('SUBTRACT', 1.0, ramp(ao.outputs['AO'], .35, .8)), .35 * rust)
        if mode == 'albedo':
            col = c
            if name == 'heli':                                                                # landing circle, line-up line, deck edge
                yy = math_('ADD', Y, 51.0); rr = math_('SQRT', math_('ADD', math_('MULTIPLY', X, X), math_('MULTIPLY', yy, yy)))
                band = lambda v, w: math_('LESS_THAN', math_('ABSOLUTE', v), w); m1 = math_('ADD', band(math_('SUBTRACT', rr, 4.6), .16), band(math_('SUBTRACT', rr, 1.2), .12)); m2 = math_('ADD', band(X, .11), math_('MULTIPLY', band(yy, .11), band(X, 5.6))); m3 = band(math_('SUBTRACT', math_('ABSOLUTE', X), 5.6), .1)
                col = mix(c, (.62, .62, .6), math_('MULTIPLY', math_('ADD', math_('ADD', m1, m2), m3, True), math_('ADD', .55, math_('MULTIPLY', big, .5))))
            col = mix(col, tuple(v * .72 for v in c) if name != 'heli' else (.05, .055, .06), math_('MULTIPLY', ramp(big, .42, .72), .42)); col = mix(col, tuple(min(1, v * 1.12 + .01) for v in c), math_('MULTIPLY', ramp(fine, .5, .75), .18 if name != 'heli' else 0))
            if name in ('hull', 'boot'): col = mix(col, (.5, .47, .4) if tint else (.16, .15, .13), math_('MULTIPLY', math_('SUBTRACT', 1.0, ramp(math_('ADD', Z, math_('MULTIPLY', big, 1.6)), 1.0, 2.6)), .4))        # salt / slime near the waterline
            col = mix(col, tuple(v * .35 for v in c), math_('MULTIPLY', seam, .5)); col = mix(col, (.85, .24, .06) if tint else (.23, .085, .03), rm); col = mix(col, (.42, .17, .07) if tint else (.12, .06, .035), edge)   # tinted parts get multiplied by the paint, so their rust is baked brighter
            dk_ = n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); dk_.inputs[0].default_value = .6; K.new(col, dk_.inputs[6]) if not isinstance(col, tuple) else None; K.new(aof, dk_.inputs[7]); val = dk_.outputs[2]
        else:
            rg = math_('ADD', math_('ADD', rough, math_('MULTIPLY', math_('SUBTRACT', big, .5), .35)), math_('MULTIPLY', rm, .4), True); q = n('ShaderNodeCombineColor'); K.new(aof, q.inputs[0]); K.new(rg, q.inputs[1]); K.new(math_('MULTIPLY', math_('SUBTRACT', 1.0, rm), metal), q.inputs[2]); val = q.outputs[0]
        em = n('ShaderNodeEmission'); K.new(val, em.inputs[0]); out = n('ShaderNodeOutputMaterial'); K.new(em.outputs[0], out.inputs[0])
    t = n('ShaderNodeTexImage'); t.image = img; N.active = t
import time
imgs = {}
for mode in ('albedo', 'orm', 'normal'):
    t0 = time.time(); im = bpy.data.images.new(mode, RES, RES, alpha=False); im.colorspace_settings.name = 'sRGB' if mode == 'albedo' else 'Non-Color'; imgs[mode] = im
    for nme in NAMES: nodes(nme, mode, im)
    bpy.ops.object.select_all(action='DESELECT'); rails.hide_render = mode == 'normal'
    scene.cycles.samples = 4 if mode == 'normal' else 12
    for i, o in enumerate(tex):
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='NORMAL' if mode == 'normal' else 'EMIT', use_clear=i == 0, margin=6)
    im.filepath_raw = f'{TMP}/{mode}.png'; im.file_format = 'PNG'; im.save(); print('baked', mode, round(time.time() - t0), 's', flush=True)

# ---------------------------------------------------------------- export materials
def final(name, textured, col=(1, 1, 1), rough=1.0, metal=1.0):
    mt = bpy.data.materials.new(name); mt.use_nodes = True; nt = mt.node_tree; p = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); K = nt.links
    if textured:
        a, o_, nn = [nt.nodes.new('ShaderNodeTexImage') for _ in range(3)]; a.image, o_.image, nn.image = imgs['albedo'], imgs['orm'], imgs['normal']; K.new(a.outputs[0], p.inputs['Base Color'])
        s = nt.nodes.new('ShaderNodeSeparateColor'); K.new(o_.outputs[0], s.inputs[0]); K.new(s.outputs[1], p.inputs['Roughness']); K.new(s.outputs[2], p.inputs['Metallic']); nm = nt.nodes.new('ShaderNodeNormalMap'); K.new(nn.outputs[0], nm.inputs['Color']); K.new(nm.outputs[0], p.inputs['Normal'])
    else: p.inputs['Base Color'].default_value = (*col, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    return mt
F = [final('Paint', True), final('Fixed', True), final('Glass', False, (.012, .022, .03), .06, .7), final('Rail', False, (.4, .42, .44), .5, .3)]
for o in scene.objects:
    if o.type != 'MESH': continue
    ix = [2 if NAMES[p.material_index] == 'glass' else 3 if NAMES[p.material_index] == 'rail' else 0 if SRC[NAMES[p.material_index]][3] else 1 for p in o.data.polygons]; o.data.materials.clear()
    used = sorted(set(ix)); [o.data.materials.append(F[k]) for k in used]
    for p, k in zip(o.data.polygons, ix): p.material_index = used.index(k)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_image_format='WEBP', export_image_quality=82, export_tangents=False, export_animations=False, use_selection=True)
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
