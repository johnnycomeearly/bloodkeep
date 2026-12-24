using System;
using System.Collections.Generic;
using Godot;
namespace Bloodkeep;

/// <summary>The falling body: ten weighted points tied together, which the body parts are hung on.</summary>
public sealed partial class EnemyView
{
    struct Pt { public double X, Y, Z, Px, Py, Pz, W, R; public readonly Vector3 At => new((float)X, (float)Y, (float)Z); }
    struct Tie { public int A, B, Mode; public double Len; } // mode 0 = fixed length, 1 = at least, 2 = at most
    Node3D? rag; readonly Pt[] rp = new Pt[10]; readonly List<Tie> ties = new(); double ragT, ragAcc, ragScale, sinkY = double.NaN; bool asleep; readonly Vector3?[] prevX = new Vector3?[6];

    void RagStart()
    {
        var e = E; double scale = ragScale = e.Def.Scale; double Rnd() => Random.Shared.NextDouble();
        Vector3[] pts = { At(2, 0, 0), At(3, 0, 0), At(4, 0, 0), At(5, 0, 0), At(0, .34f, 0), At(2, -.64f, 0), At(3, -.64f, 0), At(4, -.74f, 0), At(5, -.74f, 0), At(1, 0, .32f) };
        Vector3 At(int part, float y, float z) => g[part].GlobalTransform * new Vector3(0, y, z);
        double[] mass = { .55, .55, .55, .55, .85, 1.15, 1.15, 1.15, 1.15, .55 }, rad = { .13, .13, .13, .13, .14, .07, .07, .07, .07, .12 }; const double h = 1.0 / 60;
        double vx = e.Vx * .72 + (Rnd() - .5) * .9, vz = e.Vz * .72 + (Rnd() - .5) * .9, spd = M.Hypot(vx, vz);
        if (spd > 9.5) { vx *= 9.5 / spd; vz *= 9.5 / spd; }
        double vy = M.Clamp(e.LeapVy * .45 + .25, -6, 1.8), ang = e.Yaw + (Rnd() - .5) * .8, tipX = spd < 1.2 ? Math.Sin(ang) * 1.1 : 0, tipZ = spd < 1.2 ? Math.Cos(ang) * 1.1 : 0, tip = spd < 1.2 ? 1.15 : 1.05;
        for (int i = 0; i < 10; i++)
        {
            bool up = i is 0 or 1 or 4 or 5 or 6 or 9; double k = i == 4 ? 1.18 : up ? tip : .85; var p = pts[i];
            rp[i] = new Pt { X = p.X, Y = p.Y, Z = p.Z, Px = p.X - (vx * k + (up ? tipX : 0)) * h, Py = p.Y - vy * (up ? 1 : .7) * h, Pz = p.Z - (vz * k + (up ? tipZ : 0)) * h, W = mass[i], R = rad[i] * M.Clamp(scale, .75, 1.5) };
        }
        double Dist(int a, int b) => pts[a].DistanceTo(pts[b]);
        foreach (var (a, b) in new[] { (0, 1), (2, 3), (0, 2), (1, 3), (0, 3), (1, 2), (9, 0), (9, 1), (9, 2), (9, 3), (4, 0), (4, 1), (0, 5), (1, 6), (2, 7), (3, 8) }) ties.Add(new Tie { A = a, B = b, Len = Math.Max(.04, Dist(a, b)) });
        foreach (var (a, b, f) in new[] { (4, 2, .78), (4, 3, .78), (4, 9, .72), (7, 0, .62), (8, 1, .62), (5, 1, .52), (6, 0, .52) }) ties.Add(new Tie { A = a, B = b, Mode = 1, Len = Math.Max(.08, Dist(a, b) * f) });
        foreach (var (a, b, f) in new[] { (4, 9, 1.32), (7, 8, 2.2) }) ties.Add(new Tie { A = a, B = b, Mode = 2, Len = Math.Max(.12, Dist(a, b) * f) });
        rag = new Node3D { Scale = Vector3.One * (float)scale }; AddChild(rag);
        foreach (var part in g) part.Reparent(rag, false);
    }

    void Collide(bool last)
    {
        for (int i = 0; i < 10; i++)
        {
            ref var p = ref rp[i]; var r = w.Physics.MoveCircle(p.Px, p.Pz, p.X - p.Px, p.Z - p.Pz, Math.Max(.1, p.R), p.Y - p.R, .28);
            bool wall = M.Hypot(r.X - p.X, r.Z - p.Z) > 1e-4; p.X = r.X; p.Z = r.Z;
            if (wall) { p.Px = p.X - (p.X - p.Px) * .3; p.Pz = p.Z - (p.Z - p.Pz) * .3; }
            double fy = w.Level.FloorAtForY(p.X, p.Z, p.Y, .35) + p.R;
            if (p.Y < fy)
            {
                double vy = p.Y - p.Py; p.Y = fy; p.Py = vy < -.07 && last ? fy + Math.Max(-.02, vy * .06) : fy;
                double f = M.Hypot(p.X - p.Px, p.Z - p.Pz) < .012 ? .35 : .68; p.Px = p.X - (p.X - p.Px) * f; p.Pz = p.Z - (p.Z - p.Pz) * f;
            }
            double cy = w.Level.CeilAtForY(p.X, p.Z, p.Y) - p.R - .05;
            if (p.Y > cy && cy > fy) { p.Y = cy; if (p.Py < cy) p.Py = cy; }
        }
    }

    void RagUpdate(double dt)
    {
        const double h = 1.0 / 60; var pin = E.ImpaledOn; bool acid = !double.IsNaN(E.AcidT) || !double.IsNaN(E.LavaT);
        // carried off on a thrown rock spike, or nailed to a wall by it: hanging from the shoulders
        var spike = E.Pinned is { State: Stalactite.Is.Flying or Stalactite.Is.Buried } sp ? sp : null; bool flying = spike?.State == Stalactite.Is.Flying; if (flying) asleep = false; double back1 = E.Def.Radius + .35;
        if (acid)
        {
            // the whole body goes down in the acid or lava
            asleep = false; double dy = double.IsNaN(sinkY) ? 0 : E.Y - sinkY; sinkY = E.Y;
            for (int i = 0; i < 10; i++) { rp[i].Y += dy; rp[i].Py += dy; }
        }
        if (!asleep && (ragT < 6 || acid || (pin != null || spike != null) && ragT < 25))
        {
            ragT += dt; ragAcc = Math.Min(ragAcc + dt, .05);
            while (ragAcc >= h && !asleep)
            {
                ragAcc -= h;
                for (int i = 0; i < 10; i++)
                {
                    ref var p = ref rp[i]; double ox = p.X, oy = p.Y, oz = p.Z, vx = (p.X - p.Px) * .984, vy = (p.Y - p.Py) * .984 - 22 * h * h, vz = (p.Z - p.Pz) * .984, m = Math.Sqrt(vx * vx + vy * vy + vz * vz);
                    if (m > .26) { m = .26 / m; vx *= m; vy *= m; vz *= m; }
                    p.X += vx; p.Y += vy; p.Z += vz; p.Px = ox; p.Py = oy; p.Pz = oz;
                }
                for (int it = 0; it < 6; it++)
                {
                    foreach (var c in ties)
                    {
                        ref var a = ref rp[c.A]; ref var b = ref rp[c.B]; double dx = b.X - a.X, dy = b.Y - a.Y, dz = b.Z - a.Z, d = Math.Sqrt(dx * dx + dy * dy + dz * dz); if (d == 0) d = 1e-4;
                        if (c.Mode == 1 && d >= c.Len || c.Mode == 2 && d <= c.Len) continue;
                        double diff = (d - c.Len) / d * (c.Mode == 0 ? 1 : .45), ka = diff * a.W / (a.W + b.W), kb = diff * b.W / (a.W + b.W);
                        a.X += dx * ka; a.Y += dy * ka; a.Z += dz * ka; b.X -= dx * kb; b.Y -= dy * kb; b.Z -= dz * kb;
                    }
                    if (pin is var (sx, sy, sz, _))
                    {
                        // run through the belly by a spike: the body hangs over its tip
                        double mx = 0, my = 0, mz = 0; for (int i = 0; i < 4; i++) { mx += rp[i].X / 4; my += rp[i].Y / 4; mz += rp[i].Z / 4; }
                        double dx = sx - mx, dy = sy - .05 - my, dz = sz - mz;
                        foreach (int i in new[] { 0, 1, 2, 3, 9 }) { ref var q = ref rp[i]; q.X += dx; q.Y += dy; q.Z += dz; q.Px += dx * .7; q.Py += dy * .7; q.Pz += dz * .7; }
                    }
                    else if (spike != null)
                    {
                        double dx = spike.Tip.X - spike.Dir.X * back1 - (rp[0].X + rp[1].X) / 2, dy = spike.Tip.Y - spike.Dir.Y * back1 + .15 - (rp[0].Y + rp[1].Y) / 2, dz = spike.Tip.Z - spike.Dir.Z * back1 - (rp[0].Z + rp[1].Z) / 2;
                        for (int i = 0; i < 2; i++) { ref var q = ref rp[i]; q.X += dx; q.Y += dy; q.Z += dz; q.Px += dx * .7; q.Py += dy * .7; q.Pz += dz * .7; }
                    }
                    if (it is 2 or 5) Collide(it == 5);
                }
                if (ragT > .55 && !flying)
                {
                    double max = 0; foreach (var p in rp) max = Math.Max(max, Math.Sqrt((p.X - p.Px) * (p.X - p.Px) + (p.Y - p.Py) * (p.Y - p.Py) + (p.Z - p.Pz) * (p.Z - p.Pz)));
                    asleep = max < .0025;
                }
            }
        }
        // hang the body parts on the points
        float s = (float)ragScale; Vector3 sL = rp[0].At, sR = rp[1].At, hL = rp[2].At, hR = rp[3].At, sm = (sL + sR) / 2, hm = (hL + hR) / 2, right = sR - sL, back = rp[9].At - (sm + hm) / 2;
        var up = sm - hm; if (up.LengthSquared() < 1e-8f) up = Vector3.Up;
        var ya = up.Normalized(); var za = back - ya * back.Dot(ya); if (za.LengthSquared() < 1e-5f) za = right.Cross(ya); if (za.LengthSquared() < 1e-5f) za = Vector3.Back; za = za.Normalized();
        var xa = ya.Cross(za).Normalized(); if (xa.Dot(right) < 0) { xa = -xa; za = -za; }
        g[1].Transform = new Transform3D(new Basis(xa, ya, za), (hm + up * .59f) / s); right = xa; back = za;
        void Aim(int k, Vector3 dir, Vector3 at)
        {
            var y = dir.LengthSquared() < 1e-8f ? Vector3.Up : dir.Normalized(); var x = right - y * right.Dot(y); var pv = prevX[k];
            if (x.LengthSquared() < .04f)
            {
                if (pv is Vector3 q) x = q - y * q.Dot(y);
                if (x.LengthSquared() < .04f) { x = y.Cross(back); if (x.LengthSquared() < 1e-4f) x = Vector3.Right - y * y.X; }
            }
            x = x.Normalized(); if (pv is Vector3 o && o.Dot(x) < 0) x = -x;
            prevX[k] = x; var z = x.Cross(y).Normalized(); g[k].Transform = new Transform3D(new Basis(y.Cross(z).Normalized(), y, z), at / s);
        }
        var head = rp[4].At - sm; Aim(0, head, sm + head.Normalized() * .08f * s);
        Aim(2, sL - rp[5].At, sL); Aim(3, sR - rp[6].At, sR); Aim(4, hL - rp[7].At, hL); Aim(5, hR - rp[8].At, hR);
    }
}
