using System;
using System.Windows;
using System.Windows.Media;

namespace NexusDebloater.Controls;

/// <summary>
/// A compact smoothed trend line. It draws a curved path plus a translucent
/// fill, and shows an honest empty state instead of a flat line when there are
/// not enough measured samples yet.
/// </summary>
public sealed class Sparkline : FrameworkElement
{
    public static readonly DependencyProperty ValuesProperty = DependencyProperty.Register(
        nameof(Values), typeof(double[]), typeof(Sparkline),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty MaximumProperty = DependencyProperty.Register(
        nameof(Maximum), typeof(double), typeof(Sparkline),
        new FrameworkPropertyMetadata(100.0, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty StrokeProperty = DependencyProperty.Register(
        nameof(Stroke), typeof(Brush), typeof(Sparkline),
        new FrameworkPropertyMetadata(Brushes.White, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty FillProperty = DependencyProperty.Register(
        nameof(Fill), typeof(Brush), typeof(Sparkline),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));

    public static readonly DependencyProperty QuietProperty = DependencyProperty.Register(
        nameof(Quiet), typeof(bool), typeof(Sparkline),
        new FrameworkPropertyMetadata(false, FrameworkPropertyMetadataOptions.AffectsRender));

    public double[]? Values
    {
        get => (double[]?)GetValue(ValuesProperty);
        set => SetValue(ValuesProperty, value);
    }

    public double Maximum
    {
        get => (double)GetValue(MaximumProperty);
        set => SetValue(MaximumProperty, value);
    }

    public Brush Stroke
    {
        get => (Brush)GetValue(StrokeProperty);
        set => SetValue(StrokeProperty, value);
    }

    public Brush? Fill
    {
        get => (Brush?)GetValue(FillProperty);
        set => SetValue(FillProperty, value);
    }

    public bool Quiet
    {
        get => (bool)GetValue(QuietProperty);
        set => SetValue(QuietProperty, value);
    }

    protected override void OnRender(DrawingContext dc)
    {
        var w = ActualWidth;
        var h = ActualHeight;
        if (w < 8 || h < 4) return;

        var values = Values;
        if (values is null || values.Length < 2) return;

        var pad = 2.0;
        var usable = h - pad * 2;
        var step = w / (values.Length - 1);
        var points = new Point[values.Length];
        var count = 0;

        for (var i = 0; i < values.Length; i++)
        {
            var value = values[i];
            if (double.IsNaN(value)) continue;

            var normalised = Maximum <= 0 ? 0 : Math.Clamp(value / Maximum, 0, 1);
            points[count++] = new Point(i * step, h - pad - normalised * usable);
        }

        if (count < 2) return;

        var line = Curve(points, count);
        if (Fill is { } fill && !Quiet)
        {
            var figure = new PathFigure
            {
                StartPoint = new Point(points[0].X, h),
                IsClosed = true
            };
            figure.Segments.Add(new LineSegment(points[0], true));
            Smooth(figure, points, count);
            figure.Segments.Add(new LineSegment(new Point(points[count - 1].X, h), true));

            var area = new PathGeometry();
            area.Figures.Add(figure);
            area.Freeze();
            dc.DrawGeometry(fill, null, area);
        }

        var pen = new Pen(Stroke, Quiet ? 1.1 : 1.6)
        {
            LineJoin = PenLineJoin.Round,
            StartLineCap = PenLineCap.Round,
            EndLineCap = PenLineCap.Round
        };
        pen.Freeze();

        // A soft bloom under the line makes the trend read as light, not paint.
        if (!Quiet)
        {
            dc.PushOpacity(0.22);
            dc.DrawGeometry(null, new Pen(Stroke, 5)
            {
                LineJoin = PenLineJoin.Round,
                StartLineCap = PenLineCap.Round,
                EndLineCap = PenLineCap.Round
            }, line);
            dc.Pop();
        }

        if (pen.CanFreeze) dc.DrawGeometry(null, pen, line);

        var last = points[count - 1];
        if (!Quiet)
        {
            dc.PushOpacity(0.35);
            dc.DrawEllipse(Stroke, null, last, 4.6, 4.6);
            dc.Pop();
        }
        dc.DrawEllipse(Stroke, null, last, 2.2, 2.2);
    }

    private static Geometry Curve(Point[] points, int count)
    {
        var figure = new PathFigure { StartPoint = points[0], IsClosed = false };
        Smooth(figure, points, count);
        var geometry = new PathGeometry();
        geometry.Figures.Add(figure);
        geometry.Freeze();
        return geometry;
    }

    private static void Smooth(PathFigure figure, Point[] points, int count) =>
        Curves.AppendSmooth(figure, points, count);
}
