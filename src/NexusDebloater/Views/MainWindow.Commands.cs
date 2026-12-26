using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using System.Windows.Threading;
using Path = System.IO.Path;
using NexusDebloater.Models;
using NexusDebloater.Services;
using NexusDebloater.Services.Detection;
using NexusDebloater.Services.Planning;
using NexusDebloater.Services.Reporting;
using NexusDebloater.Services.Theming;
using NexusDebloater.Services.Updates;

namespace NexusDebloater.Views;

public sealed class PaletteItem
{
    public string Group { get; init; } = string.Empty;
    public string Title { get; init; } = string.Empty;
    public string Subtitle { get; init; } = string.Empty;
    public string Kind { get; init; } = string.Empty;
    public string Shortcut { get; init; } = string.Empty;
    public Geometry? Icon { get; init; }
    public string Query { get; init; } = string.Empty;
    public Action? Run { get; init; }
}

public partial class MainWindow
{
    private const string RecentSearchesKey = "searchRecent";
    private int _toastGeneration;

    // ============================================================ command palette ==

    private void CommandPalette_Click(object sender, RoutedEventArgs e) => ToggleCommandPalette();

    private void ToggleCommandPalette()
    {
        if (_paletteOpen) CloseCommandPalette();
        else OpenCommandPalette();
    }

    private void OpenCommandPalette()
    {
        _paletteOpen = true;
        CommandPaletteOverlay.Visibility = Visibility.Visible;
        CommandPaletteOverlay.BeginAnimation(OpacityProperty, null);
        CommandPaletteOverlay.Opacity = 1;
        PaletteScale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
        PaletteScale.BeginAnimation(ScaleTransform.ScaleYProperty, null);
        PaletteScale.ScaleX = PaletteScale.ScaleY = 1;

        PaletteInput.Text = string.Empty;
        RefreshPalette(string.Empty);
        PaletteInput.Focus();

        if (!MotionPolicy.Enabled) return;

        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
        CommandPaletteOverlay.BeginAnimation(OpacityProperty,
            new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(150))
            {
                EasingFunction = ease,
                FillBehavior = FillBehavior.Stop
            });
        PaletteScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(0.98, 1, TimeSpan.FromMilliseconds(200))
            {
                EasingFunction = ease,
                FillBehavior = FillBehavior.Stop
            });
        PaletteScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(0.98, 1, TimeSpan.FromMilliseconds(200))
            {
                EasingFunction = ease,
                FillBehavior = FillBehavior.Stop
            });
    }

    private void CloseCommandPalette()
    {
        if (!_paletteOpen) return;
        _paletteOpen = false;
        CommandPaletteOverlay.BeginAnimation(OpacityProperty, null);

        if (!MotionPolicy.Enabled)
        {
            CommandPaletteOverlay.Opacity = 1;
            CommandPaletteOverlay.Visibility = Visibility.Collapsed;
            return;
        }

        CommandPaletteOverlay.Opacity = 1;
        var fade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(120))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
            FillBehavior = FillBehavior.Stop
        };
        CommandPaletteOverlay.BeginAnimation(OpacityProperty, fade);
        CommandPaletteOverlay.Opacity = 0;
        fade.Completed += (_, _) =>
        {
            if (!_paletteOpen)
            {
                CommandPaletteOverlay.Visibility = Visibility.Collapsed;
                CommandPaletteOverlay.Opacity = 1;
            }
        };
    }

    private void CommandPaletteOverlay_MouseDown(object sender, MouseButtonEventArgs e) => CloseCommandPalette();

    private void CommandPaletteCard_MouseDown(object sender, MouseButtonEventArgs e) => e.Handled = true;

    private void CommandPaletteRoot_PreviewKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            CloseCommandPalette();
            e.Handled = true;
        }
    }

    private void PaletteInput_TextChanged(object sender, TextChangedEventArgs e)
    {
        if (PalettePlaceholder is not null)
            PalettePlaceholder.Visibility = string.IsNullOrEmpty(PaletteInput.Text) ? Visibility.Visible : Visibility.Collapsed;
        if (!_paletteOpen) return;
        RefreshPalette(PaletteInput.Text);
    }

    private void PaletteInput_PreviewKeyDown(object sender, KeyEventArgs e)
    {
        switch (e.Key)
        {
            case Key.Down:
                MovePaletteSelection(1);
                e.Handled = true;
                break;
            case Key.Up:
                MovePaletteSelection(-1);
                e.Handled = true;
                break;
            case Key.Enter:
                RunPaletteSelection();
                e.Handled = true;
                break;
            case Key.Escape:
                CloseCommandPalette();
                e.Handled = true;
                break;
        }
    }

    private void PaletteList_PreviewMouseLeftButtonUp(object sender, MouseButtonEventArgs e)
    {
        if (e.OriginalSource is not DependencyObject source) return;
        var container = FindAncestor<ListBoxItem>(source);
        if (container?.DataContext is not PaletteItem item) return;
        PaletteList.SelectedItem = item;
        e.Handled = true;
        RunPaletteSelection();
    }

    private static T? FindAncestor<T>(DependencyObject? current) where T : DependencyObject
    {
        while (current is not null)
        {
            if (current is T match) return match;
            current = VisualTreeHelper.GetParent(current);
        }

        return null;
    }

    private void MovePaletteSelection(int delta)
    {
        var count = PaletteList.Items.Count;
        if (count == 0) return;
        var index = Math.Clamp(PaletteList.SelectedIndex + delta, 0, count - 1);
        PaletteList.SelectedIndex = index;
        if (PaletteList.SelectedItem is not null) PaletteList.ScrollIntoView(PaletteList.SelectedItem);
    }

    private void RefreshPalette(string query)
    {
        var trimmed = (query ?? string.Empty).Trim();
        var items = BuildPaletteItems(trimmed);
        var view = new ListCollectionView(items);
        view.GroupDescriptions.Add(new PropertyGroupDescription(nameof(PaletteItem.Group)));
        PaletteList.ItemsSource = view;
        PaletteList.SelectedIndex = items.Count > 0 ? 0 : -1;
        PaletteEmpty.Visibility = items.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

        if (trimmed.Length == 0)
            PaletteHint.Text = "Recent searches and every page are one Enter away.";
        else if (items.Count == 0)
            PaletteHint.Text = "No matches. Try a page name, 'scan', 'backup' or an installed app.";
        else if (!_searchApps)
            PaletteHint.Text = "Installed-app search is off in Settings → Behaviour.";
        else if (_inventory is null)
            PaletteHint.Text = "Run a scan to search installed apps here as well.";
        else
            PaletteHint.Text = $"{items.Count} result{(items.Count == 1 ? string.Empty : "s")} · includes installed apps";
    }

    private List<PaletteItem> BuildPaletteItems(string query)
    {
        var results = new List<PaletteItem>();
        var empty = query.Length == 0;

        if (empty)
        {
            foreach (var recent in LoadRecentSearches())
            {
                results.Add(new PaletteItem
                {
                    Group = "Recent searches",
                    Title = recent,
                    Subtitle = "Search again",
                    Kind = "Recent",
                    Icon = Glyph("Ico.Search"),
                    Query = recent
                });
            }
        }

        var pages = Catalogue.Select(meta => new PaletteItem
        {
            Group = "Pages",
            Title = meta.Title,
            Subtitle = meta.Subtitle,
            Kind = "Page",
            Shortcut = meta.Shortcut,
            Icon = Glyph(meta.IconKey),
            Query = meta.Title + " " + meta.Subtitle,
            Run = () => NavigateTo(meta.Key)
        });
        AddMatches(results, pages, query);

        AddMatches(results, BuildActionItems(), query);
        AddMatches(results, BuildSettingItems(), query);

        if (_searchApps && _inventory is not null && query.Length > 0)
        {
            var apps = _inventory.Apps
                .Where(app => app.Name.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                              (!string.IsNullOrWhiteSpace(app.Publisher) &&
                               app.Publisher.Contains(query, StringComparison.OrdinalIgnoreCase)))
                .Take(8);
            foreach (var app in apps)
            {
                var captured = app;
                var subtitleParts = new List<string>();
                if (!string.IsNullOrWhiteSpace(captured.Publisher)) subtitleParts.Add(captured.Publisher);
                subtitleParts.Add(captured.SourceLabel);
                if (!captured.IsRemovable) subtitleParts.Add("not removable here");
                results.Add(new PaletteItem
                {
                    Group = "Installed apps",
                    Title = captured.Name,
                    Subtitle = string.Join(" · ", subtitleParts),
                    Kind = "App",
                    Icon = Glyph("Ico.Apps"),
                    Query = captured.Name + " " + captured.Publisher,
                    Run = () =>
                    {
                        NavigateTo("installed");
                        if (FindPage<InstalledAppsPage>("installed") is { } installed) installed.FocusApp(captured.Name);
                    }
                });
            }
        }

        return results;
    }

    private static void AddMatches(List<PaletteItem> target, IEnumerable<PaletteItem> source, string query)
    {
        foreach (var item in source)
        {
            if (query.Length == 0 ||
                item.Title.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                item.Subtitle.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                item.Kind.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                item.Query.Contains(query, StringComparison.OrdinalIgnoreCase))
            {
                target.Add(item);
            }
        }
    }

    private IEnumerable<PaletteItem> BuildActionItems()
    {
        return new[]
        {
            new PaletteItem
            {
                Group = "Actions", Title = "Scan system", Kind = "Action", Shortcut = "F5",
                Subtitle = "Detect Windows, inventory apps and preview cleanup", Icon = Glyph("Ico.Refresh"),
                Run = () => _ = ScanSystemAsync(force: true, manual: true)
            },
            new PaletteItem
            {
                Group = "Actions", Title = "Scan cleanup preview", Kind = "Action",
                Subtitle = "Read safe temporary folders and caches only", Icon = Glyph("Ico.Cleanup"),
                Run = () => _ = ScanCleanupOnlyAsync()
            },
            new PaletteItem
            {
                Group = "Actions", Title = "Create app-data backup", Kind = "Action",
                Subtitle = "Zip local state, history, log and scan cache", Icon = Glyph("Ico.Backup"),
                Run = () => _ = CreateBackupQuickAsync()
            },
            new PaletteItem
            {
                Group = "Actions", Title = "Export system report", Kind = "Action", Shortcut = "Ctrl+E",
                Subtitle = "Save a Markdown or HTML snapshot", Icon = Glyph("Ico.Download"),
                Run = () => _ = ExportReportAsync()
            },
            new PaletteItem
            {
                Group = "Actions", Title = "Check for updates", Kind = "Action",
                Subtitle = "Ask GitHub Releases for a newer build", Icon = Glyph("Ico.Download"),
                Run = () => _ = CheckForUpdatesAsync(automatic: false)
            },
            new PaletteItem
            {
                Group = "Actions", Title = "Toggle light / dark theme", Kind = "Action", Shortcut = "Ctrl+Shift+T",
                Subtitle = "Switch the active room", Icon = Glyph(ThemeService.IsDark ? "Ico.Sun" : "Ico.Moon"),
                Run = ToggleThemeFromShell
            },
            new PaletteItem
            {
                Group = "Actions", Title = "Open application data folder", Kind = "Action",
                Subtitle = "Settings, history, logs and backups in File Explorer", Icon = Glyph("Ico.Folder"),
                Run = OpenDataFolder
            },
            new PaletteItem
            {
                Group = "Actions", Title = "Open release notes", Kind = "Action",
                Subtitle = "What changed in Nexus 1.0.0 Daylight", Icon = Glyph("Ico.Info"),
                Run = ShowWhatsNew
            }
        };
    }

    private IEnumerable<PaletteItem> BuildSettingItems()
    {
        var items = new List<PaletteItem>();

        void AddTheme(ThemeMode mode, string subtitle, string icon)
        {
            items.Add(new PaletteItem
            {
                Group = "Settings", Title = "Theme: " + mode, Subtitle = subtitle, Kind = "Setting",
                Icon = Glyph(icon),
                Run = () => ChangeSettingFromShell("themeMode", "Theme", mode.ToString(),
                    mode == ThemeMode.Light ? "Light" : mode == ThemeMode.Dark ? "Dark" : "System")
            });
        }

        AddTheme(ThemeMode.Light, "Warm cream workspace, the default", "Ico.Sun");
        AddTheme(ThemeMode.Dark, "Warm charcoal evening workspace", "Ico.Moon");
        AddTheme(ThemeMode.System, "Follow the Windows app theme", "Ico.Machine");

        foreach (var preset in AccentPreset.All)
        {
            var captured = preset;
            items.Add(new PaletteItem
            {
                Group = "Settings", Title = "Accent: " + captured.Name, Subtitle = captured.Note, Kind = "Setting",
                Icon = Glyph("Ico.Spark"),
                Run = () => ChangeSettingFromShell("accent", "Accent", captured.Key, captured.Name)
            });
        }

        var reduceMotion = AppState.Read("reduceMotion") == "1";
        items.Add(new PaletteItem
        {
            Group = "Settings",
            Title = "Reduce motion: " + (reduceMotion ? "On" : "Off"),
            Subtitle = "Turn page transitions and decorative motion on or off",
            Kind = "Setting", Icon = Glyph("Ico.Spark"),
            Run = () => ChangeSettingFromShell("reduceMotion", "Reduce motion", reduceMotion ? "0" : "1", reduceMotion ? "Off" : "On")
        });

        var autoScan = AppState.Read("autoScan") is not "0";
        items.Add(new PaletteItem
        {
            Group = "Settings",
            Title = "Scan at launch: " + (autoScan ? "On" : "Off"),
            Subtitle = "Scan Windows, apps and cleanup preview when Nexus opens",
            Kind = "Setting", Icon = Glyph("Ico.Refresh"),
            Run = () => ChangeSettingFromShell("autoScan", "Scan at launch", autoScan ? "0" : "1", autoScan ? "Off" : "On")
        });

        var searchApps = AppState.Read("searchApps") is not "0";
        items.Add(new PaletteItem
        {
            Group = "Settings",
            Title = "Installed-app search: " + (searchApps ? "On" : "Off"),
            Subtitle = "Include matching installed apps in Ctrl+K results",
            Kind = "Setting", Icon = Glyph("Ico.Search"),
            Run = () => ChangeSettingFromShell("searchApps", "Installed-app search", searchApps ? "0" : "1", searchApps ? "Off" : "On")
        });

        var autoUpdate = AppState.Read("autoUpdate") is not "0";
        items.Add(new PaletteItem
        {
            Group = "Settings",
            Title = "Automatic update checks: " + (autoUpdate ? "On" : "Off"),
            Subtitle = "Check GitHub once when Nexus starts",
            Kind = "Setting", Icon = Glyph("Ico.Download"),
            Run = () => ChangeSettingFromShell("autoUpdate", "Automatic update checks", autoUpdate ? "0" : "1", autoUpdate ? "Off" : "On")
        });

        return items;
    }

    private void ChangeSettingFromShell(string key, string label, string newValue, string display)
    {
        var oldValue = CurrentSettingValue(key);
        AppState.Write(key, newValue);

        if (key == "themeMode") ThemeService.SetMode(ThemeService.ParseMode(newValue));
        else if (key == "accent") ThemeService.SetAccent(newValue);

        var ok = AppState.SaveNow();
        SetSaveState(ok);
        if (!ok)
        {
            ShowToast("Setting could not be saved to disk.", true);
            return;
        }

        if (key == "reduceMotion") MotionPolicy.SetReduced(newValue == "1");
        ApplyPreferences();
        if (FindPage<SettingsPage>("settings") is { } settings) settings.Reload();

        if (!string.Equals(oldValue, newValue, StringComparison.OrdinalIgnoreCase))
        {
            ActivityLog.Add("Setting changed", label, "Saved",
                $"{label} changed to {display} from the command palette.", "Settings", true,
                "Undo", $"{key}={oldValue}");
        }

        ShowToast($"{label}: {display}", false);
    }

    private static string CurrentSettingValue(string key) => key switch
    {
        "themeMode" => ThemeService.Mode.ToString(),
        "accent" => ThemeService.Accent.Key,
        "reduceMotion" => AppState.Read("reduceMotion") == "1" ? "1" : "0",
        "autoScan" => AppState.Read("autoScan") is "0" ? "0" : "1",
        "searchApps" => AppState.Read("searchApps") is "0" ? "0" : "1",
        "autoUpdate" => AppState.Read("autoUpdate") is "0" ? "0" : "1",
        _ => AppState.Read(key) ?? string.Empty
    };

    private void RunPaletteSelection()
    {
        if (PaletteList.SelectedItem is PaletteItem item) ExecutePaletteItem(item);
    }

    private void ExecutePaletteItem(PaletteItem item)
    {
        if (item.Kind == "Recent")
        {
            PaletteInput.Text = item.Query;
            PaletteInput.CaretIndex = PaletteInput.Text.Length;
            RefreshPalette(item.Query);
            PaletteInput.Focus();
            return;
        }

        var entered = PaletteInput.Text.Trim();
        if (entered.Length >= 2) RememberSearch(entered);
        CloseCommandPalette();
        item.Run?.Invoke();
    }

    private static List<string> LoadRecentSearches()
    {
        var raw = AppState.Read(RecentSearchesKey);
        if (string.IsNullOrWhiteSpace(raw)) return new List<string>();
        return raw.Split('|', StringSplitOptions.RemoveEmptyEntries)
            .Select(value => value.Trim())
            .Where(value => value.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(5)
            .ToList();
    }

    private static void RememberSearch(string query)
    {
        var clean = query.Replace("|", " ").Trim();
        if (clean.Length < 2) return;
        var recent = LoadRecentSearches();
        recent.RemoveAll(item => string.Equals(item, clean, StringComparison.OrdinalIgnoreCase));
        recent.Insert(0, clean);
        if (recent.Count > 5) recent.RemoveRange(5, recent.Count - 5);
        AppState.Write(RecentSearchesKey, string.Join("|", recent));
    }

    // ==================================================================== toast ==

    private void ShowToast(string message, bool error)
    {
        if (!_notifications && !error) return;
        if (Toast is null || !_loaded) return;

        _toastGeneration++;
        _toastTimer?.Stop();

        ToastText.Text = message;
        ToastHeader.Text = error ? "NEEDS ATTENTION" : "NEXUS";
        ToastIcon.Data = (Geometry)FindResource(error ? "Ico.Warning" : "Ico.Check");

        var accentKey = error ? "Danger.Brush" : "Accent.Soft";
        var wellKey = error ? "Danger.Tint" : "Accent.Tint";
        var rimKey = error ? "Danger.Rim" : "Accent.Border";
        var barKey = error ? "Danger.Brush" : "Accent.Brush";
        var borderKey = error ? "Danger.Rim" : "Surface.Border";

        ToastHeader.SetResourceReference(TextBlock.ForegroundProperty, accentKey);
        ToastIcon.SetResourceReference(Shape.StrokeProperty, accentKey);
        ToastIconWell.SetResourceReference(Border.BackgroundProperty, wellKey);
        ToastIconWell.SetResourceReference(Border.BorderBrushProperty, rimKey);
        ToastAccent.SetResourceReference(Border.BackgroundProperty, barKey);
        Toast.SetResourceReference(Border.BorderBrushProperty, borderKey);

        Toast.Visibility = Visibility.Visible;
        Toast.BeginAnimation(OpacityProperty, null);
        ToastTx.BeginAnimation(TranslateTransform.YProperty, null);
        Toast.Opacity = 1;
        ToastTx.Y = 0;

        if (MotionPolicy.Enabled)
        {
            var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
            Toast.BeginAnimation(OpacityProperty,
                new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(170))
                {
                    EasingFunction = ease,
                    FillBehavior = FillBehavior.Stop
                });
            ToastTx.BeginAnimation(TranslateTransform.YProperty,
                new DoubleAnimation(14, 0, TimeSpan.FromMilliseconds(230))
                {
                    EasingFunction = ease,
                    FillBehavior = FillBehavior.Stop
                });
        }

        _toastTimer ??= new DispatcherTimer();
        _toastTimer.Tick -= OnToastTimerTick;
        _toastTimer.Tick += OnToastTimerTick;
        _toastTimer.Interval = TimeSpan.FromMilliseconds(error ? 6200 : 3600);
        _toastTimer.Start();
    }

    private void OnToastTimerTick(object? sender, EventArgs e)
    {
        _toastTimer?.Stop();
        HideToast();
    }

    private void HideToast()
    {
        if (Toast is null || Toast.Visibility != Visibility.Visible) return;
        _toastTimer?.Stop();
        var generation = ++_toastGeneration;

        Toast.BeginAnimation(OpacityProperty, null);
        ToastTx.BeginAnimation(TranslateTransform.YProperty, null);

        if (!MotionPolicy.Enabled)
        {
            Toast.Opacity = 1;
            ToastTx.Y = 0;
            Toast.Visibility = Visibility.Collapsed;
            return;
        }

        Toast.Opacity = 0;
        ToastTx.Y = 10;
        var fade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(150))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
            FillBehavior = FillBehavior.Stop
        };
        fade.Completed += (_, _) =>
        {
            if (generation != _toastGeneration) return;
            Toast.BeginAnimation(OpacityProperty, null);
            ToastTx.BeginAnimation(TranslateTransform.YProperty, null);
            Toast.Opacity = 1;
            ToastTx.Y = 0;
            Toast.Visibility = Visibility.Collapsed;
        };
        Toast.BeginAnimation(OpacityProperty, fade);
        ToastTx.BeginAnimation(TranslateTransform.YProperty,
            new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(150))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                FillBehavior = FillBehavior.Stop
            });
    }

    private void ToastClose_Click(object sender, RoutedEventArgs e) => HideToast();

    /// <summary>Title-bar, shortcut and palette theme toggle: persisted and undoable like the Settings control.</summary>
    private void ToggleThemeFromShell()
    {
        var target = ThemeService.IsDark ? "Light" : "Dark";
        ChangeSettingFromShell("themeMode", "Theme", target, target);
    }

    private void SetSaveState(bool ok)
    {
        if (SaveStatusText is null) return;
        SaveStatusText.Text = ok ? "All changes saved" : "Save failed";
        SaveStatusIcon.SetResourceReference(Shape.StrokeProperty, ok ? "Success.Brush" : "Danger.Brush");
        SaveStatusChip.SetResourceReference(Border.BorderBrushProperty, ok ? "Surface.Border" : "Danger.Rim");
        SaveStatusChip.SetResourceReference(Border.BackgroundProperty, ok ? "Surface.Panel" : "Danger.Tint");
        SaveStatusChip.ToolTip = ok
            ? $"Local settings were written to state.txt at {DateTime.Now:HH:mm:ss}."
            : "The settings file could not be written. Check that the data folder is writable.";
    }

    // ================================================================== updates ==

    private async Task CheckForUpdatesAsync(bool automatic)
    {
        if (_checkingUpdate || _installingUpdate) return;
        _checkingUpdate = true;

        var settings = FindPage<SettingsPage>("settings");
        settings?.SetReleaseNotes(false);
        settings?.SetUpdateStatus($"{AppInfo.FullDisplay} · checking GitHub…", false, true);

        UpdateCheck check;
        try
        {
            check = await UpdateService.CheckAsync();
        }
        catch (Exception ex)
        {
            check = new UpdateCheck(UpdateService.Current, null, null, null, null, null, null,
                "Could not reach GitHub: " + ex.Message);
        }

        _checkingUpdate = false;
        _update = check;
        ApplyUpdateResult(check, announce: !automatic);
    }

    private void ApplyUpdateResult(UpdateCheck check, bool announce)
    {
        var settings = FindPage<SettingsPage>("settings");
        _releasePageAvailable = check.Error is null && !string.IsNullOrWhiteSpace(check.PageUrl);
        settings?.SetReleaseNotes(_releasePageAvailable);

        if (check.Unpublished)
        {
            UpdateChip.Visibility = Visibility.Collapsed;
            settings?.SetUpdateStatus($"{AppInfo.FullDisplay} · not published yet", false, false);
            settings?.SetUpdateNote(
                "This repository has no published GitHub release yet, so there is nothing to install. Nexus keeps running on the build it has.");
            if (announce) ShowToast("No published release is available yet.", false);
            return;
        }

        if (check.Error is not null)
        {
            UpdateChip.Visibility = Visibility.Collapsed;
            settings?.SetUpdateStatus($"{AppInfo.FullDisplay} · check failed", false, false);
            settings?.SetUpdateNote(check.Error);
            if (announce) ShowToast("Update check failed: " + FirstLine(check.Error), true);
            return;
        }

        if (check.HasUpdate)
        {
            UpdateChipText.Text = check.Tag ?? "UPDATE";
            UpdateChip.Visibility = Visibility.Visible;
            settings?.SetUpdateStatus($"{check.Tag ?? "A newer release"} is available · you are running {AppInfo.FullDisplay}",
                true, false);
            settings?.SetUpdateNote(string.IsNullOrWhiteSpace(check.Notes)
                ? "Use Install update to download, verify and stage the new build. Nexus restarts through the updater."
                : FirstLine(check.Notes!));
            if (announce) ShowToast($"{check.Tag ?? "A newer build"} is available. Open Settings to install it.", false);
            return;
        }

        UpdateChip.Visibility = Visibility.Collapsed;
        settings?.SetUpdateStatus($"{AppInfo.FullDisplay} · up to date", false, false);
        settings?.SetUpdateNote("You are running the latest published release on this repository.");
        if (announce) ShowToast("Nexus is up to date.", false);
    }

    private async Task InstallUpdateAsync()
    {
        if (_installingUpdate || _checkingUpdate) return;
        var check = _update;
        if (check is null || !check.CanInstall)
        {
            ShowToast("No downloadable update is available. Check for updates first.", true);
            return;
        }

        var versionLabel = check.Tag ?? check.Latest?.ToString(3) ?? "update";
        var confirmed = ConfirmDialog.Ask(this, "INSTALL UPDATE", $"Install {versionLabel}?",
            "Nexus downloads the published ZIP from GitHub, verifies its SHA-256 checksum when one is published, stages it in local app data and starts a small helper that replaces the app after this window closes.",
            "Download and install",
            warning: "Nexus will close and restart through the updater. Your settings, activity history and backups stay in place.",
            detail: $"Current: {AppInfo.FullDisplay}\nAvailable: {versionLabel}\nSource: GitHub Releases",
            danger: false);
        if (!confirmed) return;

        _installingUpdate = true;
        var settings = FindPage<SettingsPage>("settings");
        settings?.SetUpdateStatus($"Downloading {versionLabel}…", false, true);

        try
        {
            var progress = new Progress<double>(fraction =>
                settings?.SetUpdateStatus($"Downloading {versionLabel} · {Math.Clamp(fraction * 100, 0, 100):F0}%", false, true));
            var zip = await UpdateService.DownloadAsync(check, progress);
            settings?.SetUpdateStatus("Download verified. Staging files…", false, true);
            var staged = await Task.Run(() => UpdateService.Stage(zip, check));
            settings?.SetUpdateStatus("Starting the updater…", false, true);
            if (!UpdateService.TryStartApplier(staged, check.Latest?.ToString(3), out var message))
                throw new InvalidOperationException(message);

            _installingUpdate = false;
            ShowToast("Update staged. Nexus will close and restart through the updater.", false);
            Close();
        }
        catch (Exception ex)
        {
            _installingUpdate = false;
            _update = new UpdateCheck(UpdateService.Current, check.Latest, check.Tag, check.Notes,
                check.DownloadUrl, check.ChecksumUrl, check.PageUrl, "Update failed: " + ex.Message);
            ApplyUpdateResult(_update, announce: false);
            ShowToast("Update failed: " + FirstLine(ex.Message), true);
        }
    }

    private void OpenReleasePage()
    {
        var url = _update?.PageUrl;
        if (!_releasePageAvailable || string.IsNullOrWhiteSpace(url))
        {
            ShowToast("No published release page is available for this build.", true);
            return;
        }

        try
        {
            CommandRunner.OpenShellTarget(url);
        }
        catch (Exception ex)
        {
            ShowToast("The release page could not be opened: " + ex.Message, true);
        }
    }

    // ============================================================ dialogs & data ==

    private void ShowBuildInfo()
    {
        try { BuildInfoDialog.Show(this); }
        catch (Exception ex) { ShowToast("Build info could not be opened: " + ex.Message, true); }
    }

    private void ShowWhatsNew()
    {
        try
        {
            var dialog = new WhatsNewDialog { Owner = this };
            dialog.ShowDialog();
        }
        catch (Exception ex)
        {
            ShowToast("Release notes could not be opened: " + ex.Message, true);
        }
    }

    private void OpenDataFolder()
    {
        try
        {
            Directory.CreateDirectory(AppInfo.DataFolder);
            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{AppInfo.DataFolder}\"") { UseShellExecute = true });
        }
        catch (Exception ex)
        {
            ShowToast("The data folder could not be opened: " + ex.Message, true);
        }
    }

    private void ClearCachedScanData()
    {
        try
        {
            ScanCache.Clear();
            CleanupService.Invalidate();
            InstalledAppsService.Invalidate();
            _inventory = null;
            _cleanup = null;
            _specs = null;
            SyncOverviewIfExists();
            UpdateNavBadges();
            UpdateStatusBar();
            SidebarScanNote.Text = "Not scanned yet";
            FindPage<DiagnosticsPage>("diagnostics")?.Refresh();
            ShowToast("Cached scan data cleared. Loaded pages keep their current values until the next scan.", false);
        }
        catch (Exception ex)
        {
            ShowToast("Scan cache could not be cleared: " + ex.Message, true);
        }
    }

    private async Task ClearHistoryFromDiagnosticsAsync()
    {
        var confirmed = ConfirmDialog.Ask(this, "CLEAR HISTORY", "Clear activity history?",
            "All locally recorded Nexus actions will be removed from this PC. Backups, settings and scan cache are not affected.",
            "Clear history",
            warning: "Activity history cannot be undone after it is cleared.",
            danger: true);
        if (!confirmed) return;

        try
        {
            ActivityLog.Clear();
            FindPage<ActivityPage>("activity")?.Refresh();
            FindPage<OverviewPage>("overview")?.RefreshActivity();
            FindPage<DiagnosticsPage>("diagnostics")?.Refresh();
            ShowToast("Activity history cleared.", false);
        }
        catch (Exception ex)
        {
            ShowToast("Activity history could not be cleared: " + ex.Message, true);
        }

        await Task.CompletedTask;
    }

    // ================================================================ undo =====

    private void UndoRecord(ActivityRecord record)
    {
        if (!record.CanUndo || string.IsNullOrWhiteSpace(record.UndoPayload))
        {
            ShowToast("This record has no restorable setting value.", true);
            return;
        }

        var confirmed = ConfirmDialog.Ask(this, "UNDO SETTING CHANGE", $"Undo \"{record.Target}\"?",
            "Nexus restores the previous preference value saved with this record. Applications, files and Windows settings are not changed.",
            "Undo change",
            detail: string.IsNullOrWhiteSpace(record.Detail) ? record.UndoPayload : record.Detail,
            danger: false);
        if (!confirmed) return;

        try
        {
            var changes = new List<(string Key, string Value)>();
            foreach (var pair in record.UndoPayload.Split(';', StringSplitOptions.RemoveEmptyEntries))
            {
                var index = pair.IndexOf('=');
                if (index <= 0) continue;
                changes.Add((pair[..index].Trim(), pair[(index + 1)..]));
            }

            if (changes.Count == 0)
            {
                ShowToast("This record has no restorable setting value.", true);
                return;
            }

            foreach (var (key, value) in changes)
            {
                switch (key)
                {
                    case "themeMode":
                        ThemeService.SetMode(ThemeService.ParseMode(value));
                        AppState.Write("themeMode", ThemeService.Mode.ToString());
                        break;
                    case "accent":
                        ThemeService.SetAccent(value);
                        AppState.Write("accent", ThemeService.Accent.Key);
                        break;
                    default:
                        AppState.Write(key, value);
                        break;
                }
            }

            var ok = AppState.SaveNow();
            SetSaveState(ok);
            if (!ok)
            {
                ShowToast("The setting was restored in memory but could not be saved to disk.", true);
                return;
            }

            ApplyPreferences();
            ActivityLog.RemoveUndo(record.Id);
            ActivityLog.Add("Setting reverted", record.Target, "Reverted",
                $"Restored the previous value for {record.Target}.", "Undo", true);
            FindPage<SettingsPage>("settings")?.Reload();
            FindPage<ActivityPage>("activity")?.Refresh();
            FindPage<OverviewPage>("overview")?.RefreshActivity();
            FindPage<DiagnosticsPage>("diagnostics")?.Refresh();
            ShowToast($"{record.Target} restored.", false);
        }
        catch (Exception ex)
        {
            ShowToast("Undo failed: " + ex.Message, true);
        }
    }

    // ============================================================ backups/report ==

    private async Task CreateBackupQuickAsync()
    {
        var confirmed = ConfirmDialog.Ask(this, "BACKUP APP DATA", "Create an application-data backup?",
            "Nexus zips its local settings, activity history, startup log and scan cache into the backups folder. No Windows settings, installed applications or personal files are included.",
            "Create backup", detail: BackupService.Folder, danger: false);
        if (!confirmed) return;

        try
        {
            var info = await BackupService.CreateAsync();
            ShowToast($"Backup created · {info.SizeText}", false);
            FindPage<RestorePage>("restore")?.RefreshAsync();
        }
        catch (Exception ex)
        {
            ShowToast("Backup could not be created: " + ex.Message, true);
        }
    }

    private async Task ExportReportAsync()
    {
        if (_exporting) return;
        _exporting = true;
        try
        {
            var dialog = new SaveReportDialog($"nexus-report-{DateTime.Now:yyyyMMdd-HHmm}") { Owner = this };
            if (dialog.ShowDialog() != true || string.IsNullOrWhiteSpace(dialog.SavedPath)) return;

            var snapshot = BuildReportSnapshot();
            var isMarkdown = dialog.SavedPath.EndsWith(".md", StringComparison.OrdinalIgnoreCase);
            var content = isMarkdown ? ReportExporter.ToMarkdown(snapshot) : ReportExporter.ToHtml(snapshot);
            await File.WriteAllTextAsync(dialog.SavedPath, content, new UTF8Encoding(false));

            ActivityLog.Add("System report exported", Path.GetFileName(dialog.SavedPath), "Saved",
                dialog.SavedPath, "Report", true);
            ShowToast(isMarkdown ? "Markdown report exported." : "HTML report exported.", false);

            if (!isMarkdown)
            {
                try { CommandRunner.OpenShellTarget(dialog.SavedPath); } catch { }
            }
        }
        catch (Exception ex)
        {
            ShowToast("Export failed: " + ex.Message, true);
        }
        finally
        {
            _exporting = false;
        }
    }

    private ReportSnapshot BuildReportSnapshot()
    {
        var startupScanned = false;
        var startupComplete = false;
        IReadOnlyList<StartupEntry> startup = Array.Empty<StartupEntry>();
        try
        {
            var inventory = StartupInventory.Read();
            startupScanned = inventory.Available;
            startupComplete = inventory.Complete;
            startup = inventory.Entries.ToList();
        }
        catch
        {
        }

        DebloatPlan? plan = null;
        try { plan = DebloatPlanner.Build(); } catch { }
        var debloat = plan?.Matches ?? (IReadOnlyList<DebloatCandidate>)Array.Empty<DebloatCandidate>();

        var windows = _specs is null
            ? "n/a"
            : TrimEdition(_specs.WindowsEdition) + (_specs.BuildNumber > 0 ? $", build {_specs.BuildNumber}" : string.Empty);
        var cpu = _specs is null || string.IsNullOrWhiteSpace(_specs.CpuName) ? "n/a" : _specs.CpuName;
        var gpu = _specs is null || string.IsNullOrWhiteSpace(_specs.GpuName) ? "n/a" : _specs.GpuName;
        var ram = _specs is null || string.IsNullOrWhiteSpace(_specs.RamTotalGb) ? "n/a" : _specs.RamTotalGb;
        var disk = _snapshot.DiskTotalBytes > 0
            ? $"{_snapshot.DiskRoot} · {_snapshot.DiskBytesText}"
            : _specs?.StorageSummary ?? "n/a";

        return new ReportSnapshot(
            DateTime.Now,
            Environment.MachineName,
            windows,
            cpu,
            gpu,
            ram,
            Fix(_snapshot.Cpu),
            Fix(_snapshot.Gpu),
            Fix(_snapshot.CpuTempC),
            Fix(_snapshot.GpuTempC),
            Fix(_snapshot.RamPercent),
            Fix(_snapshot.DiskPercent),
            disk,
            _specs?.RunningServiceCount ?? -1,
            _inventory?.Apps.Count ?? -1,
            startupScanned ? startup.Count : -1,
            startup,
            debloat,
            plan?.CatalogueSize ?? -1,
            startupScanned,
            startupComplete,
            plan is not null);
    }

    private static double? Fix(double value) => double.IsNaN(value) ? null : value;

    private static string FirstLine(string text, int limit = 220)
    {
        foreach (var line in text.Split('\n'))
        {
            var trimmed = line.Trim();
            if (trimmed.Length == 0) continue;
            return trimmed.Length <= limit ? trimmed : trimmed[..limit] + "…";
        }

        return string.Empty;
    }

    private Geometry Glyph(string key) => (Geometry)FindResource(key);
}
