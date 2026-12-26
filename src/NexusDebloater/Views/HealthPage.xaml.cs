using System;
using System.Collections.ObjectModel;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Shapes;
using NexusDebloater.Models;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>One row in the "Needs attention" card. Tone is info, warning or danger.</summary>
public sealed class HealthNoticeItem
{
    public string Title { get; init; } = string.Empty;
    public string Detail { get; init; } = string.Empty;
    public string Tone { get; init; } = "info";
}

public partial class HealthPage : UserControl
{
    private readonly ObservableCollection<HealthNoticeItem> _alerts = new();
    private SystemSpecs? _specs;
    private LiveSnapshot _live = LiveSnapshot.Empty;
    private ProtectionSnapshot _protection = ProtectionSnapshot.Unknown;

    public event Action<string>? NavigateRequested;

    public HealthPage()
    {
        InitializeComponent();
        AlertsList.ItemsSource = _alerts;
        RenderAll();
    }

    public void ApplySpecs(SystemSpecs? specs)
    {
        _specs = specs;
        RenderScanPill();
        RenderFacts();
        RenderAlerts();
    }

    public void ApplyLive(LiveSnapshot snapshot)
    {
        _live = snapshot;
        RenderLive();
        RenderFacts();
        RenderAlerts();
    }

    public void ApplyProtection(ProtectionSnapshot protection)
    {
        _protection = protection;
        RenderSecurity();
        RenderAlerts();
    }

    public void Activate()
    {
        RenderScanPill();
    }

    // ------------------------------------------------------------------ render --

    private void RenderAll()
    {
        RenderScanPill();
        RenderLive();
        RenderSecurity();
        RenderFacts();
        RenderAlerts();
    }

    private void RenderScanPill()
    {
        if (_specs is null)
        {
            ScanPillText.Text = "NOT SCANNED";
            ScanDot.SetResourceReference(Shape.FillProperty, "Text.Faint");
            return;
        }

        var at = _specs.ScannedAt;
        ScanPillText.Text = at == default
            ? "SCANNED"
            : at.Date == DateTime.Today
                ? $"SCANNED {at:HH:mm}"
                : $"SCANNED {at:dd MMM}";
        ScanDot.SetResourceReference(Shape.FillProperty, "Accent.Brush");
    }

    private void RenderLive()
    {
        CpuValue.Text = _live.CpuText;
        MemValue.Text = _live.RamText;
        DiskValue.Text = _live.DiskText;

        LiveCaption.Text = _live.At == default
            ? "Waiting for a sample"
            : $"Sampled {_live.At:HH:mm:ss}";

        MemNote.Text = _live.RamTotalBytes > 0 ? _live.RamBytesText : "n/a";
        DiskNote.Text = _live.DiskTotalBytes > 0 ? _live.DiskBytesText : "n/a";

        SetBar(CpuBar, _live.Cpu, "Accent.Brush", warnAt: 85, dangerAt: 95);
        SetBar(MemBar, _live.RamPercent, "Violet.Brush", warnAt: 80, dangerAt: 90);
        SetBar(DiskBar, _live.DiskPercent, "Success.Brush", warnAt: 80, dangerAt: 90);
    }

    private static void SetBar(ProgressBar bar, double value, string normalKey, double warnAt, double dangerAt)
    {
        if (double.IsNaN(value))
        {
            bar.Value = 0;
            bar.SetResourceReference(ProgressBar.ForegroundProperty, normalKey);
            return;
        }

        bar.Value = Math.Clamp(value, 0, 100);
        var key = value >= dangerAt ? "Danger.Brush" : value >= warnAt ? "Warning.Brush" : normalKey;
        bar.SetResourceReference(ProgressBar.ForegroundProperty, key);
    }

    private void RenderSecurity()
    {
        SecSummary.Text = _protection.Summary;
        SecDetail.Text = _protection.Detail;

        string pillText;
        string pillStyle;
        string dotKey;

        if (!_protection.Checked)
        {
            pillText = "UNKNOWN";
            pillStyle = "Pill";
            dotKey = "Text.Muted";
        }
        else if (_protection.Enabled is null)
        {
            pillText = "NO PRODUCT";
            pillStyle = "PillWarn";
            dotKey = "Warning.Brush";
        }
        else if (_protection.Enabled == false)
        {
            pillText = "OFF";
            pillStyle = "PillDanger";
            dotKey = "Danger.Brush";
        }
        else if (_protection.UpToDate == false)
        {
            pillText = "CHECK UPDATES";
            pillStyle = "PillWarn";
            dotKey = "Warning.Brush";
        }
        else
        {
            pillText = "ACTIVE";
            pillStyle = "PillSuccess";
            dotKey = "Success.Brush";
        }

        SecPillText.Text = pillText;
        SecPill.Style = (Style)FindResource(pillStyle);
        SecDot.SetResourceReference(Shape.FillProperty, dotKey);
    }

    private void RenderFacts()
    {
        FactWindows.Text = Value(_specs?.WindowsEdition);
        FactBuild.Text = BuildText();
        FactBuildNote.Text = _specs is { BuildNumber: > 0 }
            ? "Windows build number"
            : "Build number not reported";

        FactArch.Text = Value(_specs?.Architecture);
        FactCpu.Text = Value(_specs?.CpuName);
        FactCpuNote.Text = _specs is { CpuCores: > 0, CpuThreads: > 0 } cpuSpecs
            ? $"{cpuSpecs.CpuCores} cores · {cpuSpecs.CpuThreads} threads"
            : "Core count n/a";

        FactMemory.Text = _specs is not null && !IsNa(_specs.RamTotalGb)
            ? _specs.RamTotalGb.Trim()
            : _live.RamTotalBytes > 0
                ? LiveSnapshot.FormatBytes(_live.RamTotalBytes)
                : "n/a";
        FactMemoryNote.Text = _live.RamTotalBytes > 0
            ? $"In use: {_live.RamBytesText}"
            : _specs is not null ? "Installed physical memory" : "Physical memory";

        FactGpu.Text = Value(_specs?.GpuName);
        FactStorage.Text = StorageText();
        FactStorageNote.Text = _live.DiskTotalBytes > 0
            ? $"{LiveSnapshot.FormatBytes(_live.DiskUsedBytes)} used on {_live.DiskRoot}"
            : "Free space reported by Windows";

        FactMachine.Text = Value(_specs?.ComputerName);
        FactMachineNote.Text = _specs is not null && !string.IsNullOrWhiteSpace(_specs.UserName)
            ? $"Signed in as {_specs.UserName}"
            : "This PC";
    }

    private string BuildText()
    {
        if (_specs is null) return "n/a";
        var version = IsNa(_specs.WindowsVersion) ? string.Empty : _specs.WindowsVersion.Trim();
        var build = _specs.BuildNumber > 0 ? $"Build {_specs.BuildNumber}" : string.Empty;
        if (version.Length == 0 && build.Length == 0) return "n/a";
        if (version.Length == 0) return build;
        if (build.Length == 0) return version;
        return $"{version} · {build}";
    }

    private string StorageText()
    {
        if (_specs is not null && !IsNa(_specs.StorageSummary)) return _specs.StorageSummary.Trim();
        if (_live.DiskTotalBytes > 0)
            return $"{LiveSnapshot.FormatBytes(_live.DiskUsedBytes)} used of {LiveSnapshot.FormatBytes(_live.DiskTotalBytes)}";
        return "n/a";
    }

    private void RenderAlerts()
    {
        _alerts.Clear();

        var liveKnown = _live.At != default;
        var liveReadings = liveKnown && (!double.IsNaN(_live.Cpu) || !double.IsNaN(_live.RamPercent) ||
                                         !double.IsNaN(_live.DiskPercent));

        if (liveKnown && !double.IsNaN(_live.Cpu) && _live.Cpu >= 95)
        {
            _alerts.Add(new HealthNoticeItem
            {
                Title = $"A processor sample reached {_live.Cpu:F0}%",
                Detail = "This is one live sample, not a diagnosis. Open Performance to watch the trend before acting on it.",
                Tone = "warning"
            });
        }

        if (liveKnown && !double.IsNaN(_live.RamPercent) && _live.RamPercent >= 90)
        {
            var detail = _live.RamTotalBytes > 0
                ? $"{LiveSnapshot.FormatBytes(_live.RamUsedBytes)} of {LiveSnapshot.FormatBytes(_live.RamTotalBytes)} is in use. Save your work and close unused apps if this stays high."
                : "Most of the installed memory is in use. Save your work and close unused apps if this stays high.";
            _alerts.Add(new HealthNoticeItem
            {
                Title = $"Memory is {_live.RamPercent:F0}% full",
                Detail = detail,
                Tone = "warning"
            });
        }

        if (liveKnown && !double.IsNaN(_live.DiskPercent) && _live.DiskPercent >= 90)
        {
            var detail = _live.DiskTotalBytes > 0
                ? $"Only {LiveSnapshot.FormatBytes(Math.Max(0, _live.DiskTotalBytes - _live.DiskUsedBytes))} is free on {_live.DiskRoot}. Review Cleanup Centre before adding more files."
                : "The system drive is almost full. Review Cleanup Centre before adding more files.";
            _alerts.Add(new HealthNoticeItem
            {
                Title = $"System drive is {_live.DiskPercent:F0}% full",
                Detail = detail,
                Tone = "warning"
            });
        }

        if (_protection.Checked)
        {
            if (_protection.Enabled is null)
            {
                _alerts.Add(new HealthNoticeItem
                {
                    Title = "No antivirus product is registered",
                    Detail = "Windows Security Center returned no antivirus product. Open Windows Security to review your setup. Nexus never changes it.",
                    Tone = "warning"
                });
            }
            else if (_protection.Enabled == false)
            {
                _alerts.Add(new HealthNoticeItem
                {
                    Title = "Security protection is reported as off",
                    Detail = "Windows Security Center reports that no registered antivirus product is enabled. Open Windows Security to review it.",
                    Tone = "danger"
                });
            }
            else if (_protection.UpToDate == false)
            {
                _alerts.Add(new HealthNoticeItem
                {
                    Title = "Security definitions may be out of date",
                    Detail = "An antivirus product is enabled, but Windows Security Center does not report its definitions as up to date. Check Windows Update.",
                    Tone = "warning"
                });
            }
        }

        if (_specs is null && !liveKnown && !_protection.Checked)
        {
            _alerts.Add(new HealthNoticeItem
            {
                Title = "Readings are still being collected",
                Detail = "Live readings appear when the first sample arrives. Run a system scan for Windows, processor, memory and storage details.",
                Tone = "info"
            });
        }

        if (_alerts.Count == 0)
        {
            AlertsList.Visibility = Visibility.Collapsed;
            AlertsEmpty.Visibility = Visibility.Visible;
            AlertPillText.Text = "NONE";
            AlertPill.Style = (Style)FindResource("PillSuccess");
            AlertsEmptyTitle.Text = "No measured warnings";
            AlertsEmptyNote.Text = liveReadings || _specs is not null || _protection.Checked
                ? "Nothing crossed the thresholds Nexus watches: memory at 90%, system drive at 90% used, processor load at 95%, or a security warning."
                : "Readings are still being collected. Nothing has been flagged yet.";
            return;
        }

        AlertsEmpty.Visibility = Visibility.Collapsed;
        AlertsList.Visibility = Visibility.Visible;

        var danger = _alerts.Any(item => item.Tone == "danger");
        var warning = _alerts.Any(item => item.Tone == "warning");
        if (danger)
        {
            AlertPillText.Text = _alerts.Count == 1 ? "1 FLAG" : $"{_alerts.Count} FLAGS";
            AlertPill.Style = (Style)FindResource("PillDanger");
        }
        else if (warning)
        {
            AlertPillText.Text = _alerts.Count == 1 ? "1 FLAG" : $"{_alerts.Count} FLAGS";
            AlertPill.Style = (Style)FindResource("PillWarn");
        }
        else
        {
            AlertPillText.Text = "FOR INFO";
            AlertPill.Style = (Style)FindResource("Pill");
        }
    }

    // ---------------------------------------------------------------- actions --

    private void OpenPerformance_Click(object sender, RoutedEventArgs e) =>
        NavigateRequested?.Invoke("performance");

    private void Navigate_Click(object sender, RoutedEventArgs e)
    {
        if (sender is FrameworkElement { Tag: string key } && !string.IsNullOrWhiteSpace(key))
            NavigateRequested?.Invoke(key);
    }

    private void OpenSecurity_Click(object sender, RoutedEventArgs e) =>
        OpenSettings("ms-settings:windowsdefender", "Windows Security");

    private void OpenUpdate_Click(object sender, RoutedEventArgs e) =>
        OpenSettings("ms-settings:windowsupdate", "Windows Update");

    private static void OpenSettings(string target, string title)
    {
        try
        {
            CommandRunner.OpenShellTarget(target);
        }
        catch (Exception ex)
        {
            NoticeDialog.Show(title + " could not be opened",
                "Windows did not open the requested Settings page. You can open it from Settings.", ex.Message);
        }
    }

    private static string Value(string? raw) => IsNa(raw) ? "n/a" : raw!.Trim();

    private static bool IsNa(string? raw) =>
        string.IsNullOrWhiteSpace(raw) || string.Equals(raw.Trim(), "n/a", StringComparison.OrdinalIgnoreCase);
}
