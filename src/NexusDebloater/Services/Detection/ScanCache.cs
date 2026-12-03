using System;
using System.IO;
using System.Text.Json;
using NexusDebloater.Models;

namespace NexusDebloater.Services.Detection;

/// <summary>
/// A tiny on-disk copy of the last successful profile. It is only used to paint
/// the dashboard immediately at startup; the live scan always replaces it. The UI
/// labels cached values by their real scan time instead of presenting them as new.
/// </summary>
public static class ScanCache
{
    private const int FormatVersion = 1;
    private static readonly object Gate = new();
    private static int _generation;

    /// <summary>
    /// Monotonic token used to stop a scan that started before a cache clear from
    /// writing its stale profile back after the user has cleared it.
    /// </summary>
    public static int Generation
    {
        get
        {
            lock (Gate) return _generation;
        }
    }

    private static string FilePath
    {
        get
        {
            var dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NexusDebloater");
            return Path.Combine(dir, "last-scan.json");
        }
    }

    public static SystemSpecs? Load()
    {
        lock (Gate)
        {
            try
            {
                if (!File.Exists(FilePath)) return null;

                var envelope = JsonSerializer.Deserialize<CacheEnvelope>(File.ReadAllText(FilePath));
                if (envelope is null || envelope.Version != FormatVersion || envelope.Specs is null) return null;

                var specs = envelope.Specs;
                if (specs.ScannedAt == default) return null;
                if (!string.Equals(specs.ComputerName, Environment.MachineName, StringComparison.OrdinalIgnoreCase))
                    return null;
                if (DateTime.Now - specs.ScannedAt > TimeSpan.FromDays(7)) return null;

                return specs;
            }
            catch
            {
                return null;
            }
        }
    }

    public static void Save(SystemSpecs specs, int generation)
    {
        lock (Gate)
        {
            if (generation != _generation) return;

            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
                var envelope = new CacheEnvelope(FormatVersion, specs);
                File.WriteAllText(FilePath, JsonSerializer.Serialize(envelope));
            }
            catch
            {
                // The cache is an optimization; failing to write it is harmless.
            }
        }
    }

    /// <summary>Removes the warm-start profile without touching any other settings.</summary>
    public static void Clear()
    {
        lock (Gate)
        {
            _generation++;

            try
            {
                if (File.Exists(FilePath)) File.Delete(FilePath);
            }
            catch
            {
                // A cache that cannot be removed is harmless; the next scan replaces it.
            }
        }
    }

    public sealed record CacheEnvelope(int Version, SystemSpecs? Specs);
}
