using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;

namespace NexusDebloater.Views;

/// <summary>
/// Preferences are applied by the shell; this page only owns their presentation
/// and raises intent. It is created on first visit.
/// </summary>
public partial class SettingsPage : UserControl
{
    private bool _loading;
    private bool _installArmed;

    public SettingsPage()
    {
        InitializeComponent();
    }

    private void BuildInfo_Click(object sender, RoutedEventArgs e)
    {
        BuildInfoDialog.Show(Window.GetWindow(this));
    }

    public event Action<bool>? PauseChanged;
    public event Action<bool>? ReduceMotionChanged;
    public event Action<bool>? RememberPageChanged;
    public event Action<bool>? DefaultChartChanged;
    public event Action<string>? ThemeChanged;
    public event Action<int>? GlassChanged;
    public event Action<string>? BackdropChanged;
    public event Action<bool>? AmbientGlowChanged;
    public event Action<bool>? AmbientMotionChanged;
    public event Action<bool>? AutoUpdateChanged;
    public event Action? OpenDataRequested;
    public event Action? OpenLogRequested;
    public event Action? CopyDiagnosticsRequested;
    public event Action? ClearCacheRequested;
    public event Action? WhatsNewRequested;
    public event Action? CheckUpdatesRequested;
    public event Action? InstallUpdateRequested;
    public event Action? OpenReleaseNotesRequested;
    public event Action? ResetRequested;

    public void Configure(bool pause, bool reduce, bool remember, bool gpuChart,
        string version, string device, string session, string dataPath,
        string theme, int glass, string backdrop, bool ambientGlow, bool ambientMotion,
        bool autoUpdate, string frameBudget)
    {
        _loading = true;
        try
        {
            PauseToggle.IsChecked = pause;
            ReduceMotionToggle.IsChecked = reduce;
            MotionHint.Text = !SystemParameters.ClientAreaAnimation
                ? "Windows animations are off, so Nexus stays still. Turn on Settings > Accessibility > Visual effects > Animation effects to see motion here."
                : reduce
                    ? "Nexus motion is off. Turn this off to restore page rises, card stagger, hover lift and score count-up."
                    : "On: page rises, card stagger, hover lift, gauge fill and score count-up.";
            RememberToggle.IsChecked = remember;
            CpuChartToggle.IsChecked = !gpuChart;
            GpuChartToggle.IsChecked = gpuChart;

            SettingsVersionText.Text = version;
            SettingsDeviceText.Text = device;
            SettingsSessionText.Text = session;
            SettingsDataPath.Text = dataPath;
            SettingsChartBudget.Text = frameBudget;

            SelectTheme(theme);
            SelectGlass(glass);
            SelectBackdrop(backdrop);
            AmbientGlowToggle.IsChecked = ambientGlow;
            AmbientMotionToggle.IsChecked = ambientMotion;
            AutoUpdateToggle.IsChecked = autoUpdate;
            AmbientMotionToggle.IsEnabled = ambientGlow;
        }
        finally
        {
            _loading = false;
        }
    }

    public void SetFrameBudget(string text)
    {
        if (SettingsChartBudget is not null) SettingsChartBudget.Text = text;
    }

    private void SelectTheme(string key)
    {
        foreach (var swatch in new[] { ThemeSignal, ThemeParagon, ThemeMint, ThemeViolet, ThemeIce, ThemeMono })
        {
            var tag = swatch.Tag?.ToString();
            swatch.IsChecked = string.Equals(tag, key, StringComparison.OrdinalIgnoreCase);
        }
    }

    private void SelectGlass(int level)
    {
        GlassSolidToggle.IsChecked = level <= 0;
        GlassFrostedToggle.IsChecked = level == 1;
        GlassLiquidToggle.IsChecked = level >= 2;
    }

    private void SelectBackdrop(string key)
    {
        BackdropNebulaToggle.IsChecked = key == "nebula";
        BackdropEmberToggle.IsChecked = key == "ember";
        BackdropPlainToggle.IsChecked = key == "plain";
    }

    private void Pause_Changed(object sender, RoutedEventArgs e)
    {
        if (!_loading) PauseChanged?.Invoke(PauseToggle.IsChecked == true);
    }

    private void ReduceMotion_Changed(object sender, RoutedEventArgs e)
    {
        if (!_loading) ReduceMotionChanged?.Invoke(ReduceMotionToggle.IsChecked == true);
    }

    private void Remember_Changed(object sender, RoutedEventArgs e)
    {
        if (!_loading) RememberPageChanged?.Invoke(RememberToggle.IsChecked == true);
    }

    private void Theme_Click(object sender, RoutedEventArgs e)
    {
        if (_loading || sender is not ToggleButton swatch) return;
        var key = swatch.Tag?.ToString() ?? "signal";
        SelectTheme(key);
        ThemeChanged?.Invoke(key);
    }

    private void Glass_Click(object sender, RoutedEventArgs e)
    {
        if (_loading || sender is not ToggleButton segment) return;
        if (!int.TryParse(segment.Tag?.ToString(), out var level)) return;

        SelectGlass(level);
        GlassChanged?.Invoke(level);
    }

    private void Backdrop_Click(object sender, RoutedEventArgs e)
    {
        if (_loading || sender is not ToggleButton segment) return;
        var key = segment.Tag?.ToString() ?? "nebula";
        SelectBackdrop(key);
        BackdropChanged?.Invoke(key);
    }

    private void AmbientGlow_Changed(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        var on = AmbientGlowToggle.IsChecked == true;
        AmbientMotionToggle.IsEnabled = on;
        AmbientGlowChanged?.Invoke(on);
    }

    private void AmbientMotion_Changed(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        AmbientMotionChanged?.Invoke(AmbientMotionToggle.IsChecked == true);
    }

    private void AutoUpdate_Changed(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        AutoUpdateChanged?.Invoke(AutoUpdateToggle.IsChecked == true);
    }

    private void CpuChart_Click(object sender, RoutedEventArgs e) => SelectChart(false);
    private void GpuChart_Click(object sender, RoutedEventArgs e) => SelectChart(true);

    private void SelectChart(bool gpu)
    {
        if (_loading) return;
        CpuChartToggle.IsChecked = !gpu;
        GpuChartToggle.IsChecked = gpu;
        DefaultChartChanged?.Invoke(gpu);
    }

    private void OpenDataFolder_Click(object sender, RoutedEventArgs e) => OpenDataRequested?.Invoke();
    private void OpenLog_Click(object sender, RoutedEventArgs e) => OpenLogRequested?.Invoke();
    private void CopyDiagnostics_Click(object sender, RoutedEventArgs e) => CopyDiagnosticsRequested?.Invoke();
    private void ClearCache_Click(object sender, RoutedEventArgs e) => ClearCacheRequested?.Invoke();
    private void WhatsNew_Click(object sender, RoutedEventArgs e) => WhatsNewRequested?.Invoke();
    private void Reset_Click(object sender, RoutedEventArgs e) => ResetRequested?.Invoke();

    // ------------------------------------------------------------------ updates --

    /// <summary>Shows the current update state; install stays hidden until a newer release is known.</summary>
    public void SetUpdateStatus(string text, bool canInstall, bool busy)
    {
        _installArmed = false;
        SettingsUpdateState.Text = text;
        InstallUpdateButton.Content = "Install update";
        InstallUpdateButton.Visibility = canInstall ? Visibility.Visible : Visibility.Collapsed;
        InstallUpdateButton.IsEnabled = canInstall && !busy;
        CheckUpdateButton.IsEnabled = !busy;
        UpdateBadge.Visibility = canInstall ? Visibility.Visible : Visibility.Collapsed;
    }

    public void SetUpdateNote(string text)
    {
        SettingsUpdateNote.Text = text;
    }

    public void SetReleaseNotes(bool visible)
    {
        ReleaseNotesButton.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
    }

    private void CheckUpdates_Click(object sender, RoutedEventArgs e) => CheckUpdatesRequested?.Invoke();

    private void ReleaseNotes_Click(object sender, RoutedEventArgs e) => OpenReleaseNotesRequested?.Invoke();

    private void InstallUpdate_Click(object sender, RoutedEventArgs e)
    {
        if (!_installArmed)
        {
            _installArmed = true;
            InstallUpdateButton.Content = "Confirm install + restart";
            SettingsUpdateNote.Text =
                "Nexus closes, copies the new build over this folder, then reopens. Your licence and settings are kept. Click again to continue.";
            return;
        }

        _installArmed = false;
        InstallUpdateRequested?.Invoke();
    }
}
