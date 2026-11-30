using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

namespace NexusDebloater.Services.Detection;

/// <summary>
/// Real CPU / memory / system-drive readings.
/// Every value here is measured. When a reading is unavailable it stays
/// <see cref="double.NaN"/> so the UI can show "n/a" instead of a
/// plausible-looking invented number.
/// </summary>
public sealed class LiveMetrics : IDisposable
{
    [StructLayout(LayoutKind.Sequential)]
    private struct MemoryStatus
    {
        public uint Length;
        public uint MemoryLoad;
        public ulong TotalPhys;
        public ulong AvailPhys;
        public ulong TotalPageFile;
        public ulong AvailPageFile;
        public ulong TotalVirtual;
        public ulong AvailVirtual;
        public ulong AvailExtendedVirtual;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus buffer);

    private PerformanceCounter? _cpu;
    private bool _disposed;

    /// <summary>Total CPU usage, 0-100. NaN when no counter is available.</summary>
    public double CpuLoad { get; private set; } = double.NaN;

    /// <summary>Physical memory in use, 0-100. NaN on failure.</summary>
    public double RamUsedPercent { get; private set; } = double.NaN;

    public ulong RamUsedBytes { get; private set; }
    public ulong RamTotalBytes { get; private set; }

    /// <summary>System drive usage, 0-100. NaN on failure.</summary>
    public double DiskUsedPercent { get; private set; } = double.NaN;

    public long DiskUsedBytes { get; private set; }
    public long DiskTotalBytes { get; private set; }

    public string DiskRoot { get; private set; } = string.Empty;

    /// <summary>Opens the performance counter. Safe to call once; failures leave CPU at NaN.</summary>
    public void Open()
    {
        if (_disposed || !OperatingSystem.IsWindows()) return;

        try
        {
            _cpu = new PerformanceCounter("Processor", "% Processor Time", "_Total", readOnly: true);
            _cpu.NextValue(); // the first sample of this counter is always 0
        }
        catch
        {
            _cpu = null;
        }
    }

    /// <summary>Synchronous sample - safe to call from DispatcherTimer.Tick.</summary>
    public void Sample()
    {
        if (_disposed) return;
        SampleCpu();
        SampleMemory();
        SampleDisk();
    }

    private void SampleCpu()
    {
        if (_cpu is null)
        {
            CpuLoad = double.NaN;
            return;
        }

        try
        {
            CpuLoad = Math.Clamp(_cpu.NextValue(), 0d, 100d);
        }
        catch
        {
            CpuLoad = double.NaN;
        }
    }

    private void SampleMemory()
    {
        // Bytes are cleared with the percentage: an unavailable sample must not
        // leave a plausible-looking size from the previous tick.
        RamUsedBytes = 0;
        RamTotalBytes = 0;
        RamUsedPercent = double.NaN;

        if (!OperatingSystem.IsWindows()) return;

        try
        {
            var status = new MemoryStatus { Length = (uint)Marshal.SizeOf<MemoryStatus>() };
            if (!GlobalMemoryStatusEx(ref status) || status.TotalPhys == 0)
            {
                RamUsedPercent = double.NaN;
                return;
            }

            RamTotalBytes = status.TotalPhys;
            RamUsedBytes = status.TotalPhys - status.AvailPhys;
            // Derive the ring from the same bytes the label shows, so they never disagree.
            RamUsedPercent = RamTotalBytes > 0
                ? Math.Clamp((double)RamUsedBytes / RamTotalBytes * 100d, 0d, 100d)
                : double.NaN;
        }
        catch
        {
            RamUsedPercent = double.NaN;
        }
    }

    private void SampleDisk()
    {
        DiskUsedBytes = 0;
        DiskTotalBytes = 0;
        DiskUsedPercent = double.NaN;

        try
        {
            var root = Path.GetPathRoot(Environment.SystemDirectory);
            if (string.IsNullOrEmpty(root))
            {
                DiskUsedPercent = double.NaN;
                return;
            }

            var drive = new DriveInfo(root);
            if (!drive.IsReady || drive.TotalSize <= 0)
            {
                DiskUsedPercent = double.NaN;
                return;
            }

            DiskRoot = root;
            DiskTotalBytes = drive.TotalSize;
            DiskUsedBytes = drive.TotalSize - drive.AvailableFreeSpace;
            DiskUsedPercent = DiskUsedBytes * 100.0 / drive.TotalSize;
        }
        catch
        {
            DiskUsedPercent = double.NaN;
        }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        try { _cpu?.Dispose(); } catch { }
    }
}
