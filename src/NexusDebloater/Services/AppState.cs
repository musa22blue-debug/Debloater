using System;
using System.IO;

namespace NexusDebloater.Services;

/// <summary>Tiny key=value store for UI state, kept next to the geometry file.</summary>
public static class AppState
{
    private static string FilePath
    {
        get
        {
            var dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NexusDebloater");
            return Path.Combine(dir, "state.txt");
        }
    }

    public static string? Read(string key)
    {
        try
        {
            if (!File.Exists(FilePath)) return null;
            foreach (var line in File.ReadAllLines(FilePath))
            {
                var split = line.IndexOf('=');
                if (split <= 0) continue;
                if (line[..split] == key) return line[(split + 1)..];
            }
        }
        catch
        {
        }

        return null;
    }

    public static void Write(string key, string value)
    {
        try
        {
            var lines = File.Exists(FilePath) ? new System.Collections.Generic.List<string>(File.ReadAllLines(FilePath)) : new();
            lines.RemoveAll(l => l.StartsWith(key + "=", StringComparison.Ordinal));
            lines.Add($"{key}={value}");

            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.WriteAllLines(FilePath, lines);
        }
        catch
        {
        }
    }
}
