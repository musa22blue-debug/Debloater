using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Controls;

/// <summary>
/// A ring gauge with a lit arc, a soft bloom and — on larger sizes — a tick ring
/// that gives the dial a machined, instrument feel.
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
    public bool Animate { get; set; } = true;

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
        // Large dials reserve room for the tick ring and arc bloom so nothing
        // is clipped by the element's own bounds.
        double r = (size - Thickness) / 2 - (size >= 96 ? 14 : 3);
        if (r <= 2) return;

        // A machined tick ring on dials large enough to carry it.
        if (size >= 96)
        {
            var tickPen = new Pen(TrackBrush, 1) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
            dc.PushOpacity(0.55);
            for (var i = 0; i < 72; i++)
            {
                var angle = i * Math.PI * 2 / 72;
                var longTick = i % 6 == 0;
                var inner = r + Thickness * 0.75;
                var outer = inner + (longTick ? 4.5 : 2.4);
                dc.DrawLine(tickPen,
                    new Point(c.X + inner * Math.Cos(angle), c.Y + inner * Math.Sin(angle)),
                    new Point(c.X + outer * Math.Cos(angle), c.Y + outer * Math.Sin(angle)));
            }
            dc.Pop();
        }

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

            // Bloom first, then the crisp arc, then the hot cap.
            dc.PushOpacity(0.20);
            dc.DrawGeometry(null, new Pen(ArcBrush, Thickness * 2.5)
            { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, geo);
            dc.Pop();

            dc.DrawGeometry(null, new Pen(ArcBrush, Thickness)
            { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, geo);

            dc.PushOpacity(0.55);
            dc.DrawEllipse(Brushes.White, null, end, Thickness * 0.30, Thickness * 0.30);
            dc.Pop();
            dc.DrawEllipse(ArcBrush, null, end, Thickness * 0.58, Thickness * 0.58);
        }

        if (size >= 96)
        {
            dc.PushOpacity(0.5);
            dc.DrawEllipse(null, new Pen(TrackBrush, 1.2), c, 3, 3);
            dc.Pop();
        }
    }
}
