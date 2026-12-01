"""SASQUATCH (from scratch): a huge hunched ape-man: wide trapezius hump, barrel chest, long heavy arms with big
knuckled hands and short claws, thick legs and big flat feet; shaggy fur everywhere (rough fur surface + hanging
locks on shoulders, forearms, thighs, back and round the face); a black leathery face with a heavy brow ridge,
deep-set glowing eyes, a flat wide nose, a protruding muzzle with fangs, a pointed crest on the skull.
    python tools/blender/models/sasquatch.py <out.json>"""
import sys, math
from kit import *

T = "sasquatch"
k = SK[T]["bulk"] / .9

def locks(a, b, r, n_around, n_along, length, thick, seed=0, skip_front=False):
    """shaggy fur locks round the segment a->b (radius r), hanging down and out"""
    out = []
    for j in range(n_along):
        t = (j + .5) / n_along
        cx, cy, cz = (a[i] + (b[i] - a[i]) * t for i in range(3))
        for i in range(n_around):
            ang = (i + (j % 2) * .5) / n_around * math.tau + seed
            sx, sz = math.sin(ang), math.cos(ang)
            if skip_front and sz < -.45:
                continue
            p0 = (cx + sx * r * .92, cy + length * .2, cz + sz * r * .92)
            p1 = (cx + sx * (r + length * .1), cy - length, cz + sz * (r + length * .1))
            out.append(sh(cone(p0, p1, thick, thick * .25), thick * 1.1))
    return out

def head(m):
    X = lambda v: v * k
    hy = 1.89
    fur = [Noisy(E((0, hy + .01, X(.015)), (X(.088), .1, X(.09))), .04, amp=.006, freq=34, seed=21),        # shaggy skull
           sh(cone((0, hy + .06, X(.01)), (0, hy + .16, X(.04)), X(.06), X(.015)), .05),                   # pointed crest
           Noisy(E((0, hy - .07, X(.03)), (X(.09), .08, X(.08))), .05, amp=.006, freq=30, seed=22)]       # thick furry jowls/neck
    fur += neck_stub(k, .07)
    for sx in (-1, 1):                                                                                     # cheek ruffs
        for j in range(4):
            fur.append(sh(claw((sx * X(.075), hy - .02 - j * .03, X(-.01 + j * .01)), (sx * X(.11), hy - .07 - j * .035, X(.01 + j * .01)), .03), .015))
    face = [sh(E((0, hy - .01, X(-.05)), (X(.064), .075, X(.045))), .04),                                # leathery face
            sh(C((-X(.06), hy + .035, X(-.085)), (X(.06), hy + .035, X(-.085)), .022), .02),             # heavy brow ridge
            sh(E((0, hy - .045, X(-.1)), (X(.034), .022, X(.022))), .015),                                 # flat wide nose
            sh(E((0, hy - .072, X(-.088)), (X(.05), .034, X(.04))), .03)]                                 # protruding muzzle
    for sx in (-1, 1):
        face.append(cut(E((sx * X(.012), hy - .05, X(-.12)), (X(.009), .007, X(.01))), .004))             # nostrils
    c, d, e = eye_pair(X(.032), hy + .012, X(-.088), .011, True, k)
    face += c
    dark = d + [sh(E((0, hy - .095, X(-.11)), (X(.04), .008, X(.02))), .005)]                              # mouth line
    bone = [sh(claw((sx * X(.025), hy - .088, X(-.115)), (sx * X(.026), hy - .12, X(-.118)), .008), .003) for sx in (-1, 1)]
    add(m, "head", "segM", "skin", fur); add(m, "head", "segM", "dark", face + dark)
    add(m, "head", "segM", "eye", e); add(m, "head", "segM", "bone", bone)
    # lower jaw (hinge 8 cm below the head centre): heavy chin, lower fangs, furry beard underneath
    add(m, "head", "segL", "dark", [sh(E((0, hy - .115, X(-.075)), (X(.055), .025, X(.045))), .02)])
    add(m, "head", "segL", "bone", [sh(claw((sx * X(.022), hy - .11, X(-.11)), (sx * X(.023), hy - .085, X(-.112)), .007), .003) for sx in (-1, 1)])
    add(m, "head", "segL", "skin", [sh(claw((x * X(.03), hy - .12, X(-.06)), (x * X(.035), hy - .19, X(-.05)), .025), .012) for x in (-1, 0, 1)])

def body(m):
    X = lambda v: v * k
    human_body(m, k=k, muscle=1.0, gaunt=0, belly=.35, upper=.07, fore=.062, thigh=.098, shin=.07, fingers=4,
               finger_len=1.0, claws=.03, hand=1.45, foot="human", toes=5, toe_claws=.02, ribs=False)
    # hunched shoulders: a wide low trapezius hump + shaggy fur coat over the chest and back
    torso = [sh(E((0, 1.66, X(.045)), (X(.2), .085, X(.11))), .06),
             Noisy(E((0, 1.42, X(.01)), (X(.2), .26, X(.15))), .06, amp=.008, freq=26, seed=23)]
    torso += locks((0, 1.7, X(.02)), (0, 1.62, X(.02)), X(.17), 16, 1, .13, .045, seed=.1)                # mane over the shoulders
    torso += locks((0, 1.5, X(.04)), (0, 1.0, X(.04)), X(.15), 9, 4, .12, .04, seed=.4, skip_front=True)   # shaggy back + sides
    torso += locks((0, 1.45, X(-.02)), (0, 1.15, X(-.02)), X(.16), 12, 2, .09, .03, seed=.2)               # chest fur
    add(m, "torso", "segM", "skin", torso)
    for part, s in (("armL", -1), ("armR", 1)):
        x = s * .297 * k
        add(m, part, "segM", "skin", locks((x, 1.6, 0), (x, 1.36, 0), X(.07), 7, 2, .1, .035, seed=s))       # upper arm shag
        add(m, part, "segL", "skin", locks((x, 1.28, -.01), (x, 1.02, -.02), X(.06), 7, 2, .09, .03, seed=s + 1))   # forearm shag
    for part, s in (("legL", -1), ("legR", 1)):
        x = s * .108 * k
        add(m, part, "segM", "skin", locks((x, .72, 0), (x, .46, 0), X(.095), 8, 2, .11, .038, seed=s))       # furry thighs
        add(m, part, "segL", "skin", locks((x, .34, 0), (x, .16, 0), X(.07), 7, 1, .09, .03, seed=s + 2))     # shaggy calves

def build_model():
    m = new_model()
    body(m)
    head(m)
    return m

if __name__ == "__main__":
    build(T, build_model(), sys.argv[1])
