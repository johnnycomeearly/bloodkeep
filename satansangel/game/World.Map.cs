using System;
namespace Bloodkeep;

/// <summary>What the map knows: the cells you have been near, and the gates and keys you have had a clear look at.</summary>
public sealed partial class World
{
    public byte[] Explored = Array.Empty<byte>(); public int ExploredCount; double seenT;

    void MarkExplored()
    {
        var l = Level; int cx = M.Fl(Player.X / Level.Cell), cz = M.Fl(Player.Z / Level.Cell); const int r = 4;
        if (Explored.Length == 0) Explored = new byte[l.Size * l.Size];
        for (int z = cz - r; z <= cz + r; z++) for (int x = cx - r; x <= cx + r; x++)
        {
            if (!l.InBounds(x, z) || (x - cx) * (x - cx) + (z - cz) * (z - cz) > r * r + 1 || Explored[l.Idx(x, z)] == 1) continue;
            Explored[l.Idx(x, z)] = 1; ExploredCount++;
        }
    }
    void MarkSeen(double dt)
    {
        seenT -= dt; if (seenT > 0) return;
        seenT = .2;
        foreach (var s in Level.Stages)
        {
            if (s == null) continue; var g = s.Gate; var k = s.Key;
            // the middle of the doorway, a little in front of it on your side
            if (!g.Seen) g.Seen = Look(g.X, g.Y + 1.5, g.Z + .6) || Look(g.X, g.Y + 1.5, g.Z - .6);
            if (s.Index != 3 && !s.KeyTaken && !s.KeySeen) s.KeySeen = Look(k.X, k.Y + .6, k.Z);
        }
    }
    bool Look(double x, double y, double z)
    {
        foreach (var s in Seats)
        {
            var p = s.P; if (!p.Alive) continue; double d = M.Hypot(x - p.X, z - p.Z);
            if (d < 3 || d < 40 && Math.Abs(y - p.Y) < 30 && Physics.HasLOS(p.X, p.EyeY, p.Z, x, y, z)) return true;
        }
        return false;
    }
}
