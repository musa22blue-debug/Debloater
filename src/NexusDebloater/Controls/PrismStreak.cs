using System;
using System.Windows;
using System.Windows.Media;

namespace NexusDebloater.Controls;

public class PrismStreak : FrameworkElement
{
    private static readonly Brush Streak;
    static PrismStreak()
    {
        var b = new LinearGradientBrush { StartPoint = new Point(0,0), EndPoint = new Point(1,0) };
        b.GradientStops.Add(new GradientStop(Color.FromArgb(0x00,0x22,0xD3,0xEE), 0.00));
        b.GradientStops.Add(new GradientStop(Color.FromArgb(0x66,0x22,0xD3,0xEE), 0.18));
        b.GradientStops.Add(new GradientStop(Color.FromArgb(0x88,0x4A,0xDE,0x80), 0.36));
        b.GradientStops.Add(new GradientStop(Color.FromArgb(0x99,0xFA,0xCC,0x15), 0.52));
        b.GradientStops.Add(new GradientStop(Color.FromArgb(0x88,0xFB,0x92,0x3C), 0.68));
        b.GradientStops.Add(new GradientStop(Color.FromArgb(0x77,0xF4,0x3F,0x5E), 0.84));
        b.GradientStops.Add(new GradientStop(Color.FromArgb(0x00,0xA8,0x55,0xF7), 1.00));
        b.Freeze();
        Streak = b;
    }

    protected override void OnRender(DrawingContext dc)
    {
        double w = ActualWidth, h = ActualHeight;
        if (w < 10 || h < 10) return;
        dc.PushTransform(new RotateTransform(-34, w / 2, h / 2));
        double band = h * 0.055;
        for (int i = 0; i < 7; i++)
        {
            double y = h * 0.30 + i * band * 1.35;
            double op = 0.55 - i * 0.055;
            dc.PushOpacity(op);
            dc.DrawRoundedRectangle(Streak, null, new Rect(-w * 0.3, y, w * 1.6, band), band / 2, band / 2);
            dc.Pop();
        }
        dc.Pop();
        var fade = new LinearGradientBrush(Color.FromArgb(0xFF,0,0,0), Color.FromArgb(0x00,0,0,0), 90);
        dc.PushOpacityMask(fade);
        dc.DrawRectangle(Brushes.Black, null, new Rect(0,0,w,h));
        dc.Pop();
    }
}