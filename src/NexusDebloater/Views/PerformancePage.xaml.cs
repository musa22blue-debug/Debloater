using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using NexusDebloater.Controls;
using NexusDebloater.Models;

namespace NexusDebloater.Views;

public partial class PerformancePage : UserControl
{
    private const int HistoryCapacity = 60;

    private readonly List<double> _cpuHistory = new();
    private readonly List<double> _gpuHistory = new();

    private SystemSpecs? _specs;
    private LiveSnapshot _live = LiveSnapshot.Empty;
    private DateTime _lastSampleAt = DateTime.MinValue;
    private bool _active;
    private bool _paused;
    private bool _showGpu;

    public event Action<bool>? PauseChanged;
    public event Action<string, bool>? ToastRequested;

    public PerformancePage()
    {
        InitializeComponent();
        UpdateLiveState();
        UpdateMetricTiles();
        UpdateHardware();
        RenderChart();
    }

    // --------------------------------------------------------------- shell api --

    public void ApplySpecs(SystemSpecs? specs)
    {
        _specs = specs;
        UpdateHardware();
        UpdateMetricTiles();
    }

    public void ApplyLive(LiveSnapshot snapshot)
    {
        if (_paused) return;
        _live = snapshot;

        if (_active && snapshot.At != DateTime.MinValue && snapshot.At > _lastSampleAt)
        {
            Append(_cpuHistory, snapshot.Cpu);
            Append(_gpuHistory, snapshot.Gpu);
            _lastSampleAt = snapshot.At;
        }

        UpdateMetricTiles();
        UpdateHardware();
        UpdateLiveState();
        RenderChart();
    }

    public void SetActive(bool active)
    {
        if (_active == active)
        {
            UpdateLiveState();
            return;
        }

        _active = active;
        if (active)
        {
            _cpuHistory.Clear();
            _gpuHistory.Clear();
            _lastSampleAt = DateTime.MinValue;
        }

        UpdateLiveState();
        RenderChart();
    }

    public void SetPaused(bool paused)
    {
        if (_paused == paused)
        {
            UpdateLiveState();
            return;
        }

        _paused = paused;
        UpdateLiveState();
        RenderChart();
    }

    public void SetDefaultSeries(bool gpu)
    {
        _showGpu = gpu;
        RenderChart();
    }

    // ------------------------------------------------------------------ render --

    private void UpdateLiveState()
    {
        if (_paused)
        {
            LivePillText.Text = "PAUSED";
            LiveDot.SetResourceReference(Shape.FillProperty, "Warning.Brush");
            PauseLabel.Text = "Resume";
            PauseIcon.Data = (Geometry)FindResource("Ico.Play");
            PauseButton.ToolTip = "Resume live sampling";
            AutomationProperties.SetName(PauseButton, "Resume live sampling");
            return;
        }

        PauseLabel.Text = "Pause";
        PauseIcon.Data = (Geometry)FindResource("Ico.Pause");
        PauseButton.ToolTip = "Pause live sampling";
        AutomationProperties.SetName(PauseButton, "Pause live sampling");

        if (!_active)
        {
            LivePillText.Text = "IDLE";
            LiveDot.SetResourceReference(Shape.FillProperty, "Text.Faint");
        }
        else if (_live.At == default)
        {
            LivePillText.Text = "WAITING";
            LiveDot.SetResourceReference(Shape.FillProperty, "Text.Muted");
        }
        else
        {
            LivePillText.Text = "LIVE";
            LiveDot.SetResourceReference(Shape.FillProperty, "Success.Brush");
        }
    }

    private void UpdateMetricTiles()
    {
        TileCpuValue.Text = _live.CpuText;
        TileMemValue.Text = _live.RamText;
        TileGpuValue.Text = _live.GpuText;
        TileDiskValue.Text = _live.DiskText;

        SetGauge(TileCpuRing, _live.Cpu);
        SetGauge(TileMemRing, _live.RamPercent);
        SetGauge(TileGpuRing, _live.Gpu);
        SetGauge(TileDiskRing, _live.DiskPercent);

        TileCpuNote.Text = _live.At == default
            ? "Waiting for a sample"
            : "Total load across all cores";

        TileMemNote.Text = _live.RamTotalBytes > 0
            ? _live.RamBytesText
            : _specs is not null && !IsNa(_specs.RamTotalGb)
                ? $"Installed: {_specs.RamTotalGb.Trim()}"
                : "n/a";

        TileGpuNote.Text = _live.At == default
            ? "Waiting for a sample"
            : double.IsNaN(_live.Gpu)
                ? "Not reported by this PC"
                : "Graphics engine utilisation";

        TileDiskNote.Text = _live.DiskTotalBytes > 0
            ? _live.DiskBytesText
            : _specs is not null && !IsNa(_specs.StorageSummary)
                ? _specs.StorageSummary.Trim()
                : "n/a";
    }

    private static void SetGauge(RingGauge ring, double value)
    {
        ring.Value = double.IsNaN(value) ? 0 : Math.Clamp(value, 0, 100);
    }

    private void UpdateHardware()
    {
        if (_specs is null)
        {
            HwCpuName.Text = "n/a";
            HwCpuNote.Text = "Core count n/a";
            HwGpuName.Text = "n/a";
            HwRamTotal.Text = "n/a";
            HwRamNote.Text = "Physical memory";
        }
        else
        {
            HwCpuName.Text = ValueOrNa(_specs.CpuName);
            HwCpuNote.Text = _specs.CpuCores > 0 && _specs.CpuThreads > 0
                ? $"{_specs.CpuCores} cores · {_specs.CpuThreads} threads"
                : "Core count n/a";
            HwGpuName.Text = ValueOrNa(_specs.GpuName);
            HwRamTotal.Text = ValueOrNa(_specs.RamTotalGb);
            HwRamNote.Text = _live.RamTotalBytes > 0
                ? $"In use: {_live.RamBytesText}"
                : "Physical memory reported by Windows";
        }

        HwCpuTemp.Text = TemperatureText(_live.CpuTempC);
        HwGpuTemp.Text = TemperatureText(_live.GpuTempC);

        if (_live.DiskTotalBytes > 0)
        {
            HwDiskSummary.Text = $"{LiveSnapshot.FormatBytes(_live.DiskTotalBytes)} total · {_live.DiskRoot}";
            HwDiskNote.Text = _live.DiskBytesText;
        }
        else if (_specs is not null && !IsNa(_specs.StorageSummary))
        {
            HwDiskSummary.Text = _specs.StorageSummary.Trim();
            HwDiskNote.Text = "Free space reported by Windows";
        }
        else
        {
            HwDiskSummary.Text = "n/a";
            HwDiskNote.Text = "Free space reported by Windows";
        }

        var temps = (!double.IsNaN(_live.CpuTempC) ? 1 : 0) + (!double.IsNaN(_live.GpuTempC) ? 1 : 0);
        SensorPillText.Text = temps switch
        {
            0 => "TEMPS N/A",
            1 => "1 TEMP READING",
            _ => "2 TEMP READINGS"
        };
        SensorPill.Style = (Style)FindResource(temps > 0 ? "PillAccent" : "Pill");
    }

    private void RenderChart()
    {
        var gpu = _showGpu;
        var values = gpu ? _gpuHistory : _cpuHistory;
        var current = gpu ? _live.Gpu : _live.Cpu;
        var accentKey = gpu ? "Gpu.Brush" : "Accent.Brush";
        var fillKey = gpu ? "Gpu.ChartFill" : "Accent.ChartFill";

        CpuTab.IsChecked = !gpu;
        GpuTab.IsChecked = gpu;

        ChartValue.Text = double.IsNaN(current) ? "n/a" : $"{current:F0}%";
        ChartUnit.Text = gpu ? "GPU LOAD" : "CPU LOAD";
        ChartSeriesName.Text = gpu ? "Graphics utilisation" : "Processor load";
        ChartSeriesHint.Text = gpu
            ? "Graphics engine utilisation, when the driver reports it."
            : "Total processor time across all cores.";

        SeriesRing.SetResourceReference(RingGauge.ArcBrushProperty, accentKey);
        SeriesSpark.SetResourceReference(Sparkline.StrokeProperty, accentKey);
        SeriesSpark.SetResourceReference(Sparkline.FillProperty, fillKey);
        SeriesRing.Value = double.IsNaN(current) ? 0 : Math.Clamp(current, 0, 100);

        SeriesSpark.Values = values.ToArray();
        var valid = values.Where(value => !double.IsNaN(value)).ToList();

        var showEmpty = valid.Count < 2;
        ChartEmpty.Visibility = showEmpty ? Visibility.Visible : Visibility.Collapsed;
        if (showEmpty)
        {
            ChartEmpty.Text = !_active
                ? "Open Performance to start collecting live samples."
                : _paused
                    ? "Monitoring is paused. Press Resume to continue."
                    : _live.At == default
                        ? "Waiting for the first live sample."
                        : gpu && double.IsNaN(_live.Gpu)
                            ? "This PC did not report graphics utilisation. The reading stays n/a."
                            : double.IsNaN(current)
                                ? "This PC has not reported this reading yet."
                                : "Collecting live samples — the chart draws after two readings.";
        }

        if (valid.Count == 0)
        {
            SeriesStats.Text = "Peak n/a · Average n/a";
        }
        else if (valid.Count == 1)
        {
            SeriesStats.Text = $"Peak {valid[0]:F0}% · Average needs more samples";
        }
        else
        {
            SeriesStats.Text = $"Peak {valid.Max():F0}% · Average {valid.Average():F0}% · {valid.Count} samples";
        }
    }

    private static void Append(List<double> history, double value)
    {
        history.Add(value);
        if (history.Count > HistoryCapacity)
            history.RemoveRange(0, history.Count - HistoryCapacity);
    }

    private static string TemperatureText(double value) =>
        double.IsNaN(value) ? "n/a" : $"{value:F0} °C";

    private static string ValueOrNa(string? raw) => IsNa(raw) ? "n/a" : raw!.Trim();

    private static bool IsNa(string? raw) =>
        string.IsNullOrWhiteSpace(raw) || string.Equals(raw.Trim(), "n/a", StringComparison.OrdinalIgnoreCase);

    // ---------------------------------------------------------------- actions --

    private void Pause_Click(object sender, RoutedEventArgs e)
    {
        _paused = !_paused;
        UpdateLiveState();
        RenderChart();
        PauseChanged?.Invoke(_paused);
    }

    private void CpuTab_Click(object sender, RoutedEventArgs e)
    {
        _showGpu = false;
        RenderChart();
    }

    private void GpuTab_Click(object sender, RoutedEventArgs e)
    {
        _showGpu = true;
        RenderChart();

        if (_live.At != default && double.IsNaN(_live.Gpu))
            ToastRequested?.Invoke("This PC did not report GPU utilisation. The reading stays n/a.", false);
    }
}
