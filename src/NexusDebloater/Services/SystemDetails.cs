using System;
using System.Collections.Generic;
using System.Security.Principal;

namespace NexusDebloater.Services;

public sealed record SystemDetailRow(string Label, string Value, string? Note = null);

public static class SystemDetails
{
    public static bool IsElevated()
    {
        try
        {
            using var identity = WindowsIdentity.GetCurrent();
            var principal = new WindowsPrincipal(identity);
            return principal.IsInRole(WindowsBuiltInRole.Administrator);
        }
        catch
        {
            return false;
        }
    }

    public static string UptimeText()
    {
        try
        {
            var uptime = TimeSpan.FromMilliseconds(Environment.TickCount64);
            return uptime.TotalDays >= 1
                ? $"{(int)uptime.TotalDays} d {uptime.Hours} h {uptime.Minutes} min"
                : $"{uptime.Hours} h {uptime.Minutes} min";
        }
        catch
        {
            return "n/a";
        }
    }

    public static string BootTimeText()
    {
        try
        {
            var boot = DateTime.Now - TimeSpan.FromMilliseconds(Environment.TickCount64);
            return boot.ToString("dd MMM yyyy · HH:mm");
        }
        catch
        {
            return "n/a";
        }
    }

    public static IReadOnlyList<SystemDetailRow> EnvironmentRows()
    {
        return new[]
        {
            new SystemDetailRow("Machine", Environment.MachineName, "NetBIOS computer name"),
            new SystemDetailRow("User", Environment.UserName, IsElevated() ? "Session is elevated" : "Standard, not elevated"),
            new SystemDetailRow("Domain / workgroup", Environment.UserDomainName, "Account domain as reported by Windows"),
            new SystemDetailRow("Windows", Environment.OSVersion.VersionString, "Version reported by the running OS"),
            new SystemDetailRow("Process architecture", Environment.Is64BitProcess ? "64-bit" : "32-bit", Environment.Is64BitOperatingSystem ? "64-bit Windows" : "32-bit Windows"),
            new SystemDetailRow("System folder", Environment.SystemDirectory, "Read from the Windows environment"),
            new SystemDetailRow("Runtime", $".NET {Environment.Version}", "Runtime hosting Nexus"),
            new SystemDetailRow("Boot time", BootTimeText(), "Uptime " + UptimeText()),
            new SystemDetailRow("Nexus data", AppInfo.DataFolder, "Local state, logs, cache and backups"),
            new SystemDetailRow("Nexus build", AppInfo.FullDisplay, $"Built {AppInfo.BuildTimeText} · {AppInfo.BuildKind}")
        };
    }
}
