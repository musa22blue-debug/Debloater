using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;

namespace NexusDebloater.Services;

/// <summary>One real operation Nexus performed, kept for history and recovery.</summary>
public sealed class ActivityRecord
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public DateTime Timestamp { get; set; } = DateTime.Now;
    public string Action { get; set; } = string.Empty;
    public string Target { get; set; } = string.Empty;
    public string Result { get; set; } = "Completed";
    public string Detail { get; set; } = string.Empty;
    public string Kind { get; set; } = "General";
    public bool Succeeded { get; set; } = true;
    public bool CanUndo { get; set; }
    public string UndoLabel { get; set; } = string.Empty;
    public string UndoPayload { get; set; } = string.Empty;

    public string TimeText => Timestamp.ToString("dd MMM yyyy · HH:mm");
    public string ResultLabel => Succeeded ? "SUCCESS" : "NOT COMPLETED";
}

/// <summary>
/// Local activity history. Stored as JSON next to state.txt, pruned by the
/// configured retention window, and never uploaded. Only completed or attempted
/// operations are recorded; nothing is created for show.
/// </summary>
public static class ActivityLog
{
    private static readonly object Gate = new();
    private static List<ActivityRecord>? _records;
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true
    };

    public static string FilePath => Path.Combine(AppInfo.DataFolder, "activity.json");

    public static event EventHandler? Changed;

    public static IReadOnlyList<ActivityRecord> All()
    {
        lock (Gate)
        {
            EnsureLoaded();
            PruneLocked();
            return _records!.OrderByDescending(record => record.Timestamp).ToList();
        }
    }

    public static ActivityRecord Add(string action, string target, string result, string detail,
        string kind, bool succeeded = true, string? undoLabel = null, string? undoPayload = null)
    {
        var record = new ActivityRecord
        {
            Action = action,
            Target = target,
            Result = result,
            Detail = detail,
            Kind = kind,
            Succeeded = succeeded,
            CanUndo = !string.IsNullOrEmpty(undoPayload),
            UndoLabel = undoLabel ?? string.Empty,
            UndoPayload = undoPayload ?? string.Empty
        };

        lock (Gate)
        {
            EnsureLoaded();
            _records!.Insert(0, record);
            if (_records.Count > 250) _records.RemoveRange(250, _records.Count - 250);
            SaveLocked();
        }

        Changed?.Invoke(null, EventArgs.Empty);
        return record;
    }

    public static void Clear()
    {
        lock (Gate)
        {
            _records = new List<ActivityRecord>();
            SaveLocked();
        }

        Changed?.Invoke(null, EventArgs.Empty);
    }

    public static bool RemoveUndo(string id)
    {
        bool changed;
        lock (Gate)
        {
            EnsureLoaded();
            var record = _records!.FirstOrDefault(item => item.Id == id);
            if (record is null || !record.CanUndo) return false;
            record.CanUndo = false;
            record.UndoLabel = string.Empty;
            record.UndoPayload = string.Empty;
            SaveLocked();
            changed = true;
        }

        if (changed) Changed?.Invoke(null, EventArgs.Empty);
        return changed;
    }

    private static void PruneLocked()
    {
        var days = HistoryRetentionDays();
        if (days <= 0) return;
        var cutoff = DateTime.Now.AddDays(-days);
        var removed = _records!.RemoveAll(record => record.Timestamp < cutoff);
        if (removed > 0) SaveLocked();
    }

    public static int HistoryRetentionDays()
    {
        var raw = AppState.Read("historyDays");
        return int.TryParse(raw, out var days) && days >= 0 ? days : 180;
    }

    private static void EnsureLoaded()
    {
        if (_records is not null) return;
        _records = new List<ActivityRecord>();
        try
        {
            if (!File.Exists(FilePath)) return;
            var json = File.ReadAllText(FilePath);
            _records = JsonSerializer.Deserialize<List<ActivityRecord>>(json, JsonOptions) ?? new List<ActivityRecord>();
        }
        catch
        {
            _records = new List<ActivityRecord>();
        }
    }

    private static void SaveLocked()
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(_records, JsonOptions));
        }
        catch
        {
            // History is helpful, never fatal to the operation that was recorded.
        }
    }
}
