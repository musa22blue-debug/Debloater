using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Controls;

/// <summary>
/// A clean ring gauge: a quiet track and one crisp arc. No bloom, no tick
/// noise; the reading is the only thing that moves.
/// </summary>
public class RingGauge : FrameworkElement
{
    public static readonly DependencyProperty ValueProperty = DependencyProperty.Register(
        nameof(Value), typeof(double), typeof(RingGauge),
        new FrameworkPropertyMetadata(0.0, FrameworkPropertyMetadataOptions.AffectsRender, OnValueChanged));

    public static readonly DependencyProperty MaximumProperty = DependencyProperty.Register(
        nameof(Maximum), typeof(double), typeof(RingGauge),
        new FrameworkPropertyMetadata(100.0, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty ArcBrushProperty = DependencyProperty.Register(
        nameof(ArcBrush), typeof(Brush), typeof(RingGauge),
        new FrameworkPropertyMetadata(Brushes.White, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty TrackBrushProperty = DependencyProperty.Register(
        nameof(TrackBrush), typeof(Brush), typeof(RingGauge),
        new FrameworkPropertyMetadata(Brushes.Gray, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty ThicknessProperty = DependencyProperty.Register(
        nameof(Thickness), typeof(double), typeof(RingGauge),
        new FrameworkPropertyMetadata(4.0, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty AnimValueProperty = DependencyProperty.Register(
        nameof(AnimValue), typeof(double), typeof(RingGauge),
        new FrameworkPropertyMetadata(0.0, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty AnimateProperty = DependencyProperty.Register(
        nameof(Animate), typeof(bool), typeof(RingGauge), new PropertyMetadata(true));

    public double Value { get => (double)GetValue(ValueProperty); set => SetValue(ValueProperty, value); }
    public double Maximum { get => (double)GetValue(MaximumProperty); set => SetValue(MaximumProperty, value); }
    public Brush ArcBrush { get => (Brush)GetValue(ArcBrushProperty); set => SetValue(ArcBrushProperty, value); }
    public Brush TrackBrush { get => (Brush)GetValue(TrackBrushProperty); set => SetValue(TrackBrushProperty, value); }
    public double Thickness { get => (double)GetValue(ThicknessProperty); set => SetValue(ThicknessProperty, value); }
    public double AnimValue { get => (double)GetValue(AnimValueProperty); set => SetValue(AnimValueProperty, value); }

    /// <summary>
    /// Entrance gauges animate once; live samples snap so a gauge is not running
    /// a 700 ms animation on every one-second tick.
    /// </summary>
    public bool Animate { get => (bool)GetValue(AnimateProperty); set => SetValue(AnimateProperty, value); }

    public RingGauge()
    {
        Loaded += (_, _) => MotionPolicy.Changed += OnMotionPolicyChanged;
        Unloaded += (_, _) => MotionPolicy.Changed -= OnMotionPolicyChanged;
    }

    private static void OnValueChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        var g = (RingGauge)d;
        var target = (double)e.NewValue;

        if (!g.Animate || !MotionPolicy.Enabled)
        {
            g.BeginAnimation(AnimValueProperty, null);
            g.AnimValue = target;
            return;
        }

        g.BeginAnimation(AnimValueProperty, new DoubleAnimation(g.AnimValue, target,
            TimeSpan.FromMilliseconds(560))
        { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut } });
    }

    private void OnMotionPolicyChanged(object? sender, EventArgs e)
    {
        if (MotionPolicy.Enabled) return;
        BeginAnimation(AnimValueProperty, null);
        AnimValue = Value;
    }

    protected override void OnRender(DrawingContext dc)
    {
        double w = ActualWidth, h = ActualHeight;
        if (w < 8 || h < 8) return;
        double size = Math.Min(w, h);
        var c = new Point(w / 2, h / 2);
        // A clean instrument dial: track, arc and nothing else.
        double r = (size - Thickness) / 2 - 1;
        if (r <= 2) return;

        dc.DrawEllipse(null, new Pen(TrackBrush, Thickness), c, r, r);

        double pct = Maximum <= 0 ? 0 : Math.Max(0, Math.Min(1, AnimValue / Maximum));
        if (pct > 0.002)
        {
            double sweep = 359.9 * pct;
            var start = new Point(c.X, c.Y - r);
            double rad = (sweep - 90) * Math.PI / 180.0;
            var end = new Point(c.X + r * Math.Cos(rad), c.Y + r * Math.Sin(rad));
            var fig = new PathFigure { StartPoint = start, IsClosed = false };
            fig.Segments.Add(new ArcSegment(end, new Size(r, r), 0, sweep > 180, SweepDirection.Clockwise, true));
            var geo = new PathGeometry(); geo.Figures.Add(fig); geo.Freeze();

            dc.DrawGeometry(null, new Pen(ArcBrush, Thickness)
            { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, geo);
        }

    }
}
