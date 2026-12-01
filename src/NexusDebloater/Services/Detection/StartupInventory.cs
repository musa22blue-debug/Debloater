using System;
using System.Collections.Generic;
using System.IO;
using Microsoft.Win32;

namespace NexusDebloater.Services.Detection;

public sealed record StartupEntry(string Name, string Command, string Location, bool Enabled, bool TargetExists);

/// <summary>
/// Entries plus the read contract. <see cref="Available"/> is true when at least
/// one startup source was readable; <see cref="Complete"/> is true only when all
/// five sources were readable. A failed source is not the same as zero entries.
/// </summary>
public sealed record StartupInventoryResult(
    IReadOnlyList<StartupEntry> Entries,
    bool Available,
    bool Complete);

/// <summary>
/// Read-only startup inventory: the two Run keys, their StartupApproved state and
/// the two startup folders. No timing data is claimed, because Windows does not
/// expose per-entry boot cost without a boot trace.
/// </summary>
public static class StartupInventory
{
    private const string RunPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string ApprovedPath = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
    private const string RunWowPath = @"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";

    public static StartupInventoryResult Read()
    {
        var entries = new List<StartupEntry>();
        var attempted = 0;
        var readable = 0;

        attempted++;
        if (ReadRunKey(Registry.CurrentUser, RunPath, ApprovedPath, "HKCU\\Run", entries)) readable++;
        attempted++;
        if (ReadRunKey(Registry.LocalMachine, RunPath, ApprovedPath, "HKLM\\Run", entries)) readable++;
        attempted++;
        if (ReadRunKey(Registry.LocalMachine, RunWowPath, ApprovedPath, "HKLM\\Run (32-bit)", entries)) readable++;
        attempted++;
        if (ReadFolder(Environment.GetFolderPath(Environment.SpecialFolder.Startup), "Startup folder (user)", entries)) readable++;
        attempted++;
        if (ReadFolder(Environment.GetFolderPath(Environment.SpecialFolder.CommonStartup), "Startup folder (all users)", entries)) readable++;

        entries.Sort((a, b) =>
        {
            var byBroken = a.TargetExists.CompareTo(b.TargetExists);
            return byBroken != 0 ? byBroken : string.Compare(a.Name, b.Name, StringComparison.OrdinalIgnoreCase);
        });

        return new StartupInventoryResult(entries, readable > 0, readable == attempted);
    }

    private static bool ReadRunKey(RegistryKey root, string keyPath, string approvedPath,
        string label, List<StartupEntry> into)
    {
        try
        {
            using var key = root.OpenSubKey(keyPath);
            if (key is null) return true;

            foreach (var name in key.GetValueNames())
            {
                if (string.IsNullOrWhiteSpace(name)) continue;
                var command = key.GetValue(name)?.ToString() ?? string.Empty;
                into.Add(new StartupEntry(name, command, label, IsEnabled(root, approvedPath, name), TargetExists(command)));
            }

            return true;
        }
        catch
        {
            // A locked or malformed hive is an unavailable source, not an empty one.
            return false;
        }
    }

    private static bool IsEnabled(RegistryKey root, string approvedPath, string valueName)
    {
        try
        {
            using var approved = root.OpenSubKey(approvedPath);
            if (approved?.GetValue(valueName) is not byte[] { Length: > 0 } state) return true;

            // 2 and 6 are the documented "enabled" markers; 3 means disabled by the user.
            return state[0] is 2 or 6;
        }
        catch
        {
            return true;
        }
    }

    private static bool ReadFolder(string folder, string label, List<StartupEntry> into)
    {
        try
        {
            if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) return true;

            foreach (var file in Directory.EnumerateFiles(folder))
            {
                if (!file.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) &&
                    !file.EndsWith(".url", StringComparison.OrdinalIgnoreCase)) continue;

                into.Add(new StartupEntry(Path.GetFileNameWithoutExtension(file), file, label, true, true));
            }

            return true;
        }
        catch
        {
            return false;
        }
    }

    private static bool TargetExists(string command)
    {
        try
        {
            var path = command.Trim();
            if (path.Length == 0) return false;

            if (path[0] == '"')
            {
                var end = path.IndexOf('"', 1);
                if (end > 1) path = path[1..end];
            }
            else
            {
                var exe = path.IndexOf(".exe", StringComparison.OrdinalIgnoreCase);
                path = exe > 0 ? path[..(exe + 4)] : path.Split(' ')[0];
            }

            path = Environment.ExpandEnvironmentVariables(path);
            return File.Exists(path);
        }
        catch
        {
            return false;
        }
    }
}