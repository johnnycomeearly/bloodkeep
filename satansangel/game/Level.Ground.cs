using System;
namespace Bloodkeep;

public sealed partial class Level
{
    /// <summary>What your boots are standing on, for the sound of the steps: stone, wood, gravel, cloud...</summary>
    public string FootSurface(double x, double z, double feetY)
    {
        bool Near(double top) => top <= feetY + .35 && top >= feetY - .45; double best = double.NegativeInfinity; string? on = null;
        void Try(double top, string theme) { if (Near(top) && top > best) { best = top; on = theme; } }
        foreach (var c in Catwalks) Try(CatwalkTop(c, x, z, .16), c.Theme);
        foreach (var o in Obstacles) if (x >= o.X0 - .1 && x <= o.X1 + .1 && z >= o.Z0 - .1 && z <= o.Z1 + .1) Try(o.MaxY, o.Kind is "crate" or "rack" ? "wood" : o.Kind == "barrel" ? "metal" : o.Theme);
        foreach (var t in Temples) Try(TempleTop(t, x, z), "gold");
        int cx = C(x), cz = C(z); double house = HouseRoofAt(x, z); if (Near(house) && house > best) Try(house, "wood");
        else if (InBounds(cx, cz)) { int i = Idx(cx, cz); string th = (Grid[i] == 1 ? MassTheme[i] : Theme[i]) ?? "stone"; Try(RoofTop[i], th == "courtyard" ? "stone" : th); }
        var r = RegionAt(x, z);
        if (on == null)
        {
            if (BloodPoolAt(x, z) is { } pool && feetY <= pool.Y + .5) return "blood";
            if (r != null && r.Id == "drawbridge" && Near(FloorAt(x, z))) return "wood";
            if (r is { Carpet: > 0 } && Near(r.Floor) && Math.Abs(x - (r.X + r.W * .5) * Cell) <= r.Carpet * .5 && z >= (r.Z + .5) * Cell && z <= (r.Z + r.H - .5) * Cell) return "carpet";
            on = InBounds(cx, cz) ? Theme[Idx(cx, cz)] : "stone";
        }
        return on switch { "wood" or "cloud" or "gold" or "forest" or "crypt" when !(r?.Level == 5 && on is ("forest" or "crypt")) => on, "metal" or "iron" => "metal", "hell" or "rock" => "hell", _ when r?.Level == 5 => "hell", "courtyard" => "gravel", "blood" => "bloodStone", _ => "stone" };
    }
}
