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
    private static readonly Brush PipOn = Frozen(Color.FromRgb(0xF0, 0x6B, 0x3C));
    private static readonly Brush PipOff = Frozen(Color.FromRgb(0x2E, 0x2A, 0x28));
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
        // Respect the Windows animation setting and the app's reduced-motion path.
        // A window whose animation never runs must never be stuck invisible.
        if (!System.Windows.SystemParameters.ClientAreaAnimation)
        {
            BeginAnimation(OpacityProperty, null);
            Opacity = 1;
            ShellScale.ScaleX = 1;
            ShellScale.ScaleY = 1;
            return;
        }

        BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(220))
        {
            EasingFunction = EaseOut,
            FillBehavior = FillBehavior.Stop
        });

        // The card settles in from just under full size while the window fades.
        ShellScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(1, TimeSpan.FromMilliseconds(430)) { EasingFunction = EaseOut });
        ShellScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(1, TimeSpan.FromMilliseconds(430)) { EasingFunction = EaseOut });

        OrbitRotate.BeginAnimation(RotateTransform.AngleProperty,
            new DoubleAnimation(0, 360, TimeSpan.FromSeconds(2.6)) { RepeatBehavior = RepeatBehavior.Forever });

        var glow = new DoubleAnimation(0.28, 0.7, TimeSpan.FromMilliseconds(1100))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        };
        LogoGlow.BeginAnimation(OpacityProperty, glow);

        var dot = new DoubleAnimation(1, 0.35, TimeSpan.FromMilliseconds(750))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        };
        StatusDot.BeginAnimation(OpacityProperty, dot);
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
        StepCount.Text = $"{_step} / {TotalSteps}";

        if (System.Windows.SystemParameters.ClientAreaAnimation)
        {
            StatusText.BeginAnimation(OpacityProperty, new DoubleAnimation(0.4, 1, TimeSpan.FromMilliseconds(200))
            {
                EasingFunction = EaseOut
            });

            // A short lift makes the status hand-off legible instead of a text swap.
            var shift = new TranslateTransform(0, 5);
            StatusText.RenderTransform = shift;
            shift.BeginAnimation(TranslateTransform.YProperty,
                new DoubleAnimation(0, TimeSpan.FromMilliseconds(210)) { EasingFunction = EaseOut });
        }
        else
        {
            StatusText.BeginAnimation(OpacityProperty, null);
            StatusText.Opacity = 1;
            StatusText.RenderTransform = null;
        }

        Pip1.Fill = _step >= 1 ? PipOn : PipOff;
        Pip2.Fill = _step >= 2 ? PipOn : PipOff;
        Pip3.Fill = _step >= 3 ? PipOn : PipOff;

        var track = ProgressTrack.ActualWidth;
        if (track <= 0) track = 476;
        var target = track * _step / TotalSteps;

        if (!System.Windows.SystemParameters.ClientAreaAnimation)
        {
            ProgressFill.BeginAnimation(WidthProperty, null);
            ProgressFill.Width = target;
            return;
        }

        ProgressFill.BeginAnimation(WidthProperty,
            new DoubleAnimation(ProgressFill.ActualWidth, target, TimeSpan.FromMilliseconds(280))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            });
    }

    public void FadeOutAndClose()
    {
        if (!System.Windows.SystemParameters.ClientAreaAnimation)
        {
            try { Close(); } catch { }
            return;
        }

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

        ShellScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(0.985, TimeSpan.FromMilliseconds(190)) { EasingFunction = EaseOut });
        ShellScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(0.985, TimeSpan.FromMilliseconds(190)) { EasingFunction = EaseOut });
    }

    private static Brush Frozen(Color color)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        return brush;
    }
}
