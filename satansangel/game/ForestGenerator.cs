using System;
using System.Collections.Generic;
using System.Linq;
namespace Bloodkeep;

/// <summary>What only the demon forest has: giant trunks, tree branches to walk on, and long walkways high up in the trees.</summary>
public sealed partial class CastleGenerator
{
    static Kind Wood(int c, int d, params string[] names) => new() { Theme = "forest", C0 = 30, C1 = 36, T0 = c, T1 = d, Names = names };
    static readonly Dictionary<string, Kind> ForestKinds = new()
    {
        ["glade"] = Wood(2, 4, "Moonlit Glade", "Pale Glade", "Fallen Glade"),
        ["grove"] = Wood(6, 9, "Elder Grove", "Black Grove", "Rotwood Grove"),
        ["hollow"] = Wood(3, 5, "Wolf Hollow", "Bone Hollow", "Howling Hollow"),
        ["ridge"] = Wood(3, 5, "Canopy Ridge", "Raven Ridge", "Highroot Ridge"),
        ["thicket"] = Wood(4, 7, "Owl Thicket", "Thorn Thicket", "Gloam Thicket"),
    };
    static readonly (string, double)[][] ForestTiers =
    {
        new[] { ("wolf", 6.0), ("owl", 2), ("sasquatch", .4) },
        new[] { ("wolf", 4.0), ("owl", 3), ("sasquatch", 1.4) },
        new[] { ("wolf", 3.0), ("owl", 3), ("sasquatch", 2) },
    };

    void ForestStart()
    {
        g.StartId = "forest_start";
        Add(new Region { Id = "forest_start", X = 33, Z = 70, W = 10, H = 8, Ceil = 34, Theme = "forest", Name = "Forest Edge" });
        Add(new Region { Id = "forest_trail", X = 36, Z = 62, W = 4, H = 8, Ceil = 34, Theme = "forest", Corridor = true });
    }

    /// <summary>Trees at the ends of a walkway.</summary>
    void WalkwayTrunks(Room room, CatwalkSpec spine, bool alongZ, bool north)
    {
        var r = room.R;
        if (alongZ)
        {
            foreach (int ex in new[] { r.X + 1, r.X + r.W - 4 }) if (ex >= r.X + 1 && ex + 3 <= r.X + r.W - 1) room.Trunks.Add((ex, M.Fl(spine.Cz0) - 1, 3));
            return;
        }
        int tz = north ? (int)Math.Ceiling(spine.Cz1) : M.Fl(spine.Cz0) - 3;
        room.Trunks.Add(((int)spine.Cx0 + 1, tz, 3));
        if (spine.Cx1 - spine.Cx0 > 12) room.Trunks.Add(((int)spine.Cx1 - 4, tz, 3));
    }

    /// <summary>Huge branches that grow off the walkway sideways and can be walked on.</summary>
    void Branches(Room room, CatwalkSpec spine, List<CatwalkSpec> parts, bool alongZ, Func<double, double, double, double, double, double, int, double, CatwalkSpec> make)
    {
        var r = room.R; const double bw = 1.4;
        bool south = spine.Cz0 - r.Z < r.Z + r.H - spine.Cz1;
        int want = rng.Next() < .5 ? 3 : 2;
        double x0 = spine.Cx0 + (alongZ ? 3.5 : 2), x1 = spine.Cx1 - (alongZ ? 3.5 : 2); var placed = new List<double>();
        for (int tries = 0; tries < 12 && placed.Count < want; tries++)
        {
            if (x1 - x0 < bw + 1) break;
            double bx = M.Round((x0 + rng.Next() * (x1 - x0 - bw)) * 2) / 2;
            if (placed.Any(q => Math.Abs(q - bx) < bw + 4)) continue;
            double avail = Math.Floor((south ? r.Z + r.H - 2 - spine.Cz1 : spine.Cz0 - (r.Z + 2)) * 2) / 2, len = Math.Min(avail, M.Round(rng.Range(5, 8) * 2) / 2);
            if (len < 3.5) break;
            double z0 = south ? spine.Cz1 : spine.Cz0 - len, z1 = south ? spine.Cz1 + len : spine.Cz0;
            if (z0 < r.Z + 2 || z1 > r.Z + r.H - 2) continue;
            if (parts.Any(c => c != spine && bx < c.Cx1 + 1 && bx + bw > c.Cx0 - 1 && z0 < c.Cz1 && z1 > c.Cz0)) continue; // clear of the ramps
            placed.Add(bx);
            var b = make(bx, z0, bx + bw, z1, spine.Y0, spine.Y0, 0, 1.1); b.Railings = b.Pillars = false; b.Branch = true; parts.Add(b);
            // a trunk at the tip, so the branch looks like it grows out of a tree
            int tip = south ? (int)Math.Ceiling(z1) : M.Fl(z0) - 2;
            if (tip >= r.Z + 1 && tip + 2 <= r.Z + r.H - 1) room.Trunks.Add(((int)M.Round(bx), tip, 2));
        }
    }

    /// <summary>One or two long walkways high up, hung between two giant trunks: no ramps, no posts.</summary>
    void Canopy(Room room)
    {
        var r = room.R;
        if (room.Role == "key" || r.W < 13 || r.H < 13) return;
        int want = rng.Next() < .4 ? 2 : 1;
        for (int tries = 0; tries < 120 && room.Canopy.Count < want; tries++)
        {
            double H = M.Round(rng.Range(11, 15) * 10) / 10; const double wid = 2.2; int s = tries < 60 ? 3 : 2;
            bool alongX = rng.Next() < .5; int len = Math.Min((alongX ? r.W : r.H) - 10, rng.Int(8, 16));
            if (len < 7) continue;
            double x0, z0, x1, z1; (int X, int Z) a, b;
            if (alongX)
            {
                x0 = rng.Int(r.X + 4, r.X + r.W - 4 - len); z0 = rng.Int(r.Z + 4, r.Z + r.H - 7); x1 = x0 + len; z1 = z0 + wid;
                a = ((int)x0 - s, (int)M.Round(z0 + wid / 2 - s / 2.0)); b = ((int)x1, a.Z);
            }
            else
            {
                z0 = rng.Int(r.Z + 4, r.Z + r.H - 4 - len); x0 = rng.Int(r.X + 4, r.X + r.W - 7); z1 = z0 + len; x1 = x0 + wid;
                a = ((int)M.Round(x0 + wid / 2 - s / 2.0), (int)z0 - s); b = (a.X, (int)z1);
            }
            bool Fits((int X, int Z) t)
            {
                if (t.X < r.X + 1 || t.Z < r.Z + 1 || t.X + s > r.X + r.W - 1 || t.Z + s > r.Z + r.H - 1 || NearDoor(room, t.X, t.Z, s, s)) return false;
                for (int cz = t.Z; cz < t.Z + s; cz++) for (int cx = t.X; cx < t.X + s; cx++) if (walkMask[cz * SIZE + cx] != 0) return false;
                return true;
            }
            if (!Fits(a) || !Fits(b)) continue;
            var cw = new CatwalkSpec { Id = "cw_" + cwId++, Theme = "wood", Cx0 = x0, Cz0 = z0, Cx1 = x1, Cz1 = z1, Y0 = H, Y1 = H, Thickness = .5, Pillars = false, Canopy = true };
            g.Catwalks.Add(cw); MarkWalk(cw, 1);
            foreach (var t in new[] { a, b }) { room.Trunks.Add((t.X, t.Z, s)); MarkWalk(new CatwalkSpec { Cx0 = t.X, Cz0 = t.Z, Cx1 = t.X + s, Cz1 = t.Z + s }, 0); }
            room.Canopy.Add(new Walk { Spine = cw, H = H, AlongX = alongX });
            int n = Math.Max(2, (int)M.Round(len / 5.0));
            for (int k = 0; k < n; k++)
            {
                double t = (k + .5) / n, lx = alongX ? x0 + t * (x1 - x0) : x0 + .15, lz = alongX ? z0 + .15 : z0 + t * (z1 - z0);
                g.Lanterns.Add(new V3(lx * Level.Cell, H + 2.6, lz * Level.Cell));
            }
        }
    }

    void Trunks(Room room)
    {
        var r = room.R;
        void Block(int x, int z, int s) { for (int cz = z; cz < z + s; cz++) for (int cx = x; cx < x + s; cx++) { g.Pillars.Add((cx, cz)); blocked.Add(cz * SIZE + cx); } }
        foreach (var (x, z, s) in room.Trunks) Block(x, z, s);
        int want = rng.Int(room.Kd.T0, room.Kd.T1);
        if (room.Role == "exit") want = Math.Max(2, want - 1);
        for (int tries = 0; tries < 60 && want > 0; tries++)
        {
            int s = rng.Next() < .22 ? 3 : 2, x = rng.Int(r.X + 3, r.X + r.W - 3 - s), z = rng.Int(r.Z + 3, r.Z + r.H - 3 - s);
            if (x < r.X + 3 || z < r.Z + 3 || NearDoor(room, x, z, s, s)) continue;
            bool bad = false;
            for (int cz = z - 1; cz < z + s + 1; cz++) for (int cx = x - 1; cx < x + s + 1; cx++) bad |= blocked.Contains(cz * SIZE + cx) || walkMask[cz * SIZE + cx] != 0;
            if (bad || room.Role == "exit" && z < r.Z + 6) continue;
            Block(x, z, s); want--;
        }
    }
}
