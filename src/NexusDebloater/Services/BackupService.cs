using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Threading.Tasks;

namespace NexusDebloater.Services;

public sealed record BackupInfo(string FileName, string FullPath, DateTime CreatedAt, long SizeBytes)
{
    public string SizeText => CleanupService.FormatBytes(SizeBytes);
    public string TimeText => CreatedAt.ToString("dd MMM yyyy · HH:mm");
}

/// <summary>
/// Local application-data backup. Zips Nexus's own state, history, log and scan
/// cache into the backup folder. It needs no administrator rights and never
/// touches Windows settings or installed applications.
/// </summary>
public static class BackupService
{
    public static string Folder => Path.Combine(AppInfo.DataFolder, "backups");

    public static Task<BackupInfo> CreateAsync() => Task.Run(Create);

    private static BackupInfo Create()
    {
        Directory.CreateDirectory(Folder);
        var stamp = DateTime.Now.ToString("yyyyMMdd-HHmmss");
        var path = Path.Combine(Folder, $"nexus-appdata-{stamp}.zip");
        if (File.Exists(path)) path = Path.Combine(Folder, $"nexus-appdata-{stamp}-{Guid.NewGuid():N}.zip");

        var stage = Path.Combine(Path.GetTempPath(), "nexus-backup-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(stage);

        try
        {
            var sources = new[]
            {
                Path.Combine(AppInfo.DataFolder, "state.txt"),
                Path.Combine(AppInfo.DataFolder, "activity.json"),
                Path.Combine(AppInfo.DataFolder, "startup.log"),
                Path.Combine(AppInfo.DataFolder, "last-scan.json")
            };

            var copied = new List<string>();
            AppState.Flush();
            foreach (var source in sources)
            {
                if (!File.Exists(source)) continue;
                var name = Path.GetFileName(source);
                File.Copy(source, Path.Combine(stage, name), overwrite: true);
                copied.Add(name);
            }

            File.WriteAllText(Path.Combine(stage, "backup-manifest.txt"),
                "Nexus application-data backup" + Environment.NewLine +
                "Created: " + DateTime.Now.ToString("o") + Environment.NewLine +
                "Version: " + AppInfo.FullDisplay + Environment.NewLine +
                "Built: " + AppInfo.BuildTimeText + Environment.NewLine +
                "Machine: " + Environment.MachineName + Environment.NewLine +
                "Files: " + string.Join(", ", copied) + Environment.NewLine);

            ZipFile.CreateFromDirectory(stage, path, CompressionLevel.Optimal, includeBaseDirectory: false);
            var info = new FileInfo(path);
            ActivityLog.Add("Application data backup created", path,
                "Backup saved", $"Zipped {copied.Count + 1} local files ({CleanupService.FormatBytes(info.Length)}). Nothing left this PC.",
                "Backup");
            return new BackupInfo(info.Name, info.FullName, info.CreationTime, info.Length);
        }
        finally
        {
            try { Directory.Delete(stage, recursive: true); } catch { }
        }
    }

    public static IReadOnlyList<BackupInfo> List()
    {
        try
        {
            if (!Directory.Exists(Folder)) return Array.Empty<BackupInfo>();
            return Directory.EnumerateFiles(Folder, "*.zip")
                .Select(path => new FileInfo(path))
                .OrderByDescending(file => file.CreationTime)
                .Select(file => new BackupInfo(file.Name, file.FullName, file.CreationTime, file.Length))
                .ToList();
        }
        catch
        {
            return Array.Empty<BackupInfo>();
        }
    }
}
