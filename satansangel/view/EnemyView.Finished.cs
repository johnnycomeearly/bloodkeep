using System;
using Godot;
namespace Bloodkeep;

/// <summary>What a victim's body does while it is being finished off, up to the last blow (after that it falls by itself).</summary>
public sealed partial class EnemyView
{
    /// <summary>How the whole body stands: chest, head, arms, elbows, legs, knees, height, how far it is pushed back, jaw.</summary>
    struct Stand
    {
        public double TX, TY, TZ, HX, HY, HZ, AL, AR, OL, OR, EL, ER, LL, LR, KL, KR, Up, Back, Jaw;
        public static Stand Mix(in Stand a, in Stand b, double t)
        {
            double L(double x, double y) => x + (y - x) * t;
            return new() { TX = L(a.TX, b.TX), TY = L(a.TY, b.TY), TZ = L(a.TZ, b.TZ), HX = L(a.HX, b.HX), HY = L(a.HY, b.HY), HZ = L(a.HZ, b.HZ), AL = L(a.AL, b.AL), AR = L(a.AR, b.AR), OL = L(a.OL, b.OL), OR = L(a.OR, b.OR), EL = L(a.EL, b.EL), ER = L(a.ER, b.ER), LL = L(a.LL, b.LL), LR = L(a.LR, b.LR), KL = L(a.KL, b.KL), KR = L(a.KR, b.KR), Up = L(a.Up, b.Up), Back = L(a.Back, b.Back), Jaw = L(a.Jaw, b.Jaw) };
        }
    }
    Stand stood, pose; // the last pose of its own, and the one of the finisher

    // moment, chest back (+) or forward, head back or forward, chest twist, chest tilt, arms forward and up, arms outward, elbows, height, pushed back, feet apart, jaw
    const int W = 11;
    static readonly double[] stabbed =
    [
        0, 0, 0, 0, 0, .30, .15, .40, 0, 0, .05, .1,
        .14, .06, .05, .10, .02, .30, .25, .55, -.01, .01, .08, .15,
        .25, .16, .12, .22, .05, .45, .40, .80, -.03, .05, .12, .25,
        .38, .42, .62, -.04, -.03, -.15, .70, .50, .03, -.12, .16, .85,
        .47, .20, .30, .02, .02, .95, .15, 1.45, -.05, -.10, .16, .55,
        .56, .14, -.05, .03, .04, 1.05, -.12, 1.60, -.09, -.09, .17, .40,
        .64, .40, .55, .16, -.12, .75, .10, 1.30, -.05, -.10, .17, .90,
        .73, .12, .05, .05, -.02, .85, .05, 1.35, -.15, -.09, .20, .55,
        .80, -.30, -.35, 0, .04, .40, .15, .80, -.22, -.20, .24, .45,
    ];
    static readonly double[] beheaded =
    [
        0, 0, 0, 0, 0, .30, .15, .40, 0, 0, .05, .1,
        .12, .05, .10, .05, .02, .35, .20, .60, 0, .01, .08, .2,
        .24, .22, .55, .10, .06, .90, .35, 1.30, -.04, .06, .13, .5,
        .38, .30, .78, .06, .09, 1.55, .20, 1.75, -.07, .08, .16, .7,
        .48, .27, .72, -.02, .06, 1.60, .22, 1.70, -.07, .07, .16, .75,
        .52, .20, .55, -.16, -.05, 1.45, .30, 1.50, -.09, .04, .17, .8,
    ];
    static readonly double[] spined =
    [
        0, 0, 0, 0, 0, .30, .15, .40, 0, 0, .05, .1,
        .16, .10, .22, .05, .02, .40, .30, .70, -.01, .02, .08, .25,
        .27, .22, .45, .06, .03, .55, .45, .90, -.03, .06, .12, .4,
        .36, .62, .85, -.03, -.04, -.35, .85, .55, .04, -.14, .16, .95,
        .46, .48, .62, .02, .04, -.05, .80, 1.05, .01, -.12, .14, .75,
        .56, .52, .70, -.02, -.03, -.20, .85, .90, .03, -.12, .14, .8,
        .68, .85, 1.0, .02, 0, -.70, 1.05, .35, .22, -.14, .05, 1.0,
    ];
    static readonly double[] cleaved =
    [
        0, 0, 0, 0, 0, .35, .15, .45, 0, 0, .05, .1,
        .18, -.05, .02, .03, 0, .60, .10, .80, 0, 0, .08, .2,
        .28, .30, .80, .06, .04, .95, .45, .70, -.02, .13, .10, .3,
        .37, .34, .70, -.10, -.06, 1.25, .35, 1.30, -.06, .20, .22, .55,
        .48, .22, .58, -.05, .05, 1.45, .12, 1.70, -.09, .18, .22, .5,
        .58, .16, .62, .18, .06, 1.35, .20, 1.60, -.10, .17, .22, .6,
    ];
    static readonly double[] gutted =
    [
        0, 0, 0, 0, 0, .35, .15, .45, 0, 0, .05, .1,
        .20, .04, .05, .02, 0, .55, .25, .70, 0, 0, .08, .2,
        .30, -.42, -.10, -.04, .02, .85, .20, 1.10, .02, .14, .12, .85,
        .42, -.26, -.30, .03, -.03, .95, -.05, 1.45, -.06, .10, .14, .45,
        .54, .16, .62, -.02, .03, .75, .15, 1.25, .20, .07, .04, .95,
        .62, .05, .30, .02, .05, .70, .05, 1.30, .12, .07, .06, .6,
        .70, -.18, -.25, .03, .02, .55, .10, 1.10, -.12, .05, .16, .4,
        .78, -.12, -.20, 0, 0, .50, .20, .90, -.13, .06, .20, .5,
    ];
    static readonly double[] blasted =
    [
        0, 0, 0, 0, 0, .35, .15, .45, 0, 0, .05, .1,
        .16, .02, .05, -.05, .02, .60, .30, .80, 0, 0, .08, .2,
        .28, -.22, -.15, -.08, .03, 1.00, .15, 1.20, -.03, .13, .13, .6,
        .42, -.02, .12, -.04, -.03, .95, .05, 1.55, -.05, .11, .15, .35,
        .55, .06, .22, .03, .03, 1.00, .02, 1.60, -.06, .11, .15, .45,
        .62, .08, .25, .03, .03, 1.05, .10, 1.50, -.06, .11, .15, .6,
    ];
    // the giants: added to how they kneel
    static readonly double[] hearted =
    [
        0, 0, 0, 0, 0, 0, 0, .3, 0, 0, 0, .3,
        .22, .05, .10, 0, 0, .05, 0, .4, 0, 0, 0, .35,
        .30, .34, .65, .05, .04, .10, .45, .7, .04, .06, 0, 1.0,
        .42, .14, .30, -.03, -.03, .35, .40, 1.1, 0, .05, 0, .6,
        .54, .36, .75, -.10, .06, .20, .60, .8, .03, .06, 0, 1.0,
        .66, .20, .42, .04, -.02, .30, .40, 1.1, -.02, .05, 0, .7,
        .78, .05, .20, .06, .02, .45, .20, .9, -.05, .02, 0, .9,
    ];
    static readonly double[] helmed =
    [
        0, 0, 0, 0, 0, 0, 0, .3, 0, 0, 0, .3,
        .18, .06, .12, 0, 0, .05, 0, .4, 0, 0, 0, .3,
        .25, -.22, -.42, .14, .16, .05, .15, .6, -.05, .02, 0, .8,
        .37, -.04, .02, .04, .06, .15, .10, .6, 0, .02, 0, .45,
        .45, -.26, -.45, -.16, -.18, .10, .20, .6, -.07, .02, 0, .85,
        .60, -.12, -.10, -.03, -.05, .25, .10, .7, -.03, .02, 0, .5,
        .72, -.02, .22, 0, 0, .35, .15, .8, -.01, .02, 0, .55,
        .78, -.14, -.12, 0, 0, .15, .25, .6, -.08, .02, 0, 1.0,
    ];
    static readonly double[] jawed =
    [
        0, 0, 0, 0, 0, 0, 0, .3, 0, 0, 0, .3,
        .12, .02, .10, 0, 0, .15, .10, .5, 0, 0, 0, .3,
        .22, .26, .62, .04, .03, -.35, .35, .5, .04, .02, 0, .15,
        .32, .36, .85, -.03, -.03, -.55, .75, .4, .07, .03, 0, .1,
        .44, .32, .75, .05, .05, -.35, .55, .8, .04, .03, 0, .15,
        .56, .42, .95, -.03, -.03, -.65, .85, .4, .10, .03, 0, .1,
        .68, .36, .85, .04, .04, -.45, .65, .6, .05, .03, 0, .15,
        .78, .46, 1.05, 0, 0, -.75, .8, .3, .12, .03, 0, .1,
    ];
    static readonly double[] deviled =
    [
        0, 0, 0, 0, 0, 0, 0, .3, 0, 0, 0, .3,
        .16, .10, .10, .06, .05, .10, .05, .4, .02, 0, 0, .5,
        .25, .02, -.12, -.10, -.05, 0, .12, .5, 0, 0, 0, 1.0,
        .32, .12, .12, .08, .08, .15, .05, .6, .03, 0, 0, .7,
        .39, .02, -.12, -.10, -.06, 0, .15, .5, 0, 0, 0, 1.0,
        .46, .13, .12, .08, .08, .15, .05, .6, .03, 0, 0, .7,
        .54, -.02, -.18, -.10, -.08, -.05, .18, .5, -.02, 0, 0, 1.0,
        .64, -.10, -.38, .02, .02, .05, .10, .6, -.03, 0, 0, .6,
        .75, -.06, -.28, 0, 0, .10, .10, .6, -.02, 0, 0, .5,
        .83, -.24, -.50, 0, 0, -.05, .20, .5, -.09, 0, 0, 1.0,
    ];

    /// <summary>The pose for this moment. `from` = how a kneeling giant holds itself.</summary>
    Stand Finished(ExecState ex, in Stand from, double time)
    {
        var a = ex.Kind switch { "stab" => stabbed, "decap" => beheaded, "spine_rip" => spined, "throat_cleave" => cleaved, "gut_impale" => gutted, "g_heart" => hearted, "g_helm" => helmed, "g_jaw" => jawed, "g_devil" => deviled, _ => blasted };
        double C(int c) => PlayerView.Flow(ex.T, a, W, c); bool giant = E.Slumped;
        // every blow rings through the body, and pain makes it shake
        double since = ex.HitSec >= 0 ? Math.Max(0, ex.Sec - ex.HitSec) : 9, ring = Math.Exp(-since * 7) * Math.Sin(since * 26), pain = ex.Hits > 0 ? .35 + .65 * Math.Exp(-since * 2.5) : .15, k = giant ? .6 : 1;
        double N(double f, double o) => (Math.Sin(time * f + o + E.Id) + .6 * Math.Sin(time * f * 1.73 + o * 2.1 + E.Id)) * .6 * pain * k;
        var s = new Stand
        {
            TX = C(0) + ring * .10 * k + N(17, 0) * .025, HX = C(1) + ring * .20 * k + N(15, 1) * .06, TY = C(2) + N(11, 2) * .03, TZ = C(3) + ring * .05 * k * (ex.Hits % 2 == 1 ? 1 : -1) + N(13, 3) * .02, HZ = N(9, 4) * .08, HY = N(8, 9) * .10,
            AL = C(4) * 1.06 + N(12, 5) * .11, AR = C(4) * .92 + N(13, 6) * .11, OL = -C(5) + N(7, 5) * .06, OR = C(5) + N(8, 6) * .06, EL = C(6) + N(16, 7) * .12, ER = C(6) * .93 + N(14, 8) * .12, Up = C(7), Back = C(8), Jaw = C(10),
        };
        if (giant) { s.TX += from.TX; s.TY += from.TY; s.TZ += from.TZ; s.HX += from.HX; s.HZ += from.HZ; s.AL += from.AL; s.AR += from.AR; s.OL += from.OL; s.OR += from.OR; s.Up += from.Up; s.KL = from.KL; s.KR = from.KR; s.LL = from.LL; s.LR = from.LR; }
        else { double f = C(9), lift = Math.Max(0, s.Up); (s.LL, s.KL) = Planted(s.Up, -f - s.Back, lift > .02 ? N(9, 1) * .3 : 0); (s.LR, s.KR) = Planted(s.Up, f - s.Back, lift > .02 ? N(10, 4) * .3 : 0); }
        return s;
    }
    /// <summary>Hip and knee so that the foot stays where it is on the floor (z = in front or behind the hip), or dangles when the body is lifted.</summary>
    static (double Hip, double Knee) Planted(double up, double z, double kick)
    {
        const double l1 = .36, l2 = .38; double h = .738 + Math.Min(0, up), free = M.Clamp(up / .1, 0, 1), len = Math.Min(M.Hypot(h, z), (l1 + l2) * .9995);
        double hip = Math.Acos(M.Clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1)) + Math.Atan2(-z, h), knee = -(Math.PI - Math.Acos(M.Clamp((l1 * l1 + l2 * l2 - len * len) / (2 * l1 * l2), -1, 1)));
        return (hip + (.12 + kick - hip) * free, knee + (-.45 - Math.Abs(kick) - knee) * free);
    }
}
