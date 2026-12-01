using System.Collections.Frozen;
using System.Diagnostics;
using System.IO;
using System.Text.RegularExpressions;
using System.Threading;

namespace NexusDebloater.Services.Detection;

/// <summary>
/// Read-only installed-app enumeration via powershell (Appx) + winget.
/// Both sources are best-effort and guarded; neither can crash the host.
/// A child process that hangs is killed at the timeout so a scan can never
/// wedge forever.
/// </summary>
public static class InstalledAppScanner
{
    private const int ProcessTimeoutMs = 15000;
    private static readonly object Gate = new();
    private static readonly TimeSpan CacheLifetime = TimeSpan.FromSeconds(30);
    private static FrozenSet<string>? _cached;
    private static DateTime _cachedAt;

    /// <summary>
    /// Returns a shared inventory for a short window. The dashboard scan and the
    /// Debloat planner ask for the same data seconds apart; without this they each
    /// launch PowerShell and winget for the same answer.
    /// </summary>
    public static IReadOnlySet<string> ScanInstalledIds()
    {
        lock (Gate)
        {
            var now = DateTime.UtcNow;
            if (_cached is not null && now - _cachedAt < CacheLifetime)
                return _cached;

            // Drop an expired inventory before the probes start. If both probes
            // fail, the old set is no longer safe to reuse and is released now
            // instead of idling for the rest of the session.
            _cached = null;

            var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var name in GetAppxPackageNames()) ids.Add(name);
            foreach (var id in GetWingetIds()) ids.Add(id);

            // Never cache an empty result: both probes may have failed, and a
            // 30-second empty cache would hide every installed app.
            if (ids.Count > 0)
            {
                _cached = ids.ToFrozenSet(StringComparer.OrdinalIgnoreCase);
                _cachedAt = now;
                return _cached;
            }

            return ids;
        }
    }

    /// <summary>
    /// Releases the shared inventory when no scan is running. Never wait for a
    /// PowerShell/winget child process on the UI thread during shutdown.
    /// </summary>
    public static void ClearCache()
    {
        if (!Monitor.TryEnter(Gate)) return;

        try
        {
            _cached = null;
            _cachedAt = default;
        }
        finally
        {
            Monitor.Exit(Gate);
        }
    }

    private static List<string> GetAppxPackageNames()
    {
        var lines = Run(
            "powershell.exe",
            "-NoProfile -ExecutionPolicy Bypass -Command \"Get-AppxPackage | Select-Object -ExpandProperty Name\"",
            ProcessTimeoutMs);

        var names = new List<string>(lines.Count);
        foreach (var line in lines)
            if (!string.IsNullOrWhiteSpace(line)) names.Add(line.Trim());

        return names;
    }

    private static List<string> GetWingetIds()
    {
        var ids = new List<string>();
        var lines = Run("winget.exe", "list --accept-source-agreements --disable-interactivity", ProcessTimeoutMs);
        if (lines.Count == 0) return ids;

        // Skip the header + separator rule, then read the "Id" column.
        var dataStart = -1;
        for (var i = 0; i < lines.Count; i++)
        {
            if (Regex.IsMatch(lines[i], @"^-{3,}"))
            {
                dataStart = i + 1;
                break;
            }
        }
        if (dataStart < 0) return ids;

        for (var i = dataStart; i < lines.Count; i++)
        {
            if (string.IsNullOrWhiteSpace(lines[i])) continue;
            var fields = Regex.Split(lines[i].Trim(), @"\s{2,}");
            if (fields.Length >= 2 && !string.IsNullOrWhiteSpace(fields[1])) ids.Add(fields[1].Trim());
        }

        return ids;
    }

    /// <summary>
    /// Runs a child process and returns its stdout lines. Kills the process tree on
    /// timeout and returns nothing rather than a partial result.
    /// </summary>
    private static List<string> Run(string fileName, string arguments, int timeoutMs)
    {
        var lines = new List<string>();

        try
        {
            var psi = new ProcessStartInfo(fileName, arguments)
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };

            using var process = Process.Start(psi);
            if (process is null) return lines;

            // Keep a background inventory scan from competing with the foreground
            // browser/game. The result is identical; only scheduling priority drops.
            try { process.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }

            var stdout = process.StandardOutput.ReadToEndAsync();

            if (!process.WaitForExit(timeoutMs))
            {
                try { process.Kill(entireProcessTree: true); } catch { }
                return lines;
            }

            var text = stdout.GetAwaiter().GetResult();
            using var reader = new StringReader(text);
            while (reader.ReadLine() is { } line)
                lines.Add(line);
        }
        catch
        {
            lines.Clear();
        }

        return lines;
    }
}
