using System;
using System.Windows;
using System.Windows.Controls;

namespace NexusDebloater.Views;

public partial class PlaceholderPage : UserControl
{
    private sealed record CanvasCopy(
        string Row1Title, string Row1Hint, string Row1Glyph,
        string Row2Title, string Row2Hint, string Row2Glyph,
        string Row3Title, string Row3Hint, string Row3Glyph,
        string Action);

    public PlaceholderPage()
    {
        InitializeComponent();
    }

    public event Action<string>? NavigationRequested;

    public void Present(string title, string glyph, string description)
    {
        PageTitle.Text = title;
        PageGlyph.Text = glyph;
        PageWatermark.Text = glyph;
        PageDescription.Text = description;
        CanvasTitle.Text = $"{title} workspace";
        var canvas = CanvasFor(title);
        CanvasRow1Title.Text = canvas.Row1Title;
        CanvasRow1Hint.Text = canvas.Row1Hint;
        CanvasRow1Glyph.Text = canvas.Row1Glyph;
        CanvasRow2Title.Text = canvas.Row2Title;
        CanvasRow2Hint.Text = canvas.Row2Hint;
        CanvasRow2Glyph.Text = canvas.Row2Glyph;
        CanvasRow3Title.Text = canvas.Row3Title;
        CanvasRow3Hint.Text = canvas.Row3Hint;
        CanvasRow3Glyph.Text = canvas.Row3Glyph;
        CanvasActionButton.Content = canvas.Action;

        (PageSubtitle.Text, IntentHeadline.Text) = title switch
        {
            "General" => ("The everyday Windows surface · preview",
                "Windows, without the scavenger hunt."),
            "Services" => ("Plain-language service intelligence · preview",
                "See what is running, and why."),
            "Networking" => ("Latency and bufferbloat · preview",
                "A steadier connection, proven."),
            "Advanced" => ("Higher-leverage controls · preview",
                "Powerful changes, clearly labelled."),
            "App Optimizer" => ("Application management · preview",
                "Every package, with context."),
            "Game Profiles" => ("Game-aware tuning · preview",
                "One profile for every title."),
            "BIOS" => ("Platform readiness · preview",
                "Firmware guidance, no guesswork."),
            "Storage Cleaner" => ("Space analysis · preview",
                "Know what is safe to remove."),
            "PowerShell Engine" => ("Inspectable automation · preview",
                "Automation you can read and verify."),
            "System Restore" => ("Recovery planning · preview",
                "A way back before every change."),
            "Fixes" => ("Targeted repair · preview",
                "Repair the cause, not the symptom."),
            _ => ("A preview of the next Nexus workspace", "A calmer way to change this PC.")
        };
    }

    private static CanvasCopy CanvasFor(string title) => title switch
    {
        "General" => new(
            "Recommended profile", "Balanced · reversible", "\uE9D5",
            "Restore checkpoint", "Required before apply", "\uE777",
            "Before / after evidence", "Awaiting mutation engine", "\uE8C8",
            "Preview profile"),
        "Services" => new(
            "Startup class", "Automatic · delayed", "\uE7E8",
            "Critical services", "Protected from bulk edits", "\uE72E",
            "Service detail", "Publisher, path and state", "\uE8C8",
            "Preview service view"),
        "Networking" => new(
            "Latency target", "20 ms under load", "\uE774",
            "DNS resolver", "Automatic · provider-neutral", "\uE8B7",
            "Bufferbloat check", "Awaiting a live test", "\uE9D2",
            "Preview network plan"),
        "Advanced" => new(
            "Power plan", "Balanced baseline", "\uE950",
            "Telemetry level", "Optional · reversible", "\uE72E",
            "Rollback point", "Created before apply", "\uE777",
            "Preview advanced plan"),
        "App Optimizer" => new(
            "Background policy", "On idle only", "\uE945",
            "Package source", "Appx + WinGet", "\uE8F1",
            "Restore path", "Reinstall from Store", "\uE777",
            "Preview app policy"),
        "Game Profiles" => new(
            "Target title", "Detected from library", "\uE7FC",
            "Frame budget", "16.7 ms guardrail", "\uE9D2",
            "Profile scope", "Per game · reversible", "\uE8C8",
            "Preview game profile"),
        "BIOS" => new(
            "Firmware state", "Read-only inventory", "\uE9D5",
            "Memory profile", "XMP / EXPO check", "\uE9D2",
            "Reboot window", "Required before apply", "\uE777",
            "Preview checklist"),
        "Storage Cleaner" => new(
            "Scan scope", "User temp and caches", "\uE8F1",
            "Reclaim target", "1 GB minimum", "\uE9D2",
            "Review diff", "Before anything is removed", "\uE8C8",
            "Preview cleanup"),
        "PowerShell Engine" => new(
            "Command preview", "Read before run", "\uE756",
            "Dry run", "First pass changes nothing", "\uE72E",
            "Transcript", "Timestamped and local", "\uE8C8",
            "Preview command"),
        "System Restore" => new(
            "Restore point", "Newest verified", "\uE777",
            "Snapshot scope", "System and registry", "\uE8C8",
            "Verification", "Checked after restore", "\uE9D2",
            "Preview recovery"),
        "Fixes" => new(
            "Selected fix", "Symptom mapped to cause", "\uE90F",
            "Dependency check", "Required services first", "\uE72E",
            "Undo path", "Per-fix rollback", "\uE777",
            "Preview repair"),
        _ => new(
            "Recommended profile", "Balanced · reversible", "\uE9D5",
            "Restore checkpoint", "Required before apply", "\uE777",
            "Before / after evidence", "Awaiting mutation engine", "\uE8C8",
            "Preview profile")
    };

    private void OpenPage_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button button && button.Tag is string page)
            NavigationRequested?.Invoke(page);
    }
}
