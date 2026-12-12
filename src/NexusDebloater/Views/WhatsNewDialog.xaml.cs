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
        "Nexus 1.0.0 - Obsidian\r\n" +
        "\r\n" +
        "NEW\r\n" +
        "- One signal colour in the shell: the shell, notices and this release log share one signal colour and one 24-unit stroke set.\r\n" +
        "- A release log built to be scanned: version rail, current-release summary, and New / Improved / Fixed groups.\r\n" +
        "- Notifications with a next step: kicker, drawn icon, copyable detail and a folder action.\r\n" +
        "\r\n" +
        "IMPROVED\r\n" +
        "- Every page has a front door: a lit icon tile and sections that arrive in sequence.\r\n" +
        "- Cards with an edge: a hairline dot field, a soft top accent and a small hover lift.\r\n" +
        "- One launcher: Nexus.bat updates, builds, verifies and starts the app.\r\n" +
        "\r\n" +
        "FIXED\r\n" +
        "- All 43 icon strokes scale with the glyph, so small icons stay sharp.\r\n" +
        "- The toast has a real check or warning icon and a calmer entrance.\r\n" +
        "- Notices have a clear title, message, detail and action order.";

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
