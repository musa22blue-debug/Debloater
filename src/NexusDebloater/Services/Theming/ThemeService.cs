using System;
using System.Windows;
using System.Windows.Media;

namespace NexusDebloater.Services.Theming;

public enum GlassMode
{
    Solid = 0,
    Frosted = 1,
    Liquid = 2
}

/// <summary>
/// One palette drives every themed brush in the shell. Values are pushed into the
/// application resource dictionary as new frozen brushes, so consumers declared
/// with DynamicResource repaint immediately when the user picks another theme.
/// </summary>
public sealed record ThemePreset(
    string Key,
    string Name,
    string Note,
    Color Accent,
    Color AccentSoft,
    Color AccentDeep,
    Color Gold,
    Color GoldDeep,
    Color TextPrimary,
    Color TextSecondary,
    Color TextMuted)
{
    public static readonly ThemePreset[] All =
    {
        new("signal", "Ember Signal", "Ember red, champagne gold",
            Hex("#FF4334"), Hex("#FFA394"), Hex("#C11B10"), Hex("#FFC978"), Hex("#C99747"),
            Hex("#F9F8F5"), Hex("#BDBBC7"), Hex("#86838F")),

        new("paragon", "Paragon Gold", "Champagne light, deep bronze",
            Hex("#E8C27D"), Hex("#F8DFAE"), Hex("#A97C36"), Hex("#F3D79E"), Hex("#C09A55"),
            Hex("#FFF9ED"), Hex("#D9CDB8"), Hex("#B0A38D")),

        new("mint", "Cyber Mint", "Cold jade, signal green",
            Hex("#4FE0B0"), Hex("#9BF6D8"), Hex("#178F72"), Hex("#BFE8D8"), Hex("#79BFA8"),
            Hex("#F1FBF6"), Hex("#BCD6CC"), Hex("#90B4A8")),

        new("violet", "Violet Storm", "Ion violet, pale lilac",
            Hex("#A98BF5"), Hex("#D2BEFF"), Hex("#6B48C8"), Hex("#D9C6FF"), Hex("#9C7BD4"),
            Hex("#F7F2FF"), Hex("#CCC2E0"), Hex("#A79AC2")),

        new("ice", "Ice Blue", "Glacier blue, arctic haze",
            Hex("#6FB7F0"), Hex("#B3DCFF"), Hex("#2C6FA8"), Hex("#CFE6FA"), Hex("#89AFCC"),
            Hex("#F2F8FF"), Hex("#C3D1DF"), Hex("#98AEC3")),

        new("mono", "Selenite", "Graphite, bone and steel",
            Hex("#D8D4CE"), Hex("#F6F2EC"), Hex("#8A8681"), Hex("#C9C4BB"), Hex("#8E8981"),
            Hex("#FBFAF7"), Hex("#CCC8C1"), Hex("#A6A29D"))
    };

    public static ThemePreset Find(string? key) =>
        Array.Find(All, preset => string.Equals(preset.Key, key, StringComparison.OrdinalIgnoreCase))
        ?? All[0];

    private static Color Hex(string value) => (Color)ColorConverter.ConvertFromString(value)!;
}

public static class ThemeService
{
    private static readonly Color Ink = Color.FromRgb(0x08, 0x08, 0x0B);

    public static ThemePreset Current { get; private set; } = ThemePreset.All[0];
    public static GlassMode Glass { get; private set; } = GlassMode.Frosted;

    public static event EventHandler? Changed;

    public static void Initialize()
    {
        Current = ThemePreset.Find(AppState.Read("theme"));
        Glass = ParseGlass(AppState.Read("glass"));
        Push();
    }

    public static void Apply(string key, bool persist = true)
    {
        var preset = ThemePreset.Find(key);
        if (preset.Key == Current.Key && !persist) return;

        Current = preset;
        if (persist) AppState.Write("theme", preset.Key);
        Push();
        Changed?.Invoke(null, EventArgs.Empty);
    }

    public static void SetGlass(GlassMode mode, bool persist = true)
    {
        Glass = mode;
        if (persist) AppState.Write("glass", ((int)mode).ToString());
        Push();
        Changed?.Invoke(null, EventArgs.Empty);
    }

    public static GlassMode ParseGlass(string? value) =>
        int.TryParse(value, out var level) ? (GlassMode)Math.Clamp(level, 0, 2) : GlassMode.Frosted;

    /// <summary>Alpha a surface should carry for the current glass level.</summary>
    public static byte SurfaceAlpha(byte solid, byte frosted, byte liquid) => Glass switch
    {
        GlassMode.Solid => solid,
        GlassMode.Frosted => frosted,
        _ => liquid
    };

    private static void Push()
    {
        var resources = Application.Current?.Resources;
        if (resources is null) return;

        var p = Current;
        var a = p.Accent;

        // Ember keeps one stable ink family (carbon-black) and lets the chosen
        // palette tint it. A theme swap therefore changes the heat of the room
        // instead of repainting it in a different building.
        var plum = Color.FromRgb(0x1A, 0x1A, 0x22);
        var ink = Color.FromRgb(0x08, 0x08, 0x0C);
        var deep = Color.FromRgb(0x05, 0x05, 0x08);

        var cardTop = Blend(plum, a, 0.09);
        var cardMid = Blend(plum, a, 0.03);
        var cardBottom = Blend(ink, a, 0.04);
        var surfaceAlpha = SurfaceAlpha(255, 244, 214);

        // ---- identity -------------------------------------------------------
        var onAccent = ContrastInk(a);
        var inkOnAccent = onAccent.R < 128;
        Set(resources, "Accent.Brush", Solid(a));
        Set(resources, "Accent.OnColor", Solid(onAccent));
        Set(resources, "Accent.Button", inkOnAccent
            ? Gradient((Lighten(a, 0.08), 0), (a, 0.52), (Lighten(a, 0.16), 1))
            : Gradient((Blend(a, Ink, 0.14), 0), (Blend(a, Ink, 0.24), 0.52), (Blend(a, Ink, 0.32), 1)));
        Set(resources, "Accent.Color", a);
        Set(resources, "Accent.SoftColor", p.AccentSoft);
        Set(resources, "Accent.Soft", Solid(p.AccentSoft));
        Set(resources, "Accent.Deep", Solid(p.AccentDeep));
        Set(resources, "Accent.Gradient", Gradient(
            (p.AccentSoft, 0), (a, 0.52), (p.AccentDeep, 1)));
        Set(resources, "Accent.Glow", Radial(WithAlpha(a, 0.40), WithAlpha(a, 0.12)));
        Set(resources, "Card.RimHot", Gradient(
            (WithAlpha(Lighten(a, 0.40), 0.42), 0),
            (WithAlpha(a, 0.30), 0.48),
            (WithAlpha(a, 0.14), 1)));

        Set(resources, "Gold.Brush", Solid(p.Gold));
        Set(resources, "Gold.Gradient", Gradient(
            (Lighten(p.Gold, 0.36), 0), (p.Gold, 0.50), (p.GoldDeep, 1)));
        Set(resources, "Gold.Halo", Radial(WithAlpha(p.Gold, 0.30), WithAlpha(p.Gold, 0.07)));
        Set(resources, "Gold.Tile", Gradient(
            (Blend(p.Gold, Ink, 0.70), 0), (Blend(p.Gold, Ink, 0.86), 1)));
        Set(resources, "Tile.Accent", Gradient(
            (Blend(a, plum, 0.55), 0), (Blend(a, ink, 0.72), 1)));
        Set(resources, "Tile.Accent.Border", Solid(Blend(a, plum, 0.34)));
        Set(resources, "Tile.Gold", Gradient(
            (Blend(p.Gold, Ink, 0.80), 0), (Blend(p.Gold, Ink, 0.90), 1)));
        Set(resources, "Tile.Gold.Border", Solid(Blend(p.Gold, Ink, 0.42)));
        Set(resources, "Avatar.Gradient", Gradient(
            (a, 0), (Blend(a, p.Gold, 0.62), 1)));

        Set(resources, "Text.Primary", Solid(p.TextPrimary));
        Set(resources, "Text.Secondary", Solid(p.TextSecondary));
        Set(resources, "Text.Muted", Solid(p.TextMuted));
        Set(resources, "Greeting.Gradient", Gradient(
            (p.TextPrimary, 0), (Lighten(p.TextPrimary, 0.06), 0.46),
            (Blend(p.AccentSoft, p.TextPrimary, 0.62), 1)));
        Set(resources, "Display.Gradient", Gradient(
            (Colors.White, 0), (Blend(p.AccentSoft, Colors.White, 0.72), 0.52),
            (p.AccentSoft, 1)));

        // ---- surfaces -------------------------------------------------------
        Set(resources, "Titlebar.Gradient", VerticalGradient(
            (WithAlpha(Blend(plum, a, 0.09), SurfaceAlpha(250, 238, 212)), 0),
            (WithAlpha(Blend(plum, ink, 0.44), SurfaceAlpha(246, 230, 200)), 0.66),
            (WithAlpha(Blend(ink, a, 0.02), SurfaceAlpha(250, 226, 196)), 1)));
        Set(resources, "App.Background", Solid(WithAlpha(ink, SurfaceAlpha(245, 232, 202))));
        Set(resources, "Backdrop.Base", Solid(WithAlpha(Blend(ink, a, 0.05), SurfaceAlpha(255, 240, 210))));
        Set(resources, "Card.Gradient", VerticalGradient(
            (WithAlpha(Lighten(cardTop, 0.14), surfaceAlpha), 0),
            (WithAlpha(cardTop, surfaceAlpha), 0.06),
            (WithAlpha(cardMid, surfaceAlpha), 0.46),
            (WithAlpha(cardBottom, surfaceAlpha), 1)));
        Set(resources, "Hero.Gradient", HorizontalGradient(
            (WithAlpha(Blend(a, plum, 0.34), SurfaceAlpha(255, 246, 220)), 0),
            (WithAlpha(Blend(a, plum, 0.66), SurfaceAlpha(255, 246, 220)), 0.36),
            (WithAlpha(Blend(a, ink, 0.84), SurfaceAlpha(255, 240, 212)), 0.72),
            (WithAlpha(Blend(ink, a, 0.06), SurfaceAlpha(255, 234, 202)), 1)));
        Set(resources, "Hero.Scrim", HorizontalGradient(
            (WithAlpha(Blend(ink, a, 0.05), 0.64), 0),
            (WithAlpha(Blend(ink, a, 0.06), 0.44), 0.44),
            (WithAlpha(Blend(ink, a, 0.04), 0.10), 0.76),
            (WithAlpha(Blend(ink, a, 0.07), 0.30), 1)));
        Set(resources, "Sidebar.Gradient", VerticalGradient(
            (WithAlpha(Blend(plum, a, 0.08), SurfaceAlpha(255, 242, 214)), 0),
            (WithAlpha(Blend(plum, ink, 0.48), SurfaceAlpha(255, 232, 200)), 0.46),
            (WithAlpha(Blend(ink, a, 0.02), SurfaceAlpha(255, 224, 192)), 1)));

        // Metric tiles keep one hue each so the dashboard stays legible in every palette.
        var sky = Color.FromRgb(0x6C, 0xC2, 0xFF);
        var lilac = Color.FromRgb(0xC0, 0xA2, 0xFF);
        var mint = Color.FromRgb(0x4C, 0xE3, 0xB4);
        Set(resources, "Metric.TileCpu", Solid(WithAlpha(a, 0.15)));
        Set(resources, "Metric.RimCpu", Solid(WithAlpha(a, 0.26)));
        Set(resources, "Metric.TileGpu", Solid(WithAlpha(sky, 0.15)));
        Set(resources, "Metric.RimGpu", Solid(WithAlpha(sky, 0.26)));
        Set(resources, "Metric.TileMem", Solid(WithAlpha(lilac, 0.15)));
        Set(resources, "Metric.RimMem", Solid(WithAlpha(lilac, 0.26)));
        Set(resources, "Metric.TileDisk", Solid(WithAlpha(mint, 0.15)));
        Set(resources, "Metric.RimDisk", Solid(WithAlpha(mint, 0.26)));
        Set(resources, "Surface.Border", Solid(Blend(ink, Blend(plum, a, 0.10), 0.72)));
        Set(resources, "Surface.Hover", Solid(Blend(plum, a, 0.08)));
        Set(resources, "Accent.Border", Solid(Blend(a, ink, 0.44)));
        Set(resources, "Accent.BorderSoft", Solid(Blend(a, ink, 0.66)));
        Set(resources, "Track.Background", Solid(WithAlpha(Blend(plum, ink, 0.28), 238)));

        // ---- glass ----------------------------------------------------------
        Set(resources, "Glass.Fill", VerticalGradient(
            (WithAlpha(Blend(plum, a, 0.14), SurfaceAlpha(247, 236, 208)), 0),
            (WithAlpha(Blend(plum, ink, 0.34), SurfaceAlpha(235, 224, 196)), 1)));
        Set(resources, "Glass.FillHover", VerticalGradient(
            (WithAlpha(Blend(plum, a, 0.24), SurfaceAlpha(252, 242, 216)), 0),
            (WithAlpha(Blend(plum, ink, 0.22), SurfaceAlpha(242, 230, 202)), 1)));
        Set(resources, "Glass.Stroke", Solid(WithAlpha(Blend(a, Colors.White, 0.60), 92)));
        Set(resources, "Glass.Sheen", VerticalGradient(
            (WithAlpha(Colors.White, 44), 0), (WithAlpha(Colors.White, 8), 0.52),
            (WithAlpha(Colors.White, 0), 1)));
        Set(resources, "Glass.Panel", Solid(WithAlpha(Blend(plum, ink, 0.16), SurfaceAlpha(250, 236, 206))));

        // ---- ornament -------------------------------------------------------
        Set(resources, "Accent.ChartFill", VerticalGradient(
            (WithAlpha(a, 0.55), 0), (WithAlpha(a, 0.15), 0.70), (WithAlpha(a, 0), 1)));
        Set(resources, "Spectrum.Line", VerticalGradient(
            (WithAlpha(a, 0), 0), (WithAlpha(a, 0.70), 0.22), (WithAlpha(p.Gold, 0.55), 0.44),
            (WithAlpha(Color.FromRgb(0xFF, 0x85, 0xA8), 0.40), 0.62),
            (WithAlpha(sky, 0.30), 0.80), (WithAlpha(lilac, 0), 1)));
        Set(resources, "Aurora.Coral", RadialAt(WithAlpha(a, 0.42), 0.5, 0.5, 0.5, 0.5));
        Set(resources, "Aurora.Violet", RadialAt(WithAlpha(lilac, 0.30), 0.5, 0.5, 0.5, 0.5));
        Set(resources, "Aurora.Sky", RadialAt(WithAlpha(sky, 0.24), 0.5, 0.5, 0.5, 0.5));
        Set(resources, "Aurora.Mint", RadialAt(WithAlpha(mint, 0.20), 0.5, 0.5, 0.5, 0.5));

        // ---- page identities -------------------------------------------------
        // Saturated, well separated hues: each destination owns its colour and
        // stays above 4.5:1 on the card film.
        Set(resources, "Page.Home", Solid(a));
        Set(resources, "Page.Review", Solid(Color.FromRgb(0xF6, 0xC8, 0x6E)));
        Set(resources, "Page.Resources", Solid(Color.FromRgb(0x6C, 0xC2, 0xFF)));
        Set(resources, "Page.Debloat", Solid(Color.FromRgb(0xFF, 0x85, 0xA8)));
        Set(resources, "Page.Startup", Solid(Color.FromRgb(0x4C, 0xE3, 0xB4)));
        Set(resources, "Page.Settings", Solid(Color.FromRgb(0xC0, 0xA2, 0xFF)));
        Set(resources, "Focus.Brush", Solid(p.AccentSoft));
    }

    private static void Set(ResourceDictionary resources, string key, object value) => resources[key] = value;

    private static SolidColorBrush Solid(Color color)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        return brush;
    }

    private static LinearGradientBrush Gradient(params (Color Color, double Offset)[] stops) =>
        BuildGradient(new Point(0, 0), new Point(1, 1), stops);

    private static LinearGradientBrush VerticalGradient(params (Color Color, double Offset)[] stops) =>
        BuildGradient(new Point(0, 0), new Point(0, 1), stops);

    private static LinearGradientBrush HorizontalGradient(params (Color Color, double Offset)[] stops) =>
        BuildGradient(new Point(0, 0), new Point(1, 0), stops);

    private static LinearGradientBrush BuildGradient(Point start, Point end,
        params (Color Color, double Offset)[] stops)
    {
        var brush = new LinearGradientBrush { StartPoint = start, EndPoint = end };
        foreach (var (color, offset) in stops) brush.GradientStops.Add(new GradientStop(color, offset));
        brush.Freeze();
        return brush;
    }

    private static RadialGradientBrush Radial(Color core, Color mid) =>
        RadialAt(core, 0.5, 0.5, 0.5, 0.5, mid);

    private static RadialGradientBrush RadialAt(Color core, double ox, double oy, double rx, double ry,
        Color? mid = null)
    {
        var brush = new RadialGradientBrush
        {
            GradientOrigin = new Point(ox, oy),
            Center = new Point(ox, oy),
            RadiusX = rx,
            RadiusY = ry
        };
        brush.GradientStops.Add(new GradientStop(core, 0));
        brush.GradientStops.Add(new GradientStop(mid ?? WithAlpha(core, 0.18), 0.55));
        brush.GradientStops.Add(new GradientStop(WithAlpha(core, 0), 1));
        brush.Freeze();
        return brush;
    }

    private static Color WithAlpha(Color color, double alpha) =>
        Color.FromArgb((byte)Math.Clamp(alpha * 255, 0, 255), color.R, color.G, color.B);

    private static Color Lighten(Color color, double amount) => Color.FromRgb(
        (byte)Math.Clamp(color.R + (255 - color.R) * amount, 0, 255),
        (byte)Math.Clamp(color.G + (255 - color.G) * amount, 0, 255),
        (byte)Math.Clamp(color.B + (255 - color.B) * amount, 0, 255));

    private static Color Blend(Color a, Color b, double amount) => Color.FromRgb(
        (byte)Math.Clamp(a.R + (b.R - a.R) * amount, 0, 255),
        (byte)Math.Clamp(a.G + (b.G - a.G) * amount, 0, 255),
        (byte)Math.Clamp(a.B + (b.B - a.B) * amount, 0, 255));

    /// <summary>
    /// Ink or white for text on the accent fill: whichever has the higher
    /// actual contrast ratio, so gold, mint and ice palettes stay readable.
    /// </summary>
    private static Color ContrastInk(Color accent)
    {
        var luminance = 0.2126 * Channel(accent.R) + 0.7152 * Channel(accent.G) + 0.0722 * Channel(accent.B);
        const double inkLuminance = 0.006;

        var whiteContrast = 1.05 / (luminance + 0.05);
        var inkContrast = (luminance + 0.05) / (inkLuminance + 0.05);
        return inkContrast >= whiteContrast ? Color.FromRgb(0x17, 0x11, 0x0B) : Colors.White;
    }

    private static double Channel(byte value)
    {
        var c = value / 255.0;
        return c <= 0.03928 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
    }
}
