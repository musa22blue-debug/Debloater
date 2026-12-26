using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace NexusDebloater.Services;

public sealed record DriveCardInfo(
    string Root,
    string Label,
    string FileSystem,
    string Kind,
    long TotalBytes,
    long FreeBytes,
    double UsedPercent)
{
    public bool Available => TotalBytes > 0;
    public double BarValue => Available ? UsedPercent : 0;
    public string UsedText => Available ? LiveBytes(TotalBytes - FreeBytes) : "n/a";
    public string FreeText => Available ? LiveBytes(FreeBytes) : "n/a";
    public string TotalText => Available ? LiveBytes(TotalBytes) : "n/a";
    public string PercentText => Available ? $"{UsedPercent:F0}% used" : "n/a";
    public string Title => string.IsNullOrWhiteSpace(Label) ? Root : $"{Label} ({Root.TrimEnd('\\')})";

    private static string LiveBytes(long bytes) => Models.LiveSnapshot.FormatBytes(bytes);
}

public sealed record StorageEntry(
    string Name,
    string FullPath,
    bool IsFolder,
    string TypeText,
    string SizeText,
    string ModifiedText,
    string IconKey)
{
    public string Secondary => $"{TypeText}  ·  {ModifiedText}";
}

public sealed record DirectoryView(
    string Path,
    string ParentPath,
    IReadOnlyList<StorageEntry> Entries,
    string? Error)
{
    public string Summary => Error is null
        ? $"{Entries.Count:N0} item{(Entries.Count == 1 ? string.Empty : "s")}"
        : "Unavailable";
}

/// <summary>Read-only drives and folder browser data for Storage Explorer.</summary>
public static class StorageService
{
    public static IReadOnlyList<DriveCardInfo> GetDrives()
    {
        var list = new List<DriveCardInfo>();
        try
        {
            foreach (var drive in DriveInfo.GetDrives())
            {
                if (!drive.IsReady) continue;
                try
                {
                    var total = drive.TotalSize;
                    var free = drive.AvailableFreeSpace;
                    var used = total > 0 ? (total - free) * 100d / total : double.NaN;
                    list.Add(new DriveCardInfo(
                        drive.Name,
                        drive.VolumeLabel,
                        drive.DriveFormat,
                        KindOf(drive.DriveType),
                        total,
                        free,
                        used));
                }
                catch
                {
                    // A drive that disappears between enumeration and reading is skipped.
                }
            }
        }
        catch
        {
            // An empty drive list is shown as unavailable, never invented.
        }

        return list;
    }

    public static string DefaultFolder()
    {
        var profile = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        return Directory.Exists(profile) ? profile : Environment.GetFolderPath(Environment.SpecialFolder.Windows);
    }

    public static DirectoryView ReadDirectory(string path)
    {
        var parent = string.Empty;
        try
        {
            var full = Path.GetFullPath(path);
            if (!Directory.Exists(full))
                return new DirectoryView(full, Directory.GetParent(full)?.FullName ?? string.Empty,
                    Array.Empty<StorageEntry>(), "That folder does not exist or is no longer available.");
            parent = Directory.GetParent(full)?.FullName ?? string.Empty;

            var entries = new List<StorageEntry>();
            var options = new EnumerationOptions
            {
                IgnoreInaccessible = true,
                RecurseSubdirectories = false,
                AttributesToSkip = 0,
                ReturnSpecialDirectories = false
            };

            var dirs = new DirectoryInfo(full).EnumerateDirectories("*", options)
                .OrderBy(dir => dir.Name, StringComparer.CurrentCultureIgnoreCase);
            foreach (var dir in dirs)
            {
                var modified = "modified " + dir.LastWriteTime.ToString("dd MMM yyyy");
                entries.Add(new StorageEntry(
                    dir.Name + (dir.Attributes.HasFlag(FileAttributes.ReparsePoint) ? "  ↗" : string.Empty),
                    dir.FullName, true, dir.Attributes.HasFlag(FileAttributes.Hidden) ? "Hidden folder" : "Folder",
                    "—", modified, "Folder"));
            }

            var files = new DirectoryInfo(full).EnumerateFiles("*", options)
                .OrderBy(file => file.Name, StringComparer.CurrentCultureIgnoreCase);
            foreach (var file in files)
            {
                var modified = "modified " + file.LastWriteTime.ToString("dd MMM yyyy");
                entries.Add(new StorageEntry(
                    file.Name, file.FullName, false,
                    string.IsNullOrWhiteSpace(file.Extension) ? "File" : file.Extension.TrimStart('.').ToUpperInvariant() + " file",
                    Models.LiveSnapshot.FormatBytes(file.Length), modified, "File"));
            }

            return new DirectoryView(full, parent, entries, null);
        }
        catch (Exception ex)
        {
            return new DirectoryView(path, parent, Array.Empty<StorageEntry>(),
                "This location could not be read: " + ex.Message);
        }
    }

    private static string KindOf(DriveType type) => type switch
    {
        DriveType.Fixed => "Local disk",
        DriveType.Removable => "Removable",
        DriveType.Network => "Network drive",
        DriveType.CDRom => "Optical drive",
        DriveType.Ram => "RAM disk",
        _ => "Drive"
    };
}
