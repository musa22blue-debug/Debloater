using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using NexusDebloater.Services;

namespace NexusDebloater.Controls;

/// <summary>
/// Slow, low-frequency colour drift behind the shell. Three cached radial blobs
/// are moved on the render thread's cheapest path (transform animations only),
/// so the ambience never re-rasterises the window and stops entirely with motion
/// switched off.
/// </summary>
public sealed class AuroraField : Canvas
{
    public static readonly DependencyProperty AnimateProperty = DependencyProperty.Register(
        nameof(Animate), typeof(bool), typeof(AuroraField),
        new PropertyMetadata(true, (d, _) => ((AuroraField)d).Sync()));

    public static readonly DependencyProperty IntensityProperty = DependencyProperty.Register(
        nameof(Intensity), typeof(double), typeof(AuroraField),
        new PropertyMetadata(1.0, (d, _) => ((AuroraField)d).Rebuild()));

    public static readonly DependencyProperty TintAProperty = DependencyProperty.Register(
        nameof(TintA), typeof(Brush), typeof(AuroraField),
        new PropertyMetadata(null, (d, _) => ((AuroraField)d).Rebuild()));

    public static readonly DependencyProperty TintBProperty = DependencyProperty.Register(
        nameof(TintB), typeof(Brush), typeof(AuroraField),
        new PropertyMetadata(null, (d, _) => ((AuroraField)d).Rebuild()));

    public static readonly DependencyProperty TintCProperty = DependencyProperty.Register(
        nameof(TintC), typeof(Brush), typeof(AuroraField),
        new PropertyMetadata(null, (d, _) => ((AuroraField)d).Rebuild()));

    private readonly Ellipse[] _blobs = new Ellipse[3];
    private bool _built;

    public bool Animate
    {
        get => (bool)GetValue(AnimateProperty);
        set => SetValue(AnimateProperty, value);
    }

    public double Intensity
    {
        get => (double)GetValue(IntensityProperty);
        set => SetValue(IntensityProperty, value);
    }

    public Brush? TintA
    {
        get => (Brush?)GetValue(TintAProperty);
        set => SetValue(TintAProperty, value);
    }

    public Brush? TintB
    {
        get => (Brush?)GetValue(TintBProperty);
        set => SetValue(TintBProperty, value);
    }

    public Brush? TintC
    {
        get => (Brush?)GetValue(TintCProperty);
        set => SetValue(TintCProperty, value);
    }

    public AuroraField()
    {
        IsHitTestVisible = false;
        ClipToBounds = true;
        Loaded += (_, _) =>
        {
            Build();
            Layout();
            MotionPolicy.Changed -= OnMotionPolicyChanged;
            MotionPolicy.Changed += OnMotionPolicyChanged;
            Sync();
        };
        SizeChanged += (_, _) => Layout();
        Unloaded += (_, _) =>
        {
            MotionPolicy.Changed -= OnMotionPolicyChanged;
            StopAll();
        };
    }

    private void OnMotionPolicyChanged(object? sender, EventArgs e) => Sync();

    private void Build()
    {
        if (_built) return;
        _built = true;

        for (var i = 0; i < _blobs.Length; i++)
        {
            var blob = new Ellipse
            {
                IsHitTestVisible = false,
                RenderTransform = new TranslateTransform(),
                CacheMode = new BitmapCache(0.32)
            };
            _blobs[i] = blob;
            Children.Add(blob);
        }

        Rebuild();
    }

    private void Rebuild()
    {
        if (!_built) return;

        var tints = new[] { TintA, TintB, TintC };
        var fallback = new[]
        {
            Color.FromRgb(0xF0, 0x54, 0x45),
            Color.FromRgb(0xE8, 0xC2, 0x7D),
            Color.FromRgb(0x78, 0xBE, 0xE6)
        };

        var strength = Math.Clamp(Intensity, 0, 2);
        for (var i = 0; i < _blobs.Length; i++)
        {
            var color = tints[i] is SolidColorBrush solid ? solid.Color : fallback[i];
            _blobs[i].Fill = Blob(color, 0.30 * strength);
            _blobs[i].Opacity = 0.85;
        }
    }

    private void Layout()
    {
        if (!_built) return;

        var w = ActualWidth;
        var h = ActualHeight;
        if (w < 20 || h < 20) return;

        Place(_blobs[0], w * 0.12, h * 0.10, Math.Max(w, h) * 1.05);
        Place(_blobs[1], w * 0.86, h * 0.24, Math.Max(w, h) * 0.82);
        Place(_blobs[2], w * 0.52, h * 1.02, Math.Max(w, h) * 0.95);
    }

    private static void Place(Ellipse blob, double cx, double cy, double size)
    {
        blob.Width = size;
        blob.Height = size;
        SetLeft(blob, cx - size / 2);
        SetTop(blob, cy - size / 2);
    }

    private void Sync()
    {
        if (!_built) return;
        if (!Animate || !MotionPolicy.Enabled)
        {
            StopAll();
            return;
        }

        Drift(_blobs[0], 34, new Point(-40, 26), new Point(52, -18), new Point(-18, -38));
        Drift(_blobs[1], 43, new Point(36, -24), new Point(-42, 30), new Point(18, 34));
        Drift(_blobs[2], 52, new Point(26, 22), new Point(-30, -18), new Point(14, -28));
    }

    private void StopAll()
    {
        foreach (var blob in _blobs)
        {
            if (blob?.RenderTransform is not TranslateTransform transform) continue;
            transform.BeginAnimation(TranslateTransform.XProperty, null);
            transform.BeginAnimation(TranslateTransform.YProperty, null);
            transform.X = 0;
            transform.Y = 0;
        }
    }

    private static void Drift(Ellipse blob, int seconds, params Point[] path)
    {
        if (blob.RenderTransform is not TranslateTransform transform) return;

        var xFrames = new DoubleAnimationUsingKeyFrames
        {
            Duration = TimeSpan.FromSeconds(seconds),
            RepeatBehavior = RepeatBehavior.Forever
        };
        var yFrames = new DoubleAnimationUsingKeyFrames
        {
            Duration = TimeSpan.FromSeconds(seconds),
            RepeatBehavior = RepeatBehavior.Forever
        };

        var ease = new SineEase { EasingMode = EasingMode.EaseInOut };
        for (var i = 0; i < path.Length; i++)
        {
            // The last keyframe returns to the origin so the endless loop never
            // snaps when it wraps.
            var time = KeyTime.FromPercent((i + 1) / (double)(path.Length + 1));
            xFrames.KeyFrames.Add(new EasingDoubleKeyFrame(path[i].X, time) { EasingFunction = ease });
            yFrames.KeyFrames.Add(new EasingDoubleKeyFrame(path[i].Y, time) { EasingFunction = ease });
        }

        var wrap = KeyTime.FromPercent(1);
        xFrames.KeyFrames.Add(new EasingDoubleKeyFrame(0, wrap) { EasingFunction = ease });
        yFrames.KeyFrames.Add(new EasingDoubleKeyFrame(0, wrap) { EasingFunction = ease });

        transform.BeginAnimation(TranslateTransform.XProperty, xFrames);
        transform.BeginAnimation(TranslateTransform.YProperty, yFrames);
    }

    private static Brush Blob(Color color, double alpha)
    {
        var brush = new RadialGradientBrush
        {
            GradientOrigin = new Point(0.5, 0.5),
            Center = new Point(0.5, 0.5),
            RadiusX = 0.5,
            RadiusY = 0.5
        };
        brush.GradientStops.Add(new GradientStop(Alpha(color, alpha), 0));
        brush.GradientStops.Add(new GradientStop(Alpha(color, alpha * 0.42), 0.45));
        brush.GradientStops.Add(new GradientStop(Alpha(color, 0), 1));
        brush.Freeze();
        return brush;
    }

    private static Color Alpha(Color color, double alpha) =>
        Color.FromArgb((byte)Math.Clamp(alpha * 255, 0, 255), color.R, color.G, color.B);
}
