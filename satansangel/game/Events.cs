using System;
using System.Collections.Generic;
namespace Bloodkeep;

/// <summary>The message board between the game rules and the pictures / sounds, as in the browser game.</summary>
public sealed class Bus
{
    readonly Dictionary<string, List<Action<object?>>> map = new();
    public Action<string, object?>? Tap;
    public void On(string name, Action<object?> fn)
    {
        if (!map.TryGetValue(name, out var l)) map[name] = l = new();
        l.Add(fn);
    }
    public void Emit(string name, object? data = null)
    {
        Tap?.Invoke(name, data);
        if (map.TryGetValue(name, out var l)) foreach (var fn in l) fn(data);
    }
}
