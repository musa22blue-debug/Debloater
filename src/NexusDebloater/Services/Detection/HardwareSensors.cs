using System;
using System.Linq;
using LibreHardwareMonitor.Hardware;

namespace NexusDebloater.Services.Detection;

/// <summary>
/// CPU/GPU temperatures through LibreHardwareMonitor. Driver-level access needs
/// elevation, so every path here is guarded: without it the readings stay null
/// and the UI shows "n/a" instead of inventing a number.
/// </summary>
public sealed class HardwareSensors : IDisposable
{
    private readonly object _gate = new();
    private Computer? _computer;
    private bool _opened;

    public double? CpuTempC { get; private set; }
    public double? GpuTempC { get; private set; }
    public string? UnavailableReason { get; private set; }

    public bool Available => _computer is not null;

    public void Open()
    {
        lock (_gate)
        {
            OpenCore();
        }
    }

    private void OpenCore()
    {
        if (_opened) return;
        _opened = true;

        try
        {
            _computer = new Computer
            {
                IsCpuEnabled = true,
                IsGpuEnabled = true,
                IsMotherboardEnabled = false,
                IsControllerEnabled = false,
                IsMemoryEnabled = false,
                IsNetworkEnabled = false,
                IsStorageEnabled = false
            };
            _computer.Open();
        }
        catch (Exception ex)
        {
            UnavailableReason = ex.Message;
            _computer = null;
        }
    }

    public void Sample()
    {
        lock (_gate)
        {
            SampleCore();
        }
    }

    private void SampleCore()
    {
        // Never let a failed read inherit the previous temperature.
        CpuTempC = null;
        GpuTempC = null;

        if (_computer is null) return;

        try
        {
            double? cpu = null, gpu = null;

            foreach (var hardware in _computer.Hardware)
            {
                hardware.Update();
                foreach (var sub in hardware.SubHardware) sub.Update();

                var temps = hardware.Sensors
                    .Where(s => s.SensorType == SensorType.Temperature && s.Value is > 0 and < 125)
                    .Select(s => (double)s.Value!.Value)
                    .ToList();

                if (temps.Count == 0) continue;

                if (hardware.HardwareType == HardwareType.Cpu) cpu = temps.Max();
                else gpu = temps.Max();
            }

            CpuTempC = cpu;
            GpuTempC = gpu;
        }
        catch (Exception ex)
        {
            UnavailableReason = ex.Message;
        }
    }

    public void Dispose()
    {
        lock (_gate)
        {
            try { _computer?.Close(); } catch { }
            _computer = null;
        }
    }
}
