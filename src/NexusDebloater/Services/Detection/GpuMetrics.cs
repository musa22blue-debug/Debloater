using System.Diagnostics;

namespace NexusDebloater.Services.Detection;

/// <summary>
/// Real GPU utilisation from the "GPU Engine" performance counter category.
/// Windows exposes one counter instance per engine per process, so the 3D
/// engines are summed. The instance list is refreshed periodically because
/// engines appear and disappear as processes start and exit.
/// Returns NaN when the category is unavailable - the UI shows "n/a".
/// </summary>
public sealed class GpuMetrics : IDisposable
{
    private readonly List<PerformanceCounter> _counters = new();
    private DateTime _nextRefresh = DateTime.MinValue;
    private bool _disposed;

    public double Utilization { get; private set; } = double.NaN;

    public void Sample()
    {
        if (_disposed || !OperatingSystem.IsWindows()) return;

        try
        {
            if (DateTime.UtcNow >= _nextRefresh) Refresh();

            if (_counters.Count == 0)
            {
                Utilization = double.NaN;
                return;
            }

            var total = 0d;
            var measured = 0;
            foreach (var counter in _counters)
            {
                try
                {
                    total += counter.NextValue();
                    measured++;
                }
                catch { }
            }

            // If every counter failed there is no measurement; 0% would be a guess.
            Utilization = measured > 0 ? Math.Clamp(total, 0d, 100d) : double.NaN;
        }
        catch
        {
            Utilization = double.NaN;
        }
    }

    private void Refresh()
    {
        DisposeCounters();
        _nextRefresh = DateTime.UtcNow.AddSeconds(20);

        try
        {
            var category = new PerformanceCounterCategory("GPU Engine");
            foreach (var instance in category.GetInstanceNames())
            {
                if (!instance.Contains("engtype_3D", StringComparison.OrdinalIgnoreCase)) continue;
                try
                {
                    var counter = new PerformanceCounter("GPU Engine", "Utilization Percentage", instance, readOnly: true);
                    counter.NextValue();
                    _counters.Add(counter);
                }
                catch { }
            }
        }
        catch
        {
            // Category absent (old driver / remote session): leave the list empty.
        }
    }

    private void DisposeCounters()
    {
        foreach (var counter in _counters)
        {
            try { counter.Dispose(); } catch { }
        }
        _counters.Clear();
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        DisposeCounters();
    }
}
