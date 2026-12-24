using System;
using System.Collections.Generic;
namespace Bloodkeep;

public struct SplatEvent { public double X, Y, Z, Nx, Nz, Size; }
public struct PoolEvent { public double X, Y, Z, Dia; }

/// <summary>Blood drops, mist, clots, dust and sparks. Kinds: 0 blood, 1 dust, 2 spark, 3 mist, 4 clot, 5 acid, 6 acid mist, 7 fire.</summary>
public sealed class Particles
{
    public const int Max = 1500;
    public int Count;
    public readonly float[] X = new float[Max], Y = new float[Max], Z = new float[Max], Vx = new float[Max], Vy = new float[Max], Vz = new float[Max], Life = new float[Max], MaxLife = new float[Max], Size = new float[Max];
    public readonly byte[] Kind = new byte[Max];
    readonly Level level; readonly Bus bus; readonly Rng rng;
    public Particles(Level l, Bus b, Rng r) { level = l; bus = b; rng = r; }

    public void Spawn(byte kind, double x, double y, double z, double vx, double vy, double vz, double life, double size)
    {
        int i = Count;
        if (i >= Max) i = (int)Math.Floor(rng.Next() * Max); else Count++;
        X[i] = (float)x; Y[i] = (float)y; Z[i] = (float)z; Vx[i] = (float)vx; Vy[i] = (float)vy; Vz[i] = (float)vz;
        Life[i] = MaxLife[i] = (float)life; Size[i] = (float)size; Kind[i] = kind;
    }
    /// <summary>Online: everything that is thrown into the air, to throw it up on the other PCs as well.</summary>
    public delegate void Puff(int kind, double x, double y, double z, double dx, double dy, double dz, int count, double speed, double spread); public Puff? Sent;
    public void Again(int kind, double x, double y, double z, double dx, double dy, double dz, int count, double speed, double spread)
    {
        switch (kind)
        {
            case 0: Blood(x, y, z, dx, dy, dz, count, speed, spread); break; case 1: Mist(x, y, z, dx, dy, dz, count, speed, spread); break; case 2: Clots(x, y, z, dx, dy, dz, count, speed, spread); break;
            case 3: Dust(x, y, z, dx, dy, dz, count); break; case 4: Sparks(x, y, z, dx, dy, dz, count); break; case 5: Acid(x, y, z, dy, count, speed, spread); break; case 6: AcidMist(x, y, z, dy, count, speed, spread); break;
            case 7: Fire(x, y, z, dx, dy, dz, count, speed, spread); break;
        }
    }
    double J(double r) => rng.Range(-r, r);
    public void Blood(double x, double y, double z, double dx, double dy, double dz, int count, double speed, double spread)
    {
        Sent?.Invoke(0, x, y, z, dx, dy, dz, count, speed, spread);
        for (int i = 0; i < count; i++) { double s = speed * rng.Range(.42, 1.25); Spawn(0, x + J(.04), y + J(.04), z + J(.04), dx * s + J(spread), dy * s + rng.Range(-spread * .25, spread * 1.25), dz * s + J(spread), rng.Range(.75, 2), rng.Range(.065, .165)); }
    }
    public void Mist(double x, double y, double z, double dx, double dy, double dz, int count, double speed, double spread)
    {
        Sent?.Invoke(1, x, y, z, dx, dy, dz, count, speed, spread);
        for (int i = 0; i < count; i++) { double s = speed * rng.Range(.3, 1); Spawn(3, x + J(.08), y + J(.08), z + J(.08), dx * s + J(spread), dy * s + rng.Range(-.2, spread * .8), dz * s + J(spread), rng.Range(.35, .72), rng.Range(.18, .34)); }
    }
    public void Clots(double x, double y, double z, double dx, double dy, double dz, int count, double speed, double spread)
    {
        Sent?.Invoke(2, x, y, z, dx, dy, dz, count, speed, spread);
        for (int i = 0; i < count; i++) { double s = speed * rng.Range(.5, 1.2); Spawn(4, x + J(.05), y + J(.05), z + J(.05), dx * s + J(spread), dy * s + rng.Range(.2, spread * 1.15), dz * s + J(spread), rng.Range(.9, 2.2), rng.Range(.13, .24)); }
    }
    public void Dust(double x, double y, double z, double nx, double ny, double nz, int count)
    {
        Sent?.Invoke(3, x, y, z, nx, ny, nz, count, 0, 0);
        for (int i = 0; i < count; i++) Spawn(1, x, y, z, nx * 1.2 + J(.8), ny * 1.2 + rng.Range(0, 1.2), nz * 1.2 + J(.8), rng.Range(.4, .9), rng.Range(.15, .3));
    }
    public void Sparks(double x, double y, double z, double nx, double ny, double nz, int count)
    {
        Sent?.Invoke(4, x, y, z, nx, ny, nz, count, 0, 0);
        for (int i = 0; i < count; i++) Spawn(2, x, y, z, nx * 3 + J(2), ny * 3 + rng.Range(0, 2), nz * 3 + J(2), rng.Range(.2, .5), .07);
    }

    public void Acid(double x, double y, double z, double up, int count, double speed, double spread)
    {
        Sent?.Invoke(5, x, y, z, 0, up, 0, count, speed, spread);
        for (int i = 0; i < count; i++) { double s = speed * rng.Range(.45, 1.25); Spawn(5, x + J(.06), y + rng.Range(-.04, .06), z + J(.06), J(spread), up * s + rng.Range(.2, spread * 1.15), J(spread), rng.Range(.45, 1.1), rng.Range(.07, .15)); }
    }
    public void AcidMist(double x, double y, double z, double up, int count, double speed, double spread)
    {
        Sent?.Invoke(6, x, y, z, 0, up, 0, count, speed, spread);
        for (int i = 0; i < count; i++) { double s = speed * rng.Range(.4, 1.1); Spawn(6, x + J(.14), y + rng.Range(0, .14), z + J(.14), J(spread), up * s + rng.Range(.35, 1.25), J(spread), rng.Range(.55, 1.25), rng.Range(.2, .42)); }
    }

    public void Fire(double x, double y, double z, double dx, double dy, double dz, int count, double speed, double spread)
    {
        Sent?.Invoke(7, x, y, z, dx, dy, dz, count, speed, spread);
        for (int i = 0; i < count; i++) { double s = speed * rng.Range(.35, 1.15); Spawn(7, x + J(.18), y + rng.Range(-.08, .18), z + J(.18), dx * s + J(spread), dy * s + rng.Range(.55, 1.9), dz * s + J(spread), rng.Range(.28, .68), rng.Range(.16, .34)); }
    }

    /// <summary>A wing beat pushes blood already in the air away from the player.</summary>
    public void BlowAway(Player p, bool start)
    {
        for (int i = 0; i < Count; i++)
        {
            if (Kind[i] is not (0 or 3 or 4)) continue;
            double dx = X[i] - p.X, dy = Y[i] - p.Y, dz = Z[i] - p.Z, h = M.Hypot(dx, dz);
            if (h > 8.5 || Math.Abs(dy) > 9) continue;
            double fall = Math.Max(.25, 1 - h / 8.5), nx = h > .15 ? dx / h : rng.Range(-1, 1), nz = h > .15 ? dz / h : rng.Range(-1, 1), push = (start ? 6.2 : 4.4) * fall;
            Vx[i] = (float)(Vx[i] + nx * push); Vy[i] = (float)(Vy[i] + rng.Range(.8, 2.6) * fall); Vz[i] = (float)(Vz[i] + nz * push);
        }
    }
    /// <summary>Ring of dust from a heavy landing.</summary>
    public void DustRing(double x, double y, double z, double intensity)
    {
        double power = M.Clamp(intensity, .35, 1.25), s = .75 + .55 * power, big = .85 + .25 * power; y += .16;
        int n = (int)M.Round(24 + 14 * power);
        for (int i = 0; i < n; i++)
        {
            double a = (double)i / n * Math.PI * 2 + rng.Range(-.09, .09), cx = Math.Cos(a), cz = Math.Sin(a), r = .52 + rng.Range(-.08, .12), v = rng.Range(3.3, 5.4) * s;
            Spawn(1, x + cx * r, y + rng.Range(0, .14), z + cz * r, cx * v, rng.Range(.55, 1.45) * s, cz * v, rng.Range(.62, 1.18), rng.Range(.28, .52) * big);
        }
        n = (int)M.Round(12 + 8 * power);
        for (int i = 0; i < n; i++)
        {
            double a = (double)i / n * Math.PI * 2 + rng.Range(-.16, .16), cx = Math.Cos(a), cz = Math.Sin(a), r = .28 + rng.Range(-.05, .08), v = rng.Range(1.6, 2.9) * s;
            Spawn(1, x + cx * r, y + rng.Range(.04, .22), z + cz * r, cx * v, rng.Range(.85, 1.75) * s, cz * v, rng.Range(.75, 1.3), rng.Range(.34, .6) * big);
        }
    }

    public void Update(double dt)
    {
        for (int i = 0; i < Count;)
        {
            if (Step(i, dt)) { i++; continue; }
            int l = --Count;
            if (i == l) continue;
            X[i] = X[l]; Y[i] = Y[l]; Z[i] = Z[l]; Vx[i] = Vx[l]; Vy[i] = Vy[l]; Vz[i] = Vz[l];
            Life[i] = Life[l]; MaxLife[i] = MaxLife[l]; Size[i] = Size[l]; Kind[i] = Kind[l];
        }
    }
    bool Step(int i, double dt)
    {
        Life[i] = (float)(Life[i] - dt);
        if (Life[i] <= 0) return false;
        int k = Kind[i];
        if (k is 0 or 4 or 2 or 5) Vy[i] = (float)(Vy[i] - (k == 0 ? 14.5 : k == 4 ? 18 : k == 5 ? 13.5 : 9) * dt);
        else
        {
            double damp = Math.Max(0, 1 - (k == 3 ? 4.2 : k == 6 ? 2.2 : k == 7 ? 2.6 : 2.5) * dt);
            Vx[i] = (float)(Vx[i] * damp); Vy[i] = (float)(k == 3 ? Vy[i] * damp - 1.2 * dt : Vy[i] * damp + (k == 6 ? 1.15 : k == 7 ? 3.4 : .4) * dt); Vz[i] = (float)(Vz[i] * damp);
        }
        double ox = X[i], oy = Y[i], oz = Z[i], nx = ox + Vx[i] * dt, ny = oy + Vy[i] * dt, nz = oz + Vz[i] * dt;
        bool keep = true;
        double floor = level.FloorAtForY(nx, nz, oy, .05);
        if (k == 0 || k == 4)
        {
            double h = M.Hypot(nx - ox, nz - oz);
            if (h > 1e-6 && level.CastGrid(ox, oz, nx - ox, nz - oz, h, out var wall, oy, (ny - oy) / h))
            {
                if (rng.Next() < (k == 4 ? .82 : .58)) bus.Emit("blood:wallsplat", new SplatEvent { X = ox + (nx - ox) * .98, Y = ny, Z = oz + (nz - oz) * .98, Nx = wall.Nx, Nz = wall.Nz, Size = Size[i] * (k == 4 ? 6.8 : 5.4) });
                keep = false;
            }
            else if (ny <= floor)
            {
                if ((!level.IsPitAt(nx, nz) || level.IsOnRoofAt(nx, nz, floor)) && rng.Next() < (k == 4 ? .85 : .52)) bus.Emit("blood:splat", new SplatEvent { X = nx, Y = floor, Z = nz, Size = Size[i] * rng.Range(k == 4 ? 5.2 : 3.4, k == 4 ? 9.2 : 7.4) });
                keep = false;
            }
            else if (ny >= level.CeilAtForY(nx, nz, oy)) keep = false;
        }
        else if (ny <= floor) keep = false;
        X[i] = (float)nx; Y[i] = (float)ny; Z[i] = (float)nz;
        return keep;
    }
}

public sealed class Gib { public int Id; public Part? Part; public string Type = ""; public double Size = 1, X, Y, Z, Vx, Vy, Vz, Rx, Ry, Rz, Wx, Wy, Wz, Radius, RestT, Trail, Age; public bool Rest, Armor;
    /// <summary>How hard it last hit something (for the sound).</summary>
    public double Knock;
    /// <summary>In acid: seconds spent melting (NaN = not in it). Bone = "skull", "ribcage" or "bone", floating on the surface.</summary>
    public double AcidT = double.NaN, AcidY, Phase, Spin; public string? Bone;
    /// <summary>In lava: seconds spent burning (NaN = not in it), and the height of the surface.</summary>
    public double LavaT = double.NaN, LavaY; }

/// <summary>Torn-off limbs and meat chunks (Part = null) that fly, bounce and come to rest.</summary>
public sealed class Gibs
{
    const int MaxGibs = 100;
    public readonly List<Gib> Bodies = new();
    int nextId = 1;
    readonly Level level; readonly Physics physics; readonly Particles particles; readonly Bus bus; readonly Rng rng;
    public Gibs(Level l, Physics p, Particles pt, Bus b, Rng r) { level = l; physics = p; particles = pt; bus = b; rng = r; }

    public void Spawn(Part? part, string type, double x, double y, double z, double vx, double vy, double vz, double radius, double size = 1, bool armor = false)
    {
        var g = new Gib { Id = nextId++, Part = part, Type = type, Size = size, X = x, Y = Math.Max(y, level.FloorAt(x, z) + radius), Z = z, Vx = vx, Vy = vy, Vz = vz, Radius = radius, Armor = armor };
        g.Rx = rng.Range(0, 6.28); g.Ry = rng.Range(0, 6.28); g.Rz = rng.Range(0, 6.28);
        g.Wx = rng.Range(-9, 9); g.Wy = rng.Range(-9, 9); g.Wz = rng.Range(-9, 9);
        rng.Next(); rng.Next(); // the original also draws two numbers for floating bones: keeps both games in step
        Add(g);
    }
    public void SpawnBone(string bone, string type, double x, double y, double z, double size, double radius)
    {
        var g = new Gib { Id = nextId++, Bone = bone, Type = type, Size = size, X = x, Y = y, Z = z, AcidY = y, Radius = radius, Rest = true };
        g.Rx = J(.25); g.Ry = rng.Range(0, 6.28); g.Rz = J(.25); g.Phase = rng.Range(0, 6.28); g.Spin = J(.42);
        Add(g);
    }
    double J(double r) => rng.Range(-r, r);
    void Add(Gib g)
    {
        Bodies.Add(g);
        if (Bodies.Count > MaxGibs)
        {
            int k = Bodies.FindIndex(b => b.Rest && b.Bone == null); if (k < 0) k = Math.Max(0, Bodies.FindIndex(b => b.Rest));
            var old = Bodies[k]; Bodies.RemoveAt(k);
            bus.Emit("gib:remove", old);
        }
        bus.Emit("gib:spawn", g);
    }

    /// <summary>Online: a piece the host tore off. The numbers of a guest's own pieces start far higher, so the two never mix.</summary>
    public void Put(Gib g) { nextId = Math.Max(nextId, 1 << 20); Add(g); }
    public void Take(Gib g) { Bodies.Remove(g); bus.Emit("gib:remove", g); }

    public void Update(double dt)
    {
        for (int i = Bodies.Count - 1; i >= 0; i--) { var g = Bodies[i]; if (g.Bone != null) Bob(g, dt); else if (!Melt(g, dt) && !Burn(g, dt) && !g.Rest) Step(g, dt); }
    }
    /// <summary>A piece that lands in lava catches fire and sinks. True while that is going on.</summary>
    bool Burn(Gib g, double dt)
    {
        if (double.IsNaN(g.LavaT))
        {
            double y = g.Y < 1.2 || g.Rest ? level.LavaSurfaceAt(g.X, g.Z) : double.NaN;
            if (double.IsNaN(y) || g.Y - g.Radius > y + .05) return false;
            g.LavaT = 0; g.LavaY = y; particles.Sparks(g.X, y + .2, g.Z, 0, 1, 0, 14); bus.Emit("lava:burn", new V3(g.X, y, g.Z));
        }
        double surf = g.LavaY; g.LavaT += dt; g.Rest = true; g.Vx = g.Vy = g.Vz = 0; g.Y = surf + g.Radius - g.LavaT * .45; g.Trail -= dt;
        if (g.Trail <= 0) { g.Trail = .08; particles.Sparks(g.X, surf + .15, g.Z, 0, 1, 0, 2); particles.Dust(g.X, surf + .3, g.Z, 0, 1.5, 0, 1); }
        if (g.Y < surf - g.Radius - .2) Take(g);
        return true;
    }
    static void Bob(Gib g, double dt)
    {
        g.Age += dt; double t = g.Age, p = g.Phase;
        g.Y = g.AcidY + Math.Sin(t * 2.1 + p) * .045 + Math.Cos(t * 1.3 + p * 1.7) * .02;
        g.Ry += g.Spin * dt; g.Rx = Math.Sin(t * 1.45 + p) * .16; g.Rz = Math.Cos(t * 1.15 + p * .85) * .16;
    }
    /// <summary>A torn-off piece that lands in acid sizzles away and leaves a bone. True while that is going on.</summary>
    bool Melt(Gib g, double dt)
    {
        if (g.Armor) return false;
        if (double.IsNaN(g.AcidT))
        {
            if (!level.IsPitAt(g.X, g.Z) || level.AcidPoolAt(g.X, g.Z) is not { } pool || g.Y - g.Radius > pool.Y + .08) return false;
            g.AcidT = 0; g.AcidY = pool.Y; g.Rest = true; g.Vx = g.Vy = g.Vz = g.Trail = 0;
            particles.Acid(g.X, g.AcidY + .12, g.Z, 1.5, 10, 2.4, 1.1);
            particles.AcidMist(g.X, g.AcidY + .16, g.Z, 1, 4, .9, .6);
            bus.Emit("acid:sizzle", new V3(g.X, g.AcidY, g.Z));
        }
        double y = g.AcidY; g.AcidT += dt; g.Trail -= dt;
        g.Y = y + g.Radius * .35 * (1 - Math.Min(1, g.AcidT / .75)) + Math.Sin(g.AcidT * 13 + g.Id) * .02;
        if (g.Trail <= 0) { g.Trail = .11; particles.Acid(g.X, y + .1, g.Z, 1.1, 2, 1.5, .7); particles.AcidMist(g.X, y + .16, g.Z, .9, 2, .7, .45); }
        if (g.AcidT < .75) return true;
        string bone = g.Part == Bloodkeep.Part.Head ? "skull" : g.Part == Bloodkeep.Part.Torso ? "ribcage" : "bone";
        Take(g);
        particles.AcidMist(g.X, y + .16, g.Z, 1.2, 5, .95, .65);
        SpawnBone(bone, g.Type, g.X, y + .02, g.Z, g.Size, bone == "ribcage" ? .22 : bone == "skull" ? .16 : .14);
        return true;
    }
    void Step(Gib g, double dt)
    {
        g.Age += dt; g.Vy -= 20.4 * dt;
        g.Rx += g.Wx * dt; g.Ry += g.Wy * dt; g.Rz += g.Wz * dt;
        double ox = g.X, oz = g.Z, nx = ox + g.Vx * dt, nz = oz + g.Vz * dt, ny = g.Y + g.Vy * dt, move = M.Hypot(nx - ox, nz - oz);
        if (move > 1e-6)
        {
            double reach = move + g.Radius, t = double.PositiveInfinity, wnx = 0, wnz = 0;
            if (level.CastGrid(ox, oz, nx - ox, nz - oz, reach, out var h, g.Y, (ny - g.Y) / move)) { t = h.T; wnx = h.Nx; wnz = h.Nz; }
            if (physics.Raycast(ox, g.Y, oz, (nx - ox) / move, 0, (nz - oz) / move, reach, out var r) && r.Kind == Surface.Wall && r.T < t) { t = r.T; wnx = r.Nx; wnz = r.Nz; }
            if (t < reach)
            {
                double vn = g.Vx * wnx + g.Vz * wnz; g.Knock = Math.Abs(vn);
                g.Vx -= 1.45 * vn * wnx; g.Vz -= 1.45 * vn * wnz;
                g.Wx *= .6; g.Wy *= .6; g.Wz *= .6;
                nx = ox + wnx * .02; nz = oz + wnz * .02;
                if (g.Armor)
                {
                    if (Math.Abs(vn) > 2) { bus.Emit("armor:impact", g); particles.Sparks(ox, ny, oz, wnx * .7, .4, wnz * .7, 6); }
                }
                else if (Math.Abs(vn) > 2.5) bus.Emit("gib:impact", g);
                if (!g.Armor && Math.Abs(vn) > 2.2)
                {
                    bus.Emit("blood:wallsplat", new SplatEvent { X = ox - wnx * .01, Y = ny, Z = oz, Nx = wnx, Nz = wnz, Size = rng.Range(.9, 1.55) * g.Size });
                    particles.Blood(ox, ny, oz, wnx * .6, .3, wnz * .6, 5, 2.4, 1.4);
                }
            }
        }
        double ceil = level.CeilAtForY(nx, nz, g.Y);
        if (ny > ceil - g.Radius) { ny = ceil - g.Radius; g.Vy = -Math.Abs(g.Vy) * .3; }
        double floor = level.FloorAtForY(nx, nz, g.Y, .5);
        if (ny < floor + g.Radius)
        {
            ny = floor + g.Radius; g.Knock = -g.Vy;
            if (g.Armor)
            {
                if (g.Vy < -2) { bus.Emit("armor:impact", g); particles.Sparks(nx, ny + .04, nz, 0, 1, 0, 5); }
            }
            else if (g.Vy < -2.2)
            {
                bus.Emit("gib:impact", g);
                if (!level.IsPitAt(nx, nz) || level.IsOnRoofAt(nx, nz, floor)) bus.Emit("blood:splat", new SplatEvent { X = nx, Y = floor, Z = nz, Size = rng.Range(.85, 1.65) * g.Size });
                particles.Blood(nx, ny + .05, nz, 0, 1, 0, 6, 3, 1.8);
                particles.Mist(nx, ny + .08, nz, 0, .6, 0, 2, 1.4, 1.1);
            }
            double slide = g.Armor ? .7 : .62; g.Vy = -g.Vy * (g.Armor ? .38 : .32);
            if (Math.Abs(g.Vy) < 1) g.Vy = 0;
            g.Vx *= slide; g.Vz *= slide; g.Wx *= .65; g.Wy *= .65; g.Wz *= .65;
        }
        g.X = nx; g.Y = ny; g.Z = nz;
        double speed = M.Hypot(g.Vx, g.Vy, g.Vz);
        g.Trail -= dt;
        if (!g.Armor && speed > 1.8 && g.Trail <= 0 && g.Age < 2.8) { g.Trail = .035; particles.Blood(nx, ny, nz, 0, .3, 0, 2, 1.1, 1); }
        if (ny > floor + g.Radius + .01 || speed >= .5) { g.RestT = 0; return; }
        g.RestT += dt;
        if (g.RestT <= .4) return;
        g.Rest = true;
        g.Vx = g.Vy = g.Vz = 0;
        if (g.Part != null && g.Part != Bloodkeep.Part.Head) { g.Rx = (rng.Next() < .5 ? 1 : -1) * (Math.PI / 2); g.Rz = 0; g.Ry = rng.Range(0, 6.28); }
        g.Y = floor + g.Radius;
    }
}
