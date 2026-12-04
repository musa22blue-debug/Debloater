using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;
using NexusDebloater.Services.Planning;

namespace NexusDebloater.Views;

/// <summary>
/// The Debloat preview owns its plan and rows. It is constructed only when the
/// page is first opened; returning to it rebinds the retained plan instead of
/// starting PowerShell and winget again. Backgrounding keeps that row set alive
/// while the timer-facing shimmer stops.
/// </summary>
public partial class DebloatPage : UserControl
{
    private DebloatPlan? _plan;
    private DateTime _loadedAt;
    private bool _loading;
    private bool _active;
    private bool _scheduled;
    private bool _reduceMotion;
    private bool _released;

    public DebloatPage()
    {
        InitializeComponent();
        _reduceMotion = !System.Windows.SystemParameters.ClientAreaAnimation;
        DebloatLoadingCard.SizeChanged += (_, _) =>
        {
            if (_active && DebloatLoadingCard.Visibility == Visibility.Visible) StartShimmer();
        };
    }

    /// <summary>Retained plan used by the report and by instant rebinding.</summary>
    public DebloatPlan? Plan => _plan;

    public bool HasData => _plan is { Error: null };

    /// <summary>Used by report export when the page itself was never opened.</summary>
    public async Task<bool> EnsureLoadedAsync()
    {
        if (HasData) return true;
        if (_loading)
        {
            while (_loading) await Task.Delay(60);
            return HasData;
        }

        await LoadAsync();
        return HasData;
    }

    public event EventHandler? ExportRequested;

    public void SetMotion(bool reduceMotion)
    {
        _reduceMotion = reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation;
        if (_reduceMotion) StopShimmer();
        else if (_active && DebloatLoadingCard.Visibility == Visibility.Visible) StartShimmer();
    }

    public void SetActive(bool active)
    {
        if (_released) return;
        _active = active;

        if (!active)
        {
            StopShimmer();
            return;
        }

        if (_plan is { Error: null }) ApplyFilter();
        else if (_plan is { Error: not null } failed) ShowError(failed.Error);

        if (!HasData && !_loading)
        {
            // An off-screen failure must not leave error/empty content sitting
            // under a 520 ms retry delay. Put the skeleton up immediately.
            if (DebloatLoadingCard.Visibility != Visibility.Visible) SetLoading(true);
            if (!_scheduled) _ = LoadDeferredAsync();
        }
        else if (_loading && DebloatLoadingCard.Visibility == Visibility.Visible) StartShimmer();
    }

    public void Release()
    {
        _released = true;
        _active = false;
        DebloatList.ItemsSource = null;
        StopShimmer();
    }

    public void SetExportBusy(bool busy)
    {
        ExportButton.IsEnabled = !busy;
        ExportButton.Content = busy ? "Preparing…" : "Export report";
        RailExportButton.IsEnabled = !busy;
        RailExportButton.Content = busy ? "Preparing…" : "Export this preview";
    }

    public void FocusFilter()
    {
        DebloatFilter.Focus();
        DebloatFilter.SelectAll();
    }

    private async Task LoadDeferredAsync()
    {
        if (_scheduled) return;
        _scheduled = true;
        await Task.Delay(520);
        _scheduled = false;
        if (!_active || _released || HasData) return;
        await LoadAsync();
    }

    private async Task LoadAsync()
    {
        if (_loading) return;
        _loading = true;
        DebloatSubtitle.Text = "Scanning installed packages...";

        var firstLoad = _plan is null || _plan.Error is not null;
        if (firstLoad) SetLoading(true);

        try
        {
            _plan = await Task.Run(DebloatPlanner.Build);
            if (_released) return;

            if (_plan.Error is not null)
            {
                ShowError(_plan.Error);
                return;
            }

            _loadedAt = DateTime.Now;
            DebloatCatalogue.Text = _plan.CatalogueSize.ToString("N0");
            DebloatMatches.Text = _plan.Matches.Count.ToString("N0");
            DebloatRecommended.Text = _plan.Matches.Count(m => m.SelectedByDefault).ToString("N0");

            ApplyFilter();
        }
        catch (Exception ex)
        {
            _plan = null;
            _loadedAt = default;
            ShowError("Package scan failed: " + ex.Message);
        }
        finally
        {
            _loading = false;
            if (firstLoad) SetLoading(false);
        }
    }

    private void ShowError(string message)
    {
        DebloatSubtitle.Text = message;
        DebloatList.ItemsSource = null;
        DebloatCatalogue.Text = "—";
        DebloatMatches.Text = "—";
        DebloatRecommended.Text = "—";
        DebloatEmpty.Text = message;
        DebloatEmptyHost.Visibility = Visibility.Visible;
    }

    private void SetLoading(bool loading)
    {
        DebloatLoadingCard.Visibility = loading ? Visibility.Visible : Visibility.Collapsed;
        DebloatContent.Visibility = loading ? Visibility.Collapsed : Visibility.Visible;

        if (loading) StartShimmer();
        else
        {
            StopShimmer();
            RevealLoadedContent();
        }
    }

    private void RevealLoadedContent()
    {
        DebloatContent.Opacity = 1;
        DebloatContent.BeginAnimation(OpacityProperty, null);
        if (!MotionPolicy.Enabled) return;

        DebloatContent.BeginAnimation(OpacityProperty,
            new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(260))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                FillBehavior = FillBehavior.Stop
            });
    }

    private void StartShimmer()
    {
        if (!_active || _reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation) return;

        var width = Math.Max(640, DebloatLoadingCard.ActualWidth);
        var bandWidth = DebloatShimmerBand.ActualWidth > 0 ? DebloatShimmerBand.ActualWidth : 260;
        DebloatShimmer.BeginAnimation(TranslateTransform.XProperty,
            new DoubleAnimation(-bandWidth - 40, width + 40, TimeSpan.FromMilliseconds(1900))
            {
                RepeatBehavior = RepeatBehavior.Forever
            });
    }

    private void StopShimmer() => DebloatShimmer.BeginAnimation(TranslateTransform.XProperty, null);

    private async void RefreshDebloat_Click(object sender, RoutedEventArgs e) => await LoadAsync();

    private void Export_Click(object sender, RoutedEventArgs e) => ExportRequested?.Invoke(this, EventArgs.Empty);

    private void DebloatFilter_TextChanged(object sender, TextChangedEventArgs e)
    {
        DebloatFilterHint.Visibility = DebloatFilter.Text.Length == 0 ? Visibility.Visible : Visibility.Collapsed;
        ApplyFilter();
    }

    private void ApplyFilter()
    {
        if (_plan is null) return;

        var query = DebloatFilter.Text.Trim();
        IEnumerable<DebloatCandidate> source = _plan.Matches;

        if (query.Length > 0)
        {
            source = source.Where(m =>
                m.Name.Contains(query, StringComparison.CurrentCultureIgnoreCase) ||
                m.AppId.Contains(query, StringComparison.OrdinalIgnoreCase) ||
                m.Recommendation.Contains(query, StringComparison.CurrentCultureIgnoreCase));
        }

        var shown = source.ToList();
        DebloatList.ItemsSource = shown;

        DebloatEmpty.Text = _plan.Matches.Count == 0
            ? "No installed apps match the catalogue."
            : "No apps match that filter.";
        DebloatEmptyHost.Visibility = shown.Count == 0 ? Visibility.Visible : Visibility.Collapsed;

        var read = ReadStamp(_loadedAt);
        var total = _plan.Matches.Count;
        var matchLabel = total == 1 ? "app matches" : "apps match";
        var selectionLabel = total == 1 ? "match" : "matches";
        DebloatSubtitle.Text = query.Length == 0
            ? $"{total:N0} installed {matchLabel} the bundled catalogue \u00b7 preview only \u00b7 read {read}"
            : $"{shown.Count:N0} of {total:N0} {selectionLabel} shown \u00b7 preview only \u00b7 read {read}";
    }

    private static string ReadStamp(DateTime at) =>
        at == default
            ? "not loaded"
            : at.Date == DateTime.Today ? at.ToString("HH:mm") : at.ToString("MMM d, HH:mm");
}