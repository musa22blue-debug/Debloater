using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using NexusDebloater.Services;
using NexusDebloater.Services.Detection;

namespace NexusDebloater.Views;

/// <summary>
/// Read-only startup inventory. Windows Settings and Task Manager are the only
/// places an entry can be switched off, so the page never edits the registry.
/// </summary>
public partial class StartupPage : UserControl
{
    private List<StartupRow> _all = new();
    private bool _loaded;
    private bool _loading;

    public event Action<string, bool>? ToastRequested;

    public StartupPage()
    {
        InitializeComponent();
    }

    public async Task RefreshAsync(bool force = false)
    {
        if (_loading) return;
        if (_loaded && !force)
        {
            ApplyView();
            return;
        }

        _loading = true;
        ErrorPanel.Visibility = Visibility.Collapsed;
        InventoryNote.Text = "Reading startup entries…";

        try
        {
            var result = await Task.Run(StartupInventory.Read);
            _all = result.Entries.Select(entry => new StartupRow(entry)).ToList();
            _loaded = result.Available;

            TotalStat.Text = result.Available ? _all.Count.ToString("N0") : "n/a";
            EnabledStat.Text = result.Available ? _all.Count(row => row.Enabled).ToString("N0") : "n/a";
            DisabledStat.Text = result.Available ? _all.Count(row => !row.Enabled).ToString("N0") : "n/a";
            MissingStat.Text = result.Available ? _all.Count(row => !row.TargetExists).ToString("N0") : "n/a";

            if (!result.Available)
            {
                InventoryNote.Text = "No startup source could be read.";
                ErrorText.Text = "Windows did not let Nexus read any Run key or startup folder from this session.";
                ErrorPanel.Visibility = Visibility.Visible;
                _all = new List<StartupRow>();
                ApplyView();
                return;
            }

            InventoryNote.Text = $"{_all.Count:N0} {(result.Complete ? "entries" : "entries · partial read")} · read {DateTime.Now:HH:mm}";
            ApplyView();
        }
        catch (Exception ex)
        {
            _loaded = false;
            _all = new List<StartupRow>();
            InventoryNote.Text = "Startup inventory could not be read.";
            ErrorText.Text = ex.Message;
            ErrorPanel.Visibility = Visibility.Visible;
            ApplyView();
        }
        finally
        {
            _loading = false;
        }
    }

    public void SetActive(bool active)
    {
        if (!active) return;
        if (!_loaded && !_loading) _ = RefreshAsync();
        else ApplyView();
    }

    private string FilterValue()
    {
        return (FilterBox.SelectedItem as ComboBoxItem)?.Tag as string ?? "all";
    }

    private string SortValue()
    {
        return (SortBox.SelectedItem as ComboBoxItem)?.Tag as string ?? "name";
    }

    private void ApplyView()
    {
        if (List is null || SearchBox is null || FilterBox is null || SortBox is null || EmptyTitle is null) return;
        var query = (SearchBox.Text ?? string.Empty).Trim();
        var filter = FilterValue();
        var sort = SortValue();

        IEnumerable<StartupRow> rows = _all;

        if (query.Length > 0)
        {
            rows = rows.Where(row =>
                row.Name.Contains(query, StringComparison.CurrentCultureIgnoreCase) ||
                row.Location.Contains(query, StringComparison.CurrentCultureIgnoreCase) ||
                row.Command.Contains(query, StringComparison.CurrentCultureIgnoreCase));
        }

        rows = filter switch
        {
            "enabled" => rows.Where(row => row.Enabled),
            "disabled" => rows.Where(row => !row.Enabled),
            "missing" => rows.Where(row => !row.TargetExists),
            _ => rows
        };

        rows = sort switch
        {
            "source" => rows.OrderBy(row => row.Location, StringComparer.CurrentCultureIgnoreCase)
                .ThenBy(row => row.Name, StringComparer.CurrentCultureIgnoreCase),
            "status" => rows.OrderByDescending(row => row.Enabled).ThenBy(row => row.Name, StringComparer.CurrentCultureIgnoreCase),
            _ => rows.OrderBy(row => row.Name, StringComparer.CurrentCultureIgnoreCase)
        };

        var list = rows.ToList();
        List.ItemsSource = list;

        var empty = list.Count == 0;
        EmptyPanel.Visibility = empty ? Visibility.Visible : Visibility.Collapsed;
        if (empty)
        {
            if (_all.Count == 0)
            {
                EmptyTitle.Text = _loaded ? "No startup entries found" : "Startup inventory unavailable";
                EmptyText.Text = _loaded
                    ? "Windows has no per-user or machine startup entries in the sources Nexus can read."
                    : "Use Refresh to try reading the startup sources again.";
            }
            else
            {
                EmptyTitle.Text = "No entries match this view";
                EmptyText.Text = "Clear the search or choose a different filter to see the rest of the inventory.";
            }
        }
    }

    private void SearchBox_TextChanged(object sender, TextChangedEventArgs e) => ApplyView();

    private void Filter_Changed(object sender, SelectionChangedEventArgs e) => ApplyView();

    private async void Refresh_Click(object sender, RoutedEventArgs e) => await RefreshAsync(force: true);

    private void OpenStartupSettings_Click(object sender, RoutedEventArgs e)
    {
        Open("ms-settings:startupapps", "Windows Startup settings");
    }

    private void OpenTaskManager_Click(object sender, RoutedEventArgs e)
    {
        Open("taskmgr.exe", "Task Manager");
    }

    private void Open(string target, string label)
    {
        try
        {
            CommandRunner.OpenShellTarget(target);
            ToastRequested?.Invoke($"Opened {label}. Changes are confirmed by Windows there.", true);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke($"Could not open {label}: {ex.Message}", false);
        }
    }

    /// <summary>Presentation row; all values come from a real StartupEntry.</summary>
    private sealed class StartupRow
    {
        public StartupRow(StartupEntry entry)
        {
            Name = entry.Name;
            Command = entry.Command;
            Location = entry.Location;
            Enabled = entry.Enabled;
            TargetExists = entry.TargetExists;
        }

        public string Name { get; }
        public string Command { get; }
        public string Location { get; }
        public bool Enabled { get; }
        public bool TargetExists { get; }
        public Visibility EnabledVisibility => Enabled && TargetExists ? Visibility.Visible : Visibility.Collapsed;
        public Visibility DisabledVisibility => Enabled ? Visibility.Collapsed : Visibility.Visible;
        public Visibility MissingVisibility => TargetExists ? Visibility.Collapsed : Visibility.Visible;
    }
}
