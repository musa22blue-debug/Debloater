using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// Read-only view of optional Windows features and the protected security
/// components. There are no enable, disable or remove actions on this page.
/// </summary>
public partial class ComponentsPage : UserControl
{
    private ComponentsSnapshot? _snapshot;
    private List<FeatureRow> _features = new();
    private bool _loading;
    private bool _loadedOnce;

    public event Action<string, bool>? ToastRequested;

    public ComponentsPage()
    {
        InitializeComponent();
    }

    public async Task RefreshAsync(bool force = false)
    {
        if (_loading) return;
        if (_snapshot is not null && !force)
        {
            ApplySnapshot(_snapshot);
            return;
        }

        _loading = true;
        RefreshButton.IsEnabled = false;
        UnavailablePanel.Visibility = Visibility.Collapsed;
        LoadingPanel.Visibility = Visibility.Visible;
        FeaturesHost.Visibility = Visibility.Collapsed;
        FeaturesNote.Text = "Querying Windows for installed feature state…";
        FeatureCountStat.Text = "…";
        FeatureCountNote.Text = "Reading from Windows";
        EnabledFeatureStat.Text = "…";
        EnabledFeatureNote.Text = "Reading from Windows";

        try
        {
            var snapshot = await WindowsComponentsService.ScanAsync();
            _snapshot = snapshot;
            _loadedOnce = true;
            ApplySnapshot(snapshot);
        }
        catch (Exception ex)
        {
            _snapshot = null;
            _loadedOnce = true;
            LoadingPanel.Visibility = Visibility.Collapsed;
            FeaturesHost.Visibility = Visibility.Collapsed;
            UnavailablePanel.Visibility = Visibility.Visible;
            UnavailableText.Text = "The query failed: " + ex.Message;
            FeatureCountStat.Text = "n/a";
            FeatureCountNote.Text = "Windows did not return a feature list";
            EnabledFeatureStat.Text = "n/a";
            EnabledFeatureNote.Text = "Not available";
            FeaturesNote.Text = "Optional features are unavailable in this session.";
            ProtectedStat.Text = "n/a";
        }
        finally
        {
            _loading = false;
            RefreshButton.IsEnabled = true;
        }
    }

    public void SetActive(bool active)
    {
        if (!active) return;
        if (!_loadedOnce && !_loading) _ = RefreshAsync();
        else if (_snapshot is not null) ApplySnapshot(_snapshot);
    }

    private void ApplySnapshot(ComponentsSnapshot snapshot)
    {
        ProtectedList.ItemsSource = snapshot.Protected;
        ProtectedStat.Text = snapshot.Protected.Count.ToString("N0");

        _features = snapshot.Features
            .Select(feature => new FeatureRow(feature.Name, feature.State))
            .ToList();

        LoadingPanel.Visibility = Visibility.Collapsed;

        FeatureCountStat.Text = snapshot.FeaturesAvailable ? _features.Count.ToString("N0") : "n/a";
        EnabledFeatureStat.Text = snapshot.FeaturesAvailable
            ? _features.Count(feature => feature.State == "Enabled").ToString("N0")
            : "n/a";

        var stamp = snapshot.ScannedAt.ToString("HH:mm");
        if (snapshot.FeaturesAvailable)
        {
            UnavailablePanel.Visibility = Visibility.Collapsed;
            FeaturesHost.Visibility = Visibility.Visible;
            FeatureCountNote.Text = $"Read at {stamp}";
            EnabledFeatureNote.Text = snapshot.Elevated ? "Read in an elevated session" : "Read in a standard session";
            var disabled = _features.Count(feature => feature.State == "Disabled");
            FeaturesNote.Text = $"{_features.Count:N0} features · {disabled:N0} disabled · read {stamp}";
            ApplyFilter();
            return;
        }

        FeatureCountNote.Text = snapshot.Elevated
            ? "Windows did not return the list"
            : "May require an elevated session";
        EnabledFeatureNote.Text = "Not available";
        FeaturesHost.Visibility = Visibility.Collapsed;
        UnavailablePanel.Visibility = Visibility.Visible;
        UnavailableText.Text = snapshot.FeatureError ?? "Windows did not return an optional-feature list.";
        FeaturesNote.Text = "Optional features are unavailable in this session.";
    }

    private void ApplyFilter()
    {
        if (SearchBox is null || FilterBox is null || FeatureList is null || EmptyTitle is null) return;

        var query = (SearchBox.Text ?? string.Empty).Trim();
        var filter = (FilterBox.SelectedItem as ComboBoxItem)?.Tag as string ?? "all";

        IEnumerable<FeatureRow> rows = _features;
        if (query.Length > 0)
            rows = rows.Where(feature => feature.Name.Contains(query, StringComparison.CurrentCultureIgnoreCase));

        rows = filter switch
        {
            "enabled" => rows.Where(feature => feature.State == "Enabled"),
            "disabled" => rows.Where(feature => feature.State == "Disabled"),
            _ => rows
        };

        var list = rows.ToList();
        FeatureList.ItemsSource = list;

        var empty = list.Count == 0;
        EmptyPanel.Visibility = empty ? Visibility.Visible : Visibility.Collapsed;
        if (empty)
        {
            EmptyTitle.Text = _features.Count == 0 ? "No optional features reported" : "No features match this view";
            EmptyText.Text = _features.Count == 0
                ? "Windows returned an empty feature list for this PC."
                : "Clear the search or choose another state filter to see the full list.";
        }
    }

    private void SearchBox_TextChanged(object sender, TextChangedEventArgs e) => ApplyFilter();

    private void Filter_Changed(object sender, SelectionChangedEventArgs e) => ApplyFilter();

    private async void Refresh_Click(object sender, RoutedEventArgs e) => await RefreshAsync(force: true);

    private void OpenWindowsFeatures_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            CommandRunner.OpenShellTarget("optionalfeatures.exe");
            ToastRequested?.Invoke("Opened Windows Features. Changes there are confirmed by Windows.", true);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not open Windows Features: " + ex.Message, false);
        }
    }

    private sealed class FeatureRow
    {
        public FeatureRow(string name, string state)
        {
            Name = name;
            State = state;
        }

        public string Name { get; }
        public string State { get; }
        public Visibility EnabledVisibility => State == "Enabled" ? Visibility.Visible : Visibility.Collapsed;
        public Visibility DisabledVisibility => State == "Disabled" ? Visibility.Visible : Visibility.Collapsed;
        public Visibility UnknownVisibility => State == "Enabled" || State == "Disabled"
            ? Visibility.Collapsed
            : Visibility.Visible;
    }
}
