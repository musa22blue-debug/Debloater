using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Animation;

namespace NexusDebloater.Views;

/// <summary>
/// Shown while the app boots. Deliberately not a fake progress bar: it is
/// indeterminate, and the status line names the real step in progress.
/// </summary>
public partial class SplashWindow : Window
{
    private static readonly CubicEase EaseOut = new() { EasingMode = EasingMode.EaseOut };

    public SplashWindow()
    {
        InitializeComponent();

        var version = typeof(SplashWindow).Assembly.GetName().Version;
        VersionText.Text = version is null ? string.Empty : $"v{version.Major}.{version.Minor}.{version.Build}";

        Loaded += OnLoaded;
    }

    private void OnLoaded(object sender, RoutedEventArgs e)
    {
        // Base opacity stays 1: a window whose animation never runs must not be stuck invisible.
        BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220))
        {
            EasingFunction = EaseOut,
            FillBehavior = FillBehavior.Stop
        });

        var shift = new DoubleAnimation(-120, 470, TimeSpan.FromMilliseconds(1250))
        {
            RepeatBehavior = RepeatBehavior.Forever,
            EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
        };
        ProgressShift.BeginAnimation(TranslateTransform.XProperty, shift);

        var pulse = new DoubleAnimation(0.3, 0.85, TimeSpan.FromMilliseconds(900))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        };
        LogoGlow.BeginAnimation(OpacityProperty, pulse);
    }

    public void SetStatus(string text)
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.Invoke(() => SetStatus(text));
            return;
        }

        StatusText.Text = text;
        StatusText.BeginAnimation(OpacityProperty, new DoubleAnimation(0.35, 1, TimeSpan.FromMilliseconds(180))
        {
            EasingFunction = EaseOut
        });
    }

    public void FadeOutAndClose()
    {
        var fade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(200))
        {
            EasingFunction = EaseOut,
            FillBehavior = FillBehavior.Stop
        };
        fade.Completed += (_, _) =>
        {
            try { Close(); } catch { }
        };
        BeginAnimation(OpacityProperty, fade);
    }
}
