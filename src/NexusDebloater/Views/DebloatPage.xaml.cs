using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using NexusDebloater.Services;
using NexusDebloater.Services.Planning;

namespace NexusDebloater.Views;

/// <summary>
/// App-removal planner. It matches the bundled Win11Debloat catalogue against
/// what is actually installed and lets the user build a preview by ticking
/// individual items. It never removes anything: the real workflow lives in
/// Installed Applications, with its own confirmation and verification.
/// </summary>
public partial class DebloatPage : UserControl
{
    private enum PlannerRisk
    {
        Safe,
        Caution,
        Protected
    }

    private DebloatPlan? _plan;
    private DateTime _loadedAt;
    private bool _loading;
    private bool _active;
    private bool _attempted;
    private bool _suppressRiskFilter;
    private readonly HashSet<string> _selected = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, Border> _rowBorders = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, CheckBox> _rowChecks = new(StringComparer.OrdinalIgnoreCase);

    public event Action<string, bool>? ToastRequested;
    public event Action<string>? OpenInstalledRequested;

    public DebloatPage()
    {
        InitializeComponent();

        _suppressRiskFilter = true;
        RiskFilterCombo.ItemsSource = new[] { "All classifications", "Safe", "Caution", "Protected" };
        RiskFilterCombo.SelectedIndex = 0;
        _suppressRiskFilter = false;

        LoadingPanel.Visibility = Visibility.Visible;
        ContentPanel.Visibility = Visibility.Collapsed;
        ErrorPanel.Visibility = Visibility.Collapsed;
        SubtitleText.Text = "Review unnecessary software and manage your installed applications.";
    }

    public void SetActive(bool active)
    {
        _active = active;
        if (!active) return;
        if (!_attempted && !_loading) _ = RefreshAsync(false);
    }

    public async Task RefreshAsync(bool force = false)
    {
        if (_loading) return;
        if (!force && _attempted) return;
        if (_plan is { Error: null } && !force) return;

        _loading = true;
        _attempted = true;
        RefreshButton.IsEnabled = false;
        ErrorPanel.Visibility = Visibility.Collapsed;
        UpdateFilterAvailability(false);

        if (_plan is null || _plan.Error is not null)
        {
            ContentPanel.Visibility = Visibility.Collapsed;
            LoadingPanel.Visibility = Visibility.Visible;
        }
        else
        {
            SubtitleText.Text = "Refreshing the catalogue plan…";
        }

        try
        {
            var plan = await Task.Run(DebloatPlanner.Build);
            if (plan.Error is not null)
            {
                _plan = plan;
                ShowError(plan.Error);
                return;
            }

            _plan = plan;
            _loadedAt = DateTime.Now;

            var validKeys = new HashSet<string>(
                plan.Matches.Where(m => RiskOf(m.Recommendation) != PlannerRisk.Protected).Select(m => m.AppId),
                StringComparer.OrdinalIgnoreCase);
            _selected.RemoveWhere(key => !validKeys.Contains(key));

            UpdateMetrics();
            Render();
            UpdateSelectionUi();
        }
        catch (Exception ex)
        {
            _plan = null;
            ShowError("The catalogue plan failed: " + ex.Message);
        }
        finally
        {
            _loading = false;
            RefreshButton.IsEnabled = true;
            LoadingPanel.Visibility = Visibility.Collapsed;
            UpdateFilterAvailability(true);
            if (_plan is { Error: null }) ContentPanel.Visibility = Visibility.Visible;
        }
    }

    private void ShowError(string message)
    {
        SubtitleText.Text = "Review unnecessary software and manage your installed applications.";
        CatalogueValue.Text = "—";
        MatchesValue.Text = "—";
        BreakdownValue.Text = "—";
        SelectedValue.Text = "0";
        ErrorText.Text = message;
        ErrorPanel.Visibility = Visibility.Visible;
        ContentPanel.Visibility = Visibility.Collapsed;
        LoadingPanel.Visibility = Visibility.Collapsed;
    }

    private static PlannerRisk RiskOf(string? recommendation)
    {
        var value = (recommendation ?? string.Empty).Trim();
        if (value.Equals("safe", StringComparison.OrdinalIgnoreCase)) return PlannerRisk.Safe;
        if (value.Equals("unsafe", StringComparison.OrdinalIgnoreCase)) return PlannerRisk.Protected;
        return PlannerRisk.Caution;
    }

    private static string RiskLabel(PlannerRisk risk) => risk switch
    {
        PlannerRisk.Safe => "SAFE",
        PlannerRisk.Protected => "PROTECTED",
        _ => "CAUTION"
    };

    private static string RiskNote(PlannerRisk risk) => risk switch
    {
        PlannerRisk.Safe => "Well-understood, supported removal with limited impact",
        PlannerRisk.Protected => "Important component or feature — not removable in this planner",
        _ => "May affect optional functionality or related features"
    };

    private static string RiskBrush(PlannerRisk risk) => risk switch
    {
        PlannerRisk.Safe => "Success.Brush",
        PlannerRisk.Protected => "Danger.Brush",
        _ => "Warning.Brush"
    };

    private static string RiskTint(PlannerRisk risk) => risk switch
    {
        PlannerRisk.Safe => "Success.Tint",
        PlannerRisk.Protected => "Danger.Tint",
        _ => "Warning.Tint"
    };

    private static string RiskRim(PlannerRisk risk) => risk switch
    {
        PlannerRisk.Safe => "Success.Rim",
        PlannerRisk.Protected => "Danger.Rim",
        _ => "Warning.TintRim"
    };

    private void UpdateMetrics()
    {
        if (_plan is null || _plan.Error is not null) return;
        var safe = _plan.Matches.Count(m => RiskOf(m.Recommendation) == PlannerRisk.Safe);
        var caution = _plan.Matches.Count(m => RiskOf(m.Recommendation) == PlannerRisk.Caution);
        var guarded = _plan.Matches.Count(m => RiskOf(m.Recommendation) == PlannerRisk.Protected);

        CatalogueValue.Text = _plan.CatalogueSize.ToString("N0");
        MatchesValue.Text = _plan.Matches.Count.ToString("N0");
        BreakdownValue.Text = $"{safe:N0} / {caution:N0} / {guarded:N0}";
        SelectedValue.Text = _selected.Count.ToString("N0");

        var baseLine = "Review unnecessary software and manage your installed applications.";
        SubtitleText.Text = _plan.Matches.Count == 0
            ? baseLine + " No installed apps match the bundled catalogue on this PC."
            : $"{baseLine} {_plan.Matches.Count:N0} installed app{(_plan.Matches.Count == 1 ? string.Empty : "s")} match the bundle; removal happens in Installed Apps.";

        ProvenanceText.Text =
            $"Source: bundled Win11Debloat catalogue ({_plan.CatalogueSize:N0} entries) matched locally on this PC. " +
            $"Plan read at {_loadedAt:HH:mm}. Nothing leaves this PC.";
    }

    // --------------------------------------------------------------------- render --

    private void Render()
    {
        GroupsHost.Children.Clear();
        _rowBorders.Clear();
        _rowChecks.Clear();

        if (_plan is null || _plan.Error is not null) return;

        var query = SearchBox.Text.Trim();
        IEnumerable<DebloatCandidate> source = _plan.Matches;

        if (query.Length > 0)
        {
            source = source.Where(candidate =>
                candidate.Name.Contains(query, StringComparison.CurrentCultureIgnoreCase) ||
                candidate.AppId.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                candidate.Description.Contains(query, StringComparison.CurrentCultureIgnoreCase) ||
                candidate.Recommendation.Contains(query, StringComparison.OrdinalIgnoreCase));
        }

        var riskFilter = RiskFilterCombo.SelectedIndex;
        if (riskFilter == 1) source = source.Where(m => RiskOf(m.Recommendation) == PlannerRisk.Safe);
        else if (riskFilter == 2) source = source.Where(m => RiskOf(m.Recommendation) == PlannerRisk.Caution);
        else if (riskFilter == 3) source = source.Where(m => RiskOf(m.Recommendation) == PlannerRisk.Protected);

        var shown = source.ToList();

        foreach (var risk in new[] { PlannerRisk.Safe, PlannerRisk.Caution, PlannerRisk.Protected })
        {
            var items = shown
                .Where(candidate => RiskOf(candidate.Recommendation) == risk)
                .OrderBy(candidate => candidate.Name, StringComparer.CurrentCultureIgnoreCase)
                .ToList();
            if (items.Count == 0) continue;

            GroupsHost.Children.Add(BuildGroupHeader(risk, items.Count));
            foreach (var candidate in items) GroupsHost.Children.Add(BuildRow(candidate, risk));
        }

        ListCountPill.Text = $"{shown.Count:N0} shown";
        var hasFilter = query.Length > 0 || riskFilter > 0;
        ListNote.Text = hasFilter
            ? $"Showing {shown.Count:N0} of {_plan.Matches.Count:N0} matches. Tick individual items to build a preview."
            : "Tick individual items to build a preview. Nothing is selected for you.";

        EmptyPanel.Visibility = shown.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        if (shown.Count == 0)
        {
            if (_plan.Matches.Count == 0)
            {
                EmptyTitle.Text = "No installed apps match the catalogue";
                EmptyText.Text = "The bundled Win11Debloat list did not match any package or winget id on this PC. " +
                                 "Use Installed Applications to review everything that is installed.";
                EmptyResetButton.Visibility = Visibility.Collapsed;
            }
            else
            {
                EmptyTitle.Text = "No matches for this filter";
                EmptyText.Text = "Try a different search term or risk classification.";
                EmptyResetButton.Visibility = Visibility.Visible;
            }
        }

        ListScroll.ScrollToVerticalOffset(0);
    }

    private Border BuildGroupHeader(PlannerRisk risk, int count)
    {
        var grid = new Grid { Margin = new Thickness(4, 8, 4, 7) };
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var pill = new Border
        {
            CornerRadius = new CornerRadius(999),
            BorderThickness = new Thickness(1),
            Padding = new Thickness(8, 2, 9, 3),
            VerticalAlignment = VerticalAlignment.Center
        };
        pill.SetResourceReference(Border.BackgroundProperty, RiskTint(risk));
        pill.SetResourceReference(Border.BorderBrushProperty, RiskRim(risk));

        var pillText = new TextBlock
        {
            Text = RiskLabel(risk),
            FontSize = 10.5,
            FontWeight = FontWeights.SemiBold
        };
        pillText.SetResourceReference(TextBlock.ForegroundProperty, RiskBrush(risk));
        pill.Child = pillText;
        grid.Children.Add(pill);

        var note = new TextBlock
        {
            Text = RiskNote(risk),
            FontSize = 11.5,
            Margin = new Thickness(8, 0, 8, 0),
            VerticalAlignment = VerticalAlignment.Center,
            TextTrimming = TextTrimming.CharacterEllipsis
        };
        note.SetResourceReference(TextBlock.ForegroundProperty, "Text.Secondary");
        Grid.SetColumn(note, 1);
        grid.Children.Add(note);

        var countText = new TextBlock
        {
            Text = $"{count:N0} match{(count == 1 ? string.Empty : "es")}",
            FontSize = 11,
            VerticalAlignment = VerticalAlignment.Center
        };
        countText.SetResourceReference(TextBlock.ForegroundProperty, "Text.Muted");
        Grid.SetColumn(countText, 2);
        grid.Children.Add(countText);

        return new Border { Child = grid };
    }

    private Border BuildRow(DebloatCandidate candidate, PlannerRisk risk)
    {
        var key = candidate.AppId;
        var isSelected = _selected.Contains(key);

        var row = new Border
        {
            CornerRadius = new CornerRadius(11),
            BorderThickness = new Thickness(1),
            Padding = new Thickness(12, 10, 12, 10),
            Margin = new Thickness(0, 0, 0, 6),
            SnapsToDevicePixels = true
        };
        row.SetResourceReference(Border.BackgroundProperty, isSelected ? "Accent.Tint" : "Surface.Panel");
        row.SetResourceReference(Border.BorderBrushProperty, isSelected ? "Accent.Border" : "Surface.Border");

        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        if (risk == PlannerRisk.Protected)
        {
            var lockTile = new Border
            {
                Width = 24,
                Height = 24,
                CornerRadius = new CornerRadius(7),
                BorderThickness = new Thickness(1),
                VerticalAlignment = VerticalAlignment.Top,
                Margin = new Thickness(0, 1, 10, 0),
                Child = new Path
                {
                    Data = (Geometry)FindResource("Ico.Lock"),
                    Width = 11,
                    Height = 11,
                    Stretch = Stretch.Uniform,
                    StrokeThickness = 1.1,
                    StrokeStartLineCap = PenLineCap.Round,
                    StrokeEndLineCap = PenLineCap.Round,
                    StrokeLineJoin = PenLineJoin.Round,
                    HorizontalAlignment = HorizontalAlignment.Center,
                    VerticalAlignment = VerticalAlignment.Center
                }
            };
            lockTile.SetResourceReference(Border.BackgroundProperty, "Danger.Tint");
            lockTile.SetResourceReference(Border.BorderBrushProperty, "Danger.Rim");
            if (lockTile.Child is Path lockPath) lockPath.SetResourceReference(Shape.StrokeProperty, "Danger.Brush");
            ToolTipService.SetToolTip(lockTile, "Protected: this item cannot be selected in the planner.");
            grid.Children.Add(lockTile);
        }
        else
        {
            var check = new CheckBox
            {
                Style = (Style)FindResource("CandidateCheck"),
                Tag = candidate,
                IsChecked = isSelected,
                VerticalAlignment = VerticalAlignment.Top,
                Margin = new Thickness(0, 1, 11, 0)
            };
            ToolTipService.SetToolTip(check, "Include " + candidate.Name + " in the removal preview");
            AutomationProperties.SetName(check, "Select " + candidate.Name + " for the removal preview");
            check.Checked += (_, _) => ToggleCandidate(candidate, true);
            check.Unchecked += (_, _) => ToggleCandidate(candidate, false);
            _rowChecks[key] = check;
            grid.Children.Add(check);
        }

        var textStack = new StackPanel { Margin = new Thickness(0, 0, 10, 0) };
        var name = new TextBlock
        {
            Text = candidate.Name,
            FontSize = 12.5,
            FontWeight = FontWeights.SemiBold,
            TextWrapping = TextWrapping.Wrap
        };
        name.SetResourceReference(TextBlock.ForegroundProperty, "Text.Primary");
        textStack.Children.Add(name);

        var id = new TextBlock
        {
            Text = candidate.AppId,
            FontFamily = new FontFamily("Cascadia Mono, Consolas"),
            FontSize = 10.5,
            Margin = new Thickness(0, 2, 0, 0),
            TextTrimming = TextTrimming.CharacterEllipsis
        };
        id.SetResourceReference(TextBlock.ForegroundProperty, "Text.Muted");
        textStack.Children.Add(id);

        var description = new TextBlock
        {
            Text = string.IsNullOrWhiteSpace(candidate.Description)
                ? "The bundled catalogue does not include a description for this entry."
                : candidate.Description,
            FontSize = 11.5,
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 17,
            Margin = new Thickness(0, 4, 0, 0)
        };
        description.SetResourceReference(TextBlock.ForegroundProperty, "Text.Secondary");
        textStack.Children.Add(description);

        var why = new TextBlock
        {
            Text = "Listed because the bundled catalogue marks it \"" + candidate.Recommendation + "\"." +
                   (candidate.SelectedByDefault ? " The catalogue suggests it by default; Nexus does not preselect it." : string.Empty),
            FontSize = 10.5,
            TextWrapping = TextWrapping.Wrap,
            Margin = new Thickness(0, 4, 0, 0)
        };
        why.SetResourceReference(TextBlock.ForegroundProperty, "Text.Muted");
        textStack.Children.Add(why);

        Grid.SetColumn(textStack, 1);
        grid.Children.Add(textStack);

        var side = new StackPanel { VerticalAlignment = VerticalAlignment.Top, HorizontalAlignment = HorizontalAlignment.Right };

        var riskPill = new Border
        {
            CornerRadius = new CornerRadius(999),
            BorderThickness = new Thickness(1),
            Padding = new Thickness(8, 2, 9, 3),
            HorizontalAlignment = HorizontalAlignment.Right
        };
        riskPill.SetResourceReference(Border.BackgroundProperty, RiskTint(risk));
        riskPill.SetResourceReference(Border.BorderBrushProperty, RiskRim(risk));
        var riskText = new TextBlock
        {
            Text = RiskLabel(risk),
            FontSize = 10.5,
            FontWeight = FontWeights.SemiBold
        };
        riskText.SetResourceReference(TextBlock.ForegroundProperty, RiskBrush(risk));
        riskPill.Child = riskText;
        side.Children.Add(riskPill);

        if (risk != PlannerRisk.Protected)
        {
            var find = new Button
            {
                Content = "Find in Installed Apps",
                Style = (Style)FindResource("MicroButton"),
                Margin = new Thickness(0, 7, 0, 0),
                HorizontalAlignment = HorizontalAlignment.Right
            };
            ToolTipService.SetToolTip(find, "Open Installed Applications and search for this package id");
            var captured = candidate;
            find.Click += (_, _) => OpenInstalledRequested?.Invoke(captured.AppId);
            side.Children.Add(find);
        }

        Grid.SetColumn(side, 2);
        grid.Children.Add(side);

        row.Child = grid;
        _rowBorders[key] = row;
        return row;
    }

    // ------------------------------------------------------------------ selection --

    private void ToggleCandidate(DebloatCandidate candidate, bool selected)
    {
        if (RiskOf(candidate.Recommendation) == PlannerRisk.Protected) return;

        if (selected) _selected.Add(candidate.AppId);
        else _selected.Remove(candidate.AppId);

        if (_rowBorders.TryGetValue(candidate.AppId, out var row))
        {
            row.SetResourceReference(Border.BackgroundProperty, selected ? "Accent.Tint" : "Surface.Panel");
            row.SetResourceReference(Border.BorderBrushProperty, selected ? "Accent.Border" : "Surface.Border");
        }

        UpdateSelectionUi();
    }

    private void DeselectFromPreview(DebloatCandidate candidate)
    {
        if (_rowChecks.TryGetValue(candidate.AppId, out var check))
        {
            if (check.IsChecked == true) check.IsChecked = false;
            else ToggleCandidate(candidate, false);
        }
        else
        {
            _selected.Remove(candidate.AppId);
            UpdateSelectionUi();
        }
    }

    private void UpdateSelectionUi()
    {
        SelectedValue.Text = _selected.Count.ToString("N0");
        PreviewCountPill.Text = $"{_selected.Count:N0} selected";
        ClearSelectionButton.IsEnabled = _selected.Count > 0;
        ClearSelectionButtonRail.IsEnabled = _selected.Count > 0;

        var selectedCandidates = _plan is { Error: null }
            ? _plan.Matches
                .Where(candidate => _selected.Contains(candidate.AppId))
                .OrderBy(candidate => RiskOf(candidate.Recommendation))
                .ThenBy(candidate => candidate.Name, StringComparer.CurrentCultureIgnoreCase)
                .ToList()
            : new List<DebloatCandidate>();

        PreviewEmpty.Visibility = selectedCandidates.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        PreviewHost.Children.Clear();

        foreach (var candidate in selectedCandidates)
        {
            PreviewHost.Children.Add(BuildPreviewTile(candidate));
        }

        OpenSelectedButton.IsEnabled = _plan is { Error: null };
        OpenSelectedButton.Content = selectedCandidates.Count > 0
            ? "Review in Installed Apps"
            : "Open Installed Apps";
        ToolTipService.SetToolTip(OpenSelectedButton, selectedCandidates.Count > 0
            ? "Open Installed Applications and search for the first selected application's id"
            : "Open Installed Applications");
    }

    private Border BuildPreviewTile(DebloatCandidate candidate)
    {
        var risk = RiskOf(candidate.Recommendation);
        var tile = new Border
        {
            CornerRadius = new CornerRadius(11),
            BorderThickness = new Thickness(1),
            Padding = new Thickness(11, 9, 11, 9),
            Margin = new Thickness(0, 0, 0, 7)
        };
        tile.SetResourceReference(Border.BackgroundProperty, "Surface.Panel");
        tile.SetResourceReference(Border.BorderBrushProperty, "Surface.Border");

        var stack = new StackPanel();

        var top = new Grid();
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        top.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

        var name = new TextBlock
        {
            Text = candidate.Name,
            FontSize = 12,
            FontWeight = FontWeights.SemiBold,
            TextWrapping = TextWrapping.Wrap,
            VerticalAlignment = VerticalAlignment.Center
        };
        name.SetResourceReference(TextBlock.ForegroundProperty, "Text.Primary");
        top.Children.Add(name);

        var pill = new Border
        {
            CornerRadius = new CornerRadius(999),
            BorderThickness = new Thickness(1),
            Padding = new Thickness(7, 1, 8, 2),
            Margin = new Thickness(6, 0, 6, 0),
            VerticalAlignment = VerticalAlignment.Center
        };
        pill.SetResourceReference(Border.BackgroundProperty, RiskTint(risk));
        pill.SetResourceReference(Border.BorderBrushProperty, RiskRim(risk));
        var pillText = new TextBlock { Text = RiskLabel(risk), FontSize = 10, FontWeight = FontWeights.SemiBold };
        pillText.SetResourceReference(TextBlock.ForegroundProperty, RiskBrush(risk));
        pill.Child = pillText;
        Grid.SetColumn(pill, 1);
        top.Children.Add(pill);

        var remove = new Button
        {
            Content = "Remove",
            Style = (Style)FindResource("MicroButton"),
            Padding = new Thickness(7, 2, 7, 2),
            VerticalAlignment = VerticalAlignment.Center
        };
        ToolTipService.SetToolTip(remove, "Remove this item from the preview only");
        var captured = candidate;
        remove.Click += (_, _) => DeselectFromPreview(captured);
        Grid.SetColumn(remove, 2);
        top.Children.Add(remove);

        stack.Children.Add(top);

        var description = new TextBlock
        {
            Text = string.IsNullOrWhiteSpace(candidate.Description)
                ? "Catalogue marks this entry \"" + candidate.Recommendation + "\"."
                : candidate.Description,
            FontSize = 11.5,
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 17,
            Margin = new Thickness(0, 5, 0, 0)
        };
        description.SetResourceReference(TextBlock.ForegroundProperty, "Text.Secondary");
        stack.Children.Add(description);

        var effect = new TextBlock
        {
            Text = "Why listed: catalogue recommendation is \"" + candidate.Recommendation + "\". Removal uses the supported uninstaller in Installed Apps.",
            FontSize = 10.5,
            TextWrapping = TextWrapping.Wrap,
            LineHeight = 15,
            Margin = new Thickness(0, 5, 0, 0)
        };
        effect.SetResourceReference(TextBlock.ForegroundProperty, "Text.Muted");
        stack.Children.Add(effect);

        tile.Child = stack;
        return tile;
    }

    private void ClearSelection_Click(object sender, RoutedEventArgs e)
    {
        if (_selected.Count == 0) return;
        _selected.Clear();
        Render();
        UpdateSelectionUi();
    }

    private void OpenInstalled_Click(object sender, RoutedEventArgs e)
    {
        // The header button always opens the unfiltered inventory. The rail button
        // searches for the first selected application when there is one.
        if (ReferenceEquals(sender, OpenSelectedButton) && _plan is { Error: null })
        {
            var first = _plan.Matches
                .Where(candidate => _selected.Contains(candidate.AppId))
                .OrderBy(candidate => RiskOf(candidate.Recommendation))
                .ThenBy(candidate => candidate.Name, StringComparer.CurrentCultureIgnoreCase)
                .FirstOrDefault();
            OpenInstalledRequested?.Invoke(first?.AppId ?? string.Empty);
            return;
        }

        OpenInstalledRequested?.Invoke(string.Empty);
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e)
    {
        await RefreshAsync(true);
        var ok = _plan is { Error: null };
        ToastRequested?.Invoke(ok ? "Debloat plan refreshed." : "The catalogue plan could not be built.", ok);
    }

    // -------------------------------------------------------------------- filters --

    private void UpdateFilterAvailability(bool enabled)
    {
        SearchBox.IsEnabled = enabled;
        RiskFilterCombo.IsEnabled = enabled;
        ClearSearchButton.IsEnabled = enabled;
        EmptyResetButton.IsEnabled = enabled;
        GroupsHost.IsEnabled = enabled;
    }

    private void SearchBox_TextChanged(object sender, TextChangedEventArgs e)
    {
        if (SearchHint is null || ClearSearchButton is null) return;
        var empty = string.IsNullOrEmpty(SearchBox.Text);
        SearchHint.Visibility = empty ? Visibility.Visible : Visibility.Collapsed;
        ClearSearchButton.Visibility = empty ? Visibility.Collapsed : Visibility.Visible;
        if (_suppressRiskFilter) return;
        if (_plan is { Error: null }) Render();
    }

    private void SearchBox_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape && SearchBox.Text.Length > 0)
        {
            SearchBox.Text = string.Empty;
            e.Handled = true;
        }
    }

    private void ClearSearch_Click(object sender, RoutedEventArgs e)
    {
        SearchBox.Text = string.Empty;
        SearchBox.Focus();
    }

    private void RiskFilter_Changed(object sender, SelectionChangedEventArgs e)
    {
        if (_suppressRiskFilter) return;
        if (_plan is { Error: null }) Render();
    }

    private void ResetFilters_Click(object sender, RoutedEventArgs e)
    {
        _suppressRiskFilter = true;
        SearchBox.Text = string.Empty;
        RiskFilterCombo.SelectedIndex = 0;
        _suppressRiskFilter = false;
        if (SearchHint is not null && ClearSearchButton is not null)
        {
            SearchHint.Visibility = Visibility.Visible;
            ClearSearchButton.Visibility = Visibility.Collapsed;
        }

        if (_plan is { Error: null }) Render();
        SearchBox.Focus();
    }
}
