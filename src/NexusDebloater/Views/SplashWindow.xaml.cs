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
    private const int TotalSteps = 3;
    private static readonly CubicEase EaseOut = new() { EasingMode = EasingMode.EaseOut };
    private int _step;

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

        var pulse = new DoubleAnimation(0.3, 0.85, TimeSpan.FromMilliseconds(900))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        };
        LogoGlow.BeginAnimation(OpacityProperty, pulse);
    }

    /// <summary>
    /// Advances the bar to a real step. Three steps: licence, interface, profile.
    /// </summary>
    public void SetStep(int step, string text)
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.Invoke(() => SetStep(step, text));
            return;
        }

        _step = Math.Clamp(step, 0, TotalSteps);

        StatusText.Text = text;
        StatusText.BeginAnimation(OpacityProperty, new DoubleAnimation(0.4, 1, TimeSpan.FromMilliseconds(200))
        {
            EasingFunction = EaseOut
        });

        var track = ProgressTrack.ActualWidth;
        if (track <= 0) track = 444;

        ProgressFill.BeginAnimation(WidthProperty, new DoubleAnimation(track * _step / TotalSteps,
            TimeSpan.FromMilliseconds(420))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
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
