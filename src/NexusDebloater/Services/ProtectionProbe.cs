using System;
using System.Collections.Generic;
using System.Linq;
using System.Management;
using System.Threading.Tasks;

namespace NexusDebloater.Services;

/// <summary>Read-only summary of the antivirus products Windows Security Center reports.</summary>
public sealed record ProtectionSnapshot(
    bool Checked,
    bool? Enabled,
    bool? UpToDate,
    IReadOnlyList<string> Products,
    string Summary,
    string Detail)
{
    public static readonly ProtectionSnapshot Unknown = new(
        false, null, null, Array.Empty<string>(), "Security not checked",
        "Windows Security Center has not been queried yet.");

    public string BadgeColorKey => !Checked || Enabled is null
        ? "Text.Muted"
        : Enabled == false
            ? "Danger.Brush"
            : UpToDate == false
                ? "Warning.Brush"
                : "Success.Brush";
}

public static class ProtectionProbe
{
    public static Task<ProtectionSnapshot> CheckAsync() => Task.Run(Check);

    private static ProtectionSnapshot Check()
    {
        try
        {
            using var searcher = new ManagementObjectSearcher(@"root\SecurityCenter2",
                "SELECT displayName, productState FROM AntiVirusProduct");
            using var results = searcher.Get();

            var products = new List<(string Name, uint State)>();
            foreach (ManagementBaseObject item in results)
            {
                var name = item["displayName"]?.ToString()?.Trim();
                if (string.IsNullOrWhiteSpace(name)) continue;
                var raw = item["productState"];
                uint state = 0;
                if (raw is not null && uint.TryParse(raw.ToString(), out var parsed)) state = parsed;
                products.Add((name, state));
            }

            if (products.Count == 0)
            {
                return new ProtectionSnapshot(true, null, null, Array.Empty<string>(),
                    "No antivirus registered",
                    "Windows Security Center reports no antivirus product. Nexus does not change security settings.");
            }

            var enabled = products.Any(product => (product.State & 0x1000) != 0);
            var upToDate = products.Where(product => (product.State & 0x1000) != 0)
                .All(product => (product.State & 0x10) != 0);
            var names = products.Select(product => product.Name).Distinct().ToList();
            var summary = !enabled
                ? "Security protection is off"
                : upToDate
                    ? string.Join(" + ", names.Take(2)) + " active"
                    : "Security definitions may be out of date";
            var detail = !enabled
                ? "Windows Security Center reports that no registered antivirus product is enabled. Open Windows Security to review it."
                : upToDate
                    ? "Read from Windows Security Center. Real-time protection is reported as enabled and up to date."
                    : "A registered antivirus product is enabled, but Windows Security Center does not report its definitions as up to date.";

            return new ProtectionSnapshot(true, enabled, upToDate, names, summary, detail);
        }
        catch (Exception ex)
        {
            return new ProtectionSnapshot(false, null, null, Array.Empty<string>(),
                "Security status unavailable",
                "Windows Security Center could not be read: " + ex.Message);
        }
    }
}
