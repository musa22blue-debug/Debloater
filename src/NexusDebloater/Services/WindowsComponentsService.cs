using System;
using System.Collections.Generic;
using System.Linq;
using System.Management;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace NexusDebloater.Services;

public sealed record OptionalFeatureInfo(string Name, string State)
{
    public string DisplayName => Name.Replace(" ", string.Empty) == Name ? SplitName(Name) : Name;

    private static string SplitName(string value)
    {
        // DISM feature names have no spaces (e.g. MicrosoftWindowsPowerShellV2).
        // Show the real name; grouping by a short label keeps the list readable.
        return value.StartsWith("MicrosoftWindows", StringComparison.OrdinalIgnoreCase)
            ? value["MicrosoftWindows".Length..]
            : value.StartsWith("Microsoft", StringComparison.OrdinalIgnoreCase)
                ? value["Microsoft".Length..]
                : value;
    }
}

public sealed record ProtectedComponentInfo(string Name, string State, string Note);

public sealed record ComponentsSnapshot(
    DateTime ScannedAt,
    IReadOnlyList<OptionalFeatureInfo> Features,
    IReadOnlyList<ProtectedComponentInfo> Protected,
    bool FeaturesAvailable,
    string? FeatureError,
    bool Elevated);

/// <summary>
/// Read-only view of Windows optional features (when Windows lets the current
/// session enumerate them) and the security services Nexus will never change.
/// </summary>
public static class WindowsComponentsService
{
    public static async Task<ComponentsSnapshot> ScanAsync(CancellationToken ct = default)
    {
        var featureTask = ReadFeaturesAsync(ct);
        var protectedTask = Task.Run(ReadProtected, ct);
        await Task.WhenAll(featureTask, protectedTask).ConfigureAwait(false);

        var (features, error) = featureTask.Result;
        return new ComponentsSnapshot(DateTime.Now, features, protectedTask.Result,
            error is null, error, SystemDetails.IsElevated());
    }

    private static async Task<(IReadOnlyList<OptionalFeatureInfo> Features, string? Error)> ReadFeaturesAsync(CancellationToken ct)
    {
        const string script =
            "$ErrorActionPreference='Stop'; " +
            "try { $f = Get-WindowsOptionalFeature -Online | Select-Object FeatureName, State; " +
            "if ($null -eq $f) { '[]' } else { ConvertTo-Json -InputObject @($f) -Compress } } " +
            "catch { Write-Error $_.Exception.Message; exit 1 }";

        var run = await CommandRunner.RunPowerShellAsync(script, 60000, ct).ConfigureAwait(false);
        if (run.TimedOut)
            return (Array.Empty<OptionalFeatureInfo>(), "Windows did not answer the optional-feature query in time.");
        if (run.ExitCode != 0 || string.IsNullOrWhiteSpace(run.Stdout))
        {
            var why = run.FirstError;
            if (why.Length > 260) why = why[..260] + "…";
            return (Array.Empty<OptionalFeatureInfo>(),
                "Windows optional features could not be listed from this session. " + why);
        }

        try
        {
            var list = new List<OptionalFeatureInfo>();
            using var doc = JsonDocument.Parse(run.Stdout.Trim());
            if (doc.RootElement.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in doc.RootElement.EnumerateArray()) AddFeature(item, list);
            }
            else if (doc.RootElement.ValueKind == JsonValueKind.Object)
            {
                AddFeature(doc.RootElement, list);
            }

            list.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase));
            return (list, null);
        }
        catch (Exception ex)
        {
            return (Array.Empty<OptionalFeatureInfo>(), "The optional-feature list could not be read: " + ex.Message);
        }
    }

    private static void AddFeature(JsonElement item, List<OptionalFeatureInfo> into)
    {
        if (!item.TryGetProperty("FeatureName", out var nameEl)) return;
        var name = nameEl.GetString();
        if (string.IsNullOrWhiteSpace(name)) return;
        var state = item.TryGetProperty("State", out var stateEl) ? stateEl.ToString() : string.Empty;
        into.Add(new OptionalFeatureInfo(name, NormaliseState(state)));
    }

    private static string NormaliseState(string state)
    {
        if (state.Contains("Enabled", StringComparison.OrdinalIgnoreCase)) return "Enabled";
        if (state.Contains("Disabled", StringComparison.OrdinalIgnoreCase)) return "Disabled";
        if (state.Contains("DisabledWithPayloadRemoved", StringComparison.OrdinalIgnoreCase)) return "Disabled";
        return string.IsNullOrWhiteSpace(state) ? "Unknown" : state;
    }

    private static IReadOnlyList<ProtectedComponentInfo> ReadProtected()
    {
        var services = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        try
        {
            using var searcher = new ManagementObjectSearcher(
                "SELECT Name, State FROM Win32_Service WHERE Name='WinDefend' OR Name='mpssvc' OR Name='wuauserv' OR Name='wscsvc' OR Name='SecurityHealthService'");
            using var results = searcher.Get();
            foreach (ManagementBaseObject item in results)
            {
                var name = item["Name"]?.ToString();
                var state = item["State"]?.ToString();
                if (!string.IsNullOrWhiteSpace(name)) services[name] = state ?? "Unknown";
            }
        }
        catch
        {
            // Missing service names stay "Unknown"; no guessed state.
        }

        var uac = "Unknown";
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System");
            if (key?.GetValue("EnableLUA") is int value) uac = value == 0 ? "Disabled" : "Enabled";
        }
        catch
        {
        }

        string StateOf(string service) => services.TryGetValue(service, out var state) ? state : "Unknown";

        return new[]
        {
            new ProtectedComponentInfo("Microsoft Defender Antivirus", "Service: " + StateOf("WinDefend"),
                "Real-time protection is managed in Windows Security. Nexus never disables it."),
            new ProtectedComponentInfo("Windows Firewall", "Service: " + StateOf("mpssvc"),
                "Network filtering is managed by Windows. Nexus never changes firewall rules."),
            new ProtectedComponentInfo("Windows Update", "Service: " + StateOf("wuauserv"),
                "Update policy stays with Windows. Nexus never disables updates."),
            new ProtectedComponentInfo("Security Center", "Service: " + StateOf("wscsvc") + " / " + StateOf("SecurityHealthService"),
                "Security health reporting belongs to Windows. Nexus only reads it."),
            new ProtectedComponentInfo("User Account Control", uac,
                "UAC elevation prompts stay on. Nexus never turns them off.")
        };
    }
}
