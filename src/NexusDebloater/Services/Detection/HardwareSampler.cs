using System;
using System.Threading;
using System.Threading.Tasks;

namespace NexusDebloater.Services.Detection;

/// <summary>Immutable snapshot of the readings produced by the driver-backed probes.</summary>
public sealed record HardwareReadings(double CpuTempC, double GpuTempC, double GpuUtilization)
{
    public static readonly HardwareReadings Empty = new(double.NaN, double.NaN, double.NaN);
}

/// <summary>
/// Owns GPU and temperature polling. Driver calls can block for tens of
/// milliseconds, so they run on one background loop and publish an immutable
/// snapshot. The window only reads <see cref="Latest"/> and toggles
/// <see cref="Paused"/>; it never waits on a sensor lock or a counter query.
/// </summary>
public sealed class HardwareSampler : IDisposable
{
    private readonly GpuMetrics _gpu = new();
    private readonly HardwareSensors _sensors = new();
    private readonly CancellationTokenSource _cts = new();
    private readonly object _gate = new();

    private volatile HardwareReadings _latest = HardwareReadings.Empty;
    private volatile bool _paused;
    private int _generation;
    private Task? _loop;

    public HardwareReadings Latest => _latest;

    public bool Paused
    {
        get => _paused;
        set
        {
            lock (_gate)
            {
                if (_paused == value) return;

                _paused = value;
                _generation++;
                if (value) _latest = HardwareReadings.Empty;
            }
        }
    }

    /// <summary>Publishes only if no pause/resume happened while the probe was running.</summary>
    private void Publish(HardwareReadings readings, int generation)
    {
        lock (_gate)
        {
            if (!_paused && generation == _generation)
                _latest = readings;
        }
    }

    public void Start()
    {
        if (_loop is not null) return;
        _loop = Task.Run(RunAsync);
    }

    private async Task RunAsync()
    {
        try
        {
            if (_cts.IsCancellationRequested) return;

            // GPU first: it can populate the chart while the sensor driver opens.
            var generation = Volatile.Read(ref _generation);
            try { _gpu.Sample(); } catch { }
            Publish(new HardwareReadings(double.NaN, double.NaN, _gpu.Utilization), generation);

            try { _sensors.Open(); } catch { }

            while (!_cts.IsCancellationRequested)
            {
                generation = Volatile.Read(ref _generation);
                if (!_paused)
                {
                    try
                    {
                        _sensors.Sample();
                        _gpu.Sample();
                        Publish(new HardwareReadings(
                            _sensors.CpuTempC ?? double.NaN,
                            _sensors.GpuTempC ?? double.NaN,
                            _gpu.Utilization), generation);
                    }
                    catch
                    {
                        // Keep the last real reading; one failed probe is not fatal.
                    }
                }

                try
                {
                    await Task.Delay(1000, _cts.Token).ConfigureAwait(false);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }
        finally
        {
            try { _sensors.Dispose(); } catch { }
            try { _gpu.Dispose(); } catch { }
        }
    }

    public void Dispose()
    {
        try { _cts.Cancel(); } catch { }
    }
}
