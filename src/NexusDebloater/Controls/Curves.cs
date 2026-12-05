using System.Collections.Generic;
using System.Windows;
using System.Windows.Media;

namespace NexusDebloater.Controls;

/// <summary>
/// Catmull-Rom smoothing expressed as cubic Béziers. The main chart and the
/// per-metric sparklines share this so both curves stay identical.
/// </summary>
internal static class Curves
{
    private const double Tension = 0.18;

    public static void AppendSmooth(PathFigure figure, IReadOnlyList<Point> points, int count = -1)
    {
        if (count < 0) count = points.Count;

        for (var i = 0; i < count - 1; i++)
        {
            var p0 = i == 0 ? points[0] : points[i - 1];
            var p1 = points[i];
            var p2 = points[i + 1];
            var p3 = i + 2 < count ? points[i + 2] : p2;

            var c1 = new Point(p1.X + (p2.X - p0.X) * Tension, p1.Y + (p2.Y - p0.Y) * Tension);
            var c2 = new Point(p2.X - (p3.X - p1.X) * Tension, p2.Y - (p3.Y - p1.Y) * Tension);
            figure.Segments.Add(new BezierSegment(c1, c2, p2, true));
        }
    }
}
