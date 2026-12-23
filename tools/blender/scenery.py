# Harbours, oil rig, trees, rocks.   python3 tools/blender/scenery.py <base|port|yard|rig|flora> <out.glb> [res]
# Harbours are drawn for a 110 m radius island (the game scales by r / 110); Z up, ground at 3.2, water 0.
from kit import *
name, OUT = sys.argv[1], sys.argv[2]; RES = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
rnd = random.Random(sum(map(ord, name))); G = 3.2
S = Obj('Ground'); B = Obj('Build'); D = Obj('Detail'); RL = Obj('Rails'); LAMPS = []
def slab(P, z=G, wall='conc', top='conc', depth=9):
    n = len(P); S.add([(x, y, z - depth) for x, y in P] + [(x, y, z) for x, y in P], [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n))], [wall] * n + [top])
def rect(x0, y0, x1, y1): return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
def quay(P, z=G, step=9):                                                                          # kerb, fenders, bollards, mooring posts, lamps along an outline
    n = len(P)
    for i in range(n):
        a, b = Vector((*P[i], z)), Vector((*P[(i + 1) % n], z)); L = (b - a).length; d = (b - a) / L; o = Vector((d.y, -d.x, 0)); rz = math.degrees(math.atan2(d.y, d.x)); S.box((a + b) / 2 - o * .35 + Vector((0, 0, .15)), (L, .7, .35), 'yellow' if i % 2 else 'conc', rz=rz)
        for k in range(int(L / step)):
            p = a + d * (k + .5) * step; S.cyl(p + o * .35 + Vector((0, 0, -.6)), p + o * .35 + Vector((0, 0, -2.6)), .42, .42, 'rubber', 8); q = p - o * 1.1; D.cyl(q, q + Vector((0, 0, .55)), .22, .2, 'dark', 8); D.cyl(q + Vector((0, 0, .5)), q + Vector((0, 0, .72)), .36, .36, 'dark', 8)
            if k % 3 == 1: lamp(*(p - o * 2.2)[:2])
def lamp(x, y, h=9): D.cyl((x, y, G), (x, y, G + h), .14, .09, 'steel', 6); D.box((x, y, G + h), (1.5, .35, .16), 'dark'); LAMPS.append((x, y, G + h - .15))
def house(x, y, w, l, floors, wall='brick', rz=0, roof='flat', win_='glass', fh=3.4, door_=True):
    mx = Matrix.Translation((x, y, G)) @ Matrix.Rotation(R(rz), 4, 'Z'); h = floors * fh; B.loft(rect(-w / 2, -l / 2, w / 2, l / 2), rect(-w / 2, -l / 2, w / 2, l / 2), 0, h, wall, 'roof', 0, mx); T = lambda *p: mx @ Vector(p)
    def bx(c, d, m, **k): B.box(T(*c), d, m, rz=rz, **k)
    bx((0, 0, .35), (w + .4, l + .4, .7), 'conc')
    if roof == 'flat':
        for c, d in (((0, l / 2, h + .35), (w + .5, .4, .8)), ((0, -l / 2, h + .35), (w + .5, .4, .8)), ((w / 2, 0, h + .35), (.4, l + .5, .8)), ((-w / 2, 0, h + .35), (.4, l + .5, .8))): bx(c, d, 'conc')
        for _ in range(max(2, int(w * l / 90))): a = rnd.uniform(1, 2.4); bx((rnd.uniform(-w * .36, w * .36), rnd.uniform(-l * .38, l * .38), h + a * .4), (rnd.uniform(1.2, 2.8), rnd.uniform(1.2, 2.8), a * .8), rnd.choice(['panel', 'sup', 'steel']))
    else: r = w * .28; B.add([T(-w / 2 - .5, -l / 2 - .5, h), T(w / 2 + .5, -l / 2 - .5, h), T(w / 2 + .5, l / 2 + .5, h), T(-w / 2 - .5, l / 2 + .5, h), T(0, -l / 2 - .5, h + r), T(0, l / 2 + .5, h + r)], [(1, 2, 5, 4), (3, 0, 4, 5)], 'roof'); B.add([T(-w / 2, -l / 2, h), T(w / 2, -l / 2, h), T(0, -l / 2, h + r - .2), T(-w / 2, l / 2, h), T(w / 2, l / 2, h), T(0, l / 2, h + r - .2)], [(0, 1, 2), (4, 3, 5)], wall)
    for f in range(floors):
        z = f * fh + 1.9
        for n, L, ax in ((int(l / 3.2), l, 0), (int(w / 3.2), w, 1)):
            for i in range(n):
                q = (i + .5) * L / n - L / 2
                for sd in (1, -1):
                    if ax == 1 and f == 0 and sd > 0 and i == n // 2 and door_: continue
                    c = (sd * (w / 2 + .04), q, z) if ax == 0 else (q, sd * (l / 2 + .04), z); bx(c, (.12, 1.5, 1.6) if ax == 0 else (1.5, .12, 1.6), 'white'); c = (sd * (w / 2 + .1), q, z) if ax == 0 else (q, sd * (l / 2 + .1), z); bx(c, (.06, 1.25, 1.35) if ax == 0 else (1.25, .06, 1.35), win_)
    if door_: bx((0, l / 2 + .1, 1.4), (2.4, .2, 2.8), 'panel'); bx((0, l / 2 + .9, 3.0), (3.6, 1.9, .2), 'conc')
def shed(x, y, w, l, h, rz=0, wall='cgrey', arch=False, doors=1):                                       # big industrial hall / arched hangar
    mx = Matrix.Translation((x, y, G)) @ Matrix.Rotation(R(rz), 4, 'Z'); T = lambda *p: tuple(mx @ Vector(p)); n = 10; prof = [(w / 2 * math.cos(math.pi * i / n), h * .35 + h * .65 * math.sin(math.pi * i / n)) for i in range(n + 1)] if arch else [(w / 2, h * .8), (w / 4, h * .93), (0, h), (-w / 4, h * .93), (-w / 2, h * .8)]
    prof = [(w / 2, 0)] + prof + [(-w / 2, 0)]; m = len(prof); V = [T(px, -l / 2, pz) for px, pz in prof] + [T(px, l / 2, pz) for px, pz in prof]; B.add(V, [(i, i + m, i + 1 + m, i + 1) for i in range(m - 1)] + [tuple(range(m)), tuple(reversed(range(m, 2 * m)))], [wall] + ['roof'] * (m - 3) + [wall] + [wall, wall])
    for i in range(doors): q = (i - (doors - 1) / 2) * w / doors; B.box(T(q, l / 2 + .1, h * .34), (w / doors * .8, .25, h * .68), 'panel', rz=rz); [B.box(T(q, l / 2 + .26, h * .68 * (r + .5) / 8), (w / doors * .78, .1, .1), 'dark', rz=rz) for r in range(8)]
    for i in range(int(l / 6)):
        for sd in (1, -1): B.box(T(sd * (w / 2 + .1), (i + .5) * 6 - l / 2, h * .35), (.35, .4, h * .7), 'steel', rz=rz)
    for i in range(max(1, int(l / 14))): B.cyl(T(0, (i + .5) * 14 - l / 2, h - .4), T(0, (i + .5) * 14 - l / 2, h + 1.2), .8, .8, 'steel', 10); B.dome(T(0, (i + .5) * 14 - l / 2, h + 1.2), .95, 'steel', 10, 4, 0)
def tank(x, y, r, h, col='white'):
    B.cyl((x, y, G), (x, y, G + h), r, r, col, 28); B.cyl((x, y, G + h), (x, y, G + h + r * .16), r, .4, col, 28); [B.cyl((x, y, G + h * k), (x, y, G + h * k + .2), r + .08, r + .08, 'steel', 28) for k in (.33, .66, .97)]
    for i in range(int(h / .5)): a = i * .16; B.box((x + (r + .5) * math.cos(a), y + (r + .5) * math.sin(a), G + .4 + i * .5), (.9, .5, .1), 'steel', rz=math.degrees(a))
def lattice(x, y, z0, z1, w0, w1, n, mat='steel', k=.12, o=None):
    o = o or D; c = lambda t, i: Vector((x + (w0 + (w1 - w0) * t) * (1 if i in (0, 3) else -1), y + (w0 + (w1 - w0) * t) * (1 if i in (0, 1) else -1), z0 + (z1 - z0) * t))
    for i in range(4):
        o.cyl(c(0, i), c(1, i), k * 1.5, k, mat, 5, False)
        for j in range(n): a, b = j / n, (j + 1) / n; o.cyl(c(a, i), c(b, (i + 1) % 4), k * .7, k * .7, mat, 4, False); o.cyl(c(b, i), c(b, (i + 1) % 4), k * .7, k * .7, mat, 4, False)
def truck(x, y, rz, col='cgreen', box_=True):
    mx = Matrix.Translation((x, y, G)) @ Matrix.Rotation(R(rz), 4, 'Z'); T = lambda *p: mx @ Vector(p); D.box(T(0, 3.1, 1.6), (2.3, 1.9, 2.2), col, rz=rz, bev=.12); D.box(T(0, 4.02, 2.0), (2.0, .1, .9), 'glass', rz=rz); D.box(T(0, -.6, 1.0), (1.0, 7.6, .3), 'dark', rz=rz)
    if box_: D.box(T(0, -1.2, 2.3), (2.4, 5.6, 2.4), rnd.choice(['cgreen', 'cgrey', 'cblue']), rz=rz)
    for yy in (3, -1.8, -3.2):
        for sd in (1, -1): D.cyl(T(sd * .85, yy, .52), T(sd * 1.2, yy, .52), .52, .52, 'rubber', 10)
def tower(x, y, h, r=3.4):                                                                             # control tower
    B.cyl((x, y, G), (x, y, G + h), r, r * .72, 'conc', 12); B.cyl((x, y, G + h), (x, y, G + h + 1.4), r * .8, r * 1.5, 'conc', 12); B.cyl((x, y, G + h + 1.4), (x, y, G + h + 4.4), r * 1.42, r * 1.62, 'glass', 12, False); [B.cyl((x + r * 1.44 * math.cos(a), y + r * 1.44 * math.sin(a), G + h + 1.4), (x + r * 1.64 * math.cos(a), y + r * 1.64 * math.sin(a), G + h + 4.4), .13, .13, 'dark', 4, False) for a in (i * math.pi / 6 for i in range(12))]
    B.cyl((x, y, G + h + 4.4), (x, y, G + h + 5), r * 1.8, r * 1.7, 'roof', 12); lattice(x, y, G + h + 5, G + h + 13, .7, .15, 5); B.dome((x + 2, y, G + h + 6), 1.1, 'dome', 12, 6, -.3); empty('Beacon_0', x, y, G + h + 13.4)
def road(lines): CFG.setdefault('lines', []).extend(lines)
def pads(P): CFG['heli'].extend(P)
def boat_(x, y, rz, L=16): 
    mx = Matrix.Translation((x, y, .2)) @ Matrix.Rotation(R(rz), 4, 'Z'); w = L * .14; T = lambda P: P
    B.loft([(-w * .7, -L / 2), (w * .7, -L / 2), (w * .7, L * .15), (0, L * .42), (-w * .7, L * .15)], [(-w, -L / 2), (w, -L / 2), (w, L * .18), (0, L / 2), (-w, L * .18)], -.8, L * .09, 'cgrey', 'deck', 0, mx); B.loft(rect(-w * .6, -L * .2, w * .6, L * .12), rect(-w * .5, -L * .18, w * .5, L * .05), L * .09, L * .2, 'white', 'white', .05, mx); B.loft(rect(-w * .57, L * .02, w * .57, L * .125), rect(-w * .5, L * .02, w * .5, L * .09), L * .13, L * .175, 'glass', 'white', 0, mx); D.cyl(mx @ Vector((0, -L * .05, L * .2)), mx @ Vector((0, -L * .05, L * .36)), .08, .05, 'steel', 5)

if name == 'base':
    CFG.update(plate=(8, 4, 3, 3), ao=6, rust=.4); P = [(-78, -84), (74, -84), (90, -66), (90, 40), (70, 66), (-60, 66), (-90, 38), (-90, -60)]; slab(P, top='heli'); quay(P, step=11)
    for x in (-56, 6, 62): Q = rect(x - 7, 64, x + 7, 108); slab(Q, G - .4, top='conc'); quay(Q, G - .4); crane(D, x + 3.5, 92, G - .3, 9, 14, 200, 1.1, 'yellow')
    house(-52, -46, 16, 44, 4, 'brick', 90, 'flat'); [house(-62 + i * 21, -14, 11, 24, 2, 'brick', 0, 'gable') for i in range(3)]; house(6, -58, 18, 26, 3, 'white', 90); shed(56, -56, 30, 34, 13, 0, 'cgrey', True, 2); shed(56, -12, 30, 30, 13, 180, 'cgrey', True, 2); tower(21, -24, 19)
    pads([(-34, 32, 8, False), (-4, 32, 8, False)]); helo(D, -34, 32, G + .05, 20, 1.3); helo(D, -4, 32, G + .05, 5, 1.3); [tank(74 - i * 15, 34, 6, 9) for i in range(3)]; road([(-84, 16, 84, 16, .18, 6), (-84, 12.6, 84, 12.6, .15, 0), (-84, 19.4, 84, 19.4, .15, 0), (32, -80, 32, 12, .16, 6), (-88, 50, 66, 50, .15, 0)])
    [truck(-30 + i * 9, 6 + (i % 2) * .4, 90, 'cgreen', i % 2 == 0) for i in range(4)]; [truck(38, -34 + i * 10, 0, 'cgreen') for i in range(2)]; lattice(-80, -74, G, G + 34, 3, .5, 9, 'cred', .16); empty('Beacon_1', -80, -74, G + 35); D.dome((-74, 22, G + 7), 6.2, 'dome', 20, 9, -.5); D.cyl((-74, 22, G), (-74, 22, G + 4), 5, 5, 'conc', 16)
    for i in range(4): B.loft(rect(-76 + i * 13, -78, -66 + i * 13, -70), rect(-74 + i * 13, -78, -68 + i * 13, -71), G, G + 4, 'conc', 'conc'); B.box((-71 + i * 13, -70.2, G + 1.6), (3, .3, 3), 'panel')
    [boat_(x + sd * 11, 86, 180 * (sd > 0), 22) for x in (-56, 62) for sd in (1, -1)]; [jet(D, 30 + i * 12, 14 if False else 40, G + .02, 150, 1.0, 1) for i in range(0)]
elif name == 'port':
    CFG.update(plate=(8, 4, 3, 3), ao=6, rust=.6); P = [(-92, -62), (-70, -84), (70, -84), (92, -62), (92, 62), (-92, 62)]; slab(P, top='heli'); quay(P, step=11); road([(-88, 34, 88, 34, .2, 0), (-88, 26, 88, 26, .16, 6), (-88, 18, 88, 18, .2, 0), (-88, 54, 88, 54, .25, 0), (-88, 42.5, 88, 42.5, .25, 0), (-10, -80, -10, 16, .16, 6)])
    for cx in (-58, 0, 56):                                                                      # ship-to-shore gantry cranes
        for sx in (-8, 8):
            for y in (43, 55): B.box((cx + sx, y, G + 15), (1.3, 1.5, 30), 'cred'); B.box((cx + sx, y, G + .8), (2.4, 3.4, 1.4), 'dark')
            B.box((cx + sx, 49, G + 30), (1.3, 13.5, 1.6), 'cred'); B.box((cx + sx, 49, G + 13), (1, 12, 1.1), 'cred'); B.cyl((cx + sx, 43, G + 13), (cx + sx, 55, G + 30), .35, .35, 'cred', 6)
        for y in (43, 55): B.box((cx, y, G + 29.6), (17, 1.3, 1.6), 'cred'); B.box((cx, y, G + 10), (17, 1, 1.1), 'cred')
        for sx in (-2.4, 2.4): B.box((cx + sx, 62, G + 33), (.8, 82, 1.7), 'cred'); [B.cyl((cx + sx, y, G + 32.4), (cx + sx, y + 5, G + 35.4), .13, .13, 'cred', 4, False) for y in range(24, 100, 5)]
        [B.box((cx, y, G + 33), (5.4, .5, .5), 'cred') for y in range(23, 103, 8)]; B.box((cx, 52, G + 40), (1.6, 1.6, 15), 'cred'); B.cyl((cx, 52, G + 47), (cx, 98, G + 34), .16, .16, 'steel', 5); B.cyl((cx, 52, G + 47), (cx, 24, G + 34), .16, .16, 'steel', 5); B.box((cx, 30, G + 36), (6, 9, 4), 'white', bev=.1); B.box((cx, 76, G + 30.6), (2.6, 3, 2.6), 'white', bev=.1); B.box((cx, 74.4, G + 30.2), (2.2, .2, 1.4), 'glass'); [B.cyl((cx + a, 76 + b, G + 30), (cx + a, 76 + b, G + 17), .05, .05, 'dark', 4, False) for a in (-2.4, 2.4) for b in (-1, 1)]; B.box((cx, 76, G + 16.6), (2.6, 12.2, .6), 'yellow', rz=90); B.box((cx, 76, G + 15), (2.44, 12.2, 2.6), 'cblue', rz=90); empty(f'Beacon_{cx}', cx, 52, G + 48)
    for bx in range(6):
        for by in range(3):
            for r in range(4):
                n = rnd.choice([1, 2, 3, 4, 4, 5])
                for h in range(n): B.box((-78 + bx * 13.4, 9 - by * 14 - r * 2.7, G + 1.3 + h * 2.62), (12.2, 2.44, 2.59), rnd.choice(['cblue', 'cred', 'cgreen', 'cgrey', 'cred', 'cblue', 'orange', 'white']))
    shed(30, -58, 30, 44, 12, 90, 'cblue', False, 3); shed(68, -30, 26, 40, 11, 0, 'cgrey', False, 2); shed(-34, -60, 26, 40, 11, 90, 'cgrey', False, 3); house(70, 6, 14, 20, 4, 'white'); [tank(-80 + i * 12.5, -48 - (i == 2) * 18, 5.4, 12, 'white') for i in range(3)]; [truck(-60 + i * 21, 22 + (i % 2) * 8, 90 if i % 2 else -90, 'cred') for i in range(7)]; lattice(84, 30, G, G + 30, 1.6, .5, 9, 'steel', .13)
    for gx in (18, 44):                                                                           # yard straddle cranes
        for sx in (-7.5, 7.5): [B.box((gx + sx, y, G + 7.5), (.8, .8, 15), 'yellow') for y in (-20, -9)]; B.box((gx + sx, -14.5, G + 15), (.9, 13, 1), 'yellow')
        B.box((gx, -14.5, G + 15.6), (17, 1.6, 1.4), 'yellow'); B.box((gx + 2, -14.5, G + 13.6), (2, 2, 2), 'white')
elif name == 'yard':
    CFG.update(plate=(8, 4, 3, 3), ao=6, rust=1.2); docks = [(-52, 15), (14, 13)]; z = G; X = [-92]
    for cx, hw_ in docks: X += [cx - hw_, cx + hw_]
    X += [92]
    for i in range(0, len(X), 2): slab(rect(X[i], -40, X[i + 1], 84), top='heli')
    slab(rect(-92, -84, 92, -40), top='heli')
    P = [(-92, -84), (92, -84), (92, 84), (28, 84), (28, 84.1)]; quay([(92, -84), (92, 84), (27, 84), (27, -40), (1, -40), (1, 84), (-37, 84), (-37, -40), (-67, -40), (-67, 84), (-92, 84), (-92, -84)], step=13)
    for cx, hw_ in docks: S.add([(cx - hw_, -40, -2.2), (cx + hw_, -40, -2.2), (cx + hw_, 78, -2.2), (cx - hw_, 78, -2.2)], [(0, 1, 2, 3)], 'conc'); S.box((cx, 79, .2), (hw_ * 2, 2.6, 6), 'cred', bev=.1); [S.box((cx + sd * (hw_ - .8), 19, -.6 + k * 1.3), (1.6 - k * .4, 117, 1.3), 'conc') for sd in (1, -1) for k in range(2)]
    # frigate hull under construction in dock 1: red-lead plating, open frames, scaffolds; finished hull in dock 2
    Hh = Hull(96, 17, 4, 8, 11, 8, helis=None, bulb=False, NS=30, deck=None); Hh.o.name = 'NewHull'
    for v in Hh.o.bm.verts: v.co += Vector((-52, 18, 2.2))
    for f in list(Hh.o.bm.faces):
        c = f.calc_center_median(); f.material_index = NAMES.index('cred' if (c.y < 34 or c.z < 7) else 'cgrey')
        if c.y > 34 and c.z > 8.4: Hh.o.bm.faces.remove(f)
    for n_ in ('Ref', 'Deck'): bpy.data.objects.remove(bpy.data.objects[n_])
    for i in range(12): y = -26 + i * 8; w = Hh.hb(y) - .4; z1 = 10; [B.box((-52 + sd * w, y + 18, 7), (.3, .3, 6.5), 'cred') for sd in (1, -1)]; B.box((-52, y + 18, 10.1), (2 * w, .35, .4), 'cred')
    B.box((-52, 8, 9.6), (15, 34, .25), 'cred'); B.box((-52, -2, 12), (9, 14, 5), 'cred', bev=.1); B.box((-52, 14, 13), (8, 8, 7), 'cgrey', bev=.1)
    for sd in (1, -1):
        for i in range(17): x, y = -52 + sd * 11.4, -30 + i * 6; [D.cyl((x + a, y, -2), (x + a, y, 13), .07, .07, 'steel', 4, False) for a in (0, sd * 1.4)]; 
        for z_ in (2, 5, 8, 11): D.box((-52 + sd * 12.1, 18, z_), (1.5, 97, .12), 'wood'); [D.cyl((-52 + sd * 12.8, -30, z_ + h), (-52 + sd * 12.8, 66, z_ + h), .04, .04, 'steel', 4, False) for h in (.5, 1)]
    for sx in (-74, -30): B.box((sx, 20, G + 24), (2.2, 5, 48), 'cblue'); B.box((sx, 34, G + 24), (2.2, 3, 48), 'cblue'); B.box((sx, 27, G + 1), (3, 20, 2), 'dark')
    B.box((-52, 24, G + 49), (50, 2.4, 4), 'cblue'); B.box((-52, 30, G + 49), (50, 2.4, 4), 'cblue'); [B.box((-74 + i * 5.5, 27, G + 51), (.4, 7, .4), 'cblue') for i in range(9)]; B.box((-46, 27, G + 52), (6, 8, 3), 'white', bev=.1); [B.cyl((-46 + a, 27, G + 47), (-46 + a, 27, G + 22), .07, .07, 'dark', 4, False) for a in (-1.5, 1.5)]; B.box((-46, 27, G + 20), (9, 7, 3.4), 'cred'); empty('Beacon_0', -74, 27, G + 52); empty('Beacon_1', -30, 27, G + 52)
    for x, y, a in ((-31, -10, 30), (33, 60, 190), (33, 10, 150), (-4, 40, 0)): lattice(x, y, G, G + 22, 1.6, 1.2, 7, 'yellow', .14); crane(D, x, y, G + 21, 7, 24, a, 1.6, 'yellow')
    shed(60, -4, 38, 66, 21, 0, 'cblue', False, 2); shed(-50, -62, 28, 62, 17, 90, 'cgrey', False, 3); shed(28, -63, 26, 40, 14, 90, 'cgrey', False, 2); house(72, -62, 14, 26, 4, 'brick', 0); [tank(56 + i * 11, 62, 4.4, 8, 'cgrey') for i in range(3)]
    for i in range(9): B.box((44 + (i % 3) * 7, 44 + (i // 3) * 3.4, G + .4 + (i % 2) * .3), (6, 2.6, .7 + (i % 2) * .5), 'cred' if i % 2 else 'steel')
    [truck(46, 38 - i * 14, 0, 'cblue', i % 2) for i in range(2)]; road([(38, -80, 38, 80, .16, 6)]); B.box((14, 20, 1.4), (11, 60, 5), 'dark'); boat_(14, 24, 0, 64)
elif name == 'rig':
    G = 0; CFG.update(plate=(4, 2, 2.4, 1.6), ao=4, rust=2.0, heli=[(-13, 13, 5.2, False)]); 
    for x in (-13, 13):
        for y in (-13, 13): B.cyl((x, y, -20), (x, y, 17), 1.7, 1.5, 'yellow', 16); [B.cyl((x, y, z), (x, y, z + .5), 2, 2, 'dark', 16) for z in (1.4, 6, 11)]
    for a, b in (((-13, -13), (13, -13)), ((13, -13), (13, 13)), ((13, 13), (-13, 13)), ((-13, 13), (-13, -13))): B.cyl((*a, 3), (*b, 14), .55, .55, 'yellow', 8); B.cyl((*a, 14), (*b, 3), .55, .55, 'yellow', 8); B.cyl((*a, 3), (*b, 3), .5, .5, 'yellow', 8)
    B.loft(rect(-18, -18, 18, 18), rect(-18, -18, 18, 18), 16.5, 18, 'cgrey', 'deck'); B.loft(rect(-17, -17, 17, 8), rect(-17, -17, 17, 8), 24, 25, 'cgrey', 'deck'); [B.cyl((x, y, 18), (x, y, 24), .45, .45, 'yellow', 8) for x in (-15, -5, 5, 15) for y in (-15, -4, 7)]
    B.box((-9, -9, 21), (12, 11, 5.4), 'white', bev=.1); B.box((9, -10, 20.6), (10, 9, 4.6), 'cblue', bev=.1); B.box((-9, -9.5, 28), (13, 12, 6), 'white', bev=.12); [B.box((-9 + (i - 2.5) * 2, -15.55, z), (1.2, .1, 1.0), 'glass') for i in range(6) for z in (26.8, 29.4)]; [B.box((-15.55, -13 + i * 2.2, z), (.1, 1.2, 1.0), 'glass') for i in range(4) for z in (26.8, 29.4)]
    G = 25; [tank(3 + i * 5, 5.2, 2.1, 5.2, c) for i, c in enumerate(('white', 'cgrey', 'white'))]; G = 0
    for o in range(3): B.cyl((-16, -2 + o * 1.4, 25.8), (16, -2 + o * 1.4, 25.8), .3, .3, ('cred', 'steel', 'yellow')[o], 8); B.cyl((16, -2 + o * 1.4, 25.8), (16, -2 + o * 1.4, 18), .3, .3, ('cred', 'steel', 'yellow')[o], 8)
    lattice(8, -8, 25, 58, 4.2, 1.1, 11, 'cred', .2, B); B.box((8, -8, 58.4), (3.4, 3.4, 1), 'cred'); B.box((8, -8, 38), (2, 2, 3), 'yellow'); B.cyl((8, -8, 58), (8, -8, 18), .2, .2, 'steel', 6); empty('Beacon_0', 8, -8, 60)
    B.cyl((-13, 13, 23.2), (-13, 13, 23.9), 9, 9.4, 'heli', 8); [B.cyl((-13, 13, 18), (-13 + math.cos(a) * 7, 13 + math.sin(a) * 7, 23.2), .3, .3, 'yellow', 6) for a in (.4, 2, 3.6, 5.2)]; crane(D, 15, 10, 18, 11, 22, 40, 1.4, 'cred'); boat(D, 19.2, -6, 15.5, 1.3, True, (1, -1), 'orange', .6)
    a, b = Vector((17, -16, 25)), Vector((34, -33, 41)); [B.cyl(a + o, b + o * .3, .2, .14, 'cred', 5) for o in (Vector((.9, .9, 0)), Vector((-.9, -.9, 0)), Vector((0, 0, 1.4)))]; [B.cyl(a.lerp(b, i / 9) + Vector((.8, .8, 0)) * (1 - i / 12), a.lerp(b, (i + 1) / 9) + Vector((-.8, -.8, 0)) * (1 - i / 12), .09, .09, 'cred', 4, False) for i in range(9)]; B.cyl(b, b + Vector((0, 0, 1.6)), .5, .7, 'soot', 10); empty('Flare', *(b + Vector((0, 0, 2))))
    for z, w in ((18, 17.8), (25, 16.8)): RL.rail([(-w, -w, z), (w, -w, z), (w, 7.8 if z > 20 else w, z), (-w, 7.8 if z > 20 else w, z), (-w, -w, z)], 1.1)
if name != 'flora':
    for i, p in enumerate(LAMPS): empty(f'Lamp_{i}', *p)
    M('soot', SRC['soot'][0], .85, .2); finish(OUT, RES, quality=72); sys.exit()

# ---------------------------------------------------------------- flora & rocks: vertex-coloured, instanced by the game
import numpy as np
from mathutils import noise as mn
def out(o, col):
    o.done_ = True; bm = o.bm; bmesh.ops.triangulate(bm, faces=bm.faces); L_ = bm.loops.layers.float_color.new('Color')
    for f in bm.faces:
        for l in f.loops: l[L_] = (*col(l.vert.co, f), 1)
    for f in bm.faces: f.material_index = 0
    me = bpy.data.meshes.new(o.name); bm.to_mesh(me); q = bpy.data.objects.new(o.name, me); scene.collection.objects.link(q); mt = bpy.data.materials.new('Flora'); mt.use_nodes = True; me.materials.append(mt); a = mt.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Color'; p = next(x for x in mt.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'); mt.node_tree.links.new(a.outputs[0], p.inputs['Base Color']); p.inputs['Roughness'].default_value = .9
    for f in me.polygons: f.use_smooth = o.name.startswith('Rock')
    print(o.name, len(me.polygons))
for v in range(2):                                                                                 # conifer: drooping needle tiers with ragged tips
    r = random.Random(v); o = Obj(f'Pine_{v}'); H_ = 11 + v * 3; o.cyl((0, 0, -.6), (0, 0, H_ * .9), .32, .05, 'wood', 5, False); T = 7 + v
    for t in range(T):
        k = t / (T - 1); z = 1.6 + (H_ - 2.6) * k ** .9; rad = (3.1 - v * .3) * (1 - k) ** .8 + .35; n = 9; off = r.random() * 6; top = o.bm.verts.new((0, 0, z + rad * .62 + .5)); ring = []
        for i in range(2 * n): a = off + i * math.pi / n; q = rad * (1 if i % 2 == 0 else .62) * r.uniform(.84, 1.12); ring.append(o.bm.verts.new((q * math.cos(a), q * math.sin(a), z - (.55 if i % 2 == 0 else .12) * rad * .5)))
        for i in range(2 * n): o.face([top, ring[i], ring[(i + 1) % (2 * n)]], 'hull')
    out(o, lambda c, f, H=H_: (.16, .10, .06) if NAMES[f.material_index] == 'wood' else tuple(x * (.45 + .75 * min(1, math.hypot(c.x, c.y) / 2.4)) * (.8 + .35 * c.z / H) for x in (.045, .105, .035)))
o = Obj('Palm'); P = [Vector((.02 * i * i * .35, 0, i * 1.15)) for i in range(9)]; [o.cyl(a, b, .3 - i * .018, .285 - i * .018, 'wood', 6, False) for i, (a, b) in enumerate(zip(P, P[1:]))]; tp = P[-1]; r = random.Random(3)
for i in range(11):
    a = i * 2 * math.pi / 11 + r.random() * .3; d = Vector((math.cos(a), math.sin(a), 0)); s_ = Vector((-d.y, d.x, 0)); up = r.uniform(.5, 1.5); L_ = r.uniform(3.6, 4.6); q = [tp + d * L_ * t + Vector((0, 0, up * math.sin(t * 2.6) - 2.6 * t * t)) for t in (0, .3, .6, .85, 1)]; w = [.12, .75, .8, .5, .03]
    for j in range(4):
        for sd in (1, -1): o.add([q[j], q[j + 1], q[j + 1] + s_ * sd * w[j + 1] + Vector((0, 0, -.3 * w[j + 1])), q[j] + s_ * sd * w[j] + Vector((0, 0, -.3 * w[j]))], [(0, 1, 2, 3)], 'hull')
out(o, lambda c, f: (.24, .17, .10) if NAMES[f.material_index] == 'wood' else tuple(x * (.7 + .1 * (c.z - 6)) for x in (.08, .16, .035)))
o = Obj('Bush'); r = random.Random(4)
for k in range(5): c = Vector((r.uniform(-1, 1), r.uniform(-1, 1), .3)); n0 = set(o.bm.verts); o.dome(tuple(c), r.uniform(.7, 1.15), 'hull', 7, 4, 0); [setattr(v, 'co', v.co + Vector((r.uniform(-.16, .16), r.uniform(-.16, .16), r.uniform(-.1, .16)))) for v in o.bm.verts if v not in n0]
out(o, lambda c, f: tuple(x * (.45 + .6 * max(0, c.z)) for x in (.07, .13, .035)))
for v in range(3):                                                                                 # wave-worn boulders
    o = Obj(f'Rock_{v}'); bmesh.ops.create_icosphere(o.bm, subdivisions=3, radius=1); sc = [(1.2, .9, .75), (1, 1.1, 1.0), (1.5, .8, .6)][v]
    for q in o.bm.verts: p = q.co.copy(); cell = mn.cell(p * 1.3 + Vector((v * 7, 0, 0))); n_ = mn.noise(p * 1.1 + Vector((v * 9, 1, 2))) * .38 + mn.noise(p * 2.7 + Vector((v, 5, 0))) * .16 + mn.noise(p * 6) * .05; q.co = Vector((p.x * sc[0], p.y * sc[1], p.z * sc[2])) * (1 + n_)
    out(o, lambda c, f: tuple(x * (.55 + .4 * max(0, min(1, c.z + .6)) + .25 * mn.noise(c * 4)) for x in (.27, .25, .225)))
[bpy.data.objects.remove(q) for q in list(scene.objects) if q.type != 'MESH']; export(OUT)
