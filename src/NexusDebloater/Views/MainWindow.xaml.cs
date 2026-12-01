using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Linq;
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
    private readonly HardwareSampler _sampler = new();
    private readonly ObservableCollection<ResourceRow> _resourceRows = new();
    private readonly ResourceSampler _resourceSampler = new();
    private readonly Dictionary<string, NavRow> _navRows = new(StringComparer.OrdinalIgnoreCase);

    private DispatcherTimer? _toastTimer;
    private Button? _active;
    private int _catalogueCount = -1;
    private bool _showGpu;
    private bool _chipSync;
    private bool _scanning;

    private bool _samplingActive;
    private bool _chartQueued;
    private TrayHost? _tray;
    private SystemSpecs? _specs;
    private IReadOnlyList<StartupEntry> _startup = Array.Empty<StartupEntry>();
    private bool _startupLoaded;
    private DateTime _startupLoadedAt;
    private DebloatPlan? _plan;
    private DateTime _debloatLoadedAt;
    private int _score;
    private int _scoreShown;
    private DispatcherTimer? _scoreTimer;
    private string _grade = "-";
    private bool _loadingDebloat;
    private bool _loadingStartup;
    private bool _startMaximized;
    private bool _pauseWhenInactive;
    private bool _reduceMotion;
    private bool _preferencesLoading;
    private bool _isWindowActive = true;
    private bool _resourceLoading;
    private bool _hasScannedOnce;
    private int _metricTicks;
    private int _resourceTick;

    public MainWindow()
    {
        InitializeComponent();

        CacheNavRows();
        ApplyPreferences();
        ResourceList.ItemsSource = _resourceRows;

        AppVersionText.Text = "v" + (typeof(MainWindow).Assembly.GetName().Version?.ToString(3) ?? "0.5.0");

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

        Activated += (_, _) =>
        {
            _isWindowActive = true;
            UpdateSamplingState();
        };
        Deactivated += (_, _) =>
        {
            _isWindowActive = false;
            UpdateSamplingState();
        };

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
        SizeChanged += (_, _) => QueueChartDraw();
        Closed += (_, _) =>
        {
            _timer.Stop();
            _scoreTimer?.Stop();
            _toastTimer?.Stop();
            StartupList.ItemsSource = null;
            DebloatList.ItemsSource = null;
            ResourceList.ItemsSource = null;
            _resourceRows.Clear();
            _startup = Array.Empty<StartupEntry>();
            _plan = null;
            _specs = null;
            InstalledAppScanner.ClearCache();
            _sampler.Dispose();
            _metrics.Dispose();
            _tray?.Dispose();
            AppState.Flush();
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
        UpdateMetrics();
        DrawChart();

        // Paint the last real profile immediately; the scan below replaces it.
        ApplyCachedProfile();
        AnnounceUpdate();

        IsVisibleChanged += (_, _) => UpdateSamplingState();
        StateChanged += (_, _) => UpdateSamplingState();

        _sampler.Start();
        UpdateSamplingState();

        // Prefer dispatcher idle so the first frame paints and queued input runs,
        // but never let a permanently busy dispatcher postpone the profile scan
        // forever: after 1.2 s, start it anyway.
        var idle = Dispatcher.InvokeAsync(() => { }, DispatcherPriority.ApplicationIdle).Task;
        await Task.WhenAny(idle, Task.Delay(1200));
        if (!IsVisible || _hasScannedOnce) return;

        // Live readings keep ticking while the profile scan runs in parallel.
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

    /// <summary>A previous real scan makes the first frame useful instead of empty.</summary>
    private void ApplyCachedProfile()
    {
        var cached = ScanCache.Load();
        if (cached is null) return;

        _specs = cached;
        ApplySpecs(cached);
        ScoreLastScan.Text = $"cached {cached.ScannedAt:HH:mm}";
    }

    private void AnnounceUpdate()
    {
        var version = typeof(MainWindow).Assembly.GetName().Version?.ToString(3) ?? "0.5.0";
        if (AppState.Read("seenVersion") == version) return;

        AppState.Write("seenVersion", version);
        ShowToast($"v{version} is ready - open What's New for the release log");
    }

    // ---------------------------------------------------------------- hardware --

    /// <summary>
    /// Pauses live sampling and chart drawing when the window is hidden, minimized,
    /// or (by preference) not the active window.
    /// </summary>
    private bool ShouldSample =>
        IsVisible && WindowState != WindowState.Minimized &&
        (!_pauseWhenInactive || _isWindowActive);

    private void UpdateSamplingState()
    {
        var active = ShouldSample;
        _sampler.Paused = !active;
        UpdateLivePill(active);

        if (active)
        {
            if (_samplingActive) return;

            _samplingActive = true;
            ResetHistory();
            _timer.Start();
            UpdateMetrics();
            QueueChartDraw();
            RestartLoadingMotion();
            RestoreVisiblePageLists();
        }
        else
        {
            _samplingActive = false;
            _timer.Stop();
            _scoreTimer?.Stop();

            // Do not leave a half-counted score or an infinite skeleton sweep
            // running while the user is looking at another window.
            _scoreShown = _score;
            if (_specs is not null) ScoreValue.Text = _score.ToString("N0");
            StopShimmer(StartupShimmer);
            StopShimmer(DebloatShimmer);

            // Release generated row containers while the user is in another
            // window. The compact plan/startup data stays for reports and is
            // rebound immediately on return. The ten Resources rows are small
            // enough to keep, avoiding a blank table on return.
            if (StartupList is not null) StartupList.ItemsSource = null;
            if (DebloatList is not null) DebloatList.ItemsSource = null;

            if (RescanSpinner is not null && RescanSpin is not null)
            {
                RescanSpinner.Visibility = Visibility.Collapsed;
                RescanSpin.BeginAnimation(RotateTransform.AngleProperty, null);
            }
        }
    }

    private void RestoreVisiblePageLists()
    {
        if (Page_Startup.Visibility == Visibility.Visible)
        {
            if (_startupLoaded)
            {
                ApplyStartupSummary();
                BindStartupList();
            }
            else if (!_loadingStartup)
            {
                _ = LoadStartupAsync();
            }
        }

        if (Page_Debloat.Visibility == Visibility.Visible)
        {
            if (_plan is { Error: null }) ApplyDebloatFilter();
            else
            {
                if (_plan is { Error: not null } failed) ShowDebloatError(failed.Error);
                if (!_loadingDebloat) _ = LoadDebloatAsync();
            }
        }

        if (Page_Resources.Visibility == Visibility.Visible) _ = LoadResourcesAsync();
    }

    private void UpdateLivePill(bool active)
    {
        if (LiveLabel is null || LiveDot is null || LivePill is null) return;

        LiveLabel.Text = active ? "LIVE" : "PAUSED";
        LiveLabel.Foreground = (Brush?)TryFindResource(active ? "Text.Secondary" : "Text.Muted")
                               ?? Brushes.Gray;
        LiveDot.Fill = (Brush?)TryFindResource(active ? "Green.Brush" : "Text.Muted")
                       ?? Brushes.Gray;
        LivePill.ToolTip = active
            ? "Live readings refresh every second; monitoring pauses when Nexus is minimized or in the background"
            : "Monitoring is paused while another window is active. Focus Nexus to resume; change this in Settings.";
    }

    private void RestartLoadingMotion()
    {
        if (_reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation) return;

        if (Page_Startup.Visibility == Visibility.Visible &&
            StartupLoadingCard.Visibility == Visibility.Visible)
            StartShimmer(StartupLoadingCard, StartupShimmerBand, StartupShimmer);

        if (Page_Debloat.Visibility == Visibility.Visible &&
            DebloatLoadingCard.Visibility == Visibility.Visible)
            StartShimmer(DebloatLoadingCard, DebloatShimmerBand, DebloatShimmer);

        if (_scanning) SetRescanBusy(true);
    }

    /// <summary>Clears the 60 s window after a pause so the line never fakes continuity.</summary>
    private void ResetHistory()
    {
        for (var i = 0; i < HistoryLength; i++)
        {
            _cpuHistory[i] = double.NaN;
            _gpuHistory[i] = double.NaN;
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
        _hasScannedOnce = true;

        // The score card labels the real scan state; no opacity loop runs while
        // WMI and PowerShell are working in the background.
        var hasProfile = _specs is not null;
        var cachedAt = _specs?.ScannedAt;
        SetRescanBusy(true);
        ScoreLastScan.Text = cachedAt is DateTime at ? $"cached {at:HH:mm}" : "scanning...";
        ScoreLastScan.ToolTip = hasProfile ? "Refreshing - the visible profile is from the cached scan" : null;
        ScoreGrade.Text = "SCANNING";
        HealthStateText.Text = hasProfile ? "refreshing profile…" : "reading profile…";
        ScoreValue.Opacity = 1;
        HealthStateText.Opacity = 1;

        try
        {
            var specs = await Task.Run(SystemDetector.Detect);

            // A rescan can run from the tray while the live timer is paused;
            // score the disk as it is now, not as it was when the window hid.
            _metrics.Sample();

            _specs = specs;
            ApplySpecs(specs);

            // Write the cache off the UI thread; it is only a warm-start aid.
            _ = Task.Run(() => ScanCache.Save(specs));
            return true;
        }
        catch (Exception ex)
        {
            // With no previous profile, replace the transient "Detecting…"
            // placeholders with an explicit unavailable state.
            if (_specs is null) ShowUnavailableProfile();

            ScoreLastScan.Text = "failed";
            ScoreLastScan.ToolTip = _specs is null
                ? ex.Message
                : $"Refresh failed: {ex.Message}\nShowing the previous profile from {_specs.ScannedAt:HH:mm}.";
            ScoreGrade.Text = "SCAN ERROR";
            return false;
        }
        finally
        {
            _scanning = false;
            ScoreValue.Opacity = 1;
            HealthStateText.Opacity = 1;
            HealthStateText.Text = _specs is null ? "unavailable" : "heuristic";
            SetRescanBusy(false);
        }
    }

    private void ShowUnavailableProfile()
    {
        SessionWindows.Text = "n/a";
        SessionCpu.Text = "n/a";
        SessionGpu.Text = "n/a";
        SessionMemory.Text = "n/a";
        SessionCpu.ToolTip = "Processor details unavailable";
        SessionDomain.Text = "Domain status unavailable";
        ReviewDisk.Text = "n/a";
        ReviewApps.Text = "Package scan unavailable";
        ReviewServices.Text = "Service scan unavailable";
    }

    private void ApplySpecs(SystemSpecs specs)
    {
        var edition = string.IsNullOrWhiteSpace(specs.WindowsEdition) || specs.WindowsEdition == "n/a"
            ? "n/a"
            : TrimEdition(specs.WindowsEdition);
        SessionWindows.Text = specs.BuildNumber > 0 && edition != "n/a"
            ? $"{edition}, build {specs.BuildNumber}"
            : edition;

        SessionCpu.Text = string.IsNullOrWhiteSpace(specs.CpuName) ? "n/a" : specs.CpuName;
        SessionGpu.Text = string.IsNullOrWhiteSpace(specs.GpuName) ? "n/a" : specs.GpuName;
        SessionMemory.Text = string.IsNullOrWhiteSpace(specs.RamTotalGb) || specs.RamTotalGb == "n/a"
            ? "n/a"
            : $"{specs.RamTotalGb} installed";
        SessionCpu.ToolTip = specs.CpuCores > 0 && specs.CpuThreads > 0
            ? $"{specs.CpuName}\n{specs.CpuCores} cores / {specs.CpuThreads} threads"
            : "Processor details unavailable";

        SessionDomain.Text = specs.IsDomainJoined switch
        {
            true => "Domain joined - group policy may override changes",
            false => "Not domain joined",
            null => "Domain status unavailable"
        };

        ScoreLastScan.Text = $"{specs.ScannedAt:HH:mm}";
        // A successful refresh replaces the "cached profile" failure hint.
        ScoreLastScan.ToolTip = null;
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
            SetBarValue(HealthFreeBar, 0);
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
            SetBarValue(HealthStartupBar, 0);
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
            SetBarValue(HealthServicesBar, 0);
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
            SetBarValue(HealthAppsBar, 0);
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
        if (_reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation || !ShouldSample || from == target)
        {
            _scoreShown = target;
            ScoreValue.Text = target.ToString("N0");
            return;
        }

        var started = DateTime.Now;
        _scoreTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(33) };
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

    private static void SetBarValue(ProgressBar bar, double value)
    {
        bar.BeginAnimation(RangeBase.ValueProperty, null);
        bar.Value = value;
    }

    private void AnimateValue(ProgressBar bar, double value)
    {
        if (_reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation || !ShouldSample)
        {
            SetBarValue(bar, value);
            return;
        }

        bar.BeginAnimation(RangeBase.ValueProperty,
            new DoubleAnimation(bar.Value, value, TimeSpan.FromMilliseconds(700)) { EasingFunction = EaseOut });
    }

    private static string Grade(int score) => score >= 900 ? "APEX"
        : score >= 780 ? "GOOD"
        : score >= 620 ? "FAIR"
        : "NEEDS WORK";

    private static string TrimEdition(string edition) =>
        string.IsNullOrWhiteSpace(edition) ? "Windows" : edition.Replace("Microsoft ", string.Empty).Trim();

    // ---------------------------------------------------------------- metrics --

    private void OnTick(object? sender, EventArgs e)
    {
        UpdateMetrics();

        if (Page_Resources.Visibility == Visibility.Visible && ++_resourceTick % 3 == 0)
            _ = LoadResourcesAsync();
    }

    private void UpdateMetrics()
    {
        if (!IsVisible || WindowState == WindowState.Minimized) return;

        _metrics.Sample();
        var hardware = _sampler.Latest;

        // Animate the first two live samples as an entrance, then snap the rings.
        // A fresh 700 ms arc every second is continuous composition work for no
        // extra information.
        var animateRing = !_reduceMotion && _metricTicks < 2;
        _metricTicks++;
        CpuRing.Animate = animateRing;
        MemRing.Animate = animateRing;
        DiskRing.Animate = animateRing;

        UpdateGauge(CpuRing, CpuText, CpuSub, _metrics.CpuLoad, "CPU usage");
        if (!double.IsNaN(_metrics.CpuLoad)) CpuText.Text = $"{_metrics.CpuLoad:F0}%";

        // Push gaps too: a failed sample must not leave a stale line at "now".
        PushCpu(_metrics.CpuLoad);

        CpuSub.Text = double.IsNaN(_metrics.CpuLoad)
            ? "CPU readings unavailable"
            : double.IsNaN(hardware.CpuTempC)
                ? "CPU usage"
                : $"CPU usage \u00b7 {hardware.CpuTempC:F0}\u00b0C";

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

        PushGpu(hardware.GpuUtilization);

        UpdateChartReadout();
        QueueChartDraw();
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
    }

    private void PushGpu(double value)
    {
        Array.Copy(_gpuHistory, 1, _gpuHistory, 0, HistoryLength - 1);
        _gpuHistory[^1] = value;
    }

    private void UpdateChartReadout()
    {
        if (ChartValue is null) return;

        var hardware = _sampler.Latest;
        var reading = _showGpu ? hardware.GpuUtilization : _metrics.CpuLoad;
        var temp = _showGpu ? hardware.GpuTempC : hardware.CpuTempC;

        ChartValue.Text = double.IsNaN(reading)
            ? "n/a"
            : !double.IsNaN(temp)
                ? $"{reading:F0}% \u00b7 {temp:F0}\u00b0C"
                : $"{reading:F0}%";
    }

    /// <summary>Queues one chart redraw at render priority instead of drawing per event/tick.</summary>
    private void QueueChartDraw()
    {
        if (_chartQueued || !IsVisible || WindowState == WindowState.Minimized) return;
        if (Page_Home is null || Page_Home.Visibility != Visibility.Visible) return;

        _chartQueued = true;
        Dispatcher.BeginInvoke(new Action(() =>
        {
            _chartQueued = false;
            if (IsVisible && Page_Home.Visibility == Visibility.Visible) DrawChart();
        }), DispatcherPriority.Render);
    }

    private void DrawChart()
    {
        if (ChartLine is null || ChartFill is null || ChartDot is null) return;
        if (Page_Home is null || Page_Home.Visibility != Visibility.Visible) return;
        if (ChartLine.Parent is not FrameworkElement host) return;

        double w = host.ActualWidth, h = host.ActualHeight;
        if (w < 20 || h < 20) return;

        var data = _showGpu ? _gpuHistory : _cpuHistory;

        var lineGeometry = new PathGeometry();
        var fillGeometry = new PathGeometry();
        var run = new List<Point>();
        Point? last = null;

        void FinishRun()
        {
            if (run.Count == 0) return;

            // Each contiguous run is its own figure, so a missing sample is a real
            // break in the chart instead of a false connection across the gap.
            if (run.Count > 1)
            {
                var lineFigure = new PathFigure { StartPoint = run[0], IsClosed = false };
                var lineSegment = new PolyLineSegment();
                for (var i = 1; i < run.Count; i++) lineSegment.Points.Add(run[i]);
                lineFigure.Segments.Add(lineSegment);
                lineGeometry.Figures.Add(lineFigure);
            }

            var fillFigure = new PathFigure { StartPoint = new Point(run[0].X, h), IsClosed = true };
            var fillSegment = new PolyLineSegment();
            foreach (var point in run) fillSegment.Points.Add(point);
            fillSegment.Points.Add(new Point(run[^1].X, h));
            fillFigure.Segments.Add(fillSegment);
            fillGeometry.Figures.Add(fillFigure);

            run.Clear();
        }

        // The array is ordered oldest -> newest, so index 59 is "now" on the
        // right edge. Leading NaNs stay empty instead of shifting the series.
        for (var i = 0; i < HistoryLength; i++)
        {
            var value = double.IsNaN(data[i]) ? double.NaN : Math.Clamp(data[i], 0, 100);
            if (double.IsNaN(value))
            {
                FinishRun();
                continue;
            }

            var point = new Point(i / (double)(HistoryLength - 1) * w, h - value / 100.0 * h);
            run.Add(point);
            last = point;
        }

        FinishRun();

        ChartLine.Data = lineGeometry;
        ChartFill.Data = fillGeometry;

        if (last is Point newest)
        {
            // Keep the newest tip fully inside the plot, even at the newest edge.
            var x = Math.Clamp(newest.X, 4, Math.Max(4, w - 4));
            var y = Math.Clamp(newest.Y, 4, Math.Max(4, h - 4));
            ChartDot.Margin = new Thickness(x - 3.5, y - 3.5, 0, 0);
            ChartDot.Visibility = Visibility.Visible;
        }
        else
        {
            ChartDot.Visibility = Visibility.Collapsed;
        }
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
            QueueChartDraw();
        }
        finally
        {
            _chipSync = false;
        }
    }

    /// <summary>Moves the chart line and fill to the colour of the selected series.</summary>
    private void ApplyChartSeriesColor()
    {
        if (ChartLine is null || ChartFill is null) return;

        var line = TryFindResource(_showGpu ? "Gpu.Brush" : "Accent.Brush") as Brush;
        var fill = TryFindResource(_showGpu ? "Gpu.ChartFill" : "Accent.ChartFill") as Brush;

        if (line is not null)
        {
            ChartLine.Stroke = line;
            if (ChartDot is not null) ChartDot.Fill = line;
        }
        if (fill is not null) ChartFill.Fill = fill;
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

        var animate = busy && !_reduceMotion && System.Windows.SystemParameters.ClientAreaAnimation;
        RescanSpinner.Visibility = animate ? Visibility.Visible : Visibility.Collapsed;
        RescanSpin.BeginAnimation(RotateTransform.AngleProperty, animate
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

    private void WhatsNew_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            new WhatsNewDialog { Owner = this }.ShowDialog();
        }
        catch (Exception ex)
        {
            // A missing style or dialog failure must not shut the app down.
            ShowToast("Could not open the release log: " + ex.Message, true);
        }
    }

    private void ShowPage(string title, Button? navButton)
    {
        if (navButton is not null)
        {
            if (_active is NavRow previous) previous.IsActive = false;
            _active = navButton;
            if (navButton is NavRow item) item.IsActive = true;
        }

        CrumbText.Text = title;
        if (!_reduceMotion && System.Windows.SystemParameters.ClientAreaAnimation)
        {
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
        }
        else
        {
            CrumbText.BeginAnimation(OpacityProperty, null);
            CrumbText.Opacity = 1;
            CrumbText.RenderTransform = null;
        }

        var isHome = title == "Home";
        var isReview = title == "Review";
        var isDebloat = title == "Debloating";
        var isStartup = title == "Startup";
        var isResources = title == "Resources";
        var isSettings = title == "Settings";
        var isOther = !isHome && !isReview && !isDebloat && !isStartup && !isResources && !isSettings;

        Page_Home.Visibility = isHome ? Visibility.Visible : Visibility.Collapsed;
        Page_Review.Visibility = isReview ? Visibility.Visible : Visibility.Collapsed;
        Page_Debloat.Visibility = isDebloat ? Visibility.Visible : Visibility.Collapsed;
        Page_Startup.Visibility = isStartup ? Visibility.Visible : Visibility.Collapsed;
        Page_Resources.Visibility = isResources ? Visibility.Visible : Visibility.Collapsed;
        Page_Settings.Visibility = isSettings ? Visibility.Visible : Visibility.Collapsed;
        Page_Other.Visibility = isOther ? Visibility.Visible : Visibility.Collapsed;

        // A collapsed page keeps its generated row containers alive. Drop them
        // when leaving; the compact data stays available for reports and is
        // rebound immediately when the page is opened again.
        if (!isStartup && StartupList is not null) StartupList.ItemsSource = null;
        if (!isDebloat && DebloatList is not null) DebloatList.ItemsSource = null;

        if (isStartup && _startupLoaded)
        {
            ApplyStartupSummary();
            BindStartupList();
        }
        if (isDebloat)
        {
            if (_plan is { Error: null }) ApplyDebloatFilter();
            else if (_plan is { Error: not null } failed) ShowDebloatError(failed.Error);
        }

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
            OtherWatermark.Text = OtherGlyph.Text;
            OtherDesc.Text = Describe(title);
        }

        AppState.Write("page", title);

        var page = isHome ? Page_Home
            : isReview ? Page_Review
            : isDebloat ? Page_Debloat
            : isStartup ? Page_Startup
            : isResources ? Page_Resources
            : isSettings ? Page_Settings
            : Page_Other;

        if (!_reduceMotion && System.Windows.SystemParameters.ClientAreaAnimation)
        {
            SlideIn(page);
            if (!isHome) StaggerChildren(page);
        }
        else
        {
            page.BeginAnimation(OpacityProperty, null);
            page.Opacity = 1;
            page.RenderTransform = null;
        }

        if (isHome) QueueChartDraw();
        if (isSettings) PopulateSettings();
        if (isStartup) _ = LoadStartupDeferredAsync();
        if (isDebloat) _ = LoadDebloatDeferredAsync();
        if (isResources) _ = LoadResourcesDeferredAsync();
    }

    /// <summary>Called once the splash has handed over, so the cascade is actually seen.</summary>
    public void PlayIntro()
    {
        if (_reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation) return;

        AnimateEntrance();
        AnimateSidebar();
    }

    private void AnimateSidebar()
    {
        if (_reduceMotion) return;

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
            if (!System.Windows.SystemParameters.ClientAreaAnimation) return;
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
        if (_reduceMotion) return;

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
        var scale = new ScaleTransform(0.996, 0.996);
        var offset = new TranslateTransform(0, 12);

        page.RenderTransform = new TransformGroup { Children = { scale, offset } };
        page.RenderTransformOrigin = new Point(0.5, 0.5);
        page.Opacity = 1;

        page.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220))
        {
            EasingFunction = EaseOut, FillBehavior = FillBehavior.Stop
        });
        offset.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(12, 0, TimeSpan.FromMilliseconds(260))
        {
            EasingFunction = EaseOut
        });
        scale.BeginAnimation(ScaleTransform.ScaleXProperty, new DoubleAnimation(1, TimeSpan.FromMilliseconds(300))
        {
            EasingFunction = EaseOut
        });
        scale.BeginAnimation(ScaleTransform.ScaleYProperty, new DoubleAnimation(1, TimeSpan.FromMilliseconds(300))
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
        _ => "This section is a placeholder. Live data currently covers the dashboard, the system scan, Resources and the bundled debloat catalogue."
    };

    // ---------------------------------------------------------------- resources --

    private async Task LoadStartupDeferredAsync()
    {
        await Task.Delay(360);
        if (Page_Startup.Visibility != Visibility.Visible || !ShouldSample) return;

        if (_startupLoaded)
        {
            ApplyStartupSummary();
            BindStartupList();
        }
        else
        {
            await LoadStartupAsync();
        }
    }

    private async Task LoadDebloatDeferredAsync()
    {
        await Task.Delay(520);
        if (Page_Debloat.Visibility != Visibility.Visible || !ShouldSample) return;

        // Rebind the existing plan instead of re-running PowerShell and winget
        // every time the user returns to the page. Refresh still rebuilds it.
        if (_plan is { Error: null }) ApplyDebloatFilter();
        else await LoadDebloatAsync();
    }

    private async Task LoadResourcesDeferredAsync()
    {
        await Task.Delay(280);
        if (Page_Resources.Visibility == Visibility.Visible && ShouldSample) await LoadResourcesAsync();
    }

    private async void RefreshResources_Click(object sender, RoutedEventArgs e) => await LoadResourcesAsync();

    private async Task LoadResourcesAsync()
    {
        if (_resourceLoading || Page_Resources.Visibility != Visibility.Visible) return;
        _resourceLoading = true;
        ResourceEmpty.Text = "Reading the process table…";
        ResourceEmptyHost.Visibility = Visibility.Visible;

        try
        {
            var snapshot = await Task.Run(_resourceSampler.Sample);
            if (Page_Resources.Visibility != Visibility.Visible || !ShouldSample) return;

            _resourceRows.Clear();
            foreach (var row in snapshot.Rows) _resourceRows.Add(row);

            ResourceEmpty.Text = snapshot.Rows.Count == 0 ? "No process data available." : string.Empty;
            ResourceEmptyHost.Visibility = snapshot.Rows.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            ResProcesses.Text = snapshot.ProcessDataAvailable
                ? snapshot.ProcessCount.ToString("N0")
                : "n/a";
            ResSelf.Text = snapshot.SelfMemoryBytes is long selfBytes
                ? $"{selfBytes / 1024d / 1024d:F0} MB"
                : "n/a";

            var total = _metrics.RamTotalBytes;
            var used = _metrics.RamUsedBytes;
            if (total == 0)
            {
                ResMemory.Text = "n/a";
                ResAvailable.Text = "n/a";
            }
            else
            {
                ResMemory.Text = $"{ToGb(used):F1} / {ToGb(total):F1} GB";
                ResAvailable.Text = $"{ToGb(total > used ? total - used : 0):F1} GB";
            }

            ResourceUpdated.Text = $"updated {DateTime.Now:HH:mm:ss}";
        }
        catch (Exception ex)
        {
            _resourceRows.Clear();
            ResProcesses.Text = "n/a";
            ResSelf.Text = "n/a";
            ResMemory.Text = "n/a";
            ResAvailable.Text = "n/a";
            ResourceEmpty.Text = "Process data unavailable: " + ex.Message;
            ResourceEmptyHost.Visibility = Visibility.Visible;
            ResourceUpdated.Text = "failed";
        }
        finally
        {
            _resourceLoading = false;
        }
    }

    // ----------------------------------------------------------------- settings --

    private static string DataFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NexusDebloater");

    private void ApplyPreferences()
    {
        _preferencesLoading = true;
        try
        {
            _pauseWhenInactive = AppState.Read("pauseInactive") is not "0";
            var savedMotion = AppState.Read("reduceMotion");
            _reduceMotion = savedMotion is not null
                ? savedMotion == "1"
                : !System.Windows.SystemParameters.ClientAreaAnimation;

            PauseWhenInactiveToggle.IsChecked = _pauseWhenInactive;
            ReduceMotionToggle.IsChecked = _reduceMotion;
        }
        finally
        {
            _preferencesLoading = false;
        }
    }

    private void PauseWhenInactive_Changed(object sender, RoutedEventArgs e)
    {
        if (_preferencesLoading) return;

        _pauseWhenInactive = PauseWhenInactiveToggle.IsChecked == true;
        AppState.Write("pauseInactive", _pauseWhenInactive ? "1" : "0");
        UpdateSamplingState();
    }

    private void ReduceMotion_Changed(object sender, RoutedEventArgs e)
    {
        if (_preferencesLoading) return;

        _reduceMotion = ReduceMotionToggle.IsChecked == true;
        AppState.Write("reduceMotion", _reduceMotion ? "1" : "0");

        if (!_reduceMotion)
        {
            _metricTicks = 0;
            return;
        }

        _scoreTimer?.Stop();

        // Re-score with the current metrics so any in-flight bar animations are
        // replaced by final values, not left at a half-animated frame.
        if (_specs is not null)
        {
            ComputeScore(_specs);
        }
        else
        {
            _scoreShown = 0;
            ScoreValue.Text = "—";
            SetBarValue(ScoreBar, 0);
            foreach (var bar in new[] { HealthFreeBar, HealthStartupBar, HealthServicesBar, HealthAppsBar })
                SetBarValue(bar, 0);
        }

        ScoreValue.BeginAnimation(OpacityProperty, null);
        ScoreValue.Opacity = 1;
        HealthStateText.BeginAnimation(OpacityProperty, null);
        HealthStateText.Opacity = 1;
        StopShimmer(StartupShimmer);
        StopShimmer(DebloatShimmer);
    }

    private void PopulateSettings()
    {
        var version = typeof(MainWindow).Assembly.GetName().Version?.ToString(3) ?? "0.5.0";
        SettingsVersionText.Text = $"Nexus Tweaking Utility v{version} · Windows {Environment.OSVersion.Version}";
        SettingsDeviceText.Text = $"{Environment.MachineName} · {Environment.UserName}";
        SettingsSessionText.Text = IsElevated()
            ? "Administrator / elevated"
            : "Standard user / not elevated";
        SettingsDataPath.Text = DataFolder;
    }

    private void OpenDataFolder_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Directory.CreateDirectory(DataFolder);
            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(DataFolder)
            {
                UseShellExecute = true
            });
        }
        catch (Exception ex)
        {
            ShowToast("Could not open the data folder: " + ex.Message, true);
        }
    }

    private void SetBadge(string label, string text)
    {
        if (!_navRows.TryGetValue(label, out var row))
        {
            CacheNavRows();
            _navRows.TryGetValue(label, out row);
        }

        if (row is not null) row.Badge = text;
    }

    private Button? FindNavButton(string title)
    {
        if (_navRows.TryGetValue(title, out var row)) return row;

        CacheNavRows();
        return _navRows.TryGetValue(title, out row) ? row : null;
    }

    /// <summary>
    /// Resolve navigation once. The previous lookup walked the entire visual tree
    /// on every click, including every page and card.
    /// </summary>
    private void CacheNavRows()
    {
        _navRows.Clear();
        foreach (var button in EnumerateButtons(NavList))
        {
            if (button is not NavRow row) continue;
            var label = row.Content?.ToString();
            if (!string.IsNullOrWhiteSpace(label)) _navRows[label] = row;
        }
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

        if (_toastTimer is null)
        {
            _toastTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2.8) };
            _toastTimer.Tick += (_, _) =>
            {
                _toastTimer?.Stop();
                Toast.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(260)));
                ToastTx.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(0, 16, TimeSpan.FromMilliseconds(260)));
            };
        }

        _toastTimer.Stop();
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
        if (_navRows.Count == 0) CacheNavRows();

        foreach (var row in _navRows.Values)
        {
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
            _startupLoaded = true;
            _startupLoadedAt = DateTime.Now;
            ApplyStartupSummary();
            if (Page_Startup.Visibility == Visibility.Visible && ShouldSample) BindStartupList();
        }
        catch (Exception ex)
        {
            _startupLoaded = false;
            _startup = Array.Empty<StartupEntry>();
            StartupList.ItemsSource = null;
            StartupSubtitle.Text = "Startup inventory unavailable: " + ex.Message;
            if (Page_Startup.Visibility == Visibility.Visible && ShouldSample)
            {
                StartupEmpty.Text = "Startup inventory could not be read.";
                StartupEmptyHost.Visibility = Visibility.Visible;
            }
        }
        finally
        {
            _loadingStartup = false;
            if (firstLoad) SetStartupLoading(false);
        }
    }

    private void ApplyStartupSummary()
    {
        var disabled = _startup.Count(e => !e.Enabled);
        var broken = _startup.Count(e => !e.TargetExists);
        StartupSubtitle.Text = $"{_startup.Count:N0} entries \u00b7 {disabled:N0} disabled \u00b7 {broken:N0} pointing at a missing target \u00b7 read {ReadStamp(_startupLoadedAt)}";
    }

    private static string ReadStamp(DateTime at) =>
        at == default
            ? "not loaded"
            : at.Date == DateTime.Today ? at.ToString("HH:mm") : at.ToString("MMM d, HH:mm");

    private void BindStartupList()
    {
        StartupList.ItemsSource = _startup;
        StartupEmpty.Text = "No startup entries found.";
        StartupEmptyHost.Visibility = _startup.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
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

        var firstLoad = _plan is null || _plan.Error is not null;
        if (firstLoad) SetDebloatLoading(true);

        try
        {
            _plan = await Task.Run(DebloatPlanner.Build);

            if (_plan.Error is not null)
            {
                ShowDebloatError(_plan.Error);
                return;
            }

            _debloatLoadedAt = DateTime.Now;
            DebloatCatalogue.Text = _plan.CatalogueSize.ToString("N0");
            DebloatMatches.Text = _plan.Matches.Count.ToString("N0");
            DebloatRecommended.Text = _plan.Matches.Count(m => m.SelectedByDefault).ToString("N0");
            if (Page_Debloat.Visibility == Visibility.Visible && ShouldSample) ApplyDebloatFilter();
        }
        catch (Exception ex)
        {
            _plan = null;
            _debloatLoadedAt = default;
            var message = "Package scan failed: " + ex.Message;
            ShowDebloatError(message);
        }
        finally
        {
            _loadingDebloat = false;
            if (firstLoad) SetDebloatLoading(false);
        }
    }

    private void ShowDebloatError(string message)
    {
        DebloatSubtitle.Text = message;
        DebloatList.ItemsSource = null;
        DebloatCatalogue.Text = "—";
        DebloatMatches.Text = "—";
        DebloatRecommended.Text = "—";
        DebloatEmpty.Text = message;
        DebloatEmptyHost.Visibility = Visibility.Visible;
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
    private void StartShimmer(FrameworkElement card, FrameworkElement band, TranslateTransform offset)
    {
        if (_reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation || !ShouldSample) return;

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
        DebloatEmptyHost.Visibility = shown.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

        var read = ReadStamp(_debloatLoadedAt);
        DebloatSubtitle.Text = query.Length == 0
            ? $"{_plan.Matches.Count:N0} installed apps match the bundled catalogue \u00b7 preview only \u00b7 read {read}"
            : $"{shown.Count:N0} of {_plan.Matches.Count:N0} matches shown \u00b7 preview only \u00b7 read {read}";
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
        var hardware = _sampler.Latest;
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
            Fix(hardware.GpuUtilization),
            double.IsNaN(hardware.CpuTempC) ? null : hardware.CpuTempC,
            double.IsNaN(hardware.GpuTempC) ? null : hardware.GpuTempC,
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
