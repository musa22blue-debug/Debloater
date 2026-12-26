using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// The in-app release log. It is intentionally static: notes ship with the build,
/// so it works offline and cannot drift from the code. The version rail is a
/// compact timeline; the right side is a scannable release card.
/// </summary>
public partial class WhatsNewDialog : Window
{
    private const string NotesText =
        "Nexus 1.0.0 - Daylight\r\n" +
        "\r\n" +
        "NEW\r\n" +
        "- Daylight shell and dashboard: a cream workspace with a custom title bar, grouped sidebar, dotted canvas, bottom status bar and an overview built from measured system data.\r\n" +
        "- Installed applications, done properly: desktop uninstall entries and Store packages are inventoried separately, with risk labels, search, filters, a details pane and official-uninstaller removal with verification.\r\n" +
        "- Cleanup Centre and Restore Centre: scan real temporary-file folders, preview sizes, confirm, and get an honest report. App-data backups, activity history and reversible setting undo live in the Restore Centre.\r\n" +
        "- Search, themes and accents: Ctrl+K searches pages, actions and installed apps. Light, Dark and System themes and five accent presets persist across restarts.\r\n" +
        "\r\n" +
        "IMPROVED\r\n" +
        "- Safety first, always: Nexus never edits the registry, never disables Defender, Firewall, Update, SmartScreen or UAC, and never touches personal folders.\r\n" +
        "- Startup, health, performance and storage: read-only startup inventory, measured CPU, memory and disk load, live charts that can pause, drive usage cards and a read-only folder browser.\r\n" +
        "- Settings that stick: startup page, theme, accent, UI scale, motion, confirmations, history retention and scan preferences save locally and reload at startup.\r\n" +
        "- One consistent component language across buttons, pills, cards, toggles, inputs, empty states and dialogs.\r\n" +
        "\r\n" +
        "FIXED & RETIRED\r\n" +
        "- No invented scores or telemetry: the old heuristic optimisation score and fake connected states are gone. Unavailable readings display n/a.\r\n" +
        "- Dialogs follow the theme: notices, build details, the folder picker, report export, the release log, splash and activation use Daylight surfaces.\r\n" +
        "- Scan results are labelled honestly: cached inventory is shown with its real scan time and replaced by a live scan.\r\n" +
        "- One launcher, leaner windows: Nexus.bat remains the only launcher and the old dark-only chrome is retired.";

    public WhatsNewDialog()
    {
        InitializeComponent();

        HeaderVersion.Text = AppInfo.Display;
        HeroVersion.Text = $"{AppInfo.Display} · {AppInfo.StampValue}";
        BuildVersion.Text = $"Nexus {AppInfo.Display}";
        BuildStamp.Text = $"Update: {AppInfo.StampValue}";
        BuildClock.Text = $"Built {AppInfo.BuildTimeText}";
        FooterBuild.Text = $"{AppInfo.Display} · {AppInfo.BuildKind} · {AppInfo.BuildTimeText}";
        FooterNote.Text = "Notes ship with this build. Nothing here is fetched.";

        Loaded += OnLoaded;
    }

    private void OnLoaded(object sender, RoutedEventArgs e)
    {
        if (!MotionPolicy.Enabled)
        {
            BeginAnimation(OpacityProperty, null);
            Opacity = 1;
            ShellScale.ScaleX = 1;
            ShellScale.ScaleY = 1;
            return;
        }

        BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(160))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
            FillBehavior = FillBehavior.Stop
        });

        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
        ShellScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(0.988, 1, TimeSpan.FromMilliseconds(230)) { EasingFunction = ease });
        ShellScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(0.988, 1, TimeSpan.FromMilliseconds(230)) { EasingFunction = ease });

        Reveal(HeroCard, 40);
        Reveal(NewSection, 100);
        Reveal(ImprovedSection, 150);
        Reveal(FixedSection, 200);
        Reveal(OlderNote, 250);
    }

    private static void Reveal(UIElement element, int delayMs)
    {
        if (element is not FrameworkElement target) return;

        target.Opacity = 0;

        var offset = new TranslateTransform(0, 9);
        target.RenderTransform = offset;

        // Base opacity is 0, so the held end value is what keeps the card visible.
        target.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(180))
        {
            BeginTime = TimeSpan.FromMilliseconds(delayMs),
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        });

        offset.BeginAnimation(TranslateTransform.YProperty,
            new DoubleAnimation(9, 0, TimeSpan.FromMilliseconds(220))
            {
                BeginTime = TimeSpan.FromMilliseconds(delayMs),
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            });
    }

    private void Copy_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Clipboard.SetText(NotesText);
            CopyButton.Content = "Copied";
            var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1.5) };
            timer.Tick += (_, _) =>
            {
                timer.Stop();
                CopyButton.Content = "Copy notes";
            };
            timer.Start();
        }
        catch
        {
            CopyButton.Content = "No clipboard";
        }
    }

    private void BuildInfo_Click(object sender, RoutedEventArgs e)
    {
        BuildInfoDialog.Show(this);
    }

    private void Close_Click(object sender, RoutedEventArgs e) => Close();

    private void Shell_MouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton != MouseButton.Left) return;

        try
        {
            DragMove();
        }
        catch (InvalidOperationException)
        {
        }
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            Close();
            e.Handled = true;
        }

        base.OnKeyDown(e);
    }
}
