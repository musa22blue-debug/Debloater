using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

public sealed class ActivityDayGroup
{
    public string Header { get; init; } = string.Empty;
    public string CountText { get; init; } = string.Empty;
    public IReadOnlyList<ActivityRecord> Items { get; init; } = Array.Empty<ActivityRecord>();
}

public partial class ActivityPage : UserControl
{
    private readonly List<ActivityRecord> _all = new();
    private string _kind = "All";
    private string _search = string.Empty;

    public event Action<string, bool>? ToastRequested;

    public ActivityPage()
    {
        InitializeComponent();
        ActivityLog.Changed += OnLogChanged;
        Loaded += (_, _) => Refresh();
        UpdatePlaceholder();
        Refresh();
    }

    public void SetActive(bool active)
    {
        if (active) Refresh();
    }

    public void Refresh()
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.Invoke(new Action(Refresh));
            return;
        }

        _all.Clear();
        _all.AddRange(ActivityLog.All());
        UpdatePlaceholder();

        var kinds = _all.Select(KindOf).Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(kind => kind, StringComparer.CurrentCultureIgnoreCase).ToList();
        if (_kind != "All" && !kinds.Contains(_kind, StringComparer.OrdinalIgnoreCase))
            _kind = "All";

        var days = ActivityLog.HistoryRetentionDays();
        RecordCountValue.Text = _all.Count.ToString("N0");
        RecordCountNote.Text = _all.Count == 0
            ? "Nothing recorded yet"
            : _all.Count(record => record.Timestamp.Date == DateTime.Today) == 1
                ? "1 recorded today"
                : $"{_all.Count(record => record.Timestamp.Date == DateTime.Today):N0} recorded today";

        if (_all.Count > 0)
        {
            var latest = _all[0];
            LatestValue.Text = latest.Timestamp.Date == DateTime.Today
                ? latest.Timestamp.ToString("HH:mm")
                : latest.Timestamp.ToString("dd MMM · HH:mm");
            LatestNote.Text = latest.Timestamp.Date == DateTime.Today
                ? "Today · " + KindOf(latest)
                : latest.Timestamp.ToString("yyyy") + " · " + KindOf(latest);
            LatestValue.ToolTip = latest.TimeText;
        }
        else
        {
            LatestValue.Text = "—";
            LatestNote.Text = "No operations yet";
            LatestValue.ToolTip = null;
        }

        RetentionValue.Text = days <= 0 ? "Kept" : $"{days} days";
        RetentionValue.ToolTip = days <= 0
            ? "History is kept until you clear it in Settings."
            : $"Records older than {days} days are pruned automatically.";

        ClearHistoryButton.IsEnabled = _all.Count > 0;
        RebuildChips(kinds);
        RefreshList();
    }

    private static string KindOf(ActivityRecord record) =>
        string.IsNullOrWhiteSpace(record.Kind) ? "General" : record.Kind.Trim();

    private void RebuildChips(IReadOnlyList<string> kinds)
    {
        FilterChips.Children.Clear();

        var chipDefinitions = new List<(string Label, int Count)>
        {
            ("All", _all.Count)
        };
        foreach (var kind in kinds)
        {
            var label = kind;
            chipDefinitions.Add((label, _all.Count(record => string.Equals(KindOf(record), kind, StringComparison.OrdinalIgnoreCase))));
        }

        foreach (var (label, count) in chipDefinitions)
        {
            var chipLabel = label;
            var chip = new ToggleButton
            {
                Content = $"{label} · {count:N0}",
                IsChecked = string.Equals(label, _kind, StringComparison.OrdinalIgnoreCase),
                Style = (Style)FindResource("ChipToggle"),
                Margin = new Thickness(0, 0, 6, 4),
                ToolTip = label == "All" ? "Show every recorded operation" : $"Show {label} operations only"
            };
            chip.Click += (_, _) =>
            {
                _kind = chipLabel;
                foreach (var child in FilterChips.Children)
                {
                    if (child is ToggleButton other) other.IsChecked = ReferenceEquals(other, chip);
                }
                RefreshList();
            };
            FilterChips.Children.Add(chip);
        }

        FilterHint.Text = _all.Count == 0
            ? "Filters appear when operations are recorded"
            : $"{kinds.Count + 1} filter{(kinds.Count == 0 ? string.Empty : "s")}";
    }

    private void RefreshList()
    {
        IEnumerable<ActivityRecord> query = _all;

        if (!string.Equals(_kind, "All", StringComparison.OrdinalIgnoreCase))
            query = query.Where(record => string.Equals(KindOf(record), _kind, StringComparison.OrdinalIgnoreCase));

        if (_search.Length > 0)
        {
            query = query.Where(record =>
                Contains(record.Action) || Contains(record.Target) || Contains(record.Detail) ||
                Contains(record.Kind) || Contains(record.Result) || Contains(record.TimeText));
        }

        var filtered = query.ToList();
        var groups = filtered
            .GroupBy(record => DayHeader(record.Timestamp))
            .Select(group => new ActivityDayGroup
            {
                Header = group.Key,
                CountText = group.Count() == 1 ? "1 operation" : $"{group.Count()} operations",
                Items = group.ToList()
            })
            .ToList();

        GroupList.ItemsSource = groups;
        var hasResults = filtered.Count > 0;
        GroupList.Visibility = hasResults ? Visibility.Visible : Visibility.Collapsed;
        EmptyPanel.Visibility = hasResults ? Visibility.Collapsed : Visibility.Visible;

        var filteredActive = _search.Length > 0 || !string.Equals(_kind, "All", StringComparison.OrdinalIgnoreCase);
        ResultCountText.Text = filteredActive
            ? $"{filtered.Count:N0} of {_all.Count:N0} record{(_all.Count == 1 ? string.Empty : "s")}"
            : $"{_all.Count:N0} record{(_all.Count == 1 ? string.Empty : "s")}";

        if (!hasResults)
        {
            if (_all.Count == 0)
            {
                EmptyTitle.Text = "No activity yet";
                EmptyText.Text = "Nexus records only operations it actually performs — application removals, " +
                    "cleanup scans and runs, backups and settings changes. Nothing is invented to fill this space.";
                ClearFiltersButton.Visibility = Visibility.Collapsed;
            }
            else
            {
                EmptyTitle.Text = "No matching activity";
                EmptyText.Text = "No recorded operation matches this search and filter. Try a different term or show every operation type.";
                ClearFiltersButton.Visibility = Visibility.Visible;
            }
        }

        bool Contains(string? value) =>
            !string.IsNullOrEmpty(value) && value.Contains(_search, StringComparison.OrdinalIgnoreCase);
    }

    private static string DayHeader(DateTime timestamp)
    {
        var date = timestamp.Date;
        var today = DateTime.Today;
        if (date == today) return "Today";
        if (date == today.AddDays(-1)) return "Yesterday";
        if (date.Year == today.Year) return date.ToString("dddd, dd MMMM");
        return date.ToString("dddd, dd MMMM yyyy");
    }

    private void UpdatePlaceholder()
    {
        if (SearchPlaceholder is null) return;
        SearchPlaceholder.Visibility = string.IsNullOrEmpty(SearchBox.Text)
            ? Visibility.Visible
            : Visibility.Collapsed;
    }

    private void SearchBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        _search = SearchBox.Text.Trim();
        UpdatePlaceholder();
        if (IsLoaded) RefreshList();
    }

    private void ClearFilters_Click(object sender, RoutedEventArgs e)
    {
        _kind = "All";
        SearchBox.Text = string.Empty;
        _search = string.Empty;
        RebuildChips(_all.Select(KindOf).Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(kind => kind, StringComparer.CurrentCultureIgnoreCase).ToList());
        RefreshList();
    }

    private void Refresh_Click(object sender, RoutedEventArgs e)
    {
        Refresh();
        ToastRequested?.Invoke("Activity history refreshed.", true);
    }

    private void ClearHistory_Click(object sender, RoutedEventArgs e)
    {
        if (_all.Count == 0) return;

        var countText = _all.Count == 1 ? "1 recorded operation" : $"{_all.Count:N0} recorded operations";
        var confirmed = ConfirmDialog.Ask(
            Window.GetWindow(this),
            "CLEAR ACTIVITY HISTORY",
            "Clear all activity history?",
            $"This permanently removes {countText} from this PC. Your settings, backups, scan cache and installed apps are not changed.",
            "Clear history",
            warning: "Activity history cannot be undone after it is cleared.",
            detail: $"History file: {ActivityLog.FilePath}\nRetention: {(ActivityLog.HistoryRetentionDays() <= 0 ? "kept until cleared" : ActivityLog.HistoryRetentionDays() + " days")}",
            danger: true);

        if (!confirmed) return;

        try
        {
            ActivityLog.Clear();
            Refresh();
            ToastRequested?.Invoke("Activity history cleared.", true);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not clear activity history: " + ex.Message, false);
        }
    }

    private void OnLogChanged(object? sender, EventArgs e)
    {
        if (!IsLoaded) return;
        if (Dispatcher.CheckAccess()) Refresh();
        else Dispatcher.BeginInvoke(new Action(Refresh));
    }
}
