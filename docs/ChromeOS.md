# Running Nexus on ChromeOS

Nexus is a WPF application. WPF is Windows-only: it depends on `PresentationFramework`,
`User32`/`Dwmapi` and the Windows compositor, none of which exist in ChromeOS, in the
ChromeOS Linux container (Crostini) or in a browser. There is no build flag that changes
this, and claiming otherwise would waste your time.

What does work today, without changing the app:

1. In Nexus, press **Ctrl+E** or click **Report**. Save the `.html` file.
2. On the Chromebook, open that file in Chrome (Files app -> open with Chrome, or
   `file:///home/chronos/user/Downloads/nexus-report.html`).
3. The report is fully self-contained: inline CSS, no fonts or scripts to fetch, so it
   renders offline and survives being emailed or put on a USB stick.

The HTML report carries the same numbers as the dashboard: score, hardware, live load,
temperatures when the sensor driver was available, health counts, every startup entry
(with its enabled state and whether its target still exists) and the debloat plan.
It is a snapshot, not a live view.

## If you want the live app on ChromeOS

That is a port, not a flag. The realistic route:

- **Avalonia UI** — XAML-based, runs on Linux, and the Crostini container can run a
  self-contained Linux build. The sidebars, cards and gauges in this repo translate
  nearly one-to-one; the Windows-only services (PDH counters, registry, Appx) do not.
- Those services would need a platform layer: `sysfs`/`/proc` for CPU, RAM and disk,
  `hwmon` for temperatures, and a package backend for the debloat catalogue.

Nothing in this repository pretends that port exists yet. The report export is the
honest bridge until it does.
