using System.Diagnostics;
using NexusDebloater.Models;

namespace NexusDebloater.Services.Detection;

public sealed record ResourceSnapshot(
    IReadOnlyList<ResourceRow> Rows,
    int ProcessCount,
    long? SelfMemoryBytes,
    bool ProcessDataAvailable);

/// <summary>
/// Read-only process-table snapshot for the Resources page. Processes are
/// grouped by name so browser tabs appear as one Chrome/Edge row instead of a
/// dozen indistinguishable entries. CPU is the group's share of total CPU since
/// the previous sample; the first sample is labelled as measuring rather than
/// reported as 0%.
/// </summary>
public sealed class ResourceSampler
{
    // Reused between samples. The Resources page serializes sampling, so these
    // dictionaries never become shared scratch state across callers.
    private readonly Dictionary<string, Group> _groups = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<int, TimeSpan> _previousCpu = new();
    private readonly Dictionary<int, TimeSpan> _nextCpu = new();
    private readonly object _sampleGate = new();
    private DateTime _lastSampleAt;

    public ResourceSnapshot Sample()
    {
        // The fields above are reused scratch storage; serialize any caller that
        // arrives while a process-table sample is still running.
        lock (_sampleGate) return SampleCore();
    }

    private ResourceSnapshot SampleCore()
    {
        var now = DateTime.UtcNow;
        var elapsedMs = (now - _lastSampleAt).TotalMilliseconds;
        _groups.Clear();

        // The page stops sampling while hidden. Do not turn the first sample
        // after a gap into a long-window CPU average; clear the previous CPU
        // baselines and let the group readings show as unavailable until a
        // comparable sample exists.
        if (elapsedMs > 5000)
        {
            _previousCpu.Clear();
            _nextCpu.Clear();
        }

        Process[] processes;

        try
        {
            processes = Process.GetProcesses();
        }
        catch
        {
            // Do not carry a CPU baseline across a failed process enumeration: the
            // next successful sample has no comparable previous reading.
            _groups.Clear();
            _previousCpu.Clear();
            _nextCpu.Clear();
            return new ResourceSnapshot(Array.Empty<ResourceRow>(), 0, null, false);
        }

        foreach (var process in processes)
        {
            try
            {
                var name = string.IsNullOrWhiteSpace(process.ProcessName)
                    ? "Unknown"
                    : process.ProcessName;

                if (!_groups.TryGetValue(name, out var group))
                {
                    group = new Group(name);
                    _groups[name] = group;
                }

                group.Memory += process.WorkingSet64;
                group.Count++;

                TimeSpan? cpu = null;
                try { cpu = process.TotalProcessorTime; } catch { }

                if (cpu is { } current && elapsedMs > 250 &&
                    _previousCpu.TryGetValue(process.Id, out var previous))
                {
                    group.CpuMs += Math.Max(0, (current - previous).TotalMilliseconds);
                    group.CpuMeasured = true;
                    _nextCpu[process.Id] = current;
                }
                else
                {
                    // A brand-new or inaccessible process means the group's share
                    // is a lower bound. Mark it with "~" instead of presenting it
                    // as a complete reading.
                    group.CpuComplete = false;
                    if (cpu is { } value) _nextCpu[process.Id] = value;
                }
            }
            catch
            {
                // A protected or exiting process is skipped, never fatal.
            }
            finally
            {
                process.Dispose();
            }
        }

        _previousCpu.Clear();
        foreach (var pair in _nextCpu) _previousCpu[pair.Key] = pair.Value;
        _nextCpu.Clear();
        _lastSampleAt = now;

        var rows = _groups.Values
            .OrderByDescending(group => group.Memory)
            .Take(10)
            .Select(group => new ResourceRow(
                group.Name,
                FormatBytes(group.Memory),
                group.CpuMeasured && elapsedMs > 250
                    ? $"{(group.CpuComplete ? string.Empty : "~")}{Math.Clamp(group.CpuMs / elapsedMs / Environment.ProcessorCount * 100, 0, 100):F0}%"
                    : "—",
                group.Count == 1 ? "1" : group.Count.ToString("N0")))
            .ToList();

        long? selfMemory = null;
        try
        {
            using var self = Process.GetCurrentProcess();
            selfMemory = self.WorkingSet64;
        }
        catch
        {
        }

        return new ResourceSnapshot(rows, processes.Length, selfMemory, true);
    }

    private static string FormatBytes(long bytes)
    {
        const double mb = 1024d * 1024d;
        return bytes >= 1024d * mb
            ? $"{bytes / 1024d / mb:F2} GB"
            : $"{bytes / mb:F0} MB";
    }

    private sealed class Group(string name)
    {
        public string Name { get; } = name;
        public long Memory { get; set; }
        public double CpuMs { get; set; }
        public int Count { get; set; }
        public bool CpuMeasured { get; set; }
        public bool CpuComplete { get; set; } = true;
    }
}
