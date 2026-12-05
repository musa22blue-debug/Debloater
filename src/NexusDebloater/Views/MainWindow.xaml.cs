using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using Line = System.Windows.Shapes.Line;
using System.Windows.Threading;
using NexusDebloater.Controls;
using NexusDebloater.Models;
using NexusDebloater.Services;
using NexusDebloater.Services.Catalog;
using NexusDebloater.Services.Detection;
using NexusDebloater.Services.Licensing;
using NexusDebloater.Services.Planning;
using NexusDebloater.Services.Reporting;
using NexusDebloater.Services.Theming;
using NexusDebloater.Services.Updates;

namespace NexusDebloater.Views;

public partial class MainWindow : Window
{
    private const int HistoryLength = 60;

    private readonly double[] _cpuHistory = new double[HistoryLength];
    private readonly double[] _gpuHistory = new double[HistoryLength];
    private readonly double[] _memHistory = new double[HistoryLength];
    private readonly double[] _diskHistory = new double[HistoryLength];
    private readonly DispatcherTimer _timer;
    private readonly LiveMetrics _metrics = new();
    private readonly HardwareSampler _sampler = new();
    private readonly Dictionary<string, NavRow> _navRows = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<PaletteCommand> _paletteCommands = new();

    private DispatcherTimer? _toastTimer;
    private Button? _active;
    private int _catalogueCount = -1;
    private bool _showGpu;
    private bool _chipSync;
    private bool _scanning;
    private bool _exporting;
    private bool _samplingActive;
    private bool _chartQueued;
    private TrayHost? _tray;
    private SystemSpecs? _specs;
    private StartupPage? _startupPage;
    private DebloatPage? _debloatPage;
    private ReviewPage? _reviewPage;
    private ResourcesPage? _resourcesPage;
    private SettingsPage? _settingsPage;
    private PlaceholderPage? _otherPage;
    private int _score;
    private int _scoreShown;
    private DispatcherTimer? _scoreTimer;
    private string _grade = "-";
    private bool _startMaximized;
    private bool _pauseWhenInactive;
    private bool _reduceMotion;
    private bool _rememberPage = true;
    private bool _isWindowActive = true;
    private bool _hasScannedOnce;
    private int _metricTicks;
    private string _backdrop = "nebula";
    private bool _ambientGlow = true;
    private bool _ambientMotion = true;
    private double _nebulaShown = 0.42;
    private double _emberShown;
    private const double AmbientOpacity = 0.54;
    private double _lastChartMs;
    private int _chartDraws;
    private bool _checkingUpdate;
    private UpdateCheck? _update;

    public MainWindow()
    {
        InitializeComponent();

        CacheNavRows();
        ApplyPreferences();
        AppVersionText.Text = AppInfo.Display;

        for (var i = 0; i < HistoryLength; i++)
        {
            _cpuHistory[i] = double.NaN;
            _gpuHistory[i] = double.NaN;
            _memHistory[i] = double.NaN;
            _diskHistory[i] = double.NaN;
        }

        ThemeNameText.Text = ThemeService.Current.Name;
        ThemeService.Changed += OnThemeChanged;

        SourceInitialized += (_, _) =>
        {
            try { NativeBlur.Apply(this, ThemeService.Glass); } catch { }
        };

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
            _tray = null;
        }

        RestoreGeometry();
        ClampToWorkArea();
        Closed += (_, _) => SaveGeometry();

        PreviewKeyDown += (_, e) =>
        {
            if (CommandPaletteOverlay.Visibility == Visibility.Visible)
            {
                // Keep the palette modal: page jumps and export/rescan shortcuts
                // must not act on the dimmed window behind it.
                if (e.Key == Key.Escape)
                {
                    CloseCommandPalette();
                    e.Handled = true;
                }
                else if (e.Key == Key.K && Keyboard.Modifiers == ModifierKeys.Control)
                {
                    CloseCommandPalette();
                    e.Handled = true;
                }

                return;
            }

            if (Keyboard.Modifiers == (ModifierKeys.Control | ModifierKeys.Shift))
            {
                if (e.Key == Key.T)
                {
                    CycleTheme();
                    e.Handled = true;
                }
                else if (e.Key == Key.G)
                {
                    ApplyGlass(((int)ThemeService.Glass + 1) % 3);
                    e.Handled = true;
                }

                return;
            }

            if (Keyboard.Modifiers == ModifierKeys.Control)
            {
                if (e.Key == Key.R) { Rescan_Click(this, new RoutedEventArgs()); e.Handled = true; }
                else if (e.Key == Key.K) { ToggleCommandPalette(); e.Handled = true; }
                else if (e.Key == Key.E) { ExportReport_Click(this, new RoutedEventArgs()); e.Handled = true; }
                else if (e.Key == Key.F && DebloatHost.Visibility == Visibility.Visible)
                {
                    _debloatPage?.FocusFilter();
                    e.Handled = true;
                }
                else if (e.Key >= Key.D1 && e.Key <= Key.D6)
                {
                    var page = (e.Key - Key.D1) switch
                    {
                        0 => "Home",
                        1 => "Review",
                        2 => "Resources",
                        3 => "Debloating",
                        4 => "Startup",
                        _ => "Settings"
                    };
                    ShowPage(page, FindNavButton(page));
                    e.Handled = true;
                }
            }
            else if (e.Key == Key.F5)
            {
                Rescan_Click(this, new RoutedEventArgs());
                e.Handled = true;
            }
        };

        Loaded += OnLoaded;
        SizeChanged += (_, _) => QueueChartDraw();
        Closed += (_, _) =>
        {
            ThemeService.Changed -= OnThemeChanged;
            _timer.Stop();
            _scoreTimer?.Stop();
            _toastTimer?.Stop();
            _startupPage?.Release();
            _debloatPage?.Release();
            _resourcesPage?.Release();
            _startupPage = null;
            _debloatPage = null;
            _reviewPage = null;
            _resourcesPage = null;
            _settingsPage = null;
            _otherPage = null;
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
        var startPage = _rememberPage && !string.IsNullOrWhiteSpace(remembered) ? remembered : "Home";
        if (string.IsNullOrWhiteSpace(startPage) || FindNavButton(startPage) is null) startPage = "Home";
        ShowPage(startPage, FindNavButton(startPage));

        _metrics.Open();
        UpdateMetrics();
        DrawChart();

        ApplyCachedProfile();
        AnnounceUpdate();
        _ = CheckForUpdatesAsync(silent: true);

        IsVisibleChanged += (_, _) => UpdateSamplingState();
        StateChanged += (_, _) => UpdateSamplingState();

        _sampler.Start();
        UpdateSamplingState();

        var idle = Dispatcher.InvokeAsync(() => { }, DispatcherPriority.ApplicationIdle).Task;
        await Task.WhenAny(idle, Task.Delay(1200));
        if (!IsVisible || _hasScannedOnce) return;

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

            Width = w;
            Height = h;
            Left = l;
            Top = t;
            _startMaximized = parts.Length >= 5 &&
                              string.Equals(parts[4].Trim(), "max", StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            // A corrupt geometry file must never block startup.
        }
    }

    /// <summary>
    /// The display can be smaller than the saved/default window, especially at
    /// 125% scaling. Keep the window inside the usable work area so window
    /// controls and the right-hand cards can never sit off-screen.
    /// </summary>
    private void ClampToWorkArea()
    {
        try
        {
            var work = SystemParameters.WorkArea;
            Width = Math.Min(Math.Max(Width, MinWidth), Math.Max(MinWidth, work.Width - 24));
            Height = Math.Min(Math.Max(Height, MinHeight), Math.Max(MinHeight, work.Height - 24));

            if (Left + Width > work.Right - 8) Left = Math.Max(work.Left + 8, work.Right - Width - 8);
            if (Top + Height > work.Bottom - 8) Top = Math.Max(work.Top + 8, work.Bottom - Height - 8);
        }
        catch
        {
            // Work-area clamping is best effort only.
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
        var version = AppInfo.VersionText;
        if (AppState.Read("seenVersion") == version) return;

        AppState.Write("seenVersion", version);
        ShowToast($"v{version} is ready - open What's New for the release log");
    }

    // ---------------------------------------------------------------- hardware --

    private bool ShouldSample =>
        IsVisible && WindowState != WindowState.Minimized &&
        (!_pauseWhenInactive || _isWindowActive);

    private void UpdateSamplingState()
    {
        var active = ShouldSample;
        _sampler.Paused = !active;
        UpdateLivePill(active);
        UpdateLazyPageActivity();

        if (active)
        {
            if (_samplingActive) return;

            _samplingActive = true;
            ResetHistory();
            _timer.Start();
            UpdateMetrics();
            QueueChartDraw();
            RestartLoadingMotion();
            _metrics.Sample();
            _resourcesPage?.SetActive(ResourcesHost.Visibility == Visibility.Visible);
        }
        else
        {
            _samplingActive = false;
            _timer.Stop();
            _scoreTimer?.Stop();
            _scoreShown = _score;
            if (_specs is not null) ScoreValue.Text = _score.ToString("N0");

            _startupPage?.SetActive(false);
            _debloatPage?.SetActive(false);
            _resourcesPage?.SetActive(false);

            if (RescanSpinner is not null && RescanSpin is not null)
            {
                RescanSpinner.Visibility = Visibility.Collapsed;
                RescanSpin.BeginAnimation(RotateTransform.AngleProperty, null);
            }
        }
    }

    private void UpdateLazyPageActivity()
    {
        var active = ShouldSample;
        _startupPage?.SetActive(active && StartupHost.Visibility == Visibility.Visible);
        _debloatPage?.SetActive(active && DebloatHost.Visibility == Visibility.Visible);
        _resourcesPage?.SetActive(active && ResourcesHost.Visibility == Visibility.Visible);
    }

    private void UpdateLivePill(bool active)
    {
        if (LiveLabel is null || LiveDot is null || LivePill is null) return;

        LiveLabel.Text = active ? "LIVE" : "PAUSED";
        LiveLabel.Foreground = (Brush?)TryFindResource(active ? "Text.Secondary" : "Text.Muted") ?? Brushes.Gray;
        LiveDot.Fill = (Brush?)TryFindResource(active ? "Green.Brush" : "Text.Muted") ?? Brushes.Gray;

        LiveDot.BeginAnimation(OpacityProperty, null);
        if (active && MotionPolicy.Enabled)
        {
            LiveDot.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0.28, TimeSpan.FromMilliseconds(1100))
            {
                AutoReverse = true,
                RepeatBehavior = RepeatBehavior.Forever
            });
        }
        else
        {
            LiveDot.Opacity = active ? 1 : 0.72;
        }
        LivePill.ToolTip = active
            ? "Live readings refresh every second; monitoring pauses when Nexus is minimized or in the background"
            : "Monitoring is paused while another window is active. Focus Nexus to resume; change this in Settings.";

        UpdateVitalStates(active);
    }

    private void UpdateVitalStates(bool active)
    {
        if (CpuLiveLabel is null || GpuLiveLabel is null || MemLiveLabel is null || DiskLiveLabel is null) return;

        ApplyVitalState(CpuLiveDot, CpuLiveLabel, active, true);
        ApplyVitalState(GpuLiveDot, GpuLiveLabel, active, !double.IsNaN(_sampler.Latest.GpuUtilization));
        ApplyVitalState(MemLiveDot, MemLiveLabel, active, true);
        ApplyVitalState(DiskLiveDot, DiskLiveLabel, active, true);
    }

    private void ApplyVitalState(System.Windows.Shapes.Ellipse dot, TextBlock label, bool active, bool available)
    {
        var state = !active ? "PAUSED" : available ? "LIVE" : "NO DATA";
        var brush = (Brush?)TryFindResource(!active || !available ? "Text.Muted" : "Green.Brush") ?? Brushes.Gray;

        if (label.Text != state) label.Text = state;
        label.Foreground = brush;
        dot.Fill = brush;
        dot.Opacity = !active || !available ? 0.72 : 1;
    }

    private void RestartLoadingMotion()
    {
        if (!MotionPolicy.Enabled) return;
        if (_scanning) SetRescanBusy(true);
    }

    private void ResetHistory()
    {
        for (var i = 0; i < HistoryLength; i++)
        {
            _cpuHistory[i] = double.NaN;
            _gpuHistory[i] = double.NaN;
            _memHistory[i] = double.NaN;
            _diskHistory[i] = double.NaN;
        }

        UpdateChartWindowLabel();
        QueueChartDraw();
    }

    // --------------------------------------------------------------- identity --

    private void ApplyIdentity()
    {
        var elevated = IsElevated();
        var user = Environment.UserName;
        var firstName = string.IsNullOrWhiteSpace(user) ? "there" : user;
        var hour = DateTime.Now.Hour;
        var greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

        GreetingText.Text = $"{greeting}, {firstName}";
        SidebarMachineText.Text = $"{Environment.MachineName} · Windows";
        UserNameText.Text = user;
        UserRoleText.Text = elevated ? "Administrator" : "Standard user";
        UserInitialText.Text = string.IsNullOrEmpty(user) ? "N" : user[..1].ToUpperInvariant();
        SessionUser.Text = $"{user} ({(elevated ? "elevated" : "not elevated")})";
        SessionDomain.Text = "Checking...";

        var key = LicenseService.ActivatedKey();
        SessionLicence.Text = string.IsNullOrWhiteSpace(key) || key.Length < 10
            ? "Not activated on this device"
            : $"Activated · {key[..5]}-·····-{key[^5..]}";
        SessionLicence.Foreground = (Brush)(TryFindResource(
            string.IsNullOrWhiteSpace(key) ? "Text.Muted" : "Text.Secondary") ?? Brushes.Gray);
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
        var cacheGeneration = ScanCache.Generation;

        var hasProfile = _specs is not null;
        var cachedAt = _specs?.ScannedAt;
        SetRescanBusy(true);
        ScoreLastScan.Text = cachedAt is DateTime at ? $"cached {at:HH:mm}" : "scanning...";
        ScoreLastScan.ToolTip = hasProfile ? "Refreshing - the visible profile is from the cached scan" : null;
        ScoreGrade.Text = "SCANNING";
        HealthStateText.Text = hasProfile ? "refreshing profile…" : "reading profile…";
        HealthStateText.Opacity = 1;

        try
        {
            var specs = await Task.Run(SystemDetector.Detect);
            _metrics.Sample();
            _specs = specs;
            ApplySpecs(specs);
            _ = Task.Run(() => ScanCache.Save(specs, cacheGeneration));
            return true;
        }
        catch (Exception ex)
        {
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
        UpdateReviewPage();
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
        ScoreLastScan.ToolTip = null;

        SetBadge("App Optimizer", specs.InstalledAppCount >= 0 ? specs.InstalledAppCount.ToString("N0") : "n/a");
        SetBadge("Services", specs.RunningServiceCount >= 0 ? specs.RunningServiceCount.ToString("N0") : "n/a");

        if (_catalogueCount < 0)
        {
            try
            {
                var root = AppCatalogue.TryFindVendorRoot();
                if (root is not null) _catalogueCount = AppCatalogue.Count(root);
            }
            catch
            {
                _catalogueCount = -1;
            }
        }

        SetBadge("Debloating", _catalogueCount >= 0 ? _catalogueCount.ToString("N0") : "n/a");
        UpdateReviewPage();
        ComputeScore(specs);
    }

    private void UpdateReviewPage() => _reviewPage?.Update(_specs, _catalogueCount);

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
        ScoreRing.Animate = MotionPolicy.Enabled && ShouldSample;
        ScoreRing.Value = score;
        ScoreGrade.Text = Grade(score);
        ScoreAreas.Text = areas == 0 ? "None" : areas.ToString("N0");
        SidebarScoreText.Text = $"{score:N0} / 1,000";
        SidebarScoreGrade.Text = _grade;
        AnimateValue(SidebarScoreBar, score);
    }

    private static readonly CubicEase EaseOut = new() { EasingMode = EasingMode.EaseOut };
    private static readonly BackEase SpringEase = new() { EasingMode = EasingMode.EaseOut, Amplitude = 0.16 };
    private static readonly Brush ErrorAccent = Frozen(Color.FromRgb(0xF0, 0x7A, 0x6A));
    private static readonly Brush ErrorBorder = Frozen(Color.FromRgb(0x5A, 0x2E, 0x27));
    private static readonly Brush ToastBorder = Frozen(Color.FromRgb(0x3A, 0x34, 0x3C));

    private void AnimateScore(int target)
    {
        _scoreTimer?.Stop();

        var from = _scoreShown;
        if (!MotionPolicy.Enabled || !ShouldSample || from == target)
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
        if (!MotionPolicy.Enabled || !ShouldSample)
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

    private void OnTick(object? sender, EventArgs e) => UpdateMetrics();

    private void UpdateMetrics()
    {
        if (!IsVisible || WindowState == WindowState.Minimized) return;

        _metrics.Sample();
        var hardware = _sampler.Latest;

        var animateRing = MotionPolicy.Enabled && _metricTicks < 2;
        _metricTicks++;
        CpuRing.Animate = animateRing;
        GpuRing.Animate = animateRing;
        MemRing.Animate = animateRing;
        DiskRing.Animate = animateRing;

        UpdateGauge(CpuRing, CpuText, CpuSub, _metrics.CpuLoad, "CPU usage");
        if (!double.IsNaN(_metrics.CpuLoad)) CpuText.Text = $"{_metrics.CpuLoad:F0}%";
        PushCpu(_metrics.CpuLoad);

        CpuSub.Text = double.IsNaN(_metrics.CpuLoad)
            ? "CPU readings unavailable"
            : double.IsNaN(hardware.CpuTempC)
                ? "CPU usage"
                : $"CPU usage · {hardware.CpuTempC:F0}°C";

        if (double.IsNaN(hardware.GpuUtilization))
        {
            GpuRing.Value = 0;
            GpuText.Text = "n/a";
            GpuSub.Text = "GPU readings unavailable";
        }
        else
        {
            GpuRing.Value = hardware.GpuUtilization;
            GpuText.Text = $"{hardware.GpuUtilization:F0}%";
            GpuSub.Text = double.IsNaN(hardware.GpuTempC)
                ? "GPU utilization"
                : $"GPU usage · {hardware.GpuTempC:F0}°C";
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

        PushGpu(hardware.GpuUtilization);
        PushMem(_metrics.RamUsedPercent);
        PushDisk(_metrics.DiskUsedPercent);

        if (Page_Home.Visibility == Visibility.Visible)
        {
            CpuSpark.Values = Snapshot(_cpuHistory);
            GpuSpark.Values = Snapshot(_gpuHistory);
            MemSpark.Values = Snapshot(_memHistory);
            DiskSpark.Values = Snapshot(_diskHistory);
        }

        SessionUptime.Text = FormatUptime(TimeSpan.FromMilliseconds(Environment.TickCount64));

        UpdateChartReadout();
        UpdateVitalStates(ShouldSample);
        QueueChartDraw();
    }

    private static string FormatUptime(TimeSpan span)
    {
        if (span.Days > 0) return $"{span.Days}d {span.Hours}h {span.Minutes}m";
        if (span.Hours > 0) return $"{span.Hours}h {span.Minutes}m";
        return $"{span.Minutes}m";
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

    private void PushMem(double value)
    {
        Array.Copy(_memHistory, 1, _memHistory, 0, HistoryLength - 1);
        _memHistory[^1] = value;
    }

    private void PushDisk(double value)
    {
        Array.Copy(_diskHistory, 1, _diskHistory, 0, HistoryLength - 1);
        _diskHistory[^1] = value;
    }

    private static double[] Snapshot(double[] source)
    {
        var copy = new double[source.Length];
        Array.Copy(source, copy, source.Length);
        return copy;
    }

    private void UpdateChartWindowLabel()
    {
        if (ChartWindowLabel is null) return;

        var summary = SummariseChart();
        if (summary.Count == 0 && SelectedReadingUnavailable)
        {
            ChartWindowLabel.Text = _showGpu
                ? "NO DATA · GPU COUNTER UNAVAILABLE"
                : "NO DATA · CPU READING UNAVAILABLE";
            return;
        }

        ChartWindowLabel.Text = summary.Count >= HistoryLength
            ? "60 SECOND WINDOW"
            : $"COLLECTING · {summary.Count} / {HistoryLength} s";
    }

    private bool SelectedReadingUnavailable => _showGpu
        ? double.IsNaN(_sampler.Latest.GpuUtilization)
        : double.IsNaN(_metrics.CpuLoad);

    private void UpdateChartEmptyState()
    {
        if (ChartEmptyTitle is null || ChartEmptyBody is null) return;

        if (SelectedReadingUnavailable)
        {
            ChartEmptyTitle.Text = "NO DATA";
            ChartEmptyBody.Text = _showGpu
                ? "The GPU performance counter is unavailable on this PC."
                : "The CPU reading is unavailable right now.";
            return;
        }

        ChartEmptyTitle.Text = "WARMING UP";
        ChartEmptyBody.Text = "The 60-second window fills from live samples.";
    }

    private (int Count, double Peak, double Average) SummariseChart()
    {
        var data = _showGpu ? _gpuHistory : _cpuHistory;
        var count = 0;
        var sum = 0d;
        var peak = double.NegativeInfinity;

        foreach (var value in data)
        {
            if (double.IsNaN(value)) continue;
            count++;
            sum += value;
            if (value > peak) peak = value;
        }

        return count == 0
            ? (0, double.NaN, double.NaN)
            : (count, peak, sum / count);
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
                ? $"{reading:F0}% · {temp:F0}°C"
                : $"{reading:F0}%";

        UpdateChartWindowLabel();
        UpdateChartStats();
        UpdateChartEmptyState();
    }

    private void UpdateChartStats()
    {
        if (ChartPeakText is null || ChartAverageText is null || ChartSamplesText is null) return;

        var summary = SummariseChart();
        ChartPeakText.Text = summary.Count == 0 ? "—" : $"{summary.Peak:F0}%";
        ChartAverageText.Text = summary.Count == 0 ? "—" : $"{summary.Average:F0}%";
        ChartSamplesText.Text = $"{summary.Count} / {HistoryLength}";
    }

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

        var started = Stopwatch.GetTimestamp();

        var lineGeometry = new PathGeometry();
        var fillGeometry = new PathGeometry();
        var run = new List<Point>(HistoryLength);
        Point? last = null;

        void FinishRun()
        {
            if (run.Count == 0) return;

            if (run.Count > 1)
            {
                var lineFigure = new PathFigure { StartPoint = run[0], IsClosed = false };
                AppendSmooth(lineFigure, run);
                lineGeometry.Figures.Add(lineFigure);
            }

            // The fill closes the same smoothed curve down to the baseline, so the
            // gradient hugs the line instead of cutting corners under it.
            var fillFigure = new PathFigure { StartPoint = new Point(run[0].X, h), IsClosed = true };
            fillFigure.Segments.Add(new LineSegment(run[0], false));
            AppendSmooth(fillFigure, run);
            fillFigure.Segments.Add(new LineSegment(new Point(run[^1].X, h), false));
            fillGeometry.Figures.Add(fillFigure);

            run.Clear();
        }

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

        lineGeometry.Freeze();
        fillGeometry.Freeze();

        ChartLine.Data = lineGeometry;
        ChartFill.Data = fillGeometry;
        if (ChartGlow is not null) ChartGlow.Data = lineGeometry;
        if (ChartEmpty is not null)
            ChartEmpty.Visibility = last.HasValue ? Visibility.Collapsed : Visibility.Visible;

        if (last is Point newest)
        {
            var x = Math.Clamp(newest.X, 4, Math.Max(4, w - 4));
            var y = Math.Clamp(newest.Y, 4, Math.Max(4, h - 4));
            ChartDot.Margin = new Thickness(x - 3.5, y - 3.5, 0, 0);
            ChartDot.Visibility = Visibility.Visible;
        }
        else
        {
            ChartDot.Visibility = Visibility.Collapsed;
            HideChartHover();
        }

        var summary = SummariseChart();
        if (ChartAverageLine is not null)
        {
            if (summary.Count > 1)
            {
                var y = h - Math.Clamp(summary.Average, 0, 100) / 100.0 * h;
                ChartAverageLine.X1 = 0;
                ChartAverageLine.X2 = w;
                ChartAverageLine.Y1 = y;
                ChartAverageLine.Y2 = y;
                ChartAverageLine.Visibility = Visibility.Visible;
            }
            else
            {
                ChartAverageLine.Visibility = Visibility.Collapsed;
            }
        }

        _lastChartMs = (Stopwatch.GetTimestamp() - started) * 1000.0 / Stopwatch.Frequency;
        _chartDraws++;
        if (SettingsHost.Visibility == Visibility.Visible) _settingsPage?.SetFrameBudget(FrameBudget());
    }

    private static void AppendSmooth(PathFigure figure, List<Point> points) =>
        Curves.AppendSmooth(figure, points);

    private void ChartOverlay_MouseMove(object sender, MouseEventArgs e)
    {
        if (ChartOverlay is null || ChartCrosshair is null) return;

        var w = ChartOverlay.ActualWidth;
        var h = ChartOverlay.ActualHeight;
        if (w < 20 || h < 20) return;

        var data = _showGpu ? _gpuHistory : _cpuHistory;
        var x = Math.Clamp(e.GetPosition(ChartOverlay).X, 0, w);
        var index = (int)Math.Round(x / w * (HistoryLength - 1));
        var value = data[index];
        if (double.IsNaN(value))
        {
            HideChartHover();
            return;
        }

        var pointX = index / (double)(HistoryLength - 1) * w;
        var pointY = h - Math.Clamp(value, 0, 100) / 100.0 * h;

        ChartCrosshair.X1 = pointX;
        ChartCrosshair.X2 = pointX;
        ChartCrosshair.Y1 = 0;
        ChartCrosshair.Y2 = h;
        ChartCrosshair.Visibility = Visibility.Visible;

        Canvas.SetLeft(ChartHoverDot, pointX - 4.5);
        Canvas.SetTop(ChartHoverDot, pointY - 4.5);
        ChartHoverDot.Visibility = Visibility.Visible;

        ChartHoverValue.Text = $"{value:F0}%";
        ChartHoverTime.Text = index == HistoryLength - 1
            ? ShouldSample ? "now" : "last sample"
            : $"-{HistoryLength - 1 - index}s";
        ChartHoverCard.Visibility = Visibility.Visible;
        ChartHoverCard.Measure(new Size(double.PositiveInfinity, double.PositiveInfinity));

        var cardWidth = ChartHoverCard.DesiredSize.Width;
        var cardHeight = ChartHoverCard.DesiredSize.Height;
        Canvas.SetLeft(ChartHoverCard, Math.Clamp(pointX + 14, 0, Math.Max(0, w - cardWidth)));
        Canvas.SetTop(ChartHoverCard, Math.Clamp(pointY - cardHeight - 12, 0, Math.Max(0, h - cardHeight)));
    }

    private void ChartOverlay_MouseLeave(object sender, MouseEventArgs e) => HideChartHover();

    private void HideChartHover()
    {
        if (ChartCrosshair is null) return;
        ChartCrosshair.Visibility = Visibility.Collapsed;
        ChartHoverDot.Visibility = Visibility.Collapsed;
        ChartHoverCard.Visibility = Visibility.Collapsed;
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

    private void SetChart(bool gpu)
    {
        _chipSync = true;
        try
        {
            _showGpu = gpu;
            ChipCpu.IsChecked = !gpu;
            ChipGpu.IsChecked = gpu;
            AppState.Write("chart", gpu ? "gpu" : "cpu");
            ApplyChartSeriesColor();
            UpdateChartReadout();
            QueueChartDraw();
        }
        finally
        {
            _chipSync = false;
        }
    }

    private void ApplyChartSeriesColor()
    {
        if (ChartLine is null || ChartFill is null) return;

        var line = TryFindResource(_showGpu ? "Gpu.Brush" : "Accent.Brush") as Brush;
        var fill = TryFindResource(_showGpu ? "Gpu.ChartFill" : "Accent.ChartFill") as Brush;

        if (line is not null)
        {
            ChartLine.Stroke = line;
            if (ChartGlow is not null) ChartGlow.Stroke = line;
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

        var animate = busy && MotionPolicy.Enabled;
        RescanSpinner.Visibility = animate ? Visibility.Visible : Visibility.Collapsed;
        RescanSpin.BeginAnimation(RotateTransform.AngleProperty, animate
            ? new DoubleAnimation(0, 360, TimeSpan.FromSeconds(0.85)) { RepeatBehavior = RepeatBehavior.Forever }
            : null);
    }

    private void SidebarScore_Click(object sender, RoutedEventArgs e) =>
        ShowPage("Home", FindNavButton("Home"));

    private void UserCard_Click(object sender, RoutedEventArgs e) =>
        ShowPage("Settings", FindNavButton("Settings"));

    private void UpdateChip_Click(object sender, MouseButtonEventArgs e) =>
        ShowPage("Settings", FindNavButton("Settings"));

    private void OpenReleaseNotes()
    {
        var url = _update?.PageUrl;
        if (string.IsNullOrWhiteSpace(url)) return;

        try
        {
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            ShowToast("Could not open the release page: " + ex.Message, true);
        }
    }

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
                $"Uptime: {SessionUptime.Text}",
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
            navButton.BringIntoView();
        }

        CrumbText.Text = title;
        PlayPageBeam();
        ApplyCrumbColor();
        if (MotionPolicy.Enabled)
        {
            CrumbText.BeginAnimation(OpacityProperty, new DoubleAnimation(0.2, 1, TimeSpan.FromMilliseconds(190))
            {
                EasingFunction = EaseOut,
                FillBehavior = FillBehavior.Stop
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
        ReviewHost.Visibility = isReview ? Visibility.Visible : Visibility.Collapsed;
        ResourcesHost.Visibility = isResources ? Visibility.Visible : Visibility.Collapsed;
        SettingsHost.Visibility = isSettings ? Visibility.Visible : Visibility.Collapsed;
        StartupHost.Visibility = isStartup ? Visibility.Visible : Visibility.Collapsed;
        DebloatHost.Visibility = isDebloat ? Visibility.Visible : Visibility.Collapsed;
        OtherHost.Visibility = isOther ? Visibility.Visible : Visibility.Collapsed;

        if (isReview) EnsureReviewPage();
        if (isResources) EnsureResourcesPage();
        if (isSettings) EnsureSettingsPage();
        if (isStartup) EnsureStartupPage();
        if (isDebloat) EnsureDebloatPage();
        if (isOther) EnsureOtherPage(title, navButton);

        if (isReview) UpdateReviewPage();
        if (isSettings) ConfigureSettingsPage();

        UpdateLazyPageActivity();

        SmoothScroll.Cancel(PageScroll);
        PageScroll.ScrollToTop();

        AppState.Write("page", title);

        FrameworkElement page = isHome ? Page_Home
            : isReview ? ReviewHost
            : isDebloat ? DebloatHost
            : isStartup ? StartupHost
            : isResources ? ResourcesHost
            : isSettings ? SettingsHost
            : OtherHost;

        if (MotionPolicy.Enabled)
        {
            SlideIn(page);
            if (!isHome) StaggerPageContent(page);
        }
        else
        {
            page.BeginAnimation(OpacityProperty, null);
            page.Opacity = 1;
            page.RenderTransform = null;
        }

        if (isHome)
        {
            CpuSpark.Values = Snapshot(_cpuHistory);
            GpuSpark.Values = Snapshot(_gpuHistory);
            MemSpark.Values = Snapshot(_memHistory);
            DiskSpark.Values = Snapshot(_diskHistory);
            QueueChartDraw();
        }
    }

    private void EnsureReviewPage()
    {
        if (_reviewPage is not null) return;
        _reviewPage = new ReviewPage();
        _reviewPage.NavigationRequested += target => ShowPage(target, FindNavButton(target));
        _reviewPage.RescanRequested += () => Rescan_Click(this, new RoutedEventArgs());
        ReviewHost.Content = _reviewPage;
    }

    private void EnsureResourcesPage()
    {
        if (_resourcesPage is not null) return;
        _resourcesPage = new ResourcesPage(_metrics);
        _resourcesPage.ToastRequested += (message, error) => ShowToast(message, error);
        ResourcesHost.Content = _resourcesPage;
    }

    private void EnsureSettingsPage()
    {
        if (_settingsPage is not null) return;
        _settingsPage = new SettingsPage();
        _settingsPage.PauseChanged += value =>
        {
            _pauseWhenInactive = value;
            AppState.Write("pauseInactive", value ? "1" : "0");
            UpdateSamplingState();
        };
        _settingsPage.ReduceMotionChanged += SetReduceMotion;
        _settingsPage.RememberPageChanged += value =>
        {
            _rememberPage = value;
            AppState.Write("rememberPage", value ? "1" : "0");
        };
        _settingsPage.DefaultChartChanged += SetChart;
        _settingsPage.OpenDataRequested += OpenDataFolder;
        _settingsPage.OpenLogRequested += OpenStartupLog;
        _settingsPage.CopyDiagnosticsRequested += CopyDiagnostics;
        _settingsPage.ClearCacheRequested += ClearScanCache;
        _settingsPage.WhatsNewRequested += () => WhatsNew_Click(this, new RoutedEventArgs());
        _settingsPage.ResetRequested += ResetInterfaceSettings;
        _settingsPage.ThemeChanged += ApplyTheme;
        _settingsPage.GlassChanged += ApplyGlass;
        _settingsPage.BackdropChanged += key =>
        {
            ApplyBackdrop(key);
            ConfigureSettingsPage();
        };
        _settingsPage.AmbientGlowChanged += SetAmbientGlow;
        _settingsPage.AmbientMotionChanged += SetAmbientMotion;
        _settingsPage.CheckUpdatesRequested += () => _ = CheckForUpdatesAsync(silent: false);
        _settingsPage.InstallUpdateRequested += () => _ = InstallUpdateAsync();
        _settingsPage.OpenReleaseNotesRequested += OpenReleaseNotes;
        if (_update is null)
        {
            _settingsPage.SetUpdateStatus(
                $"You are running v{UpdateService.CurrentText}. Not checked yet.", false, false);
        }
        else
        {
            ApplyUpdateResult(_update, announce: false);
        }

        SettingsHost.Content = _settingsPage;
    }

    private void EnsureStartupPage()
    {
        if (_startupPage is not null) return;
        _startupPage = new StartupPage();
        _startupPage.SetMotion(_reduceMotion);
        StartupHost.Content = _startupPage;
    }

    private void EnsureDebloatPage()
    {
        if (_debloatPage is not null) return;
        _debloatPage = new DebloatPage();
        _debloatPage.SetMotion(_reduceMotion);
        _debloatPage.ExportRequested += (_, _) => ExportReport_Click(this, new RoutedEventArgs());
        DebloatHost.Content = _debloatPage;
    }

    private void EnsureOtherPage(string title, Button? navButton)
    {
        if (_otherPage is null)
        {
            _otherPage = new PlaceholderPage();
            _otherPage.NavigationRequested += target => ShowPage(target, FindNavButton(target));
            OtherHost.Content = _otherPage;
        }

        _otherPage.Present(title, navButton is NavRow nav ? nav.Icon : "\uE713", Describe(title));
    }

    private void ConfigureSettingsPage()
    {
        if (_settingsPage is null) return;
        var version = AppInfo.VersionText;
        var chartReadout = FrameBudget();
        _settingsPage.Configure(
            _pauseWhenInactive,
            _reduceMotion,
            _rememberPage,
            _showGpu,
            $"v{version} · built {BuildTimestamp()} · Windows {Environment.OSVersion.Version}",
            $"{Environment.MachineName} · {Environment.UserName}",
            IsElevated() ? "Administrator / elevated" : "Standard user / not elevated",
            DataFolder,
            ThemeService.Current.Key,
            (int)ThemeService.Glass,
            _backdrop,
            _ambientGlow,
            _ambientMotion,
            chartReadout);

        _settingsPage.SetFrameBudget(chartReadout);
    }

    /// <summary>
    /// Write time of the running executable. It is the fastest way for the user to
    /// tell a fresh build from a stale one that Windows launched instead.
    /// </summary>
    private static string BuildTimestamp()
    {
        try
        {
            var path = Environment.ProcessPath;
            if (!string.IsNullOrWhiteSpace(path) && File.Exists(path))
                return File.GetLastWriteTime(path).ToString("dd MMM yyyy HH:mm");
        }
        catch
        {
        }

        return "unknown";
    }

    private string FrameBudget()
    {
        // Deliberately not called a "frame budget": this times how long Nexus
        // spends building the chart geometry, one redraw at a time.
        if (_chartDraws == 0) return "No redraw yet · sampler 1 Hz · 60 s window";
        return $"{_lastChartMs:F2} ms last build · {_chartDraws} redraws this session · sampler 1 Hz";
    }

    public void PlayIntro()
    {
        if (!MotionPolicy.Enabled) return;

        AnimateEntrance();
        AnimateSidebar();

        // No perpetual loop on the hero image: the ambient field carries the
        // motion and this keeps a large bitmap off the compositor.
        AmbientLayer.BeginAnimation(OpacityProperty, null);
        AmbientLayer.Opacity = _ambientGlow ? AmbientOpacity : 0;
        if (_ambientGlow)
        {
            AmbientLayer.BeginAnimation(OpacityProperty, new DoubleAnimation(0, AmbientOpacity,
                TimeSpan.FromMilliseconds(900))
            {
                BeginTime = TimeSpan.FromMilliseconds(120),
                EasingFunction = EaseOut,
                FillBehavior = FillBehavior.Stop
            });
        }

        AppearanceChipButton.RenderTransformOrigin = new Point(0.5, 0.5);
        var chipScale = new ScaleTransform(0.92, 0.92);
        AppearanceChipButton.RenderTransform = chipScale;
        chipScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(1, TimeSpan.FromMilliseconds(520))
            {
                BeginTime = TimeSpan.FromMilliseconds(260), EasingFunction = SpringEase
            });
        chipScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(1, TimeSpan.FromMilliseconds(520))
            {
                BeginTime = TimeSpan.FromMilliseconds(260), EasingFunction = SpringEase
            });
    }

    /// <summary>A hairline of the destination's colour sweeps across the top edge.</summary>
    private void PlayPageBeam()
    {
        if (PageBeam is null || PageBeamScale is null) return;

        PageBeamScale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
        PageBeam.BeginAnimation(OpacityProperty, null);

        if (!MotionPolicy.Enabled)
        {
            PageBeam.Opacity = 0;
            return;
        }

        PageBeamScale.ScaleX = 0;
        PageBeamScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(560)) { EasingFunction = EaseOut });
        PageBeam.BeginAnimation(OpacityProperty,
            new DoubleAnimation(0.95, 0, TimeSpan.FromMilliseconds(950))
            {
                BeginTime = TimeSpan.FromMilliseconds(240),
                EasingFunction = EaseOut
            });
    }

    private void AnimateSidebar()
    {
        if (!MotionPolicy.Enabled) return;

        var offset = new TranslateTransform(-14, 0);
        NavList.RenderTransform = offset;
        NavList.Opacity = 0;

        NavList.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(360))
        {
            BeginTime = TimeSpan.FromMilliseconds(50),
            EasingFunction = EaseOut
        });
        offset.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(0, TimeSpan.FromMilliseconds(430))
        {
            BeginTime = TimeSpan.FromMilliseconds(50),
            EasingFunction = SpringEase
        });
    }

    private static void RiseIn(FrameworkElement element, TimeSpan delay, bool scaleIn = false)
    {
        try
        {
            if (!MotionPolicy.Enabled) return;
            element.Opacity = 0;
            element.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(260))
            {
                BeginTime = delay,
                EasingFunction = EaseOut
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
                    new DoubleAnimation(1, TimeSpan.FromMilliseconds(460)) { BeginTime = delay, EasingFunction = SpringEase });
                grow.BeginAnimation(ScaleTransform.ScaleYProperty,
                    new DoubleAnimation(1, TimeSpan.FromMilliseconds(460)) { BeginTime = delay, EasingFunction = SpringEase });
            }

            offset.BeginAnimation(TranslateTransform.YProperty,
                new DoubleAnimation(scaleIn ? 18 : 12, 0, TimeSpan.FromMilliseconds(360))
                {
                    BeginTime = delay,
                    EasingFunction = SpringEase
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
            if (FindOffset(child) is { } found) return found;

        return null;
    }

    private void AnimateEntrance()
    {
        if (!MotionPolicy.Enabled) return;

        FrameworkElement?[] sequence = { HeaderBlock, ScoreHost, GaugeGrid, LowerGrid };
        for (var i = 0; i < sequence.Length; i++)
            if (sequence[i] is { } element) RiseIn(element, TimeSpan.FromMilliseconds(i * 70), scaleIn: true);
    }

    private static void StaggerChildren(StackPanel page)
    {
        for (var i = 0; i < page.Children.Count; i++)
            if (page.Children[i] is FrameworkElement child)
                RiseIn(child, TimeSpan.FromMilliseconds(i * 45));
    }

    private static void StaggerPageContent(FrameworkElement page)
    {
        if (page is ContentControl { Content: FrameworkElement content })
        {
            StaggerPageContent(content);
            return;
        }

        if (page is StackPanel stack)
        {
            StaggerChildren(stack);
            return;
        }

        if (page is Grid grid)
        {
            for (var i = 0; i < grid.Children.Count; i++)
                if (grid.Children[i] is FrameworkElement child)
                    RiseIn(child, TimeSpan.FromMilliseconds(i * 45));
        }
    }

    private static void SlideIn(FrameworkElement page)
    {
        var scale = new ScaleTransform(0.996, 0.996);
        var offset = new TranslateTransform(0, 10);

        page.RenderTransform = new TransformGroup { Children = { scale, offset } };
        page.RenderTransformOrigin = new Point(0.5, 0.5);
        page.Opacity = 1;

        page.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220))
        {
            EasingFunction = EaseOut,
            FillBehavior = FillBehavior.Stop
        });
        offset.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(10, 0, TimeSpan.FromMilliseconds(320))
        {
            EasingFunction = SpringEase
        });
        scale.BeginAnimation(ScaleTransform.ScaleXProperty, new DoubleAnimation(1, TimeSpan.FromMilliseconds(340))
        {
            EasingFunction = SpringEase
        });
        scale.BeginAnimation(ScaleTransform.ScaleYProperty, new DoubleAnimation(1, TimeSpan.FromMilliseconds(340))
        {
            EasingFunction = SpringEase
        });
    }

    private static string PageAccentKey(string title) => title switch
    {
        "Home" => "Page.Home",
        "Review" => "Page.Review",
        "Resources" => "Page.Resources",
        "Debloating" => "Page.Debloat",
        "Startup" => "Page.Startup",
        "Settings" => "Page.Settings",
        _ => "Page.Preview"
    };

    private static string Describe(string title) => title switch
    {
        "General" => "A single guided surface for the everyday Windows choices — plain-language labels, current state and a visible way back. Read-only in this release.",
        "Services" => "Services sorted by what they do and what depends on them, with publisher, state and startup class visible before any change. Read-only in this release.",
        "Networking" => "A measured view of latency, DNS and bufferbloat, paired with network changes that show their expected effect before applying. Read-only in this release.",
        "Advanced" => "The higher-leverage controls, kept behind clear labels, power-plan context and a rollback point. Read-only in this release.",
        "App Optimizer" => "Installed packages arranged by background behaviour and source, with a restore path for every suggested policy. Read-only in this release.",
        "Game Profiles" => "Per-title profiles built around frame-time guardrails and reversible settings, with the detected library as the starting point. Read-only in this release.",
        "BIOS" => "Firmware and memory-profile readiness in one checklist, separating what Windows can prove from what needs a reboot. Read-only in this release.",
        "Storage Cleaner" => "A scoped scan of user temp and caches that shows a diff before anything is removed. Read-only in this release.",
        "PowerShell Engine" => "Readable commands, a dry-run first pass and a timestamped local transcript for every automation step. Read-only in this release.",
        "System Restore" => "Recovery planning that starts with a verified restore point and records what the snapshot covers. Read-only in this release.",
        "Fixes" => "Symptom-to-cause repairs with dependency checks and a per-fix undo path. Read-only in this release.",
        _ => "A preview of the next Nexus workspace. Read-only in this release; live measured data is available on Home, Review, Resources, Startup and Debloating."
    };

    // ---------------------------------------------------------------- settings --

    private static string DataFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NexusDebloater");

    private void ApplyPreferences()
    {
        _pauseWhenInactive = AppState.Read("pauseInactive") is not "0";
        _rememberPage = AppState.Read("rememberPage") is not "0";
        var savedMotion = AppState.Read("reduceMotion");
        _reduceMotion = savedMotion is not null
            ? savedMotion == "1"
            : !System.Windows.SystemParameters.ClientAreaAnimation;
        MotionPolicy.SetReduced(_reduceMotion);

        _backdrop = AppState.Read("backdrop") switch
        {
            "ember" => "ember",
            "plain" => "plain",
            _ => "nebula"
        };
        _ambientGlow = AppState.Read("ambientGlow") is not "0";
        _ambientMotion = AppState.Read("ambientMotion") is not "0";

        ApplyBackdrop(_backdrop, false);
        ApplyAmbience();
        ApplyTextureTint();
    }

    // ------------------------------------------------------------- appearance --

    private void ApplyCrumbColor()
    {
        CrumbText.Foreground = (Brush?)TryFindResource(PageAccentKey(CrumbText.Text))
                               ?? (Brush?)TryFindResource("Text.Secondary")
                               ?? Brushes.Gray;
    }

    /// <summary>
    /// The ember textures are baked crimson, so cool palettes only carry a
    /// trace of them and let the accent wash own the surface.
    /// </summary>
    private void ApplyTextureTint()
    {
        var warm = ThemeService.Current.Key is "signal" or "paragon";
        var dim = ThemeService.Glass == GlassMode.Liquid ? 0.72 : 1.0;

        HeroTexture.Opacity = (warm ? 0.72 : 0.16) * dim;
        SidebarTexture.Opacity = (warm ? 0.42 : 0.12) * dim;
    }

    private void OnThemeChanged(object? sender, EventArgs e)
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.BeginInvoke(new Action(() => OnThemeChanged(sender, e)));
            return;
        }

        ThemeNameText.Text = ThemeService.Current.Name;
        ApplyChartSeriesColor();
        ApplyCrumbColor();
        ApplyTextureTint();
        DrawChart();

        try { NativeBlur.Apply(this, ThemeService.Glass); } catch { }

        if (MotionPolicy.Enabled)
        {
            ThemeDot.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0.55, TimeSpan.FromMilliseconds(120))
            {
                AutoReverse = true
            });
        }
    }

    private void ApplyTheme(string key)
    {
        if (string.Equals(key, ThemeService.Current.Key, StringComparison.OrdinalIgnoreCase))
        {
            ConfigureSettingsPage();
            return;
        }

        ThemeService.Apply(key);
        ConfigureSettingsPage();
        ShowToast($"{ThemeService.Current.Name} applied across every section");
    }

    private void CycleTheme()
    {
        var all = ThemePreset.All;
        var index = Array.FindIndex(all, preset => preset.Key == ThemeService.Current.Key);
        ApplyTheme(all[(index + 1) % all.Length].Key);
    }

    private void ApplyGlass(int level)
    {
        var mode = (GlassMode)Math.Clamp(level, 0, 2);
        // SetGlass raises Changed, which re-applies the DWM backdrop and texture
        // tint through OnThemeChanged. Only the backdrop dimming is ours to do.
        ThemeService.SetGlass(mode);
        ApplyBackdrop(_backdrop, false);
        ConfigureSettingsPage();
        ShowToast(mode switch
        {
            GlassMode.Solid => "Glass off - surfaces are opaque",
            GlassMode.Frosted => "Frosted glass - desktop softly blurred behind Nexus",
            _ => "Liquid glass - acrylic refraction with a lighter card film"
        });
    }

    private void ApplyBackdrop(string key, bool animate = true)
    {
        _backdrop = key is "ember" or "plain" ? key : "nebula";
        AppState.Write("backdrop", _backdrop);

        // Liquid glass needs a quieter atmosphere behind the film or the
        // desktop stops reading through it.
        var dim = ThemeService.Glass switch
        {
            GlassMode.Solid => 1.0,
            GlassMode.Frosted => 0.86,
            _ => 0.60
        };
        var nebula = _backdrop == "nebula" ? 0.42 * dim : 0.0;
        var ember = _backdrop == "ember" ? 0.50 * dim : 0.0;

        if (!animate || !MotionPolicy.Enabled)
        {
            BackdropNebula.BeginAnimation(OpacityProperty, null);
            BackdropEmber.BeginAnimation(OpacityProperty, null);
            BackdropNebula.Opacity = nebula;
            BackdropEmber.Opacity = ember;
            _nebulaShown = nebula;
            _emberShown = ember;
            ConfigureSettingsPage();
            return;
        }

        // Explicit From values: WPF otherwise animates from the stored base
        // value, which is not what is on screen mid-crossfade.
        BackdropNebula.BeginAnimation(OpacityProperty,
            new DoubleAnimation(_nebulaShown, nebula, TimeSpan.FromMilliseconds(420)) { EasingFunction = EaseOut });
        BackdropEmber.BeginAnimation(OpacityProperty,
            new DoubleAnimation(_emberShown, ember, TimeSpan.FromMilliseconds(480)) { EasingFunction = EaseOut });
        _nebulaShown = nebula;
        _emberShown = ember;
        ConfigureSettingsPage();
    }

    private void ApplyAmbience()
    {
        AmbientLayer.BeginAnimation(OpacityProperty, null);
        AmbientLayer.Opacity = _ambientGlow ? AmbientOpacity : 0;
        AmbientLayer.Animate = _ambientMotion && _ambientGlow;
    }

    private void SetAmbientGlow(bool on)
    {
        _ambientGlow = on;
        AppState.Write("ambientGlow", on ? "1" : "0");
        ApplyAmbience();
        ConfigureSettingsPage();
    }

    private void SetAmbientMotion(bool on)
    {
        _ambientMotion = on;
        AppState.Write("ambientMotion", on ? "1" : "0");
        ApplyAmbience();
        ConfigureSettingsPage();
    }

    private void Appearance_Click(object sender, RoutedEventArgs e) =>
        ShowPage("Settings", FindNavButton("Settings"));

    private void SetReduceMotion(bool reduce)
    {
        _reduceMotion = reduce;
        MotionPolicy.SetReduced(reduce);
        AppState.Write("reduceMotion", reduce ? "1" : "0");
        _startupPage?.SetMotion(reduce);
        _debloatPage?.SetMotion(reduce);
        ConfigureSettingsPage();
        if (reduce) StopPageMotion();
        _scoreTimer?.Stop();
        ApplyAmbience();

        if (!reduce)
        {
            _metricTicks = 0;
            _scoreShown = _score;
            ScoreValue.Text = _score.ToString("N0");
            return;
        }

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

        ApplyTextureTint();

        ScoreValue.BeginAnimation(OpacityProperty, null);
        ScoreValue.Opacity = 1;
        HealthStateText.BeginAnimation(OpacityProperty, null);
        HealthStateText.Opacity = 1;
    }

    /// <summary>Stops host-level entrance animations that were already in flight.</summary>
    private void StopPageMotion()
    {
        if (Page_Home is null) return;

        NavList.BeginAnimation(OpacityProperty, null);
        NavList.Opacity = 1;
        NavList.RenderTransform = null;

        foreach (var page in new FrameworkElement[]
                 {
                     Page_Home, ReviewHost, ResourcesHost, SettingsHost,
                     StartupHost, DebloatHost, OtherHost
                 })
        {
            page.BeginAnimation(OpacityProperty, null);
            page.Opacity = 1;
            page.RenderTransform = null;
        }
    }

    private void OpenDataFolder()
    {
        try
        {
            Directory.CreateDirectory(DataFolder);
            Process.Start(new ProcessStartInfo(DataFolder) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            ShowToast("Could not open the data folder: " + ex.Message, true);
        }
    }

    private void OpenStartupLog()
    {
        try
        {
            var log = Path.Combine(DataFolder, "startup.log");
            if (!File.Exists(log))
            {
                ShowToast("The startup log is empty or missing", true);
                return;
            }

            Process.Start(new ProcessStartInfo(log) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            ShowToast("Could not open the startup log: " + ex.Message, true);
        }
    }

    private void CopyDiagnostics()
    {
        try
        {
            var version = AppInfo.VersionText;
            var lines = new[]
            {
                $"Nexus Tweaking Utility v{version}",
                $"Device: {Environment.MachineName} · {Environment.UserName}",
                $"Windows: {Environment.OSVersion.Version}",
                $"Profile: {SessionWindows.Text}",
                $"CPU: {SessionCpu.Text}",
                $"GPU: {SessionGpu.Text}",
                $"Memory: {SessionMemory.Text}",
                $"Score: {_score:N0}/1000 ({ScoreGrade.Text})",
                $"Data folder: {DataFolder}"
            };
            Clipboard.SetText(string.Join(Environment.NewLine, lines));
            ShowToast("Diagnostic summary copied to the clipboard");
        }
        catch (Exception ex)
        {
            ShowToast("Could not copy diagnostics: " + ex.Message, true);
        }
    }

    private void ClearScanCache()
    {
        ScanCache.Clear();
        ShowToast("The cached profile was cleared; the next scan starts fresh");
    }

    private void ResetInterfaceSettings()
    {
        _pauseWhenInactive = true;
        _rememberPage = true;
        AppState.Write("pauseInactive", "1");
        AppState.Write("rememberPage", "1");
        SetChart(false);
        SetReduceMotion(!System.Windows.SystemParameters.ClientAreaAnimation);

        ThemeService.Apply("signal");
        ThemeService.SetGlass(GlassMode.Frosted);
        try { NativeBlur.Apply(this, GlassMode.Frosted); } catch { }
        _ambientGlow = true;
        _ambientMotion = true;
        AppState.Write("ambientGlow", "1");
        AppState.Write("ambientMotion", "1");
        ApplyBackdrop("nebula");
        ApplyAmbience();
        ConfigureSettingsPage();

        ShowPage("Home", FindNavButton("Home"));
        UpdateSamplingState();
        ShowToast("Interface preferences reset");
    }

    // ------------------------------------------------------------------- toast --

    private void AnimateToastCountdown(bool error)
    {
        ToastCountdown.Background = error ? ErrorAccent : (Brush)FindResource("Accent.Brush");
        ToastCountdownScale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
        ToastCountdownScale.ScaleX = 0;

        if (!MotionPolicy.Enabled) return;

        // Linear on purpose: the rail is a clock, not an ornament.
        ToastCountdownScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(1, 0, TimeSpan.FromSeconds(2.8)));
    }

    // ------------------------------------------------------------------ updates --

    private void SetUpdateChip(bool visible, string text)
    {
        UpdateChip.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
        UpdateChipText.Text = text;
    }

    private static string FirstLine(string text, int limit = 220)
    {
        foreach (var line in text.Split('\n'))
        {
            var trimmed = line.Trim();
            if (trimmed.Length == 0) continue;
            return trimmed.Length <= limit ? trimmed : trimmed[..limit] + "...";
        }

        return string.Empty;
    }

    /// <summary>Paints one update result into the title bar and the Settings card.</summary>
    private void ApplyUpdateResult(UpdateCheck check, bool announce)
    {
        _update = check;
        _settingsPage?.SetReleaseNotes(check.Error is null && !string.IsNullOrWhiteSpace(check.PageUrl));

        if (check.Error is not null)
        {
            _settingsPage?.SetUpdateStatus($"v{UpdateService.CurrentText} · check failed", false, false);
            _settingsPage?.SetUpdateNote(check.Error);
            SetUpdateChip(false, "UPDATE");
            if (announce) ShowToast(check.Error, true);
            return;
        }

        if (check.HasUpdate)
        {
            _settingsPage?.SetUpdateStatus(
                $"{check.Tag} is available · you are running v{UpdateService.CurrentText}", true, false);
            _settingsPage?.SetUpdateNote(string.IsNullOrWhiteSpace(check.Notes)
                ? "Click Install update to download the new build and restart into it."
                : FirstLine(check.Notes!));
            SetUpdateChip(true, check.Tag ?? "UPDATE");
            if (announce) ShowToast($"{check.Tag} is on GitHub - Settings > Updates to install");
            return;
        }

        _settingsPage?.SetUpdateStatus(
            $"v{UpdateService.CurrentText} is the latest published build.", false, false);
        _settingsPage?.SetUpdateNote("You are up to date. Nexus checks again on the next launch.");
        SetUpdateChip(false, "UPDATE");
    }

    private async Task CheckForUpdatesAsync(bool silent)
    {
        if (_checkingUpdate) return;
        _checkingUpdate = true;

        try
        {
            _settingsPage?.SetUpdateStatus(
                $"Checking GitHub for the newest release (you are on v{UpdateService.CurrentText})...", false, true);

            ApplyUpdateResult(await UpdateService.CheckAsync(), !silent);
        }
        catch (Exception ex)
        {
            _settingsPage?.SetUpdateNote("Update check failed: " + ex.Message);
            if (!silent) ShowToast("Update check failed", true);
        }
        finally
        {
            _checkingUpdate = false;
        }
    }

    private async Task InstallUpdateAsync()
    {
        var check = _update;
        if (check is null || !check.CanInstall)
        {
            ShowToast("No downloadable update is available", true);
            return;
        }

        try
        {
            _settingsPage?.SetUpdateStatus($"Downloading {check.Tag}...", false, true);
            var progress = new Progress<double>(value =>
                _settingsPage?.SetUpdateNote($"Downloading... {value * 100:0}%"));

            var zip = await UpdateService.DownloadAsync(check, progress);

            _settingsPage?.SetUpdateNote("Unpacking the new build...");
            var staged = UpdateService.Stage(zip, check);

            if (!UpdateService.TryStartApplier(staged, check.Latest?.ToString(3), out var reason))
            {
                _settingsPage?.SetUpdateStatus($"Could not install {check.Tag}.", true, false);
                _settingsPage?.SetUpdateNote(reason + " Run Run-Nexus.cmd from the repository instead.");
                ShowToast("Update could not be applied", true);
                return;
            }

            _settingsPage?.SetUpdateStatus("Update ready - restarting...", false, true);
            ShowToast("Nexus is restarting into the new build");
            await Task.Delay(900);
            Application.Current.Shutdown();
        }
        catch (Exception ex)
        {
            _settingsPage?.SetUpdateStatus("Update failed.", true, false);
            _settingsPage?.SetUpdateNote(ex.Message);
            ShowToast("Update failed: " + ex.Message, true);
        }
    }

    private void ShowToast(string message, bool error = false)
    {
        var accent = error ? ErrorAccent : (Brush)FindResource("Accent.Brush");
        ToastText.Text = message;
        ToastGlyph.Text = error ? "\uE783" : "\uE73E";
        ToastGlyph.Foreground = accent;
        ToastAccent.Background = accent;
        Toast.BorderBrush = error ? ErrorBorder : ToastBorder;
        AnimateToastCountdown(error);

        if (MotionPolicy.Enabled)
        {
            Toast.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(180))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            });
            ToastTx.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(16, 0, TimeSpan.FromMilliseconds(220))
            {
                EasingFunction = EaseOut
            });
        }
        else
        {
            Toast.BeginAnimation(OpacityProperty, null);
            Toast.Opacity = 1;
            ToastTx.BeginAnimation(TranslateTransform.YProperty, null);
            ToastTx.Y = 0;
        }

        if (_toastTimer is null)
        {
            _toastTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2.8) };
            _toastTimer.Tick += (_, _) =>
            {
                _toastTimer?.Stop();
                if (MotionPolicy.Enabled)
                {
                    Toast.BeginAnimation(OpacityProperty, new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(260)));
                    ToastTx.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(0, 16, TimeSpan.FromMilliseconds(260)));
                }
                else
                {
                    Toast.BeginAnimation(OpacityProperty, null);
                    Toast.Opacity = 0;
                    ToastTx.BeginAnimation(TranslateTransform.YProperty, null);
                    ToastTx.Y = 16;
                }
            };
        }

        _toastTimer.Stop();
        _toastTimer.Start();
    }

    // ----------------------------------------------------------------- chrome --

    private void Minimize_Click(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;

    private void Maximize_Click(object sender, RoutedEventArgs e) =>
        WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;

    // ---------------------------------------------------------- command palette --

    private void CommandPalette_Click(object sender, RoutedEventArgs e) => ToggleCommandPalette();

    private void ToggleCommandPalette()
    {
        if (CommandPaletteOverlay.Visibility == Visibility.Visible) CloseCommandPalette();
        else OpenCommandPalette();
    }

    private void OpenCommandPalette()
    {
        BuildPalette();
        PaletteInput.Text = string.Empty;
        FilterPalette(string.Empty);
        CommandPaletteOverlay.Visibility = Visibility.Visible;
        CommandPaletteOverlay.Opacity = 0;

        if (MotionPolicy.Enabled)
        {
            CommandPaletteOverlay.BeginAnimation(OpacityProperty,
                new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(150)) { EasingFunction = EaseOut });

            var shift = new TranslateTransform(0, -8);
            CommandPaletteCard.RenderTransform = shift;
            shift.BeginAnimation(TranslateTransform.YProperty,
                new DoubleAnimation(-8, 0, TimeSpan.FromMilliseconds(260)) { EasingFunction = SpringEase });
        }
        else
        {
            CommandPaletteOverlay.Opacity = 1;
            CommandPaletteCard.RenderTransform = null;
        }

        PaletteInput.Focus();
    }

    private void CloseCommandPalette()
    {
        CommandPaletteOverlay.Visibility = Visibility.Collapsed;
        CommandPaletteOverlay.Opacity = 1;
        CommandPaletteCard.RenderTransform = null;
        CommandButton.Focus();
    }

    private void CommandPaletteOverlay_MouseDown(object sender, MouseButtonEventArgs e) => CloseCommandPalette();

    private void CommandPaletteCard_MouseDown(object sender, MouseButtonEventArgs e) => e.Handled = true;

    private void CommandPaletteRoot_PreviewKeyDown(object sender, KeyEventArgs e)
    {
        if (CommandPaletteOverlay.Visibility != Visibility.Visible) return;

        // Keep tab focus inside the modal and return it to the search field instead
        // of letting focus escape to the dimmed window behind the overlay.
        if (e.Key == Key.Tab)
        {
            PaletteInput.Focus();
            e.Handled = true;
        }
        else if (e.Key == Key.Escape)
        {
            CloseCommandPalette();
            e.Handled = true;
        }
    }

    private void BuildPalette()
    {
        _paletteCommands.Clear();
        if (_navRows.Count == 0) CacheNavRows();

        foreach (var pair in _navRows)
        {
            var title = pair.Key;
            var row = pair.Value;
            _paletteCommands.Add(new PaletteCommand
            {
                Title = title,
                Hint = "Open this section",
                Glyph = row.Icon,
                Shortcut = title switch
                {
                    "Home" => "Ctrl 1",
                    "Review" => "Ctrl 2",
                    "Resources" => "Ctrl 3",
                    "Debloating" => "Ctrl 4",
                    "Startup" => "Ctrl 5",
                    "Settings" => "Ctrl 6",
                    _ => string.Empty
                },
                Category = "PAGE",
                Invoke = () => ShowPage(title, row)
            });
        }

        AddAction("Rescan system profile", "Measure CPU, memory, storage, services and packages", "\uE72C", "F5",
            () => Rescan_Click(this, new RoutedEventArgs()));
        AddAction("Export report", "Save the current measured profile as HTML or Markdown", "\uE8A5", "Ctrl E",
            () => ExportReport_Click(this, new RoutedEventArgs()));
        AddAction("Copy session summary", "Put the live session details on the clipboard", "\uE8C8", string.Empty,
            () => CopySession_Click(this, new RoutedEventArgs()));
        AddAction(_reduceMotion ? "Turn motion back on" : "Reduce motion", "Switch entrance and spring animation off or on", "\uE945", string.Empty,
            () => SetReduceMotion(!_reduceMotion));
        AddAction(_pauseWhenInactive ? "Keep monitoring in the background" : "Pause monitoring in the background",
            "Change whether live sampling pauses when another window is active", "\uE9D2", string.Empty,
            () =>
            {
                _pauseWhenInactive = !_pauseWhenInactive;
                AppState.Write("pauseInactive", _pauseWhenInactive ? "1" : "0");
                UpdateSamplingState();
                ConfigureSettingsPage();
            });
        AddAction("Open data folder", "Show scans, logs and remembered UI state", "\uE838", string.Empty, OpenDataFolder);
        AddAction("What's new", "Open the release log", "\uE946", string.Empty,
            () => WhatsNew_Click(this, new RoutedEventArgs()));
        AddAction("Clear cached profile", "Make the next profile scan start fresh", "\uE74D", string.Empty, ClearScanCache);

        foreach (var preset in ThemePreset.All)
        {
            var key = preset.Key;
            AddAction($"Theme · {preset.Name}", preset.Note, "\uE790",
                key == ThemeService.Current.Key ? "ACTIVE" : string.Empty,
                () => ApplyTheme(key));
        }

        AddAction("Cycle glass finish", "Solid, frosted or liquid surfaces", "\uE7B3", string.Empty,
            () => ApplyGlass(((int)ThemeService.Glass + 1) % 3));
        AddAction("Backdrop · Nebula", "Crimson atmosphere wash", "\uE81E",
            _backdrop == "nebula" ? "ACTIVE" : string.Empty, () => ApplyBackdrop("nebula"));
        AddAction("Backdrop · Ember", "Warm ember haze", "\uE81E",
            _backdrop == "ember" ? "ACTIVE" : string.Empty, () => ApplyBackdrop("ember"));
        AddAction("Backdrop · Bare", "No atmosphere layer", "\uE81E",
            _backdrop == "plain" ? "ACTIVE" : string.Empty, () => ApplyBackdrop("plain"));
        AddAction(_ambientGlow ? "Turn ambient glow off" : "Turn ambient glow on",
            "Tint the window with the palette's slow aurora", "\uE706", string.Empty,
            () => SetAmbientGlow(!_ambientGlow));
        AddAction(_ambientMotion ? "Freeze ambient drift" : "Animate ambient drift",
            "Keep the aurora still while leaving the glow on", "\uE706", string.Empty,
            () => SetAmbientMotion(!_ambientMotion));
        AddAction("Appearance settings", "Theme, glass, backdrop and ambience", "\uE713", string.Empty,
            () => ShowPage("Settings", FindNavButton("Settings")));
    }

    private void AddAction(string title, string hint, string glyph, string shortcut, Action action)
    {
        _paletteCommands.Add(new PaletteCommand
        {
            Title = title,
            Hint = hint,
            Glyph = glyph,
            Shortcut = shortcut,
            Category = "ACTION",
            Invoke = action
        });
    }

    private void PaletteInput_TextChanged(object sender, TextChangedEventArgs e)
    {
        PaletteInputHint.Visibility = PaletteInput.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed;
        FilterPalette(PaletteInput.Text);
    }

    private void FilterPalette(string query)
    {
        query = query.Trim();
        var results = query.Length == 0
            ? _paletteCommands.ToList()
            : _paletteCommands.Where(command =>
                    command.Title.Contains(query, StringComparison.CurrentCultureIgnoreCase) ||
                    command.Hint.Contains(query, StringComparison.CurrentCultureIgnoreCase) ||
                    command.Category.Contains(query, StringComparison.OrdinalIgnoreCase))
                .ToList();

        PaletteList.ItemsSource = results;
        PaletteList.SelectedIndex = results.Count > 0 ? 0 : -1;
        PaletteEmpty.Visibility = results.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        PaletteResultCount.Visibility = results.Count == 0 ? Visibility.Collapsed : Visibility.Visible;
        PaletteResultCount.Text = $"{results.Count} result{(results.Count == 1 ? string.Empty : "s")}";
        if (results.Count > 0) PaletteList.ScrollIntoView(results[0]);
    }

    private void PaletteInput_PreviewKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            CloseCommandPalette();
            e.Handled = true;
            return;
        }

        if (e.Key == Key.Enter)
        {
            OpenPaletteSelection();
            e.Handled = true;
            return;
        }

        if (e.Key == Key.Down || e.Key == Key.Up)
        {
            if (PaletteList.Items.Count == 0) return;
            var delta = e.Key == Key.Down ? 1 : -1;
            var next = Math.Clamp(PaletteList.SelectedIndex + delta, 0, PaletteList.Items.Count - 1);
            PaletteList.SelectedIndex = next;
            PaletteList.ScrollIntoView(PaletteList.SelectedItem);
            e.Handled = true;
        }
    }

    private void PaletteList_PreviewMouseLeftButtonUp(object sender, MouseButtonEventArgs e)
    {
        if (e.OriginalSource is not DependencyObject source) return;
        var container = ItemsControl.ContainerFromElement(PaletteList, source) as ListBoxItem;
        if (container is null) return;

        PaletteList.SelectedItem = container.DataContext;
        OpenPaletteSelection();
        e.Handled = true;
    }

    private void OpenPaletteSelection()
    {
        if (PaletteList.SelectedItem is not PaletteCommand command) return;
        CloseCommandPalette();
        command.Invoke();
    }

    // ------------------------------------------------------------------- misc --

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

    private void CacheNavRows()
    {
        _navRows.Clear();
        foreach (var row in NavList.Children.OfType<NavRow>())
        {
            var label = row.Content?.ToString();
            if (!string.IsNullOrWhiteSpace(label)) _navRows[label] = row;
        }
    }

    // ------------------------------------------------------------------ export --

    private async void ExportReport_Click(object sender, RoutedEventArgs e)
    {
        if (_exporting) return;
        _exporting = true;
        SetReportBusy(true);

        try
        {
            if (_startupPage is null) EnsureStartupPage();
            if (_debloatPage is null) EnsureDebloatPage();

            ShowToast("Preparing report data...");
            var startupTask = _startupPage?.EnsureLoadedAsync() ?? Task.FromResult(false);
            var debloatTask = _debloatPage?.EnsureLoadedAsync() ?? Task.FromResult(false);
            var both = Task.WhenAll(startupTask, debloatTask);

            var finished = await Task.WhenAny(both, Task.Delay(TimeSpan.FromSeconds(20)));
            var startupReady = startupTask.IsCompletedSuccessfully && startupTask.Result;
            var debloatReady = debloatTask.IsCompletedSuccessfully && debloatTask.Result;
            if (finished != both || !startupReady || !debloatReady)
                ShowToast("Some report data is unavailable", true);

            var dialog = new SaveReportDialog($"nexus-report-{DateTime.Now:yyyyMMdd-HHmm}") { Owner = this };
            if (dialog.ShowDialog() != true || dialog.SavedPath.Length == 0) return;

            var snapshot = BuildSnapshot();
            var isMarkdown = dialog.SavedPath.EndsWith(".md", StringComparison.OrdinalIgnoreCase);
            var content = isMarkdown ? ReportExporter.ToMarkdown(snapshot) : ReportExporter.ToHtml(snapshot);

            File.WriteAllText(dialog.SavedPath, content, new System.Text.UTF8Encoding(false));
            ShowToast(isMarkdown ? "Markdown report exported" : "HTML report exported - opens in Chrome");

            if (!isMarkdown)
                Process.Start(new ProcessStartInfo(dialog.SavedPath) { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            ShowToast("Export failed: " + ex.Message, true);
        }
        finally
        {
            _exporting = false;
            SetReportBusy(false);
        }
    }

    private void SetReportBusy(bool busy)
    {
        if (ReportButton is not null)
        {
            ReportButton.IsEnabled = !busy;
            ReportButton.Content = busy ? "Preparing…" : "Report";
        }

        _debloatPage?.SetExportBusy(busy);
    }

    private ReportSnapshot BuildSnapshot()
    {
        var specs = _specs;
        var hardware = _sampler.Latest;
        var startupScanned = _startupPage?.HasData == true;
        var startupComplete = _startupPage?.Complete == true;
        var startup = startupScanned ? _startupPage!.Entries : Array.Empty<StartupEntry>();
        var debloatScanned = _debloatPage?.HasData == true;
        var plan = debloatScanned ? _debloatPage!.Plan : null;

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
            startupScanned ? startup.Count : -1,
            startup,
            plan?.Matches ?? Array.Empty<DebloatCandidate>(),
            plan?.CatalogueSize ?? -1,
            startupScanned,
            startupComplete,
            debloatScanned);
    }

    private static double? Fix(double value) => double.IsNaN(value) ? null : value;

    private void Close_Click(object sender, RoutedEventArgs e) => Close();
}
