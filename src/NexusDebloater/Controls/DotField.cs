using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace NexusDebloater.Controls;

public class DotField : FrameworkElement
{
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

    protected override void OnRender(DrawingContext dc)
    {
        double w = ActualWidth, h = ActualHeight;
        if (w < 4 || h < 4) return;
        var mask = new LinearGradientBrush(
            Color.FromArgb(0x00, 0, 0, 0), Color.FromArgb(0xB0, 0, 0, 0), 90);
        var g = new GeometryGroup();
        dc.PushOpacityMask(mask);
        dc.DrawRectangle(Tile, null, new Rect(0, 0, w, h));
        dc.Pop();
    }
}