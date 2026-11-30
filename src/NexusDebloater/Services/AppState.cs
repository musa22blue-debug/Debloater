using System;
using System.Collections.Generic;
using System.IO;
using System.Threading;

namespace NexusDebloater.Services;

/// <summary>
/// Tiny key=value store for UI state, kept next to the geometry file.
/// Values are cached in memory and written by a debounced background flush, so
/// navigating or toggling a chart never blocks the UI on disk IO.
/// </summary>
public static class AppState
{
    private static readonly object Gate = new();
    private static readonly object IoGate = new();
    private static readonly TimeSpan FlushDelay = TimeSpan.FromMilliseconds(450);
    private static Dictionary<string, string>? _cache;
    private static Timer? _timer;
    private static bool _dirty;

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
        lock (Gate)
        {
            EnsureCache();
            return _cache!.TryGetValue(key, out var value) ? value : null;
        }
    }

    public static void Write(string key, string value)
    {
        lock (Gate)
        {
            EnsureCache();
            _cache![key] = value;
            _dirty = true;

            _timer ??= new Timer(_ => Flush(), null, Timeout.Infinite, Timeout.Infinite);
            _timer.Change(FlushDelay, Timeout.InfiniteTimeSpan);
        }
    }

    /// <summary>Writes the current cache now. Called when the app exits.</summary>
    public static void Flush()
    {
        // IoGate first: snapshot and write order must match, or a descheduled
        // older flush could write over the state a newer flush already saved.
        lock (IoGate)
        {
            List<string>? lines;

            lock (Gate)
            {
                if (!_dirty) return;

                lines = new List<string>(_cache!.Count);
                foreach (var pair in _cache) lines.Add($"{pair.Key}={pair.Value}");
                _dirty = false;
            }

            try
            {
                // UI reads only take Gate, which is already released here.
                Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
                File.WriteAllLines(FilePath, lines);
            }
            catch
            {
                lock (Gate)
                {
                    _dirty = true;
                }
            }
        }
    }

    private static void EnsureCache()
    {
        if (_cache is not null) return;

        _cache = new Dictionary<string, string>(StringComparer.Ordinal);
        try
        {
            if (!File.Exists(FilePath)) return;

            foreach (var line in File.ReadAllLines(FilePath))
            {
                var split = line.IndexOf('=');
                if (split <= 0) continue;
                _cache[line[..split]] = line[(split + 1)..];
            }
        }
        catch
        {
            // A damaged state file just means defaults; never block startup.
        }
    }
}
