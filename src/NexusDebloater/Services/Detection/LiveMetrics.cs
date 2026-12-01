using System;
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

    [StructLayout(LayoutKind.Sequential)]
    private struct FileTime
    {
        public uint LowDateTime;
        public uint HighDateTime;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GlobalMemoryStatusEx(ref MemoryStatus buffer);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool GetSystemTimes(out FileTime idle, out FileTime kernel, out FileTime user);

    private ulong _lastIdle;
    private ulong _lastKernel;
    private ulong _lastUser;
    private bool _hasCpuBaseline;
    private DateTime _lastCpuSampleAt;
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

    /// <summary>Takes the CPU-time baseline. Safe to call once; failures leave CPU at NaN.</summary>
    public void Open()
    {
        if (_disposed || !OperatingSystem.IsWindows()) return;
        _hasCpuBaseline = TryReadCpuTimes(out _lastIdle, out _lastKernel, out _lastUser);
        _lastCpuSampleAt = DateTime.UtcNow;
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
        var now = DateTime.UtcNow;

        // A pause longer than a couple of ticks is not a current reading. Drop
        // the baseline so the first frame after resume cannot show an average of
        // the entire hidden interval as today's CPU load.
        if (_lastCpuSampleAt != default && now - _lastCpuSampleAt > TimeSpan.FromSeconds(2.5))
            _hasCpuBaseline = false;
        _lastCpuSampleAt = now;

        if (!OperatingSystem.IsWindows() ||
            !TryReadCpuTimes(out var idle, out var kernel, out var user))
        {
            _hasCpuBaseline = false;
            CpuLoad = double.NaN;
            return;
        }

        if (!_hasCpuBaseline)
        {
            _lastIdle = idle;
            _lastKernel = kernel;
            _lastUser = user;
            _hasCpuBaseline = true;
            CpuLoad = double.NaN;
            return;
        }

        var idleDelta = idle >= _lastIdle ? idle - _lastIdle : 0;
        var totalDelta = kernel >= _lastKernel && user >= _lastUser
            ? (kernel - _lastKernel) + (user - _lastUser)
            : 0;

        _lastIdle = idle;
        _lastKernel = kernel;
        _lastUser = user;

        // kernel time includes idle time, so busy time is total minus idle.
        CpuLoad = totalDelta > 0
            ? Math.Clamp((1d - (double)idleDelta / totalDelta) * 100d, 0d, 100d)
            : double.NaN;
    }

    private static bool TryReadCpuTimes(out ulong idle, out ulong kernel, out ulong user)
    {
        idle = kernel = user = 0;
        try
        {
            if (!GetSystemTimes(out var idleTime, out var kernelTime, out var userTime)) return false;

            idle = ToUInt64(idleTime);
            kernel = ToUInt64(kernelTime);
            user = ToUInt64(userTime);
            return kernel + user > 0;
        }
        catch
        {
            return false;
        }
    }

    private static ulong ToUInt64(FileTime value) =>
        ((ulong)value.HighDateTime << 32) | value.LowDateTime;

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
        _hasCpuBaseline = false;
    }
}
