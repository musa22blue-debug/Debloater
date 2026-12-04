using System;
using System.Windows;
using System.Windows.Media;

namespace NexusDebloater.Controls;

/// <summary>
/// A quiet technical field for large dark surfaces: a fine grid fading out under
/// a single orbital arc. It gives depth without the noisy dot pattern or a
/// compositor-heavy blur effect.
/// </summary>
public sealed class LatticeField : FrameworkElement
{
    public static readonly DependencyProperty CornerRadiusProperty = DependencyProperty.Register(
        nameof(CornerRadius), typeof(double), typeof(LatticeField),
        new FrameworkPropertyMetadata(0d, FrameworkPropertyMetadataOptions.AffectsRender));

    private static readonly Pen GridPen = FrozenPen(Color.FromArgb(0x0B, 0xFF, 0xFF, 0xFF), 0.7);
    private static readonly Pen ArcPen = FrozenPen(Color.FromArgb(0x24, 0xF0, 0x54, 0x45), 1.1);
    private static readonly Brush FadeMask;

    static LatticeField()
    {
        var fade = new LinearGradientBrush(
            Color.FromArgb(0xE0, 0xFF, 0xFF, 0xFF),
            Color.FromArgb(0x00, 0xFF, 0xFF, 0xFF), 90);
        fade.Freeze();
        FadeMask = fade;
    }

    public double CornerRadius
    {
        get => (double)GetValue(CornerRadiusProperty);
        set => SetValue(CornerRadiusProperty, value);
    }

    protected override void OnRender(DrawingContext dc)
    {
        var w = ActualWidth;
        var h = ActualHeight;
        if (w < 8 || h < 8) return;

        var radius = Math.Max(0, CornerRadius);
        var rounded = radius > 0.5;
        if (rounded) dc.PushClip(new RectangleGeometry(new Rect(0, 0, w, h), radius, radius));

        dc.PushOpacityMask(FadeMask);

        const double step = 32;
        for (var x = step; x < w; x += step)
            dc.DrawLine(GridPen, new Point(x, 0), new Point(x, h));
        for (var y = step; y < h; y += step)
            dc.DrawLine(GridPen, new Point(0, y), new Point(w, y));

        dc.Pop();

        // One incomplete orbit, tucked into the upper-right corner. It reads as a
        // technical marking rather than another glowing dashboard decoration.
        var size = Math.Min(Math.Max(w, h) * 0.9, 260);
        var centre = new Point(w * 0.88, -size * 0.12);
        dc.DrawEllipse(null, ArcPen, centre, size * 0.58, size * 0.58);
        dc.DrawEllipse(null, ArcPen, centre, size * 0.39, size * 0.39);

        if (rounded) dc.Pop();
    }

    private static Pen FrozenPen(Color color, double thickness)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        var pen = new Pen(brush, thickness);
        pen.Freeze();
        return pen;
    }
}