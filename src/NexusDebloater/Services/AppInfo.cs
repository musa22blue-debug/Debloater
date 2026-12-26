using System;
using System.IO;
using System.Reflection;
using System.Text.RegularExpressions;

namespace NexusDebloater.Services;

/// <summary>What the revision stamp proves about the running bits.</summary>
public enum BuildState
{
    Clean,
    Dirty,
    Local
}

/// <summary>
/// One owner for the running build's identity, so the title bar, the splash,
/// Settings and the updater cannot disagree about which version is loaded.
/// The version stays semantic; the update stamp identifies the exact source
/// revision when the version itself has not changed.
/// </summary>
public static class AppInfo
{
    private static readonly string? RevisionValue = ReadRevision();

    public static Version Version =>
        typeof(AppInfo).Assembly.GetName().Version ?? new Version(0, 0, 0);

    public static string VersionText => Version.ToString(3);

    /// <summary>Short source revision embedded at build time.</summary>
    public static string UpdateStamp => "Update: " + (RevisionValue ?? "local");

    public static string Display => "v" + VersionText;

    /// <summary>The complete identity shown where there is room for it.</summary>
    public static string FullDisplay => Display + " (" + UpdateStamp + ")";

    /// <summary>Revision without the label, for compact chips.</summary>
    public static string StampValue => RevisionValue ?? "local";

    /// <summary>Version and stamp on one line: "v1.0.0 · 26a1151-dirty".</summary>
    public static string ShortDisplay => Display + " · " + StampValue;

    /// <summary>True when the build includes source edits that are not committed.</summary>
    public static bool IsDirty => RevisionValue?.EndsWith("-dirty", StringComparison.Ordinal) == true;

    /// <summary>True when the build had no Git metadata at build time.</summary>
    public static bool IsLocal => RevisionValue is null;

    public static BuildState State => IsLocal ? BuildState.Local : IsDirty ? BuildState.Dirty : BuildState.Clean;

    public static string BuildKind => IsLocal
        ? "Local build"
        : IsDirty
            ? "Git build with local edits"
            : "Git build";

    /// <summary>Plain-language explanation of what the stamp proves.</summary>
    public static string BuildNote => IsLocal
        ? "This copy had no Git metadata when it was built, so it cannot be matched to a commit."
        : IsDirty
            ? "This build includes source changes that are not committed yet, so it may differ from the published build."
            : "This build matches a committed source revision.";

    /// <summary>The running executable, used to tell a fresh build from a stale copy.</summary>
    public static string ExecutablePath
    {
        get
        {
            try
            {
                var process = Environment.ProcessPath;
                if (!string.IsNullOrWhiteSpace(process) &&
                    !string.Equals(Path.GetFileNameWithoutExtension(process), "dotnet", StringComparison.OrdinalIgnoreCase))
                    return process;

                var location = typeof(AppInfo).Assembly.Location;
                if (!string.IsNullOrWhiteSpace(location)) return location;
                return process ?? "unknown";
            }
            catch
            {
                return "unknown";
            }
        }
    }

    /// <summary>
    /// Write time of the managed assembly: the fastest stale-build check. The
    /// apphost can be older than the rebuilt DLL, so the DLL wins when present;
    /// single-file publishes fall back to the process image.
    /// </summary>
    public static DateTime? BuildTime
    {
        get
        {
            try
            {
                var assembly = typeof(AppInfo).Assembly.Location;
                if (!string.IsNullOrWhiteSpace(assembly) && File.Exists(assembly))
                    return File.GetLastWriteTime(assembly);

                var path = ExecutablePath;
                if (!string.IsNullOrWhiteSpace(path) && File.Exists(path)) return File.GetLastWriteTime(path);
            }
            catch
            {
            }

            return null;
        }
    }

    public static string BuildTimeText => BuildTime?.ToString("dd MMM yyyy HH:mm:ss") ?? "unknown";

    /// <summary>Time-only clock shown beside the stamp so two rebuilds are distinguishable.</summary>
    public static string BuildClock => BuildTime?.ToString("HH:mm:ss") ?? "--:--:--";

    /// <summary>Plain-language age, the direct answer to "is this the updated build?".</summary>
    public static string BuildAgeText
    {
        get
        {
            var time = BuildTime;
            if (time is null) return "build time unknown";

            var age = DateTime.Now - time.Value;
            if (age < TimeSpan.Zero || age.TotalSeconds < 90) return "built just now";
            if (age.TotalMinutes < 60) return $"built {(int)age.TotalMinutes} min ago";
            if (age.TotalHours < 24) return $"built {(int)age.TotalHours} h ago";
            return $"built {(int)age.TotalDays} days ago";
        }
    }

    /// <summary>Changes on every compile, including dirty rebuilds of the same stamp.</summary>
    public static string BuildToken => VersionText + "+" + StampValue + "@" + (BuildTime?.Ticks.ToString() ?? "0");

    public static string DataFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NexusDebloater");

    /// <summary>Copyable identity used by the build dialog and diagnostics.</summary>
    public static string BuildReport => string.Join(Environment.NewLine, new[]
    {
        "Nexus Tweaking Utility",
        "Version: " + Display,
        "Update: " + StampValue,
        "Build: " + BuildKind,
        "Built: " + BuildTimeText,
        "Executable: " + ExecutablePath,
        "Data folder: " + DataFolder
    });

    private static string? ReadRevision()
    {
        var assembly = typeof(AppInfo).Assembly;

        // The explicit stamp wins so a normal build can carry a -dirty suffix
        // even when the SDK's informational version only knows the commit.
        foreach (var metadata in assembly.GetCustomAttributes<AssemblyMetadataAttribute>())
        {
            if (!string.Equals(metadata.Key, "NexusBuildStamp", StringComparison.Ordinal)) continue;
            var stamp = ExtractStamp(metadata.Value);
            if (stamp is not null) return stamp;
        }

        var informational = assembly
            .GetCustomAttribute<AssemblyInformationalVersionAttribute>()?
            .InformationalVersion;
        return ExtractStamp(informational);
    }

    private static string? ExtractStamp(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;

        var text = value.Trim();
        var plus = text.IndexOf('+');
        if (plus >= 0) text = text[(plus + 1)..];

        var match = Regex.Match(text, "^([0-9a-fA-F]{4,40})(-dirty)?");
        if (!match.Success) return null;

        var stamp = match.Groups[1].Value.ToLowerInvariant();
        if (stamp.Length > 7) stamp = stamp[..7];
        if (match.Groups[2].Success) stamp += "-dirty";
        return stamp;
    }
}
