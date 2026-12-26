using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using NexusDebloater.Models;
using NexusDebloater.Services;
using NexusDebloater.Services.Detection;

namespace NexusDebloater.Views;

/// <summary>
/// Installed application inventory and the only place Nexus removes software.
/// Removal always goes through the registered uninstaller or the documented
/// Remove-AppxPackage command after an explicit confirmation.
/// </summary>
public partial class InstalledAppsPage : UserControl
{
    private AppInventory? _inventory;
    private readonly List<InstalledApp> _shown = new();
    private InstalledApp? _selected;
    private bool _loading;
    private bool _active;
    private bool _busyRemoving;
    private bool _suppressFilters;
    private bool _syncingSelection;
    private bool _scanFailed;
    private string _pendingQuery = string.Empty;

    public event Action<string, bool>? ToastRequested;
    public event Action? InventoryChanged;

    public InstalledAppsPage()
    {
        InitializeComponent();

        _suppressFilters = true;
        SourceCombo.ItemsSource = new[] { "All sources", "Desktop", "Microsoft Store" };
        RiskCombo.ItemsSource = new[] { "All risk levels", "Safe", "Caution", "Protected" };
        SortCombo.ItemsSource = new[] { "Name A–Z", "Publisher A–Z", "Largest first", "Version" };
        SourceCombo.SelectedIndex = 0;
        RiskCombo.SelectedIndex = 0;
        SortCombo.SelectedIndex = 0;
        _suppressFilters = false;

        DetailsEmpty.Visibility = Visibility.Visible;
        DetailsBody.Visibility = Visibility.Collapsed;
        RemoveButton.IsEnabled = false;
        BusyNote.Visibility = Visibility.Collapsed;
    }

    public void SetActive(bool active)
    {
        _active = active;
        if (!active) return;

        if (_inventory is null && !_loading)
            _ = RefreshAsync(false);

        if (_pendingQuery.Length > 0)
        {
            var query = _pendingQuery;
            _pendingQuery = string.Empty;
            FocusApp(query);
        }
    }

    public void FocusApp(string query)
    {
        query ??= string.Empty;
        _pendingQuery = string.Empty;
        SelectListMode();

        _suppressFilters = true;
        SearchBox.Text = query;
        SearchBoxHintVisibility();
        _suppressFilters = false;

        _selected = null;
        if (_inventory is not null)
        {
            ApplyFilter();
            if (_shown.Count > 0)
            {
                SelectApp(_shown[0]);
                AppsList.Focus();
            }
        }
        else if (query.Length > 0)
        {
            _pendingQuery = query;
            if (_active && !_loading) _ = RefreshAsync(false);
        }
    }

    public async Task RefreshAsync(bool force = false)
    {
        if (_loading || _busyRemoving) return;

        if (!force)
        {
            var cached = InstalledAppsService.Cached;
            if (cached is not null)
            {
                ApplyInventory(cached);
                return;
            }
        }

        _scanFailed = false;
        _loading = true;
        RefreshButton.IsEnabled = false;
        var firstLoad = _inventory is null;
        if (firstLoad) SetLoading(true);
        else
        {
            SubtitleText.Text = "Refreshing the installed application inventory…";
            UpdateFilterAvailability(false);
        }

        try
        {
            var inventory = await InstalledAppsService.ScanAsync(force);
            ApplyInventory(inventory);
        }
        catch (Exception ex)
        {
            _scanFailed = true;
            ShowScanFailure("The inventory scan failed: " + ex.Message);
        }
        finally
        {
            _loading = false;
            RefreshButton.IsEnabled = true;
            UpdateFilterAvailability(true);
            SetLoading(false);
            if (_pendingQuery.Length > 0 && _inventory is not null)
            {
                var query = _pendingQuery;
                _pendingQuery = string.Empty;
                FocusApp(query);
            }
        }
    }

    private void ApplyInventory(AppInventory inventory)
    {
        _inventory = inventory;

        DetectedValue.Text = inventory.Apps.Count.ToString("N0");
        RemovableValue.Text = inventory.RemovableCount.ToString("N0");
        ProtectedValue.Text = inventory.Apps.Count(app => app.Risk == AppRisk.Protected).ToString("N0");
        ScanValue.Text = inventory.ScannedAt.ToString("HH:mm");
        ScanNote.Text = inventory.ScannedAt.Date == DateTime.Today
            ? "Today · " + inventory.ScannedAt.ToString("HH:mm:ss")
            : inventory.ScannedAt.ToString("dd MMM yyyy · HH:mm");

        var warnings = new List<string>();
        if (!string.IsNullOrWhiteSpace(inventory.RegistryError)) warnings.Add(inventory.RegistryError);
        if (!string.IsNullOrWhiteSpace(inventory.PackageError)) warnings.Add(inventory.PackageError);
        SourceWarning.Visibility = warnings.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        SourceWarningText.Text = string.Join(" ", warnings);

        SubtitleText.Text = inventory.Apps.Count == 0
            ? "Explore the software installed on your system. No applications were returned by Windows."
            : $"Explore the software installed on your system. {inventory.Apps.Count:N0} detected, {inventory.RemovableCount:N0} with a supported removal method.";

        if (_selected is not null)
        {
            var keep = _selected.Id;
            _selected = inventory.Apps.FirstOrDefault(app => app.Id == keep);
        }

        ApplyFilter();
    }

    private void ShowScanFailure(string message)
    {
        SubtitleText.Text = "The application inventory could not be completed.";
        if (_inventory is null)
        {
            DetectedValue.Text = "—";
            RemovableValue.Text = "—";
            ProtectedValue.Text = "—";
            ScanValue.Text = "—";
            ScanNote.Text = "Scan did not complete";
            LoadingPanel.Visibility = Visibility.Collapsed;
            AppsList.Visibility = Visibility.Collapsed;
            AppsCards.Visibility = Visibility.Collapsed;
            EmptyPanel.Visibility = Visibility.Visible;
            EmptyTitle.Text = "Inventory unavailable";
            EmptyText.Text = message;
            EmptyResetButton.Visibility = Visibility.Collapsed;
            DetailsEmpty.Visibility = Visibility.Visible;
            DetailsBody.Visibility = Visibility.Collapsed;
            ListCountPill.Text = "0 shown";
        }
        else
        {
            // Keep the previous truthful inventory on screen; the caller reports the failed rescan.
            SubtitleText.Text = "The previous inventory is shown because the rescan did not complete.";
        }
    }

    private void SetLoading(bool loading)
    {
        LoadingPanel.Visibility = loading ? Visibility.Visible : Visibility.Collapsed;
        if (loading)
        {
            AppsList.Visibility = Visibility.Collapsed;
            AppsCards.Visibility = Visibility.Collapsed;
            EmptyPanel.Visibility = Visibility.Collapsed;
        }
        else if (_shown.Count > 0)
        {
            ApplyViewVisibility();
        }
    }

    private void UpdateFilterAvailability(bool enabled)
    {
        SourceCombo.IsEnabled = enabled;
        RiskCombo.IsEnabled = enabled;
        SortCombo.IsEnabled = enabled;
        ListModeToggle.IsEnabled = enabled;
        CardModeToggle.IsEnabled = enabled;
        SearchBox.IsEnabled = enabled;
    }

    // -------------------------------------------------------------------- filter --

    private void Filter_Changed(object sender, SelectionChangedEventArgs e)
    {
        if (_suppressFilters) return;
        ApplyFilter();
    }

    private void SearchBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        SearchBoxHintVisibility();
        if (_suppressFilters) return;
        ApplyFilter();
    }

    private void SearchBoxHintVisibility()
    {
        if (SearchHint is null || ClearSearchButton is null) return;
        var empty = string.IsNullOrEmpty(SearchBox.Text);
        SearchHint.Visibility = empty ? Visibility.Visible : Visibility.Collapsed;
        ClearSearchButton.Visibility = empty ? Visibility.Collapsed : Visibility.Visible;
    }

    private void SearchBox_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape && SearchBox.Text.Length > 0)
        {
            SearchBox.Text = string.Empty;
            e.Handled = true;
        }
        else if (e.Key == Key.Down && _shown.Count > 0)
        {
            if (ListModeToggle.IsChecked == true) AppsList.Focus();
            else AppsCards.Focus();
            e.Handled = true;
        }
    }

    private void ClearSearch_Click(object sender, RoutedEventArgs e)
    {
        SearchBox.Text = string.Empty;
        SearchBox.Focus();
    }

    private void ResetFilters_Click(object sender, RoutedEventArgs e)
    {
        _suppressFilters = true;
        SearchBox.Text = string.Empty;
        SourceCombo.SelectedIndex = 0;
        RiskCombo.SelectedIndex = 0;
        SortCombo.SelectedIndex = 0;
        _suppressFilters = false;
        SearchBoxHintVisibility();
        ApplyFilter();
    }

    private void ApplyFilter()
    {
        if (_inventory is null) return;

        IEnumerable<InstalledApp> source = _inventory.Apps;

        var query = SearchBox.Text.Trim();
        if (query.Length > 0)
        {
            var needle = query.ToLowerInvariant();
            source = source.Where(app => app.SearchText.Contains(needle, StringComparison.Ordinal));
        }

        switch (SourceCombo.SelectedIndex)
        {
            case 1:
                source = source.Where(app => app.Source == AppSource.Desktop);
                break;
            case 2:
                source = source.Where(app => app.Source == AppSource.Store);
                break;
        }

        switch (RiskCombo.SelectedIndex)
        {
            case 1:
                source = source.Where(app => app.Risk == AppRisk.Safe);
                break;
            case 2:
                source = source.Where(app => app.Risk == AppRisk.Caution);
                break;
            case 3:
                source = source.Where(app => app.Risk == AppRisk.Protected);
                break;
        }

        var list = source.ToList();
        switch (SortCombo.SelectedIndex)
        {
            case 1:
                list.Sort((a, b) =>
                {
                    var byPublisher = string.Compare(a.Publisher, b.Publisher, StringComparison.CurrentCultureIgnoreCase);
                    return byPublisher != 0
                        ? byPublisher
                        : string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase);
                });
                break;
            case 2:
                list.Sort((a, b) =>
                {
                    var bySize = (b.SizeBytes ?? -1).CompareTo(a.SizeBytes ?? -1);
                    return bySize != 0 ? bySize : string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase);
                });
                break;
            case 3:
                list.Sort((a, b) =>
                {
                    var byVersion = string.Compare(b.Version, a.Version, StringComparison.CurrentCultureIgnoreCase);
                    return byVersion != 0 ? byVersion : string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase);
                });
                break;
            default:
                list.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase));
                break;
        }

        _shown.Clear();
        _shown.AddRange(list);

        _syncingSelection = true;
        AppsList.ItemsSource = null;
        AppsCards.ItemsSource = null;
        AppsList.ItemsSource = _shown;
        AppsCards.ItemsSource = _shown;
        _syncingSelection = false;

        ListCountPill.Text = $"{_shown.Count:N0} shown";
        var hasFilter = query.Length > 0 || SourceCombo.SelectedIndex > 0 || RiskCombo.SelectedIndex > 0;
        ListNote.Text = hasFilter
            ? $"Filtered from {_inventory.Apps.Count:N0} detected applications."
            : $"Choose an application to inspect its details. {_inventory.Apps.Count:N0} detected.";

        var match = _selected is null ? null : _shown.FirstOrDefault(app => app.Id == _selected.Id);
        if (match is not null)
        {
            SelectApp(match);
        }
        else
        {
            _selected = null;
            ShowDetails(null);
            if (_shown.Count > 0)
            {
                SelectApp(_shown[0]);
            }
        }

        var empty = _shown.Count == 0;
        EmptyPanel.Visibility = empty ? Visibility.Visible : Visibility.Collapsed;
        ApplyViewVisibility();

        if (empty)
        {
            if (_inventory.Apps.Count == 0)
            {
                EmptyTitle.Text = "No applications found";
                EmptyText.Text = !_inventory.Available
                    ? "Windows did not return uninstall entries or Store packages. Review the warning above and rescan."
                    : "Windows returned no uninstall entries or Store packages for this account.";
                EmptyResetButton.Visibility = Visibility.Collapsed;
            }
            else
            {
                EmptyTitle.Text = "No applications match";
                EmptyText.Text = "No detected application fits this search and filter combination.";
                EmptyResetButton.Visibility = Visibility.Visible;
            }
        }
    }

    // ------------------------------------------------------------------ selection --

    private void AppsList_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_syncingSelection || _busyRemoving) return;
        if (sender is not ListBox box) return;
        if (box.SelectedItem is InstalledApp app) SelectApp(app);
    }

    private void SelectApp(InstalledApp app)
    {
        _selected = app;
        _syncingSelection = true;
        AppsList.SelectedItem = _shown.Contains(app) ? app : null;
        AppsCards.SelectedItem = _shown.Contains(app) ? app : null;
        if (AppsList.Visibility == Visibility.Visible) AppsList.ScrollIntoView(app);
        else if (AppsCards.Visibility == Visibility.Visible) AppsCards.ScrollIntoView(app);
        _syncingSelection = false;
        ShowDetails(app);
    }

    private void ShowDetails(InstalledApp? app)
    {
        if (app is null)
        {
            DetailsEmpty.Visibility = Visibility.Visible;
            DetailsBody.Visibility = Visibility.Collapsed;
            return;
        }

        DetailsEmpty.Visibility = Visibility.Collapsed;
        DetailsBody.Visibility = Visibility.Visible;

        DetailName.Text = app.Name;
        DetailSubtitle.Text = app.Subtitle;
        PublisherText.Text = string.IsNullOrWhiteSpace(app.Publisher) ? "Not recorded" : app.Publisher;
        VersionText.Text = string.IsNullOrWhiteSpace(app.Version) ? "Not recorded" : app.Version;
        CategoryText.Text = app.Category;
        SizeText.Text = app.SizeText;
        InstalledText.Text = string.IsNullOrWhiteSpace(app.InstallDate) ? "Not recorded" : app.InstallDate;
        SourcePillText.Text = app.SourceLabel;
        RiskText.Text = app.RiskLabel;
        MethodText.Text = app.IsRemovable ? app.RemovalLabel : "No supported removal method";
        RiskDetailText.Text = app.RiskDetail + " " + app.RiskReason;
        LocationText.Text = app.LocationText;
        LocationLabel.Visibility = app.Source == AppSource.Store && string.IsNullOrWhiteSpace(app.InstallLocation)
            ? Visibility.Collapsed
            : Visibility.Visible;
        LocationText.Visibility = LocationLabel.Visibility;

        RiskPill.Style = (Style)FindResource(app.Risk switch
        {
            AppRisk.Safe => "PillSuccess",
            AppRisk.Protected => "PillDanger",
            _ => "PillWarn"
        });
        RiskText.SetResourceReference(TextBlock.ForegroundProperty, app.Risk switch
        {
            AppRisk.Safe => "Success.Brush",
            AppRisk.Protected => "Danger.Brush",
            _ => "Warning.Brush"
        });

        if (app.Risk == AppRisk.Protected)
        {
            ProtectedNote.Visibility = Visibility.Visible;
            ProtectedNoteText.Text = "Protected item. " + app.RiskReason +
                                     " Nexus lists it for transparency but never removes it.";
            CautionNote.Visibility = Visibility.Collapsed;
        }
        else if (!app.IsRemovable)
        {
            ProtectedNote.Visibility = Visibility.Visible;
            ProtectedNoteText.Text = "No supported uninstall method was recorded for this application. " +
                                     "Nexus will not guess, run an undocumented command, or delete its folder.";
            CautionNote.Visibility = Visibility.Collapsed;
        }
        else if (app.Risk == AppRisk.Caution)
        {
            ProtectedNote.Visibility = Visibility.Collapsed;
            CautionNote.Visibility = Visibility.Visible;
            CautionNoteText.Text = "Review before removing. " + app.RiskReason;
        }
        else
        {
            ProtectedNote.Visibility = Visibility.Collapsed;
            CautionNote.Visibility = Visibility.Collapsed;
        }

        RemoveButton.IsEnabled = app.IsRemovable && !_busyRemoving;
        RemoveButton.Content = app.IsRemovable ? "Remove application…" : "Not removable by Nexus";
        RemoveHint.Text = app.IsRemovable
            ? $"Uses {app.RemovalLabel}. Uninstalling is not automatically reversible."
            : app.Risk == AppRisk.Protected
                ? "Protected Windows, runtime or security item."
                : "Windows did not record a supported uninstall command.";

        var folderExists = false;
        try { folderExists = !string.IsNullOrWhiteSpace(app.InstallLocation) && Directory.Exists(app.InstallLocation); }
        catch { folderExists = false; }
        OpenFolderButton.IsEnabled = folderExists;
        BusyNote.Visibility = Visibility.Collapsed;
    }

    // --------------------------------------------------------------------- view --

    private void ViewMode_Click(object sender, RoutedEventArgs e)
    {
        SelectListMode(ReferenceEquals(sender, ListModeToggle));
    }

    private void SelectListMode(bool listMode = true)
    {
        ListModeToggle.IsChecked = listMode;
        CardModeToggle.IsChecked = !listMode;
        ApplyViewVisibility();
    }

    private void ApplyViewVisibility()
    {
        if (_loading) return;
        var listMode = ListModeToggle.IsChecked == true;
        var hasRows = _shown.Count > 0;
        AppsList.Visibility = hasRows && listMode ? Visibility.Visible : Visibility.Collapsed;
        AppsCards.Visibility = hasRows && !listMode ? Visibility.Visible : Visibility.Collapsed;
    }

    // ------------------------------------------------------------------ actions --

    private async void Refresh_Click(object sender, RoutedEventArgs e)
    {
        await RefreshAsync(true);
        ToastRequested?.Invoke(_scanFailed ? "Rescan did not complete." : "Application inventory refreshed.",
            !_scanFailed);
    }

    private async void Remove_Click(object sender, RoutedEventArgs e)
    {
        var app = _selected;
        if (app is null || !app.IsRemovable || _busyRemoving) return;

        var owner = Window.GetWindow(this);
        var method = app.RemovalLabel;
        var warning = app.Source == AppSource.Store
            ? "Remove-AppxPackage removes this package for the current Windows user. Other accounts are not changed. Reinstalling may need Microsoft Store."
            : "Nexus will start this application's registered uninstaller. It may show its own prompts or require a restart. Nexus does not delete application folders. Uninstalling is not automatically reversible.";

        var detail = string.Join(Environment.NewLine, new[]
        {
            "Application: " + app.Name,
            "Publisher: " + (string.IsNullOrWhiteSpace(app.Publisher) ? "not recorded" : app.Publisher),
            "Version: " + (string.IsNullOrWhiteSpace(app.Version) ? "not recorded" : app.Version),
            "Source: " + app.SourceLabel,
            "Removal method: " + method,
            "Identifier: " + app.Id,
            string.Empty,
            "After the uninstaller finishes, Nexus re-checks the inventory source to verify removal."
        });

        var confirmed = ConfirmDialog.Ask(owner, "REMOVE APPLICATION", $"Remove {app.Name}?",
            $"This starts the supported uninstall workflow for the exact application shown below. No folders are force-deleted.",
            "Remove application", warning, detail, danger: true);
        if (!confirmed) return;

        SetBusy(true, app);
        UninstallOutcome outcome;
        try
        {
            outcome = await InstalledAppsService.UninstallAsync(app);
        }
        catch (Exception ex)
        {
            outcome = new UninstallOutcome(false, "Removal stopped with an error.", ex.Message);
        }

        var detailText = $"{outcome.Message} {outcome.Detail} Method: {method}".Trim();
        ActivityLog.Add("Application removal", app.Name, outcome.Success ? "Uninstalled" : "Not completed",
            detailText, "Removal", outcome.Success);

        SetBusy(false, app);
        ToastRequested?.Invoke(
            outcome.Success ? $"{app.Name} was removed." : $"Could not remove {app.Name}.",
            outcome.Success);

        if (outcome.Success)
        {
            _selected = null;
            ShowDetails(null);
            await RefreshAsync(true);
            InventoryChanged?.Invoke();
        }
        else
        {
            ShowDetails(app);
            NoticeDialog.Show("Removal not completed", outcome.Message, outcome.Detail, error: true);
        }
    }

    private void SetBusy(bool busy, InstalledApp app)
    {
        _busyRemoving = busy;
        RefreshButton.IsEnabled = !busy && !_loading;
        SearchBox.IsEnabled = !busy;
        SourceCombo.IsEnabled = !busy && !_loading;
        RiskCombo.IsEnabled = !busy && !_loading;
        SortCombo.IsEnabled = !busy && !_loading;
        ListModeToggle.IsEnabled = !busy;
        CardModeToggle.IsEnabled = !busy;
        AppsList.IsEnabled = !busy;
        AppsCards.IsEnabled = !busy;
        EmptyResetButton.IsEnabled = !busy;
        RemoveButton.IsEnabled = !busy && app.IsRemovable;
        OpenFolderButton.IsEnabled = !busy;
        BusyNote.Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
        BusyText.Text = busy
            ? $"Removing {app.Name}… The official uninstaller may open its own window. Finish any prompt it shows, then wait for the verification result."
            : string.Empty;
    }

    private void OpenFolder_Click(object sender, RoutedEventArgs e)
    {
        var app = _selected;
        if (app is null || string.IsNullOrWhiteSpace(app.InstallLocation)) return;
        try
        {
            if (!Directory.Exists(app.InstallLocation))
            {
                ToastRequested?.Invoke("The recorded install folder no longer exists.", false);
                return;
            }

            Process.Start(new ProcessStartInfo("explorer.exe", "\"" + app.InstallLocation + "\"")
            {
                UseShellExecute = true
            });
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("The install folder could not be opened: " + ex.Message, false);
        }
    }

    private void CopyDetails_Click(object sender, RoutedEventArgs e)
    {
        var app = _selected;
        if (app is null) return;
        var text = string.Join(Environment.NewLine, new[]
        {
            app.Name,
            app.Subtitle,
            "Source: " + app.SourceLabel,
            "Risk: " + app.RiskLabel + " — " + app.RiskDetail,
            "Publisher: " + (string.IsNullOrWhiteSpace(app.Publisher) ? "not recorded" : app.Publisher),
            "Version: " + (string.IsNullOrWhiteSpace(app.Version) ? "not recorded" : app.Version),
            "Size: " + app.SizeText,
            "Installed: " + app.InstalledText,
            "Removal method: " + (app.IsRemovable ? app.RemovalLabel : "not available"),
            "Install location: " + app.LocationText,
            "Identifier: " + app.Id
        });

        try
        {
            Clipboard.SetText(text);
            ToastRequested?.Invoke("Application details copied to the clipboard.", true);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not copy details: " + ex.Message, false);
        }
    }
}
