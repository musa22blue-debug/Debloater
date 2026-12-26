using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using System.Windows.Shapes;
using NexusDebloater.Models;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

public partial class OverviewPage : UserControl
{
    private DateTime? _lastScan;
    private ProtectionSnapshot _protection = ProtectionSnapshot.Unknown;
    private string _driveFallback = "n/a";
    private readonly List<(Border Pill, TextBlock Label)> _pills = new();

    public event Action<string>? NavigateRequested;
    public event Action? RescanRequested;
    public event Action? CleanupScanRequested;

    public OverviewPage()
    {
        InitializeComponent();
        _pills.Add((SystemPill, SystemPillText));
        _pills.Add((AppsPill, AppsPillText));
        _pills.Add((CleanupPill, CleanupPillText));

        SummaryAppText.Text = $"{AppInfo.ShortDisplay} · {AppInfo.BuildKind}";
        Loaded += (_, _) =>
        {
            ActivityLog.Changed -= OnActivityChanged;
            ActivityLog.Changed += OnActivityChanged;
            RefreshActivity();
        };
        Unloaded += (_, _) => ActivityLog.Changed -= OnActivityChanged;
    }

    private void OnActivityChanged(object? sender, EventArgs e)
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.BeginInvoke(new Action(RefreshActivity));
            return;
        }

        RefreshActivity();
    }

    // ------------------------------------------------------------- system data --

    public void ApplySpecs(SystemSpecs? specs, DateTime? scannedAt)
    {
        _lastScan = scannedAt;

        if (scannedAt is DateTime at)
        {
            HeaderScanDot.SetResourceReference(Shape.FillProperty, "Success.Brush");
            HeaderScanText.Text = $"Last scan {at:HH:mm}";
        }
        else
        {
            HeaderScanDot.SetResourceReference(Shape.FillProperty, "Text.Muted");
            HeaderScanText.Text = "Not scanned yet";
        }

        if (specs is null)
        {
            SysEditionText.Text = "n/a";
            SysEditionText.ToolTip = null;
            SysVersionText.Text = "Version n/a · Build n/a";
            SysDetectionText.Text = "System detection has not completed.";
            SetPill(SystemPill, SystemPillText, "PillWarn", "Unavailable", "Warning.Brush");

            SummaryCpuText.Text = "n/a";
            SummaryWindowsText.Text = "n/a";
            SummaryArchText.Text = "n/a";
            if (_driveFallback == "n/a") SummaryDriveText.Text = "n/a";
            UpdateFooter();
            return;
        }

        var edition = Clean(specs.WindowsEdition);
        var version = Clean(specs.WindowsVersion);
        var build = specs.BuildNumber > 0 ? specs.BuildNumber.ToString() : "n/a";

        SysEditionText.Text = edition == "n/a" ? "Windows" : edition;
        SysEditionText.ToolTip = edition == "n/a" ? "Windows edition was not reported" : edition;
        SysVersionText.Text = $"Version {version} · Build {build}";

        var detected = build != "n/a" || edition != "n/a";
        if (detected && build != "n/a")
        {
            SetPill(SystemPill, SystemPillText, "PillSuccess", "Detected", "Success.Brush");
            SysDetectionText.Text = $"Detected on this PC · {specs.ScannedAt:HH:mm}";
        }
        else if (detected)
        {
            SetPill(SystemPill, SystemPillText, "PillWarn", "Partial", "Warning.Brush");
            SysDetectionText.Text = "Some Windows details could not be read.";
        }
        else
        {
            SetPill(SystemPill, SystemPillText, "PillWarn", "Unavailable", "Warning.Brush");
            SysDetectionText.Text = "Windows did not return edition details.";
        }

        var cpu = Clean(specs.CpuName);
        if (cpu != "n/a" && specs.CpuCores > 0 && specs.CpuThreads > 0)
            SummaryCpuText.Text = $"{cpu} · {specs.CpuCores} cores / {specs.CpuThreads} threads";
        else
            SummaryCpuText.Text = cpu;

        var ram = Clean(specs.RamTotalGb);
        SummaryRamText.Text = ram == "n/a" ? "n/a" : $"{ram} installed";

        SummaryWindowsText.Text = edition == "n/a"
            ? "n/a"
            : $"{edition} · {version}" + (build == "n/a" ? string.Empty : $" (build {build})");
        SummaryArchText.Text = Clean(specs.Architecture);

        _driveFallback = Clean(specs.StorageSummary);
        if (_driveFallback == "n/a" && build != "n/a" && edition != "n/a")
            _driveFallback = "n/a";
        if (!string.IsNullOrWhiteSpace(_driveFallback) && _driveFallback != "n/a")
            SummaryDriveText.Text = _driveFallback;

        UpdateFooter();
    }

    public void ApplyLive(LiveSnapshot snapshot)
    {
        var hasStorage = snapshot.DiskTotalBytes > 0 && !double.IsNaN(snapshot.DiskPercent);
        if (hasStorage)
        {
            var root = string.IsNullOrWhiteSpace(snapshot.DiskRoot) ? "System drive" : snapshot.DiskRoot;
            StorageRootText.Text = $"{root.TrimEnd('\\')} drive";
            StorageMainText.Text = $"{LiveSnapshot.FormatBytes(snapshot.DiskUsedBytes)} used";
            var free = Math.Max(0, snapshot.DiskTotalBytes - snapshot.DiskUsedBytes);
            StorageSubText.Text = $"{LiveSnapshot.FormatBytes(free)} free of {LiveSnapshot.FormatBytes(snapshot.DiskTotalBytes)}";
            StorageBar.Value = Math.Clamp(snapshot.DiskPercent, 0, 100);
            StorageDetailText.Text = $"Total capacity {LiveSnapshot.FormatBytes(snapshot.DiskTotalBytes)} · {snapshot.DiskPercent:F0}% in use";
            StorageBar.ToolTip = $"System drive is {snapshot.DiskPercent:F0}% full ({LiveSnapshot.FormatBytes(free)} free)";

            SummaryDriveText.Text = $"{root.TrimEnd('\\')} · {LiveSnapshot.FormatBytes(free)} free of {LiveSnapshot.FormatBytes(snapshot.DiskTotalBytes)}";
        }
        else
        {
            StorageRootText.Text = "System drive";
            StorageMainText.Text = "n/a";
            StorageSubText.Text = "Disk capacity is not available right now.";
            StorageBar.Value = 0;
            StorageDetailText.Text = "Total capacity n/a";
            if (_driveFallback == "n/a") SummaryDriveText.Text = "n/a";
            else SummaryDriveText.Text = _driveFallback;
        }
    }

    public void ApplyProtection(ProtectionSnapshot protection)
    {
        _protection = protection;
        UpdateFooter();
    }

    private void UpdateFooter()
    {
        var last = _lastScan is DateTime at ? $"Last system scan {at:HH:mm}" : "System not scanned yet";
        var security = _protection.Checked ? _protection.Summary : "Security not checked";
        SummaryFooterText.Text =
            $"{last} · Windows Security: {security}. Nexus never edits the registry or disables protections.";
    }

    // ---------------------------------------------------------- inventory data --

    public void ApplyInventory(AppInventory? inventory, bool loading)
    {
        if (loading)
        {
            SetPill(AppsPill, AppsPillText, "PillAccent", "Scanning", "Accent.Soft");
            if (inventory is not null) ApplyInventoryData(inventory);
            else
            {
                AppsCountText.Text = "…";
                AppsRemovableText.Text = "Apps detected";
                AppsScanText.Text = "Reading uninstall entries and Store packages…";
            }

            AppsPillText.Text = inventory is null ? "Scanning" : "Refreshing";
            return;
        }

        if (inventory is null)
        {
            SetPill(AppsPill, AppsPillText, "Pill", "Not scanned", "Text.Secondary");
            AppsCountText.Text = "—";
            AppsRemovableText.Text = "Apps detected";
            AppsScanText.Text = "Last inventory scan: not run";
            return;
        }

        ApplyInventoryData(inventory);
    }

    private void ApplyInventoryData(AppInventory inventory)
    {
        var count = inventory.Apps.Count;
        AppsCountText.Text = count.ToString("N0");
        AppsRemovableText.Text = $"{inventory.RemovableCount:N0} supported for removal";

        var note = inventory.Available
            ? string.Empty
            : " · some sources could not be read";
        AppsScanText.Text = $"Last inventory scan: {inventory.ScannedAt:HH:mm}{note}";

        if (inventory.Available)
            SetPill(AppsPill, AppsPillText, "PillSuccess", "Ready", "Success.Brush");
        else
            SetPill(AppsPill, AppsPillText, "PillWarn", "Partial", "Warning.Brush");

        var detail = inventory.Available
            ? "Desktop uninstall entries and Store packages were read. Protected runtimes and security items are not counted as removable."
            : "One or more inventory sources could not be read. Counts reflect only what Windows returned.";
        AppsCountText.ToolTip = $"{count:N0} detected applications. {inventory.RemovableCount:N0} have a supported uninstall method.\n{detail}";
    }

    // ------------------------------------------------------------ cleanup data --

    public void ApplyCleanup(CleanupScan? scan, bool scanning)
    {
        CleanupScanButton.IsEnabled = !scanning;

        if (scanning)
        {
            SetPill(CleanupPill, CleanupPillText, "PillAccent", "Scanning", "Accent.Soft");
            if (scan is null) CleanupMainText.Text = "…";
            CleanupScanText.Text = "Reading temporary folders and caches…";
            return;
        }

        if (scan is null)
        {
            SetPill(CleanupPill, CleanupPillText, "Pill", "Not scanned", "Text.Secondary");
            CleanupMainText.Text = "n/a";
            CleanupSubText.Text = "Potentially eligible temporary files";
            CleanupScanText.Text = "Run a scan to preview real sizes";
            CleanupMainText.ToolTip = null;
            return;
        }

        var eligible = scan.Categories.Where(category => !category.IsRecycleBin).ToList();
        var bytes = eligible.Sum(category => category.Bytes);
        var files = eligible.Sum(category => category.Files);
        var categoriesWithItems = eligible.Count(category => category.Files > 0);

        CleanupMainText.Text = CleanupService.FormatBytes(bytes);
        CleanupMainText.ToolTip = $"Potentially eligible temporary files: {CleanupService.FormatBytes(bytes)} across {categoriesWithItems} of {eligible.Count} safe categories. Nothing is deleted until you confirm a preview.";

        if (files == 0 && scan.Error is null)
        {
            CleanupSubText.Text = "No temporary files found in safe locations";
            CleanupScanText.Text = $"Scanned {scan.ScannedAt:HH:mm} · nothing to clean right now";
            SetPill(CleanupPill, CleanupPillText, "PillSuccess", "Clear", "Success.Brush");
        }
        else
        {
            CleanupSubText.Text = $"{files:N0} temporary file{(files == 1 ? string.Empty : "s")} across {categoriesWithItems} categor{(categoriesWithItems == 1 ? "y" : "ies")}";
            if (scan.Error is not null)
            {
                CleanupScanText.Text = $"Partial scan · {scan.Error}";
                SetPill(CleanupPill, CleanupPillText, "PillWarn", "Partial", "Warning.Brush");
            }
            else
            {
                CleanupScanText.Text = $"Preview available · scanned {scan.ScannedAt:HH:mm}";
                SetPill(CleanupPill, CleanupPillText, "PillSuccess", "Preview ready", "Success.Brush");
            }
        }
    }

    public void SetScanning(bool scanning)
    {
        ScanButton.IsEnabled = !scanning;
        ScanButtonText.Text = scanning ? "Scanning…" : "Scan System";
    }

    // ---------------------------------------------------------------- activity --

    public void RefreshActivity()
    {
        var all = ActivityLog.All();
        ActivityList.Children.Clear();

        if (all.Count == 0)
        {
            ActivityEmpty.Visibility = Visibility.Visible;
            ActivityList.Visibility = Visibility.Collapsed;
            ActivityFooterText.Text = "Actions you take will be recorded locally on this PC.";
            return;
        }

        ActivityEmpty.Visibility = Visibility.Collapsed;
        ActivityList.Visibility = Visibility.Visible;

        var recent = all.Take(5).ToList();
        for (var i = 0; i < recent.Count; i++)
        {
            var record = recent[i];
            ActivityList.Children.Add(BuildActivityRow(record));
            if (i < recent.Count - 1)
            {
                ActivityList.Children.Add(new Border
                {
                    Height = 1,
                    Background = (Brush)FindResource("Surface.Border"),
                    Margin = new Thickness(32, 0, 0, 0)
                });
            }
        }

        var days = ActivityLog.HistoryRetentionDays();
        var retention = days <= 0 ? "kept until cleared" : $"retained {days} days";
        ActivityFooterText.Text = all.Count > recent.Count
            ? $"Showing {recent.Count} of {all.Count} actions · {retention}"
            : $"{all.Count} recorded action{(all.Count == 1 ? string.Empty : "s")} · {retention}";
    }

    private FrameworkElement BuildActivityRow(ActivityRecord record)
    {
        var grid = new Grid { Margin = new Thickness(0, 8, 0, 8), ToolTip = BuildActivityTip(record) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(30) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var well = new Border
        {
            Width = 26,
            Height = 26,
            CornerRadius = new CornerRadius(8),
            BorderThickness = new Thickness(1),
            VerticalAlignment = VerticalAlignment.Top,
            HorizontalAlignment = HorizontalAlignment.Left,
            Margin = new Thickness(0, 1, 0, 0)
        };
        well.SetResourceReference(Border.BackgroundProperty, record.Succeeded ? "Accent.Tint" : "Danger.Tint");
        well.SetResourceReference(Border.BorderBrushProperty, record.Succeeded ? "Accent.BorderSoft" : "Danger.Rim");

        var icon = new System.Windows.Shapes.Path
        {
            Data = (Geometry)FindResource(IconFor(record.Kind)),
            Width = 13,
            Height = 13,
            Stretch = Stretch.Uniform,
            StrokeThickness = 1.35,
            StrokeStartLineCap = PenLineCap.Round,
            StrokeEndLineCap = PenLineCap.Round,
            StrokeLineJoin = PenLineJoin.Round,
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center
        };
        icon.SetResourceReference(Shape.StrokeProperty, record.Succeeded ? "Accent.Soft" : "Danger.Brush");
        well.Child = icon;
        grid.Children.Add(well);

        var text = new StackPanel { Margin = new Thickness(8, 0, 8, 0), VerticalAlignment = VerticalAlignment.Center };
        text.Children.Add(new TextBlock
        {
            Text = record.Action,
            FontSize = 12.5,
            FontWeight = FontWeights.SemiBold,
            Foreground = (Brush)FindResource("Text.Primary"),
            TextTrimming = TextTrimming.CharacterEllipsis
        });
        var secondary = record.Succeeded
            ? (string.IsNullOrWhiteSpace(record.Target) ? record.Result : $"{record.Target} · {record.Result}")
            : (string.IsNullOrWhiteSpace(record.Target) ? record.Result : $"{record.Target} · {record.Result}");
        var sub = new TextBlock
        {
            Text = secondary,
            FontSize = 11.5,
            Foreground = (Brush)FindResource("Text.Muted"),
            TextTrimming = TextTrimming.CharacterEllipsis,
            Margin = new Thickness(0, 1, 0, 0)
        };
        text.Children.Add(sub);
        Grid.SetColumn(text, 1);
        grid.Children.Add(text);

        var time = new TextBlock
        {
            Text = record.Timestamp.Date == DateTime.Today
                ? record.Timestamp.ToString("HH:mm")
                : record.Timestamp.ToString("dd MMM"),
            FontSize = 11,
            Foreground = (Brush)FindResource("Text.Muted"),
            VerticalAlignment = VerticalAlignment.Top,
            Margin = new Thickness(6, 3, 0, 0)
        };
        Grid.SetColumn(time, 2);
        grid.Children.Add(time);
        return grid;
    }

    private static string BuildActivityTip(ActivityRecord record)
    {
        var lines = new List<string> { record.Action, $"{record.TimeText} · {record.Result}" };
        if (!string.IsNullOrWhiteSpace(record.Target)) lines.Add(record.Target);
        if (!string.IsNullOrWhiteSpace(record.Detail)) lines.Add(record.Detail);
        return string.Join(Environment.NewLine, lines);
    }

    private static string IconFor(string kind) => kind switch
    {
        "Scan" => "Ico.Refresh",
        "Cleanup" => "Ico.Cleanup",
        "Backup" => "Ico.Backup",
        "Removal" => "Ico.Trash",
        "Settings" => "Ico.Settings",
        "Undo" => "Ico.Restore",
        "History" => "Ico.Activity",
        _ => "Ico.Activity"
    };

    // ----------------------------------------------------------------- actions --

    public void Activate()
    {
        RefreshActivity();
    }

    private void Rescan_Click(object sender, RoutedEventArgs e) => RescanRequested?.Invoke();

    private void CleanupScan_Click(object sender, RoutedEventArgs e) => CleanupScanRequested?.Invoke();

    private void ReviewApps_Click(object sender, RoutedEventArgs e) => NavigateRequested?.Invoke("installed");

    private void OpenCleanup_Click(object sender, RoutedEventArgs e) => NavigateRequested?.Invoke("cleanup");

    private void OpenHealth_Click(object sender, RoutedEventArgs e) => NavigateRequested?.Invoke("health");

    private void OpenStorage_Click(object sender, RoutedEventArgs e) => NavigateRequested?.Invoke("storage");

    private void OpenSystemInfo_Click(object sender, RoutedEventArgs e) => NavigateRequested?.Invoke("sysinfo");

    private void OpenActivity_Click(object sender, RoutedEventArgs e) => NavigateRequested?.Invoke("activity");

    // ----------------------------------------------------------------- helpers --

    private void SetPill(Border pill, TextBlock label, string styleKey, string text, string foregroundKey)
    {
        pill.Style = (Style)FindResource(styleKey);
        label.Text = text;
        label.SetResourceReference(TextBlock.ForegroundProperty, foregroundKey);
    }

    private static string Clean(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "n/a";
        var trimmed = value.Trim();
        return trimmed.Equals("unknown", StringComparison.OrdinalIgnoreCase) || trimmed == "n/a" ? "n/a" : trimmed;
    }
}
