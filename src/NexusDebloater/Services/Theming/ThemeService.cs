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
    Color Wash,
    Color Hero,
    Color Ink,
    Color TextPrimary,
    Color TextSecondary,
    Color TextMuted)
{
    public static readonly ThemePreset[] All =
    {
        new("signal", "Signal Red", "Crimson heat, antique gold",
            Hex("#F05445"), Hex("#FF9B8B"), Hex("#B72E2A"), Hex("#E8C27D"), Hex("#B98D47"),
            Hex("#75242A"), Hex("#42171A"), Hex("#170A0D"),
            Hex("#F9F4EE"), Hex("#C9C1B8"), Hex("#948D85")),

        new("paragon", "Paragon Gold", "Champagne light, deep bronze",
            Hex("#E8C27D"), Hex("#F8DFAE"), Hex("#A97C36"), Hex("#F3D79E"), Hex("#C09A55"),
            Hex("#6A4E1F"), Hex("#3A2A12"), Hex("#141008"),
            Hex("#FFF9ED"), Hex("#D6C8AE"), Hex("#9C8E77")),

        new("mint", "Cyber Mint", "Cold jade, signal green",
            Hex("#4FE0B0"), Hex("#9BF6D8"), Hex("#178F72"), Hex("#BFE8D8"), Hex("#79BFA8"),
            Hex("#14584A"), Hex("#0E2E28"), Hex("#07120F"),
            Hex("#F1FBF6"), Hex("#B4CEC4"), Hex("#7E9C91")),

        new("violet", "Violet Storm", "Ion violet, pale lilac",
            Hex("#A98BF5"), Hex("#D2BEFF"), Hex("#6B48C8"), Hex("#D9C6FF"), Hex("#9C7BD4"),
            Hex("#3E2A72"), Hex("#241A3E"), Hex("#0C0914"),
            Hex("#F7F2FF"), Hex("#C8BEDC"), Hex("#8D84A2")),

        new("ice", "Ice Blue", "Glacier blue, arctic haze",
            Hex("#6FB7F0"), Hex("#B3DCFF"), Hex("#2C6FA8"), Hex("#CFE6FA"), Hex("#89AFCC"),
            Hex("#1D3F5E"), Hex("#102538"), Hex("#080F16"),
            Hex("#F2F8FF"), Hex("#BCCBDA"), Hex("#8296A8")),

        new("mono", "Selenite", "Graphite, bone and steel",
            Hex("#D8D4CE"), Hex("#F6F2EC"), Hex("#8A8681"), Hex("#C9C4BB"), Hex("#8E8981"),
            Hex("#3A3A3C"), Hex("#1A1A1C"), Hex("#08080A"),
            Hex("#FBFAF7"), Hex("#C6C2BB"), Hex("#8C8882"))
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
        var cardTop = Blend(p.Hero, Ink, 0.38);
        var cardMid = Blend(p.Hero, Ink, 0.68);
        var cardBottom = Blend(p.Hero, Ink, 0.86);

        // ---- identity -------------------------------------------------------
        var onAccent = ContrastInk(a);
        var inkOnAccent = onAccent.R < 128;
        Set(resources, "Accent.Brush", Solid(a));
        Set(resources, "Accent.OnColor", Solid(onAccent));
        Set(resources, "Accent.Button", inkOnAccent
            ? Gradient((Lighten(a, 0.07), 0), (a, 0.54), (Lighten(a, 0.15), 1))
            : Gradient((Blend(a, Ink, 0.16), 0), (Blend(a, Ink, 0.26), 0.54), (Blend(a, Ink, 0.34), 1)));
        Set(resources, "Accent.Color", a);
        Set(resources, "Accent.SoftColor", p.AccentSoft);
        Set(resources, "Accent.Soft", Solid(p.AccentSoft));
        Set(resources, "Accent.Deep", Solid(p.AccentDeep));
        Set(resources, "Accent.Gradient", Gradient(
            (p.AccentSoft, 0), (a, 0.54), (p.AccentDeep, 1)));
        Set(resources, "Accent.Glow", Radial(WithAlpha(a, 0.34), WithAlpha(a, 0.10)));

        Set(resources, "Gold.Brush", Solid(p.Gold));
        Set(resources, "Gold.Gradient", Gradient(
            (Lighten(p.Gold, 0.34), 0), (p.Gold, 0.54), (p.GoldDeep, 1)));
        Set(resources, "Gold.Halo", Radial(WithAlpha(p.Gold, 0.30), WithAlpha(p.Gold, 0.07)));
        Set(resources, "Gold.Tile", Gradient(
            (Blend(p.Gold, Ink, 0.72), 0), (Blend(p.Gold, Ink, 0.88), 1)));
        Set(resources, "Tile.Accent", Gradient(
            (Blend(a, Ink, 0.82), 0), (Blend(a, Ink, 0.92), 1)));
        Set(resources, "Tile.Accent.Border", Solid(Blend(a, Ink, 0.45)));
        Set(resources, "Tile.Gold", Gradient(
            (Blend(p.Gold, Ink, 0.82), 0), (Blend(p.Gold, Ink, 0.92), 1)));
        Set(resources, "Tile.Gold.Border", Solid(Blend(p.Gold, Ink, 0.45)));
        Set(resources, "Avatar.Gradient", Gradient(
            (a, 0), (Blend(a, p.Gold, 0.55), 1)));

        Set(resources, "Text.Primary", Solid(p.TextPrimary));
        Set(resources, "Text.Secondary", Solid(p.TextSecondary));
        Set(resources, "Text.Muted", Solid(p.TextMuted));
        Set(resources, "Greeting.Gradient", Gradient(
            (p.TextPrimary, 0), (Lighten(p.TextPrimary, 0.08), 0.56), (Blend(p.AccentSoft, p.TextPrimary, 0.55), 1)));

        // ---- surfaces -------------------------------------------------------
        // Liquid has to transmit enough desktop for the acrylic to read. The
        // content film, chrome and cards all step down together so text keeps
        // its contrast while the window genuinely becomes glass.
        var surfaceAlpha = SurfaceAlpha(255, 232, 178);
        Set(resources, "Titlebar.Gradient", VerticalGradient(
            (WithAlpha(Blend(p.Hero, Ink, 0.34), SurfaceAlpha(250, 214, 160)), 0),
            (WithAlpha(Blend(p.Hero, Ink, 0.80), SurfaceAlpha(246, 198, 138)), 0.72),
            (WithAlpha(Blend(p.Hero, Ink, 0.92), SurfaceAlpha(250, 190, 128)), 1)));
        Set(resources, "App.Background", Solid(WithAlpha(Blend(p.Hero, Ink, 0.82), SurfaceAlpha(245, 200, 132))));
        Set(resources, "Backdrop.Base", Solid(WithAlpha(Blend(p.Hero, Ink, 0.86),
            SurfaceAlpha(255, 208, 146))));
        // A narrow lighter band at the very top reads as a glass sheen on every
        // card without adding a second element or a bitmap effect.
        Set(resources, "Card.Gradient", VerticalGradient(
            (WithAlpha(Lighten(cardTop, 0.16), surfaceAlpha), 0),
            (WithAlpha(cardTop, surfaceAlpha), 0.045),
            (WithAlpha(cardMid, surfaceAlpha), 0.56),
            (WithAlpha(cardBottom, surfaceAlpha), 1)));
        Set(resources, "Card.GradientHover", VerticalGradient(
            (WithAlpha(Lighten(cardTop, 0.24), surfaceAlpha), 0),
            (WithAlpha(Lighten(cardTop, 0.10), surfaceAlpha), 0.05),
            (WithAlpha(Lighten(cardMid, 0.08), surfaceAlpha), 0.56),
            (WithAlpha(Lighten(cardBottom, 0.05), surfaceAlpha), 1)));
        Set(resources, "Hero.Gradient", HorizontalGradient(
            (WithAlpha(Blend(p.Hero, a, 0.30), SurfaceAlpha(255, 236, 196)), 0),
            (WithAlpha(Blend(p.Hero, Ink, 0.42), SurfaceAlpha(255, 236, 196)), 0.38),
            (WithAlpha(Blend(p.Hero, Ink, 0.78), SurfaceAlpha(255, 232, 188)), 0.72),
            (WithAlpha(Blend(p.Hero, Ink, 0.92), SurfaceAlpha(255, 222, 174)), 1)));
        Set(resources, "Hero.Scrim", HorizontalGradient(
            (WithAlpha(Blend(p.Hero, Ink, 0.94), 0.95), 0),
            (WithAlpha(Blend(p.Hero, Ink, 0.86), 0.72), 0.46),
            (WithAlpha(Blend(p.Hero, Ink, 0.80), 0.16), 0.78),
            (WithAlpha(Blend(p.Hero, Ink, 0.90), 0.30), 1)));
        Set(resources, "Sidebar.Gradient", VerticalGradient(
            (WithAlpha(Blend(p.Hero, Ink, 0.62), SurfaceAlpha(255, 210, 152)), 0),
            (WithAlpha(Blend(p.Hero, Ink, 0.86), SurfaceAlpha(255, 200, 140)), 0.48),
            (WithAlpha(Blend(p.Hero, Ink, 0.94), SurfaceAlpha(255, 190, 126)), 1)));

        // Metric cards borrow the active palette so the dashboard never looks
        // like a Signal Red screenshot in a mint or violet theme.
        Set(resources, "Vital.Cpu", VitalGradient(Blend(a, Ink, 0.62), a));
        Set(resources, "Vital.Gpu", VitalGradient(Color.FromRgb(0x11, 0x24, 0x33),
            Color.FromRgb(0x78, 0xBE, 0xE6)));
        Set(resources, "Vital.Mem", VitalGradient(Color.FromRgb(0x25, 0x16, 0x2F),
            Color.FromRgb(0xB4, 0x9B, 0xE8)));
        Set(resources, "Vital.Disk", VitalGradient(Color.FromRgb(0x12, 0x27, 0x1D),
            Color.FromRgb(0x67, 0xD3, 0xA6)));
        Set(resources, "Surface.Border", Solid(Blend(p.Hero, p.Accent, 0.28)));
        Set(resources, "Surface.Hover", Solid(Blend(p.Hero, p.Accent, 0.12)));
        Set(resources, "Accent.Border", Solid(Blend(p.Accent, p.Hero, 0.42)));
        Set(resources, "Accent.BorderSoft", Solid(Blend(p.Accent, p.Hero, 0.72)));
        Set(resources, "Track.Background", Solid(WithAlpha(Blend(p.Hero, Ink, 0.74), 235)));

        // ---- glass ----------------------------------------------------------
        Set(resources, "Glass.Fill", VerticalGradient(
            (WithAlpha(Blend(p.Hero, a, 0.10), SurfaceAlpha(247, 198, 150)), 0),
            (WithAlpha(Blend(p.Hero, Ink, 0.78), SurfaceAlpha(235, 182, 132)), 1)));
        Set(resources, "Glass.FillHover", VerticalGradient(
            (WithAlpha(Blend(p.Hero, a, 0.18), SurfaceAlpha(252, 210, 164)), 0),
            (WithAlpha(Blend(p.Hero, Ink, 0.66), SurfaceAlpha(242, 192, 142)), 1)));
        Set(resources, "Glass.Stroke", Solid(WithAlpha(Blend(p.Accent, Colors.White, 0.25), 108)));
        Set(resources, "Glass.Sheen", VerticalGradient(
            (WithAlpha(Colors.White, 46), 0), (WithAlpha(Colors.White, 8), 0.52), (WithAlpha(Colors.White, 0), 1)));
        Set(resources, "Glass.Panel", Solid(WithAlpha(Blend(p.Hero, Ink, 0.80), SurfaceAlpha(248, 198, 150))));

        // ---- ornament -------------------------------------------------------
        Set(resources, "App.Wash", RadialAt(WithAlpha(p.Wash, 0.46), 0.96, 0.03, 0.82, 0.72));
        Set(resources, "Metric.Glow", RadialAt(WithAlpha(a, 0.44), 0.15, 0.12, 1.15, 1.1));
        Set(resources, "Metric.GlowBlue", RadialAt(WithAlpha(Color.FromRgb(0x78, 0xBE, 0xE6), 0.24), 0.2, 0.1, 1.1, 1.05));
        Set(resources, "Metric.GlowGreen", RadialAt(WithAlpha(Color.FromRgb(0x67, 0xD3, 0xA6), 0.22), 0.2, 0.1, 1.1, 1.05));
        Set(resources, "Accent.ChartFill", VerticalGradient(
            (WithAlpha(a, 0.46), 0), (WithAlpha(a, 0.11), 0.72), (WithAlpha(a, 0), 1)));
        Set(resources, "Spectrum.Line", VerticalGradient(
            (WithAlpha(a, 0), 0), (WithAlpha(a, 0.65), 0.26), (WithAlpha(p.Gold, 0.44), 0.48),
            (WithAlpha(a, 0.33), 0.68), (WithAlpha(p.AccentDeep, 0.30), 0.84), (WithAlpha(a, 0), 1)));

        // ---- page identities -------------------------------------------------
        // Fixed section hues, chosen to stay legible on the card film in every
        // palette (the tightest pair, Paragon Debloating, sits near 4.5:1).
        // Home takes the live accent.
        Set(resources, "Page.Home", Solid(a));
        Set(resources, "Page.Review", Solid(Color.FromRgb(0xD9, 0xA8, 0x5C)));
        Set(resources, "Page.Resources", Solid(Color.FromRgb(0x78, 0xBE, 0xE6)));
        Set(resources, "Page.Debloat", Solid(Color.FromRgb(0xE0, 0x55, 0x6B)));
        Set(resources, "Page.Startup", Solid(Color.FromRgb(0x67, 0xD3, 0xA6)));
        Set(resources, "Page.Settings", Solid(Color.FromRgb(0xB4, 0x9B, 0xE8)));
        Set(resources, "Page.Preview", Solid(Color.FromRgb(0x9E, 0xA9, 0xC4)));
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

    private static LinearGradientBrush VitalGradient(Color baseColor, Color hint) => VerticalGradient(
        (Blend(baseColor, hint, 0.20), 0),
        (Blend(baseColor, Ink, 0.22), 0.58),
        (Blend(baseColor, hint, 0.12), 1));
}
