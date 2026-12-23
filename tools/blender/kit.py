# Shared Blender kit for the game's ships: procedural steel/deck materials, modelling helpers, fittings, atlas bake and GLB export.
# Axes: X starboard, Y forward, Z up, waterline Z=0, metres (glTF export makes that the game's x / -z forward / y up).
# Exported materials: Paint (tinted by the player's paint), Fixed (own colours), Glass, Rail. Empties Ref/Deck/Stack_n/Mast carry sizes to the game.
import bpy, bmesh, math, sys, os, random, time
from mathutils import Vector, Matrix
R = math.radians
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
CFG = dict(heli=[], plate=(6, 2.1, 3, 1.7), ao=2.6, rust=1.0, splitz=0.75)
SRC = {}  # name: (linear colour, roughness, metal, tinted, bump, rust)
def M(n, c, r, m=0.0, tint=False, bump=1.0, rust=1.0): SRC[n] = (c, r, m, tint, bump, rust)
M('hull', (.93, .93, .93), .52, .1, True); M('sup', (.96, .96, .96), .5, .1, True, .6, .55); M('dark', (.035, .04, .045), .6, .3, False, .3, .2)
M('anti', (.2, .028, .02), .72, 0, False, .8, .6); M('boot', (.02, .02, .022), .6, 0, False, .8, .5); M('deck', (.085, .095, .105), .9, 0, False, .5, .35)
M('heli', (.07, .08, .09), .92, 0, False, .5, .2); M('steel', (.42, .43, .45), .35, .9, False, .2, .3); M('dome', (.75, .76, .76), .45, 0, False, .1, .15)
M('soot', (.03, .03, .03), .85, .2, False, .2, 0); M('orange', (.75, .16, .02), .6, 0, False, .1, .1); M('white', (.8, .8, .8), .6, 0, False, .1, .3)
M('panel', (.24, .26, .28), .42, .2, False, .1, .1); M('rubber', (.03, .03, .032), .8, 0, False, .1, 0); M('bronze', (.55, .33, .12), .35, .9, False, .1, 0)
M('glass', (.01, .02, .03), .08, .6); M('rail', (.5, .52, .54), .5, .3)
M('wood', (.30, .21, .125), .8, 0, False, .35, .1); M('tile', (.045, .05, .055), .85, 0, False, .8, .15); M('red', (.6, .03, .02), .6, 0, False, .1, .2); M('yellow', (.75, .5, .04), .6, 0, False, .1, .2)
M('jet', (.34, .37, .40), .5, .1, False, .15, 0); M('conc', (.42, .41, .38), .92, 0, False, .5, .25); M('brick', (.33, .13, .08), .9, 0, False, .8, .1); M('roof', (.16, .2, .23), .6, .3, False, .6, .5)
M('cblue', (.03, .13, .32), .55, .2, False, .5, .9); M('cgreen', (.04, .2, .1), .55, .2, False, .5, .9); M('cred', (.38, .05, .03), .55, .2, False, .5, .9); M('cgrey', (.45, .46, .47), .55, .2, False, .5, .9)
NAMES = list(SRC); mats = {n: bpy.data.materials.new(n) for n in NAMES}

OBJS = []
class Obj:
    def __init__(s, name, loc=(0, 0, 0)):
        OBJS.append(s)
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
def empty(name, x, y, z): o = bpy.data.objects.new(name, None); o.location = (x, y, z); scene.collection.objects.link(o); return o

# ---------------------------------------------------------------- hull
class Hull:
    """Lofted ship hull. fm/fb/fs freeboard midships/bow/stern, T draft, full: how far aft the bow taper starts, rake: stem overhang, tumble: topsides lean inward."""
    def __init__(h, L, B, T, fm, fb, fs, flare=.72, full=.55, sharp=2.6, stern=.86, rake=.075, tumble=0, deck='deck', helis=None, bulb=True, NS=64, sheer0=.54, wl=.925, deckmat=None, keelrise=.8, stripe=False):
        h.__dict__.update(L=L, B=B, T=T, fm=fm, fb=fb, fs=fs, full=full, sharp=sharp, stern=stern, tumble=tumble, wl=wl, s0=sheer0, kr=keelrise); H = h.o = Obj('Hull'); rings = []; hl = L / 2
        for i in range(NS + 1):
            u = i / NS; y = -hl + L * (1 - (1 - u) ** 1.25 if u > .5 else u * (1 - .5 ** 1.25) / .5); y = min(y, hl - L * .0008); d, w, k, wd = h.dk(y), h.hw(y), h.keel(y), h.hb(y); pts = []
            for j in range(9): a = j / 8 * math.pi / 2; pts.append((w * math.sin(a) ** .62, k * math.cos(a) ** .8 if j < 8 else 0.0))
            bt = CFG['splitz']; kn = max(d * .62, bt * 1.8); mxw = w + (wd - w) * flare if not tumble else w * (1 + .02)
            pts += [(w + (mxw - w) * (bt / kn), bt), (w + (mxw - w) * .5, bt + (kn - bt) * .5), (mxw, kn), (mxw + (wd - mxw) * .5, (kn + d) / 2), (wd, d)]
            bow = sm(.72, 1, (y + hl) / L); rk = lambda z: (1 - (z + T) / (d + T)) ** 1.15 * L * rake * bow if rake >= 0 else ((z + T) / (d + T)) * L * rake * bow
            rings.append([(x, y - rk(z) if rake >= 0 else y + rk(z), z) for x, z in pts])
        h.rings = rings; nP = len(rings[0]); bands = ['anti'] * 8 + ['boot'] + ['hull'] * 4
        for sd in (1, -1):
            G = [[H.bm.verts.new((sd * p[0], p[1], p[2])) for p in r] for r in rings]
            for i in range(NS):
                for j in range(nP - 1): q = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]]; H.face(q if sd > 0 else q[::-1], bands[j])
            H.face([v for v in (G[0] if sd > 0 else G[0][::-1])] + [H.bm.verts.new((0, G[0][-1].co.y, G[0][-1].co.z))], 'hull')
        bmesh.ops.remove_doubles(H.bm, verts=H.bm.verts, dist=1e-3)
        if deck:
            for i in range(NS):
                a, b = rings[i][-1], rings[i + 1][-1]; H.add([(-a[0], a[1], a[2]), (0, a[1], a[2] + .01 * B), (a[0], a[1], a[2]), (b[0], b[1], b[2]), (0, b[1], b[2] + .01 * B), (-b[0], b[1], b[2])], [(0, 1, 4, 5), (1, 2, 3, 4)], deck(b[1]) if callable(deck) else deck)
        if bulb:
            n0 = set(H.bm.verts); H.dome((0, 0, 0), 1.0, 'anti', 16, 12, -1); kx, yb = T / 6, hl * (1 - rake * 2) - .012 * L
            for v in H.bm.verts:
                if v not in n0: v.co = Vector((v.co.x * 1.45 * kx, yb + v.co.y * 5.2 * kx, -T * .83 + v.co.z * 1.35 * kx))
        empty('Ref', B, L, 0); empty('Deck', 0, 0, h.dk(0))
    def t(h, y): return (y + h.L / 2) / h.L
    def dk(h, y): t = h.t(y); return h.fm + (h.fb - h.fm) * sm(h.s0, 1, t) ** 1.3 + (h.fs - h.fm) * sm(.34, 0, t) if False else h.fm + (h.fb - h.fm) * sm(h.s0, 1, t) ** 1.3 + (h.fs - h.fm) * (1 - sm(0, .34, t))
    def hb(h, y): t = h.t(y); return h.B / 2 * (1 - h.tumble) * (h.stern + (1 - h.stern) * sm(0, .28, t)) * (1 if t < h.full else max(0.0, 1 - ((t - h.full) / (1 - h.full)) ** h.sharp))
    def hw(h, y): t = h.t(y); f = h.full - .05; return h.B / 2 * h.wl * (h.stern - .02 + (1.02 - h.stern) * sm(0, .3, t)) * (1 if t < f else max(0.0, 1 - ((t - f) / (1 - f)) ** (h.sharp * .68)))
    def keel(h, y): return -h.T + h.T * h.kr * (1 - sm(0, .32, h.t(y)))
    def side(h, y, z): return h.hw(y) + (h.hb(y) - h.hw(y)) * min(1, max(0, z / h.dk(y)))
    def fit(h, shafts=2, k=1.0, anchors=.89):
        H, L, B, T = h.o, h.L, h.B, h.T
        for sd in (1, -1):
            H.box((sd * B * .41, 0, -T * .73), (.06 * B, L * .3, .12 * k), 'anti', ry=sd * 42)
            for q in range(shafts // 2 if shafts > 1 else 1):
                x = sd * B * (.18 + .14 * q) if shafts > 1 else 0; ys = -L * (.43 - .04 * q); z = -T * .62
                if shafts > 1 or sd > 0:
                    H.cyl((x, -L * .25, z - .5 * k), (x, ys, z), .22 * k, .22 * k, 'steel', 8); H.cyl((x, ys + 2 * k, z), (x, ys + 2 * k, h.keel(ys)), .25 * k, .3 * k, 'anti', 6)
                    if q == 0: H.box((x, ys - 3.4 * k, z + .5 * k), (.4 * k, 2.8 * k, 4 * k), 'anti', bev=.08, taper=.85)
                    P = Obj(f'Prop_{"R" if sd > 0 else "L"}{q}', (x, ys - .6 * k, z)); P.cyl((0, .5 * k, 0), (0, -.7 * k, 0), .42 * k, .12 * k, 'bronze', 10)
                    for b in range(5): P.add([tuple(k * c for c in v) for v in ((-.18, .25, .3), (.18, -.25, .3), (.75, -.3, 1.4), (.35, -.1, 2.0), (-.35, .25, 1.9), (-.55, .4, 1.1))], [(0, 1, 2, 3, 4, 5), (5, 4, 3, 2, 1, 0)], 'bronze', Matrix.Rotation(b * 2 * math.pi / 5, 4, 'Y'))
            ya = -L / 2 + L * anchors; za = h.dk(ya) * .72; x = h.side(ya, za)
            H.box((sd * (x + .05), ya, za), (.5 * k, 1.3 * k, 1.5 * k), 'dark', ry=sd * 18, bev=.1 * k); H.cyl((sd * (x + .15), ya, za + .4 * k), (sd * (x + .25), ya, za - 1.5 * k), .16 * k, .16 * k, 'dark', 6); H.box((sd * (x + .3), ya, za - 1.6 * k), (.35 * k, 2 * k, .35 * k), 'dark')
            n = 12
            for i in range(n): y = -L * .43 + i * L * .82 / n; H.box((sd * (h.hb(y) + .02), y, h.dk(y) - .55 * k), (.12, .5 * k, .22 * k), 'dark')
    def rail(h, RL, y0, y1, k=1.0, inset=.12, n=26):
        for sd in (1, -1): RL.rail([(sd * (h.hb(y) - inset), y, h.dk(y)) for y in (y0 + (y1 - y0) * i / n for i in range(n + 1))], k)
    def bits(h, S, ys, k=1.0):                                                                   # bollards + windlass + chain
        for sd in (1, -1):
            for y in ys:
                for q in (-.45, .45): S.cyl((sd * (h.hb(y) * .8 - .1), y + q * k, h.dk(y)), (sd * (h.hb(y) * .8 - .1), y + q * k, h.dk(y) + .75 * k), .2 * k, .24 * k, 'dark', 8)
            y = h.L * .395; S.cyl((sd * 1.1 * k, y, h.dk(y)), (sd * 1.1 * k, y, h.dk(y) + k), .55 * k, .42 * k, 'dark', 12)
            for i in range(12): S.box((sd * (1.1 + i * .06) * k, y + (.8 + i * .42) * k, h.dk(y + (.8 + i * .4) * k) + .2 * k), (.14 * k, .3 * k, .1 * k), 'dark', rz=(i % 2) * 60)

# ---------------------------------------------------------------- fittings (methods on Obj)
def block(S, y0, y1, w0, w1, a, b, cf=1.6, cb=1.0, inF=.6, inB=.3, side='sup', top='deck', bev=.09): S.loft(oct_(y0, y1, w0, cf, cb), oct_(y0 + inB, y1 - inF, w1, cf * .92, cb * .92), a, b, side, top, bev)
def panes(S, p0, p1, n, z, h, lean, z1=None):
    a, b = Vector((*p0, 0)), Vector((*p1, 0)); d = (b - a) / n; nrm = Vector((d.y, -d.x, 0)).normalized()
    for i in range(n):
        q0, q1 = a + d * (i + .08), a + d * (i + .92); o = nrm * .06
        v = [q0 + o + Vector((0, 0, z)), q1 + o + Vector((0, 0, z)), q1 + o - nrm * lean + Vector((0, 0, z + h)), q0 + o - nrm * lean + Vector((0, 0, z + h))]; S.add(v, [(0, 1, 2, 3)], 'glass')
        for e0, e1 in ((v[0], v[1]), (v[1], v[2]), (v[2], v[3]), (v[3], v[0])): S.cyl(e0, e1, .05, .05, 'dark', 4, False)
def bridge(S, y0, y1, w0, w1, a, b, cf, cb, inF, inB, zw, hw, nf=7, nc=4, ns=5, back=.45, brow=True):
    """Block with a wrap-round row of wheelhouse windows starting at zw, hw high."""
    block(S, y0, y1, w0, w1, a, b, cf, cb, inF, inB); f = (zw - a) / (b - a); P = [(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f) for p, q in zip(oct_(y0, y1, w0, cf, cb), oct_(y0 + inB, y1 - inF, w1, cf * .92, cb * .92))]
    le = hw / (b - a); mid = lambda p, q, t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t); sl = w0 - w1
    panes(S, P[3], P[4], nf, zw, hw, inF * le); panes(S, P[2], P[3], nc, zw, hw, (inF + sl) * .5 * le); panes(S, P[4], P[5], nc, zw, hw, (inF + sl) * .5 * le); panes(S, mid(P[1], P[2], back), P[2], ns, zw, hw, sl * le); panes(S, P[5], mid(P[6], P[5], back), ns, zw, hw, sl * le)
    if brow: S.loft(oct_(y0 + inB, y1 - inF + .5, w1 + .3, cf * .95, cb * .9), oct_(y0 + inB + .1, y1 - inF + .3, w1 + .25, cf * .93, cb * .9), b - .1, b + .16, 'sup', 'deck', .04)
def wing(S, x, y, z, w=2.4, l=3.2):
    for sd in (1, -1):
        S.box((sd * (x + w / 2), y, z), (w, l, .18), 'sup', top='deck')
        for c, d in (((sd * (x + w), y, z + .6), (.1, l, 1.1)), ((sd * (x + w / 2), y + l / 2, z + .6), (w, .1, 1.1)), ((sd * (x + w / 2), y - l / 2, z + .6), (w, .1, 1.1))): S.box(c, d, 'sup')
        S.cyl((sd * (x + w * .75), y + .5, z), (sd * (x + w * .75), y + .5, z + 1.3), .09, .09, 'dark', 6); S.box((sd * (x + w * .75), y + .6, z + 1.45), (.5, .35, .35), 'dark', bev=.05); S.cyl((sd * (x + w / 2), y, z), (sd * (x - .3), y, z - w * .7), .12, .12, 'sup', 6)
def door(S, x, y, z, k=1.0):
    for sd in (1, -1): S.box((sd * x, y, z), (.16, .95 * k, 1.95 * k), 'sup', bev=.04); S.box((sd * (x + .1), y, z), (.05, .7 * k, 1.7 * k), 'panel'); S.box((sd * (x + .15), y - .22 * k, z), (.06, .08, .3), 'steel')
def win(S, x, y, z, k=1.0):
    for sd in (1, -1): S.box((sd * (x + .08), y, z), (.3, .9 * k, .6 * k), 'sup', bev=.04); S.box((sd * (x + .25), y, z), (.03, .7 * k, .42 * k), 'dark')
def ladder(S, x, y, a, b, x1=None, k=1.0):
    x1 = x if x1 is None else x1
    for sd in (1, -1):
        for q in (-.22, .22): S.cyl((sd * (x + .12), y + q * k, a), (sd * (x1 + .12), y + q * k, b), .03 * k, .03 * k, 'steel', 4, False)
        n = max(2, int((b - a) / (.42 * k)))
        for r in range(n): S.box((sd * (x + .12 + (x1 - x) * (r + .5) / n), y, a + (b - a) * (r + .5) / n), (.04 * k, .44 * k, .04 * k), 'steel')
def rafts(S, x, ys, zf, k=1.0):
    for sd in (1, -1):
        for y in ys:
            z = zf(y) if callable(zf) else zf
            for dy in (-.75, .75): S.cyl((sd * x, y + (dy - .62) * k, z + k), (sd * x, y + (dy + .62) * k, z + k), .36 * k, .36 * k, 'white', 10)
            S.box((sd * x, y, z + .45 * k), (.6 * k, 2.4 * k, .5 * k), 'dark')
def boat(S, x, y, z, k=1.0, davit=True, sides=(1, -1), col='orange', dz=1.4):
    for sd in sides:
        T = lambda a, b, c: (sd * x + a * k, y + b * k, z + c * k)
        S.loft([T(-.8, -2.6, 0)[:2], T(.8, -2.6, 0)[:2], T(.8, 1.4, 0)[:2], T(0, 3.2, 0)[:2], T(-.8, 1.4, 0)[:2]], [T(-1.05, -2.7, 0)[:2], T(1.05, -2.7, 0)[:2], T(1.05, 1.7, 0)[:2], T(0, 3.7, 0)[:2], T(-1.05, 1.7, 0)[:2]], z, z + .6 * k, 'dark', 'panel')
        tb = [(-1.05, -2.8), (-1.08, 1.5), (0, 3.7), (1.08, 1.5), (1.05, -2.8)]
        for a, b in zip(tb, tb[1:]): S.cyl(T(a[0], a[1], .65), T(b[0], b[1], .65), .3 * k, .3 * k, col, 8)
        S.box(T(0, -.5, 1.0), (.7 * k, .9 * k, .8 * k), 'panel', bev=.06 * k); S.box(T(0, -2.7, .9), (.5 * k, .4 * k, .9 * k), 'dark', bev=.06 * k)
        for dy in (-1.8, 1.4):
            if davit: S.cyl(T(-sd * 1.3, dy, -dz), T(-sd * 1.2, dy, 2.1), .16 * k, .13 * k, 'sup', 8); S.cyl(T(-sd * 1.2, dy, 2.1), T(sd * .1, dy, 2.4), .13 * k, .1 * k, 'sup', 8); S.cyl(T(0, dy, 2.3), T(0, dy, .7), .025 * k, .025 * k, 'dark', 4)
            else: S.box(T(0, dy, -.15), (1.7 * k, .25 * k, .5 * k), 'dark')
def whip(S, x, y, z, h):
    for sd in (1, -1): S.cyl((sd * x, y, z), (sd * (x + .06 * h), y - .08 * h, z + h), .06, .02, 'dome', 5)
def satdome(S, x, y, z, r, sides=(1, -1)):
    for sd in sides: S.cyl((sd * x, y, z), (sd * x, y, z + r * .95), r * .45, r * .4, 'sup', 10); S.dome((sd * x, y, z + r * 1.75), r, 'dome')
def funnel(S, y, w, l, z0, z1, stacks=3, cap=1.0, k=1.0, louv=True):
    block(S, y - l / 2, y + l / 2, w, w * .74, z0, z1, l * .15, l * .15, l * .16, l * .08); t = w * .7
    S.loft(oct_(y - l * .36, y + l * .3, t, t * .4, t * .4), oct_(y - l * .33, y + l * .26, t * .9, t * .36, t * .36), z1 - .05, z1 + cap, 'soot', 'soot', .06)
    for i in range(stacks): q = y + (i - (stacks - 1) / 2) * l * .17 - .2; S.cyl((0, q, z1 + cap * .8), (0, q - .3, z1 + cap * 1.9), .6 * k, .55 * k, 'soot', 12, False); S.cyl((0, q - .3, z1 + cap * 1.9), (0, q - .25, z1 + cap * 1.2), .5 * k, .48 * k, 'soot', 12)
    if louv:
        for sd in (1, -1):
            for r in range(7): f = .25 + r * .07; S.box((sd * (w * (1 - .26 * f) + .03), y, z0 + (z1 - z0) * f), (.1 * k, l * .4, .16 * k), 'dark', ry=sd * 30)
    empty(f'Stack_{sum(1 for o in scene.objects if o.name.startswith("Stack_"))}', 0, y - .3, z1 + cap * 2)
def mast(S, y, z0, z1, w, yards, pole=4.0, k=1.0, thick=.35):
    S.loft(oct_(y - w * 1.45, y + w * 1.45, w, w * .45, w * .45), oct_(y - w * .55, y + w * .55, w * thick, w * thick * .5, w * thick * .5), z0, z1, 'sup', 'sup', .05); S.cyl((0, y, z1), (0, y, z1 + pole), .22 * k, .07 * k, 'sup', 8)
    for z, W in yards:
        S.box((0, y, z), (W * 2, .28 * k, .22 * k), 'sup')
        for sd in (1, -1): S.cyl((sd * W, y, z), (0, y, z - 1.5 * k), .05 * k, .05 * k, 'sup', 4)
        for q in (-1, -.55, .55, 1): S.cyl((W * q, y, z), (W * q, y, z + .9 * k), .13 * k, .1 * k, 'dome', 8); S.cyl((W * q * .85, y, z), (W * q * .85, y, z - .7 * k), .1 * k, .1 * k, 'dark', 6)
    empty('Mast', 0, y, yards[-1][0] + .5 if yards else z1)
def radar(x, y, z, w=3.2, k=1.0, name='Radar_spin'):
    D = Obj(name, (x, y, z)); D.cyl((0, 0, 0), (0, 0, .5 * k), .2 * k, .2 * k, 'dark', 8); D.box((0, 0, .7 * k), (w, .22 * k, .45 * k), 'dome', bev=.06 * k)
def bigradar(x, y, z, w, h, name='Radar_big'):                                                       # lattice air-search antenna
    D = Obj(name, (x, y, z)); D.cyl((0, 0, 0), (0, 0, h * .3), w * .08, w * .06, 'dark', 10); D.box((0, 0, h * .75), (w, .1, h * .8), 'panel', rx=-8, bev=.04)
    for i in range(7): D.box((0, .1, h * (.42 + i * .11)), (w, .08, .06), 'steel', rx=-8)
    for i in range(9): D.box((w * (-.48 + i * .12), .12, h * .75), (.06, .08, h * .8), 'steel', rx=-8)
def arrays(S, pts, r, z, tilt=.17):
    for sd in (1, -1):
        for ang, px, py in pts: n_ = Vector((sd * math.sin(R(ang)), math.cos(R(ang)), tilt)).normalized(); c = Vector((sd * px, py, z)); S.cyl(c - n_ * .4, c + n_ * .1, r * 1.16, r * 1.16, 'sup', 8); S.cyl(c + n_ * .1, c + n_ * .16, r, r, 'panel', 8)
def vls(S, cx, cy, nx, ny, z, w=1.02):
    S.box((cx, cy, z), (nx * w + .7, ny * w + .9, .55), 'sup', bev=.05, top='panel')
    for i in range(nx):
        for j in range(ny): x, y = cx + (i - (nx - 1) / 2) * w, cy + (j - (ny - 1) / 2) * w; S.box((x, y, z + .32), (w * .86, w * .86, .13), 'sup', bev=.03 if nx * ny < 70 else 0); S.box((x, y + w * .3, z + .41), (.34 * w, .09 * w, .07), 'dark')
def canisters(S, y, z, k=1.0, x=0, n=2):
    for sd in (1, -1):
        for i in range(n):
            for j in range(2): S.box((sd * (x + .9 * k), y + (i - (n - 1) / 2) * .95 * k + sd * 1.05 * k * (x == 0), z + (.6 + j * .92) * k), (4.6 * k, .82 * k, .82 * k), 'sup', ry=-sd * 22, bev=.07 * k); S.box((sd * (x + 3.1 * k), y + (i - (n - 1) / 2) * .95 * k + sd * 1.05 * k * (x == 0), z + (1.5 + j * .92) * k), (.12 * k, .7 * k, .7 * k), 'panel', ry=-sd * 22)
        S.box((sd * (x + 1.0 * k), y + sd * 1.05 * k * (x == 0), z - .3 * k), (3 * k, 1.9 * k * n / 2, .9 * k), 'dark')
def crane(S, x, y, z, h, reach, ang, k=1.0, mat='sup'):
    S.cyl((x, y, z), (x, y, z + h), .55 * k, .4 * k, mat, 10); e = Vector((x + math.cos(R(ang)) * reach, y + math.sin(R(ang)) * reach, z + h + reach * .18)); p = Vector((x, y, z + h * .9)); n = (e - p); s = Vector((-n.y, n.x, 0)).normalized() * .35 * k; u = Vector((0, 0, .7 * k))
    for o in (s, -s, u): S.cyl(p + o, e + o * .3, .09 * k, .06 * k, mat, 5)
    m = 8
    for i in range(m):
        for o, q in ((s, -s), (-s, u), (u, s)): S.cyl(p + n * i / m + o * (1 - .7 * i / m), p + n * (i + 1) / m + q * (1 - .7 * (i + 1) / m), .05 * k, .05 * k, mat, 4, False)
    S.cyl(e, e - Vector((0, 0, h * .5)), .04 * k, .04 * k, 'dark', 4); S.box(e - Vector((0, 0, h * .5)), (.4 * k, .4 * k, .5 * k), 'yellow'); S.box((x, y, z + h * .55), (1.5 * k, 1.5 * k, 1.8 * k), 'panel', bev=.08)
def clutter(S, seed, areas, k=1.0):
    r = random.Random(seed)
    for x0, x1, y0, y1, z, n in areas:
        for _ in range(n): h = r.uniform(.4, 1.0) * k; S.box((r.uniform(x0, x1), r.uniform(y0, y1), z + h / 2), (r.uniform(.5, 1.3) * k, r.uniform(.5, 1.3) * k, h), r.choice(['sup', 'panel', 'sup', 'dark']), bev=.04)
def hangar(S, y, w, z, h, n=2):
    for i in range(n):
        x = (i - (n - 1) / 2) * w; S.box((x, y - .02, z + h / 2), (w * .9, .14, h), 'panel')
        for r in range(9): S.box((x, y - .12, z + h * (r + .5) / 9), (w * .88, .08, .06), 'dark')
        S.box((x, y - .1, z + h + .15), (w * .98, .35, .3), 'sup', bev=.04)
Obj.rail = lambda s, pts, h=1.0, step=2.0: rail_(s, pts, h, step)
def rail_(RL, pts, k=1.0, step=2.0):
    h = 1.05 * k; step *= k
    for a, b in zip(pts, pts[1:]):
        a, b = Vector(a), Vector(b); n = max(1, round((b - a).length / step))
        for i in range(3): z = Vector((0, 0, h * (i + 1) / 3)); RL.cyl(a + z, b + z, .022 * k, .022 * k, 'rail', 3, False)
        for i in range(n): p = a + (b - a) * i / n; RL.cyl(p, p + Vector((0, 0, h)), .032 * k, .032 * k, 'rail', 4, False)
# moving weapons: Turret_<id> yaws, Barrel_<id> elevates/recoils
def gun(i, y, z, k=1.0, x=0, barrels=1, face=1):
    f = face; T = Obj(f'Turret_{i}', (x, y, z)); T.cyl((0, 0, -.2 * k), (0, 0, .35 * k), 2 * k, 1.95 * k, 'dark', 20); fp = lambda P: [(a * k, b * k) for a, b in P]
    T.loft(fp([(-1.7, -2.4), (1.7, -2.4), (1.9, .6), (1.1, 2.6), (-1.1, 2.6), (-1.9, .6)]), fp([(-1.15, -1.9), (1.15, -1.9), (1.2, .1), (.6, 1.0), (-.6, 1.0), (-1.2, .1)]), .35 * k, 2.55 * k, 'sup', 'sup', .1 * k); T.box((0, -1.2 * k, 2.6 * k), (.8 * k, .8 * k, .16 * k), 'panel', bev=.03)
    G = Obj(f'Barrel_{i}', (x, y + 1.3 * k, z + 1.35 * k)); G.box((0, .35 * k, 0), (.8 * k * barrels ** .5, 1.6 * k, .85 * k), 'dark', bev=.08 * k)
    for b in range(barrels): q = (b - (barrels - 1) / 2) * .6 * k; G.cyl((q, k, 0), (q, 3.2 * k, 0), .27 * k / barrels ** .4, .22 * k / barrels ** .4, 'steel', 12); G.cyl((q, 3.2 * k, 0), (q, 7.4 * k, 0), .17 * k, .14 * k, 'steel', 12); G.cyl((q, 7.2 * k, 0), (q, 7.75 * k, 0), .2 * k, .2 * k, 'steel', 12)
def ciws(i, y, z, x=0, k=1.0):
    T = Obj(f'Turret_ciws{i}', (x, y, z)); T.cyl((0, 0, 0), (0, 0, .4 * k), .95 * k, .9 * k, 'sup', 14); T.box((0, 0, .95 * k), (1.5 * k, 1.2 * k, 1.1 * k), 'sup', bev=.08 * k, taper=.9); T.cyl((0, -.1 * k, 1.7 * k), (0, -.1 * k, 2.7 * k), .62 * k, .62 * k, 'dome', 14); T.dome((0, -.1 * k, 2.7 * k), .62 * k, 'dome', 14, 5, 0); T.box((0, -.75 * k, 1.3 * k), (.9 * k, .5 * k, .9 * k), 'panel', bev=.05)
    G = Obj(f'Barrel_ciws{i}', (x, y + .3 * k, z + 1.35 * k)); G.cyl((0, 0, 0), (0, .9 * k, 0), .28 * k, .26 * k, 'dark', 10)
    for q in range(6): a = q * math.pi / 3; G.cyl((.11 * k * math.cos(a), .8 * k, .11 * k * math.sin(a)), (.11 * k * math.cos(a), 2.3 * k, .11 * k * math.sin(a)), .045 * k, .045 * k, 'steel', 5)
def battery(i, y, z, k=1.0, barrels=3, barb=1.0):                                                    # big-gun armoured turret
    T = Obj(f'Turret_{i}', (0, y, z)); T.cyl((0, 0, -barb), (0, 0, .5 * k), 5.6 * k, 5.6 * k, 'sup', 28); fp = lambda P: [(a * k, b * k) for a, b in P]
    T.loft(fp([(-4.3, -8.2), (4.3, -8.2), (6.2, -5), (6.2, 2.4), (4.6, 6.6), (-4.6, 6.6), (-6.2, 2.4), (-6.2, -5)]), fp([(-3.9, -7.7), (3.9, -7.7), (5.6, -4.8), (5.6, 1.7), (4.1, 4.4), (-4.1, 4.4), (-5.6, 1.7), (-5.6, -4.8)]), .5 * k, 4.1 * k, 'sup', 'sup', .16 * k)
    for sd in (1, -1): T.box((sd * 6.3 * k, -4.2 * k, 3.1 * k), (1.6 * k, 1.3 * k, 1.0 * k), 'sup', bev=.1); T.box((sd * 6.9 * k, -3.5 * k, 3.1 * k), (.6 * k, .1, .6 * k), 'dark'); T.box((sd * 2.6 * k, -2 * k, 4.2 * k), (1.2 * k, 1.2 * k, .3 * k), 'panel', bev=.06); T.rail_ = 0
    T.box((0, -8.1 * k, 2.2 * k), (1.1 * k, .2, 2.0 * k), 'panel'); ladderpts = [(1.8 * k, -8.05 * k, (1 + i_ * .4) * k) for i_ in range(7)]; [T.box(p, (.6 * k, .12, .07), 'steel') for p in ladderpts]
    G = Obj(f'Barrel_{i}', (0, y + 5.2 * k, z + 2.35 * k))
    for b in range(barrels): q = (b - (barrels - 1) / 2) * 2.75 * k * (3 / max(3, barrels)); G.cyl((q, -.5 * k, 0), (q, 2.0 * k, 0), 1.15 * k, .8 * k, 'dark', 14); G.cyl((q, 1.8 * k, 0), (q, 7 * k, 0), .62 * k, .5 * k, 'sup', 14); G.cyl((q, 7 * k, 0), (q, 17.5 * k, 0), .46 * k, .34 * k, 'sup', 14); G.cyl((q, 17.3 * k, 0), (q, 18 * k, 0), .42 * k, .42 * k, 'dark', 14)
def jet(S, x, y, z, a, k=1.0, fold=False):                                                           # parked strike fighter (original generic shape)
    mx = Matrix.Translation((x, y, z)) @ Matrix.Rotation(R(a), 4, 'Z') @ Matrix.Scale(k, 4); sec = [(8.2, .06, .05, 2.0), (6.6, .45, .42, 2.05), (4.8, .75, .7, 2.1), (2.5, 1.15, .85, 2.1), (-1, 1.5, .85, 2.05), (-5, 1.45, .75, 2.05), (-7.4, 1.15, .55, 2.05)]; n = 10; V = []; F = []
    for yy, w, h, zz in sec: V += [(w * math.copysign(abs(math.cos(2 * math.pi * i / n)) ** .8, math.cos(2 * math.pi * i / n)), yy, zz + h * math.sin(2 * math.pi * i / n)) for i in range(n)]
    for s in range(len(sec) - 1): F += [(s * n + i, s * n + n + i, s * n + n + (i + 1) % n, s * n + (i + 1) % n) for i in range(n)]
    S.add(V, F + [tuple((len(sec) - 1) * n + i for i in range(n))], ['jet'] * len(F) + ['soot'], mx); S.add([(-.34, 5.4, 2.6), (.34, 5.4, 2.6), (.42, 3.9, 2.85), (-.42, 3.9, 2.85), (0, 4.6, 3.35), (0, 2.6, 3.1)], [(0, 1, 4), (1, 2, 5, 4), (4, 5, 3, 0)], 'glass', mx)
    for sd in (1, -1):
        def slab(P, t, m='jet'): S.add([(sd * p[0], p[1], p[2] + t) for p in P] + [(sd * p[0], p[1], p[2] - t) for p in P], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], m, mx)
        if fold: slab([(1.2, 2.2, 2.1), (3.1, .4, 2.15), (3.1, -3.0, 2.15), (1.2, -3.6, 2.1)], .09); slab([(3.1, .4, 2.15), (3.4, -.6, 4.4), (3.4, -2.6, 4.4), (3.1, -3, 2.15)], .06)
        else: slab([(1.2, 2.4, 2.1), (5.6, -1.6, 2.1), (5.6, -3.0, 2.1), (1.2, -3.6, 2.1)], .08)
        slab([(1.0, -5.2, 2.05), (3.4, -7.2, 2.05), (3.4, -8.2, 2.05), (1.0, -7.6, 2.05)], .06); slab([(1.0, -3.8, 2.5), (1.9, -6.3, 4.6), (1.9, -7.4, 4.6), (1.0, -7.0, 2.5)], .06); S.cyl(mx @ Vector((sd * 1.7, -2.0, 1.8)), mx @ Vector((sd * 1.9, -2.0, .4)), .09, .09, 'steel', 5); S.cyl(mx @ Vector((sd * 1.75, -2, .42)), mx @ Vector((sd * 2.05, -2, .42)), .42 * k, .42 * k, 'rubber', 10)
        S.cyl(mx @ Vector((sd * 3.6, .4, 1.8)), mx @ Vector((sd * 3.6, -2.8, 1.8)), .13 * k, .13 * k, 'white', 6) if not fold else None
    S.cyl(mx @ Vector((0, 4.6, 1.5)), mx @ Vector((0, 4.7, .35)), .08, .08, 'steel', 5); S.cyl(mx @ Vector((-.14, 4.7, .36)), mx @ Vector((.14, 4.7, .36)), .34 * k, .34 * k, 'rubber', 8)
def helo(S, x, y, z, a, k=1.0):
    mx = Matrix.Translation((x, y, z)) @ Matrix.Rotation(R(a), 4, 'Z') @ Matrix.Scale(k, 4); sec = [(4.6, .3, .3, 1.5), (3.9, .85, .75, 1.6), (2.4, 1.15, 1.1, 1.8), (-1.4, 1.15, 1.1, 1.85), (-3, .7, .7, 2.1), (-8, .22, .28, 2.5)]; n = 10; V = []; F = []
    for yy, w, h, zz in sec: V += [(w * math.cos(2 * math.pi * i / n), yy, zz + h * math.sin(2 * math.pi * i / n)) for i in range(n)]
    for s in range(len(sec) - 1): F += [(s * n + i, s * n + n + i, s * n + n + (i + 1) % n, s * n + (i + 1) % n) for i in range(n)]
    mt = ['glass' if s == 1 and 1 <= i <= 4 else 'jet' for s in range(len(sec) - 1) for i in range(n)]; S.add(V, F, mt, mx); S.box(mx @ Vector((0, .2, 3.15)), (1.3 * k, 3.2 * k, .7 * k), 'jet', rz=a, bev=.1); S.cyl(mx @ Vector((0, .3, 3.3)), mx @ Vector((0, .3, 4.0)), .16, .12, 'dark', 8)
    for b in range(4): S.box(mx @ (Matrix.Rotation(R(45 + b * 90), 4, 'Z') @ Vector((0, 3.6, 0)) + Vector((0, .3, 3.95))), (.38 * k, 7 * k, .05), 'dark', rz=a + 45 + b * 90)
    S.box(mx @ Vector((0, -8.1, 3.4)), (.16, 1.0 * k, 2.0 * k), 'jet', rz=a); S.box(mx @ Vector((.25, -8.1, 3.8)), (.05, .2, 2.4 * k), 'dark', rz=a)
    for sd in (1, -1): S.cyl(mx @ Vector((sd * 1.2, 2, .35)), mx @ Vector((sd * 1.45, 2, .35)), .35, .35, 'rubber', 8)

# ---------------------------------------------------------------- finish: mesh -> atlas -> bake -> GLB
def nodes(name, mode, img):
    c, rough, metal, tint, bump, rust = SRC[name]; rust *= CFG['rust']; mt = mats[name]; mt.use_nodes = True; nt = mt.node_tree; nt.nodes.clear(); N, K = nt.nodes, nt.links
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
    br = n('ShaderNodeTexBrick'); K.new(vec, br.inputs['Vector']); br.inputs['Scale'].default_value = 1; br.inputs['Mortar Size'].default_value = .035; br.inputs['Mortar Smooth'].default_value = .6; br.inputs['Brick Width'].default_value = CFG['plate'][0] if name in ('hull', 'anti', 'boot', 'deck', 'heli') else {'wood': 5, 'tile': 1.5, 'brick': .8, 'roof': .5}.get(name, CFG['plate'][2]); br.inputs['Row Height'].default_value = CFG['plate'][1] if name in ('hull', 'anti', 'boot') else {'wood': .32, 'tile': 1.0, 'brick': .3, 'roof': 60}.get(name, CFG['plate'][3])
    seam = br.outputs['Fac']; big = noise(geo.outputs['Position'], .35, 5); fine = noise(geo.outputs['Position'], 6, 3)
    if mode == 'normal':                                                                      # weld seams + plates pushed in between the frames ("hungry horse")
        fr = math_('ABSOLUTE', math_('SINE', math_('MULTIPLY', u, math.pi / 1.5))); dent = math_('MULTIPLY', math_('MULTIPLY', fr, noise(geo.outputs['Position'], .8, 1)), vert)
        h = math_('ADD', math_('MULTIPLY', seam, .03), math_('SUBTRACT', math_('MULTIPLY', fine, .008 if name in ('deck', 'heli') else .002), math_('MULTIPLY', dent, .05 if name in ('hull', 'anti', 'boot') else .02)))
        b = n('ShaderNodeBump'); b.inputs['Strength'].default_value = 1; b.inputs['Distance'].default_value = bump; K.new(h, b.inputs['Height']); bs = n('ShaderNodeBsdfDiffuse'); K.new(b.outputs[0], bs.inputs['Normal'])
        out = n('ShaderNodeOutputMaterial'); K.new(bs.outputs[0], out.inputs[0])
    else:
        ao = n('ShaderNodeAmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = CFG['ao']; aof = math_('POWER', ao.outputs['AO'], 1.15)
        streak = noise(comb(math_('MULTIPLY', u, 1.7), math_('MULTIPLY', Z, .09)), 1, 5); spots = noise(geo.outputs['Position'], .22, 3)
        rm = math_('MULTIPLY', math_('MULTIPLY', ramp(streak, .56, .74), ramp(spots, .44, .62)), math_('MULTIPLY', vert, .75 * rust)); edge = math_('MULTIPLY', math_('SUBTRACT', 1.0, ramp(ao.outputs['AO'], .35, .8)), .35 * rust)
        if mode == 'albedo':
            col = c
            if name == 'heli':                                                                # landing circle, line-up line, deck edge
                band = lambda v, w: math_('LESS_THAN', math_('ABSOLUTE', v), w); tot = None
                for (hx, hy, hr, line) in CFG['heli']:
                    xx = math_('SUBTRACT', X, hx); yy = math_('SUBTRACT', Y, hy); rr = math_('SQRT', math_('ADD', math_('MULTIPLY', xx, xx), math_('MULTIPLY', yy, yy))); m1 = math_('ADD', band(math_('SUBTRACT', rr, hr), .035 * hr), band(math_('SUBTRACT', rr, hr * .26), .026 * hr)); m2 = math_('ADD', math_('MULTIPLY', band(xx, .024 * hr), band(yy, hr * (1.9 if line else .8))), math_('MULTIPLY', band(yy, .024 * hr), band(xx, hr * 1.2))); s_ = math_('ADD', m1, m2); tot = s_ if tot is None else math_('ADD', tot, s_)
                for (x0, y0, x1, y1, w, dash) in CFG.get('lines', []):                                  # painted deck lines
                    ln = math.hypot(x1 - x0, y1 - y0); dx, dy = (x1 - x0) / ln, (y1 - y0) / ln; ax, ay = math_('SUBTRACT', X, x0), math_('SUBTRACT', Y, y0); al = math_('ADD', math_('MULTIPLY', ax, dx), math_('MULTIPLY', ay, dy)); pr = math_('SUBTRACT', math_('MULTIPLY', ax, dy), math_('MULTIPLY', ay, dx)); s_ = math_('MULTIPLY', band(pr, w), band(math_('SUBTRACT', al, ln / 2), ln / 2)); s_ = math_('MULTIPLY', s_, math_('GREATER_THAN', math_('SINE', math_('MULTIPLY', al, 2 * math.pi / dash)), 0)) if dash else s_; tot = s_ if tot is None else math_('ADD', tot, s_)
                if tot is not None: col = mix(c, (.62, .62, .6), math_('MULTIPLY', math_('MINIMUM', tot, 1.0), math_('ADD', .55, math_('MULTIPLY', big, .5))))
            col = mix(col, tuple(v * .72 for v in c) if name != 'heli' else (.05, .055, .06), math_('MULTIPLY', ramp(big, .42, .72), .42)); col = mix(col, tuple(min(1, v * 1.12 + .01) for v in c), math_('MULTIPLY', ramp(fine, .5, .75), .18 if name != 'heli' else 0))
            if name in ('hull', 'boot'): col = mix(col, (.5, .47, .4) if tint else (.16, .15, .13), math_('MULTIPLY', math_('SUBTRACT', 1.0, ramp(math_('ADD', Z, math_('MULTIPLY', big, 1.6)), 1.0, 2.6)), .4))        # salt / slime near the waterline
            col = mix(col, tuple(v * .35 for v in c), math_('MULTIPLY', seam, .5)); col = mix(col, (.85, .24, .06) if tint else (.23, .085, .03), rm); col = mix(col, (.42, .17, .07) if tint else (.12, .06, .035), edge)   # tinted parts get multiplied by the paint, so their rust is baked brighter
            dk_ = n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); dk_.inputs[0].default_value = .6; K.new(col, dk_.inputs[6]) if not isinstance(col, tuple) else None; K.new(aof, dk_.inputs[7]); val = dk_.outputs[2]
        else:
            rg = math_('ADD', math_('ADD', rough, math_('MULTIPLY', math_('SUBTRACT', big, .5), .35)), math_('MULTIPLY', rm, .4), True); q = n('ShaderNodeCombineColor'); K.new(aof, q.inputs[0]); K.new(rg, q.inputs[1]); K.new(math_('MULTIPLY', math_('SUBTRACT', 1.0, rm), metal), q.inputs[2]); val = q.outputs[0]
        em = n('ShaderNodeEmission'); K.new(val, em.inputs[0]); out = n('ShaderNodeOutputMaterial'); K.new(em.outputs[0], out.inputs[0])
    t = n('ShaderNodeTexImage'); t.image = img; N.active = t
imgs = {}
def final(name, textured, col=(1, 1, 1), rough=1.0, metal=1.0):
    mt = bpy.data.materials.new(name); mt.use_nodes = True; nt = mt.node_tree; p = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); K = nt.links
    if textured:
        a, o_, nn = [nt.nodes.new('ShaderNodeTexImage') for _ in range(3)]; a.image, o_.image, nn.image = imgs['albedo'], imgs['orm'], imgs['normal']; K.new(a.outputs[0], p.inputs['Base Color'])
        s = nt.nodes.new('ShaderNodeSeparateColor'); K.new(o_.outputs[0], s.inputs[0]); K.new(s.outputs[1], p.inputs['Roughness']); K.new(s.outputs[2], p.inputs['Metallic']); nm = nt.nodes.new('ShaderNodeNormalMap'); K.new(nn.outputs[0], nm.inputs['Color']); K.new(nm.outputs[0], p.inputs['Normal'])
    else: p.inputs['Base Color'].default_value = (*col, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    return mt

def dilate(im, it=8):
    """Grow baked texels into the empty gaps (all objects at once, so no island ever overwrites a neighbour) and make the image opaque."""
    import numpy as np
    n = im.size[0]; a = np.empty(n * n * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(n, n, 4); m = a[..., 3] > .5; c = a[..., :3] * m[..., None]; mean = c[m].mean(0)
    for _ in range(it):
        S = np.zeros_like(c); W = np.zeros(m.shape, np.float32)
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)): S += np.roll(c, (dx, dy), (0, 1)); W += np.roll(m, (dx, dy), (0, 1))
        g = ~m & (W > 0); c[g] = S[g] / W[g][:, None]; m |= g
    c[~m] = mean; a[..., :3] = c; a[..., 3] = 1; im.pixels.foreach_set(a.ravel()); im.update()
def finish(out, res, texed=None, normal=True, quality=80):
    """Mesh every Obj, unwrap into one atlas, bake albedo/ORM/normal, swap in game materials, write GLB."""
    tmp = os.path.dirname(os.path.abspath(out)); base = os.path.basename(out)[:-4]; objs = [o.done() for o in OBJS if len(o.bm.faces)]; tex = [o for o in objs if not o.name.startswith('Rails')]; print(base, 'tris', sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons), flush=True)
    big = max(tex, key=lambda o: len(o.data.polygons)); [o.data.uv_layers.new(name='UVMap') for o in tex]
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in tex]; bpy.context.view_layer.objects.active = big
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=R(60), island_margin=0.0, area_weight=.2, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin_method='ADD', margin=1.4 / res * 1.7, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.use_denoising = False; used = {NAMES[p.material_index] for o in tex for p in o.data.polygons}
    for mode in ('albedo', 'orm', 'normal')[:3 if normal else 2]:
        t0 = time.time(); im = bpy.data.images.new(base + '_' + mode, res, res, alpha=True); im.generated_color = (0, 0, 0, 0); im.colorspace_settings.name = 'sRGB' if mode == 'albedo' else 'Non-Color'; imgs[mode] = im
        for n in used: nodes(n, mode, im)
        scene.cycles.samples = 4 if mode == 'normal' else 10
        for i, o in enumerate(tex): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='NORMAL' if mode == 'normal' else 'EMIT', use_clear=i == 0, margin=0)
        dilate(im); im.filepath_raw = f'{tmp}/{base}_{mode}.png'; im.file_format = 'PNG'; im.save(); print(' baked', mode, round(time.time() - t0), 's', flush=True)
    F = [final('Paint', True), final('Fixed', True), final('Glass', False, (.012, .022, .03), .06, .7), final('Rail', False, (.4, .42, .44), .5, .3)]
    for o in objs:
        ix = [2 if NAMES[p.material_index] == 'glass' else 3 if NAMES[p.material_index] == 'rail' else 0 if SRC[NAMES[p.material_index]][3] else 1 for p in o.data.polygons]; o.data.materials.clear(); us = sorted(set(ix)); [o.data.materials.append(F[k]) for k in us]
        for p, k in zip(o.data.polygons, ix): p.material_index = us.index(k)
    export(out, quality)
def export(out, quality=80, attrs=False):
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_image_format='WEBP', export_image_quality=quality, export_animations=False, export_attributes=attrs, use_selection=True); print('wrote', out, os.path.getsize(out) // 1024, 'KB', flush=True)
