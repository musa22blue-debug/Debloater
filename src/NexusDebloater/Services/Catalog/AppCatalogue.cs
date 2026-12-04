using System.IO;
using System.Text.Json;
using NexusDebloater.Models;

namespace NexusDebloater.Services.Catalog;

/// <summary>
/// Reads the vendored Win11Debloat Apps.json + en-US language pack and merges them
/// into RemovableApp objects. Pure data load - no system mutation.
/// </summary>
public static class AppCatalogue
{
    /// <summary>
    /// Walks up from the executable looking for vendor/Win11Debloat/Config/Apps.json,
    /// so the catalogue resolves both from bin\Debug and from a repo checkout.
    /// </summary>
    public static string? TryFindVendorRoot()
    {
        try
        {
            DirectoryInfo? dir = new DirectoryInfo(AppContext.BaseDirectory);
            for (var depth = 0; depth < 8 && dir is not null; depth++)
            {
                var candidate = Path.Combine(dir.FullName, "vendor", "Win11Debloat");
                if (File.Exists(Path.Combine(candidate, "Config", "Apps.json"))) return candidate;
                dir = dir.Parent;
            }
        }
        catch { }

        return null;
    }

    public static List<RemovableApp> Load(string vendorRoot)
    {
        var appsPath = Path.Combine(vendorRoot, "Config", "Apps.json");
        var langPath = Path.Combine(vendorRoot, "Config", "Languages", "en-US", "Apps.json");

        if (!File.Exists(appsPath)) return new List<RemovableApp>();

        using var appsDoc = JsonDocument.Parse(File.ReadAllText(appsPath));
        using var langDoc = File.Exists(langPath) ? JsonDocument.Parse(File.ReadAllText(langPath)) : null;

        var result = new List<RemovableApp>();
        if (!appsDoc.RootElement.TryGetProperty("Apps", out var appsArr)) return result;

        foreach (var entry in appsArr.EnumerateArray())
        {
            var ids = ReadIds(entry);
            if (ids.Count == 0) continue;

            var primary = ids[0];
            string friendly = primary, description = "";
            if (langDoc is not null && langDoc.RootElement.TryGetProperty(primary, out var langEntry))
            {
                if (langEntry.TryGetProperty("FriendlyName", out var fn)) friendly = fn.GetString() ?? primary;
                if (langEntry.TryGetProperty("Description", out var ds)) description = ds.GetString() ?? "";
            }

            var selectedByDefault = entry.TryGetProperty("SelectedByDefault", out var sd) && sd.GetBoolean();

            result.Add(new RemovableApp
            {
                AppIds = ids.ToArray(),
                FriendlyName = friendly,
                Description = description,
                Recommendation = entry.TryGetProperty("Recommendation", out var rec) ? rec.GetString() ?? "optional" : "optional",
                RemovalMethod = entry.TryGetProperty("RemovalMethod", out var rm) ? rm.GetString() ?? "Appx" : "Appx",
                SelectedByDefault = selectedByDefault,
                IsChecked = selectedByDefault
            });
        }
        return result;
    }

    /// <summary>
    /// Counts catalogue entries without materialising a RemovableApp for each one.
    /// Used for the navigation badge, where only the total is needed.
    /// </summary>
    public static int Count(string vendorRoot)
    {
        var appsPath = Path.Combine(vendorRoot, "Config", "Apps.json");
        if (!File.Exists(appsPath)) return 0;

        using var appsDoc = JsonDocument.Parse(File.ReadAllText(appsPath));
        if (!appsDoc.RootElement.TryGetProperty("Apps", out var appsArr)) return 0;

        var count = 0;
        foreach (var entry in appsArr.EnumerateArray())
            if (ReadIds(entry).Count > 0) count++;
        return count;
    }

    private static List<string> ReadIds(JsonElement entry)
    {
        var ids = new List<string>();
        if (!entry.TryGetProperty("AppId", out var idEl)) return ids;

        if (idEl.ValueKind == JsonValueKind.Array)
        {
            foreach (var id in idEl.EnumerateArray())
                if (id.ValueKind == JsonValueKind.String) ids.Add(id.GetString()!);
        }
        else if (idEl.ValueKind == JsonValueKind.String)
        {
            ids.Add(idEl.GetString()!);
        }

        return ids;
    }
}
