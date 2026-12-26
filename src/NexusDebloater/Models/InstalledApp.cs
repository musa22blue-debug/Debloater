using System;

namespace NexusDebloater.Models;

public enum AppSource
{
    Desktop = 0,
    Store = 1,
    System = 2
}

public enum AppRisk
{
    Safe = 0,
    Caution = 1,
    Protected = 2
}

/// <summary>
/// One installed application as discovered from the Windows uninstall registry
/// or from the current user's Appx package set. Nothing here is guessed: a
/// missing value stays empty, and an app without a verified uninstall method is
/// shown but not offered for removal.
/// </summary>
public sealed class InstalledApp
{
    public string Id { get; init; } = string.Empty;
    public string Name { get; init; } = string.Empty;
    public string Publisher { get; init; } = string.Empty;
    public string Version { get; init; } = string.Empty;
    public string InstallLocation { get; init; } = string.Empty;
    public string UninstallString { get; init; } = string.Empty;
    public string InstallDate { get; init; } = string.Empty;
    public string RegistryHive { get; init; } = string.Empty;
    public string RegistryPath { get; init; } = string.Empty;
    public string PackageFullName { get; init; } = string.Empty;
    public AppSource Source { get; init; }
    public AppRisk Risk { get; init; } = AppRisk.Caution;
    public bool IsRemovable { get; init; }
    public bool IsSystemComponent { get; init; }
    public long? SizeBytes { get; init; }
    public string RiskReason { get; init; } = string.Empty;
    public string Category { get; init; } = "Application";

    public string SourceLabel => Source switch
    {
        AppSource.Store => "Microsoft Store package",
        AppSource.System => "Windows component",
        _ => "Desktop application"
    };

    public string RiskLabel => Risk switch
    {
        AppRisk.Safe => "SAFE",
        AppRisk.Protected => "PROTECTED",
        _ => "CAUTION"
    };

    public string RiskDetail => Risk switch
    {
        AppRisk.Safe => "Supported uninstaller, limited impact",
        AppRisk.Protected => "Important runtime or Windows component - never removed by Nexus",
        _ => "Optional app - removing it may affect related features"
    };

    public string RemovalLabel => !IsRemovable
        ? "No supported removal available"
        : Source == AppSource.Store
            ? "Remove-AppxPackage (current user)"
            : UninstallString.Contains("msiexec", StringComparison.OrdinalIgnoreCase)
                ? "Windows Installer (msiexec)"
                : "Application's registered uninstaller";

    public string Subtitle
    {
        get
        {
            var publisher = string.IsNullOrWhiteSpace(Publisher) ? "Publisher not recorded" : Publisher;
            var version = string.IsNullOrWhiteSpace(Version) ? "Version not recorded" : "v" + Version;
            return $"{publisher}  ·  {version}";
        }
    }

    public string SizeText => SizeBytes is > 0
        ? FormatBytes(SizeBytes.Value)
        : "Size not recorded";

    public string InstalledText => string.IsNullOrWhiteSpace(InstallDate)
        ? "Install date not recorded"
        : "Installed " + InstallDate;

    public string LocationText => string.IsNullOrWhiteSpace(InstallLocation)
        ? "Install location not recorded"
        : InstallLocation;

    public string SearchText =>
        $"{Name} {Publisher} {Version} {SourceLabel} {Category} {PackageFullName}".ToLowerInvariant();

    private static string FormatBytes(long bytes)
    {
        const double mb = 1024d * 1024d;
        return bytes >= 1024d * mb ? $"{bytes / 1024d / mb:F2} GB" : $"{bytes / mb:F0} MB";
    }
}

/// <summary>The result of one inventory scan, including honest source failures.</summary>
public sealed record AppInventory(
    System.Collections.Generic.IReadOnlyList<InstalledApp> Apps,
    DateTime ScannedAt,
    string? RegistryError,
    string? PackageError)
{
    public int RemovableCount
    {
        get
        {
            var count = 0;
            foreach (var app in Apps)
                if (app.IsRemovable) count++;
            return count;
        }
    }

    public bool Available => RegistryError is null || PackageError is null;
}
