using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace NexusDebloater.Services;

public sealed class CleanupCategoryResult
{
    public string Key { get; init; } = string.Empty;
    public string Title { get; init; } = string.Empty;
    public string Description { get; init; } = string.Empty;
    public string Location { get; init; } = string.Empty;
    public string? Note { get; init; }
    public long Bytes { get; init; }
    public int Files { get; init; }
    public bool SelectedByDefault { get; init; }
    public bool IsRecycleBin { get; init; }
    public bool IsSelected { get; set; }

    public string SizeText => CleanupService.FormatBytes(Bytes);
    public string CountText => IsRecycleBin
        ? $"{Files:N0} item{(Files == 1 ? string.Empty : "s")}"
        : $"{Files:N0} file{(Files == 1 ? string.Empty : "s")}";
}

public sealed record CleanupScan(DateTime ScannedAt, IReadOnlyList<CleanupCategoryResult> Categories, string? Error);

public sealed record CleanupProgress(string Title, string Phase, int FilesDone, int FilesTotal, bool Indeterminate);

public sealed class CleanupReport
{
    public bool Succeeded { get; init; }
    public DateTime CompletedAt { get; init; } = DateTime.Now;
    public TimeSpan Duration { get; init; }
    public long BytesReclaimed { get; init; }
    public int FilesProcessed { get; init; }
    public int FilesDeleted { get; init; }
    public int FilesSkipped { get; init; }
    public int ErrorCount { get; init; }
    public string Summary { get; init; } = string.Empty;
    public string Detail { get; init; } = string.Empty;

    public string ReclaimedText => CleanupService.FormatBytes(BytesReclaimed);
    public string DurationText => Duration.TotalSeconds < 1
        ? $"{Duration.TotalMilliseconds:F0} ms"
        : $"{Duration.TotalSeconds:F1} s";
}

/// <summary>
/// Real temporary-file scanning and deletion. Only four well-understood
/// locations are touched: the current user's temp folder, the Windows temp
/// folder, Explorer thumbnail/icon caches and (with its own explicit opt-in)
/// the Recycle Bin. Downloads, documents, browser data and Windows component
/// stores are never included.
/// </summary>
public static class CleanupService
{
    private static readonly SemaphoreSlim ScanGate = new(1, 1);
    private static readonly object CacheGate = new();
    private static CleanupScan? _cached;

    public static CleanupScan? Cached
    {
        get
        {
            lock (CacheGate) return _cached;
        }
    }

    public static void Invalidate()
    {
        lock (CacheGate) _cached = null;
    }

    public static async Task<CleanupScan> ScanAsync(bool force = false, IProgress<string>? progress = null,
        CancellationToken ct = default)
    {
        if (!force)
        {
            lock (CacheGate)
            {
                if (_cached is not null) return _cached;
            }
        }

        await ScanGate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (!force)
            {
                lock (CacheGate)
                {
                    if (_cached is not null) return _cached;
                }
            }

            var scan = await Task.Run(() => ScanCore(progress, ct), ct).ConfigureAwait(false);
            lock (CacheGate) _cached = scan;
            return scan;
        }
        finally
        {
            ScanGate.Release();
        }
    }

    private static CleanupScan ScanCore(IProgress<string>? progress, CancellationToken ct)
    {
        var items = new List<CleanupCategoryResult>();

        try
        {
            var userTemp = Path.GetTempPath();
            progress?.Report("Reading current user temporary files…");
            var user = MeasureFolder(userTemp, null, ct);
            items.Add(new CleanupCategoryResult
            {
                Key = "user-temp",
                Title = "Current user temporary files",
                Description = "Files in your own Temp folder. Open files are skipped safely.",
                Location = userTemp,
                Bytes = user.Bytes,
                Files = user.Files,
                SelectedByDefault = true,
                Note = user.Error
            });

            ct.ThrowIfCancellationRequested();
            var windowsTemp = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "Temp");
            progress?.Report("Reading Windows temporary files…");
            var windows = MeasureFolder(windowsTemp, null, ct);
            items.Add(new CleanupCategoryResult
            {
                Key = "windows-temp",
                Title = "Windows temporary files",
                Description = "System Temp folder. Files that need administrator rights are skipped.",
                Location = windowsTemp,
                Bytes = windows.Bytes,
                Files = windows.Files,
                Note = windows.Error
            });

            ct.ThrowIfCancellationRequested();
            var explorer = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Microsoft", "Windows", "Explorer");
            progress?.Report("Reading Explorer thumbnail and icon caches…");
            var thumb = MeasureThumbCaches(explorer, ct);
            items.Add(new CleanupCategoryResult
            {
                Key = "thumbnail-cache",
                Title = "Thumbnail and icon caches",
                Description = "Explorer thumbnail and icon cache files. Windows rebuilds them as needed.",
                Location = explorer,
                Bytes = thumb.Bytes,
                Files = thumb.Files,
                Note = thumb.Error
            });

            ct.ThrowIfCancellationRequested();
            progress?.Report("Checking the Recycle Bin…");
            var bin = QueryRecycleBin();
            items.Add(new CleanupCategoryResult
            {
                Key = "recycle-bin",
                Title = "Recycle Bin",
                Description = "Permanently empty the Recycle Bin through the Windows Shell.",
                Location = "Recycle Bin",
                Bytes = bin.Bytes,
                Files = (int)Math.Min(int.MaxValue, bin.Items),
                IsRecycleBin = true,
                Note = bin.Error ?? "Items emptied from the Recycle Bin cannot be restored."
            });

            return new CleanupScan(DateTime.Now, items, null);
        }
        catch (OperationCanceledException)
        {
            return new CleanupScan(DateTime.Now, items, "Scan cancelled.");
        }
        catch (Exception ex)
        {
            return new CleanupScan(DateTime.Now, items, "Cleanup scan failed: " + ex.Message);
        }
    }

    private static (long Bytes, int Files, string? Error) MeasureFolder(string folder, string? pattern,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder))
            return (0, 0, "Folder not found on this PC.");

        long bytes = 0;
        var files = 0;
        var denied = 0;

        try
        {
            var options = new EnumerationOptions
            {
                IgnoreInaccessible = true,
                RecurseSubdirectories = true,
                AttributesToSkip = FileAttributes.ReparsePoint | FileAttributes.System,
                ReturnSpecialDirectories = false
            };

            IEnumerable<string> paths = pattern is null
                ? Directory.EnumerateFiles(folder, "*", options)
                : Directory.EnumerateFiles(folder, pattern, new EnumerationOptions
                {
                    IgnoreInaccessible = true,
                    RecurseSubdirectories = false,
                    AttributesToSkip = FileAttributes.ReparsePoint,
                    ReturnSpecialDirectories = false
                });

            foreach (var path in paths)
            {
                ct.ThrowIfCancellationRequested();
                try
                {
                    var info = new FileInfo(path);
                    bytes += info.Length;
                    files++;
                }
                catch
                {
                    denied++;
                }
            }
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch
        {
            denied++;
        }

        return (bytes, files, denied > 0 ? "Some files could not be read and were skipped." : null);
    }

    private static (long Bytes, int Files, string? Error) MeasureThumbCaches(string folder, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder))
            return (0, 0, "Explorer cache folder not found.");

        long bytes = 0;
        var files = 0;
        try
        {
            foreach (var pattern in new[] { "thumbcache_*.db", "iconcache_*.db" })
            {
                foreach (var path in Directory.EnumerateFiles(folder, pattern, SearchOption.TopDirectoryOnly))
                {
                    ct.ThrowIfCancellationRequested();
                    try
                    {
                        var info = new FileInfo(path);
                        bytes += info.Length;
                        files++;
                    }
                    catch
                    {
                        // A locked cache file is not counted.
                    }
                }
            }
        }
        catch
        {
            return (bytes, files, "Some cache files could not be read.");
        }

        return (bytes, files, files > 0 ? "Locked cache files are skipped during cleanup." : null);
    }

    // --------------------------------------------------------------------- clean --

    public static async Task<CleanupReport> CleanAsync(IReadOnlyList<CleanupCategoryResult> selected,
        IProgress<CleanupProgress>? progress = null, CancellationToken ct = default)
    {
        var categories = selected.Where(item => item.IsSelected).ToList();
        if (categories.Count == 0)
            return new CleanupReport
            {
                Succeeded = false,
                Summary = "Nothing was selected.",
                Detail = "Choose at least one cleanup category before starting."
            };

        var stopwatch = Stopwatch.StartNew();
        long bytes = 0;
        var processed = 0;
        var deleted = 0;
        var skipped = 0;
        var errors = 0;
        var firstError = string.Empty;
        var summaries = new List<string>();

        try
        {
            foreach (var category in categories)
            {
                ct.ThrowIfCancellationRequested();

                if (category.IsRecycleBin)
                {
                    progress?.Report(new CleanupProgress(category.Title, "Emptying through the Windows Shell…", 0, 0, true));
                    var bin = await Task.Run(() => EmptyRecycleBin(category.Files), ct).ConfigureAwait(false);
                    processed += (int)Math.Min(int.MaxValue, category.Files);
                    deleted += (int)Math.Min(int.MaxValue, Math.Max(0, category.Files - bin.RemainingItems));
                    bytes += Math.Max(0, category.Bytes - bin.RemainingBytes);
                    if (bin.Error is not null)
                    {
                        errors++;
                        if (firstError.Length == 0) firstError = bin.Error;
                        summaries.Add($"Recycle Bin: {bin.Error}");
                    }
                    else
                    {
                        summaries.Add($"Recycle Bin: emptied ({FormatBytes(Math.Max(0, category.Bytes - bin.RemainingBytes))})");
                    }

                    continue;
                }

                var folder = category.Location;
                var isThumbs = category.Key == "thumbnail-cache";
                progress?.Report(new CleanupProgress(category.Title, "Deleting files…", 0, category.Files, false));

                var (catDeleted, catSkipped, catBytes, catError) = await Task.Run(() =>
                    DeleteFolderFiles(folder, isThumbs ? "thumbcache_*.db" : "*", isThumbs, category.Files,
                        category.Title, progress, ct), ct).ConfigureAwait(false);

                if (isThumbs)
                {
                    // iconcache_*.db belongs to the same safe Explorer cache set.
                    var second = await Task.Run(() =>
                        DeleteFolderFiles(folder, "iconcache_*.db", true, 0, category.Title, progress, ct), ct)
                        .ConfigureAwait(false);
                    catDeleted += second.Deleted;
                    catSkipped += second.Skipped;
                    catBytes += second.Bytes;
                    catError ??= second.Error;
                }

                processed += catDeleted + catSkipped;
                deleted += catDeleted;
                skipped += catSkipped;
                bytes += catBytes;
                if (catError is not null)
                {
                    errors++;
                    if (firstError.Length == 0) firstError = catError;
                }

                summaries.Add($"{category.Title}: {catDeleted:N0} removed, {catSkipped:N0} skipped");
            }

            stopwatch.Stop();
            Invalidate();

            var ok = errors == 0 || deleted > 0;
            var summary = errors == 0
                ? $"Reclaimed {FormatBytes(bytes)} across {deleted:N0} file{(deleted == 1 ? string.Empty : "s")}."
                : deleted > 0
                    ? $"Reclaimed {FormatBytes(bytes)}. {skipped:N0} item{(skipped == 1 ? string.Empty : "s")} were skipped and {errors} reported an error."
                    : "No files could be removed.";

            return new CleanupReport
            {
                Succeeded = ok,
                Duration = stopwatch.Elapsed,
                BytesReclaimed = bytes,
                FilesProcessed = processed,
                FilesDeleted = deleted,
                FilesSkipped = skipped,
                ErrorCount = errors,
                Summary = summary,
                Detail = BuildDetail(summaries, firstError)
            };
        }
        catch (OperationCanceledException)
        {
            stopwatch.Stop();
            Invalidate();
            return new CleanupReport
            {
                Succeeded = false,
                Duration = stopwatch.Elapsed,
                BytesReclaimed = bytes,
                FilesProcessed = processed,
                FilesDeleted = deleted,
                FilesSkipped = skipped,
                ErrorCount = errors + 1,
                Summary = "Cleanup was cancelled.",
                Detail = $"Stopped after reclaiming {FormatBytes(bytes)}. Some selected files were not processed."
            };
        }
        catch (Exception ex)
        {
            stopwatch.Stop();
            Invalidate();
            return new CleanupReport
            {
                Succeeded = false,
                Duration = stopwatch.Elapsed,
                BytesReclaimed = bytes,
                FilesProcessed = processed,
                FilesDeleted = deleted,
                FilesSkipped = skipped,
                ErrorCount = errors + 1,
                Summary = "Cleanup stopped with an error.",
                Detail = ex.Message
            };
        }
    }

    private static (int Deleted, int Skipped, long Bytes, string? Error) DeleteFolderFiles(string folder, string pattern,
        bool topOnly, int expectedTotal, string title, IProgress<CleanupProgress>? progress, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder))
            return (0, 0, 0, "Folder not found.");

        var root = Path.GetFullPath(folder);
        if (!root.EndsWith(Path.DirectorySeparatorChar)) root += Path.DirectorySeparatorChar;

        var deleted = 0;
        var skipped = 0;
        long bytes = 0;
        string? firstError = null;
        var total = Math.Max(expectedTotal, 0);
        var done = 0;
        var lastReport = 0L;

        try
        {
            var options = new EnumerationOptions
            {
                IgnoreInaccessible = true,
                RecurseSubdirectories = !topOnly,
                AttributesToSkip = FileAttributes.ReparsePoint | FileAttributes.System,
                ReturnSpecialDirectories = false
            };

            foreach (var path in Directory.EnumerateFiles(folder, pattern, options))
            {
                ct.ThrowIfCancellationRequested();
                done++;

                var full = Path.GetFullPath(path);
                if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase))
                {
                    skipped++;
                    continue;
                }

                long length = 0;
                try { length = new FileInfo(full).Length; } catch { }

                try
                {
                    File.Delete(full);
                    deleted++;
                    bytes += length;
                }
                catch (Exception ex)
                {
                    skipped++;
                    if (firstError is null) firstError = $"{Path.GetFileName(full)}: {ex.Message}";
                }

                if (progress is not null && Environment.TickCount64 - lastReport > 90)
                {
                    lastReport = Environment.TickCount64;
                    progress.Report(new CleanupProgress(title, "Deleting files…", done, Math.Max(total, done), false));
                }
            }
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            firstError ??= ex.Message;
        }

        progress?.Report(new CleanupProgress(title, "Finished", done, Math.Max(total, done), false));
        return (deleted, skipped, bytes, firstError);
    }

    // ------------------------------------------------------------------ helpers --

    public static string FormatBytes(long bytes)
    {
        if (bytes <= 0) return "0 B";
        if (bytes < 1024) return $"{bytes} B";
        if (bytes < 1024 * 1024) return $"{bytes / 1024d:F1} KB";
        if (bytes < 1024L * 1024 * 1024) return $"{bytes / 1024d / 1024d:F1} MB";
        return $"{bytes / 1024d / 1024d / 1024d:F2} GB";
    }

    private static string BuildDetail(List<string> summaries, string firstError)
    {
        if (summaries.Count == 0) return string.Empty;
        var detail = string.Join(Environment.NewLine, summaries);
        if (firstError.Length > 0) detail += Environment.NewLine + "First error: " + firstError;
        return detail;
    }

    // ------------------------------------------------------------- recycle bin --

    [StructLayout(LayoutKind.Sequential)]
    private struct QueryRbInfo
    {
        public uint cbSize;
        public long i64Size;
        public long i64NumItems;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SHQueryRecycleBin(string? pszRootPath, ref QueryRbInfo info);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SHEmptyRecycleBin(IntPtr hwnd, string? pszRootPath, uint flags);

    private static (long Bytes, long Items, string? Error) QueryRecycleBin()
    {
        if (!OperatingSystem.IsWindows()) return (0, 0, "Recycle Bin is only available on Windows.");

        try
        {
            return RunOnSta(() =>
            {
                var info = new QueryRbInfo { cbSize = (uint)Marshal.SizeOf<QueryRbInfo>() };
                var hr = SHQueryRecycleBin(null, ref info);
                if (hr != 0) return (0L, 0L, (string?)"Windows could not read the Recycle Bin size.");
                return (info.i64Size, info.i64NumItems, (string?)null);
            });
        }
        catch (Exception ex)
        {
            return (0, 0, "Recycle Bin could not be read: " + ex.Message);
        }
    }

    private static (long RemainingBytes, long RemainingItems, string? Error) EmptyRecycleBin(long previousItems)
    {
        if (!OperatingSystem.IsWindows())
            return (0, previousItems, "Recycle Bin is only available on Windows.");

        try
        {
            return RunOnSta(() =>
            {
                const uint noConfirmation = 0x1;
                const uint noProgress = 0x2;
                const uint noSound = 0x4;
                var hr = SHEmptyRecycleBin(IntPtr.Zero, null, noConfirmation | noProgress | noSound);

                var info = new QueryRbInfo { cbSize = (uint)Marshal.SizeOf<QueryRbInfo>() };
                var query = SHQueryRecycleBin(null, ref info);
                if (hr != 0)
                    return (query == 0 ? info.i64Size : 0L, query == 0 ? info.i64NumItems : previousItems,
                        (string?)"Windows did not empty the Recycle Bin (some items may be in use).");
                return (query == 0 ? info.i64Size : 0L, query == 0 ? info.i64NumItems : 0L, (string?)null);
            });
        }
        catch (Exception ex)
        {
            return (0, previousItems, "Recycle Bin could not be emptied: " + ex.Message);
        }
    }

    private static T RunOnSta<T>(Func<T> action)
    {
        T result = default!;
        Exception? failure = null;

        var thread = new Thread(() =>
        {
            try { result = action(); }
            catch (Exception ex) { failure = ex; }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.IsBackground = true;
        thread.Start();
        thread.Join();

        if (failure is not null) throw failure;
        return result;
    }
}
