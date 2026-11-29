using System;
using System.Collections.Generic;
using System.Linq;
using NexusDebloater.Services.Catalog;
using NexusDebloater.Services.Detection;

namespace NexusDebloater.Services.Planning;

public sealed record DebloatCandidate(string Name, string AppId, string Recommendation, bool SelectedByDefault, string Description);

public sealed record DebloatPlan(IReadOnlyList<DebloatCandidate> Matches, int CatalogueSize, string? Error);

/// <summary>
/// Joins the bundled Win11Debloat catalogue with what is actually installed, and
/// nothing else: this produces a plan to review and export, it never removes.
/// </summary>
public static class DebloatPlanner
{
    public static DebloatPlan Build()
    {
        var root = AppCatalogue.TryFindVendorRoot();
        if (root is null)
            return new DebloatPlan(Array.Empty<DebloatCandidate>(), 0, "Catalogue not found next to the app.");

        try
        {
            var catalogue = AppCatalogue.Load(root);
            var installed = InstalledAppScanner.ScanInstalledIds();

            var matches = new List<DebloatCandidate>();
            foreach (var app in catalogue)
            {
                var hit = app.AppIds.FirstOrDefault(id => installed.Contains(id));
                if (hit is null) continue;

                matches.Add(new DebloatCandidate(
                    app.FriendlyName, hit, app.Recommendation, app.SelectedByDefault, app.Description));
            }

            matches.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase));
            return new DebloatPlan(matches, catalogue.Count, null);
        }
        catch (Exception ex)
        {
            return new DebloatPlan(Array.Empty<DebloatCandidate>(), 0, ex.Message);
        }
    }
}
