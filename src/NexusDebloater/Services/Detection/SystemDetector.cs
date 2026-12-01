using System.Management;
using NexusDebloater.Models;

namespace NexusDebloater.Services.Detection;

/// <summary>
/// Read-only hardware/OS detection via CIM/WMI. Never mutates the system.
/// Each section is isolated: one failing query never aborts the others.
/// The probes are independent, so they run together instead of serialising a
/// slow WMI class behind a slow package scan.
/// </summary>
public static class SystemDetector
{
    public static SystemSpecs Detect()
    {
        var s = new SystemSpecs();

        Parallel.Invoke(
            () => Try(() =>
            {
                using var osSearcher = new ManagementObjectSearcher("SELECT Caption, Version, BuildNumber, OSArchitecture FROM Win32_OperatingSystem");
                using var osResults = osSearcher.Get();
                var os = osResults.Cast<ManagementBaseObject>().FirstOrDefault();
                if (os is not null)
                {
                    s.WindowsEdition = os["Caption"]?.ToString()?.Trim() ?? "Windows";
                    s.WindowsVersion = os["Version"]?.ToString() ?? "";
                    s.BuildNumber = int.TryParse(os["BuildNumber"]?.ToString(), out var b) ? b : 0;
                    var arch = os["OSArchitecture"]?.ToString();
                    s.Architecture = string.IsNullOrWhiteSpace(arch)
                        ? (Environment.Is64BitOperatingSystem ? "64-bit" : "32-bit")
                        : arch!;
                }
            }),
            () => Try(() =>
            {
                using var cpuSearcher = new ManagementObjectSearcher("SELECT Name, NumberOfCores, NumberOfLogicalProcessors FROM Win32_Processor");
                using var cpuResults = cpuSearcher.Get();
                var cpu = cpuResults.Cast<ManagementBaseObject>().FirstOrDefault();
                if (cpu is not null)
                {
                    s.CpuName = cpu["Name"]?.ToString()?.Trim() ?? "Unknown CPU";
                    s.CpuCores = int.TryParse(cpu["NumberOfCores"]?.ToString(), out var c) ? c : 0;
                    s.CpuThreads = int.TryParse(cpu["NumberOfLogicalProcessors"]?.ToString(), out var t) ? t : 0;
                }
            }),
            () => Try(() =>
            {
                // WQL has no ORDER BY - select all adapters, pick the one with the most VRAM in C#.
                using var gpuSearcher = new ManagementObjectSearcher("SELECT Name, AdapterRAM FROM Win32_VideoController");
                using var gpus = gpuSearcher.Get();
                ManagementBaseObject? best = null;
                long bestRam = -1;
                foreach (ManagementBaseObject g in gpus)
                {
                    var name = g["Name"]?.ToString();
                    if (string.IsNullOrWhiteSpace(name)) continue;
                    long ram = long.TryParse(g["AdapterRAM"]?.ToString(), out var r) ? r : 0;
                    if (ram > bestRam)
                    {
                        bestRam = ram;
                        best = g;
                    }
                }

                s.GpuName = best?["Name"]?.ToString()?.Trim() ?? "Unknown GPU";
            }),
            () => Try(() =>
            {
                // One WMI trip covers both memory and domain membership.
                using var systemSearcher = new ManagementObjectSearcher("SELECT TotalPhysicalMemory, PartOfDomain FROM Win32_ComputerSystem");
                using var systemResults = systemSearcher.Get();
                var cs = systemResults.Cast<ManagementBaseObject>().FirstOrDefault();
                if (cs is null) return;

                if (ulong.TryParse(cs["TotalPhysicalMemory"]?.ToString(), out var bytes))
                    s.RamTotalGb = $"{bytes / 1024.0 / 1024.0 / 1024.0:F1} GB";

                var partOfDomain = cs["PartOfDomain"]?.ToString();
                if (partOfDomain is not null)
                    s.IsDomainJoined = string.Equals(partOfDomain, "True", StringComparison.OrdinalIgnoreCase);
            }),
            () => Try(() =>
            {
                using var diskSearcher = new ManagementObjectSearcher("SELECT Size, FreeSpace FROM Win32_LogicalDisk WHERE DriveType=3");
                using var disks = diskSearcher.Get();
                long total = 0, free = 0;
                foreach (ManagementBaseObject d in disks)
                {
                    if (ulong.TryParse(d["Size"]?.ToString(), out var sz)) total += (long)sz;
                    if (ulong.TryParse(d["FreeSpace"]?.ToString(), out var fr)) free += (long)fr;
                }

                if (total > 0)
                    s.StorageSummary = $"{free / 1024.0 / 1024.0 / 1024.0:F0} GB free of {total / 1024.0 / 1024.0 / 1024.0:F0} GB";
            }),
            () => s.InstalledAppCount = SafeCount(() =>
            {
                var count = InstalledAppScanner.ScanInstalledIds().Count;
                // An empty inventory means both probes failed; do not report it as "0 apps".
                return count > 0 ? count : -1;
            }),
            () => s.StartupEntryCount = SafeCount(() =>
            {
                var inventory = StartupInventory.Read();
                // A partial inventory is a lower bound, not a complete count. Keep
                // the score honest instead of presenting it as a full reading.
                return inventory.Complete ? inventory.Entries.Count : -1;
            }),
            () => s.RunningServiceCount = SafeCount(() =>
            {
                using var searcher = new ManagementObjectSearcher("SELECT Name FROM Win32_Service WHERE State='Running'");
                using var results = searcher.Get();
                return results.Cast<ManagementBaseObject>().Count();
            }));

        s.ScannedAt = DateTime.Now;
        s.ScanStatus = s.IsDomainJoined switch
        {
            true => "Scan complete · domain-joined (Group Policy may override changes)",
            false => "Scan complete",
            null => "Scan complete · domain status unavailable"
        };
        return s;
    }

    private static void Try(Action a)
    {
        try
        {
            a();
        }
        catch
        {
            // Leave placeholders; one failed probe must not abort the others.
        }
    }

    private static int SafeCount(Func<int> f)
    {
        try
        {
            return f();
        }
        catch
        {
            return -1;
        }
    }
}
