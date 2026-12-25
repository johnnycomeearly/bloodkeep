using System;
using Godot;
namespace Bloodkeep;

/// <summary>Your own body while you finish an enemy off. Each finisher says where the feet stand, where the hands go and where the blade points;
/// elbows, knees and hips follow from that, so the hands really hold the victim and the feet stay on the floor.</summary>
public sealed partial class PlayerView
{
    /// <summary>One moment of a finisher, in metres seen from where you stand: right, up, back.</summary>
    struct Moment
    {
        public Vector3 Hip, Turn, Right, Blade, Left, FootL, FootR; // Turn: chest forward or back, twisted, tilted. Right, Left: the hands
        public double Twist, Roll, Look, Nod, Wings, Flap; public bool Air;
    }
    /// <summary>The places on the victim that hands and blade aim for.</summary>
    struct Aim { public Vector3 Chest, Belly, Neck, Shoulder, Head, Chin, Eye, Horn; }

    const float Big = 1.18f, Sole = .165f, Palm = .12f; const double LegLen = .6 * Big * .995;
    static readonly Vector3 handR = new(0, -.22f, -.42f), handL0 = new(0, -.42f, -.24f), knee = new(0, -.34f, 0), ankle = new(0, -.6f, 0);
    Finisher? doing; Aim aimed; double was; Vector3 hipWas; Soft skirtX, skirtZ, wingY, headX; bool bent;

    /// <summary>Something that hangs and swings after the movement.</summary>
    struct Soft { public double X, V; public double Step(double to, double stiff, double damp, double dt) { for (int i = 0; i < 4; i++) { double h = dt / 4; V += ((to - X) * stiff - V * damp) * h; X += V * h; } return X; } }

    /// <summary>A flowing line through (moment, value, value...) rows: it slows down only where the movement turns round.</summary>
    public static double Flow(double t, ReadOnlySpan<double> a, int n = 1, int c = 0)
    {
        int w = n + 1, last = a.Length / w - 1; if (t <= a[0]) return a[1 + c]; if (t >= a[last * w]) return a[last * w + 1 + c];
        int i = 0; while (t > a[(i + 1) * w]) i++;
        double T(int k, ReadOnlySpan<double> q) => q[k * w]; double Y(int k, ReadOnlySpan<double> q) => q[k * w + 1 + c];
        double S(int k, ReadOnlySpan<double> q)
        {
            if (k == 0 || k == last) return 0; double h0 = T(k, q) - T(k - 1, q), h1 = T(k + 1, q) - T(k, q), d0 = (Y(k, q) - Y(k - 1, q)) / h0, d1 = (Y(k + 1, q) - Y(k, q)) / h1;
            return d0 * d1 <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
        }
        double h = T(i + 1, a) - T(i, a), u = (t - T(i, a)) / h, u2 = u * u, u3 = u2 * u;
        return (2 * u3 - 3 * u2 + 1) * Y(i, a) + (u3 - 2 * u2 + u) * h * S(i, a) + (3 * u2 - 2 * u3) * Y(i + 1, a) + (u3 - u2) * h * S(i + 1, a);
    }
    static Vector3 Path(double t, ReadOnlySpan<double> a) => new((float)Flow(t, a, 3), (float)Flow(t, a, 3, 1), (float)Flow(t, a, 3, 2));
    static double Ease(double a, double b, double t) { double u = M.Clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }
    /// <summary>A foot that makes steps: from, to (moments), where it lands (right, back). It is lifted on the way.</summary>
    static Vector3 Steps(double t, double x, double z, params double[] s)
    {
        double y = 0; for (int i = 0; i < s.Length; i += 4) { double u = Ease(s[i], s[i + 1], t), far = M.Hypot(s[i + 2] - x, s[i + 3] - z); y += Math.Sin(u * Math.PI) * Math.Min(.2, .05 + far * .16); x += (s[i + 2] - x) * u; z += (s[i + 3] - z) * u; }
        return new((float)x, (float)y, (float)z);
    }

    static readonly double[] rest = { .36, .98, -.30 }; // where the right hand hangs with the sword
    /// <summary>The choreography.</summary>
    static Moment Play(string kind, double p, float d, in Aim a, double far)
    {
        double lead = Math.Min(1, p + .02), f = far; var m = new Moment { Wings = .15 }; Vector3 back = new(0, 0, 1);
        // the blade goes into `into`, with the hand `deep` metres away from it on the line of the blade
        static void Thrust(ref Moment m, Vector3 into, double deep, double w) { if (w > 0) m.Right = m.Right.Lerp(into - m.Blade.Normalized() * (float)deep, (float)w); }
        static void Hold(ref Moment m, Vector3 at, double w) => m.Left = m.Left.Lerp(at, (float)M.Clamp(w, 0, 1));
        switch (kind)
        {
            case "stab":
                // a hand on the shoulder, the sword right through from behind, turned round in the wound, and pulled out while the body is pushed off it
                m.Hip = Path(lead, [0, 0, 0, 0, .2, .03, -.03, .10, .36, 0, -.10, -.42 - f, .5, 0, -.07, -.40 - f, .64, .02, -.09, -.38 - f, .8, .03, -.03, -.08, 1, 0, 0, 0]);
                m.Turn = Path(lead, [0, 0, 0, 0, .2, -.02, -.62, -.04, .36, -.30, .34, .03, .5, -.24, .28, .02, .64, -.28, .36, .06, .80, -.02, -.50, -.05, .9, -.05, -.42, -.02, 1, 0, 0, 0]);
                m.Twist = Flow(lead, [0, 0, .2, -.32, .36, .10, .64, .1, .82, -.22, 1, 0]);
                m.Right = Path(p, [0, .36, .98, -.3, .2, .46, 1.02, .30, .27, .40, 1.06, .20, .82, .52, 1.12, .20, .9, .66, .80, -.10, 1, .36, .98, -.3]);
                m.Blade = Path(p, [0, .1, -.5, -1, .2, .16, .10, -1, .36, -.04, .10, -1, .5, -.05, .20, -1, .62, .04, .10, -1, .72, 0, .12, -1, .82, .12, .10, -1, .9, .7, -.7, -.6, 1, .1, -.5, -1]);
                Thrust(ref m, a.Chest, Flow(p, [0, 1.75, .24, 1.72, .30, 1.45, .36, .66, .42, .60, .54, .64, .62, .58, .70, .62, .8, 1.62, 1, 1.9]), Ease(.22, .30, p) * (1 - Ease(.79, .86, p)));
                m.Roll = Flow(p, [0, 0, .5, 0, .62, 1.55, .7, 1.35, .82, .3, 1, 0]);
                m.Left = Path(p, [0, -.36, .95, -.2, .14, -.34, 1.25, -.35, .8, -.30, 1.35, -.62, .88, -.42, 1.15, -.35, 1, -.36, .95, -.2]); Hold(ref m, a.Shoulder + new Vector3(0, .05f, .06f), Ease(.1, .2, p) * (1 - Ease(.76, .84, p)));
                m.FootL = Steps(p, -.15, 0, .06, .2, -.17, -.30, .22, .34, -.18, -.66 - f, .78, .94, -.15, 0); m.FootR = Steps(p, .15, 0, .1, .22, .22, .28, .68, .8, .19, .22, .84, .97, .15, 0);
                m.Wings = Flow(p, [0, .15, .22, .3, .37, .95, .6, .7, .82, .9, 1, .18]); m.Nod = Flow(p, [0, 0, .36, .12, .62, -.05, .82, .1, 1, 0]); break;
            case "decap":
                // the head is pulled back, a long swing starting in the heels, and the blade carries you round
                m.Hip = Path(lead, [0, 0, 0, 0, .22, 0, -.05, -.14 - f * .5, .40, .06, -.10, -.04 - f * .5, .52, -.03, -.09, -.24 - f * .6, .66, -.06, -.12, -.24, .8, -.03, -.04, -.1, 1, 0, 0, 0]);
                m.Turn = Path(lead, [0, 0, 0, 0, .22, -.10, -.25, 0, .40, -.04, -1.0, -.14, .52, -.18, .22, .05, .60, -.16, .85, .10, .72, -.20, .95, .06, 1, 0, 0, 0]);
                m.Twist = Flow(lead, [0, 0, .40, -.42, .53, .16, .66, .45, .84, .2, 1, 0]);
                m.Right = Path(p, [0, .36, .98, -.3, .22, .58, 1.35, .02, .40, .62, 1.60, .34, .47, .58, 1.60, -.08, .52, .22, 1.58, -.55 - f * .5, .57, -.22, 1.52, -.62, .66, -.50, 1.30, -.22, .8, -.30, 1.0, -.26, 1, .36, .98, -.3]);
                m.Right.Y += (float)((a.Neck.Y - 1.58) * Ease(.3, .45, p) * (1 - Ease(.56, .7, p)));
                m.Blade = Path(p, [0, .1, -.5, -1, .22, .5, .8, -.2, .40, .7, .35, .7, .46, 1, .10, .05, .50, .55, .02, -.9, .54, -.35, -.02, -1, .58, -.95, -.08, -.45, .68, -.7, -.3, .6, .82, -.4, -.7, -.2, 1, .1, -.5, -1]);
                m.Roll = Math.PI / 2 * Ease(.1, .3, p) * (1 - Ease(.8, 1, p)) * 0;
                m.Left = Path(p, [0, -.36, .95, -.2, .14, -.30, 1.45, -.45, .46, -.32, 1.58, -.60, .56, -.60, 1.48, -.05, .7, -.62, 1.25, .16, 1, -.36, .95, -.2]); Hold(ref m, a.Head + new Vector3(-.04f, .12f, .10f), Ease(.1, .2, p) * (1 - Ease(.43, .49, p)));
                m.FootL = Steps(p, -.15, 0, .08, .24, -.2, -.38 - f * .5, .56, .7, -.24, -.12, .84, .98, -.15, 0); m.FootR = Steps(p, .15, 0, .22, .38, .24, .24, .5, .64, .20, -.42, .8, .95, .15, 0);
                m.Wings = Flow(p, [0, .18, .4, .55, .53, 1, .74, .6, 1, .15]); m.Look = Flow(p, [0, 0, .4, .7, .53, 0, .7, -.4, 1, 0]); break;
            case "spine_rip":
                {
                    // low into the back, then the whole body heaves the blade up through the spine
                    m.Hip = Path(lead, [0, 0, 0, 0, .2, .02, -.22, .08, .34, 0, -.20, -.38 - f, .46, .02, -.24, -.38 - f, .56, .02, -.26, -.36 - f, .69, 0, .03, -.26, .82, 0, .02, -.16, 1, 0, 0, 0]);
                    m.Turn = Path(lead, [0, 0, 0, 0, .2, -.30, -.45, -.05, .34, -.46, .30, .02, .56, -.52, .24, .04, .69, .26, -.18, 0, .82, .20, -.22, -.02, 1, 0, 0, 0]);
                    m.Right = Path(p, [0, .36, .98, -.3, .2, .44, .78, .28, .62, .16, 1.35, -.56, .69, .18, 1.98, -.34, .80, .28, 2.0, -.22, .9, .5, 1.45, -.36, 1, .36, .98, -.3]);
                    m.Blade = Path(p, [0, .1, -.5, -1, .2, .02, .22, -1, .34, -.04, .30, -1, .56, 0, .26, -1, .62, 0, .5, -1, .69, 0, 1.2, -.5, .80, .1, 1.3, .25, .9, .3, .5, -.8, 1, .1, -.5, -1]);
                    double grind = Math.Sin(M.Clamp((p - .38) / .18, 0, 1) * Math.PI * 4) * .05; Thrust(ref m, a.Belly.Lerp(a.Neck, (float)Ease(.56, .69, p)), Flow(p, [0, 1.75, .2, 1.72, .28, 1.4, .34, .62, .56, .60, .69, .9, 1, .9]) + grind, Ease(.2, .29, p) * (1 - Ease(.60, .69, p))); m.Roll = Math.PI / 2 * Ease(.2, .34, p) * (1 - Ease(.8, .95, p));
                    m.Left = Path(p, [0, -.36, .95, -.2, .69, -.42, 1.80, -.44, .82, -.44, 1.74, -.30, 1, -.36, .95, -.2]); Hold(ref m, a.Neck + new Vector3(-.10f, .02f, .10f), Ease(.12, .24, p) * (1 - Ease(.60, .69, p)));
                    m.FootL = Steps(p, -.15, 0, .16, .32, -.2, -.6 - f, .8, .96, -.15, 0); m.FootR = Steps(p, .15, 0, .04, .18, .22, .26, .84, .98, .15, 0); m.Wings = Flow(p, [0, .25, .2, .3, .34, .8, .56, .5, .69, 1, .85, .9, 1, .18]); m.Nod = Flow(p, [0, 0, .56, .15, .69, -.5, .85, -.3, 1, 0]); break;
                }
            case "throat_cleave":
                // the heel of the hand snaps the head back, then a backhand cut through the open throat
                m.Hip = Path(lead, [0, 0, 0, 0, .14, -.02, -.05, .06, .26, 0, -.09, -.34 - f * .6, .42, -.05, -.15, -.20 - f * .5, .58, .06, -.09, -.30 - f * .6, .72, .08, -.10, -.24, 1, 0, 0, 0]);
                m.Turn = Path(lead, [0, 0, 0, 0, .14, .03, .45, 0, .26, -.16, -.40, -.03, .42, -.16, .98, .10, .58, -.12, -.35, -.06, .68, -.08, -.85, -.10, .8, -.06, -.7, -.05, 1, 0, 0, 0]);
                m.Twist = Flow(lead, [0, 0, .14, .16, .26, -.18, .42, .36, .58, -.18, .7, -.36, 1, 0]);
                m.Left = Path(p, [0, -.36, .95, -.2, .14, -.30, 1.22, .06, .22, -.18, 1.42, -.45, .36, -.40, 1.34, -.35, .5, -.58, 1.30, .06, .7, -.55, 1.15, .1, 1, -.36, .95, -.2]); Hold(ref m, a.Chin + new Vector3(0, -.03f, .06f), Ease(.17, .25, p) * (1 - Ease(.28, .38, p)));
                m.Right = Path(p, [0, .36, .98, -.3, .24, .40, 1.05, -.02, .42, -.34, 1.42, -.12, .50, -.28, 1.50, -.34, .57, .12, 1.52, -.66 - f * .5, .63, .56, 1.50, -.46, .74, .70, 1.36, -.04, .86, .56, 1.05, -.10, 1, .36, .98, -.3]); m.Right.Y += (float)((a.Neck.Y - 1.54) * Ease(.4, .5, p) * (1 - Ease(.62, .74, p)));
                m.Blade = Path(p, [0, .1, -.5, -1, .24, .2, -.5, -.8, .33, -.2, .3, -1, .42, -.9, .30, .45, .50, -1, .06, -.10, .55, -.45, 0, -1, .60, .5, -.02, -.9, .66, 1, 0, .05, .76, .7, -.1, .75, .87, .7, -.7, 0, 1, .1, -.5, -1]);
                m.FootL = Steps(p, -.15, 0, .1, .25, -.18, -.52 - f * .5, .8, .95, -.15, 0); m.FootR = Steps(p, .15, 0, .02, .14, .2, .14, .44, .57, .28, -.40, .84, .98, .15, 0); m.Wings = Flow(p, [0, .15, .14, .25, .27, .75, .44, .5, .59, 1, .78, .7, 1, .18]); m.Look = Flow(p, [0, 0, .42, -.6, .58, .1, .7, .4, 1, 0]); break;
            case "gut_impale":
                {
                    // low into the belly, lifted off its feet on the blade, and booted off it
                    m.Hip = Path(lead, [0, 0, 0, 0, .15, .03, -.12, .10, .28, 0, -.22, -.40 - f, .42, 0, -.20, -.38 - f, .54, 0, -.02, -.36 - f, .66, .02, -.03, -.06, .78, 0, -.02, -.22 - f * .5, .9, 0, -.06, -.14, 1, 0, 0, 0]);
                    m.Turn = Path(lead, [0, 0, 0, 0, .15, -.12, -.55, -.03, .28, -.38, .30, .03, .42, -.34, .28, .03, .54, .06, .24, 0, .66, .10, -.40, -.04, .78, .34, -.25, .05, .9, -.10, -.2, 0, 1, 0, 0, 0]);
                    m.Right = Path(p, [0, .36, .98, -.3, .15, .44, .84, .30, .66, .50, 1.05, .16, .8, .62, 1.12, .20, .9, .52, .95, -.05, 1, .36, .98, -.3]); m.Blade = Path(p, [0, .1, -.5, -1, .15, .12, .12, -1, .28, -.04, .20, -1, .42, -.04, .22, -1, .54, -.02, .62, -1, .60, 0, .5, -1, .68, .06, .22, -1, .8, .5, -.25, -.8, 1, .1, -.5, -1]);
                    Thrust(ref m, a.Belly, Flow(p, [0, 1.75, .16, 1.72, .22, 1.4, .28, .64, .42, .60, .54, .56, .60, .62, .68, 1.66, 1, 1.8]), Ease(.16, .24, p) * (1 - Ease(.67, .74, p))); m.Roll = Flow(p, [0, 0, .28, 0, .54, 1.5, .7, 1.0, .9, 0, 1, 0]);
                    m.Left = Path(p, [0, -.36, .95, -.2, .2, -.3, 1.3, -.4, .7, -.45, 1.30, -.30, .8, -.70, 1.40, .05, 1, -.36, .95, -.2]); Hold(ref m, a.Shoulder + new Vector3(0, .03f, .08f), Ease(.14, .26, p) * (1 - Ease(.6, .7, p)));
                    m.FootL = Steps(p, -.15, 0, .12, .27, -.18, -.62 - f, .58, .68, -.14, -.16, .88, .99, -.15, 0); var kick = Path(p, [.62, .2, 0, .24, .71, .16, .74, -.12, .78, .07, .98, -.86 - f, .82, .06, .96, -.88 - f, .89, .14, .42, -.34, .96, .15, 0, 0]);
                    m.FootR = p < .62 ? Steps(p, .15, 0, .02, .15, .2, .24) : kick; m.Wings = Flow(p, [0, .15, .15, .25, .29, .85, .54, .95, .66, .5, .79, 1, 1, .18]); break;
                }
            case "point_blank":
                // held by the shoulder, the barrel rammed into the chest, and fired
                m.Hip = Path(lead, [0, 0, 0, 0, .13, .03, -.03, .10, .26, 0, -.10, -.28 - f * .6, .56, 0, -.12, -.30 - f * .6, .66, .02, -.06, .06, .8, .01, -.05, .02, 1, 0, 0, 0]);
                m.Turn = Path(lead, [0, 0, 0, 0, .13, -.02, -.45, 0, .26, -.24, .20, .02, .56, -.28, .16, .03, .65, .24, -.38, -.06, .8, .04, -.25, -.02, 1, 0, 0, 0]);
                m.Right = Path(p, [0, .30, 1.10, -.28, .13, .36, 1.14, .16, .62, .22, 1.22, -.2, .67, .32, 1.46, .16, .8, .32, 1.20, -.06, 1, .30, 1.10, -.28]); m.Blade = Path(p, [0, .02, -.2, -1, .13, 0, .05, -1, .26, -.04, .02, -1, .6, -.04, .06, -1, .67, .05, .75, -1, .8, .02, .15, -1, 1, .02, -.2, -1]);
                Thrust(ref m, a.Chest, Flow(p, [0, 1.3, .18, 1.2, .26, .78, .3, .82, .6, .80, 1, .8]), Ease(.13, .24, p) * (1 - Ease(.62, .66, p)));
                m.Left = Path(p, [0, -.34, 1.0, -.25, .14, -.34, 1.3, -.3, .67, -.55, 1.45, -.18, .8, -.42, 1.15, -.2, 1, -.34, 1.0, -.25]); Hold(ref m, a.Shoulder + new Vector3(0, .05f, .07f), Ease(.1, .22, p) * (1 - Ease(.61, .67, p)));
                m.FootL = Steps(p, -.15, 0, .12, .25, -.18, -.50 - f * .6, .84, .98, -.15, 0); m.FootR = Steps(p, .15, 0, .02, .14, .2, .24, .62, .72, .22, .36, .86, .99, .15, 0); m.Wings = Flow(p, [0, .15, .26, .4, .6, .5, .66, 1, .82, .6, 1, .15]); m.Nod = Flow(p, [0, 0, .5, .12, .66, -.2, 1, 0]); break;
            case "g_heart":
                {
                    // into the chest and turned; then the hand goes in after it, and comes out holding the heart
                    float w = d - .86f; m.Hip = Path(lead, [0, 0, 0, 0, .14, .03, -.05, .04, .26, .02, -.12, -w, .40, .02, -.10, -w + .06, .52, -.04, -.12, -w - .06, .66, -.03, -.12, -w - .04, .79, .04, -.02, -w + .46, .9, .03, .0, -w * .4, 1, 0, 0, 0]);
                    m.Turn = Path(lead, [0, 0, 0, 0, .14, 0, -.55, -.04, .26, -.30, .34, .03, .40, -.18, .18, .02, .52, -.36, -.40, -.05, .66, -.34, -.34, -.08, .78, .20, .42, .06, .88, .18, .20, 0, 1, 0, 0, 0]); m.Twist = Flow(lead, [0, 0, .14, -.25, .27, .15, .52, -.2, .78, .25, 1, 0]);
                    m.Right = Path(p, [0, .36, .98, -.3, .14, .46, 1.10, .24, .72, .5, 1.25, -.5, .82, .66, 1.0, -.30, 1, .36, .98, -.3]); m.Blade = Path(p, [0, .1, -.5, -1, .14, .10, .12, -1, .26, -.12, .10, -1, .52, -.16, .06, -1, .68, .0, .08, -1, .82, .7, -.6, -.6, 1, .1, -.5, -1]);
                    Thrust(ref m, a.Chest + new Vector3(.09f, .02f, 0), Flow(p, [0, 1.8, .16, 1.75, .26, .74, .32, .70, .52, .72, .62, .70, .72, 1.4, 1, 1.8]), Ease(.13, .24, p) * (1 - Ease(.68, .77, p))); m.Roll = Flow(p, [0, 0, .42, 0, .52, 1.5, .64, 1.2, .8, 0, 1, 0]);
                    m.Left = Path(p, [0, -.36, .95, -.2, .3, -.34, 1.15, -.35 - w * .5, .42, -.38, 1.22, -w * .7, .80, -.30, 1.62, -w * .6 - .22, .90, -.24, 1.74, -w * .35 - .36, .95, -.28, 1.4, -.34, 1, -.36, .95, -.2]);
                    double dig = Math.Sin(M.Clamp((p - .52) / .2, 0, 1) * Math.PI * 5) * .025; Hold(ref m, a.Chest + new Vector3(-.05f, .04f + (float)dig, .10f), Ease(.44, .52, p) * (1 - Ease(.70, .80, p)));
                    m.FootL = Steps(p, -.15, 0, .04, .14, -.18, -.35 - w * .35, .16, .26, -.2, -w - .34, .70, .82, -.17, -w * .5, .88, .99, -.15, 0); m.FootR = Steps(p, .15, 0, .10, .22, .22, -w + .30, .74, .88, .18, -w * .25, .9, 1, .15, 0); m.Wings = Flow(p, [0, .3, .14, .4, .27, .95, .5, .6, .78, 1, .92, .8, 1, .2]); m.Nod = Flow(p, [0, 0, .52, .2, .78, -.3, .9, -.25, 1, 0]); break;
                }
            case "g_jaw":
                {
                    // the head is hauled up by the jaw, the blade goes up under the chin, and everything is torn off
                    float w = d - .78f; m.Hip = Path(lead, [0, 0, 0, 0, .16, 0, -.10, -w * .8, .24, .02, -.24, -w + .04, .31, 0, -.06, -w - .04, .44, 0, -.12, -w, .55, 0, .02, -w - .06, .68, 0, -.14, -w, .79, .04, .04, -w + .14, .9, .02, -.02, -w * .4, 1, 0, 0, 0]);
                    m.Turn = Path(lead, [0, 0, 0, 0, .16, -.05, -.30, 0, .24, -.22, -.40, -.04, .31, .06, .12, .02, .44, -.08, .05, 0, .55, .14, .14, .02, .68, -.10, -.30, -.05, .79, .24, .50, .14, .9, .1, .3, .05, 1, 0, 0, 0]);
                    m.Right = Path(p, [0, .36, .98, -.3, .24, .30, .62, -w * .8, .74, .22, 1.30, -w - .3, .82, .56, 1.85, -w * .8, .92, .5, 1.3, -.4, 1, .36, .98, -.3]); m.Blade = Path(p, [0, .1, -.5, -1, .16, .05, .4, -1, .24, -.04, 1, -.5, .31, -.05, 1, -.34, .55, -.04, 1, -.22, .68, -.05, 1, -.2, .78, .55, .9, -.1, .86, .9, .5, .1, 1, .1, -.5, -1]);
                    Thrust(ref m, a.Chin, Flow(p, [0, 1.75, .22, 1.70, .31, 1.18, .38, 1.24, .46, 1.26, .55, .86, .7, .92, 1, 1]), Ease(.2, .29, p) * (1 - Ease(.70, .79, p)));
                    m.Left = Path(p, [0, -.36, .95, -.2, .10, -.3, 1.4, -.4, .80, -.24, 2.05, -w - .12, .88, -.38, 1.80, -w * .7, 1, -.36, .95, -.2]); Hold(ref m, a.Chin + new Vector3(-.10f, .02f, .10f), Ease(.08, .17, p) * (1 - Ease(.74, .80, p)));
                    m.FootL = Steps(p, -.15, 0, .02, .13, -.18, -w * .9 - .1, .13, .22, -.2, -w - .2, .84, .98, -.15, 0); m.FootR = Steps(p, .15, 0, .06, .19, .22, -w + .26, .86, 1, .15, 0); m.Wings = Flow(p, [0, .2, .22, .35, .31, .9, .44, .6, .55, .95, .68, .6, .79, 1, 1, .18]); m.Nod = Flow(p, [0, 0, .3, -.35, .7, -.2, .8, -.5, 1, 0]); break;
                }
            case "g_helm":
                {
                    // two hammer blows from left and right crush the helm, then up on the wings and down through it with all your weight
                    float w = d - 1.12f; m.Air = p is > .53 and < .84; m.Hip = Path(lead, [0, 0, 0, 0, .13, .04, .0, -w * .5, .22, -.03, -.13, -w - .06, .33, -.04, -.04, -w + .10, .42, .05, -.14, -w - .06, .52, .02, -.28, -w + .10, .64, 0, .98, -w - .02, .70, 0, 1.02, -w - .12, .78, 0, .42, -w - .22, .88, 0, -.20, -w * .7, .94, 0, -.06, -w * .3, 1, 0, 0, 0]);
                    m.Turn = Path(lead, [0, 0, 0, 0, .13, .20, -.75, -.10, .22, -.42, .30, .06, .33, .16, .85, .10, .42, -.42, -.35, -.06, .52, -.36, 0, 0, .66, .30, .05, 0, .72, .26, 0, 0, .79, -.62, 0, 0, .9, -.45, 0, 0, 1, 0, 0, 0]);
                    m.Right = Path(p, [0, .36, .98, -.3, .13, .50, 1.92, .10 - w * .5, .22, .16, 1.60, -w - .48, .27, -.20, 1.10, -w - .25, .34, -.34, 1.88, -w * .8, .42, .02, 1.58, -w - .50, .47, .46, 1.10, -w - .16, .53, .32, 1.0, -w * .8 - .2, .66, .10, 3.05, -w - .20, .72, .09, 3.05, -w - .28, .78, .06, 2.02, -w - .62, .84, .12, 1.70, -w - .5, .92, .4, 1.1, -.5, 1, .36, .98, -.3]);
                    m.Blade = Path(p, [0, .1, -.5, -1, .13, .35, 1, .65, .19, .05, .7, -.9, .23, -.15, -.12, -1, .28, -.6, -.75, -.5, .34, -.45, 1, .6, .39, -.1, .75, -.9, .43, .1, -.12, -1, .48, .7, -.7, -.5, .55, .2, .2, -1, .64, 0, .2, -1, .70, -.02, -.8, -.55, .78, -.02, -1, -.10, .84, -.02, -1, -.05, .91, .3, -.6, -.8, 1, .1, -.5, -1]);
                    Thrust(ref m, a.Head, Flow(p, [0, 1.6, .72, 1.75, .78, .72, 1, .7]), Ease(.71, .77, p) * (1 - Ease(.85, .91, p)));
                    m.Left = Path(p, [0, -.36, .95, -.2, .13, .30, 1.80, .04 - w * .5, .22, .02, 1.50, -w - .40, .34, -.44, 1.76, -w * .75, .42, -.10, 1.48, -w - .42, .5, -.4, 1.1, -w * .6, .60, -.2, 2.2, -w - .3, 1, -.36, .95, -.2]); Hold(ref m, m.Right + new Vector3(-.07f, .13f, .02f), Ease(.58, .67, p) * (1 - Ease(.84, .92, p)));
                    m.FootL = m.Air ? Path(p, [.53, -.18, 0, -w - .1, .64, -.17, .62, -w + .30, .72, -.18, .85, -w + .1, .8, -.2, .25, -w - .30, .84, -.2, 0, -w - .2]) : p < .6 ? Steps(p, -.15, 0, .03, .14, -.2, -w - .1) : Steps(p, -.2, -w - .2, .87, .98, -.15, 0);
                    m.FootR = m.Air ? Path(p, [.53, .22, 0, -w + .3, .64, .17, .50, -w + .45, .72, .18, .70, -w + .3, .8, .2, .15, -w + .15, .84, .2, 0, -w + .22]) : p < .6 ? Steps(p, .15, 0, .08, .2, .22, -w + .3) : Steps(p, .2, -w + .22, .84, .95, .15, 0);
                    m.Wings = Flow(p, [0, .3, .13, .5, .23, .8, .33, .5, .43, .85, .52, .2, .6, 1, .72, 1, .8, .7, .9, .5, 1, .2]); m.Flap = Ease(.5, .55, p) * (1 - Ease(.7, .75, p)); m.Nod = Flow(p, [0, 0, .6, -.1, .7, .45, .8, .3, 1, 0]); break;
                }
            default:
                {
                    // g_devil: up on the wings to Satan's horn, three stabs into the eye, the head wrenched down, and the blade through the skull
                    float w = Math.Max(0, d - 1.55f), hy = a.Head.Y - 1.52f, hz = a.Head.Z + .62f; m.Air = p is > .05 and < .9; double beat = Math.Sin(p * 60) * .02;
                    m.Hip = Path(lead, [0, 0, 0, 0, .04, 0, -.20, 0, .15, .10, hy + .02, hz + .12, .24, .06, hy, hz, .31, .10, hy + .05, hz + .14, .38, .05, hy - .02, hz, .45, .10, hy + .04, hz + .14, .52, .04, hy - .04, hz - .02, .60, .10, hy - .02, hz + .06, .70, .05, hy + .85, hz + .02, .75, .04, hy + .90, hz - .02, .82, .02, hy + .28, hz - .10, .87, .02, hy + .12, hz + .05, .94, 0, -.15, hz * .25, 1, 0, 0, 0]); m.Hip.Y += (float)(beat * Ease(.1, .2, p) * (1 - Ease(.76, .82, p)));
                    m.Turn = Path(lead, [0, 0, 0, 0, .15, .10, -.60, -.05, .24, -.30, .28, .05, .31, .06, -.62, -.05, .38, -.32, .30, .06, .45, .08, -.66, -.06, .52, -.36, .34, .07, .60, -.10, -.20, 0, .70, .30, 0, 0, .75, .30, 0, 0, .82, -.60, 0, 0, .88, -.5, 0, 0, 1, 0, 0, 0]);
                    var pull = new Vector3(.42f, a.Eye.Y + .12f, a.Eye.Z + 1.25f); m.Right = Path(p, [0, .36, .98, -.3, .15, pull.X, pull.Y, pull.Z, .60, pull.X, pull.Y, pull.Z, .70, .10, hy + 2.95, hz + .06, .76, .08, hy + 2.95, hz - .06, .88, .15, hy + 1.6, hz - .3, .95, .4, 1.1, -.5, 1, .36, .98, -.3]);
                    m.Blade = Path(p, [0, .1, -.5, -1, .15, -.18, -.12, -1, .24, -.20, -.16, -1, .31, -.22, -.02, -1, .38, -.20, -.18, -1, .45, -.24, 0, -1, .52, -.20, -.16, -1, .60, -.1, .3, -1, .66, 0, .3, -1, .73, -.02, -1, -.45, .82, 0, -1, -.12, .88, 0, -1, -.05, .95, .3, -.6, -.8, 1, .1, -.5, -1]);
                    Thrust(ref m, a.Eye, Flow(p, [0, 1.72, .18, 1.70, .24, 1.02, .31, 1.66, .38, .98, .45, 1.68, .52, .86, .55, .90, .62, 1.7, 1, 1.7]), Ease(.12, .19, p) * (1 - Ease(.60, .66, p))); Thrust(ref m, a.Head + new Vector3(0, .1f, 0), Flow(p, [0, 1.7, .75, 1.72, .82, .60, .87, .62, .92, 1.3, 1, 1.5]), Ease(.75, .81, p) * (1 - Ease(.89, .93, p)));
                    m.Left = Path(p, [0, -.36, .95, -.2, .08, -.4, 1.9, -.5, .8, -.35, hy + 1.6, hz - .3, .93, -.4, 1.2, -.3, 1, -.36, .95, -.2]); Hold(ref m, a.Horn, Ease(.08, .15, p) * (1 - Ease(.60, .66, p))); Hold(ref m, m.Right + new Vector3(-.07f, .13f, .02f), Ease(.66, .72, p) * (1 - Ease(.84, .96, p)));
                    float fz = hz - .28f; m.FootL = m.Air ? Path(p, [.05, -.15, 0, 0, .15, -.20, hy + .10, fz, .60, -.20, hy + .06, fz, .70, -.17, hy + .55, hz + .35, .82, -.2, hy - .05, fz + .1, .9, -.15, 0, 0]) : new(-.15f, 0, 0); m.FootR = m.Air ? Path(p, [.05, .15, 0, 0, .15, .22, hy + .02, fz + .10, .60, .22, hy - .02, fz + .10, .70, .17, hy + .40, hz + .5, .82, .2, hy - .15, fz + .2, .9, .15, 0, 0]) : new(.15f, 0, 0);
                    m.Wings = Flow(p, [0, .4, .1, 1, .24, .85, .6, .85, .7, 1, .83, .6, .92, 1, 1, .2]); m.Flap = Ease(.03, .06, p) * (1 - .55 * Ease(.16, .22, p) * (1 - Ease(.58, .64, p))) * (1 - Ease(.74, .78, p)) + Ease(.86, .89, p) * (1 - Ease(.95, .99, p)); m.Nod = Flow(p, [0, 0, .15, -.1, .6, .1, .72, .5, .84, .35, 1, 0]); break;
                }
        }
        return m;
    }

    /// <summary>Bends an arm or leg so that its end (rest place `end`) reaches `to`; `pole` = where the elbow or knee points, side = +1 for elbows, -1 for knees. Gives the turn at the shoulder and the bend halfway.</summary>
    static (Basis Turn, double Bend) Reach(Vector3 mid, Vector3 end, Vector3 to, Vector3 pole, int side, float stretch)
    {
        double l1 = mid.Length(), l2 = (end - mid).Length(), len = Math.Max(.12, to.Length()), k = 1; if (len > l1 + l2) { k = Math.Min(stretch, len / (l1 + l2)); len = Math.Min(len / k, (l1 + l2) * .9999); }
        var dir = to.Normalized(); var hinge = pole.Cross(dir); hinge = hinge.LengthSquared() < 1e-6f ? Vector3.Right : hinge.Normalized(); var outward = dir.Cross(hinge);
        double cos = M.Clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), sin = Math.Sqrt(1 - cos * cos), c2 = M.Clamp((l1 * l1 + l2 * l2 - len * len) / (2 * l1 * l2), -1, 1);
        Vector3 e = dir * (float)cos + outward * (float)sin, n = mid.Normalized(), h0 = Vector3.Right * side; var from = new Basis(h0, n, h0.Cross(n)); var goal = new Basis(hinge, e, hinge.Cross(e));
        return (goal * from.Transposed() * Basis.FromScale(Vector3.One * (float)k), (Math.PI - Math.Acos(c2)) * side);
    }
    /// <summary>A point beyond the elbow or knee, after bending.</summary>
    static Vector3 Beyond(Vector3 joint, double bend, Vector3 v) => joint + new Basis(Vector3.Right, (float)bend) * (v - joint);
    static void Fold(Node3D n, Vector3 joint, double bend, Vector3 joint2 = default, double bend2 = 0)
    {
        if (n is not GeometryInstance3D g) return; g.ExtraCullMargin = .4f;
        g.SetInstanceShaderParameter("bend", new Vector4(joint.Y, joint.Z, (float)bend, .085f)); g.SetInstanceShaderParameter("bend2", new Vector4(joint2.Y, joint2.Z, (float)bend2, .035f));
    }
    void Straight() { if (!bent) return; bent = false; doing = null; foreach (var n in new[] { armL, wide, legL, legR }) Fold(n, handR, 0); }

    Aim Look(Finisher x)
    {
        // when the last blow has fallen the body drops away: the hands finish the movement where it was
        if (doing == x && x.HitIdx >= x.Hits.Length || !EnemyView.Of.TryGetValue(x.E, out var v)) return aimed;
        var to = GlobalTransform.AffineInverse(); float s = Array.IndexOf(new[] { "stab", "decap", "spine_rip" }, x.Kind) >= 0 ? -1 : 1; Vector3 At(Bloodkeep.Part q, double a, double b, double c) => to * v.Spot(q, a, b, c);
        return new Aim { Chest = At(Bloodkeep.Part.Torso, 0, .33, 0), Belly = At(Bloodkeep.Part.Torso, 0, .08, 0), Neck = At(Bloodkeep.Part.Torso, 0, .64, 0), Shoulder = At(Bloodkeep.Part.Torso, .21 * s, .56, 0), Head = At(Bloodkeep.Part.Head, 0, .03, 0), Chin = At(Bloodkeep.Part.Head, 0, -.11, -.07), Eye = At(Bloodkeep.Part.Head, .038, .02, -.10), Horn = At(Bloodkeep.Part.Head, .16, .15, .02) };
    }

    /// <summary>Poses the whole body for this moment of the finisher.</summary>
    public void Update(Player pl, Finisher x, double time)
    {
        Position = new((float)pl.X, (float)pl.Y, (float)pl.Z); Rotation = new(0, (float)pl.Yaw, 0);
        double p = x.P; float d = (float)x.StandD; bool shotgun = x.Kind == "point_blank", first = doing != x; aimed = Look(x); doing = x; bent = true; double dt = first ? 0 : M.Clamp(time - was, 0, .05); was = time;
        fire.Visible = swordL.Visible = near.Visible = false; wide.Visible = true; forend.Position = new(0, -.185f, -.52f); back.Visible = gun.Visible = shotgun; sword.Visible = !shotgun; ((MeshInstance3D)sword).SetSurfaceOverrideMaterial(0, x.HitIdx >= 1 ? bloody : null); /* red from the first cut on */ flash.Visible = heart.Visible = false;
        double far = Math.Max(0, d - 1.15) * .8; var m = Play(x.Kind, p, d, aimed, far);
        // hips: low enough for both feet to stay on the floor
        var turn = Assets.Rot(0, m.Twist, 0); var hip = m.Hip; if (!m.Air) foreach (var (foot, side) in new[] { (m.FootL, -1), (m.FootR, 1) }) { var j = hip + turn * new Vector3(side * .128f * Big, 0, 0); double h = M.Hypot(foot.X - j.X, foot.Z - j.Z); hip.Y = Math.Min(hip.Y, (float)(foot.Y + Sole + Math.Sqrt(Math.Max(.05, LegLen * LegLen - h * h)) - .74 * Big)); }
        body.Transform = new Transform3D(turn * Basis.FromScale(Vector3.One * Big), hip); upper.Transform = new Transform3D(Assets.Rot(m.Turn.X, m.Turn.Y - m.Twist, m.Turn.Z), new(0, .84f, 0));
        // the hands
        var chest = (body.Transform * upper.Transform).AffineInverse(); armR.Position = new(.31f, .45f, -.02f); armL.Position = new(-.31f, .44f, -.02f);
        var (tr, br) = Reach(handR * .5f, handR, chest * m.Right - armR.Position, new(.75f, -.65f, .15f), 1, 1.15f); armR.Basis = tr; Fold(wide, handR * .5f, br); var palmR = Beyond(handR * .5f, br, handR);
        var (tl, bl) = Reach(handL0 * .5f, handL0, chest * m.Left - armL.Position, new(-.75f, -.65f, .15f), 1, 1.2f); armL.Basis = tl; Fold(armL, handL0 * .5f, bl); var palmL = Beyond(handL0 * .5f, bl, handL0); handL.Transform = new Transform3D(new Basis(Vector3.Right, (float)bl), palmL) * new Transform3D(HandL(.45, -.15, 1.45).Basis, Vector3.Zero);
        // the blade (or the gun) points where it should, whatever the arm does
        var aim = (chest.Basis * m.Blade).Normalized(); var flat = (chest.Basis * (Math.Abs(m.Blade.Normalized().Y) > .85f ? new Vector3(0, .2f, 1) : Vector3.Up)).Normalized(); var held = tr.Orthonormalized().Transposed() * Basis.LookingAt(aim, flat) * new Basis(Vector3.Back, (float)m.Roll);
        if (shotgun) gun.Transform = new Transform3D(held, palmR - held * new Vector3(0, -.2f, -.14f)); else sword.Transform = new Transform3D(held * Basis.FromScale(Vector3.One * 1.25f), palmR - held * new Vector3(0, 0, Palm));
        if (x.Kind == "g_heart" && p is >= .7 and <= .985) { heart.Visible = true; double beat = Math.Max(0, Math.Sin(time * 11)); heart.Transform = new Transform3D(new Basis(Vector3.Right, (float)bl) * Basis.FromScale(Vector3.One * (float)(.95 + .14 * beat * beat * (1 - Ease(.86, .95, p)))), Beyond(handL0 * .5f, bl, handL0 + new Vector3(0, -.03f, -.05f))); }
        if (shotgun && p is >= .615 and <= .7) { flash.Visible = true; flash.Transform = new Transform3D(Assets.Rot(0, 0, time * 24 % Math.Tau) * Basis.FromScale(Vector3.One * (float)(1.9 - 1.3 * (p - .615) / .085)), new(0, -.13f, -1.04f)); }
        // the feet
        void Leg(Node3D leg, Vector3 foot, int side)
        {
            // a kicking leg points forward like its knee would, so there the knee has to point up: otherwise the leg rolls onto its side
            double kick = x.Kind == "gut_impale" && side > 0 ? Ease(.62, .74, p) * (1 - Ease(.84, .93, p)) : 0;
            var to = body.Transform.AffineInverse() * (foot + new Vector3(0, Sole, 0)) - leg.Position; var (t, b) = Reach(knee, ankle, to, new(side * .22f * (float)(1 - kick), (float)kick, -1), -1, 1.02f); leg.Basis = t; if (side < 0) bendL = b; else bendR = b;
            var shin = t * (new Basis(Vector3.Right, (float)b) * Vector3.Down); double lean = Math.Atan2(-shin.Z, -shin.Y), toe = foot.Y > .02f ? -Math.Min(.7, foot.Y * 2.2) * (m.Air ? .8 : 1) : 0; Fold(leg, knee, b, ankle, Mathf.Lerp(M.Clamp(-lean + toe, -.9, .9), .08, kick)); // kicking: toes up, sole flat against the enemy
        }
        Leg(legL, m.FootL, -1); Leg(legR, m.FootR, 1);
        // head, cloak and wings come a little after the rest
        var speed = dt > 0 ? (hip - hipWas) / (float)dt : Vector3.Zero; hipWas = hip; if (speed.Length() > 14) speed = Vector3.Zero; if (first) { skirtX = skirtZ = headX = default; wingY = new() { X = m.Wings }; }
        double sx = skirtX.Step(M.Clamp(-m.Turn.X * .3 + speed.Z * .10 - Math.Max(0, -speed.Y) * .07 + (m.Air ? .2 : 0), -.16, .5), 130, 13, dt), sz = skirtZ.Step(M.Clamp(-m.Turn.Z * .4 - speed.X * .10, -.2, .2), 130, 13, dt), hx = headX.Step(-m.Turn.X * .55 - m.Nod, 260, 26, dt), wy = wingY.Step(m.Wings, 170, 15, dt);
        skirt.Transform = new Transform3D(Assets.Rot(sx, (m.Turn.Y - m.Twist) * .3, sz), new(0, .86f, 0)); head.Basis = Assets.Rot(hx, -m.Turn.Y * .55 + m.Look * .6, -m.Turn.Z * .6);
        double flap = Math.Sin(time * 19) * .42 * m.Flap, yaw = .98 - .22 * wy - .5 * m.Flap + flap, pitch = .06 + .16 * wy, roll = -.1 + .62 * wy + flap * .5; var size = Basis.FromScale(Vector3.One * 1.06f);
        wingL.Basis = Assets.Rot(pitch, yaw, roll) * size; wingR.Basis = Assets.Rot(pitch, -yaw, -roll) * size;
        if (!shotgun) Trail(x, d, far);
    }

    /// <summary>For the tests: hands, feet, hips, head and the tip of the blade.</summary>
    public Vector3[] Joints() => [body.GlobalPosition, handL.GlobalPosition, (sword.Visible ? sword : gun).GlobalPosition, (sword.Visible ? sword : gun).GlobalTransform * new Vector3(0, 0, -.95f), legL.GlobalTransform * Beyond(knee, bendL, ankle), legR.GlobalTransform * Beyond(knee, bendR, ankle), head.GlobalTransform * new Vector3(0, .15f, 0)];
    double bendL, bendR;
    static readonly StandardMaterial3D trailMat = new() { ShadingMode = BaseMaterial3D.ShadingModeEnum.Unshaded, Transparency = BaseMaterial3D.TransparencyEnum.Alpha, BlendMode = BaseMaterial3D.BlendModeEnum.Add, CullMode = BaseMaterial3D.CullModeEnum.Disabled, VertexColorUseAsAlbedo = true };
    ImmediateMesh? trailMesh; MeshInstance3D? trail;
    /// <summary>The red streak behind a fast blade, laid exactly along the way it came.</summary>
    void Trail(Finisher x, float d, double far)
    {
        if (trail == null) { trailMesh = new ImmediateMesh(); AddChild(trail = Assets.Node(trailMesh, false)); trail.Layers = ((VisualInstance3D)skirt).Layers; trail.ExtraCullMargin = 3; }
        trailMesh!.ClearSurfaces(); const int n = 14; double back = .06 / x.Dur; Span<Vector3> a = stackalloc Vector3[n + 1], b = stackalloc Vector3[n + 1];
        for (int i = 0; i <= n; i++) { var m = Play(x.Kind, Math.Max(0, x.P - back * i / n), d, aimed, far); var e = m.Blade.Normalized(); a[i] = m.Right + e * 1.1f; b[i] = m.Right + e * 1.42f; }
        double fast = a[0].DistanceTo(a[n]) * .4 + b[0].DistanceTo(b[n]), side = ((b[0] - b[n]) - (b[0] - a[0]).Normalized() * (b[0] - b[n]).Dot((b[0] - a[0]).Normalized())).Length(), glow = M.Clamp((side - .35) / .9, 0, 1); if (glow < .03 || fast < .3) return;
        trailMesh.SurfaceBegin(Mesh.PrimitiveType.TriangleStrip, trailMat);
        for (int i = 0; i <= n; i++) { float k = (float)(glow * Math.Pow(1 - (double)i / n, 1.6)); trailMesh.SurfaceSetColor(new Color(.55f, .015f, .01f, 0)); trailMesh.SurfaceAddVertex(a[i]); trailMesh.SurfaceSetColor(new Color(1f, .05f, .03f, k * .4f)); trailMesh.SurfaceAddVertex(b[i]); }
        trailMesh.SurfaceEnd();
    }
}
