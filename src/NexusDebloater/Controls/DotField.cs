using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace NexusDebloater.Controls;

public class DotField : FrameworkElement
{
    public static readonly DependencyProperty CornerRadiusProperty = DependencyProperty.Register(
        nameof(CornerRadius), typeof(double), typeof(DotField),
        new FrameworkPropertyMetadata(0d, FrameworkPropertyMetadataOptions.AffectsRender));

    private static readonly Brush Tile;

    static DotField()
    {
        const int s = 8;
        var dv = new DrawingVisual();
        using (var dc = dv.RenderOpen())
            dc.DrawEllipse(new SolidColorBrush(Color.FromArgb(0xFF, 0xFF, 0x3A, 0x1E)), null,
                           new Point(s / 2.0, s / 2.0), 0.9, 0.9);
        var rtb = new RenderTargetBitmap(s, s, 96, 96, PixelFormats.Pbgra32);
        rtb.Render(dv);
        rtb.Freeze();
        Tile = new ImageBrush(rtb)
        {
            TileMode = TileMode.Tile,
            Viewport = new Rect(0, 0, s, s),
            ViewportUnits = BrushMappingMode.Absolute,
            Stretch = Stretch.None
        };
        Tile.Freeze();
    }

    /// <summary>Matches the host card, so the dots never square off its corners.</summary>
    public double CornerRadius
    {
        get => (double)GetValue(CornerRadiusProperty);
        set => SetValue(CornerRadiusProperty, value);
    }

    protected override void OnRender(DrawingContext dc)
    {
        double w = ActualWidth, h = ActualHeight;
        if (w < 4 || h < 4) return;

        var radius = CornerRadius;
        var rounded = radius > 0.5;
        if (rounded) dc.PushClip(new RectangleGeometry(new Rect(0, 0, w, h), radius, radius));

        var mask = new LinearGradientBrush(
            Color.FromArgb(0x00, 0, 0, 0), Color.FromArgb(0xB0, 0, 0, 0), 90);
        dc.PushOpacityMask(mask);
        dc.DrawRectangle(Tile, null, new Rect(0, 0, w, h));
        dc.Pop();

        if (rounded) dc.Pop();
    }
}
