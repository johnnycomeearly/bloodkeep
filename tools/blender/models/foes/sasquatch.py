"""SASQUATCH: a mountain of matted fur, tiny furious eyes deep in a leather face, arms like trees."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
F = Foe("sasquatch", 1.34); k = F.k / .9; X = lambda v: v * k; ax = F.rc("armL")[0]; lx = F.rc("legL")[0]
F.slots = dict(skin="foe_fur_brown", bone="foe_bone", dark="foe_black", cloth="foe_fur_brown", eye="foe_fire", metal="foe_iron", wood="wood", hide="foe_dead", claw="foe_horn", gum="foe_flayed"); F.reps = dict(hide=2.6); F.rep = 1.7
def paint(part, mat, v, n):
    if mat == "hide": return np.ones(3) * np.array([.80, .46, .38]) if part != "head" else np.ones(3) * np.array([.88, .50, .42])
    if mat == "skin" and part.startswith("arm"): return blood(v, (ax * np.sign(v[:, :1].mean()), .92, -.08), (.12, .16, .14), 2)
    return np.ones(3)
F.paint = paint; F.tris.update(torso=3600, arm=900, leg=900, hand=2600); F.mat["head"] = "skin"
torso_shapes(F, m=1.1, belly=.45, waist=1.15, chest=1.10); arm_shapes(F, m=1.35, thin=1.15); leg_shapes(F, m=1.1, thin=1.12, foot="human", claws=.5, nail="claw", size=1.25); add_hand(F, "claw", 1.75, 1.35, .7, .75, nail="claw")
F.skin["torso"] += [E((0, 1.68, X(.055)), (X(.17), .11, X(.095)), k=.05)]
h = [E((0, 1.950, .030), (.108, .100, .125), k=.03), E((0, 2.030, .045), (.045, .060, .085), k=.04), E((0, 1.895, -.060), (.082, .064, .070), k=.03), E((0, 1.845, -.090), (.062, .040, .060), k=.02), L((0, 1.68, .04), (0, 1.88, .04), .095, .09, .05)]
s = [M((-.004, 1.940, -.135), (-.090, 1.945, -.085), .017, .026, (0, .2, -1), .009), E((-.068, 1.885, -.100), (.026, .021, .024), k=.012), E((-.036, 1.905, -.140), (.021, .013, .024), (0, 0, -.18), k=.005, op="-"), E((-.018, 1.868, -.158), (.018, .012, .012), k=.007), E((-.014, 1.866, -.172), (.007, .006, .010), k=.003, op="-"), L((-.040, 1.88, -.135), (-.062, 1.835, -.115), .007, .007, .007), E((-.104, 1.91, .02), (.014, .028, .022), (0, .3, 0), k=.01)]
F.skin["head"] = h + s + flipx(s) + [L((0, 1.915, -.140), (0, 1.880, -.158), .012, .013, .01), E((0, 1.812, -.110), (.050, .021, .065), k=.005, op="-"), rough(.0016, 60, 6)] + [L((-.05, 1.962 + .012 * i, -.112 + .008 * i), (.05, 1.962 + .012 * i, -.112 + .008 * i), .0025, .0025, .005, "-") for i in range(2)]
j = [L((-.078, 1.832, .000), (-.068, 1.765, -.050), .026, .024, .015), L((-.068, 1.765, -.050), (-.025, 1.750, -.130), .023, .024, .015)]; F.skin["jaw"] = j + flipx(j) + [E((0, 1.752, -.130), (.036, .024, .024), k=.015), E((0, 1.762, -.075), (.050, .014, .062), k=.012)]
F.body()
# the bare leather face, hands, soles and chest: same surface, other hide
def swap(key, frm, to, test):
    for q in [key]:
        m = F.parts[q]; o = []
        for v, f, n, u, c in m[frm]:
            b = v + F.rc(q.split("|")[1]); t = test(b, n)[f].mean(1) > .5
            for sel, mt in ((~t, frm), (t, to)):
                if sel.any(): i, w = np.unique(f[sel], return_inverse=True); (o if mt == frm else m.setdefault(to, [])).append((v[i], w.reshape(-1, 3), n[i], u[i] * (1.5 if mt == to else 1), c[i] * (paint(q.split("|")[1], to, b[i], n[i]) if mt == to else 1)))
        m[frm] = o
        if not o: del m[frm]
face = lambda b, n: ((b[:, 2] < -.045) & (np.abs(b[:, 0]) < .085) & (b[:, 1] < 1.985)).astype(float); swap("sasquatch|head|main", "skin", "hide", face); swap("sasquatch|head|lower", "skin", "hide", lambda b, n: (b[:, 2] < -.05).astype(float)); swap("sasquatch|torso|main", "skin", "hide", lambda b, n: ((b[:, 2] < -.12) & (np.abs(b[:, 0]) < .20) & (b[:, 1] > 1.40) & (b[:, 1] < 1.56)).astype(float))
for s_ in "LR": swap(f"sasquatch|arm{s_}|lower", "skin", "hide", lambda b, n: (b[:, 1] < 1.045).astype(float)); swap(f"sasquatch|leg{s_}|lower", "skin", "hide", lambda b, n: (b[:, 1] < .060).astype(float))
F.solid("head|main", "gum", [E((0, 1.814, -.085), (.046, .016, .068), k=0)], 140, .006); F.solid("head|lower", "gum", [E((0, 1.772, -.080), (.042, .010, .058), k=.004)], 120, .006); eyes(F, (-.036, 1.904, -.137), .0115)
teeth(F, "head|main", 10, .084, 1.832, -.166, .060, .026, .0085, seed=2, fang=2.0); teeth(F, "head|lower", 10, .080, 1.766, -.152, .055, .024, .0080, True, seed=3, fang=1.9)
# fur in layers, longer at shoulders, forearms and hips
w = lambda p, n: (p[0] * .5, -1, .05); nf = lambda p, n: ~((p[:, 2] < -.12) & (np.abs(p[:, 0]) < .17) & (p[:, 1] > 1.43) & (p[:, 1] < 1.56))
fur(F, "torso", "torso|main", 820, .150, .026, "skin", w, .28, seed=2, keep=nf); fur(F, "torso", "torso|main", 170, .260, .030, "skin", w, .22, seed=3, keep=lambda p, n: (p[:, 1] < 1.03) | (p[:, 1] > 1.58) & (n[:, 1] < .55) & (n[:, 2] > -.6), col=(.80, .72, .66))
fur(F, "head", "head|main", 330, .100, .018, "skin", lambda p, n: (p[0] * 3, -.55, .9), .30, seed=4, keep=lambda p, n: ~((p[:, 2] < -.050) & (np.abs(p[:, 0]) < .100) & (p[:, 1] < 2.00))); fur(F, "jaw", "head|lower", 60, .110, .017, "skin", (0, -1, -.05), .25, seed=5, keep=lambda p, n: n[:, 1] < .3)
fur(F, "armmain", "arm|main", 230, .140, .024, "skin", (0, -1, .15), .30, True, seed=6); fur(F, "armlower", "arm|lower", 220, .165, .024, "skin", (0, -1, .45), .34, True, seed=7, keep=lambda p, n: p[:, 1] > 1.07); fur(F, "legmain", "leg|main", 230, .140, .024, "skin", (0, -1, .1), .28, True, seed=8); fur(F, "leglower", "leg|lower", 190, .120, .022, "skin", (0, -1, .1), .32, True, seed=9, keep=lambda p, n: p[:, 1] > .085)
F.save(sys.argv[sys.argv.index("--") + 1])
