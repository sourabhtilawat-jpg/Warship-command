# The fleet, one function per hull family.   python3 tools/blender/ships.py <name> <out.glb> [bakeRes]
from kit import *
name, OUT = sys.argv[1], sys.argv[2]; RES = int(sys.argv[3]) if len(sys.argv) > 3 else 1024

def patrol():                                                                                  # fast attack craft, 40 m
    CFG.update(plate=(3, 1.1, 2, 1.1), splitz=.4, ao=1.6); h = Hull(40, 8.6, 1.9, 2.3, 3.9, 2.1, flare=.75, full=.5, sharp=2.1, stern=.88, rake=.085, bulb=False, NS=48, sheer0=.45); h.fit(2, .55); S, RL = Obj('Super'), Obj('Rails'); d = h.dk
    block(S, -9, 7.6, 3.1, 2.8, 2.0, 4.7, 1.8, .7, .9, .1); bridge(S, -1.5, 5.6, 2.75, 2.35, 4.6, 7.0, 1.5, .7, .75, .2, 5.55, .85, 5, 3, 4, .25); block(S, -8.4, -2, 1.7, 1.35, 4.6, 5.9, .4, .4, .3, .2)
    mast(S, .4, 7.0, 10.4, .75, [(9.1, 1.7), (10.1, 1.1)], 2.2, .6); radar(0, 1.2, 8.75, 1.9, .55); S.box((0, 1.25, 8.68), (1.0, 1.1, .08), 'sup'); satdome(S, 1.75, -.8, 7.1, .42); satdome(S, 0, -3.2, 5.9, .55, (1,)); whip(S, 2.1, -1.2, 7, 4)
    gun('gunA', 11.6, d(11.6) + .05, .62); ciws('A', -6.4, 5.95, 0, .7); canisters(S, -12.2, d(-12) + .35, .62, .1, 2); boat(S, 0, -17.2, d(-17) + .35, .62, False, (1,)); crane(S, 2.4, -14.6, d(-14), 1.7, 3.2, 200, .4)
    door(S, 3.02, 2.6, 3.2, .85); door(S, 2.95, -6.6, 3.2, .85); [win(S, 2.92, y, 3.7, .8) for y in (-4.4, -2.6, .2, 5)]; ladder(S, 1.55, -8.4, 4.7, 5.9, k=.8)
    rafts(S, 3.45, (-7.6, -5.2), 2.1, .55); h.bits(S, (17, 14.5, -18.6), .55); vent = [(-2.4, 2.4, -14.5, -10, 2.3, 0)]; clutter(S, 3, [(-1.2, 1.2, 8.6, 9.2, d(8.8), 2), (-2, 2, -15.6, -14.6, d(-15), 2)], .6)
    for sd in (1, -1): S.box((sd * 4.05, -15, 1.0), (.3, 1.4, .5), 'soot', bev=.05)                # side exhausts
    empty('Stack_0', 3.9, -15, 1.4); empty('Stack_1', -3.9, -15, 1.4); h.rail(RL, -19.4, 18.8, .85, .1, 22); RL.rail([(-2.2, -1, 7.15), (-2.2, 3, 7.15), (-1.2, 4.6, 7.15), (1.2, 4.6, 7.15), (2.2, 3, 7.15), (2.2, -1, 7.15)], .8)

def frigate():                                                                                 # multi-role frigate, 84 m
    CFG.update(plate=(5, 1.8, 2.6, 1.5), splitz=.6, ao=2.2, heli=[(0, -34.4, 3.9, False)]); h = Hull(84, 11.8, 4.4, 4.7, 7.4, 4.4, stern=.86, deck=lambda y: 'heli' if y < -28.6 else 'deck'); h.fit(2, .8); S, RL = Obj('Super'), Obj('Rails'); d = h.dk
    block(S, -7, 19, 5.3, 4.85, 4.3, 8.8, 2.8, .9, 1.7, .2); bridge(S, 1.5, 14.6, 4.6, 3.9, 8.7, 12.4, 2.5, 2.0, 1.2, .7, 10.7, 1.05, 6, 4, 5, .45); wing(S, 4.3, 10, 9.9, 1.9, 2.4); block(S, 2.6, 9.8, 2.5, 1.9, 12.4, 14.0, 1.1, 1, .6, .4)
    S.loft(oct_(-14.5, -6.6, 4.2, .6, .6), oct_(-14.4, -6.7, 4.0, .6, .6), 4.3, 7.0, 'sup', 'deck', .08); block(S, -28.4, -14.4, 5.2, 4.8, 4.2, 9.4, .9, .5, .4, .05); hangar(S, -28.4, 4.0, 4.8, 3.7, 2); block(S, -28.3, -25.8, 1.0, .8, 9.4, 10.5, .2, .2, .1, .1)
    funnel(S, -11, 2.9, 7.0, 6.9, 12.0, 3, .9, .8); mast(S, 6, 13.9, 20.6, 1.6, [(16.6, 3.4), (18.8, 2.4)], 3.5, .85); S.box((0, 8.2, 16.1), (1.8, 1.5, .14), 'sup'); radar(0, 8.2, 16.2, 2.8, .85); arrays(S, ((45, 3.55, 13), (135, 3.7, 3.4)), 1.0, 10.0); bigradar(0, -18.4, 9.45, 3.2, 1.7)
    satdome(S, 3.0, -4.4, 8.8, .9); satdome(S, 3.2, -16.5, 9.4, .7); whip(S, 4.2, -5.6, 8.8, 5.5); whip(S, 4, -26, 9.4, 5); vls(S, 0, 21.9, 4, 4, d(22) + .3, .98); gun('main', 28.6, d(28.6) + .1, .92); ciws(1, 17.1, 8.85, 0, .9); ciws(2, -23.4, 9.45, 0, .9)
    canisters(S, -4.2, 9.3, .8, 0, 2); boat(S, 4.75, -11.6, 7.4, .82, True, dz=.5); [door(S, 5.18, y, 5.7) for y in (14, 3, -5.5)]; [door(S, 5.1, y, 5.6) for y in (-16, -24)]; [win(S, 5.05, y, 7.4) for y in (12, 8, 6.6, 0, -3, -18, -21)]; ladder(S, 5.2, -1.4, 4.5, 8.8, 4.95); ladder(S, 5.1, -26, 4.4, 9.4, 4.85)
    rafts(S, 5.45, (-20, -17.4, -8, -5.4), d, .8); h.bits(S, (38, 32, -29.6, -40), .8); clutter(S, 5, [(-3, 3, -21.5, -16, 9.4, 4), (-2.5, 2.5, -14, -13.6, 7, 1)], .85); S.box((0, 31.6, d(31.6) + .5), (5.6, .12, 1.0), 'sup')
    h.rail(RL, -28.6, 40, 1, .1, 26); [RL.rail([(sd * 4.6, -28.2, 9.4), (sd * 4.6, -15, 9.4)]) for sd in (1, -1)]; [RL.rail([(sd * 4.65, -6.6, 8.8), (sd * 4.65, .8, 8.8)]) for sd in (1, -1)]; RL.rail([(-4, 3, 12.55), (-4, 11.6, 12.55), (-1.9, 13.9, 12.55), (1.9, 13.9, 12.55), (4, 11.6, 12.55), (4, 3, 12.55)])

def stealth():                                                                                 # tumblehome stealth destroyer, 118 m x 18
    CFG.update(plate=(8, 3, 4, 2.6), rust=.35, splitz=.7, heli=[(0, -48, 4.6, False)]); h = Hull(118, 18, 6, 6.0, 6.4, 5.6, flare=1, full=.42, sharp=1.9, stern=.95, rake=-.06, tumble=.2, bulb=False, wl=.99, deck=lambda y: 'heli' if y < -38 else 'deck'); h.fit(2, 1); S, RL = Obj('Super'), Obj('Rails'); d = h.dk
    hexa = lambda y0, y1, w, c: [(-w + c * .5, y0), (w - c * .5, y0), (w, y0 + c), (w, y1 - 2 * c), (w * .32, y1), (-w * .32, y1), (-w, y1 - 2 * c), (-w, y0 + c)]
    S.loft(hexa(-37.5, 24, 6.9, 3.2), hexa(-36.6, 17, 5.6, 2.8), 5.8, 11.0, 'sup', 'deck', .12); S.loft(hexa(-14, 15.4, 5.2, 3.2), hexa(-11, 9, 3.3, 2.0), 10.9, 21.0, 'sup', 'deck', .12); S.loft(hexa(-9, 6.4, 2.6, 1.5), hexa(-7.4, 4, 1.5, 1), 20.9, 25.0, 'sup', 'panel', .08)
    f0 = .34; P0, P1 = hexa(-14, 15.4, 5.2, 3.2), hexa(-11, 9, 3.3, 2.0); Q = [(a[0] + (b[0] - a[0]) * f0, a[1] + (b[1] - a[1]) * f0) for a, b in zip(P0, P1)]; zz = 10.9 + 10.1 * f0; panes(S, Q[4], Q[5], 3, zz, 1.1, .7); panes(S, Q[3], Q[4], 8, zz, 1.1, .45); panes(S, Q[5], Q[6], 8, zz, 1.1, .45)
    for sd in (1, -1):
        for y, z, a, w in ((-2, 17.2, 90, 2.6), (8.3, 18.0, 33, 1.5), (-7, 13.5, 90, 2.2)): n_ = Vector((sd * math.sin(R(a)), math.cos(R(a)), .19)).normalized(); X = 5.2 - 1.9 * (z - 10.9) / 10.1 if a == 90 else 2.55; c = Vector((sd * X, y, z)); S.cyl(c - n_ * .3, c + n_ * .08, w * .7, w * .7, 'panel', 4)
        S.box((sd * 6.35, -20, 7.9), (.12, 5, 2.3), 'panel', ry=-sd * 14); S.box((sd * 6.35, -28, 7.9), (.12, 3, 2.3), 'panel', ry=-sd * 14)
        for y in range(-34, 34, 4): S.box((sd * (h.hb(y) - 1.3), y, d(y) + .22), (1.6, 3.5, .28), 'sup', bev=.05, top='panel') if abs(y + 2) > 0 else None                # peripheral launch cells
    S.box((0, -24, 11.2), (4.4, 9, .5), 'panel', bev=.1); [S.box((x, y, 11.5), (1.5, 1.9, .3), 'soot') for x in (-1, 1) for y in (-26.6, -24, -21.4)]; empty('Stack_0', 0, -24, 12.4); empty('Mast', 0, -2, 25); hangar(S, -37.4, 5.6, 6.0, 4.2, 2)
    gun('stealthA', 34, d(34) + .1, 1.15); gun('stealthB', 26.4, d(26.4) + .1, 1.15); ciws(1, -32.5, 11.05); [door(S, 6.5, y, 7.1) for y in (6, -8)]; boat(S, 0, -56.4, d(-56) + .3, .8, False, (1,)); h.bits(S, (50, -40, -57), .9)
    h.rail(RL, -57, -38, 1, .2, 10)

def icebreaker():                                                                              # polar icebreaker, 118 m x 22
    CFG.update(plate=(5, 2, 3, 1.9), splitz=1.6, rust=1.5, heli=[(0, -47, 5.4, False)]); h = Hull(118, 22, 7.4, 8.2, 11.2, 7.2, flare=.6, full=.6, sharp=2.9, stern=.93, rake=.1, bulb=False, deck=lambda y: 'heli' if y < -37 else 'deck'); h.fit(2, 1.25); S, RL = Obj('Super'), Obj('Rails'); d = h.dk
    block(S, -14, 24, 9.4, 9.0, 8, 14.2, 2.4, 1, 1, .2); block(S, -10, 21.6, 8.4, 8.0, 14.1, 18.4, 2.2, 1, .7, .2); bridge(S, 2, 19.6, 8.2, 7.6, 18.3, 23, 2.6, 1.6, .8, .3, 20.6, 1.35, 11, 4, 6, .4); wing(S, 7.6, 14, 19.8, 3.2, 3.4)
    for i in range(2):
        for y in range(-11, 22, 3): win(S, (9.15, 8.15)[i], y, (11.8, 16.4)[i], 1.1)
    block(S, -36.4, -20, 8, 7.6, 7.4, 13.8, .8, .6, .2, .1); hangar(S, -36.4, 7.0, 7.4, 5.0, 2); block(S, -20.4, -13.6, 7.4, 7.2, 7.6, 11, .5, .5, .1, .1); funnel(S, -16.6, 4.2, 7.6, 10.9, 19.2, 4, 1.2, 1.1); mast(S, 9, 22.9, 31, 1.7, [(26, 4.2), (28.8, 3)], 4); S.box((0, 11.6, 25), (2, 1.7, .16), 'sup'); radar(0, 11.6, 25.1, 3.6)
    satdome(S, 5.4, 4.4, 23, 1.3); satdome(S, 5, -30, 13.8, 1.1); whip(S, 7, 3, 23, 6); crane(S, 8, -9, 8.1, 9, 15, -80, 1.2, 'yellow'); crane(S, 0, 36, d(36), 6, 13, 95, 1.0, 'yellow'); gun('main', 33, d(33) + 1.6, 1.1); S.box((0, 33, d(33) + .8), (5, 6, 1.7), 'sup', bev=.1); ciws(1, 20.6, 18.45); ciws(2, -25, 13.85)
    boat(S, 9.6, -5, 14.8, 1.35, True, dz=.8); rafts(S, 8.6, (-22, -25, -28, -31), lambda y: 7.4, 1.0); [door(S, 9.3, y, 9.7) for y in (18, 4, -12)]; ladder(S, 9.3, 12, 8.4, 14.2, 9.05); h.bits(S, (52, 45, -38, -56), 1.15); S.box((0, 26.8, d(27) + .7), (7, 4, 1.4), 'deck', bev=.1); vls(S, 0, 26.8, 6, 3, d(27) + 1.6)
    clutter(S, 9, [(-6, 6, 38, 44, d(41), 4), (-5, 5, -34, -23, 13.8, 6), (-6, 6, -9, 1, 18.4, 5)]); h.rail(RL, -37, 56, 1.1, .15, 28); RL.rail([(-7.6, 3, 23.2), (-7.6, 16, 23.2), (-4.6, 19, 23.2), (4.6, 19, 23.2), (7.6, 16, 23.2), (7.6, 3, 23.2)])
    for sd in (1, -1): RL.rail([(sd * 8.7, -13, 14.2), (sd * 8.7, -10, 14.2)]); RL.rail([(sd * 7.4, -36, 13.8), (sd * 7.4, -20, 13.8)])

def battleship():                                                                              # super-battleship, 204 m x 30
    CFG.update(plate=(7, 2.6, 3.4, 2.1), splitz=1.1, ao=4); h = Hull(204, 30, 9.6, 8.6, 12.4, 8.0, flare=.45, full=.56, sharp=2.2, stern=.62, rake=.05, wl=.97, NS=80, deck='wood'); h.fit(4, 1.7); S, RL = Obj('Super'), Obj('Rails'); d = h.dk; k = .98
    S.loft(oct_(-46, 40, 11.6, 5, 5), oct_(-45.6, 39, 11.3, 4.9, 4.9), 8.3, 12.4, 'sup', 'deck', .12); S.loft(oct_(-36, 33, 9.4, 4, 4), oct_(-35.6, 32, 9.0, 3.8, 3.8), 12.3, 16, 'sup', 'deck', .12)
    block(S, 9, 31, 6.4, 5.8, 15.9, 21, 3, 2, 1.0, .4); bridge(S, 11, 29.4, 5.2, 4.7, 20.9, 25.2, 2.4, 1.8, .8, .5, 23.0, 1.2, 6, 4, 6, .4); wing(S, 4.7, 24, 22.2, 4.2, 3.0); block(S, 13, 26, 4.2, 3.6, 25.2, 30.4, 1.8, 1.6, .8, .5); bridge(S, 14, 25.4, 3.8, 3.4, 30.3, 33.8, 1.5, 1.4, .5, .4, 32.0, .9, 4, 3, 4, .3); wing(S, 3.4, 21, 31.4, 2.4, 2.2)
    S.cyl((0, 19.5, 33.8), (0, 19.5, 36.4), 2.4, 2.1, 'sup', 18); S.box((0, 19.8, 37.3), (12.5, 1.9, 1.9), 'sup', bev=.3); [S.cyl((sd * 5.7, 19.8, 37.3), (sd * 5.7, 21, 37.3), .65, .65, 'panel', 12) for sd in (1, -1)]; mast(S, 16.4, 33.8, 46, 1.5, [(40, 4.6), (43.4, 3.2)], 6, 1.4); bigradar(0, 21, 38.3, 5.4, 2.8)
    S.cyl((0, 34.4, 15.8), (0, 34.4, 18.6), 3.2, 3.0, 'sup', 18); S.box((0, 34.6, 19.4), (8.4, 1.6, 1.6), 'sup', bev=.25); funnel(S, 0, 4.4, 11, 15.9, 28.6, 3, 1.6, 1.5); funnel(S, -16, 4.2, 10, 15.9, 26.8, 3, 1.6, 1.4)
    block(S, -34, -24, 4.6, 3.9, 15.9, 23, 1.6, 1.6, .9, .7); mast(S, -28, 22.9, 36, 1.7, [(28.4, 4.4), (32.4, 3.2)], 5, 1.3); radar(0, -25.6, 23.2, 5.2, 1.5); S.box((0, -31.4, 24), (7, 1.4, 1.4), 'sup', bev=.2)
    battery('mainA', 66, d(66) + 1.3, k, 3, 1.5); battery('mainB', 46.4, d(46) + 5.6, k, 3, 6); battery('mainC', -53.6, d(-53) + 5.6, k, 3, 6); battery('mainD', -73.6, d(-73) + 1.3, k, 3, 1.5)
    sec = [(27, 12.45, 12.5), (15, 12.45, 12.5), (3, 12.45, 12.5), (-9, 12.45, 12.5), (-21, 12.45, 12.5)]
    for i, (y, z, x) in enumerate(sec):
        for sd in (1, -1):
            S.box((sd * 11.4, y, 10.6), (3.4, 6.2, 3.8), 'sup', bev=.12)
            if i % 2: gun(f'sec{"R" if sd > 0 else "L"}{i}', y, z, .92, sd * 11, 2)
            else: S.cyl((sd * 11, y, 12.3), (sd * 11, y, 12.9), 1.7, 1.7, 'dark', 16); S.box((sd * 11, y, 14), (3.0, 4.2, 2.3), 'sup', bev=.14, taper=.8); [S.cyl((sd * (11 + q), y + 1.6, 14.2), (sd * (11 + q) + sd * .8, y + 7, 15.2), .2, .15, 'steel', 10) for q in (-.55, .55)]
    ciws(1, 29.6, 21.05, 0, 1.3); ciws('2', -36, 16.05, 4.4, 1.25); ciws('3', -36, 16.05, -4.4, 1.25); [boat(S, 8.2, y, 17.2, 1.45, True, dz=.8, col='panel') for y in (-6, -24.5)]; crane(S, 0, -41, 12.4, 9, 15, -90, 1.5); [canisters(S, y, 17, 1.25, 4.4, 2) for y in (7.4,)]
    [win(S, 11.42, y, 11.2, 1) for y in range(-42, 36, 5)]; [win(S, 9.12, y, 14.6, 1) for y in range(-33, 30, 5)]; [door(S, 11.45, y, 9.6) for y in (33, -40, -3)]; ladder(S, 11.5, -15, 8.6, 12.4, 11.35); ladder(S, 9.3, 9, 12.4, 16, 9.05); ladder(S, 6, 12, 16, 21, 5.85)
    rafts(S, 10.4, (-38, -34.6, -31.2, 20, 9, -3.4), 12.4, 1.1); satdome(S, 6.6, 10, 16, 1.3); satdome(S, 3.4, -32, 23, 1.0); whip(S, 8, -34, 16, 9); h.bits(S, (95, 86, -88, -98), 1.6)
    for i in range(16): y = 80 - i * 1.35; [S.box((sd * 2.0, y, d(y) + .35), (.5, 1.0, .35), 'dark', rz=(i % 2) * 40) for sd in (1, -1)]
    clutter(S, 11, [(-7, 7, -35, -34, 16, 3), (-8, 8, 35, 38, 12.4, 6), (6.5, 8, 10, 30, 16, 5), (-8, -6.5, 10, 30, 16, 5), (-6, 6, 52, 53, d(52), 0), (-9, 9, -90, -84, d(-87), 6), (-5, 5, 76, 84, d(80), 5)], 1.2); [S.box((sd * 3.4, 57.6, d(57) + .8), (7, .25, 1.6), 'sup', rz=-sd * 20) for sd in (1, -1)]
    h.rail(RL, -100, 100, 1.1, .2, 44); [RL.rail([(sd * 11, -44, 12.45), (sd * 11, 34, 12.45)], 1.1) for sd in (1, -1)]; [RL.rail([(sd * 8.8, -33, 16.05), (sd * 8.8, 28, 16.05)], 1.1) for sd in (1, -1)]

def arsenal():                                                                                 # nuclear arsenal ship / battlecruiser, 240 m x 33
    CFG.update(plate=(8, 2.8, 3.6, 2.3), splitz=1.2, ao=4, heli=[(0, -103, 7, False)]); h = Hull(240, 33, 9.6, 10.0, 15.4, 9.0, flare=.7, full=.55, sharp=2.4, stern=.8, rake=.075, NS=80, deck=lambda y: 'heli' if y < -90 else 'deck'); h.fit(4, 1.8); S, RL = Obj('Super'), Obj('Rails'); d = h.dk
    block(S, -14, 44, 14, 13.2, 9.6, 18, 7, 2, 3, .3); block(S, -8, 38, 11.4, 10.2, 17.9, 26, 6, 4, 2.4, 1); bridge(S, 2, 34, 9.2, 8.0, 25.9, 34, 5, 4, 2, 1.2, 30.4, 1.9, 11, 6, 8, .45); wing(S, 8.2, 24, 29.4, 5, 4.4); block(S, 6, 26, 5.4, 4.2, 34, 38.6, 2.4, 2.2, 1.2, 1)
    mast(S, 14, 38.5, 54, 3.0, [(45, 6.4), (50, 4.6)], 7, 1.6); S.box((0, 18.6, 43.4), (4, 3.4, .25), 'sup'); radar(0, 18.6, 43.6, 6.4, 1.8); arrays(S, ((45, 8.7, 31), (135, 8.8, 4.6)), 2.7, 21.6)
    block(S, -62, -13.6, 11.6, 10.8, 9.4, 16.4, 2, 1.4, .4, .3); block(S, -56, -34, 6.6, 5.0, 16.3, 26, 2.6, 2.6, 2, 1.4); mast(S, -44, 25.9, 38, 2.4, [(31, 5), (35, 3.6)], 6, 1.5); bigradar(0, -50, 26.1, 6.6, 3.4); block(S, -90, -61.6, 13, 12.2, 9.0, 18, 2, 1.2, .5, .2); hangar(S, -90, 11, 9.1, 7.4, 2); empty('Stack_0', 0, -44, 40)
    vls(S, 0, 58.6, 12, 12, d(58) + .35, 1.55); vls(S, 0, -25, 10, 8, 16.7, 1.5); vls(S, 0, -73, 12, 9, 18.3, 1.5); battery('mainA', 84, d(84) + 1.6, .92, 3, 2); battery('mainB', -61.5, 18.0 + 1.6, .0001, 1, 1) if False else None; gun('main2', 45.4, 18.05, 1.5, 0, 2); gun('main3', -86, 18.05, 1.5, 0, 2)
    for i, (y, z, x) in enumerate(((30, 26, 8.4), (-58, 16.5, 8.6), (-10, 18.0, 11.4))): ciws(f'{i}R', y, z, x, 1.5); ciws(f'{i}L', y, z, -x, 1.5)
    canisters(S, -9, 19, 1.6, 0, 3); [boat(S, 13, y, 17.6, 1.7, True, dz=.7) for y in (-22, -36)]; satdome(S, 8, 0, 26, 2.2); satdome(S, 4, -58, 16.4, 1.5); satdome(S, 9.4, -64, 18, 1.6); whip(S, 11, -12, 18, 10); whip(S, 11, -88, 18, 10)
    [win(S, 13.6, y, 14.8, 1.5) for y in range(-10, 36, 5)]; [win(S, 11, y, 22.4, 1.5) for y in range(-2, 30, 6)]; [win(S, 11.3, y, 13.6, 1.5) for y in range(-58, -16, 6)]; [door(S, x, y, z, 1.3) for x, y, z in ((13.95, 34, 11.4), (13.95, 4, 11.4), (11.6, -30, 10.8), (13, -70, 10.6))]; ladder(S, 13.8, 0, 10, 18, 13.35, 1.3); ladder(S, 12.9, -80, 9.4, 18, 12.4, 1.3)
    rafts(S, 14.6, range(-54, -14, 5), d, 1.45); h.bits(S, (110, 98, -92, -114), 1.8); clutter(S, 13, [(-9, 9, -16, -14, 16.4, 4), (-4, 4, -8, 0, 26, 5), (-10, 10, -61, -58, 16.4, 4), (-7, 7, 70, 72, d(71), 0), (-6, 6, 95, 102, d(98), 6)], 1.4); [S.box((sd * 5, 74, d(74) + .9), (10, .3, 1.8), 'sup', rz=-sd * 20) for sd in (1, -1)]
    helo(S, 0, -103, d(-103) + .1, 8, 1.35); h.rail(RL, -90, 117, 1.25, .2, 44); [RL.rail([(sd * 12, -89, 18.05), (sd * 12, -63, 18.05)], 1.25) for sd in (1, -1)]; [RL.rail([(sd * 10.6, -61, 16.45), (sd * 10.6, -15, 16.45)], 1.25) for sd in (1, -1)]

def carrier():                                                                                 # supercarrier, 300 m, hull 36, deck 66 overall
    DZ = 17.4; CFG.update(plate=(9, 3.2, 4, 2.6), splitz=1.4, ao=6, lines=[(-13, -146, -13.5, 146, .001, 0)]); h = Hull(300, 37, 10.5, 12.5, 15.5, 12.5, flare=.55, full=.6, sharp=2.4, stern=.8, rake=.06, NS=72); h.fit(4, 2.2, .93); bpy.data.objects.remove(bpy.data.objects['Ref']); empty('Ref', 58, 306, 0)
    S, RL, H = Obj('Super'), Obj('Rails'), h.o; D = Obj('Flight'); P = [(-14, -150), (20, -150), (24, -138), (24, -96), (30, -88), (30, 60), (26, 74), (17, 100), (15, 150), (-15, 150), (-17, 96), (-30, 40), (-34, 20), (-34, -40), (-26, -74), (-20, -112), (-18, -138)]
    V0 = [(x * .985, y, DZ - 1.4) for x, y in P]; V1 = [(x, y, DZ) for x, y in P]; n = len(P); D.add(V0 + V1, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], 'hull')
    # triangulated grid top so the ski-jump variant can bend it
    D.add([(x, y, DZ) for x, y in P], [tuple(range(n))], 'heli'); bmesh.ops.triangulate(D.bm, faces=[f for f in D.bm.faces if len(f.verts) > 4])
    for y in range(-140, 150, 10): bmesh.ops.bisect_plane(D.bm, geom=list(D.bm.verts) + list(D.bm.edges) + list(D.bm.faces), plane_co=(0, y, 0), plane_no=(0, 1, 0))
    for sd in (1, -1):                                                                         # sponsons flaring from the hull to the deck edge, open hangar bays
        for i in range(len(h.rings) - 1):
            a, b = h.rings[i][-1], h.rings[i + 1][-1]
            def edge(y):
                xs = []
                for (x0, y0), (x1, y1) in zip(P, P[1:] + P[:1]):
                    if (y0 - y) * (y1 - y) <= 0 and y0 != y1: xs.append(x0 + (x1 - x0) * (y - y0) / (y1 - y0))
                return (max(xs) if sd > 0 else -min(xs)) if xs else 14
            ya, yb = max(-149, min(149, a[1])), max(-149, min(149, b[1])); 
            if abs(yb - ya) > .05: H.add([(sd * a[0], a[1], a[2]), (sd * b[0], b[1], b[2]), (sd * edge(yb) * .985, yb, DZ - 1.35), (sd * edge(ya) * .985, ya, DZ - 1.35)], [(0, 1, 2, 3) if sd > 0 else (3, 2, 1, 0)], 'hull')
        for y in range(-120, 110, 12): win(S, h.side(y, 8) - .1, y, 8.2, 1.6)
        for y in (-128, -60, 52, 96): x = h.hb(y) + 3; S.box((sd * x, y, 12.4), (6, 9, .4), 'sup', top='deck'); S.box((sd * (x + 3), y, 13), (.15, 9, 1.1), 'sup'); S.cyl((sd * (x + 2), y, 12.3), (sd * h.hb(y) * .98, y, 9), .3, .3, 'sup', 6)
        for y in (-104, -20, 34): S.box((sd * (28.5 if y > -80 else 23) if sd > 0 else -(33 if y in (-20,) else 22 if y < -80 else 30), y, DZ - 2.0), (1.6, 15, .5), 'dark')
        for y in range(-60, 60, 5): RL.box((sd * (31.1 if sd > 0 else 1), y, DZ - .5), (1.8, 4.6, .08), 'rail', ry=-8) if sd > 0 else None
    CFG['lines'] = [(4, -146, -21, 44, .35, 0), (12.5, -146, -10.5, 44, .28, 0), (-5, -146, -31, 44, .28, 0), (6, 40, 4, 148, .22, 9), (-9, 40, -9, 148, .22, 9), (11.5, 40, 12, 148, .16, 0), (-14.5, 60, -14.5, 148, .16, 0), (-13, -146, 13, -146, .4, 0), (15, -140, 16, 30, .2, 5)]
    CFG['heli'] = [(22, 46, 4, False), (22, 28, 4, False)]
    for y in (-108, -99, -90, -81): x = 7 - (y + 146) * .13; S.cyl((x - 13, y - 1.8, DZ + .1), (x + 11, y + 1.8, DZ + .1), .09, .09, 'steel', 5)                           # arrestor wires
    for x, y in ((25.4, -66), (25.4, 4), (25.4, 34)): S.box((x, y, DZ + .02), (9, 15, .1), 'panel')                                                                  # lifts
    for x0, y0, x1, y1 in ((6, 66, 5, 147), (-9, 60, -9, 147), (-23, 0, -30, 60)): S.cyl((x0, y0, DZ + .03), (x1, min(y1, 146), DZ + .03), .16, .16, 'steel', 4)       # catapult tracks
    for x, y, a in ((6, 60, 0), (-9, 54, 0)): S.box((x, y, DZ + 1.6), (9, .3, 3.6), 'panel', rx=32); S.box((x, y - .9, DZ + .8), (.3, 2.2, .3), 'steel', rx=-32)
    z = DZ; xo = 25.2; n0 = len(S.bm.verts); keep = set(S.bm.verts)                             # island, built on the centreline then shifted to starboard
    block(S, -44, -14, 4.4, 4.1, z, z + 8, 1.6, 1.2, .5, .3); block(S, -42, -15, 4.1, 3.8, z + 7.9, z + 13, 1.6, 1.2, .5, .3); bridge(S, -34, -14.4, 4.6, 4.2, z + 12.9, z + 17.6, 1.7, 1.2, .5, .3, z + 15.1, 1.5, 5, 3, 9, .1); bridge(S, -32, -18, 3.8, 3.4, z + 17.5, z + 21.6, 1.5, 1.2, .4, .3, z + 19.4, 1.3, 4, 3, 7, .1)
    for i, zz in enumerate((4.6, 10.6)): [win(S, 4.12 - i * .2, y, z + zz, 1.4) for y in range(-40, -16, 4)]
    door(S, 4.35, -22, z + 1.3, 1.1); door(S, 4.35, -36, z + 1.3, 1.1); arrays(S, ((45, 3.9, -15.6),), 1.5, z + 10.6, .1); block(S, -41.6, -35, 2.6, 2.1, z + 13, z + 19, .8, .8, .4, .3); satdome(S, 2.6, -42, z + 13, 1.2); whip(S, 3.8, -40, z + 13, 9); ladder(S, 4.4, -29, z + .3, z + 8, 4.15, 1.2)
    for v in S.bm.verts:
        if v not in keep: v.co.x += xo
    M_ = Obj('IslandMast'); mast(M_, -25, z + 21.5, z + 36, 1.9, [(z + 27, 4.8), (z + 32, 3.4)], 6, 1.5); 
    for v in M_.bm.verts: v.co.x += xo
    bpy.data.objects['Mast'].location.x = xo; empty('Stack_0', xo, -38, z + 21); radar(xo, -20.6, z + 25.4, 5.4, 1.6); S.box((xo, -21, z + 25.2), (3, 3.4, .25), 'sup'); bigradar(xo, -38, z + 19, 6.4, 3.6)
    J = Obj('Jets'); JZ = DZ + .02
    for i, (x, y, a, f) in enumerate([(24, 66, 118, 1), (22, 78, 118, 1), (20, 90, 120, 1), (25, 54, 118, 1), (26, -54, 95, 1), (25, -84, 60, 1), (20, -100, 60, 1), (15, -112, 60, 1), (10, -124, 60, 1), (6, 54, 2, 0), (-9, 47, 2, 0), (-20, -84, -20, 1), (-24, -66, -22, 1)]): jet(J, x, y, JZ, a, 1.25, f)
    helo(J, 22, 46, JZ, 10, 1.2); helo(J, 22, 28, JZ, 4, 1.2)
    for x, y, a, c in ((14, -30, 20, 'yellow'), (16, -8, 80, 'yellow'), (12, 44, 0, 'white'), (17, 14, 90, 'yellow')): J.box((x, y, JZ + .8), (1.7, 3.6, .9), c, rz=a, bev=.12); J.box((x, y, JZ + 1.6), (1.4, 1.2, .8), 'panel', rz=a, bev=.08); J.box((x, y, JZ + .3), (1.8, 2.6, .5), 'rubber', rz=a)
    ciws('1', -140, 13.0, 16.5, 1.6); ciws('2', 98, 12.7, 19.4, 1.6); ciws('3', -60, 12.7, -22, 1.6) if False else None; h.bits(S, (), 1)

def submarine():                                                                               # nuclear attack/missile submarine, 104 m x 12
    CFG.update(plate=(4, 1.6, 2, 1.6), ao=1.6, rust=.25); L, r = 104, 5.9; H = Obj('Hull'); NS, NR = 64, 28; rings = []; bmv = H.bm.verts.new; prof = lambda t: math.sqrt(max(0, 1 - ((.115 - t) / .115) ** 2)) if t < .115 else 1 if t < .68 else max(.075, 1 - ((t - .68) / .32) ** 1.7 * .925)
    for i in range(NS + 1): u = i / NS; t = u ** 1.5 * .2 if u < .4 else .0506 + (u - .4) / .6 * .9494; rr = r * max(prof(t), .02); rings.append([bmv((rr * math.sin(2 * math.pi * j / NR), L / 2 - t * L, rr * math.cos(2 * math.pi * j / NR) * .97 + (.35 * sm(.13, .2, t) * sm(.75, .66, t) if j in (0, 1, NR - 1) else 0))) for j in range(NR)])
    for i in range(NS):
        for j in range(NR): H.face([rings[i][j], rings[i][(j + 1) % NR], rings[i + 1][(j + 1) % NR], rings[i + 1][j]][::-1], 'tile' if math.cos(2 * math.pi * (j + .5) / NR) > -.55 else 'anti')
    H.face(rings[0], 'tile'); H.face(rings[-1][::-1], 'tile'); empty('Ref', 2 * r, L, 0); empty('Deck', 0, 0, r * .8); S = Obj('Super'); T = r * .97
    foil = lambda y0, y1, w: [(-w * .12, y0), (w * .12, y0), (w * .7, y0 + (y1 - y0) * .3), (w, y0 + (y1 - y0) * .62), (w * .72, y0 + (y1 - y0) * .87), (w * .22, y1), (-w * .22, y1), (-w * .72, y0 + (y1 - y0) * .87), (-w, y0 + (y1 - y0) * .62), (-w * .7, y0 + (y1 - y0) * .3)]
    S.loft(foil(15.4, 31, 1.75), foil(16.4, 29.4, 1.35), T - .8, T + 6.6, 'tile', 'tile', .3); S.loft(foil(14, 33.6, 2.3), foil(15.2, 31.4, 1.75), T - 1.2, T + 1.0, 'tile', 'tile', .3)
    panes(S, (.75, 28.35), (-.75, 28.35), 3, T + 5.3, .55, .1); S.box((0, 27, T + 6.65), (1.4, 1.6, .15), 'dark')
    for y, h_, q in ((24.4, 4.6, .17), (23, 3.6, .22), (21.4, 5.4, .13), (19.8, 2.6, .3), (25.6, 3, .1)): S.cyl((0, y, T + 6.4), (0, y, T + 6.6 + h_), q, q * .8, 'steel' if q < .2 else 'dark', 8); S.box((0, y + .1, T + 6.7 + h_), (q * 2.6, q * 3, q * 3), 'dark', bev=.04)
    def fin(p, q, tk, m='tile'): S.add([tuple(Vector(v) + Vector(tk)) for v in p] + [tuple(Vector(v) - Vector(tk)) for v in p], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], m)
    for sd in (1, -1): fin([(sd * 1, 26.8, T + 3.9), (sd * 5.6, 25.7, T + 3.9), (sd * 5.6, 24, T + 3.9), (sd * 1, 23.2, T + 3.9)], 0, (0, 0, .16)); fin([(sd * 1, -41, 0), (sd * 6.6, -44.4, 0), (sd * 6.6, -47.4, 0), (sd * 1, -47.6, 0)], 0, (0, 0, .24)); fin([(0, -39.6, sd * 1), (0, -43.6, sd * 6.9), (0, -46.8, sd * 6.9), (0, -47.4, sd * 1)], 0, (.24, 0, 0)); S.box((sd * 6.6, -45.9, 0), (.35, 3.4, 2.6), 'tile', bev=.08)
    for i in range(8):
        for sd in (1, -1): S.cyl((sd * 1.75, 8 - i * 3.1, T * .93), (sd * 1.75, 8 - i * 3.1, T * .995 + .03), 1.12, 1.08, 'tile', 20); S.box((sd * 2.85, 8 - i * 3.1, T * .9), (.35, .5, .1), 'dark', ry=sd * 28)
    for y in (38, -24, 12.6): S.cyl((0, y, T + .1), (0, y, T + .42), .62, .6, 'dark', 16)
    for sd in (1, -1):
        for y in (43, 34, -20, -30): [S.cyl((sd * 1.5, y + q, T * .9), (sd * 1.5, y + q, T * .9 + .75), .13, .16, 'steel', 8) for q in (-.35, .35)]
        for i in range(3): S.cyl((sd * 5.2, 40.5 - i * .1, -.6 - i * 1.5), (sd * 4.6, 46.5, -.6 - i * 1.1), .42, .42, 'dark', 12)
        for i in range(14): S.box((sd * 4.9, -6 - i * 1.5, -T * .62), (.12, .9, .35), 'dark', ry=sd * 40)
    P_ = Obj('Prop_R0', (0, -L / 2 - .2, 0)); P_.cyl((0, .8, 0), (0, -1.7, 0), .62, .1, 'bronze', 14)
    for b in range(7): P_.add([(-.25, .4, .4), (.25, -.3, .4), (1.2, -.7, 1.8), (1.7, -1.1, 3.0), (.7, -.4, 3.1), (-.35, .5, 1.6)], [(0, 1, 2, 3, 4, 5), (5, 4, 3, 2, 1, 0)], 'bronze', Matrix.Rotation(b * 2 * math.pi / 7, 4, 'Y'))
    empty('Sail', 0, 24, T + 6.6); empty('Mast', 0, 22, T + 11)

def _merchant(L, B, T, fm, fb, y0):                                                            # shared: hull, aft accommodation block, funnel, mooring gear
    h = Hull(L, B, T, fm, fb, fm + .3, flare=.6, full=.68, sharp=2.8, stern=.86, rake=.055, wl=.985, NS=56, deck='cred', sheer0=.8); h.fit(1, 1.6, .93); S, RL = Obj('Super'), Obj('Rails'); w = B * .36
    for i in range(4): S.loft(rect_(-w, y0 - 6.5 + i * .3, w, y0 + 6.5 - i * .3), rect_(-w, y0 - 6.5 + i * .3, w, y0 + 6.5 - i * .3), fm + i * 2.9, fm + i * 2.9 + 2.8, 'white', 'deck', .06); [win(S, w - .05, y, fm + 1.7 + i * 2.9, 1.1) for y in (y0 - 4, y0 - 1, y0 + 2, y0 + 5)]; [S.box((x, y0 + 6.55 - i * .3, fm + 1.7 + i * 2.9), (1.0, .08, .8), 'dark') for x in (-w * .8, -w * .4, 0, w * .4, w * .8)]; [RL.rail([(sd * w, y0 - 6, fm + i * 2.9 + 2.85), (sd * w, y0 + 6, fm + i * 2.9 + 2.85)]) for sd in (1, -1)]
    zb = fm + 11.5; S.loft(rect_(-w, y0 - 1.5, w, y0 + 5), rect_(-w, y0 - 1.2, w, y0 + 5.4), zb, zb + 3, 'white', 'deck', .06); panes(S, (w * .97, y0 + 5.15), (-w * .97, y0 + 5.15), 12, zb + 1.2, 1.2, -.18); wing(S, w, y0 + 3.6, zb + .3, B * .14, 2.6); mast(S, y0 + 1, zb + 3, zb + 9, .7, [(zb + 6, 2.4)], 2.5, .9); radar(0, y0 + 2.6, zb + 3.1, 3); block(S, y0 - 14, y0 - 8.5, 2.6, 2.2, fm, fm + 14.5, .8, .8, .3, .2, 'cblue'); [S.cyl((x, y0 - 11.3, fm + 14.4), (x, y0 - 11.6, fm + 16.4), .45, .42, 'soot', 10) for x in (-.8, .4)]; empty('Stack_0', 0, y0 - 11.5, fm + 17)
    boat(S, w + 1.3, y0 - 2, fm + 6.5, 1.0, True, dz=.8); h.bits(S, (L * .43, L * .34, -L * .47), 1.2); h.rail(RL, -L * .49, L * .48, 1.05, .15, 34); return h, S, RL
rect_ = lambda x0, y0, x1, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
def cargo():                                                                                   # container feeder, 140 m
    CFG.update(plate=(8, 2.4, 6.1, 2.6), splitz=1.8, rust=1.7, ao=4); h, S, RL = _merchant(140, 21.4, 7, 6.2, 9.8, -50); C = Obj('Boxes'); r = random.Random(8); d = h.fm + .9
    for b in range(8):
        y = -32 + b * 12.9; n = 8 if y < 40 else 6; S.box((0, y, d - .4), (n * 2.5 + .3, 12.6, 1.1), 'cgrey', bev=.05); [S.box((sd * (n * 1.25 + .2), y - 6.4, d + 3), (.35, .5, 7), 'cgrey') for sd in (1, -1)]
        for c in range(n):
            for t in range(r.choice([2, 3, 3, 4])): C.box(((c - (n - 1) / 2) * 2.5, y, d + 1.45 + t * 2.62), (2.44, 12.2, 2.59), r.choice(['cblue', 'cred', 'cgreen', 'cgrey', 'orange', 'cblue', 'white', 'cred', 'panel']))
def tanker():                                                                                  # product tanker, 176 m
    CFG.update(plate=(9, 2.8, 4, 2.6), splitz=2.0, rust=2.0, ao=4); h, S, RL = _merchant(176, 28, 9, 6.6, 9.6, -68); d = h.fm + .25
    for i, x in enumerate((-2.4, -1.6, -.8, 0, .8, 1.6, 2.4)): S.cyl((x, -56, d + 1.5), (x, 62, d + 1.5), .26, .26, ('cgrey', 'cred', 'yellow', 'steel')[i % 4], 8)
    for y in range(-54, 62, 6): S.box((0, y, d + .7), (6.4, .3, 1.3), 'cgrey')
    for y in range(-48, 60, 18):
        for sd in (1, -1): S.cyl((sd * 7.6, y, d), (sd * 7.6, y, d + 1.3), 1.1, 1.1, 'cgrey', 14); S.cyl((sd * 7.6, y, d + 1.2), (sd * 7.6, y, d + 1.5), 1.25, 1.25, 'cred', 14); S.cyl((sd * 7.6, y, d + 1), (sd * 2.4, y, d + 1.5), .18, .18, 'steel', 6); S.cyl((sd * 11, y + 7, d), (sd * 11, y + 7, d + 2.6), .16, .16, 'steel', 6)
    for i in range(5): y = -5 + i * 2.2; S.cyl((-12.6, y, d + 2.1), (12.6, y, d + 2.1), .3, .3, ('cred', 'steel', 'yellow')[i % 3], 10); [S.cyl((sd * 12.5, y, d + 2.1), (sd * 13.0, y, d + 2.1), .5, .5, 'dark', 12) for sd in (1, -1)]
    [crane(S, sd * 6, 12, d, 8, 13, 90 - sd * 60, 1.2, 'yellow') for sd in (1, -1)]; S.box((0, 4, d + 3.2), (2, 120, .12), 'panel'); [RL.rail([(sd * 1, -54, d + 3.25), (sd * 1, 63, d + 3.25)]) for sd in (1, -1)]; S.cyl((0, 70, d), (0, 70, d + 11), .3, .16, 'white', 8); clutter(S, 6, [(-9, 9, 56, 72, d, 8), (-9, 9, -54, -50, d, 5)], 1.2)

globals()[name]()
finish(OUT, RES)
