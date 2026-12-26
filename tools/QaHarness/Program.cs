using System.IO.Compression;
using NexusDebloater.Services;

var mode = args.Length > 0 ? args[0] : "phase1";
var fail = 0;

void Check(bool ok, string name)
{
    if (ok) { Console.WriteLine("PASS " + name); return; }
    fail++;
    Console.WriteLine("FAIL " + name);
}

if (mode == "phase1")
{
    var data = AppInfo.DataFolder;
    Console.WriteLine("DataFolder=" + data);
    Console.WriteLine("Temp=" + Path.GetTempPath());
    var xdg = Environment.GetEnvironmentVariable("XDG_DATA_HOME");
    var expectedData = string.IsNullOrWhiteSpace(xdg) ? null : Path.GetFullPath(Path.Combine(xdg, "NexusDebloater"));
    Check(expectedData is not null && Path.GetFullPath(data) == expectedData, "app data folder follows LOCALAPPDATA/XDG_DATA_HOME");

    var root = Path.GetFullPath(Path.Combine(Path.GetTempPath(), ".."));
    var temp = Path.GetTempPath();
    var explorer = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Microsoft", "Windows", "Explorer");
    Directory.CreateDirectory(Path.Combine(temp, "nested"));
    Directory.CreateDirectory(explorer);
    Directory.CreateDirectory(Path.Combine(root, "Documents"));
    Directory.CreateDirectory(Path.Combine(root, "Downloads"));

    File.WriteAllBytes(Path.Combine(temp, "a.tmp"), new byte[100]);
    File.WriteAllBytes(Path.Combine(temp, "nested", "b.tmp"), new byte[200]);
    File.WriteAllBytes(Path.Combine(explorer, "thumbcache_96.db"), new byte[300]);
    File.WriteAllBytes(Path.Combine(explorer, "iconcache_32.db"), new byte[50]);
    File.WriteAllBytes(Path.Combine(explorer, "explorer-unrelated.dat"), new byte[10]);
    var personal = Path.Combine(root, "Documents", "report.docx");
    var download = Path.Combine(root, "Downloads", "setup.exe");
    File.WriteAllBytes(personal, new byte[400]);
    File.WriteAllBytes(download, new byte[500]);

    // ---- state persistence ----
    Check(AppState.Read("themeMode") is null, "state starts empty");
    AppState.Write("themeMode", "Dark");
    AppState.Write("reduceMotion", "1");
    AppState.Write("historyDays", "30");
    Check(AppState.SaveNow(), "AppState.SaveNow reports success");
    Check(AppState.SaveNow(), "second SaveNow with no changes reports success");
    Check(File.ReadAllLines(Path.Combine(data, "state.txt")).Contains("themeMode=Dark"), "state.txt contains saved key");

    // ---- activity log ----
    var record = ActivityLog.Add("Setting changed", "Theme", "Saved", "Theme changed to Dark.", "Settings", true,
        "Undo", "themeMode=Light");
    Check(ActivityLog.All().Count == 1, "activity record added");
    Check(ActivityLog.All()[0].CanUndo, "activity undo flag set");
    Check(File.Exists(ActivityLog.FilePath), "activity.json written");
    var newer = ActivityLog.Add("Scan completed", "System", "Completed", "Read-only scan.", "Scan");
    Check(ActivityLog.All()[0].Id == newer.Id, "newest activity first");
    Check(!ActivityLog.All()[0].CanUndo, "non-undo record has no undo");
    _ = record;

    // ---- backup ----
    var backup = await BackupService.CreateAsync();
    Check(File.Exists(backup.FullPath), "backup zip created");
    using (var zip = ZipFile.OpenRead(backup.FullPath))
    {
        var names = zip.Entries.Select(e => e.FullName).ToList();
        Check(names.Contains("state.txt"), "backup contains state.txt");
        Check(names.Contains("activity.json"), "backup contains activity.json");
        Check(names.Contains("backup-manifest.txt"), "backup contains manifest");
    }
    Check(BackupService.List().Any(b => b.FileName == backup.FileName), "backup list includes new archive");
    Check(ActivityLog.All().Any(a => a.Kind == "Backup"), "backup recorded in activity");

    // ---- cleanup scan ----
    CleanupService.Invalidate();
    var scan = await CleanupService.ScanAsync(force: true);
    Check(scan.Error is null, "cleanup scan reports no top-level error");
    Check(scan.Categories.Count == 4, "cleanup scan returns four categories");
    var userCat = scan.Categories.Single(c => c.Key == "user-temp");
    var thumbCat = scan.Categories.Single(c => c.Key == "thumbnail-cache");
    var binCat = scan.Categories.Single(c => c.Key == "recycle-bin");
    Check(userCat.Bytes == 300 && userCat.Files == 2, "user temp scan measured fixture bytes and file count");
    Check(thumbCat.Bytes == 350 && thumbCat.Files == 2, "thumbnail/icon cache scan measured both cache families");
    Check(binCat.Bytes == 0 && binCat.Files == 0 && !string.IsNullOrEmpty(binCat.Note), "recycle bin reports unavailable outside Windows");
    Check(scan.Categories.Where(c => c.Key != "recycle-bin").All(c => !c.IsRecycleBin), "non-bin categories flagged correctly");

    // ---- cleanup selection guard ----
    foreach (var c in scan.Categories) c.IsSelected = false;
    var none = await CleanupService.CleanAsync(scan.Categories);
    Check(!none.Succeeded && none.Summary.Contains("Nothing was selected"), "cleanup refuses empty selection");
    Check(File.Exists(personal) && File.Exists(download), "personal documents and downloads remain untouched");

    // ---- cleanup deletion ----
    userCat.IsSelected = true;
    thumbCat.IsSelected = true;
    var progress = new List<CleanupProgress>();
    var report = await CleanupService.CleanAsync(scan.Categories, new SyncProgress(progress));
    Console.WriteLine("Cleanup report: " + report.Summary + " | " + report.Detail);
    Check(report.Succeeded, "cleanup reports success");
    Check(report.ErrorCount == 0, "cleanup reports zero errors");
    Check(report.BytesReclaimed == 650, "cleanup reports actual reclaimed bytes");
    Check(report.FilesDeleted == 4, "cleanup reports four deleted files");
    Check(!File.Exists(Path.Combine(temp, "a.tmp")) && !File.Exists(Path.Combine(temp, "nested", "b.tmp")),
        "user temp files deleted");
    Check(Directory.Exists(Path.Combine(temp, "nested")), "cleanup does not delete folders");
    Check(!File.Exists(Path.Combine(explorer, "thumbcache_96.db")) && !File.Exists(Path.Combine(explorer, "iconcache_32.db")),
        "thumbnail and icon cache files deleted");
    Check(File.Exists(Path.Combine(explorer, "explorer-unrelated.dat")), "unrelated Explorer file was not touched");
    Check(File.Exists(personal) && File.Exists(download), "personal documents and downloads remain untouched after cleanup");
    Check(progress.Count > 0 && progress.All(p => p.FilesDone >= 0), "cleanup emits progress records");
    Check(File.Exists(Path.Combine(data, "state.txt")) && File.Exists(ActivityLog.FilePath), "app data untouched by temp cleanup");

    // ---- recycle bin failure honesty ----
    foreach (var c in scan.Categories) c.IsSelected = c.Key == "recycle-bin";
    var binOnly = await CleanupService.CleanAsync(scan.Categories);
    Check(!binOnly.Succeeded && binOnly.ErrorCount == 1 && binOnly.BytesReclaimed == 0,
        "recycle-bin-only cleanup reports honest failure outside Windows");

    // ---- second scan after clean ----
    CleanupService.Invalidate();
    var rescan = await CleanupService.ScanAsync(force: true);
    Check(rescan.Categories.Single(c => c.Key == "user-temp").Files == 0, "rescan confirms user temp is empty");
    Check(rescan.Categories.Single(c => c.Key == "thumbnail-cache").Files == 0, "rescan confirms cache files are gone");
}
else if (mode == "phase2")
{
    Check(AppState.Read("themeMode") == "Dark", "themeMode persisted across process restart");
    Check(AppState.Read("reduceMotion") == "1", "reduceMotion persisted across process restart");
    Check(AppState.Read("historyDays") == "30", "historyDays persisted across process restart");
    var all = ActivityLog.All();
    Check(all.Count >= 3, "activity records persisted across process restart");
    Check(all.Any(a => a.Kind == "Settings" && a.CanUndo && a.UndoPayload == "themeMode=Light"), "undo payload persisted");
    var undo = all.First(a => a.Kind == "Settings" && a.CanUndo);
    Check(ActivityLog.RemoveUndo(undo.Id), "undo can be consumed");
    Check(!ActivityLog.All().First(a => a.Id == undo.Id).CanUndo, "consumed undo flag cleared");
    Check(BackupService.List().Count >= 1, "backup archive still listed after restart");
}

Console.WriteLine(fail == 0 ? "ALL PASS" : $"{fail} FAILURE(S)");
return fail == 0 ? 0 : 1;

sealed class SyncProgress(List<CleanupProgress> sink) : IProgress<CleanupProgress>
{
    public void Report(CleanupProgress value) => sink.Add(value);
}
