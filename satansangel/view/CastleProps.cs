using System;
using System.Collections.Generic;
using System.Linq;
using System.Numerics;
namespace Bloodkeep;

public sealed class Grate { public double X, Y, Z, Tx, Tz, Dist, Len, RBot; }

/// <summary>Everything standing, lying or hanging in a level: torches, drawbridge, door, pits, banners, furniture, bones, chains and ceiling grates.</summary>
public sealed class CastleProps
{
    const double Cs = Level.Cell;
    public readonly GeoSet Geo = new();
    public readonly List<Grate> Grates = new();
    readonly Level L;

    public CastleProps(Level level)
    {
        L = level;
        Torches(); Drawbridge(); BloodPits(); Door(L.Stages[1].Gate); Door(L.Stages[2].Gate); Banners(); Carpets(); Furniture(); Bones(); Chains(); CeilingGrates();
    }
    static string Tint(string tex, double r, double g, double b) => FormattableString.Invariant($"{tex}*{r},{g},{b}");
    void Box(double w, double h, double d, string mat, double x, double y, double z, double rx = 0, double ry = 0, double rz = 0) =>
        GeoSet.Box(Geo.At(mat, x, z), GeoSet.Xf(x, y, z, rx, ry, rz), w, h, d);

    void Torches()
    {
        foreach (var t in L.Torches)
        {
            if (t.Glow) continue;
            if (t.Lantern)
            {
                Box(.36, .46, .36, "iron|n", t.X, t.Y, t.Z); Box(.44, .06, .44, "iron|n", t.X, t.Y + .26, t.Z); Box(.05, 3, .05, "iron|n", t.X, t.Y + 1.75, t.Z);
            }
            else if (t.Brazier)
            {
                double f = t.BaseY;
                Box(.82, .24, .82, Tint("wall_courtyard", .85, .88, .92), t.X, f + .12, t.Z);
                Box(.32, .9, .32, "iron|n", t.X, f + .68, t.Z); Box(.76, .28, .76, "iron|n", t.X, f + 1.24, t.Z);
                foreach (int s in new[] { -1, 1 }) { Box(.82, .08, .1, "iron|n", t.X, f + 1.4, t.Z + s * .36); Box(.1, .08, .62, "iron|n", t.X + s * .36, f + 1.4, t.Z); }
            }
            else
            {
                Box(.12, .5, .12, "iron|n", t.X + t.Nx * .12, t.Y - .25, t.Z + t.Nz * .12);
                Box(.32, .1, .32, "iron|n", t.X + t.Nx * .22, t.Y - .02, t.Z + t.Nz * .22);
            }
        }
    }

    void Drawbridge()
    {
        var db = L.Regions.First(r => r.Id == "drawbridge");
        double x = (db.X + db.W * .5) * Cs, w = 2 * Cs - .14, z0 = db.Z * Cs, z1 = (db.Z + db.H) * Cs, len = z1 - z0, mz = (z0 + z1) * .5;
        string deck = Tint("wood", .92, .84, .78);
        GeoSet.Box(Geo.At(deck, x, mz), GeoSet.Xf(x, .03, mz), w, .06, len, (p, n, _) => new((Math.Abs(n.X) > .5 ? p.Z / 2.2f : p.X / 3.2f), Math.Abs(n.Y) > .5 ? p.Z / 2.2f : p.Y / 2.2f));
        for (int k = 0; k <= 6; k++) Box(w + .06, .05, .24, "iron|n", x, .085, z0 + .5 + (len - 1) * k / 6);
        double sz = z1 - 1.65 * Cs, ez = z0 + .22, dz = ez - sz, cl = M.Hypot(10.35, dz), pitch = Math.Atan2(10.35, -dz);
        foreach (int s in new[] { -1, 1 })
        {
            double cx = x + s * (Cs - .16);
            Box(.14, .14, cl, "iron", cx, 6.225, (sz + ez) * .5, pitch);
            Box(.42, .42, .42, "iron", cx, 1.05, sz); Box(.68, .68, .55, "iron", cx, 11.4, ez);
        }
        double pz = z0 + .16, pw = 2 * Cs;
        for (int i = 0; i < 11; i++)
        {
            double bx = x - pw * .46 + pw * .92 * i / 10;
            Box(.14, 2.9, .14, "iron", bx, 6.6, pz);
            GeoSet.Cylinder(Geo.At("iron", bx, pz), GeoSet.Xf(bx, 4.91, pz, Math.PI), 0, .11, .52, 4);
        }
        Box(pw * .96, .18, .2, "iron", x, 5.5, pz); Box(pw * .96, .18, .2, "iron", x, 6.65, pz); Box(pw * .96, .22, .22, "iron", x, 7.9, pz);
    }

    /// <summary>The stone round a door between two levels; the door itself moves.</summary>
    void Door(Gate g)
    {
        string frame = Tint("wall_blood", .75, .72, .72); double z = LevelMesh.DoorZ(g) + .06;
        foreach (int s in new[] { -1, 1 }) Box(.8, 4.8, .92, frame, g.X + s * 1.85, g.Y + 2.4, z);
        Box(Cs, .8, .96, frame, g.X, g.Y + 4.6, z);
    }

    void BloodPits()
    {
        string iron = Tint("iron", 1.35, 1.05, .9) + "|n", smear = Tint("flesh", .45, .03, .03) + "|n";
        foreach (var p in L.PitSpikes)
        {
            var dir = Vector3.Normalize(new((float)p.Tx, 1, (float)p.Tz)); var at = new Vector3((float)p.X, (float)p.Y0, (float)p.Z);
            GeoSet.Cylinder(Geo.At(iron, p.X, p.Z), GeoSet.Aim(dir, at + dir * (float)p.H / 2), 0, p.R, p.H, 6);
            if (L.Impaled.Any(k => Math.Abs(k.X - p.X) < .006 && Math.Abs(k.Z - p.Z) < .006))
                GeoSet.Cylinder(Geo.At(smear, p.X, p.Z), GeoSet.Xf(p.X, p.Y0 + p.H * .74 + .01, p.Z), 0, p.R * .62, p.H * .52, 5);
        }
        foreach (var k in L.Impaled) Skeleton(k);
    }
    void Skeleton(Impaled k)
    {
        var root = GeoSet.Xf(k.X, k.Y, k.Z, k.Slump * .25, k.Yaw); const string bone = "bone|g|n", dark = "knight_dark|n"; float sl = (float)k.Slump;
        GeoBuf B(string m) => Geo.At(m, k.X, k.Z);
        void Limb(Vector3 a, Vector3 b, double r)
        {
            GeoSet.Cylinder(B(bone), GeoSet.Aim(b - a, (a + b) / 2) * root, r * .85, r, (b - a).Length(), 6);
            GeoSet.Ball(B(bone), Matrix4x4.CreateTranslation(b) * root, r * 1.35, 6, 4);
        }
        void Ball(Vector3 c, float rx, float ry, float rz, string m = bone) => GeoSet.Ball(B(m), Matrix4x4.CreateScale(rx, ry, rz) * Matrix4x4.CreateTranslation(c) * root, 1, 9, 7);
        float sag = .3f + sl * .2f; Vector3 chest = default, neck = new(.36f, -.3f * sag, 0), hip = new(-.42f, -.48f * sag, 0);
        Limb(hip, chest, .03); Limb(chest, neck, .028);
        for (int i = 0; i < 5; i++) GeoSet.Torus(B(bone), GeoSet.Xf(-.08 + i * .075, -.03, 0, 0, Math.PI / 2, -Math.PI * .075) * root, .15 - Math.Abs(i - 2) * .012, .014, 4, 9, Math.PI * 1.15);
        Ball(new(.02f, -.05f, 0), .05f, .02f, .14f); Ball(hip + new Vector3(-.03f, -.02f, 0), .1f, .06f, .16f);
        var skull = neck + new Vector3(.14f, -.09f, 0);
        Ball(skull, .1f, .1f, .085f);
        foreach (int s in new[] { -1, 1 }) Ball(skull + new Vector3(.03f, .045f, s * .035f), .025f, .022f, .02f, dark);
        Limb(skull + new Vector3(.02f, -.05f, 0), skull + new Vector3(.1f, -.12f, 0), .03);
        foreach (int s in new[] { -1, 1 })
        {
            Vector3 sh = new(neck.X - .04f, neck.Y - .02f, s * .17f), el = new(sh.X + .05f * s * sl, sh.Y - .3f, s * .23f), hp = new(hip.X - .04f, hip.Y - .03f, s * .1f), kn = new(hp.X - .2f, hp.Y - .35f, s * .14f);
            Limb(sh, el, .022); Limb(el, new(el.X - .06f, el.Y - .28f, s * (.2f + .05f * s * sl)), .018);
            Limb(hp, kn, .028); Limb(kn, new(kn.X - .05f, kn.Y - .42f, s * .15f), .022);
        }
    }

    void Banners()
    {
        foreach (var r in L.Regions)
        {
            if (!r.Banner) continue;
            foreach (int nx in new[] { 1, -1 }) foreach (double z in new[] { (r.Z + 2) * Cs, (r.Z + r.H - 2) * Cs })
                {
                    double x = nx > 0 ? r.X * Cs + .08 : (r.X + r.W) * Cs - .08, y = r.Floor, ry = Math.Atan2(nx, 0);
                    GeoSet.Box(Geo.At("banner|a", x, z), GeoSet.Xf(x + nx * .03, y + 4.2, z, 0, ry), 1.6, 3.2, .05, (_, n, t) =>
                        n.X > .5f ? new(.955f + t.X * .045f, t.Y) : n.X < -.5f ? new(t.X * .045f, t.Y) : n.Y > .5f ? new(t.X, .975f + t.Y * .025f) : n.Y < -.5f ? default : t);
                    Box(1.86, .08, .08, "iron|n", x + nx * .04, y + 5.83, z, 0, ry);
                    foreach (double s in new[] { -.78, .78 }) Box(.08, .08, .18, "iron|n", x - nx * .01, y + 5.83, z - nx * s, 0, ry);
                }
        }
    }
    void Carpets()
    {
        string mat = Tint("carpet_cloth", .92, .55, .55) + "|n";
        foreach (var r in L.Regions)
        {
            if (r.Carpet <= 0) continue;
            double x = (r.X + r.W * .5) * Cs, len = (r.H - 1) * Cs, z = (r.Z + r.H * .5) * Cs;
            // in short pieces: the PS1 wobble would sink one long piece into the floor
            int across = (int)Math.Ceiling(r.Carpet / 1.6), along = (int)Math.Ceiling(len / 1.6); double w = r.Carpet / across, d = len / along;
            for (int i = 0; i < across; i++) for (int j = 0; j < along; j++)
                {
                    double px = (i + .5) * w - r.Carpet / 2, pz = (j + .5) * d - len / 2;
                    GeoSet.Box(Geo.At(mat, x + px, z + pz), GeoSet.Xf(x + px, r.Floor + .008, z + pz), w, .012, d, (p, n, _) => new((float)(Math.Abs(n.X) > .5 ? p.Z + pz : p.X + px) / 3, (float)(Math.Abs(n.Y) > .5 ? p.Z + pz : p.Y) / 3), bottom: false);
                }
        }
    }

    void Furniture()
    {
        foreach (var p in L.Props)
        {
            double x = p.X, y = p.Y, z = p.Z; const string yard = "wall_courtyard";
            void B(double w, double h, double d, string m, double ox, double oy, double oz, double ry = 0) => Box(w, h, d, m, x + ox, y + oy, z + oz, 0, ry);
            switch (p.Kind)
            {
                case "fountain":
                    B(4.4, .32, 4.4, Tint(yard, .85, .9, .98), 0, .16, 0);
                    foreach (int s in new[] { -1, 1 }) { B(3.79, .72, .35, yard, 0, .62, s * 1.72); B(.35, .72, 3.09, yard, s * 1.72, .62, 0); }
                    B(3.2, .14, 3.2, "#0b1622|n", 0, .78, 0); B(1.1, 1.5, 1.1, yard, 0, 1.1, 0); B(1.9, .34, 1.9, Tint(yard, .88, .92, 1), 0, 1.95, 0);
                    B(.65, 1.4, .65, yard, 0, 2.7, 0); B(.35, .7, .35, "iron", 0, 3.6, 0); break;
                case "sarcophagus":
                    {
                        double w = p.W > 0 ? p.W : 2, d = p.D > 0 ? p.D : 3.6;
                        B(w, .75, d, "wall_crypt", 0, .38, 0); B(w + .18, .28, d + .18, Tint("wall_crypt", .85, .85, .85), .14, .88, 0, x * 7 % 5 * .03 - .06);
                        B(.48, .12, 1.1, Tint("flesh", .55, .55, .55), 0, 1.04, .25); break;
                    }
                case "throne":
                    B(2.2, .38, 1.8, "wall_blood", 0, .19, .05); B(1.4, .58, 1.25, "iron", 0, .65, .1); B(1.6, 3.2, .32, "iron", 0, 1.8, -.65);
                    B(.28, 1.15, 1.25, "iron", -.85, 1.05, .05); B(.28, 1.15, 1.25, "iron", .85, 1.05, .05);
                    for (int i = -2; i <= 2; i++) B(.18, .5 + (2 - Math.Abs(i)) * .35, .18, "bone", i * .32, 3.6 + (2 - Math.Abs(i)) * .18, -.65);
                    B(.34, .3, .3, "bone", 0, 3.15, -.45); break;
                case "altar":
                    {
                        double w = p.W > 0 ? p.W : 2.8, d = p.D > 0 ? p.D : 1.4;
                        B(w + .6, .28, d + .6, "wall_blood", 0, .14, 0); B(w * .85, .82, d * .82, "wall_stone", 0, .66, 0);
                        B(w, .2, d, Tint("wall_blood", .95, .72, .72), 0, 1.15, 0); B(w * .5, .05, d * .5, Tint("flesh", .6, .2, .2), 0, 1.27, 0); break;
                    }
                case "rack":
                    {
                        double w = p.W > 0 ? p.W : 1.8, d = p.D > 0 ? p.D : 2.8;
                        B(w, .18, d, "wood", 0, .8, 0);
                        foreach (double dz in new[] { -1.1, 1.1 }) foreach (double dx in new[] { -.7, .7 }) B(.18, .8, .18, "wood", dx, .4, dz);
                        B(.18, .18, d + .35, "iron", -.85, 1.05, 0); B(.18, .18, d + .35, "iron", .85, 1.05, 0); B(.85, .06, 1.5, Tint("flesh", .6, .6, .6), 0, .928, 0); break;
                    }
                case "crate":
                    {
                        double w = p.W > 0 ? p.W : 1.2, d = p.D > 0 ? p.D : 1.2;
                        B(w, 1.2, d, "wood", 0, .6, 0); B(w + .04, .1, d + .04, "iron|n", 0, .24, 0); B(w + .04, .1, d + .04, "iron|n", 0, .96, 0); break;
                    }
            }
        }
    }
    static Func<double> Dice(long s) => () => { s = s * 16807 % 2147483647; return s / 2147483647.0; };
    void Bones()
    {
        var rnd = Dice(5);
        foreach (var (px, pz) in L.BoneSpots)
        {
            if (L.IsSolidAt(px, pz) || L.IsPitAt(px, pz)) continue;
            double fy = L.FloorAt(px, pz);
            for (int i = 0; i < 6; i++)
            {
                double x = px + (rnd() - .5) * 1.4, z = pz + (rnd() - .5) * 1.4, a = rnd() - .5, b = rnd() * 6, c = rnd() - .5;
                Box(.22, .22, .24, "bone|n", x, fy + .11 + (i > 3 ? .18 : 0), z, a, b, c);
            }
            for (int i = 0; i < 4; i++) { double x = px + (rnd() - .5) * 1.8, z = pz + (rnd() - .5) * 1.8; Box(.07, .07, .58, "bone|n", x, fy + .05, z, 0, rnd() * 6); }
        }
    }
    void Chains()
    {
        var rnd = Dice(99);
        foreach (var r in L.Regions)
        {
            if (!r.Chains || r.Outdoor) continue;
            for (int i = 0; i < 7; i++)
            {
                double x = (r.X + 1 + rnd() * (r.W - 2)) * Cs, z = (r.Z + 1 + rnd() * (r.H - 2)) * Cs, len = 1.8 + rnd() * 2;
                Box(.05, len, .05, "iron|n", x, r.Ceil - len / 2, z); Box(.22, .05, .22, "iron|n", x, r.Ceil - len, z);
            }
        }
    }

    /// <summary>One or two iron grates per indoor room that let a beam of moonlight in.</summary>
    void CeilingGrates()
    {
        uint seed = unchecked(L.Seed * 13 + 5); if (seed == 0) seed = 1;
        double Rnd() { unchecked { seed = (seed ^ seed >> 15) * 2246822519u + 3266489917u; seed ^= seed >> 13; } return seed / 4294967296.0; }
        var rooms = new List<(Region Room, List<(double X, double Z, double Fy, double Cy)> Cells)>();
        for (int cz = 1; cz < L.Size - 1; cz++) for (int cx = 1; cx < L.Size - 1; cx++)
            {
                if (L.IsSolid(cx, cz) || L.IsOutdoor(cx, cz) || L.IsPit(cx, cz) || L.Slopes(cx, cz)) continue;
                var room = L.RegionOf[L.Idx(cx, cz)]!; if (room.Level is 3 or 5 || room.Theme == "forest") continue; // never in the towers, the forest or hell
                int i = L.Idx(cx, cz); double x = (cx + .5) * Cs, z = (cz + .5) * Cs, fy = L.FloorY[i], cy = L.Ceil[i];
                if (!(cy - fy >= 3.4 && cy - fy < 14)) continue;
                if (L.Catwalks.Any(c => x >= c.X0 - 3.2 && x <= c.X1 + 3.2 && z >= c.Z0 - 3.2 && z <= c.Z1 + 3.2) || L.Torches.Any(t => M.Hypot(t.X - x, t.Z - z) < 3)) continue;
                int k = rooms.FindIndex(r => r.Room == room);
                if (k < 0) { k = rooms.Count; rooms.Add((room, new())); }
                rooms[k].Cells.Add((x, z, fy, cy));
            }
        foreach (var (_, cells) in rooms) for (int k = cells.Count >= 30 ? 2 : cells.Count >= 6 ? 1 : 0; k > 0; k--)
            {
                var c = cells[(int)Math.Floor(Rnd() * cells.Count)];
                if (Grates.Any(g => M.Hypot(g.X - c.X, g.Z - c.Z) < Cs * 2)) continue;
                double tx = (Rnd() - .5) * 1.2, tz = (Rnd() - .5) * 1.2, full = Math.Max(.1, c.Cy - c.Fy), stop = c.Fy;
                for (int s = 1; s <= 10; s++)
                {
                    double f = s / 10.0, sx = c.X + tx / 6 * (f * full), sz = c.Z + tz / 6 * (f * full), rad = .95 + (1.6 - .95) * f;
                    foreach (var w in L.Catwalks)
                    {
                        if (sx < w.X0 - rad || sx > w.X1 + rad || sz < w.Z0 - rad || sz > w.Z1 + rad) continue;
                        double t = Level.CatwalkTop(w, M.Clamp(sx, w.X0, w.X1), M.Clamp(sz, w.Z0, w.Z1), .05);
                        if (t < c.Cy - .2 && t > stop) stop = t;
                    }
                    foreach (var o in L.Obstacles) if (!(sx < o.X0 - rad || sx > o.X1 + rad || sz < o.Z0 - rad || sz > o.Z1 + rad) && o.MaxY < c.Cy - .2 && o.MaxY > stop) stop = o.MaxY;
                }
                double drop = Math.Max(.5, c.Cy - stop); bool floor = stop == c.Fy;
                Grates.Add(new Grate { X = c.X, Y = c.Cy - .08, Z = c.Z, Tx = tx, Tz = tz, Len = drop + (floor ? .2 : .05), RBot = .95 + .65 * Math.Min(1, drop / full), Dist = Math.Min(15, Math.Max(3, drop + (floor ? 3 : .8))) });
            }
        const double Q = 1.5;
        foreach (var g in Grates)
        {
            void Bar(double w, double h, double d, double ox, double oy, double oz) => Box(w, h, d, "iron|n", g.X + ox, g.Y + .02 + oy, g.Z + oz);
            foreach (int s in new[] { -1, 1 }) { Bar(Q + .12, .1, .12, 0, 0, s * Q / 2); Bar(.12, .1, Q - .12, s * Q / 2, 0, 0); }
            for (int k = 1; k < 5; k++) { Bar(.05, .07, Q - .12, -Q / 2 + k * Q / 5, -.006, 0); Bar(Q - .12, .056, .05, 0, -.018, -Q / 2 + k * Q / 5); }
        }
    }
}
