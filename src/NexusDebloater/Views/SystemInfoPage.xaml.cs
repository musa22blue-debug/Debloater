using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Windows;
using System.Windows.Controls;
using NexusDebloater.Models;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

public partial class SystemInfoPage : UserControl
{
    private readonly ObservableCollection<SystemDetailRow> _hardware = new();
    private readonly ObservableCollection<SystemDetailRow> _environment = new();
    private readonly ObservableCollection<SystemDetailRow> _build = new();
    private SystemSpecs? _specs;

    public event Action<string, bool>? ToastRequested;

    public SystemInfoPage()
    {
        InitializeComponent();
        HardwareRows.ItemsSource = _hardware;
        EnvironmentRows.ItemsSource = _environment;
        BuildRows.ItemsSource = _build;
        RefreshDynamic();
    }

    public void ApplySpecs(SystemSpecs? specs)
    {
        _specs = specs;
        UpdateSpecs();
    }

    public void SetActive(bool active)
    {
        if (active) RefreshDynamic();
    }

    private static string N(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "n/a";
        var trimmed = value.Trim();
        if (trimmed.Equals("n/a", StringComparison.OrdinalIgnoreCase)) return "n/a";
        return trimmed;
    }

    private void UpdateSpecs()
    {
        var s = _specs;

        var computer = !string.IsNullOrWhiteSpace(s?.ComputerName)
            ? s!.ComputerName!.Trim()
            : Environment.MachineName;

        var edition = N(s?.WindowsEdition);
        var version = N(s?.WindowsVersion);
        var build = s is not null && s.BuildNumber > 0 ? s.BuildNumber.ToString() : "n/a";
        var architecture = N(s?.Architecture);

        MachineTitle.Text = computer;
        MachineSubtitle.Text = s is null
            ? "No system scan has completed yet. Run Scan System on Overview to measure hardware."
            : $"{edition} · {version} · Build {build}";

        EditionValue.Text = edition;
        VersionValue.Text = version;
        BuildValue.Text = build;
        ArchValue.Text = architecture;

        if (s is not null && s.ScannedAt != default)
        {
            ScanPill.Style = (Style)FindResource("PillSuccess");
            ScanPillText.SetResourceReference(TextBlock.ForegroundProperty, "Success.Brush");
            ScanPillText.Text = $"Scanned {s.ScannedAt:dd MMM · HH:mm}";
        }
        else
        {
            ScanPill.Style = (Style)FindResource("Pill");
            ScanPillText.SetResourceReference(TextBlock.ForegroundProperty, "Text.Secondary");
            ScanPillText.Text = "Not scanned yet";
        }

        _hardware.Clear();
        if (s is null)
        {
            _hardware.Add(new SystemDetailRow("Processor", "n/a", "No hardware scan has completed yet."));
            _hardware.Add(new SystemDetailRow("Cores / threads", "n/a", "No hardware scan has completed yet."));
            _hardware.Add(new SystemDetailRow("Graphics adapter", "n/a", "No hardware scan has completed yet."));
            _hardware.Add(new SystemDetailRow("Installed memory", "n/a", "No hardware scan has completed yet."));
            _hardware.Add(new SystemDetailRow("Storage summary", "n/a", "No hardware scan has completed yet."));
            _hardware.Add(new SystemDetailRow("Domain status", "n/a", "No hardware scan has completed yet."));
            return;
        }

        _hardware.Add(new SystemDetailRow("Processor", N(s.CpuName), "Reported by the hardware scan"));
        _hardware.Add(new SystemDetailRow("Cores / threads",
            s.CpuCores > 0 || s.CpuThreads > 0
                ? $"{(s.CpuCores > 0 ? s.CpuCores.ToString() : "n/a")} cores · {(s.CpuThreads > 0 ? s.CpuThreads.ToString() : "n/a")} threads"
                : "n/a",
            s.CpuCores > 0 || s.CpuThreads > 0 ? "Logical and physical processor counts" : "Processor topology was not reported"));
        _hardware.Add(new SystemDetailRow("Graphics adapter", N(s.GpuName), "Adapter reported by Windows"));
        _hardware.Add(new SystemDetailRow("Installed memory", N(s.RamTotalGb), "Total physical memory reported by Windows"));
        _hardware.Add(new SystemDetailRow("Storage summary", N(s.StorageSummary),
            string.IsNullOrWhiteSpace(s.StorageSummary) || N(s.StorageSummary) == "n/a" ? null : "Summarised from ready drives"));
        _hardware.Add(new SystemDetailRow("Domain status",
            s.IsDomainJoined is null ? "n/a" : s.IsDomainJoined.Value ? "Domain joined" : "Workgroup (not domain joined)",
            "Computer network membership reported by Windows"));
        _hardware.Add(new SystemDetailRow("Scan status", string.IsNullOrWhiteSpace(s.ScanStatus) ? "n/a" : s.ScanStatus,
            s.ScannedAt == default ? null : $"Recorded {s.ScannedAt:dd MMM yyyy · HH:mm}"));
    }

    private void RefreshDynamic()
    {
        _environment.Clear();
        foreach (var row in SystemDetails.EnvironmentRows()) _environment.Add(row);

        _build.Clear();
        _build.Add(new SystemDetailRow("Application", AppInfo.FullDisplay,
            $"{AppInfo.BuildKind} · {AppInfo.BuildAgeText}"));
        _build.Add(new SystemDetailRow("Built", AppInfo.BuildTimeText, AppInfo.BuildNote));
        _build.Add(new SystemDetailRow("Executable", AppInfo.ExecutablePath, "The running application file"));
        _build.Add(new SystemDetailRow("Data folder", AppInfo.DataFolder,
            "Settings, history, startup log, scan cache and backups"));
        _build.Add(new SystemDetailRow("Backup folder", BackupService.Folder,
            "Local application-data backups created in Restore Centre"));

        UpdateSpecs();
    }

    private string BuildSummary()
    {
        var s = _specs;
        var lines = new List<string>
        {
            "NEXUS SYSTEM INFORMATION",
            "Generated: " + DateTime.Now.ToString("dd MMM yyyy · HH:mm:ss")
        };

        if (s is not null)
        {
            lines.Add("Computer: " + (string.IsNullOrWhiteSpace(s.ComputerName) ? Environment.MachineName : s.ComputerName));
            lines.Add("Windows edition: " + N(s.WindowsEdition));
            lines.Add("Windows version: " + N(s.WindowsVersion));
            lines.Add("Build: " + (s.BuildNumber > 0 ? s.BuildNumber.ToString() : "n/a"));
            lines.Add("Architecture: " + N(s.Architecture));
            lines.Add("Scanned: " + (s.ScannedAt == default ? "not recorded" : s.ScannedAt.ToString("dd MMM yyyy HH:mm")));
        }
        else
        {
            lines.Add("Computer: " + Environment.MachineName);
            lines.Add("System scan: not completed yet");
        }

        lines.Add(string.Empty);
        lines.Add("WINDOWS & HARDWARE");
        foreach (var row in _hardware) lines.Add($"{row.Label}: {row.Value}");

        lines.Add(string.Empty);
        lines.Add("SESSION & RUNTIME");
        foreach (var row in _environment) lines.Add($"{row.Label}: {row.Value}");

        lines.Add(string.Empty);
        lines.Add("NEXUS BUILD & DATA");
        foreach (var row in _build) lines.Add($"{row.Label}: {row.Value}");

        return string.Join(Environment.NewLine, lines);
    }

    private void Copy_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Clipboard.SetText(BuildSummary());
            ToastRequested?.Invoke("System details copied to the clipboard.", true);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not copy system details: " + ex.Message, false);
        }
    }

    private void Refresh_Click(object sender, RoutedEventArgs e)
    {
        RefreshDynamic();
        ToastRequested?.Invoke("Session and runtime details refreshed.", true);
    }
}
