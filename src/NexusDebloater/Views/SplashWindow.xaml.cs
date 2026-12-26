using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// Shown while the app boots. Deliberately not a fake progress bar: it is
/// indeterminate, and the status line names the real step in progress.
/// </summary>
public partial class SplashWindow : Window
{
    private const int TotalSteps = 3;
    private static readonly CubicEase EaseOut = new() { EasingMode = EasingMode.EaseOut };
    private static readonly Brush PipFallback = Frozen(Color.FromRgb(0xDD, 0xD7, 0xCA));
    private Brush _pipOff = PipFallback;
    private Brush _pipOn = Frozen(Color.FromRgb(0x47, 0x8C, 0xCB));
    private int _step;

    public SplashWindow()
    {
        InitializeComponent();

        if (TryFindResource("Accent.Brush") is Brush accent) _pipOn = accent;
        if (TryFindResource("Track.Background") is Brush track) _pipOff = track;
        RefreshPips();

        VersionText.Text = AppInfo.Display;
        BuildStampText.Text = AppInfo.UpdateStamp;

        Loaded += OnLoaded;
    }

    /// <summary>
    /// WPF does not round-clip a Border's children, so the aurora and lattice
    /// would otherwise paint into the transparent corner cut-outs. A rounded
    /// geometry on the content grid keeps every layer inside the shell.
    /// </summary>
    private void ContentClip_SizeChanged(object sender, SizeChangedEventArgs e)
    {
        if (ContentClip.ActualWidth <= 0 || ContentClip.ActualHeight <= 0) return;

        ContentClip.Clip = new RectangleGeometry(
            new Rect(0, 0, ContentClip.ActualWidth, ContentClip.ActualHeight), 17, 17);
    }

    private void OnLoaded(object sender, RoutedEventArgs e)
    {
        // Respect the Windows animation setting and the app's reduced-motion path.
        // A window whose animation never runs must never be stuck invisible.
        if (!MotionPolicy.Enabled || !SystemParameters.ClientAreaAnimation)
        {
            BeginAnimation(OpacityProperty, null);
            Opacity = 1;
            ShellScale.ScaleX = 1;
            ShellScale.ScaleY = 1;
            ScanLine.Visibility = Visibility.Collapsed;
            return;
        }

        BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(240))
        {
            EasingFunction = EaseOut,
            FillBehavior = FillBehavior.Stop
        });

        // The card settles in from just under full size while the window fades.
        ShellScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(1, TimeSpan.FromMilliseconds(480)) { EasingFunction = EaseOut });
        ShellScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(1, TimeSpan.FromMilliseconds(480)) { EasingFunction = EaseOut });

        OrbitRotate.BeginAnimation(RotateTransform.AngleProperty,
            new DoubleAnimation(0, 360, TimeSpan.FromSeconds(2.8)) { RepeatBehavior = RepeatBehavior.Forever });
        RingOuterRotate.BeginAnimation(RotateTransform.AngleProperty,
            new DoubleAnimation(360, 0, TimeSpan.FromSeconds(11)) { RepeatBehavior = RepeatBehavior.Forever });

        var glow = new DoubleAnimation(0.35, 0.75, TimeSpan.FromMilliseconds(1150))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        };
        Aurora.BeginAnimation(OpacityProperty, glow);

        var dot = new DoubleAnimation(1, 0.35, TimeSpan.FromMilliseconds(760))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        };
        StatusDot.BeginAnimation(OpacityProperty, dot);

        AnimateScan();
        AnimateRailSpark();
    }

    private void AnimateScan()
    {
        var width = Math.Max(320, ActualWidth);
        var move = new DoubleAnimation(-4, width, TimeSpan.FromSeconds(3.4))
        {
            RepeatBehavior = RepeatBehavior.Forever,
            EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
        };
        ScanLine.BeginAnimation(System.Windows.Controls.Canvas.LeftProperty, null);
        var transform = new TranslateTransform(-4, 0);
        ScanLine.RenderTransform = transform;
        transform.BeginAnimation(TranslateTransform.XProperty, move);

        var fade = new DoubleAnimation(0.0, 0.30, TimeSpan.FromMilliseconds(900))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        };
        ScanLine.BeginAnimation(OpacityProperty, fade);
    }

    /// <summary>A soft highlight sweeps the rail so the boot never looks frozen.</summary>
    private void AnimateRailSpark()
    {
        var transform = new TranslateTransform(-70, 0);
        RailSpark.RenderTransform = transform;
        var width = Math.Max(320, ProgressTrack.ActualWidth > 0 ? ProgressTrack.ActualWidth : Width - 96);
        transform.BeginAnimation(TranslateTransform.XProperty,
            new DoubleAnimation(-70, width + 10, TimeSpan.FromSeconds(2.1))
            {
                RepeatBehavior = RepeatBehavior.Forever,
                EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
            });

        RailSpark.BeginAnimation(OpacityProperty, new DoubleAnimation(0.3, 0.9, TimeSpan.FromMilliseconds(900))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever
        });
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

        if (MotionPolicy.Enabled && SystemParameters.ClientAreaAnimation)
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

        RefreshPips();

        var track = ProgressTrack.ActualWidth;
        if (track <= 0) track = 520;
        var target = track * _step / TotalSteps;

        if (!MotionPolicy.Enabled || !SystemParameters.ClientAreaAnimation)
        {
            ProgressFill.BeginAnimation(WidthProperty, null);
            ProgressFill.Width = target;
            return;
        }

        ProgressFill.BeginAnimation(WidthProperty,
            new DoubleAnimation(ProgressFill.ActualWidth, target, TimeSpan.FromMilliseconds(300))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            });
    }

    private void RefreshPips()
    {
        if (Pip1 is null) return;
        Pip1.Fill = _step >= 1 ? _pipOn : _pipOff;
        Pip2.Fill = _step >= 2 ? _pipOn : _pipOff;
        Pip3.Fill = _step >= 3 ? _pipOn : _pipOff;
    }

    public void FadeOutAndClose()
    {
        if (!MotionPolicy.Enabled || !SystemParameters.ClientAreaAnimation)
        {
            try { Close(); } catch { }
            return;
        }

        var fade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(210))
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
            new DoubleAnimation(0.982, TimeSpan.FromMilliseconds(200)) { EasingFunction = EaseOut });
        ShellScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(0.982, TimeSpan.FromMilliseconds(200)) { EasingFunction = EaseOut });
    }

    private static Brush Frozen(Color color)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        return brush;
    }
}
