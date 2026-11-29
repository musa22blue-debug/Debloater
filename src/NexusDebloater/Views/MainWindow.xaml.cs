using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.IO;
using System.Windows;
using System.Windows.Input;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using NexusDebloater.Controls;
using NexusDebloater.Models;
using NexusDebloater.Services.Catalog;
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

    public MainWindow()
    {
        InitializeComponent();
        for (var i = 0; i < HistoryLength; i++)
        {
            _cpuHistory[i] = double.NaN;
            _gpuHistory[i] = double.NaN;
        }

        SourceInitialized += (_, _) => NativeBlur.Apply(this);

        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _timer.Tick += OnTick;

        RestoreGeometry();
        Closed += (_, _) => SaveGeometry();

        PreviewKeyDown += (_, e) =>
        {
            if (e.Key == Key.R && Keyboard.Modifiers == ModifierKeys.Control)
            {
                Rescan_Click(this, new RoutedEventArgs());
                e.Handled = true;
            }
        };

        Loaded += OnLoaded;
        SizeChanged += (_, _) => DrawChart();
        Closed += (_, _) =>
        {
            _timer.Stop();
            _metrics.Dispose();
            _gpu.Dispose();
        };
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        ApplyIdentity();
        ShowPage("Home", FindNavButton("Home"));
        AnimateEntrance();

        _metrics.Open();
        UpdateMetrics();
        DrawChart();

        await ScanAsync();

        _timer.Start();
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
            if (parts.Length != 4) return;

            if (!double.TryParse(parts[0], out var w) || !double.TryParse(parts[1], out var h) ||
                !double.TryParse(parts[2], out var l) || !double.TryParse(parts[3], out var t)) return;
            if (w < MinWidth || h < MinHeight) return;
            if (l + w < 80 || t + h < 80) return;
            if (l > SystemParameters.VirtualScreenWidth - 80 || t > SystemParameters.VirtualScreenHeight - 80) return;

            Width = w; Height = h; Left = l; Top = t;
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
            File.WriteAllText(GeometryFile, $"{bounds.Width},{bounds.Height},{bounds.Left},{bounds.Top}");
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

    private async Task ScanAsync()
    {
        if (_scanning) return;
        _scanning = true;
        ScoreLastScan.Text = "scanning...";

        try
        {
            var specs = await Task.Run(SystemDetector.Detect);
            ApplySpecs(specs);
        }
        catch (Exception ex)
        {
            ScoreLastScan.Text = "failed";
            ScoreGrade.Text = "SCAN ERROR";
            OtherDesc.Text = ex.Message;
        }
        finally
        {
            _scanning = false;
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
            HealthFreeBar.Value = free;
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
            HealthStartupBar.Value = Math.Clamp(100 - count * 3d, 0, 100);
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
            HealthServicesBar.Value = count <= 150 ? 100 : Math.Clamp(100 - (count - 150) * 0.5, 0, 100);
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
            HealthAppsBar.Value = count <= 80 ? 100 : Math.Clamp(100 - (count - 80) * 0.3, 0, 100);
        }
        else
        {
            HealthAppsText.Text = "n/a";
            HealthAppsBar.Value = 0;
        }

        score = Math.Clamp(score, 0, 1000);

        ScoreValue.Text = score.ToString("N0");
        AnimateValue(ScoreBar, score);
        ScoreGrade.Text = Grade(score);
        ScoreAreas.Text = areas == 0 ? "None" : areas.ToString("N0");
        SidebarScoreText.Text = $"{score:N0} / 1,000";
    }

    private static readonly CubicEase EaseOut = new() { EasingMode = EasingMode.EaseOut };

    private static void AnimateValue(ProgressBar bar, double value)
    {
        bar.BeginAnimation(RangeBase.ValueProperty, new DoubleAnimation(value, TimeSpan.FromMilliseconds(700))
        {
            EasingFunction = EaseOut
        });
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

        UpdateGauge(CpuRing, CpuText, CpuSub, _metrics.CpuLoad, "CPU usage");
        if (!double.IsNaN(_metrics.CpuLoad))
        {
            CpuText.Text = $"{_metrics.CpuLoad:F0}%";
            PushCpu(_metrics.CpuLoad);
        }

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
        ChartValue.Text = double.IsNaN(reading) ? "n/a" : $"{reading:F0}%";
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
            UpdateChartReadout();
            DrawChart();
        }
        finally
        {
            _chipSync = false;
        }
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
        await ScanAsync();
        ShowToast($"Rescan complete - score {ScoreValue.Text}, {ScoreAreas.Text} areas to review");
    }

    private void WhatsNew_Click(object sender, RoutedEventArgs e) =>
        ShowToast("v0.2 - live CPU/RAM/disk, GPU engine counters, real system scan and catalogue");

    private void ShowPage(string title, Button? navButton)
    {
        if (navButton is not null)
        {
            if (_active is NavRow previous) previous.IsActive = false;
            _active = navButton;
            if (navButton is NavRow item) item.IsActive = true;
        }

        CrumbText.Text = title;

        var isHome = title == "Home";
        var isReview = title == "Review";

        Page_Home.Visibility = isHome ? Visibility.Visible : Visibility.Collapsed;
        Page_Review.Visibility = isReview ? Visibility.Visible : Visibility.Collapsed;
        Page_Other.Visibility = isHome || isReview ? Visibility.Collapsed : Visibility.Visible;

        if (!isHome && !isReview)
        {
            OtherTitle.Text = title;
            OtherGlyph.Text = navButton is NavRow nav ? nav.Icon : "\uE713";
            OtherDesc.Text = Describe(title);
        }

        SlideIn(isHome ? Page_Home : isReview ? Page_Review : Page_Other);

        if (isHome) Dispatcher.BeginInvoke(new Action(DrawChart), DispatcherPriority.Loaded);
    }

    /// <summary>Runs the cards in one after another instead of snapping them into place.</summary>
    private void AnimateEntrance()
    {
        FrameworkElement?[] sequence = { HeaderBlock, ScoreHost, GaugeGrid, LowerGrid };

        for (var i = 0; i < sequence.Length; i++)
        {
            var element = sequence[i];
            if (element is null) continue;

            var delay = TimeSpan.FromMilliseconds(i * 70);
            var offset = new TranslateTransform(0, 18);
            element.RenderTransform = offset;
            element.Opacity = 0;

            element.BeginAnimation(OpacityProperty, new DoubleAnimation(1, TimeSpan.FromMilliseconds(300))
            {
                BeginTime = delay, EasingFunction = EaseOut
            });
            offset.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(0, TimeSpan.FromMilliseconds(380))
            {
                BeginTime = delay, EasingFunction = EaseOut
            });
        }
    }

    /// <summary>
    /// Fades and lifts the incoming page. The host keeps its own opacity: fading
    /// the host from zero was what flashed black between tabs.
    /// </summary>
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

    private void ShowToast(string message)
    {
        ToastText.Text = message;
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

    private void Close_Click(object sender, RoutedEventArgs e) => Close();
}
