using System;

namespace NexusDebloater.Services;

/// <summary>
/// One owner for the running build's identity, so the title bar, the splash,
/// Settings and the updater cannot disagree about which version is loaded.
/// </summary>
public static class AppInfo
{
    public static Version Version =>
        typeof(AppInfo).Assembly.GetName().Version ?? new Version(0, 0, 0);

    public static string VersionText => Version.ToString(3);

    public static string Display => "v" + VersionText;
}
