using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Text;
using NexusDebloater.Services.Detection;
using NexusDebloater.Services.Planning;

namespace NexusDebloater.Services.Reporting;

public sealed record ReportSnapshot(
    DateTime GeneratedAt,
    string Machine,
    string Windows,
    string Cpu,
    string Gpu,
    string Ram,
    int Score,
    string Grade,
    double? CpuLoad,
    double? GpuLoad,
    double? CpuTemp,
    double? GpuTemp,
    double? RamPercent,
    double? DiskUsedPercent,
    string DiskSummary,
    int RunningServices,
    int InstalledApps,
    int StartupCount,
    IReadOnlyList<StartupEntry> Startup,
    IReadOnlyList<DebloatCandidate> Debloat,
    int CatalogueSize,
    bool StartupScanned,
    bool StartupComplete,
    bool DebloatScanned);

/// <summary>
/// Turns a snapshot into a Markdown file and a self-contained HTML page. The HTML
/// has no external assets by design: it opens from a USB stick or a ChromeOS
/// Files app without a server, which is how this data reaches a platform the
/// WPF app itself cannot run on.
/// </summary>
public static class ReportExporter
{
    public static string ToMarkdown(ReportSnapshot s)
    {
        var sb = new StringBuilder();
        sb.AppendLine("# Nexus Tweaking Utility - system report");
        sb.AppendLine();
        sb.AppendLine($"Generated {s.GeneratedAt:yyyy-MM-dd HH:mm} on `{s.Machine}`.");
        sb.AppendLine();
        sb.AppendLine("## Summary");
        sb.AppendLine();
        sb.AppendLine("| Field | Value |");
        sb.AppendLine("| --- | --- |");
        sb.AppendLine($"| Score | {s.Score} / 1,000 ({s.Grade}) |");
        sb.AppendLine($"| Windows | {Cell(s.Windows)} |");
        sb.AppendLine($"| CPU | {Cell(s.Cpu)} |");
        sb.AppendLine($"| GPU | {Cell(s.Gpu)} |");
        sb.AppendLine($"| Memory | {Cell(s.Ram)} |");
        sb.AppendLine($"| CPU load | {Pct(s.CpuLoad)} |");
        sb.AppendLine($"| GPU load | {Pct(s.GpuLoad)} |");
        sb.AppendLine($"| CPU temp | {Temp(s.CpuTemp)} |");
        sb.AppendLine($"| GPU temp | {Temp(s.GpuTemp)} |");
        sb.AppendLine($"| Memory in use | {Pct(s.RamPercent)} |");
        sb.AppendLine($"| Disk used | {Pct(s.DiskUsedPercent)} |");
        sb.AppendLine($"| Disk detail | {Cell(s.DiskSummary)} |");
        sb.AppendLine($"| Services running | {(s.RunningServices >= 0 ? s.RunningServices.ToString("N0") : "n/a")} |");
        sb.AppendLine($"| Installed apps | {(s.InstalledApps >= 0 ? s.InstalledApps.ToString("N0") : "n/a")} |");
        var startupValue = s.StartupScanned
            ? $"{s.StartupCount:N0}{(s.StartupComplete ? string.Empty : " (partial)")}"
            : "n/a";
        sb.AppendLine($"| Startup entries | {startupValue} |");
        sb.AppendLine();
        sb.AppendLine("## Startup entries");
        sb.AppendLine();
        if (!s.StartupScanned)
        {
            sb.AppendLine("_Startup inventory was not read for this report._");
        }
        else
        {
            if (!s.StartupComplete)
                sb.AppendLine("_Some startup sources could not be read; this inventory is partial._");

            if (s.Startup.Count == 0)
            {
                sb.AppendLine(s.StartupComplete ? "_None found._" : "_No startup entries were readable._");
            }
            else
            {
                sb.AppendLine("| Name | Location | Enabled | Target exists |");
                sb.AppendLine("| --- | --- | --- | --- |");
                foreach (var entry in s.Startup)
                    sb.AppendLine($"| {Cell(entry.Name)} | {Cell(entry.Location)} | {(entry.Enabled ? "yes" : "no")} | {(entry.TargetExists ? "yes" : "**missing**")} |");
            }
        }

        sb.AppendLine();
        sb.AppendLine(s.DebloatScanned
            ? $"## Debloat plan ({s.Debloat.Count} of {s.CatalogueSize:N0} catalogue entries installed)"
            : "## Debloat plan");
        sb.AppendLine();
        if (!s.DebloatScanned)
        {
            sb.AppendLine("_Package scan was not run for this report._");
        }
        else if (s.Debloat.Count == 0)
        {
            sb.AppendLine("_No catalogue entries matched the installed packages._");
        }
        else
        {
            sb.AppendLine("| App | Package | Recommendation |");
            sb.AppendLine("| --- | --- | --- |");
            foreach (var app in s.Debloat)
                sb.AppendLine($"| {Cell(app.Name)} | `{app.AppId}` | {Cell(app.Recommendation)} |");
        }

        sb.AppendLine();
        sb.AppendLine("_This report is read-only. Nothing was changed on the machine._");
        return sb.ToString();
    }

    public static string ToHtml(ReportSnapshot s)
    {
        static string E(string? value) => WebUtility.HtmlEncode(value ?? string.Empty);

        var startupRows = !s.StartupScanned
            ? "<tr><td colspan=\"4\" class=\"muted\">Startup inventory was not read for this report.</td></tr>"
            : s.Startup.Count == 0
                ? $"<tr><td colspan=\"4\" class=\"muted\">{(s.StartupComplete ? "No startup entries found." : "No startup entries were readable.")}</td></tr>"
                : string.Join("\n", s.Startup.Select(e => $"""
                    <tr><td>{E(e.Name)}</td><td class="muted">{E(e.Location)}</td>
                    <td><span class="pill {(e.Enabled ? "ok" : "off")}">{(e.Enabled ? "enabled" : "disabled")}</span></td>
                    <td>{(e.TargetExists ? "<span class=\"muted\">present</span>" : "<span class=\"pill warn\">missing</span>")}</td></tr>
                    """));
        if (s.StartupScanned && !s.StartupComplete && s.Startup.Count > 0)
            startupRows = "<tr><td colspan=\"4\" class=\"muted\">Partial inventory: some startup sources could not be read.</td></tr>\n" + startupRows;

        var debloatRows = !s.DebloatScanned
            ? "<tr><td colspan=\"3\" class=\"muted\">Package scan was not run for this report.</td></tr>"
            : s.Debloat.Count == 0
                ? "<tr><td colspan=\"3\" class=\"muted\">No catalogue entries matched the installed packages.</td></tr>"
                : string.Join("\n", s.Debloat.Select(a => $"""
                    <tr><td>{E(a.Name)}</td><td class="mono muted">{E(a.AppId)}</td>
                    <td><span class="pill {(a.Recommendation.Contains("recommend", StringComparison.OrdinalIgnoreCase) ? "ok" : "off")}">{E(a.Recommendation)}</span></td></tr>
                    """));

        var servicesHealth = s.RunningServices >= 0 ? s.RunningServices.ToString("N0") : "n/a";
        var appsHealth = s.InstalledApps >= 0 ? s.InstalledApps.ToString("N0") : "n/a";
        var startupHealth = s.StartupScanned
            ? $"{s.StartupCount:N0}{(s.StartupComplete ? string.Empty : " (partial)")}"
            : "n/a";
        var debloatHealth = s.DebloatScanned ? $"{s.Debloat.Count} of {s.CatalogueSize:N0}" : "n/a";

        return $$"""
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nexus report - {{E(s.Machine)}}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 48px 24px 72px; background: #0B0C0F; color: #F4F1EA;
         font: 15px/1.6 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; }
  .wrap { max-width: 980px; margin: 0 auto; }
  header { display: flex; align-items: center; gap: 14px; margin-bottom: 28px; }
  .logo { width: 40px; height: 40px; border-radius: 11px; display: grid; place-items: center;
          background: linear-gradient(140deg, #F08A5A, #B84D2C); color: #17110D;
          font-weight: 700; font-size: 18px; }
  h1 { font-size: 24px; margin: 0; letter-spacing: -0.4px; }
  .sub { color: #938E87; font-size: 13px; margin-top: 2px; }
  .card { background: linear-gradient(#17191F, #111217); border: 1px solid #2A2B32;
          border-radius: 14px; padding: 22px; margin-bottom: 18px; }
  .score { display: flex; gap: 32px; align-items: center; flex-wrap: wrap; }
  .score b { font-size: 44px; letter-spacing: -1.5px; }
  .grade { background: #2D2517; color: #E2BD77; border-radius: 7px; padding: 3px 9px;
           font-size: 11px; font-weight: 600; letter-spacing: 1.2px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; }
  .k { color: #938E87; font-size: 11px; text-transform: uppercase; letter-spacing: 1.1px; }
  .v { font-size: 15px; margin-top: 3px; }
  h2 { font-size: 15px; text-transform: uppercase; letter-spacing: 1.3px; color: #938E87;
       margin: 0 0 14px; font-weight: 600; }
  table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
  th { text-align: left; color: #938E87; font-weight: 500; font-size: 11px;
       text-transform: uppercase; letter-spacing: 1px; padding-bottom: 8px; }
  td { padding: 9px 8px 9px 0; border-top: 1px solid #24262D; vertical-align: top; }
  .muted { color: #938E87; }
  .mono { font-family: "Cascadia Mono", ui-monospace, Consolas, monospace; font-size: 12px; }
  .pill { display: inline-block; border-radius: 6px; padding: 2px 8px; font-size: 11px;
          background: #22242B; color: #BDB6AC; }
  .pill.ok { background: #152921; color: #6AC9A4; }
  .pill.warn { background: #2C1F16; color: #F0A06A; }
  .pill.off { background: #201D1C; color: #938E87; }
  footer { color: #8F8A84; font-size: 12px; margin-top: 26px; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="logo">N</div>
    <div>
      <h1>Nexus Tweaking Utility</h1>
      <div class="sub">System report &middot; {{E(s.GeneratedAt.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture))}} &middot; {{E(s.Machine)}}</div>
    </div>
  </header>

  <div class="card score">
    <div>
      <div class="k">System score</div>
      <div><b>{{s.Score}}</b><span class="muted"> / 1,000</span> <span class="grade">{{E(s.Grade)}}</span></div>
    </div>
    <div class="grid" style="flex:1; min-width:260px">
      <div><div class="k">Windows</div><div class="v">{{E(s.Windows)}}</div></div>
      <div><div class="k">Memory</div><div class="v">{{E(s.Ram)}}</div></div>
    </div>
  </div>

  <div class="card">
    <h2>Hardware</h2>
    <div class="grid">
      <div><div class="k">CPU</div><div class="v">{{E(s.Cpu)}}</div></div>
      <div><div class="k">GPU</div><div class="v">{{E(s.Gpu)}}</div></div>
      <div><div class="k">CPU load / temp</div><div class="v">{{Pct(s.CpuLoad)}} &middot; {{Temp(s.CpuTemp)}}</div></div>
      <div><div class="k">GPU load / temp</div><div class="v">{{Pct(s.GpuLoad)}} &middot; {{Temp(s.GpuTemp)}}</div></div>
      <div><div class="k">Memory in use</div><div class="v">{{Pct(s.RamPercent)}}</div></div>
      <div><div class="k">Disk</div><div class="v">{{E(s.DiskSummary)}} &middot; {{Pct(s.DiskUsedPercent)}} used</div></div>
    </div>
  </div>

  <div class="card">
    <h2>Health</h2>
    <div class="grid">
      <div><div class="k">Services running</div><div class="v">{{servicesHealth}}</div></div>
      <div><div class="k">Installed apps</div><div class="v">{{appsHealth}}</div></div>
      <div><div class="k">Startup entries</div><div class="v">{{startupHealth}}</div></div>
      <div><div class="k">Debloat matches</div><div class="v">{{debloatHealth}}</div></div>
    </div>
  </div>

  <div class="card">
    <h2>Startup entries</h2>
    <table>
      <thead><tr><th>Name</th><th>Location</th><th>State</th><th>Target</th></tr></thead>
      <tbody>
        {{startupRows}}
      </tbody>
    </table>
  </div>

  <div class="card">
    <h2>Debloat plan</h2>
    <table>
      <thead><tr><th>App</th><th>Package</th><th>Recommendation</th></tr></thead>
      <tbody>
        {{debloatRows}}
      </tbody>
    </table>
  </div>

  <footer>Generated locally by Nexus Tweaking Utility. Read-only report &mdash; nothing was changed on this machine.</footer>
</div>
</body>
</html>
""";
    }

    private static string Cell(string? value) => string.IsNullOrWhiteSpace(value) ? "-" : value.Replace("|", "\\|");

    private static string Pct(double? value) =>
        value.HasValue ? value.Value.ToString("F0", CultureInfo.InvariantCulture) + "%" : "n/a";

    private static string Temp(double? value) =>
        value.HasValue ? value.Value.ToString("F0", CultureInfo.InvariantCulture) + " C" : "n/a";
}
