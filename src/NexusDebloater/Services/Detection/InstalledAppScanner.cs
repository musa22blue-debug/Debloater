using System.Diagnostics;
using System.Text.RegularExpressions;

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

    public static HashSet<string> ScanInstalledIds()
    {
        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var name in GetAppxPackageNames()) ids.Add(name);
        foreach (var id in GetWingetIds()) ids.Add(id);

        return ids;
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

            var stdout = process.StandardOutput.ReadToEndAsync();

            if (!process.WaitForExit(timeoutMs))
            {
                try { process.Kill(entireProcessTree: true); } catch { }
                return lines;
            }

            var text = stdout.GetAwaiter().GetResult();
            foreach (var line in text.Split('\n'))
                lines.Add(line.TrimEnd('\r'));
        }
        catch
        {
            lines.Clear();
        }

        return lines;
    }
}
