using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.IO;
using System.Windows;
using System.Windows.Input;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Effects;
using System.Windows.Threading;
using NexusDebloater.Controls;
using NexusDebloater.Models;
using NexusDebloater.Services;
using NexusDebloater.Services.Catalog;
using NexusDebloater.Services.Licensing;
using NexusDebloater.Services.Planning;
using NexusDebloater.Services.Reporting;
using NexusDebloater.Services.Detection;

namespace NexusDebloater.Views;

public partial class MainWindow : Window
{
    private const int HistoryLength = 60;

    private readonly double[] _cpuHistory = new double[HistoryLength];
    private readonly double[] _gpuHistory = new double[HistoryLength];
    private readonly DispatcherTimer _timer;
    private readonly LiveMetrics _metrics = new();
    private readonly GpuMetrics _gpu = new();

    private DispatcherTimer? _toastTimer;
    private Button? _active;
    private int _cpuStart = HistoryLength;
    private int _gpuStart = HistoryLength;
    private int _catalogueCount = -1;
    private bool _showGpu;
    private bool _chipSync;
    private bool _scanning;

    private readonly HardwareSensors _sensors = new();
    private Task _sensorTask = Task.CompletedTask;
    private TrayHost? _tray;
    private SystemSpecs? _specs;
    private IReadOnlyList<StartupEntry> _startup = Array.Empty<StartupEntry>();
    private DebloatPlan? _plan;
    private int _score;
    private int _scoreShown;
    private DispatcherTimer? _scoreTimer;
    private string _grade = "-";
    private bool _loadingDebloat;
    private bool _loadingStartup;
    private bool _startMaximized;

    public MainWindow()
    {
        InitializeComponent();
        for (var i = 0; i < HistoryLength; i++)
        {
            _cpuHistory[i] = double.NaN;
            _gpuHistory[i] = double.NaN;
        }

        SourceInitialized += (_, _) =>
        {
            try { NativeBlur.Apply(this); } catch { }
        };

        // Set from code: a bad image resource must not take the window down at load.
        try { Icon = System.Windows.Media.Imaging.BitmapFrame.Create(new Uri("pack://application:,,,/Assets/nexus.ico")); }
        catch { }

        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _timer.Tick += OnTick;

        try
        {
            _tray = new TrayHost(
            () => Dispatcher.Invoke(() => { Show(); WindowState = WindowState.Normal; Activate(); }),
            () => Dispatcher.Invoke(() => Rescan_Click(this, new RoutedEventArgs())),
            () => Dispatcher.Invoke(Close),
            () => Dispatcher.Invoke(() =>
            {
                LicenseService.Deactivate();
                ShowToast("Licence removed from this device - restart to activate again");
            }));
        }
        catch
        {
            // A missing shell or blocked tray must never stop the dashboard.
            _tray = null;
        }

        RestoreGeometry();
        Closed += (_, _) => SaveGeometry();

        PreviewKeyDown += (_, e) =>
        {
            if (Keyboard.Modifiers == ModifierKeys.Control)
            {
                if (e.Key == Key.R)
                {
                    Rescan_Click(this, new RoutedEventArgs());
                    e.Handled = true;
                }
                else if (e.Key == Key.K)
                {
                    ToggleNavFilter();
                    e.Handled = true;
                }
                else if (e.Key == Key.E)
                {
                    ExportReport_Click(this, new RoutedEventArgs());
                    e.Handled = true;
                }
                else if (e.Key == Key.F && Page_Debloat.Visibility == Visibility.Visible &&
                         NavFilterHost.Visibility != Visibility.Visible)
                {
                    DebloatFilter.Focus();
                    DebloatFilter.SelectAll();
                    e.Handled = true;
                }
            }
            else if (e.Key == Key.F5)
            {
                Rescan_Click(this, new RoutedEventArgs());
                e.Handled = true;
            }
            else if (e.Key == Key.Escape && NavFilterHost.Visibility == Visibility.Visible)
            {
                ToggleNavFilter();
                e.Handled = true;
            }
        };

        StartupLoadingCard.SizeChanged += (_, _) =>
        {
            if (StartupLoadingCard.IsVisible)
                StartShimmer(StartupLoadingCard, StartupShimmerBand, StartupShimmer);
        };
        DebloatLoadingCard.SizeChanged += (_, _) =>
        {
            if (DebloatLoadingCard.IsVisible)
                StartShimmer(DebloatLoadingCard, DebloatShimmerBand, DebloatShimmer);
        };

        Loaded += OnLoaded;
        SizeChanged += (_, _) => DrawChart();
        Closed += (_, _) =>
        {
            _timer.Stop();
            _metrics.Dispose();
            _gpu.Dispose();
            if (_sensorTask.IsCompleted) _sensors.Dispose();
            _tray?.Dispose();
        };
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        ApplyIdentity();
        if (_startMaximized) WindowState = WindowState.Maximized;

        if (AppState.Read("chart") == "gpu")
        {
            _chipSync = true;
            ChipCpu.IsChecked = false;
            ChipGpu.IsChecked = true;
            _showGpu = true;
            _chipSync = false;
        }

        ApplyChartSeriesColor();

        var remembered = AppState.Read("page");
        var startPage = string.IsNullOrWhiteSpace(remembered) ? "Home" : remembered;
        ShowPage(startPage, FindNavButton(startPage));

        _metrics.Open();

        // Driver-level sensor open holds a lock; keep it off the UI thread and
        // never sample through that lock until the open has finished.
        _sensorTask = Task.Run(() => { _sensors.Open(); _sensors.Sample(); });

        UpdateMetrics();
        DrawChart();

        // Live readings keep ticking while the profile scan runs in parallel.
        _timer.Start();

        await ScanAsync();
    }

    // --------------------------------------------------------------- geometry --

    private static string GeometryFile => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NexusDebloater", "window.txt");

    private void RestoreGeometry()
    {
        try
        {
            if (!File.Exists(GeometryFile)) return;
            var parts = File.ReadAllText(GeometryFile).Split(',');
            if (parts.Length < 4) return;

            if (!double.TryParse(parts[0], out var w) || !double.TryParse(parts[1], out var h) ||
                !double.TryParse(parts[2], out var l) || !double.TryParse(parts[3], out var t)) return;
            if (w < MinWidth || h < MinHeight) return;
            if (l + w < 80 || t + h < 80) return;
            if (l > SystemParameters.VirtualScreenWidth - 80 || t > SystemParameters.VirtualScreenHeight - 80) return;

            Width = w; Height = h; Left = l; Top = t;
            _startMaximized = parts.Length >= 5 &&
                              string.Equals(parts[4].Trim(), "max", StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            // A corrupt geometry file must never block startup.
        }
    }

    private void SaveGeometry()
    {
        try
        {
            var bounds = WindowState == WindowState.Normal ? new Rect(Left, Top, Width, Height) : RestoreBounds;
            if (bounds.Width < MinWidth) return;

            Directory.CreateDirectory(Path.GetDirectoryName(GeometryFile)!);
            var state = WindowState == WindowState.Maximized ? "max" : "normal";
            File.WriteAllText(GeometryFile, $"{bounds.Width},{bounds.Height},{bounds.Left},{bounds.Top},{state}");
        }
        catch
        {
        }
    }

    // --------------------------------------------------------------- identity --

    private void ApplyIdentity()
    {
        var elevated = IsElevated();
        var user = Environment.UserName;

        UserNameText.Text = user;
        UserRoleText.Text = elevated ? "Administrator" : "Standard user";
        UserInitialText.Text = string.IsNullOrEmpty(user) ? "N" : user[..1].ToUpperInvariant();
        SessionUser.Text = $"{user} ({(elevated ? "elevated" : "not elevated")})";
        SessionDomain.Text = "Checking...";

        var key = LicenseService.ActivatedKey();
        SessionLicence.Text = string.IsNullOrWhiteSpace(key) || key.Length < 10
            ? "Not activated on this device"
            : $"Activated \u00b7 {key[..5]}-\u00b7\u00b7\u00b7\u00b7\u00b7-{key[^5..]}";
        SessionLicence.Foreground = (System.Windows.Media.Brush)(TryFindResource(
            string.IsNullOrWhiteSpace(key) ? "Text.Muted" : "Text.Secondary") ?? System.Windows.Media.Brushes.Gray);
    }

    private static bool IsElevated()
    {
        try
        {
            using var identity = System.Security.Principal.WindowsIdentity.GetCurrent();
            var principal = new System.Security.Principal.WindowsPrincipal(identity);
            return principal.IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
        }
        catch
        {
            return false;
        }
    }

    // ------------------------------------------------------------------- scan --

    private async Task<bool> ScanAsync()
    {
        if (_scanning) return true;
        _scanning = true;

        // The score is the one card whose content arrives asynchronously; let it
        // breathe while the real read happens instead of sitting on a dead dash.
        SetRescanBusy(true);
        ScoreLastScan.Text = "scanning...";
        ScoreLastScan.ToolTip = null;
        ScoreGrade.Text = "SCANNING";
        ScoreValue.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0.4, TimeSpan.FromMilliseconds(520))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        });
        HealthStateText.Text = "reading profile…";
        HealthStateText.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0.35, TimeSpan.FromMilliseconds(420))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        });
        PulseHealthBars(true);

        try
        {
            var specs = await Task.Run(SystemDetector.Detect);
            _specs = specs;
            ApplySpecs(specs);
            return true;
        }
        catch (Exception ex)
        {
            ScoreLastScan.Text = "failed";
            ScoreLastScan.ToolTip = ex.Message;
            ScoreGrade.Text = "SCAN ERROR";
            return false;
        }
        finally
        {
            _scanning = false;
            ScoreValue.BeginAnimation(OpacityProperty, null);
            ScoreValue.Opacity = 1;
            HealthStateText.BeginAnimation(OpacityProperty, null);
            HealthStateText.Opacity = 1;
            HealthStateText.Text = _specs is null ? "unavailable" : "heuristic";
            PulseHealthBars(false);
            SetRescanBusy(false);
        }
    }

    private void ApplySpecs(SystemSpecs specs)
    {
        SessionWindows.Text = specs.BuildNumber > 0
            ? $"{TrimEdition(specs.WindowsEdition)}, build {specs.BuildNumber}"
            : TrimEdition(specs.WindowsEdition);

        SessionCpu.Text = string.IsNullOrWhiteSpace(specs.CpuName) ? "Not detected" : specs.CpuName;
        SessionGpu.Text = string.IsNullOrWhiteSpace(specs.GpuName) ? "Not detected" : specs.GpuName;
        SessionMemory.Text = string.IsNullOrWhiteSpace(specs.RamTotalGb) ? "Not detected" : $"{specs.RamTotalGb} installed";
        SessionCpu.ToolTip = $"{specs.CpuName}\n{specs.CpuCores} cores / {specs.CpuThreads} threads";

        SessionDomain.Text = specs.IsDomainJoined
            ? "Domain joined - group policy may override changes"
            : "Not domain joined";

        ScoreLastScan.Text = $"{specs.ScannedAt:HH:mm}";
        ReviewSubtitle.Text = $"Measured on {Environment.MachineName} at {specs.ScannedAt:HH:mm}";

        SetBadge("App Optimizer", specs.InstalledAppCount >= 0 ? specs.InstalledAppCount.ToString("N0") : "n/a");
        SetBadge("Services", specs.RunningServiceCount >= 0 ? specs.RunningServiceCount.ToString("N0") : "n/a");

        ReviewApps.Text = specs.InstalledAppCount >= 0
            ? $"{specs.InstalledAppCount:N0} packages detected (Appx + winget)"
            : "Package scan unavailable";
        ReviewServices.Text = specs.RunningServiceCount >= 0
            ? $"{specs.RunningServiceCount:N0} services currently running"
            : "Service scan unavailable";
        ReviewDisk.Text = specs.StorageSummary;

        if (_catalogueCount < 0)
        {
            try
            {
                var root = AppCatalogue.TryFindVendorRoot();
                if (root is not null) _catalogueCount = AppCatalogue.Load(root).Count;
            }
            catch
            {
                _catalogueCount = -1;
            }
        }

        ReviewCatalogue.Text = _catalogueCount >= 0
            ? $"{_catalogueCount:N0} entries in the bundled Win11Debloat catalogue"
            : "Catalogue not found next to the app";
        SetBadge("Debloating", _catalogueCount >= 0 ? _catalogueCount.ToString("N0") : "n/a");

        ComputeScore(specs);
    }

    /// <summary>
    /// Deliberately simple, documented heuristic: 1000 minus penalties for the
    /// signals we can actually measure. It never invents data, only weights it.
    /// </summary>
    private void ComputeScore(SystemSpecs specs)
    {
        var score = 1000;
        var areas = 0;

        if (!double.IsNaN(_metrics.DiskUsedPercent))
        {
            var used = _metrics.DiskUsedPercent;
            if (used > 90) { score -= 150; areas++; }
            else if (used > 80) { score -= 80; areas++; }
            else if (used > 70) { score -= 30; areas++; }

            var free = Math.Clamp(100 - used, 0, 100);
            HealthFreeText.Text = $"{free:F0}% free";
            AnimateValue(HealthFreeBar, free);
        }
        else
        {
            HealthFreeText.Text = "n/a";
            HealthFreeBar.Value = 0;
        }

        if (specs.StartupEntryCount >= 0)
        {
            var count = specs.StartupEntryCount;
            if (count > 25) { score -= 120; areas++; }
            else if (count > 15) { score -= 60; areas++; }
            else if (count > 8) { score -= 20; areas++; }

            HealthStartupText.Text = $"{count:N0} entries";
            AnimateValue(HealthStartupBar, Math.Clamp(100 - count * 3d, 0, 100));
        }
        else
        {
            HealthStartupText.Text = "n/a";
            HealthStartupBar.Value = 0;
        }

        if (specs.RunningServiceCount >= 0)
        {
            var count = specs.RunningServiceCount;
            if (count > 300) { score -= 100; areas++; }
            else if (count > 250) { score -= 50; areas++; }

            HealthServicesText.Text = $"{count:N0} running";
            AnimateValue(HealthServicesBar, count <= 150 ? 100 : Math.Clamp(100 - (count - 150) * 0.5, 0, 100));
        }
        else
        {
            HealthServicesText.Text = "n/a";
            HealthServicesBar.Value = 0;
        }

        if (specs.InstalledAppCount >= 0)
        {
            var count = specs.InstalledAppCount;
            if (count > 200) { score -= 60; areas++; }
            else if (count > 120) { score -= 30; areas++; }

            HealthAppsText.Text = $"{count:N0} installed";
            AnimateValue(HealthAppsBar, count <= 80 ? 100 : Math.Clamp(100 - (count - 80) * 0.3, 0, 100));
        }
        else
        {
            HealthAppsText.Text = "n/a";
            HealthAppsBar.Value = 0;
        }

        score = Math.Clamp(score, 0, 1000);

        _score = score;
        _grade = Grade(score);
        AnimateScore(score);
        AnimateValue(ScoreBar, score);
        ScoreGrade.Text = Grade(score);
        ScoreAreas.Text = areas == 0 ? "None" : areas.ToString("N0");
        SidebarScoreText.Text = $"{score:N0} / 1,000";
    }

    private static readonly CubicEase EaseOut = new() { EasingMode = EasingMode.EaseOut };
    private static readonly Brush ErrorAccent = Frozen(Color.FromRgb(0xF0, 0x7A, 0x6A));
    private static readonly Brush ErrorBorder = Frozen(Color.FromRgb(0x5A, 0x2E, 0x27));
    private static readonly Brush ToastBorder = Frozen(Color.FromRgb(0x3A, 0x34, 0x32));

    /// <summary>Counts the headline score up instead of swapping the text in one frame.</summary>
    private void AnimateScore(int target)
    {
        _scoreTimer?.Stop();

        var from = _scoreShown;
        if (from == target)
        {
            ScoreValue.Text = target.ToString("N0");
            return;
        }

        var started = DateTime.Now;
        _scoreTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(16) };
        _scoreTimer.Tick += (_, _) =>
        {
            var t = Math.Clamp((DateTime.Now - started).TotalMilliseconds / 760.0, 0, 1);
            var eased = 1 - Math.Pow(1 - t, 3);
            ScoreValue.Text = ((int)Math.Round(from + (target - from) * eased)).ToString("N0");

            if (t < 1) return;

            _scoreTimer?.Stop();
            _scoreShown = target;
            ScoreValue.Text = target.ToString("N0");
        };
        _scoreTimer.Start();
    }

    private static void AnimateValue(ProgressBar bar, double value)
    {
        bar.BeginAnimation(RangeBase.ValueProperty,
            new DoubleAnimation(bar.Value, value, TimeSpan.FromMilliseconds(700)) { EasingFunction = EaseOut });
    }

    /// <summary>Breathes the health bars while their readings are still being gathered.</summary>
    private void PulseHealthBars(bool on)
    {
        ProgressBar[] bars = { HealthFreeBar, HealthStartupBar, HealthServicesBar, HealthAppsBar };

        foreach (var bar in bars)
        {
            if (on)
            {
                bar.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0.35, TimeSpan.FromMilliseconds(520))
                {
                    AutoReverse = true,
                    RepeatBehavior = RepeatBehavior.Forever
                });
            }
            else
            {
                bar.BeginAnimation(OpacityProperty, null);
                bar.Opacity = 1;
            }
        }
    }

    private static string Grade(int score) => score >= 900 ? "APEX"
        : score >= 780 ? "GOOD"
        : score >= 620 ? "FAIR"
        : "NEEDS WORK";

    private static string TrimEdition(string edition) =>
        string.IsNullOrWhiteSpace(edition) ? "Windows" : edition.Replace("Microsoft ", string.Empty).Trim();

    // ---------------------------------------------------------------- metrics --

    private void OnTick(object? sender, EventArgs e) => UpdateMetrics();

    private void UpdateMetrics()
    {
        _metrics.Sample();
        _gpu.Sample();
        if (_sensorTask.IsCompleted) _sensors.Sample();

        UpdateGauge(CpuRing, CpuText, CpuSub, _metrics.CpuLoad, "CPU usage");
        if (!double.IsNaN(_metrics.CpuLoad))
        {
            CpuText.Text = $"{_metrics.CpuLoad:F0}%";
            PushCpu(_metrics.CpuLoad);
        }

        CpuSub.Text = _sensors.CpuTempC is double cpuTemp ? $"CPU usage \u00b7 {cpuTemp:F0}\u00b0C" : "CPU usage";

        if (double.IsNaN(_metrics.RamUsedPercent))
        {
            MemRing.Value = 0;
            MemText.Text = "n/a";
            MemSub.Text = "Memory info unavailable";
        }
        else
        {
            MemRing.Value = _metrics.RamUsedPercent;
            MemText.Text = $"{ToGb(_metrics.RamUsedBytes):F1}GB";
            MemSub.Text = $"{ToGb(_metrics.RamUsedBytes):F1} / {ToGb(_metrics.RamTotalBytes):F1} GB";
        }

        if (double.IsNaN(_metrics.DiskUsedPercent))
        {
            DiskRing.Value = 0;
            DiskText.Text = "n/a";
            DiskSub.Text = "Drive info unavailable";
        }
        else
        {
            DiskRing.Value = _metrics.DiskUsedPercent;
            DiskText.Text = $"{ToGb((ulong)_metrics.DiskUsedBytes):F0} GB";
            DiskSub.Text = $"{ToGb((ulong)_metrics.DiskUsedBytes):F0} / {ToGb((ulong)_metrics.DiskTotalBytes):F0} GB used";
        }

        if (!double.IsNaN(_gpu.Utilization)) PushGpu(_gpu.Utilization);

        UpdateChartReadout();
        DrawChart();
    }

    private static void UpdateGauge(RingGauge ring, TextBlock value, TextBlock caption, double reading, string captionText)
    {
        if (double.IsNaN(reading))
        {
            ring.Value = 0;
            value.Text = "n/a";
            caption.Text = "unavailable";
            return;
        }

        ring.Value = reading;
        value.Text = $"{reading:F0}%";
        caption.Text = captionText;
    }

    private static double ToGb(ulong bytes) => bytes / 1024d / 1024d / 1024d;

    private static Brush Frozen(Color color)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        return brush;
    }

    private void PushCpu(double value)
    {
        Array.Copy(_cpuHistory, 1, _cpuHistory, 0, HistoryLength - 1);
        _cpuHistory[^1] = value;
        if (_cpuStart > 0) _cpuStart--;
    }

    private void PushGpu(double value)
    {
        Array.Copy(_gpuHistory, 1, _gpuHistory, 0, HistoryLength - 1);
        _gpuHistory[^1] = value;
        if (_gpuStart > 0) _gpuStart--;
    }

    private void UpdateChartReadout()
    {
        if (ChartValue is null) return;

        var reading = _showGpu ? _gpu.Utilization : _metrics.CpuLoad;
        var temp = _showGpu ? _sensors.GpuTempC : _sensors.CpuTempC;

        ChartValue.Text = double.IsNaN(reading)
            ? "n/a"
            : temp is double t ? $"{reading:F0}% \u00b7 {t:F0}\u00b0C" : $"{reading:F0}%";
    }

    private void DrawChart()
    {
        if (ChartLine is null || ChartFill is null) return;
        if (ChartLine.Parent is not FrameworkElement host) return;

        double w = host.ActualWidth, h = host.ActualHeight;
        if (w < 20 || h < 20) return;

        var data = _showGpu ? _gpuHistory : _cpuHistory;
        var first = _showGpu ? _gpuStart : _cpuStart;

        var line = new PointCollection(HistoryLength);
        var fill = new PointCollection(HistoryLength + 2);

        var samples = HistoryLength - first;
        if (samples < 1)
        {
            ChartLine.Points = line;
            ChartFill.Points = fill;
            return;
        }

        var span = Math.Max(1, HistoryLength - 1 - first);
        for (var i = first; i < HistoryLength; i++)
        {
            var value = double.IsNaN(data[i]) ? double.NaN : Math.Clamp(data[i], 0, 100);
            if (double.IsNaN(value))
            {
                // A gap in the series: break the polyline instead of drawing a false 0%.
                if (line.Count > 0)
                {
                    fill.Add(new Point(line[^1].X, h));
                    line.Add(new Point(line[^1].X, line[^1].Y));
                }

                continue;
            }

            var point = new Point((i - first) / span * w, h - value / 100.0 * h);
            line.Add(point);
            fill.Add(point);
        }

        if (line.Count > 0)
        {
            // Close the area down to the baseline, starting from the first sample:
            // anchoring at x = 0 drew a red wall down the left edge of the chart.
            fill.Insert(0, new Point(line[0].X, h));
            fill.Add(new Point(line[^1].X, h));
        }

        ChartLine.Points = line;
        ChartFill.Points = fill;
    }

    // ----------------------------------------------------------------- chips --

    private void Chip_Checked(object sender, RoutedEventArgs e)
    {
        if (_chipSync || ChipCpu is null || ChipGpu is null) return;
        if (sender is not ToggleButton chip) return;

        _chipSync = true;
        try
        {
            _showGpu = ReferenceEquals(chip, ChipGpu);
            ChipCpu.IsChecked = !_showGpu;
            ChipGpu.IsChecked = _showGpu;
            AppState.Write("chart", _showGpu ? "gpu" : "cpu");
            ApplyChartSeriesColor();
            UpdateChartReadout();
            DrawChart();
        }
        finally
        {
            _chipSync = false;
        }
    }

    /// <summary>Moves the chart line, fill and glow to the colour of the selected series.</summary>
    private void ApplyChartSeriesColor()
    {
        if (ChartLine is null || ChartFill is null) return;

        var line = TryFindResource(_showGpu ? "Gpu.Brush" : "Accent.Brush") as Brush;
        var fill = TryFindResource(_showGpu ? "Gpu.ChartFill" : "Accent.ChartFill") as Brush;
        if (line is not null) ChartLine.Stroke = line;
        if (fill is not null) ChartFill.Fill = fill;

        ChartLine.Effect = new DropShadowEffect
        {
            Color = _showGpu ? Color.FromRgb(0x3F, 0xA9, 0xF5) : Color.FromRgb(0xFF, 0x3B, 0x21),
            BlurRadius = 10,
            ShadowDepth = 0,
            Opacity = 0.55
        };
    }

    // ------------------------------------------------------------- navigation --

    private void Nav_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button b) ShowPage(b.Content?.ToString() ?? "Home", b);
    }

    private void GoToPage_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not Button b) return;
        var target = b.Tag?.ToString() ?? "Home";
        ShowPage(target, FindNavButton(target));
    }

    private void Home_Click(object sender, RoutedEventArgs e) => ShowPage("Home", FindNavButton("Home"));

    private async void Rescan_Click(object sender, RoutedEventArgs e)
    {
        if (_scanning) return;

        var ok = await ScanAsync();
        if (ok)
        {
            var areas = ScoreAreas.Text;
            var summary = areas == "None"
                ? "nothing flagged"
                : $"{areas} area{(areas == "1" ? string.Empty : "s")} to review";
            ShowToast($"Rescan complete - score {_score:N0} - {summary}");
        }
        else
        {
            ShowToast("Rescan failed - see the log for details", true);
        }
    }

    private void SetRescanBusy(bool busy)
    {
        RescanButton.IsHitTestVisible = !busy;
        if (RescanLabel is not null) RescanLabel.Text = busy ? "Scanning" : "Rescan";
        if (RescanSpinner is null || RescanSpin is null) return;

        RescanSpinner.Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
        RescanSpin.BeginAnimation(RotateTransform.AngleProperty, busy
            ? new DoubleAnimation(0, 360, TimeSpan.FromSeconds(0.85)) { RepeatBehavior = RepeatBehavior.Forever }
            : null);
    }

    private void SidebarScore_Click(object sender, MouseButtonEventArgs e) =>
        ShowPage("Home", FindNavButton("Home"));

    private void CopySession_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            var lines = new[]
            {
                "Nexus Tweaking Utility - session summary",
                $"Score: {_score:N0}/1000 ({ScoreGrade.Text})",
                $"Windows: {SessionWindows.Text}",
                $"CPU: {SessionCpu.Text}",
                $"GPU: {SessionGpu.Text}",
                $"Memory: {SessionMemory.Text}",
                $"User: {SessionUser.Text}",
                $"Policy: {SessionDomain.Text}",
                $"Licence: {SessionLicence.Text}"
            };

            Clipboard.SetText(string.Join(Environment.NewLine, lines));
            ShowToast("Session summary copied to the clipboard");
        }
        catch (Exception ex)
        {
            ShowToast("Could not copy: " + ex.Message, true);
        }
    }

    private void WhatsNew_Click(object sender, RoutedEventArgs e) =>
        ShowToast("v0.3 - animated splash, shimmer loading, smooth scroll, richer cards");

    private void ShowPage(string title, Button? navButton)
    {
        if (navButton is not null)
        {
            if (_active is NavRow previous) previous.IsActive = false;
            _active = navButton;
            if (navButton is NavRow item) item.IsActive = true;
        }

        CrumbText.Text = title;
        CrumbText.BeginAnimation(OpacityProperty, new DoubleAnimation(0.2, 1, TimeSpan.FromMilliseconds(190))
        {
            EasingFunction = EaseOut, FillBehavior = FillBehavior.Stop
        });
        var crumbOffset = new TranslateTransform(0, -3);
        CrumbText.RenderTransform = crumbOffset;
        crumbOffset.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(0, TimeSpan.FromMilliseconds(220))
        {
            EasingFunction = EaseOut
        });

        var isHome = title == "Home";
        var isReview = title == "Review";
        var isDebloat = title == "Debloating";
        var isStartup = title == "Startup";
        var isOther = !isHome && !isReview && !isDebloat && !isStartup;

        Page_Home.Visibility = isHome ? Visibility.Visible : Visibility.Collapsed;
        Page_Review.Visibility = isReview ? Visibility.Visible : Visibility.Collapsed;
        Page_Debloat.Visibility = isDebloat ? Visibility.Visible : Visibility.Collapsed;
        Page_Startup.Visibility = isStartup ? Visibility.Visible : Visibility.Collapsed;
        Page_Other.Visibility = isOther ? Visibility.Visible : Visibility.Collapsed;

        // Don't keep a shimmer ticking on a page nobody is looking at; resume it on return.
        if (!isStartup) StopShimmer(StartupShimmer);
        else if (StartupLoadingCard.Visibility == Visibility.Visible)
            StartShimmer(StartupLoadingCard, StartupShimmerBand, StartupShimmer);

        if (!isDebloat) StopShimmer(DebloatShimmer);
        else if (DebloatLoadingCard.Visibility == Visibility.Visible)
            StartShimmer(DebloatLoadingCard, DebloatShimmerBand, DebloatShimmer);

        // A page opened while the previous one was scrolled halfway down should start at its own top.
        SmoothScroll.Cancel(PageScroll);
        PageScroll.ScrollToTop();

        if (isOther)
        {
            OtherTitle.Text = title;
            OtherGlyph.Text = navButton is NavRow nav ? nav.Icon : "\uE713";
            OtherDesc.Text = Describe(title);
        }

        AppState.Write("page", title);

        var page = isHome ? Page_Home : isReview ? Page_Review : isDebloat ? Page_Debloat : isStartup ? Page_Startup : Page_Other;
        SlideIn(page);
        if (!isHome) StaggerChildren(page);

        if (isHome) Dispatcher.BeginInvoke(new Action(DrawChart), DispatcherPriority.Loaded);
        if (isStartup) _ = LoadStartupAsync();
        if (isDebloat) _ = LoadDebloatAsync();
    }

    /// <summary>Called once the splash has handed over, so the cascade is actually seen.</summary>
    public void PlayIntro()
    {
        AnimateEntrance();
        AnimateSidebar();
    }

    private void AnimateSidebar()
    {
        var offset = new TranslateTransform(-14, 0);
        NavList.RenderTransform = offset;
        NavList.Opacity = 0;

        NavList.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(360))
        {
            BeginTime = TimeSpan.FromMilliseconds(50), EasingFunction = EaseOut
        });
        offset.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(0, TimeSpan.FromMilliseconds(430))
        {
            BeginTime = TimeSpan.FromMilliseconds(50), EasingFunction = EaseOut
        });
    }

    /// <summary>
    /// Fade + rise helper. Cards own a scale transform for hover motion, so the
    /// offset is appended to whatever transform is already there instead of
    /// replacing it (or skipping the animation entirely).
    /// </summary>
    private static void RiseIn(FrameworkElement element, TimeSpan delay, bool scaleIn = false)
    {
        try
        {
            element.Opacity = 0;
            element.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(260))
            {
                BeginTime = delay, EasingFunction = EaseOut
            });

            var offset = FindOffset(element.RenderTransform);
            if (offset is null)
            {
                offset = new TranslateTransform(0, scaleIn ? 18 : 12);
                AttachTransform(element, offset);
            }

            element.RenderTransformOrigin = new Point(0.5, 0.5);

            if (scaleIn)
            {
                var grow = new ScaleTransform(0.996, 0.996);
                AttachTransform(element, grow);
                grow.BeginAnimation(ScaleTransform.ScaleXProperty,
                    new DoubleAnimation(1, TimeSpan.FromMilliseconds(460)) { BeginTime = delay, EasingFunction = EaseOut });
                grow.BeginAnimation(ScaleTransform.ScaleYProperty,
                    new DoubleAnimation(1, TimeSpan.FromMilliseconds(460)) { BeginTime = delay, EasingFunction = EaseOut });
            }

            offset.BeginAnimation(TranslateTransform.YProperty,
                new DoubleAnimation(scaleIn ? 18 : 12, 0, TimeSpan.FromMilliseconds(360))
                {
                    BeginTime = delay, EasingFunction = EaseOut
                });
        }
        catch
        {
            // Entrance motion is cosmetic; it must never block navigation.
        }
    }

    private static void AttachTransform(FrameworkElement element, Transform transform)
    {
        var current = element.RenderTransform;
        if (current is null || ReferenceEquals(current, Transform.Identity))
        {
            element.RenderTransform = transform;
            return;
        }

        if (current is TransformGroup { IsFrozen: false } group)
        {
            group.Children.Add(transform);
            return;
        }

        element.RenderTransform = new TransformGroup { Children = { current, transform } };
    }

    private static TranslateTransform? FindOffset(Transform? transform)
    {
        if (transform is TranslateTransform direct) return direct;
        if (transform is not TransformGroup group) return null;

        foreach (var child in group.Children)
        {
            if (FindOffset(child) is { } found) return found;
        }

        return null;
    }

    /// <summary>Runs the cards in one after another instead of snapping them into place.</summary>
    private void AnimateEntrance()
    {
        FrameworkElement?[] sequence = { HeaderBlock, ScoreHost, GaugeGrid, LowerGrid };

        for (var i = 0; i < sequence.Length; i++)
        {
            if (sequence[i] is { } element) RiseIn(element, TimeSpan.FromMilliseconds(i * 70), scaleIn: true);
        }
    }

    /// <summary>Cards on the inner pages rise in one after another instead of appearing at once.</summary>
    private static void StaggerChildren(StackPanel page)
    {
        for (var i = 0; i < page.Children.Count; i++)
        {
            if (page.Children[i] is FrameworkElement child)
                RiseIn(child, TimeSpan.FromMilliseconds(i * 45));
        }
    }

    private static void SlideIn(FrameworkElement page)
    {
        var offset = new TranslateTransform(0, 12);
        page.RenderTransform = offset;
        page.Opacity = 1;
        page.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220))
        {
            EasingFunction = EaseOut, FillBehavior = FillBehavior.Stop
        });
        offset.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(12, 0, TimeSpan.FromMilliseconds(260))
        {
            EasingFunction = EaseOut
        });
    }

    private static string Describe(string title) => title switch
    {
        "Debloating" => "The Win11Debloat catalogue is bundled and parsed (see Review), but no removal is wired yet. When the engine lands, this page will list every removable package with its recommendation.",
        "Services" => "Service and scheduled-task tweaks will live here. The dashboard already counts running services, so you can see the effect of a change.",
        "Storage Cleaner" => "The Review page shows real used and free space on the system drive. Cleanup targets will be listed here once the engine is wired in.",
        "System Restore" => "Restore points and registry backups will be created and listed here. Nothing on this page changes your system today.",
        _ => "This section is a placeholder. Live data currently covers the dashboard, the system scan and the bundled debloat catalogue."
    };

    private void SetBadge(string label, string text)
    {
        foreach (var button in EnumerateButtons(NavList))
        {
            if (button is NavRow item && item.Content?.ToString() == label)
                item.Badge = text;
        }
    }

    private Button? FindNavButton(string title)
    {
        foreach (var button in EnumerateButtons(NavList))
        {
            if (string.Equals(button.Content?.ToString(), title, StringComparison.OrdinalIgnoreCase))
                return button;
        }

        return null;
    }

    private static IEnumerable<Button> EnumerateButtons(DependencyObject root)
    {
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(root); i++)
        {
            var child = VisualTreeHelper.GetChild(root, i);
            if (child is Button button) yield return button;
            foreach (var nested in EnumerateButtons(child)) yield return nested;
        }
    }

    // ------------------------------------------------------------------ toast --

    private void ShowToast(string message, bool error = false)
    {
        var accent = error ? ErrorAccent : (Brush)FindResource("Accent.Brush");
        ToastText.Text = message;
        ToastGlyph.Text = error ? "\uE783" : "\uE73E";
        ToastGlyph.Foreground = accent;
        ToastAccent.Background = accent;
        Toast.BorderBrush = error ? ErrorBorder : ToastBorder;
        Toast.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(180))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        });
        ToastTx.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(16, 0, TimeSpan.FromMilliseconds(220))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        });

        _toastTimer?.Stop();
        _toastTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2.8) };
        _toastTimer.Tick += (_, _) =>
        {
            _toastTimer?.Stop();
            Toast.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(260)));
            ToastTx.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(0, 16, TimeSpan.FromMilliseconds(260)));
        };
        _toastTimer.Start();
    }

    // ----------------------------------------------------------------- chrome --

    private void Minimize_Click(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;

    private void Maximize_Click(object sender, RoutedEventArgs e) =>
        WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;

    // ----------------------------------------------------------- nav filter --

    private void NavSearch_Click(object sender, RoutedEventArgs e) => ToggleNavFilter();

    private void ToggleNavFilter()
    {
        var showing = NavFilterHost.Visibility != Visibility.Visible;
        NavFilterHost.Visibility = showing ? Visibility.Visible : Visibility.Collapsed;
        NavSearchButton.Visibility = showing ? Visibility.Collapsed : Visibility.Visible;

        if (showing)
        {
            NavFilterHost.Opacity = 0;
            NavFilterHost.BeginAnimation(OpacityProperty,
                new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(140)) { EasingFunction = EaseOut });
            NavFilter.Text = string.Empty;
            NavFilter.Focus();
        }
        else
        {
            NavFilter.Text = string.Empty;
            FilterNav(string.Empty);
            NavList.Focus();
        }
    }

    private void NavFilter_TextChanged(object sender, TextChangedEventArgs e) => FilterNav(NavFilter.Text);

    private void FilterNav(string query)
    {
        foreach (var button in EnumerateButtons(NavList))
        {
            if (button is not NavRow row) continue;
            var label = row.Content?.ToString() ?? string.Empty;
            row.Visibility = string.IsNullOrWhiteSpace(query) ||
                             label.Contains(query, StringComparison.OrdinalIgnoreCase)
                ? Visibility.Visible
                : Visibility.Collapsed;
        }
    }

    // --------------------------------------------------------------- startup --

    private async Task LoadStartupAsync()
    {
        if (StartupSubtitle is null || _loadingStartup) return;
        _loadingStartup = true;
        StartupSubtitle.Text = "Reading startup entries...";

        var firstLoad = StartupList.ItemsSource is null;
        if (firstLoad) SetStartupLoading(true);

        try
        {
            _startup = await Task.Run(StartupInventory.Read);
            StartupList.ItemsSource = _startup;
            StartupEmpty.Visibility = _startup.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

            var disabled = _startup.Count(e => !e.Enabled);
            var broken = _startup.Count(e => !e.TargetExists);
            StartupSubtitle.Text = $"{_startup.Count:N0} entries \u00b7 {disabled:N0} disabled \u00b7 {broken:N0} pointing at a missing target";
        }
        catch (Exception ex)
        {
            StartupSubtitle.Text = "Startup inventory unavailable: " + ex.Message;
            StartupEmpty.Visibility = Visibility.Visible;
        }
        finally
        {
            _loadingStartup = false;
            if (firstLoad) SetStartupLoading(false);
        }
    }

    private void SetStartupLoading(bool loading)
    {
        if (StartupLoadingCard is null || StartupListCard is null) return;
        StartupLoadingCard.Visibility = loading ? Visibility.Visible : Visibility.Collapsed;
        StartupListCard.Visibility = loading ? Visibility.Collapsed : Visibility.Visible;

        if (loading) StartShimmer(StartupLoadingCard, StartupShimmerBand, StartupShimmer);
        else StopShimmer(StartupShimmer);
    }

    private async void RefreshStartup_Click(object sender, RoutedEventArgs e) => await LoadStartupAsync();

    // --------------------------------------------------------------- debloat --

    private async Task LoadDebloatAsync()
    {
        if (_loadingDebloat || DebloatSubtitle is null) return;
        _loadingDebloat = true;
        DebloatSubtitle.Text = "Scanning installed packages...";

        var firstLoad = _plan is null;
        if (firstLoad) SetDebloatLoading(true);

        try
        {
            _plan = await Task.Run(DebloatPlanner.Build);

            if (_plan.Error is not null)
            {
                DebloatSubtitle.Text = _plan.Error;
                DebloatList.ItemsSource = null;
                DebloatEmpty.Text = _plan.Error;
                DebloatEmpty.Visibility = Visibility.Visible;
                return;
            }

            DebloatCatalogue.Text = _plan.CatalogueSize.ToString("N0");
            DebloatMatches.Text = _plan.Matches.Count.ToString("N0");
            DebloatRecommended.Text = _plan.Matches.Count(m => m.SelectedByDefault).ToString("N0");
            ApplyDebloatFilter();
        }
        catch (Exception ex)
        {
            DebloatSubtitle.Text = "Package scan failed: " + ex.Message;
        }
        finally
        {
            _loadingDebloat = false;
            if (firstLoad) SetDebloatLoading(false);
        }
    }

    private void SetDebloatLoading(bool loading)
    {
        if (DebloatLoadingCard is null || DebloatContent is null) return;
        DebloatLoadingCard.Visibility = loading ? Visibility.Visible : Visibility.Collapsed;
        DebloatContent.Visibility = loading ? Visibility.Collapsed : Visibility.Visible;

        if (loading) StartShimmer(DebloatLoadingCard, DebloatShimmerBand, DebloatShimmer);
        else StopShimmer(DebloatShimmer);
    }

    /// <summary>
    /// Sweeps the highlight across the whole skeleton card, whatever its width,
    /// and only while that card is actually on screen.
    /// </summary>
    private static void StartShimmer(FrameworkElement card, FrameworkElement band, TranslateTransform offset)
    {
        var width = Math.Max(640, card.ActualWidth);
        var bandWidth = band.ActualWidth > 0 ? band.ActualWidth : 260;
        offset.BeginAnimation(TranslateTransform.XProperty,
            new DoubleAnimation(-bandWidth - 40, width + 40, TimeSpan.FromMilliseconds(1900))
            {
                RepeatBehavior = RepeatBehavior.Forever
            });
    }

    private static void StopShimmer(TranslateTransform offset) =>
        offset.BeginAnimation(TranslateTransform.XProperty, null);

    private async void RefreshDebloat_Click(object sender, RoutedEventArgs e) => await LoadDebloatAsync();

    private void DebloatFilter_TextChanged(object sender, TextChangedEventArgs e)
    {
        if (DebloatFilterHint is null || DebloatFilter is null) return;

        DebloatFilterHint.Visibility = DebloatFilter.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed;
        ApplyDebloatFilter();
    }

    private void ApplyDebloatFilter()
    {
        if (_plan is null || DebloatList is null) return;

        var query = DebloatFilter?.Text.Trim() ?? string.Empty;
        IEnumerable<DebloatCandidate> source = _plan.Matches;

        if (query.Length > 0)
        {
            source = source.Where(m =>
                m.Name.Contains(query, StringComparison.CurrentCultureIgnoreCase) ||
                m.AppId.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                m.Recommendation.Contains(query, StringComparison.CurrentCultureIgnoreCase));
        }

        var shown = source.ToList();
        DebloatList.ItemsSource = shown;

        DebloatEmpty.Text = _plan.Matches.Count == 0
            ? "No installed apps match the catalogue."
            : "No apps match that filter.";
        DebloatEmpty.Visibility = shown.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

        DebloatSubtitle.Text = query.Length == 0
            ? $"{_plan.Matches.Count:N0} installed apps match the bundled catalogue \u00b7 preview only"
            : $"{shown.Count:N0} of {_plan.Matches.Count:N0} matches shown \u00b7 preview only";
    }

    // ---------------------------------------------------------------- export --

    private void ExportReport_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            var dialog = new SaveReportDialog($"nexus-report-{DateTime.Now:yyyyMMdd-HHmm}") { Owner = this };
            if (dialog.ShowDialog() != true || dialog.SavedPath.Length == 0) return;

            var snapshot = BuildSnapshot();
            var isMarkdown = dialog.SavedPath.EndsWith(".md", StringComparison.OrdinalIgnoreCase);
            var content = isMarkdown ? ReportExporter.ToMarkdown(snapshot) : ReportExporter.ToHtml(snapshot);

            File.WriteAllText(dialog.SavedPath, content, new System.Text.UTF8Encoding(false));
            ShowToast(isMarkdown ? "Markdown report exported" : "HTML report exported - opens in Chrome");

            if (!isMarkdown)
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(dialog.SavedPath) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            ShowToast("Export failed: " + ex.Message, true);
        }
    }

    private ReportSnapshot BuildSnapshot()
    {
        var specs = _specs;
        return new ReportSnapshot(
            DateTime.Now,
            Environment.MachineName,
            specs is null ? "Unknown" : TrimEdition(specs.WindowsEdition) + (specs.BuildNumber > 0 ? $", build {specs.BuildNumber}" : ""),
            specs?.CpuName ?? "Unknown",
            specs?.GpuName ?? "Unknown",
            specs?.RamTotalGb ?? "Unknown",
            _score,
            _grade,
            Fix(_metrics.CpuLoad),
            Fix(_gpu.Utilization),
            _sensors.CpuTempC,
            _sensors.GpuTempC,
            Fix(_metrics.RamUsedPercent),
            Fix(_metrics.DiskUsedPercent),
            specs?.StorageSummary ?? "-",
            specs?.RunningServiceCount ?? -1,
            specs?.InstalledAppCount ?? -1,
            _startup.Count,
            _startup,
            _plan?.Matches ?? Array.Empty<DebloatCandidate>(),
            _plan?.CatalogueSize ?? 0);
    }

    private static double? Fix(double value) => double.IsNaN(value) ? null : value;

    private void Close_Click(object sender, RoutedEventArgs e) => Close();
}
