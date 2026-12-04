using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Models;
using NexusDebloater.Services;
using NexusDebloater.Services.Detection;

namespace NexusDebloater.Views;

/// <summary>
/// The Startup page owns its inventory and generated rows. It is created only
/// when the page is first opened. A background pause stops the shimmer but keeps
/// the row set mounted so the table never looks empty while its counts remain.
/// </summary>
public partial class StartupPage : UserControl
{
    private IReadOnlyList<StartupEntry> _entries = Array.Empty<StartupEntry>();
    private DateTime _loadedAt;
    private bool _loaded;
    private bool _complete;
    private bool _loading;
    private bool _active;
    private bool _scheduled;
    private bool _reduceMotion;
    private bool _released;

    public StartupPage()
    {
        InitializeComponent();
        _reduceMotion = !System.Windows.SystemParameters.ClientAreaAnimation;
        StartupLoadingCard.SizeChanged += (_, _) =>
        {
            if (_active && StartupLoadingCard.Visibility == Visibility.Visible) StartShimmer();
        };
    }

    /// <summary>Compact startup data retained for the report and for instant rebinding.</summary>
    public IReadOnlyList<StartupEntry> Entries => _entries;

    public bool HasData => _loaded;

    public bool Complete => _complete;

    /// <summary>Used by report export when the page itself was never opened.</summary>
    public async Task<bool> EnsureLoadedAsync()
    {
        if (_loaded) return true;
        if (_loading)
        {
            while (_loading) await Task.Delay(60);
            return _loaded;
        }

        await LoadAsync();
        return _loaded;
    }

    public void SetMotion(bool reduceMotion)
    {
        _reduceMotion = reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation;
        if (_reduceMotion) StopShimmer();
        else if (_active && StartupLoadingCard.Visibility == Visibility.Visible) StartShimmer();
    }

    /// <summary>Called when this page becomes visible or the window resumes/pauses.</summary>
    public void SetActive(bool active)
    {
        if (_released) return;
        _active = active;

        if (!active)
        {
            StopShimmer();
            return;
        }

        if (_loaded)
        {
            ApplySummary();
            BindList();
        }

        if (!_loaded && !_loading)
        {
            // A previous off-screen failure leaves the content card visible but
            // empty. Show the skeleton before scheduling the retry, never a blank table.
            if (StartupLoadingCard.Visibility != Visibility.Visible) SetLoading(true);
            if (!_scheduled) _ = LoadDeferredAsync();
        }
        else if (_loading && StartupLoadingCard.Visibility == Visibility.Visible) StartShimmer();
    }

    public void Release()
    {
        _released = true;
        _active = false;
        StartupList.ItemsSource = null;
        StopShimmer();
    }

    private async Task LoadDeferredAsync()
    {
        if (_scheduled) return;
        _scheduled = true;
        await Task.Delay(360);
        _scheduled = false;
        if (!_active || _released || _loaded) return;
        await LoadAsync();
    }

    private async Task LoadAsync()
    {
        if (_loading) return;
        _loading = true;
        StartupSubtitle.Text = "Reading startup entries...";

        var firstLoad = StartupList.ItemsSource is null;
        if (firstLoad) SetLoading(true);

        try
        {
            var result = await Task.Run(StartupInventory.Read);
            if (_released) return;

            _entries = result.Entries;
            _complete = result.Complete;
            _loaded = result.Available;

            if (!_loaded)
            {
                ApplyFailure("Startup inventory unavailable: no startup source could be read.");
                return;
            }

            _loadedAt = DateTime.Now;
            ApplySummary();

            BindList();
        }
        catch (Exception ex)
        {
            ApplyFailure("Startup inventory unavailable: " + ex.Message);
        }
        finally
        {
            _loading = false;
            if (firstLoad) SetLoading(false);
        }
    }

    private void ApplyFailure(string message)
    {
        _loaded = false;
        _complete = false;
        _entries = Array.Empty<StartupEntry>();
        StartupList.ItemsSource = null;
        StartupSubtitle.Text = message;
        StartupTotalStat.Text = "—";
        StartupEnabledStat.Text = "—";
        StartupDisabledStat.Text = "—";
        StartupBrokenStat.Text = "—";

        if (_active)
        {
            StartupEmpty.Text = "Startup inventory could not be read.";
            StartupEmptyHost.Visibility = Visibility.Visible;
        }
    }

    private void ApplySummary()
    {
        var disabled = _entries.Count(e => !e.Enabled);
        var broken = _entries.Count(e => !e.TargetExists);
        var partial = _complete ? string.Empty : " \u00b7 partial read";
        var total = _entries.Count;
        var enabled = total - disabled;
        var entryLabel = total == 1 ? "entry" : "entries";
        StartupSubtitle.Text = $"{total:N0} {entryLabel} \u00b7 {disabled:N0} disabled \u00b7 {broken:N0} pointing at a missing target{partial} \u00b7 read {ReadStamp(_loadedAt)}";
        StartupTotalStat.Text = total.ToString("N0");
        StartupEnabledStat.Text = enabled.ToString("N0");
        StartupDisabledStat.Text = disabled.ToString("N0");
        StartupBrokenStat.Text = broken.ToString("N0");
    }

    private static string ReadStamp(DateTime at) =>
        at == default
            ? "not loaded"
            : at.Date == DateTime.Today ? at.ToString("HH:mm") : at.ToString("MMM d, HH:mm");

    private void BindList()
    {
        StartupList.ItemsSource = _entries;
        StartupEmpty.Text = _complete
            ? "No startup entries found."
            : "No startup entries were readable.";
        StartupEmptyHost.Visibility = _entries.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
    }

    private void SetLoading(bool loading)
    {
        StartupLoadingCard.Visibility = loading ? Visibility.Visible : Visibility.Collapsed;
        StartupListCard.Visibility = loading ? Visibility.Collapsed : Visibility.Visible;

        if (loading) StartShimmer();
        else
        {
            StopShimmer();
            RevealLoadedContent();
        }
    }

    private void RevealLoadedContent()
    {
        StartupListCard.Opacity = 1;
        StartupListCard.BeginAnimation(OpacityProperty, null);
        if (!MotionPolicy.Enabled) return;

        StartupListCard.BeginAnimation(OpacityProperty,
            new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(260))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                FillBehavior = FillBehavior.Stop
            });
    }

    private void StartShimmer()
    {
        if (!_active || _reduceMotion || !System.Windows.SystemParameters.ClientAreaAnimation) return;

        var width = Math.Max(640, StartupLoadingCard.ActualWidth);
        var bandWidth = StartupShimmerBand.ActualWidth > 0 ? StartupShimmerBand.ActualWidth : 260;
        StartupShimmer.BeginAnimation(TranslateTransform.XProperty,
            new DoubleAnimation(-bandWidth - 40, width + 40, TimeSpan.FromMilliseconds(1900))
            {
                RepeatBehavior = RepeatBehavior.Forever
            });
    }

    private void StopShimmer() => StartupShimmer.BeginAnimation(TranslateTransform.XProperty, null);

    private async void RefreshStartup_Click(object sender, RoutedEventArgs e) => await LoadAsync();
}