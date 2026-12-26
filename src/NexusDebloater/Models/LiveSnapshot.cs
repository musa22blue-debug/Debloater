using System;

namespace NexusDebloater.Models;

/// <summary>One measured sample of live system load. NaN means unavailable.</summary>
public sealed record LiveSnapshot(
    double Cpu,
    double Gpu,
    double CpuTempC,
    double GpuTempC,
    double RamPercent,
    ulong RamUsedBytes,
    ulong RamTotalBytes,
    double DiskPercent,
    long DiskUsedBytes,
    long DiskTotalBytes,
    string DiskRoot,
    DateTime At)
{
    public static readonly LiveSnapshot Empty = new(
        double.NaN, double.NaN, double.NaN, double.NaN, double.NaN, 0, 0, double.NaN, 0, 0, string.Empty, DateTime.MinValue);

    public string CpuText => Percent(Cpu);
    public string GpuText => Percent(Gpu);
    public string RamText => Percent(RamPercent);
    public string DiskText => Percent(DiskPercent);

    public string RamBytesText => RamTotalBytes == 0
        ? "n/a"
        : $"{FormatBytes(RamUsedBytes)} of {FormatBytes(RamTotalBytes)}";

    public string DiskBytesText => DiskTotalBytes <= 0
        ? "n/a"
        : $"{FormatBytes(DiskUsedBytes)} used · {FormatBytes(Math.Max(0, DiskTotalBytes - DiskUsedBytes))} free";

    public static string Percent(double value) => double.IsNaN(value) ? "n/a" : $"{value:F0}%";

    public static string FormatBytes(double bytes)
    {
        if (bytes <= 0) return "0 B";
        const double kb = 1024d;
        const double mb = kb * 1024d;
        const double gb = mb * 1024d;
        const double tb = gb * 1024d;
        if (bytes >= tb) return $"{bytes / tb:F2} TB";
        if (bytes >= gb) return $"{bytes / gb:F1} GB";
        if (bytes >= mb) return $"{bytes / mb:F0} MB";
        if (bytes >= kb) return $"{bytes / kb:F1} KB";
        return $"{bytes:F0} B";
    }
}
