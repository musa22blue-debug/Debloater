using System;
using System.Collections.ObjectModel;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using NexusDebloater.Services;
using NexusDebloater.Services.Detection;

namespace NexusDebloater.Views;

public sealed class DiagnosticCheckRow
{
    public string Label { get; init; } = string.Empty;
    public string Detail { get; init; } = string.Empty;
    public string Status { get; init; } = string.Empty;
    public string Tone { get; init; } = "neutral";
}

public partial class DiagnosticsPage : UserControl
{
    private readonly ObservableCollection<SystemDetailRow> _buildRows = new();
    private readonly ObservableCollection<DiagnosticCheckRow> _checkRows = new();
    private readonly ObservableCollection<DiagnosticCheckRow> _fileRows = new();
    private string _logText = string.Empty;

    public event Action<string, bool>? ToastRequested;
    public event Action? RescanRequested;
    public event Action? ExportRequested;
    public event Action? ClearCacheRequested;
    public event Action? ClearHistoryRequested;

    public DiagnosticsPage()
    {
        InitializeComponent();
        BuildRows.ItemsSource = _buildRows;
        CheckRows.ItemsSource = _checkRows;
        FileRows.ItemsSource = _fileRows;
        Loaded += (_, _) => Refresh();
        Refresh();
    }

    public void SetActive(bool active)
    {
        if (active) Refresh();
    }

    public void Refresh()
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.Invoke(new Action(Refresh));
            return;
        }

        RefreshBuildIdentity();
        RefreshFileRows();
        RefreshChecks();
        RefreshLog();
    }

    private static string FormatSize(long bytes) => CleanupService.FormatBytes(bytes);

    private void RefreshBuildIdentity()
    {
        BuildSubtitle.Text = $"{AppInfo.ShortDisplay} · {AppInfo.BuildKind}";

        switch (AppInfo.State)
        {
            case BuildState.Clean:
                BuildStatePill.Style = (Style)FindResource("PillSuccess");
                BuildStateText.SetResourceReference(TextBlock.ForegroundProperty, "Success.Brush");
                BuildStateText.Text = "Clean build";
                break;
            case BuildState.Dirty:
                BuildStatePill.Style = (Style)FindResource("PillWarn");
                BuildStateText.SetResourceReference(TextBlock.ForegroundProperty, "Warning.Brush");
                BuildStateText.Text = "Local edits";
                break;
            default:
                BuildStatePill.Style = (Style)FindResource("PillAccent");
                BuildStateText.SetResourceReference(TextBlock.ForegroundProperty, "Accent.Soft");
                BuildStateText.Text = "Local build";
                break;
        }

        BuildNoteText.Text = AppInfo.BuildNote;

        _buildRows.Clear();
        _buildRows.Add(new SystemDetailRow("Version", AppInfo.Display, "Semantic application version"));
        _buildRows.Add(new SystemDetailRow("Update stamp", AppInfo.StampValue, "Source revision embedded at build time"));
        _buildRows.Add(new SystemDetailRow("Build", AppInfo.BuildKind + " · " + AppInfo.BuildAgeText, AppInfo.BuildTimeText));
        _buildRows.Add(new SystemDetailRow("Executable", AppInfo.ExecutablePath, "The running application file"));
        _buildRows.Add(new SystemDetailRow("Runtime", $".NET {Environment.Version}",
            Environment.Is64BitProcess ? "64-bit process" : "32-bit process"));
        _buildRows.Add(new SystemDetailRow("Session",
            SystemDetails.IsElevated() ? "Elevated administrator token" : "Standard user",
            SystemDetails.IsElevated()
                ? "Nexus still limits itself to supported interfaces and never requests elevation by default."
                : "No administrator rights are held. Nexus never requests elevation by default."));
        _buildRows.Add(new SystemDetailRow("Data folder", AppInfo.DataFolder,
            "Settings, history, startup log, scan cache and backups"));
    }

    private void RefreshFileRows()
    {
        _fileRows.Clear();
        AddFileRow("state.txt", Path.Combine(AppInfo.DataFolder, "state.txt"));
        AddFileRow("activity.json", Path.Combine(AppInfo.DataFolder, "activity.json"));
        AddFileRow("startup.log", Path.Combine(AppInfo.DataFolder, "startup.log"));
        AddFileRow("last-scan.json", Path.Combine(AppInfo.DataFolder, "last-scan.json"));

        try
        {
            var backups = BackupService.List();
            if (backups.Count == 0)
            {
                _fileRows.Add(new DiagnosticCheckRow
                {
                    Label = "Backups folder",
                    Detail = $"{BackupService.Folder} — no backups yet",
                    Status = "Empty",
                    Tone = "neutral"
                });
            }
            else
            {
                var total = backups.Sum(backup => backup.SizeBytes);
                _fileRows.Add(new DiagnosticCheckRow
                {
                    Label = "Backups folder",
                    Detail = $"{backups.Count} backup{(backups.Count == 1 ? string.Empty : "s")} · {FormatSize(total)} · {BackupService.Folder}",
                    Status = "Present",
                    Tone = "ok"
                });
            }
        }
        catch (Exception ex)
        {
            _fileRows.Add(new DiagnosticCheckRow
            {
                Label = "Backups folder",
                Detail = "Could not list backups: " + ex.Message,
                Status = "Unreadable",
                Tone = "error"
            });
        }
    }

    private void AddFileRow(string name, string path)
    {
        try
        {
            if (!File.Exists(path))
            {
                _fileRows.Add(new DiagnosticCheckRow
                {
                    Label = name,
                    Detail = $"{path} — not created yet",
                    Status = "Not yet",
                    Tone = "neutral"
                });
                return;
            }

            var info = new FileInfo(path);
            _fileRows.Add(new DiagnosticCheckRow
            {
                Label = name,
                Detail = $"{FormatSize(info.Length)} · modified {info.LastWriteTime:dd MMM yyyy HH:mm} · {path}",
                Status = "Present",
                Tone = "ok"
            });
        }
        catch (Exception ex)
        {
            _fileRows.Add(new DiagnosticCheckRow
            {
                Label = name,
                Detail = $"Could not read {path}: {ex.Message}",
                Status = "Unreadable",
                Tone = "error"
            });
        }
    }

    private void RefreshChecks()
    {
        _checkRows.Clear();

        // 1. Local data folder can be written.
        var writable = false;
        var writeError = string.Empty;
        try
        {
            Directory.CreateDirectory(AppInfo.DataFolder);
            var probe = Path.Combine(AppInfo.DataFolder, ".nexus-write-test-" + Guid.NewGuid().ToString("N"));
            File.WriteAllText(probe, "ok");
            File.Delete(probe);
            writable = true;
        }
        catch (Exception ex)
        {
            writeError = ex.Message;
        }

        _checkRows.Add(new DiagnosticCheckRow
        {
            Label = "Local data folder",
            Detail = writable
                ? $"{AppInfo.DataFolder} is writable by this session"
                : $"Could not write to {AppInfo.DataFolder}: {writeError}",
            Status = writable ? "Writable" : "Blocked",
            Tone = writable ? "ok" : "error"
        });

        // 2. Application state file.
        var statePath = Path.Combine(AppInfo.DataFolder, "state.txt");
        try
        {
            if (File.Exists(statePath))
            {
                var info = new FileInfo(statePath);
                _checkRows.Add(new DiagnosticCheckRow
                {
                    Label = "Application state",
                    Detail = $"state.txt · {FormatSize(info.Length)} · modified {info.LastWriteTime:dd MMM yyyy HH:mm}",
                    Status = "Present",
                    Tone = "ok"
                });
            }
            else
            {
                _checkRows.Add(new DiagnosticCheckRow
                {
                    Label = "Application state",
                    Detail = "No state file yet. Nexus writes it when a setting changes.",
                    Status = "Defaults",
                    Tone = "neutral"
                });
            }
        }
        catch (Exception ex)
        {
            _checkRows.Add(new DiagnosticCheckRow
            {
                Label = "Application state",
                Detail = "state.txt could not be read: " + ex.Message,
                Status = "Unreadable",
                Tone = "error"
            });
        }

        // 3. Activity history.
        try
        {
            var historyExists = File.Exists(ActivityLog.FilePath);
            if (historyExists)
            {
                using var document = JsonDocument.Parse(File.ReadAllText(ActivityLog.FilePath));
                if (document.RootElement.ValueKind != JsonValueKind.Array)
                    throw new InvalidDataException("The file is not a record list.");
            }

            var records = ActivityLog.All();
            var days = ActivityLog.HistoryRetentionDays();
            _checkRows.Add(new DiagnosticCheckRow
            {
                Label = "Activity history",
                Detail = $"{records.Count:N0} record{(records.Count == 1 ? string.Empty : "s")} · retention {(days <= 0 ? "until cleared" : days + " days")} · {ActivityLog.FilePath}",
                Status = historyExists ? "Readable" : "Empty",
                Tone = historyExists ? "ok" : "neutral"
            });
        }
        catch (Exception ex)
        {
            _checkRows.Add(new DiagnosticCheckRow
            {
                Label = "Activity history",
                Detail = "Activity history could not be read: " + ex.Message,
                Status = "Unreadable",
                Tone = "error"
            });
        }

        // 4. Scan cache.
        try
        {
            var cached = ScanCache.Load();
            if (cached is not null)
            {
                _checkRows.Add(new DiagnosticCheckRow
                {
                    Label = "Scan cache",
                    Detail = $"Last recorded scan {cached.ScannedAt:dd MMM yyyy HH:mm} · {cached.ComputerName}",
                    Status = "Cached",
                    Tone = "ok"
                });
            }
            else
            {
                _checkRows.Add(new DiagnosticCheckRow
                {
                    Label = "Scan cache",
                    Detail = "No valid cached scan. Overview always measures the system live.",
                    Status = "No cache",
                    Tone = "neutral"
                });
            }
        }
        catch (Exception ex)
        {
            _checkRows.Add(new DiagnosticCheckRow
            {
                Label = "Scan cache",
                Detail = "The scan cache could not be read: " + ex.Message,
                Status = "Unreadable",
                Tone = "error"
            });
        }

        // 5. Session privilege (informational only).
        var elevated = SystemDetails.IsElevated();
        _checkRows.Add(new DiagnosticCheckRow
        {
            Label = "Session rights",
            Detail = elevated
                ? "Administrator token present. Nexus still limits itself to supported interfaces."
                : "Standard user token. No administrator rights are needed for Nexus operations.",
            Status = elevated ? "Elevated" : "Standard",
            Tone = "neutral"
        });
    }

    private void RefreshLog()
    {
        var path = Path.Combine(AppInfo.DataFolder, "startup.log");
        LogSubText.Text = path;

        try
        {
            if (!File.Exists(path))
            {
                _logText = string.Empty;
                LogFrame.Visibility = Visibility.Collapsed;
                LogEmpty.Visibility = Visibility.Visible;
                LogEmptyTitle.Text = "No startup log yet";
                LogEmptyText.Text = "Nexus writes startup.log when it starts. It has not been created on this PC yet.";
                LogMetaText.Text = "Not created yet";
                LogCopyButton.IsEnabled = false;
                return;
            }

            var info = new FileInfo(path);
            string content;
            using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var reader = new StreamReader(stream))
            {
                content = reader.ReadToEnd();
            }

            _logText = content;
            var trimmed = content.TrimEnd('\r', '\n');
            var lines = trimmed.Length == 0
                ? Array.Empty<string>()
                : trimmed.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');

            const int shownLineLimit = 80;
            var shown = lines.Length > shownLineLimit
                ? string.Join(Environment.NewLine, lines[^shownLineLimit..])
                : string.Join(Environment.NewLine, lines);

            LogText.Text = shown.Length == 0 ? "(The startup log is empty.)" : shown;
            LogFrame.Visibility = Visibility.Visible;
            LogEmpty.Visibility = Visibility.Collapsed;
            LogMetaText.Text = lines.Length > shownLineLimit
                ? $"{FormatSize(info.Length)} · last {shownLineLimit} of {lines.Length} lines · {info.LastWriteTime:dd MMM yyyy HH:mm}"
                : $"{FormatSize(info.Length)} · {lines.Length} line{(lines.Length == 1 ? string.Empty : "s")} · {info.LastWriteTime:dd MMM yyyy HH:mm}";
            LogCopyButton.IsEnabled = content.Length > 0;
        }
        catch (Exception ex)
        {
            _logText = string.Empty;
            LogFrame.Visibility = Visibility.Collapsed;
            LogEmpty.Visibility = Visibility.Visible;
            LogEmptyTitle.Text = "Startup log unavailable";
            LogEmptyText.Text = "The log could not be read: " + ex.Message;
            LogMetaText.Text = "Unavailable";
            LogCopyButton.IsEnabled = false;
        }
    }

    private string BuildSummary()
    {
        var builder = new StringBuilder();
        builder.AppendLine("NEXUS DIAGNOSTICS SUMMARY");
        builder.AppendLine("Generated: " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
        builder.AppendLine();
        builder.AppendLine("BUILD IDENTITY");
        foreach (var row in _buildRows) builder.AppendLine($"{row.Label}: {row.Value}");
        builder.AppendLine();
        builder.AppendLine("ENVIRONMENT CHECKS");
        foreach (var row in _checkRows) builder.AppendLine($"{row.Label}: {row.Status} — {row.Detail}");
        builder.AppendLine();
        builder.AppendLine("LOCAL DATA");
        foreach (var row in _fileRows) builder.AppendLine($"{row.Label}: {row.Status} — {row.Detail}");
        builder.AppendLine();
        builder.AppendLine("RECENT STARTUP LOG");
        if (_logText.Length == 0)
        {
            builder.AppendLine("(no startup log)");
        }
        else
        {
            var lines = _logText.TrimEnd('\r', '\n').Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
            builder.AppendLine(string.Join(Environment.NewLine, lines[^Math.Min(40, lines.Length)..]));
        }

        builder.AppendLine();
        builder.AppendLine("BUILD REPORT");
        builder.AppendLine(AppInfo.BuildReport);
        return builder.ToString();
    }

    private void CopySummary_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Clipboard.SetText(BuildSummary());
            ToastRequested?.Invoke("Diagnostics summary copied to the clipboard.", true);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not copy the diagnostics summary: " + ex.Message, false);
        }
    }

    private void CopyLog_Click(object sender, RoutedEventArgs e)
    {
        if (_logText.Length == 0)
        {
            ToastRequested?.Invoke("There is no startup log content to copy.", false);
            return;
        }

        try
        {
            Clipboard.SetText(_logText);
            ToastRequested?.Invoke("Startup log copied to the clipboard.", true);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not copy the startup log: " + ex.Message, false);
        }
    }

    private void Refresh_Click(object sender, RoutedEventArgs e)
    {
        Refresh();
        ToastRequested?.Invoke("Diagnostics refreshed.", true);
    }

    private void OpenDataFolder_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            if (!Directory.Exists(AppInfo.DataFolder))
            {
                ToastRequested?.Invoke("The data folder has not been created yet.", false);
                return;
            }

            CommandRunner.OpenShellTarget(AppInfo.DataFolder);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not open the data folder: " + ex.Message, false);
        }
    }

    private void Rescan_Click(object sender, RoutedEventArgs e) => RescanRequested?.Invoke();

    private void ClearCache_Click(object sender, RoutedEventArgs e) => ClearCacheRequested?.Invoke();

    private void ClearHistory_Click(object sender, RoutedEventArgs e) => ClearHistoryRequested?.Invoke();

    private void Export_Click(object sender, RoutedEventArgs e) => ExportRequested?.Invoke();
}
