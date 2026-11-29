using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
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
    private readonly DispatcherTimer _timer;
    private readonly LiveMetrics _metrics = new();
    private DispatcherTimer? _toastTimer;
    private Button? _active;
    private int _historyStart = HistoryLength;
    private int _catalogueCount = -1;
    private bool _scanning;

    public MainWindow()
    {
        InitializeComponent();
        for (var i = 0; i < HistoryLength; i++) _cpuHistory[i] = double.NaN;

        SourceInitialized += (_, _) => NativeBlur.Apply(this);

        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _timer.Tick += OnTick;

        Loaded += OnLoaded;
        SizeChanged += (_, _) => DrawChart();
        Closed += (_, _) => { _timer.Stop(); _metrics.Dispose(); };
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        ApplyIdentity();
        ShowPage("Home", FindNavButton("Home"));

        _metrics.Open();
        UpdateMetrics();
        DrawChart();

        await ScanAsync();

        _timer.Start();
    }

    // --------------------------------------------------------------- identity --

    private void ApplyIdentity()
    {
        var elevated = IsElevated();

        UserNameText.Text = Environment.UserName;
        UserRoleText.Text = elevated ? "Administrator" : "Standard user";
        MachineNameText.Text = Environment.MachineName;

        SessionUser.Text = Environment.UserName;
        SessionRole.Text = elevated ? "Elevated (admin token)" : "Not elevated";
        SessionMachine.Text = Environment.MachineName;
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
        ScanStatus.Text = "Scanning system...";

        try
        {
            var specs = await Task.Run(SystemDetector.Detect);
            ApplySpecs(specs);
        }
        catch (Exception ex)
        {
            ScanStatus.Text = "Scan failed: " + ex.Message;
        }
        finally
        {
            _scanning = false;
        }
    }

    private void ApplySpecs(SystemSpecs specs)
    {
        SysEdition.Text = TrimEdition(specs.WindowsEdition);
        SysVersion.Text = specs.BuildNumber > 0
            ? $"Build {specs.BuildNumber} | {specs.Architecture}"
            : specs.Architecture;

        SysApps.Text = Count(specs.InstalledAppCount);
        SysStartup.Text = Count(specs.StartupEntryCount);
        SysServices.Text = Count(specs.RunningServiceCount);

        SysCpu.Text = specs.CpuName;
        SysCpu.ToolTip = $"{specs.CpuCores} cores / {specs.CpuThreads} threads";
        SysGpu.Text = specs.GpuName;
        SysGpu.ToolTip = specs.GpuName;
        SysRam.Text = specs.RamTotalGb;
        SysStorage.Text = specs.StorageSummary;

        SessionDomain.Text = specs.IsDomainJoined
            ? "Domain joined - group policy may override changes"
            : "Not domain joined";

        ScanStatus.Text = $"Scanned {specs.ScannedAt:HH:mm:ss}";
        ReviewSubtitle.Text = $"Measured on {Environment.MachineName} at {specs.ScannedAt:HH:mm}";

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
    }

    private static string Count(int value) => value >= 0 ? value.ToString("N0") : "n/a";

    private static string TrimEdition(string edition) =>
        string.IsNullOrWhiteSpace(edition) ? "Windows" : edition.Replace("Microsoft ", string.Empty).Trim();

    // ---------------------------------------------------------------- metrics --

    private void OnTick(object? sender, EventArgs e) => UpdateMetrics();

    private void UpdateMetrics()
    {
        _metrics.Sample();

        var cpu = _metrics.CpuLoad;
        if (double.IsNaN(cpu))
        {
            CpuRing.Value = 0;
            CpuText.Text = "n/a";
            CpuSub.Text = "CPU counter unavailable";
            ChartValue.Text = "n/a";
        }
        else
        {
            CpuRing.Value = cpu;
            CpuText.Text = $"{cpu:F0}%";
            CpuSub.Text = "CPU usage";
            ChartValue.Text = $"{cpu:F0}%";
            PushCpu(cpu);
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
            MemSub.Text = $"{ToGb(_metrics.RamUsedBytes):F1} / {ToGb(_metrics.RamTotalBytes):F1} GB used";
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

        DrawChart();
    }

    private static double ToGb(ulong bytes) => bytes / 1024d / 1024d / 1024d;

    private void PushCpu(double value)
    {
        Array.Copy(_cpuHistory, 1, _cpuHistory, 0, HistoryLength - 1);
        _cpuHistory[^1] = value;
        if (_historyStart > 0) _historyStart--;
    }

    private void DrawChart()
    {
        if (ChartLine.Parent is not FrameworkElement host) return;

        double w = host.ActualWidth, h = host.ActualHeight;
        if (w < 20 || h < 20) return;

        var line = new PointCollection(HistoryLength);
        var fill = new PointCollection(HistoryLength + 2) { new Point(0, h) };

        var first = _historyStart;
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
            var value = double.IsNaN(_cpuHistory[i]) ? 0 : Math.Clamp(_cpuHistory[i], 0, 100);
            var point = new Point((i - first) / span * w, h - value / 100.0 * h);
            line.Add(point);
            fill.Add(point);
        }

        fill.Add(new Point(w, h));
        ChartLine.Points = line;
        ChartFill.Points = fill;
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

    private async void Rescan_Click(object sender, RoutedEventArgs e)
    {
        await ScanAsync();
        ShowToast($"Rescan complete - {SysApps.Text} packages, {SysServices.Text} services");
    }

    private void ShowPage(string title, Button? navButton)
    {
        if (navButton is not null)
        {
            if (_active is not null)
            {
                _active.ClearValue(BackgroundProperty);
                _active.ClearValue(ForegroundProperty);
                _active.FontWeight = FontWeights.Normal;
            }

            _active = navButton;
            navButton.Background = (Brush)FindResource("Surface.Active");
            navButton.Foreground = Brushes.White;
            navButton.FontWeight = FontWeights.SemiBold;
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
            OtherGlyph.Text = navButton?.Tag?.ToString() ?? "\uE713";
            OtherDesc.Text = Describe(title);
        }

        PageHost.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(230))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        });

        if (isHome) Dispatcher.BeginInvoke(new Action(DrawChart), DispatcherPriority.Loaded);
    }

    private static string Describe(string title) => title switch
    {
        "Debloating" => "The app catalogue is bundled and parsed (see Review), but no removal is wired yet. When the engine lands, this page will list every removable package with its recommendation.",
        "Services" => "Service and scheduled-task tweaks will live here. The dashboard already reports how many services are running, so you can see the effect of a change.",
        "Storage Cleaner" => "The Review page shows real used/free space on the system drive. Cleanup targets will be listed here once the engine is wired in.",
        "System Restore" => "Restore points and registry backups will be created and listed here. Nothing on this page changes your system today.",
        _ => "This section is a placeholder. Live data currently covers the dashboard, the system scan and the bundled debloat catalogue."
    };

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
        _toastTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2.6) };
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
