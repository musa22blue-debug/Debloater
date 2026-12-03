using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;
using NexusDebloater.Models;
using NexusDebloater.Services.Detection;

namespace NexusDebloater.Views;

/// <summary>
/// The process census owns its sampler and refresh loop. It exists only after
/// the page has been visited, and it samples only while visible.
/// </summary>
public partial class ResourcesPage : UserControl
{
    private readonly LiveMetrics _metrics;
    private readonly ResourceSampler _sampler = new();
    private readonly ObservableCollection<ResourceRow> _rows = new();
    private readonly DispatcherTimer _timer;
    private bool _active;
    private bool _loading;
    private bool _released;
    private DateTime _lastLoadedAt;

    public ResourcesPage(LiveMetrics metrics)
    {
        InitializeComponent();
        _metrics = metrics;
        ResourceList.ItemsSource = _rows;

        _timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
        _timer.Tick += (_, _) => _ = LoadAsync();
    }

    public event Action<string, bool>? ToastRequested;

    public void SetActive(bool active)
    {
        if (_released) return;
        if (active == _active) return;
        _active = active;

        if (!active)
        {
            _timer.Stop();
            return;
        }

        _timer.Start();
        _ = LoadDeferredAsync();
    }

    public void Release()
    {
        _released = true;
        _active = false;
        _timer.Stop();
        ResourceList.ItemsSource = null;
        _rows.Clear();
    }

    private async Task LoadDeferredAsync()
    {
        if (!_active || _released) return;
        await Task.Delay(180);
        if (_active && !_released) await LoadAsync();
    }

    private async Task LoadAsync()
    {
        if (_loading || !_active || _released) return;
        _loading = true;
        if (_lastLoadedAt == default)
        {
            ResourceEmpty.Text = "Reading the process table…";
            ResourceEmptyHost.Visibility = Visibility.Visible;
        }

        try
        {
            var snapshot = await Task.Run(_sampler.Sample);
            if (!_active || _released) return;

            _rows.Clear();
            foreach (var row in snapshot.Rows) _rows.Add(row);

            ResourceEmpty.Text = snapshot.Rows.Count == 0 ? "No process data available." : string.Empty;
            ResourceEmptyHost.Visibility = snapshot.Rows.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            ResProcesses.Text = snapshot.ProcessDataAvailable
                ? snapshot.ProcessCount.ToString("N0")
                : "n/a";
            ResSelf.Text = snapshot.SelfMemoryBytes is long selfBytes
                ? $"{selfBytes / 1024d / 1024d:F0} MB"
                : "n/a";

            var total = _metrics.RamTotalBytes;
            var used = _metrics.RamUsedBytes;
            if (total == 0)
            {
                ResMemory.Text = "n/a";
                ResAvailable.Text = "n/a";
            }
            else
            {
                ResMemory.Text = $"{ToGb(used):F1} / {ToGb(total):F1} GB";
                ResAvailable.Text = $"{ToGb(total > used ? total - used : 0):F1} GB";
            }

            _lastLoadedAt = DateTime.Now;
            ResourceUpdated.Text = $"updated {_lastLoadedAt:HH:mm:ss}";
        }
        catch (Exception ex)
        {
            _rows.Clear();
            ResProcesses.Text = "n/a";
            ResSelf.Text = "n/a";
            ResMemory.Text = "n/a";
            ResAvailable.Text = "n/a";
            ResourceEmpty.Text = "Process data unavailable: " + ex.Message;
            ResourceEmptyHost.Visibility = Visibility.Visible;
            ResourceUpdated.Text = "failed";
        }
        finally
        {
            _loading = false;
        }
    }

    private async void RefreshResources_Click(object sender, RoutedEventArgs e) => await LoadAsync();

    private void CopyResources_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            if (_rows.Count == 0)
            {
                ToastRequested?.Invoke("No process rows are available to copy", true);
                return;
            }

            var lines = new List<string> { $"Nexus top processes by memory · {ResourceUpdated.Text}" };
            foreach (var row in _rows)
                lines.Add($"{row.Name}\t{row.Memory}\t{row.Cpu}\t{row.Instances}");

            Clipboard.SetText(string.Join(Environment.NewLine, lines));
            ToastRequested?.Invoke("Top process rows copied to the clipboard", false);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not copy process rows: " + ex.Message, true);
        }
    }

    private static double ToGb(ulong bytes) => bytes / 1024d / 1024d / 1024d;
}
