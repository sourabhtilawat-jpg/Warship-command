# Sea monsters: sculpted as smooth-blended distance fields -> dense mesh -> light game mesh with the dense skin baked on.
#   python3 tools/blender/monsters.py <kraken|serpent|angler|crab|manta> <out.glb> [bakeRes]
# Frame as the ships (Y forward, Z up, waterline 0, metres at the creature's real size). Extra vertex attribute _LIMB = (t along limb, phase, strength) drives the
# in-game wriggle; the ORM map's blue channel is a bioluminescence mask (these are never metal).
from kit import *
import numpy as np
from skimage.measure import marching_cubes
from mathutils.kdtree import KDTree
name, OUT = sys.argv[1], sys.argv[2]; RES = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
rnd = random.Random(5); N_ = 300                                                              # cells along the longest side
class Field:
    def __init__(s, lo, hi):
        s.lo, s.hi = np.array(lo, float), np.array(hi, float); s.h = max(s.hi - s.lo) / N_; s.n = np.ceil((s.hi - s.lo) / s.h).astype(int) + 1; s.ax = [np.float32(s.lo[i] + np.arange(s.n[i]) * s.h) for i in range(3)]; s.d = np.full(s.n, 9e3, np.float32)
    def box(s, lo, hi):
        a = [max(0, int((lo[i] - s.lo[i]) / s.h)) for i in range(3)]; b = [min(s.n[i], int((hi[i] - s.lo[i]) / s.h) + 2) for i in range(3)]; return (tuple(slice(p, q) for p, q in zip(a, b)), s.ax[0][a[0]:b[0], None, None], s.ax[1][None, a[1]:b[1], None], s.ax[2][None, None, a[2]:b[2]]) if all(q > p for p, q in zip(a, b)) else (None,) * 4
    def put(s, sl, v, k, sub=False):
        c = s.d[sl]
        if sub: v = -v; h = np.clip(.5 - .5 * (c - v) / k, 0, 1); s.d[sl] = c * (1 - h) + v * h + k * h * (1 - h)
        else: h = np.clip(.5 + .5 * (c - v) / k, 0, 1); s.d[sl] = c * (1 - h) + v * h - k * h * (1 - h)
    def cap(s, a, b, ra, rb, k=1.0, sub=False, flat=1.0):                                           # rounded cone, optional vertical flattening
        a, b = np.array(a, float), np.array(b, float); m = max(ra, rb) + 3 * k; sl, X, Y, Z = s.box(np.minimum(a, b) - m, np.maximum(a, b) + m)
        if sl is None: return
        ab = b - a; t = np.clip(((X - a[0]) * ab[0] + (Y - a[1]) * ab[1] + (Z - a[2]) * ab[2]) / max(1e-9, ab @ ab), 0, 1); s.put(sl, np.sqrt((X - a[0] - t * ab[0]) ** 2 + (Y - a[1] - t * ab[1]) ** 2 + ((Z - a[2] - t * ab[2]) / flat) ** 2) - (ra + (rb - ra) * t), k, sub)
    def ell(s, c, r, k=1.0, sub=False, rx=0, rz=0):
        c, r = np.array(c, float), np.array(r, float); m = max(r) + 3 * k; sl, X, Y, Z = s.box(c - m, c + m)
        if sl is None: return
        X, Y, Z = X - c[0], Y - c[1], Z - c[2]; ca, sa = math.cos(R(rz)), math.sin(R(rz)); X, Y = X * ca + Y * sa, -X * sa + Y * ca; ca, sa = math.cos(R(rx)), math.sin(R(rx)); Y, Z = Y * ca + Z * sa, -Y * sa + Z * ca
        q = np.sqrt((X / r[0]) ** 2 + (Y / r[1]) ** 2 + (Z / r[2]) ** 2); g = np.sqrt((X / r[0] ** 2) ** 2 + (Y / r[1] ** 2) ** 2 + (Z / r[2] ** 2) ** 2); s.put(sl, q * (q - 1) / np.maximum(g, 1e-6), k, sub)
    def tube(s, P, k=.8, flat=1.0):
        for a, b in zip(P, P[1:]): s.cap(a[:3], b[:3], a[3], b[3], k, flat=flat)
    def mesh(s, nm):
        v, f, _, _ = marching_cubes(s.d, 0.0, spacing=(s.h,) * 3); v += s.lo; me = bpy.data.meshes.new(nm); me.from_pydata(v.tolist(), [], f.tolist()); me.update(); V_ = v[f]; vol = np.einsum('ij,ij->i', V_[:, 0], np.cross(V_[:, 1], V_[:, 2])).sum(); (me.flip_normals() if vol < 0 else None); print('outward volume', round(float(abs(vol)) / 6), flush=True); o = bpy.data.objects.new(nm, me); scene.collection.objects.link(o); print(nm, len(f), 'tris', flush=True); return o
def spline(P, n=8):                                                                                # Catmull-Rom through (x,y,z,r)
    P = [np.array(p, float) for p in P]; Q = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]; out = []
    for i in range(1, len(Q) - 2):
        a, b, c, d = Q[i - 1:i + 3]
        for j in range(n): t = j / n; q = .5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); q[3] = max(.12, q[3]); out.append(q)
    return out + [P[-1]]
LIMB = []                                                                                          # (point, t, phase, strength)
def limb(P, phase, strength=1.0, t0=0.0): [LIMB.append((p[:3], t0 + (1 - t0) * i / (len(P) - 1), phase, strength)) for i, p in enumerate(P)]
def still(*pts): [LIMB.append((p, 0, 0, 0)) for p in pts]
X = Obj('Parts'); SKIN = {}
def spike(p, d, h, w, mat='bone', n=7, bend=.25):                                                      # curved horn / tooth
    p, d = Vector(p), Vector(d).normalized(); up = Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((0, 1, 0)); c = p; r = w; m = 4
    for i in range(m): t1 = (i + 1) / m; e = p + d * h * t1 + up * h * bend * t1 * t1; X.cyl(c, e, r, w * (1 - t1) + .01 * w, mat, n, False); c = e; r = w * (1 - t1) + .01 * w
def eye(c, d, r, slit=True):
    c, d = Vector(c), Vector(d).normalized(); X.dome(tuple(c), r, 'eye', 20, 12, -1); q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    for s_, m, off in (((.62, .62), 'iris', .80), ((.17 if slit else .3, .5 if slit else .3), 'pupil', .86)):
        V = [(r * s_[0] * math.cos(2 * math.pi * i / 18), r * s_[1] * math.sin(2 * math.pi * i / 18), r * (off + .1 - .12 * (math.hypot(s_[0] * math.cos(2 * math.pi * i / 18), s_[1] * math.sin(2 * math.pi * i / 18)) / .62) ** 2)) for i in range(18)] + [(0, 0, r * (off + .235))]; X.add(V, [(i, (i + 1) % 18, 18) for i in range(18)], m, Matrix.Translation(c) @ q)
def fin(P, Q, mat='web'):                                                                              # membrane strip between two polylines
    for i in range(len(P) - 1): X.add([P[i], P[i + 1], Q[i + 1], Q[i]], [(0, 1, 2, 3)], mat)

M('bone', (.62, .55, .42), .38, 0, False, .2, 0); M('web', (.1, .2, .2), .4, 0, False, .4, 0); M('eye', (.9, .55, .08), .08, 0, False, 0, 0); M('iris', (.95, .3, .03), .06, 0, False, 0, 0); M('pupil', (.004, .004, .004), .05, 0, False, 0, 0); M('sucker', (.75, .42, .42), .35, 0, False, .2, 0); M('skin', (1, 1, 1), .4); M('flesh', (.42, .05, .05), .25, 0, False, .3, 0)
NAMES[:] = list(SRC); [mats.setdefault(n, bpy.data.materials.new(n)) for n in NAMES]

def kraken():
    F = Field((-49, -47, -9), (49, 49, 42)); SKIN.update(top=(.20, .045, .06), bot=(.55, .30, .27), pat=(.07, .012, .03), glow=(.7, .3, 1), z0=-2, z1=16, cell=.55, spot=.16); LO = 17000
    for c, r, rx in (((0, 3, 5), (11, 11, 7.5), 0), ((0, 1, 13), (10.4, 10.2, 9), 0), ((0, -5, 22), (10.6, 10, 11), 25), ((0, -11, 31), (8, 7.4, 9), 32)): F.ell(c, r, 4, rx=rx)
    F.cap((0, -13, 33), (0, -17.5, 40), 5, .8, 3); [F.ell((sd * 8.5, -14, 32), (6, 1.1, 6.5), 1.6, rx=32, rz=sd * 12) for sd in (1, -1)]
    for sd in (1, -1): F.ell((sd * 8.6, 7.4, 13.4), (3.2, 3.2, 3.0), 1.2); F.cap((sd * 4.6, 11.0, 16.2), (sd * 11.6, 5.4, 17.4), 1.3, 1.0, 1.2); F.ell((sd * 9.3, 8.6, 13.0), (2.2, 2.2, 1.7), .5, True); eye((sd * 8.5, 7.7, 13.1), (sd * .75, .66, .05), 2.25)
    for i in range(9): z = 18 + i * 2; F.cap((-3 + rnd.random() * 6, 5.4 - i * 1.25, z), (-3 + rnd.random() * 6, 5 - i * 1.3, z + 1.5), .7, .5, 1.2)
    F.ell((0, 13.4, 2.6), (4.2, 3.2, 3.4), 1.4); F.ell((0, 16.2, 2.6), (2.7, 2.6, 2.2), .8, True); spike((0, 14.4, 4.6), (0, 1, -.45), 4.6, 1.7, 'pupil', 10, -.35); spike((0, 14.2, 1.0), (0, 1, .35), 3.6, 1.5, 'pupil', 10, .2); still((0, 0, 10), (0, -10, 28), (0, 12, 4), (8, 8, 13), (-8, 8, 13), (0, 6, 20), (0, -17, 39))
    for i in range(8):
        a = R(22 + i * 45); hgt = (21, 12, 17, 9, 11, 15, 10, 24)[i]; rch = (39, 43, 37, 44, 43, 38, 44, 39)[i]; ca, sa = math.sin(a), math.cos(a); tw = 1 if i % 2 else -1; P = []
        for r, z, s, w in ((6, 3, 0, 4.3), (13, 3.5 + hgt * .12, 0, 3.7), (rch * .46, hgt * .82, 1.5, 3.1), (rch * .62, hgt * .92, 3, 2.6), (rch * .8, hgt * .5, 3, 2.05), (rch * .95, hgt * .3 + 1, 0, 1.55), (rch * 1.04, hgt * .5 + 2.6, -4.5, 1.1), (rch * .97, hgt * .62 + 5.2, -7.6, .75), (rch * .88, hgt * .55 + 4.2, -7.4, .5), (rch * .87, hgt * .5 + 2.4, -5, .3)): P.append((ca * r + sa * s * tw, sa * r - ca * s * tw, z, w))
        S = spline(P, 7); F.tube(S, .5); limb(S, i * 1.7, 1)
        for j in range(8, len(S) - 6, 2):                                                          # two rows of suckers on the inner/lower side
            p, q = Vector(S[j][:3]), Vector(S[j + 1][:3]); d = (q - p).normalized(); side = d.cross(Vector((0, 0, 1))).normalized(); dn = side.cross(d).normalized() * -1; dn = dn if dn.z < 0 or j > 45 else dn; w = S[j][3]
            for sd in (1, -1): n_ = (dn * .82 + side * sd * .57).normalized(); c = p + n_ * w * .93; X.cyl(c, c + n_ * w * .2, w * .33, w * .27, 'sucker', 9, False); X.cyl(c + n_ * w * .2, c + n_ * w * .07, w * .19, w * .1, 'flesh', 9)
    return F, LO
def serpent():
    F = Field((-13, -71, -9), (13, 78, 40)); SKIN.update(top=(.02, .10, .085), bot=(.50, .52, .30), pat=(.008, .03, .03), glow=(.2, .9, 1), z0=-.35, z1=.35, radial=True, cell=.9, spot=.1); LO = 17000
    B = spline([(3, -69, 2, .5), (6, -62, 4.5, 1.2), (4, -54, 9, 2.1), (-1, -46, 8, 3.0), (-6, -38, -1, 3.7), (-6, -30, 1, 4.2), (-2, -21, 11, 4.7), (4, -12, 10, 5.0), (7, -3, -1, 5.1), (5, 6, 1, 5.1), (0, 15, 8.5, 5.0), (-3, 24, 7, 4.9), (-2, 32, 3, 4.8), (0, 39, 7.5, 4.6), (0, 44, 16, 4.2), (0, 47.5, 24, 3.9), (0, 52, 30, 3.8), (0, 58, 32, 4.0)], 8); F.tube(B, 1.0); global SPINE; SPINE = B
    n = len(B); [LIMB.append((p[:3], .35 + .3 * (1 - i / n), 6 - i * .085, .55 * sm(n, n * .8, i))) for i, p in enumerate(B)]
    F.ell((0, 59.5, 32.2), (4.9, 6.2, 4.0), 1.6); F.ell((0, 66.5, 31.4), (3.5, 6.4, 2.5), 1.6, rx=-6); F.ell((0, 72, 30.6), (2.6, 3.0, 1.9), 1.2); [F.cap((sd * 1.8, 71.5, 32), (sd * 3.7, 61, 35.2), .8, 1.3, .9) for sd in (1, -1)]                     # skull, snout, brow
    F.cap((0, 58, 27.6), (0, 63.5, 25.0), 3.4, 2.7, 1.2); F.ell((0, 66.2, 23.6), (2.9, 5.4, 1.35), 1.2, rx=-24); F.ell((0, 66.8, 27.4), (2.5, 6.0, 1.5), .7, True, rx=-15); [F.cap((sd * 4.0, 58.5, 30), (sd * 3.3, 61.5, 27.0), 1.5, 1.2, 1) for sd in (1, -1)]
    for sd in (1, -1):
        F.ell((sd * 4.4, 62.4, 33.2), (1.2, 1.5, 1.1), .4, True); eye((sd * 3.75, 62.3, 33.1), (sd * .9, .42, .1), 1.45); spike((sd * 3.0, 57.5, 35), (sd * .35, -1, .42), 11, 1.15, 'bone', 9, .22); spike((sd * 4.4, 57.5, 32), (sd * .75, -1, .1), 6.5, .8, 'bone', 8, .1); [spike((sd * (3.4 - i * .1), 62 + i * 1.5, 34.6 - i * .35), (sd * .4, -.6, 1), 1.5, .4, 'bone', 6) for i in range(5)]
        for i in range(8): y = 62.6 + i * 1.42; w = 3.1 * (1 - max(0, (i - 2) / 6.5) ** 1.6) + .5; spike((sd * w, y, 29.7 - i * .06), (sd * .1, .08, -1), 2.3 if i in (5, 6) else 1.35, .36 if i in (5, 6) else .25, 'bone', 6, 0)
        for i in range(7): y = 62.4 + i * 1.34; w = 2.55 * (1 - max(0, (i - 2) / 6) ** 1.7) + .35; spike((sd * w, y, 25.2 - i * .48), (0, .1, 1), 1.9 if i == 5 else 1.1, .28, 'bone', 6, 0)
        P, Q = [], []                                                                           # frill behind the skull
        for i in range(7): a = R(-50 + i * 24); P.append((sd * 4.1 * math.cos(a), 56.5, 31.4 + 3.6 * math.sin(a))); q = 8.2 + (i % 2) * 1.8; Q.append((sd * q * math.cos(a), 52.0, 31.4 + (q - .6) * math.sin(a)))
        fin(P, Q); [spike(p, Vector(q) - Vector(p), (Vector(q) - Vector(p)).length * 1.06, .28, 'bone', 5, 0) for p, q in zip(P, Q)]
    P, Q = [], []                                                                               # dorsal sail with rays
    for i in range(6, len(B) - 12): p, q = Vector(B[i][:3]), Vector(B[i + 1][:3]); d = (q - p).normalized(); s_ = Vector((1, 0, 0)) - d * d.x; up = s_.cross(d).normalized(); up = up if (up.z > 0 or i > len(B) - 30) else -up; r = B[i][3]; h_ = r * (1.0 + .38 * (i % 3 == 0)) * (.75 + .35 * sm(10, 60, i)); P.append(tuple(p + up * r * .9)); Q.append(tuple(p + up * (r + h_) - d * r * .55)); (spike(P[-1], Vector(Q[-1]) - Vector(P[-1]), h_ * 1.12, .14 * r ** .5, 'bone', 5, 0) if i % 3 == 0 else None)
    fin(P, Q); return F, LO
def angler():
    F = Field((-20, -27, -13), (20, 25, 21)); SKIN.update(top=(.025, .035, .05), bot=(.16, .13, .11), pat=(.008, .01, .016), glow=(1, .75, .2), z0=-7, z1=6, cell=.42, spot=.12); LO = 14000
    F.ell((0, -1, 0), (12.6, 15.5, 10.6), 2); F.ell((0, -13, 1), (6.4, 11, 6), 5); F.cap((0, -16, 1), (0, -21.5, 1.4), 3.6, 2.0, 3); [F.cap((sd * 5, 10.5, 7.2), (sd * 9.8, 5, 6.4), 1.8, 1.8, 2) for sd in (1, -1)]
    F.ell((0, 9, -5.5), (12.2, 10.5, 5.2), 2.2, rx=8); F.ell((0, 14.5, .6), (10.4, 13, 5.6), 1.0, True, rx=9); F.ell((0, 6, 0), (7, 8, 3.5), 2, True)
    for sd in (1, -1): F.ell((sd * 9.2, 8.3, 8.4), (2.2, 2.2, 1.9), .8); F.ell((sd * 9.9, 9.5, 8.4), (1.5, 1.5, 1.2), .3, True); eye((sd * 9.3, 8.7, 8.4), (sd * .55, .8, .15), 1.5, False)
    for i in range(23):
        a = R(-92 + i * 184 / 22); x, y = 10.2 * math.sin(a), 6.2 + 9.4 * math.cos(a); big = 1 + .75 * (i % 3 == 0); jit = rnd.uniform(.8, 1.2); spike((x, y - .6, 5.0 - .022 * (y - 6) ** 2 + 1.5), (x * .02, .12, -1), 2.7 * big * jit, .42, 'bone', 6, -.05); spike((x * 1.02, y + 1.6, -4.0 + .015 * (y - 6) ** 2 - .4), (-x * .02, .1, 1), 3.1 * (1 + .7 * (i % 3 == 1)) * jit, .45, 'bone', 6, .05)
    S = spline([(0, 6.5, 9.4, 1.0), (0, 8.4, 14, .7), (0, 13, 18, .5), (0, 18.5, 18.6, .38), (0, 22.2, 16, .32), (0, 23, 13.6, .3)], 6); F.tube(S, .6); limb(S, 0, .7); F.ell((0, 23, 12.4), (1.0, 1.0, 1.1), .4); X.dome((0, 23.1, 12.0), 1.45, 'eye', 16, 10, -1); [LIMB.append(((0, 23, 11), 1, 0, .7))]; [spike((0, 23, 11.2), (math.sin(q), math.cos(q), -.9), 2.2, .13, 'web', 5, -.2) for q in range(0, 6)]
    still((0, 0, 0), (8, 8, 0), (-8, 8, 0), (0, 12, -6), (0, 8, 6), (10, 0, 0), (-10, 0, 0), (0, -8, 0), (9, 9, 8), (-9, 9, 8)); limb([(0, -12, 1), (0, -17, 1), (0, -22, 1.4), (0, -27, 1.5)], 1, .8)
    for i in range(9): spike((rnd.uniform(-.5, .5), 4 - i * 2.3, 10.4 - .04 * (i * 2.3 - 4) ** 2 * .8), (0, -.6, 1), 3.4 - i * .16, .42, 'bone', 6, 0)
    T = [(0, -20.5, 1.4 + z) for z in (-1.6, -.8, 0, .8, 1.6)]; Q = [(0, -26.6 + abs(z) * -.05, 1.4 + z * 4.2) for z in (-1.6, -.8, 0, .8, 1.6)]; fin(T, Q); [spike(p, Vector(q) - Vector(p), (Vector(q) - Vector(p)).length * 1.05, .2, 'bone', 5, 0) for p, q in zip(T, Q)]
    P = [(0, y, 9.6 - .05 * (y + 4) ** 2 * .5) for y in (0, -3, -6, -9, -12)]; fin(P, [(0, y - 2.6, z + 4.6 - abs(i - 1)) for i, (_, y, z) in enumerate(P)])
    for sd in (1, -1):
        P = [(sd * 11.4, -3 - i * 1.1, -1.4 + i * .5) for i in range(5)]; Q = [(sd * (17.6 - abs(i - 2) * .8), -6.5 - i * 2.0, -3.6 + i * 2.0) for i in range(5)]; fin(P, Q); [spike(p, Vector(q) - Vector(p), (Vector(q) - Vector(p)).length * 1.05, .22, 'bone', 5, 0) for p, q in zip(P, Q)]; limb([P[2], tuple((Vector(P[2]) + Vector(Q[2])) / 2), Q[2]], 2 + sd, .6)
        for i in range(18):
            a, e = R(rnd.uniform(75, 135)), R(rnd.uniform(-25, 50)); F.ell((sd * 12.4 * math.sin(a) * math.cos(e), -1 + 15.3 * math.cos(a) * math.cos(e), 10.4 * math.sin(e)), (.85, .85, .85), .9)
    return F, LO
def crab():
    F = Field((-40, -32, -14), (40, 54, 36)); SKIN.update(top=(.34, .05, .018), bot=(.62, .36, .2), pat=(.10, .012, .008), glow=(1, .5, .15), z0=1, z1=13, cell=.8, spot=.2); LO = 17000
    F.ell((0, -4, 11), (22, 16.5, 7.2), 2); F.ell((0, -5, 14), (17, 13, 5.6), 2.5); F.ell((0, 6, 9.5), (15, 9, 4.6), 2.5); F.ell((0, -4, 7), (15, 12, 4.5), 2)
    for i in range(15): a = R(-115 + i * 230 / 14); x, y = 21.2 * math.sin(a), -4 + 16 * math.cos(a); F.ell((x * .97, y * .97, 11.4), (2, 2, 1.6), 1.4); (spike((x, y, 11.6), (math.sin(a), math.cos(a) * .8, .25), 3.6 + (i % 2) * 1.4, 1.05, 'bone', 7, .12) if abs(i - 7) > 2 else None)
    for i in range(26): x, y = rnd.uniform(-14, 14), rnd.uniform(-15, 7); z = 13 + 6.4 * math.sqrt(max(0, 1 - (x / 18) ** 2 - ((y + 5) / 14.5) ** 2)); F.ell((x, y, z), (1.5, 1.5, 1.2), 1.2); (spike((x, y, z + .6), (x * .03, -.25, 1), rnd.uniform(1.8, 3.6), .75, 'bone', 7, 0) if i % 2 else None)
    still((0, 0, 10), (12, 0, 10), (-12, 0, 10), (0, -12, 10), (0, 8, 10), (16, -8, 12), (-16, -8, 12))
    for sd in (1, -1):
        F.cap((sd * 4.6, 12.4, 11.4), (sd * 5.6, 15.4, 16.6), .9, .7, .8); eye((sd * 5.7, 15.7, 17.8), (sd * .25, .95, .1), 1.6, False); [F.cap((sd * (1 + i * 1.1), 14, 9.4 - i * .3), (sd * (.4 + i * .9), 17, 7 - i * .5), .9, .5, .5) for i in range(3)]; limb([(sd * 4.6, 12.4, 11.4), (sd * 5.7, 15.7, 17.8)], sd, .35)
        for i in range(4):                                                                        # walking legs: three hard segments with knobbly joints
            a = R(100 + i * 21 - 30); dx, dy = sd * math.sin(a), math.cos(a) * 1.15; o_ = Vector((sd * 15.5, 2 - i * 5, 9)); kn = o_ + Vector((dx * 11, dy * 9, 8.4 - i * .6)); an = kn + Vector((dx * 7.2, dy * 6, -10)); ft = an + Vector((dx * 2.4, dy * 2.4, -11.5))
            F.cap(o_, kn, 2.7, 2.2, .7); F.ell(kn, (2.7, 2.7, 2.5), .6); F.cap(kn, an, 2.0, 1.5, .6); F.ell(an, (1.9, 1.9, 1.8), .5); F.cap(an, ft, 1.4, .25, .5); [spike(o_.lerp(kn, q) + Vector((0, 0, 2.2)), (dx * .3, dy * .3, 1), 1.9, .5, 'bone', 6, 0) for q in (.35, .6, .85)]; limb([tuple(o_), tuple(kn), tuple(an), tuple(ft)], i * 1.5 + sd, .45)
        big = 1.0 if sd > 0 else .82; o_ = Vector((sd * 13, 8, 9.5)); el = Vector((sd * 24.5, 15, 13)); wr = Vector((sd * 21, 23, 15.5)); F.cap(o_, el, 3.0, 3.2, .9); F.ell(el, (3.7, 3.7, 3.5), .8); F.cap(el, wr, 3.0, 2.7, .8)
        pc = wr + Vector((-sd * 1.6, 5.5, 2.6)) ; F.ell(pc, (4.3 * big, 7.4 * big, 5.6 * big), 1.0, rx=14); tp = pc + Vector((-sd * 2.4, 5.6 * big, 1.6)); UP = spline([(*(tp + Vector((sd * .6, -1.0, 1.4))), 3.0 * big), (*(tp + Vector((0, 3.4, 3.3)) ), 2.4 * big), (*(tp + Vector((-sd * 1.2, 7, 2.4))), 1.6 * big), (*(tp + Vector((-sd * 2, 9.4, .2))), .4)], 5); F.tube(UP, .8)
        DN = spline([(*(tp + Vector((sd * .4, -1.2, -3.0))), 2.6 * big), (*(tp + Vector((0, 3, -4.4))), 2.0 * big), (*(tp + Vector((-sd * 1, 6.4, -3.8))), 1.3 * big), (*(tp + Vector((-sd * 1.7, 8.6, -2.0))), .35)], 5); F.tube(DN, .8); limb([tuple(o_), tuple(el), tuple(wr), tuple(pc), tuple(tp + Vector((0, 8, 0)))], 3 + sd, .5)
        for q in range(3, 14, 2): p = Vector(UP[q][:3]); spike(p - Vector((0, 0, UP[q][3] * .85)), (0, .2, -1), 1.3 * big, .5 * big, 'bone', 6, 0); p = Vector(DN[q][:3]); spike(p + Vector((0, 0, DN[q][3] * .85)), (0, .2, 1), 1.2 * big, .45 * big, 'bone', 6, 0)
        for q in range(5): spike(pc + Vector((sd * 2.6 * big, -4 + q * 2.4, 3.6 * big)), (sd * .7, 0, .8), 2.4, .8, 'bone', 7, .1); F.ell(pc + Vector((sd * 3.4 * big, -4.5 + q * 2.2, rnd.uniform(-2, 3))), (1.1, 1.1, 1.1), .9)
    return F, LO
def manta():
    F = Field((-56, -56, -8), (56, 45, 13)); SKIN.update(top=(.05, .20, .24), bot=(.62, .78, .76), pat=(.015, .07, .10), glow=(.55, 1, .9), z0=-1.5, z1=3, cell=1.2, spot=.3); LO = 12000
    sl, Xg, Yg, Zg = F.box(F.lo, F.hi); ax = np.abs(Xg); u = np.clip(ax / 54, 0, 1); yc = 6 - 24 * u ** 1.7; ch = np.maximum(.4, 27 * (1 - u ** 1.25) ** .9 + 1.0 * (1 - u)); v = (Yg - yc) / ch; th = 5.6 * (1 - u) ** 1.25 * np.sqrt(np.clip(1 - np.abs(v) ** 2.2, 0, 1)) + .34 * np.clip((1 - np.abs(v)) * 6, 0, 1); zc = 1.5 + 7.5 * np.sin(u * 2.4) * u ** 1.1; inside = (np.abs(v) < 1) & (u < 1); F.d[sl] = np.where(inside, (np.abs(Zg - zc) - th) * .7, np.maximum(.6, np.maximum((np.abs(v) - 1) * ch * .6, 0) + np.maximum(ax - 54, 0) + np.abs(Zg - zc) * .5)).astype(np.float32)
    F.ell((0, 4, 3), (9, 24, 6.0), 4); F.ell((0, 26, 3), (8, 8, 4), 4); F.ell((0, 34.5, 1.6), (5.6, 6, 2.1), 1.2, True)
    for sd in (1, -1):
        S = spline([(sd * 7, 27, 3, 2.4), (sd * 9, 33, 3, 2.0), (sd * 8.4, 38.5, 2, 1.5), (sd * 6, 42.5, .6, .7)], 6); F.tube(S, 1.2, .8); limb(S, 2 + sd, .3); F.ell((sd * 10.2, 27.6, 4.4), (2.3, 2.6, 2.0), 1.2); eye((sd * 11, 28.2, 4.8), (sd * .85, .5, .15), 1.5); w = [(sd * 54 * q / 14, 2 - 20 * (q / 14) ** 1.7, 1.5 + 7.5 * math.sin(q / 14 * 2.4) * (q / 14) ** 1.1) for q in range(15)]; [LIMB.append((p, (q / 14), 0, -1)) for q, p in enumerate(w)]; [LIMB.append(((p[0], p[1] + d, p[2]), q / 14, 0, -1)) for q, p in enumerate(w) for d in (-14, 12)]
        for i in range(5): F.ell((sd * (9 + i * .4), 19 - i * 3.4, 6 - i * .15), (.5, 1.0, 1.6), .5, True, rz=sd * 20)
    T = spline([(0, -16, 2.5, 3.2), (0, -26, 2.5, 1.6), (1, -38, 3, .9), (-1.5, -48, 3.6, .5), (0, -55, 4.4, .2)], 8); F.tube(T, 1.5); limb(T, 1, .8); still((0, 10, 3), (0, 0, 3), (0, 22, 3), (0, -10, 3)); [spike((0, 20 - i * 3.6, 9 - .008 * (i * 3.6 - 14) ** 2), (0, -.8, 1), 3.4 - i * .16, .6, 'bone', 6, 0) for i in range(10)]
    P = [(0, -17 - i * 1.6, 4.6 - i * .3) for i in range(5)]; fin(P, [(0, y - 2.4, z + 5.2 - i * .9) for i, (_, y, z) in enumerate(P)]); return F, LO

def shark():                                                                                       # great white, 6 m
    F = Field((-2.2, -3.4, -1.3), (2.2, 3.3, 1.9)); SKIN.update(top=(.10, .12, .14), bot=(.72, .74, .74), pat=(.07, .085, .10), glow=(.5, .6, .7), z0=-.25, z1=.0, radial=True, cell=.05, spot=0, fine=.03); LO = 2600
    F.tube(spline([(0, 3.0, .06, .1), (0, 2.6, .05, .32), (0, 1.8, 0, .52), (0, .8, 0, .62), (0, -.4, .02, .54), (0, -1.6, .08, .30), (0, -2.5, .12, .13), (0, -2.75, .13, .08)], 6), .1)
    def blade(a, b, c, th, ax): n = 30; [F.cap(Vector(a).lerp(Vector(c), i / n), Vector(a).lerp(Vector(b), i / n) + (Vector(c) - Vector(a)) * (i / n) * .1, th, th * .6, .04) for i in range(n + 1)]
    blade((0, .55, .5), (0, -.25, .5), (0, -.15, 1.35), .05, 0); blade((0, -2.45, .15), (0, -2.75, .15), (0, -3.15, 1.15), .045, 0); blade((0, -2.45, .1), (0, -2.75, .1), (0, -2.95, -.6), .045, 0); [blade((sd * .4, 1.0, -.2), (sd * .4, .45, -.2), (sd * 1.65, .1, -.55), .05, 0) for sd in (1, -1)]
    F.ell((0, 2.35, -.27), (.2, .32, .05), .04, True); [eye((sd * .31, 2.42, .12), (sd, .3, .1), .05, False) for sd in (1, -1)]; [F.ell((sd * .6, 1.45 - i * .1, .0), (.12, .015, .2), .02, True) for sd in (1, -1) for i in range(4)]; limb([(0, 1.6 - i * .5, .05) for i in range(10)], 0, 1); still((0, 2.6, 0), (0, 2, 0)); return F, LO
def dolphin():                                                                                     # 2.6 m bottlenose
    F = Field((-1.0, -1.6, -.6), (1.0, 1.6, .8)); SKIN.update(top=(.12, .15, .19), bot=(.62, .64, .66), pat=(.09, .115, .15), glow=(.5, .6, .7), z0=-.4, z1=.1, radial=True, cell=.04, spot=0, fine=.012); LO = 2200
    F.tube(spline([(0, 1.42, -.05, .035), (0, 1.22, -.045, .06), (0, 1.05, .0, .15), (0, .75, .02, .23), (0, .2, .02, .27), (0, -.4, .02, .2), (0, -.95, .02, .09), (0, -1.25, .02, .045)], 6), .05)
    def blade(a, b, c, th): n = 30; [F.cap(Vector(a).lerp(Vector(c), i / n), Vector(a).lerp(Vector(b), i / n) + (Vector(c) - Vector(a)) * (i / n) * .1, th, th * .6, .02) for i in range(n + 1)]
    blade((0, .1, .25), (0, -.3, .22), (0, -.32, .58), .024); [blade((sd * .2, .6, -.08), (sd * .2, .38, -.08), (sd * .55, .22, -.3), .022) for sd in (1, -1)]; [blade((sd * .02, -1.12, .02), (sd * .02, -1.32, .02), (sd * .42, -1.48, .02), .022) for sd in (1, -1)]; [eye((sd * .165, .95, .0), (sd, .2, 0), .02, False) for sd in (1, -1)]
    limb([(0, .6 - i * .22, .02) for i in range(10)], 0, 1); still((0, 1.2, 0), (0, .9, 0)); return F, LO

F, LO = globals()[name](); hi = F.mesh('High'); bpy.context.view_layer.objects.active = hi; hi.select_set(True)
m = hi.modifiers.new('s', 'SMOOTH'); m.factor = .5; m.iterations = 3; bpy.ops.object.modifier_apply(modifier='s')
low = hi.copy(); low.data = hi.data.copy(); low.name = 'Body'; scene.collection.objects.link(low); bpy.ops.object.select_all(action='DESELECT'); low.select_set(True); bpy.context.view_layer.objects.active = low
m = low.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, LO / len(low.data.polygons)); bpy.ops.object.modifier_apply(modifier='d'); bpy.ops.object.shade_smooth(); hi.select_set(True); bpy.context.view_layer.objects.active = hi; bpy.ops.object.shade_smooth()
parts = X.done()                                                                                   # teeth, eyes, suckers, fins
for o in (hi, low): o.data.materials.clear(); [o.data.materials.append(mats[n]) for n in NAMES]; o.data.polygons.foreach_set('material_index', [NAMES.index('skin')] * len(o.data.polygons)); o.data.update()
kd = KDTree(len(LIMB)); [kd.insert(l[0], i) for i, l in enumerate(LIMB)]; kd.balance()
for o in (low, parts):
    at = o.data.attributes.new('_LIMB', 'FLOAT_VECTOR', 'POINT')
    for i, v in enumerate(o.data.vertices): f = kd.find_n(v.co, 3); w = [1 / (d + .05) for _, _, d in f]; W = sum(w); L_ = [LIMB[k] for _, k, _ in f]; at.data[i].vector = (sum(a * l[1] for a, l in zip(w, L_)) / W, L_[0][2], sum(a * l[3] for a, l in zip(w, L_)) / W)
print('low', len(low.data.polygons), 'parts', sum(len(p.vertices) - 2 for p in parts.data.polygons), flush=True)

# atlas: body gets most of it
[o.data.uv_layers.new(name='UVMap') for o in (low, parts)]; bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in (low, parts)]; bpy.context.view_layer.objects.active = low
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=R(66), island_margin=0, area_weight=.3); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin_method='ADD', margin=2.2 / RES, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
base_nodes = nodes
def skin_nodes(mode, img):
    mt = mats['skin']; mt.use_nodes = True; nt = mt.node_tree; nt.nodes.clear(); N, K = nt.nodes, nt.links; S = SKIN
    def n(t, **k): x = N.new(t); [setattr(x, a, b) for a, b in k.items()]; return x
    def ma(op, a, b=0.0):
        x = n('ShaderNodeMath', operation=op)
        for i, v in enumerate((a, b)): (K.new(v, x.inputs[i]) if not isinstance(v, (int, float)) else setattr(x.inputs[i], 'default_value', v))
        return x.outputs[0]
    def ramp(v, lo, hi): x = n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); (K.new(v, x.inputs[0]) if not isinstance(v, float) else setattr(x.inputs[0], 'default_value', v)); x.inputs[1].default_value = lo; x.inputs[2].default_value = hi; return x.outputs[0]
    def mix(a, b, f):
        x = n('ShaderNodeMix', data_type='RGBA'); (K.new(f, x.inputs[0]) if not isinstance(f, (int, float)) else setattr(x.inputs[0], 'default_value', f))
        for i, v in ((6, a), (7, b)): (setattr(x.inputs[i], 'default_value', (*v, 1)) if isinstance(v, tuple) else K.new(v, x.inputs[i]))
        return x.outputs[2]
    def noise(sc, det=5): x = n('ShaderNodeTexNoise'); K.new(P, x.inputs['Vector']); x.inputs['Scale'].default_value = sc; x.inputs['Detail'].default_value = det; return x.outputs[0]
    def vor(sc, f='F1'): x = n('ShaderNodeTexVoronoi', feature=f); K.new(P, x.inputs['Vector']); x.inputs['Scale'].default_value = sc; return x.outputs['Distance']
    g = n('ShaderNodeNewGeometry'); P = g.outputs['Position']; sp = n('ShaderNodeSeparateXYZ'); K.new(P, sp.inputs[0]); sn = n('ShaderNodeSeparateXYZ'); K.new(g.outputs['Normal'], sn.inputs[0]); cs = 1 / S['cell']
    edge = vor(cs, 'DISTANCE_TO_EDGE') if 'fine' not in S else 1.0; big = noise(.09 if 'fine' not in S else .8, 5); mid = noise(.4 if 'fine' not in S else 3, 6); fine = noise(2.2 if 'fine' not in S else 25, 4)
    up = ramp(ma('ADD', sn.outputs[2], ma('MULTIPLY', ma('SUBTRACT', mid, .5), .9)), S['z0'] if S.get('radial') else -.55, S['z1'] if S.get('radial') else .25)
    if not S.get('radial'): up = ma('MAXIMUM', ma('MULTIPLY', up, .85), ramp(ma('ADD', sp.outputs[2], ma('MULTIPLY', ma('SUBTRACT', big, .5), 8)), S['z0'], S['z1']))
    if mode == 'normal':
        wr = ma('ABSOLUTE', ma('SUBTRACT', noise(.8, 6), .5)); h = ma('ADD', ma('ADD', ma('MULTIPLY', ramp(edge, 0, .22), .16 * S['cell'] ** .6), ma('MULTIPLY', ramp(wr, 0, .16), .16)), ma('MULTIPLY', fine, .05)); b = n('ShaderNodeBump'); b.inputs['Strength'].default_value = .9; b.inputs['Distance'].default_value = S.get('fine', 1); K.new(h, b.inputs['Height']); bs = n('ShaderNodeBsdfDiffuse'); K.new(b.outputs[0], bs.inputs['Normal']); o = n('ShaderNodeOutputMaterial'); K.new(bs.outputs[0], o.inputs[0])
    else:
        ao = n('ShaderNodeAmbientOcclusion', samples=8); ao.inputs['Distance'].default_value = 5; A = ma('POWER', ao.outputs['AO'], 1.3); blot = ramp(ma('ADD', ma('MULTIPLY', big, .55), ma('MULTIPLY', mid, .45)), .47, .6)
        rings = ramp(vor(.22), S['spot'] * 1.6 + 1e-4, S['spot'] * 1.1); gl = ma('MULTIPLY', ma('MULTIPLY', rings, ramp(vor(.22), S['spot'] * .55, S['spot'] * .9)), up)
        if mode == 'albedo':
            c = mix(S['bot'], S['top'], up); c = mix(c, S['pat'], ma('MULTIPLY', ma('MULTIPLY', blot, up), .8)); c = mix(c, tuple(min(1, v * 2.1 + .03) for v in S['top']), ma('MULTIPLY', ramp(fine, .55, .8), .45)); c = mix(tuple(v * .28 for v in S['top']), c, ma('ADD', .45, ma('MULTIPLY', ramp(edge, 0, .13), .55))); c = mix(c, S['glow'], ma('MULTIPLY', gl, .4))
            d = n('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); d.inputs[0].default_value = .75; K.new(c, d.inputs[6]); K.new(A, d.inputs[7]); val = d.outputs[2]
        else: q = n('ShaderNodeCombineColor'); K.new(A, q.inputs[0]); K.new(ma('ADD', .26, ma('MULTIPLY', mid, .32)), q.inputs[1]); K.new(gl, q.inputs[2]); val = q.outputs[0]
        e = n('ShaderNodeEmission'); K.new(val, e.inputs[0]); o = n('ShaderNodeOutputMaterial'); K.new(e.outputs[0], o.inputs[0])
    t = n('ShaderNodeTexImage'); t.image = img; N.active = t
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.use_denoising = False
SRC['web'] = (tuple(min(1, v * 1.6 + .02) for v in SKIN['top']), .35, 0, False, .3, 0)
for mode in ('albedo', 'orm', 'normal'):
    t0 = time.time(); im = bpy.data.images.new(name + '_' + mode, RES, RES, alpha=True); im.generated_color = (0, 0, 0, 0); im.colorspace_settings.name = 'sRGB' if mode == 'albedo' else 'Non-Color'; imgs[mode] = im
    [nodes(nm, mode, im) for nm in NAMES if nm != 'skin']; skin_nodes(mode, im); scene.cycles.samples = 4 if mode == 'normal' else 8
    hi.hide_render = mode != 'normal'; low.hide_render = False
    def bake(o, src=None):
        bpy.ops.object.select_all(action='DESELECT'); (src.select_set(True) if src else None); o.select_set(True); bpy.context.view_layer.objects.active = o; kw = dict(use_selected_to_active=True, cage_extrusion=F.h * 2.2, max_ray_distance=F.h * 6) if src else {}
        bpy.ops.object.bake(type='NORMAL' if mode == 'normal' else 'EMIT', use_clear=src is not None or o is low, margin=0, **kw)
    bake(low, hi if mode == 'normal' else None); bake(parts)
    if mode == 'orm':                                                                                # glow mask: only the skin glows through this channel
        pass
    dilate(im); im.filepath_raw = f'{os.path.dirname(os.path.abspath(OUT))}/{name}_{mode}.png'; im.file_format = 'PNG'; im.save(); print(' baked', mode, round(time.time() - t0), 's', flush=True)
B_, E_ = final('Beast', True), bpy.data.materials.new('Eye'); E_.use_nodes = True; p = next(q for q in E_.node_tree.nodes if q.type == 'BSDF_PRINCIPLED'); a_ = E_.node_tree.nodes.new('ShaderNodeTexImage'); a_.image = imgs['albedo']; E_.node_tree.links.new(a_.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .06; p.inputs['Metallic'].default_value = 0
for o in (low, parts):
    ix = [1 if NAMES[q.material_index] in ('eye', 'iris') else 0 for q in o.data.polygons]; o.data.materials.clear(); us = sorted(set(ix)); [o.data.materials.append((B_, E_)[k]) for k in us]
    for q, k in zip(o.data.polygons, ix): q.material_index = us.index(k)
bpy.data.objects.remove(hi); ext = [max(v.co[i] for v in low.data.vertices) - min(v.co[i] for v in low.data.vertices) for i in range(3)]; empty('Ref', *ext); export(OUT, 82, True)
