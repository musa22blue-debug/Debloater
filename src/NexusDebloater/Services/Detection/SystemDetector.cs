using System.Management;
using NexusDebloater.Models;

namespace NexusDebloater.Services.Detection;

/// <summary>
/// Read-only hardware/OS detection via CIM/WMI. Never mutates the system.
/// Each section is isolated: one failing query never aborts the others.
/// </summary>
public static class SystemDetector
{
    public static SystemSpecs Detect()
    {
        var s = new SystemSpecs();

        Try(() => {
            using var os = new ManagementObjectSearcher("SELECT Caption, Version, BuildNumber, OSArchitecture FROM Win32_OperatingSystem")
                .Get().Cast<ManagementBaseObject>().FirstOrDefault();
            if (os is not null) {
                s.WindowsEdition = os["Caption"]?.ToString()?.Trim() ?? "Windows";
                s.WindowsVersion = os["Version"]?.ToString() ?? "";
                s.BuildNumber = int.TryParse(os["BuildNumber"]?.ToString(), out var b) ? b : 0;
                var arch = os["OSArchitecture"]?.ToString();
                s.Architecture = string.IsNullOrWhiteSpace(arch) ? (Environment.Is64BitOperatingSystem ? "64-bit" : "32-bit") : arch!;
            }
        });

        Try(() => {
            using var cpu = new ManagementObjectSearcher("SELECT Name, NumberOfCores, NumberOfLogicalProcessors FROM Win32_Processor")
                .Get().Cast<ManagementBaseObject>().FirstOrDefault();
            if (cpu is not null) {
                s.CpuName = cpu["Name"]?.ToString()?.Trim() ?? "Unknown CPU";
                s.CpuCores = int.TryParse(cpu["NumberOfCores"]?.ToString(), out var c) ? c : 0;
                s.CpuThreads = int.TryParse(cpu["NumberOfLogicalProcessors"]?.ToString(), out var t) ? t : 0;
            }
        });

        // WQL has no ORDER BY - select all adapters, pick the one with the most VRAM in C#.
        Try(() => {
            using var gpus = new ManagementObjectSearcher("SELECT Name, AdapterRAM FROM Win32_VideoController").Get();
            ManagementBaseObject? best = null; long bestRam = -1;
            foreach (ManagementBaseObject g in gpus) {
                var name = g["Name"]?.ToString();
                if (string.IsNullOrWhiteSpace(name)) continue;
                long ram = long.TryParse(g["AdapterRAM"]?.ToString(), out var r) ? r : 0;
                if (ram > bestRam) { bestRam = ram; best = g; }
            }
            s.GpuName = best?["Name"]?.ToString()?.Trim() ?? "Unknown GPU";
        });

        Try(() => {
            using var cs = new ManagementObjectSearcher("SELECT TotalPhysicalMemory FROM Win32_ComputerSystem")
                .Get().Cast<ManagementBaseObject>().FirstOrDefault();
            if (cs is not null && ulong.TryParse(cs["TotalPhysicalMemory"]?.ToString(), out var bytes))
                s.RamTotalGb = $"{bytes / 1024.0 / 1024.0 / 1024.0:F1} GB";
        });

        Try(() => {
            using var disks = new ManagementObjectSearcher("SELECT Size, FreeSpace FROM Win32_LogicalDisk WHERE DriveType=3").Get();
            long total = 0, free = 0;
            foreach (ManagementBaseObject d in disks) {
                if (ulong.TryParse(d["Size"]?.ToString(), out var sz)) total += (long)sz;
                if (ulong.TryParse(d["FreeSpace"]?.ToString(), out var fr)) free += (long)fr;
            }
            if (total > 0) s.StorageSummary = $"{free / 1024.0 / 1024.0 / 1024.0:F0} GB free of {total / 1024.0 / 1024.0 / 1024.0:F0} GB";
        });

        Try(() => {
            using var comp = new ManagementObjectSearcher("SELECT PartOfDomain FROM Win32_ComputerSystem")
                .Get().Cast<ManagementBaseObject>().FirstOrDefault();
            s.IsDomainJoined = comp is not null && string.Equals(comp["PartOfDomain"]?.ToString(), "True", StringComparison.OrdinalIgnoreCase);
        });

        // Counts via the fast Appx+winget scanner (independent of WMI).
        s.InstalledAppCount = SafeCount(() => InstalledAppScanner.ScanInstalledIds().Count);
        s.StartupEntryCount = SafeCount(() => new ManagementObjectSearcher("SELECT Command FROM Win32_StartupCommand").Get().Cast<ManagementBaseObject>().Count());
        s.RunningServiceCount = SafeCount(() => new ManagementObjectSearcher("SELECT Name FROM Win32_Service WHERE State='Running'").Get().Cast<ManagementBaseObject>().Count());

        s.ScannedAt = DateTime.Now;
        s.ScanStatus = s.IsDomainJoined
            ? "Scan complete · domain-joined (Group Policy may override changes)"
            : "Scan complete";
        return s;
    }

    private static void Try(Action a) { try { a(); } catch { /* leave placeholders */ } }
    private static int SafeCount(Func<int> f) { try { return f(); } catch { return -1; } }
}