using System;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// The in-app update log. It is intentionally static: release notes are shipped
/// with the build, not fetched, so the dialog works offline and cannot drift.
/// </summary>
public partial class WhatsNewDialog : Window
{
    public WhatsNewDialog()
    {
        InitializeComponent();

        VersionLine.Text = $"{AppInfo.FullDisplay} · built {AppInfo.BuildTimeText}";
        KickerText.Text = AppInfo.Display + " · OBSIDIAN";
        FooterLine.Text = $"{AppInfo.BuildKind} · {AppInfo.BuildTimeText}";

        Loaded += (_, _) =>
        {
            if (!MotionPolicy.Enabled) return;
            BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(150))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                FillBehavior = FillBehavior.Stop
            });
        };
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
