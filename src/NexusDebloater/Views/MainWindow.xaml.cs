using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Threading;
using Path = System.IO.Path;
using NexusDebloater.Controls;
using NexusDebloater.Models;
using NexusDebloater.Services;
using NexusDebloater.Services.Detection;
using NexusDebloater.Services.Theming;
using NexusDebloater.Services.Updates;

namespace NexusDebloater.Views;

public partial class MainWindow : Window
{
    private sealed record PageMeta(string Key, string Title, string Subtitle, string IconKey, string Shortcut);

    private static readonly PageMeta[] Catalogue =
    {
        new("overview", "Overview", "System status, storage, apps and cleanup at a glance", "Ico.Home", "Ctrl+1"),
        new("health", "System Health", "Measured readings and honest warnings", "Ico.Health", "Ctrl+2"),
        new("installed", "Installed Apps", "Inventory, details and supported removal", "Ico.Installed", "Ctrl+3"),
        new("debloat", "App Removal", "Review optional preinstalled software by risk", "Ico.Debloat", "Ctrl+4"),
        new("components", "Windows Components", "Optional features and protected protections", "Ico.Components", ""),
        new("cleanup", "Cleanup", "Temporary files and caches you choose to clean", "Ico.Cleanup", "Ctrl+6"),
        new("startup", "Startup Apps", "Read-only inventory of what opens with Windows", "Ico.Startup", "Ctrl+7"),
        new("performance", "Performance", "Live CPU, GPU, memory and disk readings", "Ico.Gauge", "Ctrl+8"),
        new("privacy", "Privacy & Settings", "Explanations and shortcuts to Windows Settings", "Ico.Privacy", ""),
        new("storage", "Storage Explorer", "Drives and a read-only folder browser", "Ico.Storage", "Ctrl+9"),
        new("sysinfo", "System Information", "Windows, hardware and runtime details", "Ico.Machine", ""),
        new("activity", "Activity & History", "Every action Nexus has recorded locally", "Ico.Activity", "Ctrl+0"),
        new("restore", "Restore Centre", "Backups, recovery notes and reversible settings", "Ico.Restore", ""),
        new("diagnostics", "Diagnostics", "Health of this Nexus installation", "Ico.Diagnostics", ""),
        new("settings", "Settings", "Appearance, behaviour, storage and about", "Ico.Settings", "Ctrl+,")
    };

    private readonly LiveMetrics _metrics = new();
    private readonly HardwareSampler _sampler = new();
    private readonly Dictionary<string, NavRow> _navRows = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, FrameworkElement> _pages = new(StringComparer.OrdinalIgnoreCase);
    private readonly DispatcherTimer _sampleTimer = new() { Interval = TimeSpan.FromSeconds(1) };
    private DispatcherTimer? _toastTimer;

    private bool _loaded;
    private bool _scanning;
    private bool _cleanupScanning;
    private bool _startMaximized;
    private bool _userPaused;
    private bool _pauseInactive = true;
    private bool _notifications = true;
    private bool _autoScan = true;
    private bool _searchApps = true;
    private bool _autoUpdate = true;
    private bool _defaultGpuChart;
    private double _uiScale = 1.0;
    private string _pageKey = "overview";

    private SystemSpecs? _specs;
    private AppInventory? _inventory;
    private CleanupScan? _cleanup;
    private ProtectionSnapshot _protection = ProtectionSnapshot.Unknown;
    private LiveSnapshot _snapshot = LiveSnapshot.Empty;

    // Fields shared with MainWindow.Commands.cs.
    private UpdateCheck? _update;
    private bool _releasePageAvailable;
    private bool _checkingUpdate;
    private bool _installingUpdate;
    private bool _exporting;
    private bool _paletteOpen;

    public MainWindow()
    {
        InitializeComponent();

        RestoreGeometry();
        ClampToWorkArea();
        CacheNavRows();
        ApplyPreferences();

        SourceInitialized += (_, _) => { WindowFrame.Apply(this); ApplyWindowChromeState(); };
        Loaded += OnWindowLoaded;
        Closing += (_, _) => { SaveGeometry(); AppState.Flush(); };
        Closed += OnWindowClosed;
        StateChanged += OnWindowStateChanged;
        Activated += (_, _) => { ThemeService.Refresh(); UpdateSamplingState(); };
        Deactivated += (_, _) => UpdateSamplingState();
        IsVisibleChanged += (_, _) => UpdateSamplingState();
        _sampleTimer.Tick += TickSample;
        PreviewKeyDown += OnShellPreviewKeyDown;
    }

    // ============================================================== lifecycle ==

    private async void OnWindowLoaded(object sender, RoutedEventArgs e)
    {
        if (_loaded) return;
        _loaded = true;

        if (_startMaximized) WindowState = WindowState.Maximized;
        ApplyWindowChromeState();

        ThemeService.Changed += OnThemeChanged;
        UpdateIdentity();

        try { _metrics.Open(); } catch { }
        try { _sampler.Start(); } catch { }
        UpdateSamplingState();

        NavigateTo(ResolveStartupPage(), remember: false);

        if (_autoScan)
        {
            var idle = Dispatcher.InvokeAsync(() => { }, DispatcherPriority.ApplicationIdle).Task;
            await Task.WhenAny(idle, Task.Delay(700));
            if (!IsVisible) return;
            await ScanSystemAsync(force: false, manual: false);
        }
        else
        {
            SidebarScanNote.Text = "Press F5 to scan";
            StatusOpText.Text = "Idle";
        }

        if (_autoUpdate) _ = CheckForUpdatesAsync(automatic: true);
    }

    private void OnWindowClosed(object? sender, EventArgs e)
    {
        ThemeService.Changed -= OnThemeChanged;
        _sampleTimer.Stop();
        _toastTimer?.Stop();
        try { _sampler.Dispose(); } catch { }
        try { _metrics.Dispose(); } catch { }
        SaveGeometry();
        AppState.Flush();
        _pages.Clear();
        _navRows.Clear();
    }

    private string ResolveStartupPage()
    {
        var preferred = AppState.Read("startupPage");
        if (string.IsNullOrWhiteSpace(preferred)) preferred = "overview";
        if (string.Equals(preferred, "last", StringComparison.OrdinalIgnoreCase))
            preferred = AppState.Read("lastPage") ?? "overview";
        return Catalogue.Any(page => page.Key.Equals(preferred, StringComparison.OrdinalIgnoreCase))
            ? preferred.ToLowerInvariant()
            : "overview";
    }

    // ================================================================= chrome ==

    private void CacheNavRows()
    {
        _navRows["overview"] = NavOverview;
        _navRows["health"] = NavHealth;
        _navRows["installed"] = NavInstalled;
        _navRows["debloat"] = NavDebloat;
        _navRows["components"] = NavComponents;
        _navRows["cleanup"] = NavCleanup;
        _navRows["startup"] = NavStartup;
        _navRows["performance"] = NavPerformance;
        _navRows["privacy"] = NavPrivacy;
        _navRows["storage"] = NavStorage;
        _navRows["sysinfo"] = NavSysInfo;
        _navRows["activity"] = NavActivity;
        _navRows["restore"] = NavRestore;
        _navRows["diagnostics"] = NavDiagnostics;
        _navRows["settings"] = NavSettings;
    }

    private void UpdateIdentity()
    {
        AppVersionText.Text = AppInfo.Display;
        var buildKey = AppInfo.State switch
        {
            BuildState.Clean => "Success.Brush",
            BuildState.Dirty => "Warning.Brush",
            _ => "Text.Secondary"
        };
        BuildStateDot.SetResourceReference(Shape.FillProperty, buildKey);
        BuildInfoButton.ToolTip =
            $"{AppInfo.ShortDisplay}\n{AppInfo.BuildKind} · built {AppInfo.BuildTimeText}\n{AppInfo.BuildNote}";

        ThemeToggleIcon.Data = (Geometry)FindResource(ThemeService.IsDark ? "Ico.Sun" : "Ico.Moon");
        ThemeToggleButton.ToolTip = ThemeService.IsDark
            ? "Switch to light theme (Ctrl+Shift+T)"
            : "Switch to dark theme (Ctrl+Shift+T)";

        try { WindowFrame.Apply(this); } catch { }
        ApplyWindowChromeState();
    }

    private void OnThemeChanged(object? sender, EventArgs e)
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.BeginInvoke(new Action(UpdateIdentity));
            return;
        }

        UpdateIdentity();
    }

    private void ApplyWindowChromeState()
    {
        if (RootFrame is null || MaximizeIcon is null || MaximizeButton is null) return;
        var maximized = WindowState == WindowState.Maximized;
        RootFrame.Margin = maximized ? new Thickness(7) : new Thickness(0);
        MaximizeIcon.Data = (Geometry)FindResource(maximized ? "Ico.RestoreWindow" : "Ico.Maximize");
        MaximizeButton.ToolTip = maximized ? "Restore" : "Maximize";
    }

    private void OnWindowStateChanged(object? sender, EventArgs e)
    {
        ApplyWindowChromeState();
        UpdateSamplingState();
    }

    private void Minimize_Click(object sender, RoutedEventArgs e) => WindowState = WindowState.Minimized;

    private void Maximize_Click(object sender, RoutedEventArgs e) =>
        WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;

    private void Close_Click(object sender, RoutedEventArgs e) => Close();

    private void BuildInfo_Click(object sender, RoutedEventArgs e) => ShowBuildInfo();

    private void ThemeToggle_Click(object sender, RoutedEventArgs e) => ToggleThemeFromShell();

    private void StatusSettings_Click(object sender, RoutedEventArgs e) => NavigateTo("settings");

    private void UpdateChip_Click(object sender, RoutedEventArgs e) => NavigateTo("settings");

    private void Nav_Click(object sender, RoutedEventArgs e)
    {
        if (sender is NavRow { Tag: string key }) NavigateTo(key);
    }

    private void Rescan_Click(object sender, RoutedEventArgs e) => _ = ScanSystemAsync(force: true, manual: true);

    // =============================================================== geometry ==

    private static string GeometryFile => Path.Combine(AppInfo.DataFolder, "window.txt");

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

    // ============================================================ preferences ==

    private void ApplyPreferences()
    {
        var motion = AppState.Read("reduceMotion");
        MotionPolicy.SetReduced(motion is null ? !SystemParameters.ClientAreaAnimation : motion == "1");

        _pauseInactive = AppState.Read("pauseInactive") is not "0";
        _notifications = AppState.Read("notifications") is not "0";
        _autoScan = AppState.Read("autoScan") is not "0";
        _searchApps = AppState.Read("searchApps") is not "0";
        _autoUpdate = AppState.Read("autoUpdate") is not "0";
        _defaultGpuChart = AppState.Read("chart") == "gpu";
        _uiScale = AppState.Read("uiScale") switch { "110" => 1.10, "120" => 1.20, _ => 1.0 };

        ApplyContentScale();
        if (FindPage<PerformancePage>("performance") is { } performance)
            performance.SetDefaultSeries(_defaultGpuChart);
        UpdateSamplingState();
    }

    private void ApplyContentScale()
    {
        if (PageSurface is null || PageScroll is null) return;
        if (Math.Abs(_uiScale - 1.0) < 0.001)
        {
            PageSurface.LayoutTransform = Transform.Identity;
            PageScroll.HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled;
        }
        else
        {
            PageSurface.LayoutTransform = new ScaleTransform(_uiScale, _uiScale);
            PageScroll.HorizontalScrollBarVisibility = ScrollBarVisibility.Auto;
        }
    }

    // ============================================================== navigation ==

    private void NavigateTo(string key, bool remember = true)
    {
        if (string.IsNullOrWhiteSpace(key)) return;
        var meta = Catalogue.FirstOrDefault(page => page.Key.Equals(key, StringComparison.OrdinalIgnoreCase));
        if (meta is null) return;
        key = meta.Key;

        if (string.Equals(_pageKey, key, StringComparison.OrdinalIgnoreCase) &&
            _pages.ContainsKey(key) && PageHost.Content is not null)
        {
            ActivatePage(key, _pages[key]);
            return;
        }

        if (_pages.ContainsKey(_pageKey)) SetPageActive(_pageKey, false);

        _pageKey = key;
        var page = EnsurePage(key);
        PageHost.Content = page;

        foreach (var pair in _navRows)
            pair.Value.IsActive = string.Equals(pair.Key, key, StringComparison.OrdinalIgnoreCase);

        PageContextTitle.Text = meta.Title;
        StatusPageText.Text = "Workspace · " + meta.Title;
        PageScroll.ScrollToTop();
        ActivatePage(key, page);
        if (remember) AppState.Write("lastPage", key);
    }

    private T? FindPage<T>(string key) where T : FrameworkElement =>
        _pages.TryGetValue(key, out var page) ? page as T : null;

    private FrameworkElement EnsurePage(string key)
    {
        if (_pages.TryGetValue(key, out var existing)) return existing;

        FrameworkElement page = key switch
        {
            "overview" => CreateOverviewPage(),
            "health" => CreateHealthPage(),
            "installed" => CreateInstalledPage(),
            "debloat" => CreateDebloatPage(),
            "components" => CreateComponentsPage(),
            "cleanup" => CreateCleanupPage(),
            "startup" => CreateStartupPage(),
            "performance" => CreatePerformancePage(),
            "privacy" => CreatePrivacyPage(),
            "storage" => CreateStoragePage(),
            "sysinfo" => CreateSystemInfoPage(),
            "activity" => CreateActivityPage(),
            "restore" => CreateRestorePage(),
            "diagnostics" => CreateDiagnosticsPage(),
            "settings" => CreateSettingsPage(),
            _ => CreateOverviewPage()
        };

        page.Loaded += (_, _) => ApplyContentScale();
        _pages[key] = page;
        return page;
    }

    private FrameworkElement CreateOverviewPage()
    {
        var page = new OverviewPage();
        page.NavigateRequested += target => NavigateTo(target);
        page.RescanRequested += () => _ = ScanSystemAsync(force: true, manual: true);
        page.CleanupScanRequested += () => _ = ScanCleanupOnlyAsync();
        SyncOverview(page);
        return page;
    }

    private FrameworkElement CreateHealthPage()
    {
        var page = new HealthPage();
        page.NavigateRequested += target => NavigateTo(target);
        page.ApplySpecs(_specs);
        page.ApplyProtection(_protection);
        page.ApplyLive(_snapshot);
        return page;
    }

    private FrameworkElement CreateInstalledPage()
    {
        var page = new InstalledAppsPage();
        page.ToastRequested += PageToast;
        page.InventoryChanged += OnInventoryChanged;
        return page;
    }

    private FrameworkElement CreateDebloatPage()
    {
        var page = new DebloatPage();
        page.ToastRequested += PageToast;
        page.OpenInstalledRequested += query =>
        {
            NavigateTo("installed");
            if (FindPage<InstalledAppsPage>("installed") is { } installed) installed.FocusApp(query);
        };
        return page;
    }

    private FrameworkElement CreateComponentsPage()
    {
        var page = new ComponentsPage();
        page.ToastRequested += PageToast;
        return page;
    }

    private FrameworkElement CreateCleanupPage()
    {
        var page = new CleanupPage();
        page.ToastRequested += PageToast;
        page.CleanupChanged += OnCleanupChanged;
        return page;
    }

    private FrameworkElement CreateStartupPage()
    {
        var page = new StartupPage();
        page.ToastRequested += PageToast;
        return page;
    }

    private FrameworkElement CreatePerformancePage()
    {
        var page = new PerformancePage();
        page.PauseChanged += OnPerformancePauseChanged;
        page.ToastRequested += PageToast;
        page.ApplySpecs(_specs);
        page.SetDefaultSeries(_defaultGpuChart);
        page.SetPaused(_userPaused);
        page.ApplyLive(_snapshot);
        return page;
    }

    private FrameworkElement CreatePrivacyPage()
    {
        var page = new PrivacyPage();
        page.ToastRequested += PageToast;
        return page;
    }

    private FrameworkElement CreateStoragePage()
    {
        var page = new StoragePage();
        page.ToastRequested += PageToast;
        return page;
    }

    private FrameworkElement CreateSystemInfoPage()
    {
        var page = new SystemInfoPage();
        page.ToastRequested += PageToast;
        page.ApplySpecs(_specs);
        return page;
    }

    private FrameworkElement CreateActivityPage()
    {
        var page = new ActivityPage();
        page.ToastRequested += PageToast;
        return page;
    }

    private FrameworkElement CreateRestorePage()
    {
        var page = new RestorePage();
        page.ToastRequested += PageToast;
        page.UndoRequested += UndoRecord;
        return page;
    }

    private FrameworkElement CreateDiagnosticsPage()
    {
        var page = new DiagnosticsPage();
        page.ToastRequested += PageToast;
        page.RescanRequested += () => _ = ScanSystemAsync(force: true, manual: true);
        page.ExportRequested += () => _ = ExportReportAsync();
        page.ClearCacheRequested += ClearCachedScanData;
        page.ClearHistoryRequested += () => _ = ClearHistoryFromDiagnosticsAsync();
        return page;
    }

    private FrameworkElement CreateSettingsPage()
    {
        var page = new SettingsPage();
        page.ToastRequested += PageToast;
        page.PreferencesChanged += ApplyPreferences;
        page.SaveStateChanged += SetSaveState;
        page.ClearCacheRequested += ClearCachedScanData;
        page.WhatsNewRequested += ShowWhatsNew;
        page.BuildInfoRequested += ShowBuildInfo;
        page.CheckUpdatesRequested += () => _ = CheckForUpdatesAsync(automatic: false);
        page.InstallUpdateRequested += () => _ = InstallUpdateAsync();
        page.OpenReleaseNotesRequested += OpenReleasePage;
        page.NavigateRequested += target => NavigateTo(target);
        return page;
    }

    private void PageToast(string message, bool success) => ShowToast(message, !success);

    private void SetPageActive(string key, bool active)
    {
        if (!_pages.TryGetValue(key, out var page)) return;
        switch (page)
        {
            case PerformancePage performance: performance.SetActive(active); break;
            case StartupPage startup: startup.SetActive(active); break;
            case InstalledAppsPage installed: installed.SetActive(active); break;
            case DebloatPage debloat: debloat.SetActive(active); break;
            case CleanupPage cleanup: cleanup.SetActive(active); break;
            case ComponentsPage components: components.SetActive(active); break;
            case StoragePage storage: storage.SetActive(active); break;
            case SystemInfoPage sysInfo: sysInfo.SetActive(active); break;
            case ActivityPage activity: activity.SetActive(active); break;
            case RestorePage restore: restore.SetActive(active); break;
            case DiagnosticsPage diagnostics: diagnostics.SetActive(active); break;
        }
    }

    private void ActivatePage(string key, FrameworkElement page)
    {
        switch (page)
        {
            case OverviewPage overview:
                overview.ApplySpecs(_specs, _specs?.ScannedAt);
                overview.ApplyProtection(_protection);
                overview.ApplyLive(_snapshot);
                overview.SetScanning(_scanning);
                overview.Activate();
                break;
            case HealthPage health:
                health.ApplySpecs(_specs);
                health.ApplyProtection(_protection);
                health.ApplyLive(_snapshot);
                health.Activate();
                break;
            case PerformancePage performance:
                performance.SetActive(true);
                performance.SetDefaultSeries(_defaultGpuChart);
                performance.SetPaused(_userPaused);
                performance.ApplySpecs(_specs);
                performance.ApplyLive(_snapshot);
                break;
            case StartupPage startup:
                startup.SetActive(true);
                break;
            case InstalledAppsPage installed:
                installed.SetActive(true);
                if (_inventory is not null && _scanning) _ = installed.RefreshAsync(false);
                break;
            case DebloatPage debloat:
                debloat.SetActive(true);
                break;
            case CleanupPage cleanup:
                cleanup.SetActive(true);
                _ = cleanup.RefreshAsync(false);
                break;
            case ComponentsPage components:
                components.SetActive(true);
                break;
            case StoragePage storage:
                storage.SetActive(true);
                break;
            case SystemInfoPage sysInfo:
                sysInfo.ApplySpecs(_specs);
                sysInfo.SetActive(true);
                break;
            case ActivityPage activity:
                activity.SetActive(true);
                activity.Refresh();
                break;
            case RestorePage restore:
                restore.SetActive(true);
                break;
            case DiagnosticsPage diagnostics:
                diagnostics.SetActive(true);
                diagnostics.Refresh();
                break;
            case SettingsPage settings:
                settings.Reload();
                break;
        }
    }

    // =================================================================== data ==

    private void SyncOverview(OverviewPage page)
    {
        page.ApplySpecs(_specs, _specs?.ScannedAt);
        page.ApplyLive(_snapshot);
        page.ApplyInventory(_inventory, false);
        page.ApplyCleanup(_cleanup, false);
        page.ApplyProtection(_protection);
        page.SetScanning(_scanning);
        page.RefreshActivity();
    }

    private void SyncOverviewIfExists()
    {
        if (FindPage<OverviewPage>("overview") is { } overview) SyncOverview(overview);
    }

    private async Task ScanSystemAsync(bool force, bool manual)
    {
        if (_scanning)
        {
            if (manual) ShowToast("A scan is already running.", false);
            return;
        }

        _scanning = true;
        SetScanBusy(true);

        var specsTask = Task.Run(SystemDetector.Detect);
        var inventoryTask = InstalledAppsService.ScanAsync(force);
        var cleanupTask = CleanupService.ScanAsync(force);
        var protectionTask = ProtectionProbe.CheckAsync();

        var errors = new List<string>();

        try
        {
            var specs = await specsTask;
            if (specs is not null)
            {
                _specs = specs;
                _ = Task.Run(() => ScanCache.Save(specs, ScanCache.Generation));
            }
        }
        catch (Exception ex)
        {
            errors.Add("System detection: " + ex.Message);
        }

        try
        {
            var inventory = await inventoryTask;
            if (inventory is not null) _inventory = inventory;
        }
        catch (Exception ex)
        {
            errors.Add("Installed apps: " + ex.Message);
        }

        try
        {
            var cleanup = await cleanupTask;
            if (cleanup is not null) _cleanup = cleanup;
        }
        catch (Exception ex)
        {
            errors.Add("Cleanup preview: " + ex.Message);
        }

        try
        {
            _protection = await protectionTask;
        }
        catch (Exception ex)
        {
            _protection = new ProtectionSnapshot(false, null, null, Array.Empty<string>(),
                "Security status unavailable", ex.Message);
        }

        _scanning = false;
        SetScanBusy(false);
        ApplyScanResults();

        if (FindPage<InstalledAppsPage>("installed") is { } installed && _pageKey == "installed")
            _ = installed.RefreshAsync(false);
        if (FindPage<CleanupPage>("cleanup") is { } cleanupPage && _pageKey == "cleanup")
            _ = cleanupPage.RefreshAsync(false);

        var complete = errors.Count == 0 && _specs is not null && _inventory is not null && _cleanup is not null;
        if (manual)
        {
            var detail = errors.Count == 0
                ? $"Windows: {(_specs?.WindowsEdition ?? "n/a")} · Apps: {_inventory?.Apps.Count ?? 0:N0} · Cleanup preview: {CleanupService.FormatBytes(CleanupEligibleBytes())}"
                : "Some data could not be read. " + string.Join(" ", errors);
            ActivityLog.Add("System scan", Environment.MachineName, complete ? "Completed" : "Partial", detail,
                "Scan", complete);
            ShowToast(complete ? "System scan complete." : "Scan finished — some data was unavailable.", !complete);
        }
    }

    private async Task ScanCleanupOnlyAsync()
    {
        if (_scanning || _cleanupScanning)
        {
            if (_scanning) ShowToast("A full scan is already running.", false);
            return;
        }

        _cleanupScanning = true;
        if (FindPage<OverviewPage>("overview") is { } overview) overview.ApplyCleanup(_cleanup, true);
        StatusOpText.Text = "Scanning temporary files…";

        try
        {
            var scan = await CleanupService.ScanAsync(force: true);
            _cleanup = scan;
            if (FindPage<OverviewPage>("overview") is { } view) view.ApplyCleanup(_cleanup, false);
            if (FindPage<CleanupPage>("cleanup") is { } page) _ = page.RefreshAsync(false);
            UpdateNavBadges();
            var bytes = CleanupEligibleBytes();
            var files = _cleanup.Categories.Where(category => !category.IsRecycleBin).Sum(category => category.Files);
            ActivityLog.Add("Cleanup preview scanned", "Safe temporary locations", "Completed",
                $"Found {files:N0} files ({CleanupService.FormatBytes(bytes)}) in safe cleanup categories. Nothing was deleted.",
                "Cleanup", true);
            ShowToast(scan.Error is null
                ? $"Cleanup preview ready · {CleanupService.FormatBytes(bytes)} potentially eligible."
                : "Cleanup preview finished with an issue: " + scan.Error, scan.Error is not null);
        }
        catch (Exception ex)
        {
            if (FindPage<OverviewPage>("overview") is { } view) view.ApplyCleanup(_cleanup, false);
            ShowToast("Cleanup preview scan failed: " + ex.Message, true);
        }
        finally
        {
            _cleanupScanning = false;
            if (!_scanning) StatusOpText.Text = "Idle";
        }
    }

    private long CleanupEligibleBytes() =>
        _cleanup?.Categories.Where(category => !category.IsRecycleBin).Sum(category => category.Bytes) ?? 0;

    private void SetScanBusy(bool busy)
    {
        FindPage<OverviewPage>("overview")?.SetScanning(busy);
        SidebarScanButton.IsEnabled = !busy;
        SidebarScanNote.Text = busy
            ? "Scanning system…"
            : _specs is { } specs
                ? $"Last scan {specs.ScannedAt:HH:mm}"
                : "Not scanned yet";
        if (busy) StatusOpText.Text = "Scanning system…";
        else if (!_cleanupScanning) StatusOpText.Text = "Idle";
    }

    private void ApplyScanResults()
    {
        SyncOverviewIfExists();

        if (FindPage<HealthPage>("health") is { } health)
        {
            health.ApplySpecs(_specs);
            health.ApplyProtection(_protection);
            health.ApplyLive(_snapshot);
        }

        if (FindPage<PerformancePage>("performance") is { } performance)
        {
            performance.ApplySpecs(_specs);
            performance.ApplyLive(_snapshot);
        }

        if (FindPage<SystemInfoPage>("sysinfo") is { } sysInfo) sysInfo.ApplySpecs(_specs);

        UpdateNavBadges();
        UpdateStatusBar();
    }

    private void UpdateNavBadges()
    {
        var removable = _inventory?.RemovableCount ?? 0;
        NavInstalled.Badge = removable > 0 ? removable.ToString("N0") : string.Empty;
        var cleanupBytes = CleanupEligibleBytes();
        NavCleanup.Badge = cleanupBytes > 0 ? CleanupService.FormatBytes(cleanupBytes) : string.Empty;
    }

    private void UpdateStatusBar()
    {
        if (_specs is { } specs)
        {
            var edition = string.IsNullOrWhiteSpace(specs.WindowsEdition) || specs.WindowsEdition == "n/a"
                ? "Windows"
                : TrimEdition(specs.WindowsEdition);
            var build = specs.BuildNumber > 0 ? $" · Build {specs.BuildNumber}" : string.Empty;
            StatusLeftText.Text = edition + build;
            StatusDot.SetResourceReference(Shape.FillProperty, "Success.Brush");
            StatusLeftText.ToolTip = $"Scanned {specs.ScannedAt:dd MMM yyyy HH:mm}\n{specs.ScanStatus}";
        }
        else
        {
            StatusLeftText.Text = _scanning ? "Detecting system…" : "System detection unavailable";
            StatusDot.SetResourceReference(Shape.FillProperty, _scanning ? "Warning.Brush" : "Text.Muted");
            StatusLeftText.ToolTip = "System details have not been detected yet. Run a scan with F5.";
        }

        ProtectionDot.SetResourceReference(Shape.FillProperty, _protection.BadgeColorKey);
        ProtectionStatusText.Text = _protection.Summary;
        ProtectionStatusText.ToolTip = _protection.Detail;
        ProtectionDot.ToolTip = _protection.Detail;
    }

    private static string TrimEdition(string edition) =>
        edition.Replace("Microsoft Windows", "Windows", StringComparison.OrdinalIgnoreCase).Trim();

    private void OnInventoryChanged()
    {
        _inventory = InstalledAppsService.Cached ?? _inventory;
        SyncOverviewIfExists();
        UpdateNavBadges();
        UpdateStatusBar();
        if (FindPage<DebloatPage>("debloat") is { } debloat) _ = debloat.RefreshAsync(true);
    }

    private async void OnCleanupChanged()
    {
        _cleanup = CleanupService.Cached;
        SyncOverviewIfExists();
        UpdateNavBadges();
        try
        {
            _cleanup = await CleanupService.ScanAsync(force: true);
            SyncOverviewIfExists();
            UpdateNavBadges();
        }
        catch
        {
            // The cleanup page owns the report; the overview keeps its last real scan.
        }
    }

    /// <summary>Quiet first-paint entrance, called once by App after the splash closes.</summary>
    public void PlayIntro()
    {
        if (!MotionPolicy.Enabled || PageHost is null) return;
        var offset = new TranslateTransform(0, 0);
        PageHost.RenderTransform = offset;
        PageHost.Opacity = 1;
        var ease = new System.Windows.Media.Animation.CubicEase
        {
            EasingMode = System.Windows.Media.Animation.EasingMode.EaseOut
        };
        PageHost.BeginAnimation(OpacityProperty, new System.Windows.Media.Animation.DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(230))
        {
            EasingFunction = ease,
            FillBehavior = System.Windows.Media.Animation.FillBehavior.Stop
        });
        offset.BeginAnimation(TranslateTransform.YProperty, new System.Windows.Media.Animation.DoubleAnimation(9, 0, TimeSpan.FromMilliseconds(260))
        {
            EasingFunction = ease,
            FillBehavior = System.Windows.Media.Animation.FillBehavior.Stop
        });
    }

    // ================================================================ sampling ==

    private void UpdateSamplingState()
    {
        if (!_loaded || SamplingStatusText is null)
        {
            if (SamplingStatusText is not null) SamplingStatusText.Text = "Sampling idle";
            return;
        }

        var visible = IsVisible && WindowState != WindowState.Minimized;
        var shouldSample = visible && !_userPaused && !(_pauseInactive && !IsActive);
        _sampler.Paused = !shouldSample;

        if (shouldSample)
        {
            if (!_sampleTimer.IsEnabled)
            {
                _sampleTimer.Start();
                TickSample(null, EventArgs.Empty);
            }

            SamplingStatusText.Text = "Monitoring · 1 Hz";
            SamplingStatusText.ToolTip = "Live CPU, GPU, memory and disk readings refresh once per second.";
        }
        else
        {
            _sampleTimer.Stop();
            SamplingStatusText.Text = _userPaused ? "Monitoring paused" : "Monitoring idle";
            SamplingStatusText.ToolTip = _userPaused
                ? "Live monitoring is paused on the Performance page."
                : _pauseInactive
                    ? "Sampling pauses while the window is in the background."
                    : "Sampling pauses while the window is minimised.";
        }
    }

    private void TickSample(object? sender, EventArgs e)
    {
        try { _metrics.Sample(); } catch { }
        var hardware = _sampler.Latest;
        var snapshot = new LiveSnapshot(
            _metrics.CpuLoad,
            hardware.GpuUtilization,
            hardware.CpuTempC,
            hardware.GpuTempC,
            _metrics.RamUsedPercent,
            _metrics.RamUsedBytes,
            _metrics.RamTotalBytes,
            _metrics.DiskUsedPercent,
            _metrics.DiskUsedBytes,
            _metrics.DiskTotalBytes,
            _metrics.DiskRoot,
            DateTime.Now);
        _snapshot = snapshot;

        FindPage<OverviewPage>("overview")?.ApplyLive(snapshot);
        FindPage<HealthPage>("health")?.ApplyLive(snapshot);
        FindPage<PerformancePage>("performance")?.ApplyLive(snapshot);
    }

    private void OnPerformancePauseChanged(bool paused)
    {
        _userPaused = paused;
        UpdateSamplingState();
        ShowToast(paused ? "Live monitoring paused." : "Live monitoring resumed.", false);
    }

    // ============================================================ key handling ==

    private void OnShellPreviewKeyDown(object sender, KeyEventArgs e)
    {
        var ctrl = (Keyboard.Modifiers & ModifierKeys.Control) != 0;
        var shift = (Keyboard.Modifiers & ModifierKeys.Shift) != 0;
        var alt = (Keyboard.Modifiers & ModifierKeys.Alt) != 0;
        var key = e.Key == Key.System ? e.SystemKey : e.Key;

        if (ctrl && key == Key.K)
        {
            ToggleCommandPalette();
            e.Handled = true;
            return;
        }

        if (_paletteOpen)
        {
            if (key == Key.Escape)
            {
                CloseCommandPalette();
                e.Handled = true;
            }

            return;
        }

        if (ctrl && shift && key == Key.T)
        {
            ToggleThemeFromShell();
            e.Handled = true;
            return;
        }

        if (ctrl && key == Key.R)
        {
            _ = ScanSystemAsync(force: true, manual: true);
            e.Handled = true;
            return;
        }

        if (key == Key.F5)
        {
            _ = ScanSystemAsync(force: true, manual: true);
            e.Handled = true;
            return;
        }

        if (ctrl && key == Key.E)
        {
            _ = ExportReportAsync();
            e.Handled = true;
            return;
        }

        if (ctrl && key == Key.OemComma)
        {
            NavigateTo("settings");
            e.Handled = true;
            return;
        }

        if (ctrl && !alt && key >= Key.D0 && key <= Key.D9 && !(e.OriginalSource is TextBox))
        {
            var digit = key == Key.D0 ? 0 : key - Key.D1 + 1;
            var target = digit switch
            {
                1 => "overview",
                2 => "health",
                3 => "installed",
                4 => "debloat",
                5 => "components",
                6 => "cleanup",
                7 => "startup",
                8 => "performance",
                9 => "storage",
                _ => "activity"
            };
            NavigateTo(target);
            e.Handled = true;
        }
    }
}
