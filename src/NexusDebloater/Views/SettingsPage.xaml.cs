using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Shapes;
using Path = System.IO.Path;
using NexusDebloater.Services;
using NexusDebloater.Services.Theming;

namespace NexusDebloater.Views;

public sealed record ComboOption(string Value, string Label);

public partial class SettingsPage : UserControl
{
    private bool _loading = true;
    private readonly Dictionary<string, ToggleButton> _accentButtons = new(StringComparer.OrdinalIgnoreCase);

    public event Action<string, bool>? ToastRequested;
    public event Action? PreferencesChanged;
    public event Action<bool>? SaveStateChanged;
    public event Action? ClearCacheRequested;
    public event Action? WhatsNewRequested;
    public event Action? BuildInfoRequested;
    public event Action? CheckUpdatesRequested;
    public event Action? InstallUpdateRequested;
    public event Action? OpenReleaseNotesRequested;
    public event Action<string>? NavigateRequested;

    public SettingsPage()
    {
        InitializeComponent();
        FillStaticText();
        PopulateCombos();
        BuildAccentButtons();
        Reload();
        _loading = false;

        Loaded += (_, _) =>
        {
            ThemeService.Changed -= OnThemeChanged;
            ThemeService.Changed += OnThemeChanged;
            _loading = true;
            Reload();
            _loading = false;
        };
        Unloaded += (_, _) => ThemeService.Changed -= OnThemeChanged;
    }

    // -------------------------------------------------------------- public API --

    public void Reload()
    {
        StartupPageCombo.SelectedValue = AppState.Read("startupPage") is { Length: > 0 } start ? start : "overview";
        if (StartupPageCombo.SelectedIndex < 0) StartupPageCombo.SelectedValue = "overview";

        NotificationsSwitch.IsChecked = AppState.Read("notifications") is not "0";
        AutoScanSwitch.IsChecked = AppState.Read("autoScan") is not "0";
        PauseInactiveSwitch.IsChecked = AppState.Read("pauseInactive") is not "0";
        SearchAppsSwitch.IsChecked = AppState.Read("searchApps") is not "0";
        AutoUpdateSwitch.IsChecked = AppState.Read("autoUpdate") is not "0";

        var motion = AppState.Read("reduceMotion");
        ReduceMotionSwitch.IsChecked = motion is null ? MotionPolicy.Reduced : motion == "1";

        var scale = NormaliseScale(AppState.Read("uiScale"));
        UiScaleCombo.SelectedValue = scale;
        if (UiScaleCombo.SelectedIndex < 0) UiScaleCombo.SelectedValue = "100";

        ChartCombo.SelectedValue = AppState.Read("chart") == "gpu" ? "gpu" : "cpu";
        if (ChartCombo.SelectedIndex < 0) ChartCombo.SelectedValue = "cpu";

        var retention = NormaliseRetention(AppState.Read("historyDays"));
        RetentionCombo.SelectedValue = retention;
        if (RetentionCombo.SelectedIndex < 0) RetentionCombo.SelectedValue = "180";

        RefreshThemeChecks();
        RefreshAccentChecks();
    }

    public void SetUpdateStatus(string status, bool available, bool busy)
    {
        UpdateStatusText.Text = status;
        InstallUpdateButton.Visibility = available && !busy ? Visibility.Visible : Visibility.Collapsed;
        CheckUpdatesButton.IsEnabled = !busy;
        CheckUpdatesText.Text = busy ? "Checking…" : "Check for updates";
        InstallUpdateButton.IsEnabled = !busy;
        if (busy) InstallUpdateButton.Content = new TextBlock { Text = "Installing…" };
        else InstallUpdateButton.Content = new TextBlock { Text = "Install update" };
    }

    public void SetUpdateNote(string note) => UpdateNoteText.Text = note;

    public void SetReleaseNotes(bool enabled)
    {
        ReleaseNotesButton.IsEnabled = enabled;
        ReleaseNotesButton.ToolTip = enabled
            ? "Open the published release page for this build"
            : "No published release page is available for this build";
    }

    // ------------------------------------------------------------------- setup --

    private void FillStaticText()
    {
        VersionPillText.Text = AppInfo.Display;
        AboutVersionText.Text = AppInfo.Display;
        AboutStampText.Text = $"Update {AppInfo.StampValue}";
        AboutBuildText.Text = AppInfo.BuildKind;
        AboutBuiltText.Text = $"Built {AppInfo.BuildTimeText}";
        DataPathText.Text = AppInfo.DataFolder;
        LogPathText.Text = Path.Combine(AppInfo.DataFolder, "startup.log");
        BackupPathText.Text = BackupService.Folder;
        SetReleaseNotes(false);
    }

    private void PopulateCombos()
    {
        StartupPageCombo.DisplayMemberPath = nameof(ComboOption.Label);
        StartupPageCombo.SelectedValuePath = nameof(ComboOption.Value);
        StartupPageCombo.ItemsSource = new[]
        {
            new ComboOption("overview", "Overview"),
            new ComboOption("health", "System Health"),
            new ComboOption("installed", "Installed Apps"),
            new ComboOption("debloat", "App Removal"),
            new ComboOption("components", "Windows Components"),
            new ComboOption("cleanup", "Cleanup"),
            new ComboOption("startup", "Startup Apps"),
            new ComboOption("performance", "Performance"),
            new ComboOption("privacy", "Privacy & Settings"),
            new ComboOption("storage", "Storage Explorer"),
            new ComboOption("sysinfo", "System Information"),
            new ComboOption("activity", "Activity & History"),
            new ComboOption("restore", "Restore Centre"),
            new ComboOption("diagnostics", "Diagnostics"),
            new ComboOption("settings", "Settings"),
            new ComboOption("last", "Last opened page")
        };

        UiScaleCombo.DisplayMemberPath = nameof(ComboOption.Label);
        UiScaleCombo.SelectedValuePath = nameof(ComboOption.Value);
        UiScaleCombo.ItemsSource = new[]
        {
            new ComboOption("100", "100%"),
            new ComboOption("110", "110%"),
            new ComboOption("120", "120%")
        };

        ChartCombo.DisplayMemberPath = nameof(ComboOption.Label);
        ChartCombo.SelectedValuePath = nameof(ComboOption.Value);
        ChartCombo.ItemsSource = new[]
        {
            new ComboOption("cpu", "CPU utilisation"),
            new ComboOption("gpu", "GPU utilisation")
        };

        RetentionCombo.DisplayMemberPath = nameof(ComboOption.Label);
        RetentionCombo.SelectedValuePath = nameof(ComboOption.Value);
        RetentionCombo.ItemsSource = new[]
        {
            new ComboOption("30", "30 days"),
            new ComboOption("90", "90 days"),
            new ComboOption("180", "180 days"),
            new ComboOption("365", "365 days"),
            new ComboOption("0", "Keep until cleared")
        };
    }

    private void BuildAccentButtons()
    {
        foreach (var preset in AccentPreset.All)
        {
            var dot = new Ellipse
            {
                Width = 11,
                Height = 11,
                Fill = new SolidColorBrush(preset.Accent),
                VerticalAlignment = VerticalAlignment.Center
            };

            var panel = new StackPanel { Orientation = Orientation.Horizontal };
            panel.Children.Add(dot);
            panel.Children.Add(new TextBlock
            {
                Text = preset.Name,
                Margin = new Thickness(6, 0, 0, 0),
                VerticalAlignment = VerticalAlignment.Center
            });

            var button = new ToggleButton
            {
                Style = (Style)FindResource("ChipToggle"),
                Content = panel,
                Tag = preset.Key,
                Margin = new Thickness(0, 3, 4, 3),
                ToolTip = preset.Note
            };
            AutomationProperties.SetName(button, preset.Name + " accent");
            button.Click += Accent_Click;
            _accentButtons[preset.Key] = button;
            AccentPanel.Children.Add(button);
        }
    }

    private void RefreshAccentChecks()
    {
        foreach (var pair in _accentButtons)
            pair.Value.IsChecked = string.Equals(pair.Key, ThemeService.Accent.Key, StringComparison.OrdinalIgnoreCase);
    }

    private void RefreshThemeChecks()
    {
        ThemeLightButton.IsChecked = ThemeService.Mode == ThemeMode.Light;
        ThemeDarkButton.IsChecked = ThemeService.Mode == ThemeMode.Dark;
        ThemeSystemButton.IsChecked = ThemeService.Mode == ThemeMode.System;
    }

    private void OnThemeChanged(object? sender, EventArgs e)
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.BeginInvoke(new Action(RefreshThemeChecks));
            return;
        }

        RefreshThemeChecks();
    }

    // --------------------------------------------------------------- appearance --

    private void Theme_Click(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        if (sender is not ToggleButton { Tag: string tag }) return;
        if (!Enum.TryParse<ThemeMode>(tag, true, out var mode)) return;

        var oldMode = ThemeService.Mode;
        ThemeService.SetMode(mode);
        var ok = CommitThemeState();
        RefreshThemeChecks();
        if (ok && oldMode != mode)
        {
            ActivityLog.Add("Setting changed", "Theme", "Saved",
                $"Theme changed to {mode} from {oldMode} in Settings.", "Settings", true,
                "Undo", $"themeMode={oldMode}");
        }

        ToastRequested?.Invoke(ok ? $"Theme set to {mode}." : "Theme changed, but the setting could not be saved to disk.", ok);
    }

    private void Accent_Click(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        if (sender is not ToggleButton { Tag: string key }) return;

        var oldKey = ThemeService.Accent.Key;
        ThemeService.SetAccent(key);
        var ok = CommitThemeState();
        RefreshAccentChecks();
        var preset = AccentPreset.Find(key);
        if (ok && !string.Equals(oldKey, preset.Key, StringComparison.OrdinalIgnoreCase))
        {
            ActivityLog.Add("Setting changed", "Accent", "Saved",
                $"Accent changed to {preset.Name} in Settings.", "Settings", true,
                "Undo", $"accent={oldKey}");
        }

        ToastRequested?.Invoke(ok ? $"Accent set to {preset.Name}." : "Accent changed, but the setting could not be saved to disk.", ok);
    }

    private bool CommitThemeState()
    {
        var ok = AppState.SaveNow();
        SaveStateChanged?.Invoke(ok);
        if (!ok) ToastRequested?.Invoke("Theme could not be saved to disk. Check that the data folder is writable.", false);
        return ok;
    }

    private void ReduceMotion_Click(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        var on = ReduceMotionSwitch.IsChecked == true;
        var old = on ? "0" : "1";
        var current = AppState.Read("reduceMotion");
        if (current is "0" or "1") old = current;
        var value = on ? "1" : "0";
        if (!PersistChange("Reduce motion", on ? "On" : "Off", ("reduceMotion", old, value))) return;
        MotionPolicy.SetReduced(on);
        PreferencesChanged?.Invoke();
        ToastRequested?.Invoke(on ? "Reduced motion is on." : "Motion restored.", true);
    }

    private void UiScale_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_loading) return;
        if (UiScaleCombo.SelectedValue is not string value) return;
        var old = NormaliseScale(AppState.Read("uiScale"));
        if (old == value) return;
        if (!PersistChange("Content scale", value + "%", ("uiScale", old, value))) return;
        PreferencesChanged?.Invoke();
    }

    // ---------------------------------------------------------------- general --

    private void StartupPage_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_loading) return;
        if (StartupPageCombo.SelectedValue is not string value) return;
        var old = AppState.Read("startupPage");
        if (string.IsNullOrWhiteSpace(old)) old = "overview";
        if (string.Equals(old, value, StringComparison.OrdinalIgnoreCase)) return;
        var option = (StartupPageCombo.ItemsSource as IEnumerable<ComboOption>)?.FirstOrDefault(item => item.Value == value);
        PersistChange("Startup page", option?.Label ?? value, ("startupPage", old, value));
    }

    private void Notifications_Click(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        var on = NotificationsSwitch.IsChecked == true;
        var old = AppState.Read("notifications") is "0" ? "0" : "1";
        var value = on ? "1" : "0";
        if (old == value) return;
        if (!PersistChange("Operation notifications", on ? "On" : "Off", ("notifications", old, value))) return;
        PreferencesChanged?.Invoke();
    }

    private void OpenHistory_Click(object sender, RoutedEventArgs e) => NavigateRequested?.Invoke("activity");

    // --------------------------------------------------------------- behaviour --

    private void AutoScan_Click(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        var on = AutoScanSwitch.IsChecked == true;
        var old = AppState.Read("autoScan") is "0" ? "0" : "1";
        var value = on ? "1" : "0";
        if (old == value) return;
        if (!PersistChange("Scan at launch", on ? "On" : "Off", ("autoScan", old, value))) return;
        PreferencesChanged?.Invoke();
    }

    private void PauseInactive_Click(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        var on = PauseInactiveSwitch.IsChecked == true;
        var old = AppState.Read("pauseInactive") is "0" ? "0" : "1";
        var value = on ? "1" : "0";
        if (old == value) return;
        if (!PersistChange("Pause monitoring when hidden", on ? "On" : "Off", ("pauseInactive", old, value))) return;
        PreferencesChanged?.Invoke();
    }

    private void Chart_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_loading) return;
        if (ChartCombo.SelectedValue is not string value) return;
        var old = AppState.Read("chart") == "gpu" ? "gpu" : "cpu";
        if (old == value) return;
        var label = value == "gpu" ? "GPU utilisation" : "CPU utilisation";
        if (!PersistChange("Default performance chart", label, ("chart", old, value))) return;
        PreferencesChanged?.Invoke();
    }

    private void SearchApps_Click(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        var on = SearchAppsSwitch.IsChecked == true;
        var old = AppState.Read("searchApps") is "0" ? "0" : "1";
        var value = on ? "1" : "0";
        if (old == value) return;
        if (!PersistChange("Installed-app search", on ? "On" : "Off", ("searchApps", old, value))) return;
        PreferencesChanged?.Invoke();
    }

    // ----------------------------------------------------------------- storage --

    private void Retention_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_loading) return;
        if (RetentionCombo.SelectedValue is not string value) return;
        var old = NormaliseRetention(AppState.Read("historyDays"));
        if (old == value) return;
        var label = value == "0" ? "Keep until cleared" : $"{value} days";
        if (!PersistChange("History retention", label, ("historyDays", old, value))) return;
        _ = ActivityLog.All();
        ToastRequested?.Invoke($"History retention set to {label}.", true);
    }

    private void OpenData_Click(object sender, RoutedEventArgs e) => OpenInExplorer(AppInfo.DataFolder);

    private void OpenBackups_Click(object sender, RoutedEventArgs e) => OpenInExplorer(BackupService.Folder);

    private void OpenLog_Click(object sender, RoutedEventArgs e)
    {
        var path = Path.Combine(AppInfo.DataFolder, "startup.log");
        if (!File.Exists(path))
        {
            ToastRequested?.Invoke("No startup log has been written yet.", false);
            return;
        }

        try
        {
            Process.Start(new ProcessStartInfo("notepad.exe", $"\"{path}\"") { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("The log could not be opened: " + ex.Message, false);
        }
    }

    private void OpenInExplorer(string folder)
    {
        try
        {
            Directory.CreateDirectory(folder);
            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{folder}\"") { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("The folder could not be opened: " + ex.Message, false);
        }
    }

    private void ClearCache_Click(object sender, RoutedEventArgs e) => ClearCacheRequested?.Invoke();

    private void ResetPreferences_Click(object sender, RoutedEventArgs e)
    {
        var owner = Window.GetWindow(this);
        var confirmed = ConfirmDialog.Ask(owner, "RESET PREFERENCES",
            "Reset Nexus preferences?",
            "Theme, accent, content scale, motion, startup page, scanning, notifications, search, chart and retention settings return to their defaults. Activity history, scan cache, backups and installed applications are not touched.",
            "Reset preferences",
            detail: "Defaults: Light theme · Harbour blue accent · content scale 100% · motion on · startup page Overview · scan at launch on · notifications on · search apps on · CPU chart · history kept 180 days.",
            danger: false);

        if (!confirmed) return;

        var defaults = new (string Key, string Value)[]
        {
            ("themeMode", "Light"),
            ("accent", "harbour"),
            ("reduceMotion", "0"),
            ("uiScale", "100"),
            ("startupPage", "overview"),
            ("notifications", "1"),
            ("autoScan", "1"),
            ("pauseInactive", "1"),
            ("searchApps", "1"),
            ("chart", "cpu"),
            ("autoUpdate", "1"),
            ("historyDays", "180")
        };
        foreach (var (key, value) in defaults) AppState.Write(key, value);

        ThemeService.SetMode(ThemeMode.Light);
        ThemeService.SetAccent("harbour");
        MotionPolicy.SetReduced(false);

        var ok = AppState.SaveNow();
        SaveStateChanged?.Invoke(ok);
        _loading = true;
        Reload();
        _loading = false;
        PreferencesChanged?.Invoke();
        ToastRequested?.Invoke(ok
            ? "Preferences reset to defaults."
            : "Preferences reset in memory but could not be saved to disk.", ok);
    }

    // ---------------------------------------------------------------- updates --

    private void AutoUpdate_Click(object sender, RoutedEventArgs e)
    {
        if (_loading) return;
        var on = AutoUpdateSwitch.IsChecked == true;
        var old = AppState.Read("autoUpdate") is "0" ? "0" : "1";
        var value = on ? "1" : "0";
        if (old == value) return;
        if (!PersistChange("Automatic update checks", on ? "On" : "Off", ("autoUpdate", old, value))) return;
        PreferencesChanged?.Invoke();
    }

    private void CheckUpdates_Click(object sender, RoutedEventArgs e) => CheckUpdatesRequested?.Invoke();

    private void InstallUpdate_Click(object sender, RoutedEventArgs e) => InstallUpdateRequested?.Invoke();

    private void ReleaseNotes_Click(object sender, RoutedEventArgs e) => OpenReleaseNotesRequested?.Invoke();

    // ------------------------------------------------------------------- about --

    private void BuildInfo_Click(object sender, RoutedEventArgs e) => BuildInfoRequested?.Invoke();

    private void WhatsNew_Click(object sender, RoutedEventArgs e) => WhatsNewRequested?.Invoke();

    private void OpenDiagnostics_Click(object sender, RoutedEventArgs e) => NavigateRequested?.Invoke("diagnostics");

    // ----------------------------------------------------------------- helpers --

    private bool Persist(params (string Key, string Value)[] pairs)
    {
        foreach (var (key, value) in pairs) AppState.Write(key, value);
        var ok = AppState.SaveNow();
        SaveStateChanged?.Invoke(ok);
        if (!ok)
            ToastRequested?.Invoke("Settings could not be saved to disk. Check that the data folder is writable.", false);
        return ok;
    }

    private bool PersistChange(string label, string display,
        params (string Key, string OldValue, string NewValue)[] changes)
    {
        var changed = changes.Any(change =>
            !string.Equals(change.OldValue, change.NewValue, StringComparison.OrdinalIgnoreCase));
        if (!Persist(changes.Select(change => (change.Key, change.NewValue)).ToArray())) return false;

        if (changed)
        {
            var payload = string.Join(";", changes.Select(change => $"{change.Key}={change.OldValue}"));
            ActivityLog.Add("Setting changed", label, "Saved",
                $"{label} changed to {display} in Settings.", "Settings", true,
                "Undo", payload);
        }

        return true;
    }

    private static string NormaliseScale(string? raw) => raw switch
    {
        "110" => "110",
        "120" => "120",
        _ => "100"
    };

    private static string NormaliseRetention(string? raw) =>
        raw is "30" or "90" or "180" or "365" or "0" ? raw : "180";
}
