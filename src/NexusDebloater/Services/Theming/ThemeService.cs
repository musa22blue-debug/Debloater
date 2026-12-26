using System;
using System.Windows;
using System.Windows.Media;
using Microsoft.Win32;

namespace NexusDebloater.Services.Theming;

/// <summary>Light is the primary identity; Dark is a designed companion, not an inversion.</summary>
public enum ThemeMode
{
    Light = 0,
    Dark = 1,
    System = 2
}

/// <summary>One accent is active at a time. The rest of the room stays warm neutral.</summary>
public sealed record AccentPreset(string Key, string Name, string Note, Color Accent)
{
    public static readonly AccentPreset[] All =
    {
        new("harbour", "Harbour blue", "Calm, trustworthy signal", Hex("#478CCB")),
        new("sage", "Sage green", "Quiet, natural signal", Hex("#5F8E6A")),
        new("amber", "Warm amber", "Soft brass signal", Hex("#C08C3C")),
        new("brick", "Soft brick", "Grounded clay signal", Hex("#BB6259")),
        new("iris", "Muted iris", "Thoughtful violet signal", Hex("#7A72B8"))
    };

    public static AccentPreset Find(string? key) =>
        Array.Find(All, preset => string.Equals(preset.Key, key, StringComparison.OrdinalIgnoreCase))
        ?? All[0];

    private static Color Hex(string value) => (Color)ColorConverter.ConvertFromString(value)!;
}

/// <summary>
/// Owns the daylight palette and pushes every themed brush into the application
/// resources as frozen values. Views consume these keys with DynamicResource, so
/// changing mode or accent repaints the whole shell without a restart.
/// </summary>
public static class ThemeService
{
    private static bool _pushedDark;

    public static ThemeMode Mode { get; private set; } = ThemeMode.Light;
    public static AccentPreset Accent { get; private set; } = AccentPreset.All[0];
    public static bool IsDark { get; private set; }

    public static string ModeName => Mode switch
    {
        ThemeMode.Dark => "Dark",
        ThemeMode.System => "System",
        _ => "Light"
    };

    public static event EventHandler? Changed;

    public static void Initialize()
    {
        Mode = ParseMode(AppState.Read("themeMode"));
        Accent = AccentPreset.Find(AppState.Read("accent"));
        Push(force: true);
    }

    public static void SetMode(ThemeMode mode, bool persist = true)
    {
        if (Mode == mode && !persist) return;
        Mode = mode;
        if (persist) AppState.Write("themeMode", mode.ToString());
        Push(force: true);
        Changed?.Invoke(null, EventArgs.Empty);
    }

    public static void SetAccent(string key, bool persist = true)
    {
        var preset = AccentPreset.Find(key);
        Accent = preset;
        if (persist) AppState.Write("accent", preset.Key);
        Push(force: true);
        Changed?.Invoke(null, EventArgs.Empty);
    }

    public static void ToggleLightDark()
    {
        var dark = !IsDark;
        SetMode(dark ? ThemeMode.Dark : ThemeMode.Light);
    }

    /// <summary>Re-reads Windows when the mode is System. Safe to call on activation.</summary>
    public static void Refresh()
    {
        if (Mode != ThemeMode.System) return;
        var dark = ReadSystemDark();
        if (dark == _pushedDark) return;
        Push(force: true);
        Changed?.Invoke(null, EventArgs.Empty);
    }

    public static ThemeMode ParseMode(string? value)
    {
        if (Enum.TryParse<ThemeMode>(value, true, out var parsed)) return parsed;
        return ThemeMode.Light;
    }

    private static bool ReadSystemDark()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(
                @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
            return key?.GetValue("AppsUseLightTheme") is int value && value == 0;
        }
        catch
        {
            return false;
        }
    }

    private static void Push(bool force)
    {
        var resources = Application.Current?.Resources;
        if (resources is null) return;

        var dark = Mode switch
        {
            ThemeMode.Dark => true,
            ThemeMode.System => ReadSystemDark(),
            _ => false
        };
        if (!force && dark == _pushedDark) return;
        _pushedDark = dark;
        IsDark = dark;

        var palette = dark ? DarkPalette() : LightPalette();
        var accent = dark ? Lighten(Accent.Accent, 0.14) : Accent.Accent;
        var onAccent = ContrastInk(accent);
        var soft = dark ? Lighten(accent, 0.24) : Darken(accent, 0.20);
        var deep = dark ? accent : Darken(accent, 0.16);
        var strong = dark ? Lighten(accent, 0.30) : Darken(accent, 0.10);

        // ---- surfaces --------------------------------------------------------
        Set(resources, "App.Background", Solid(palette.Bg));
        Set(resources, "Backdrop.Base", Solid(palette.Bg));
        Set(resources, "Surface.Sidebar", Solid(palette.Sidebar));
        Set(resources, "Surface.Titlebar", Solid(palette.Titlebar));
        Set(resources, "Surface.Card", Solid(palette.Card));
        Set(resources, "Surface.CardHover", Solid(palette.CardHover));
        Set(resources, "Surface.Panel", Solid(palette.Panel));
        Set(resources, "Surface.Inset", Solid(palette.Inset));
        Set(resources, "Surface.Border", Solid(palette.Border));
        Set(resources, "Surface.BorderStrong", Solid(palette.BorderStrong));
        Set(resources, "Surface.Hover", Solid(palette.Hover));
        Set(resources, "Surface.Selected", Solid(Blend(accent, palette.Card, 0.84)));
        Set(resources, "Track.Background", Solid(palette.Track));

        Set(resources, "Titlebar.Gradient", VerticalGradient((palette.Titlebar, 0), (palette.Titlebar, 1)));
        Set(resources, "Sidebar.Gradient", VerticalGradient(
            (palette.Sidebar, 0), (Blend(palette.Sidebar, palette.Bg, 0.35), 1)));
        Set(resources, "Card.Gradient", VerticalGradient((palette.Card, 0), (palette.Card, 1)));
        Set(resources, "Hero.Gradient", VerticalGradient(
            (Blend(accent, palette.Card, 0.94), 0), (palette.Card, 1)));
        Set(resources, "Hero.Scrim", HorizontalGradient((Colors.Transparent, 0), (Colors.Transparent, 1)));
        Set(resources, "Card.Rim", Solid(palette.Border));
        Set(resources, "Glass.Stroke", Solid(palette.Border));
        Set(resources, "Glass.Panel", Solid(palette.Card));
        Set(resources, "Glass.Fill", VerticalGradient((palette.Card, 0), (palette.Panel, 1)));
        Set(resources, "Glass.FillHover", VerticalGradient((palette.CardHover, 0), (palette.Card, 1)));
        Set(resources, "Glass.Sheen", VerticalGradient((WithAlpha(Colors.White, dark ? 0.07 : 0.45), 0), (Colors.Transparent, 1)));
        Set(resources, "Button.Sheen", VerticalGradient((WithAlpha(Colors.White, 0.15), 0), (Colors.Transparent, 1)));
        Set(resources, "Tile.Accent", VerticalGradient(
            (Blend(accent, palette.Card, 0.87), 0), (Blend(accent, palette.Card, 0.80), 1)));
        Set(resources, "Tile.Accent.Border", Solid(Blend(accent, palette.Border, 0.58)));
        Set(resources, "Gold.Tile", VerticalGradient(
            (Blend(palette.Warning, palette.Card, 0.86), 0), (Blend(palette.Warning, palette.Card, 0.80), 1)));
        Set(resources, "Tile.Gold", VerticalGradient(
            (Blend(palette.Warning, palette.Card, 0.87), 0), (Blend(palette.Warning, palette.Card, 0.82), 1)));
        Set(resources, "Tile.Gold.Border", Solid(Blend(palette.Warning, palette.Border, 0.58)));
        Set(resources, "Avatar.Gradient", Gradient((accent, 0), (palette.Success, 1)));

        // ---- text ------------------------------------------------------------
        Set(resources, "Text.Primary", Solid(palette.Text));
        Set(resources, "Text.Secondary", Solid(palette.TextSecondary));
        Set(resources, "Text.Muted", Solid(palette.TextMuted));
        Set(resources, "Text.Faint", Solid(palette.TextFaint));
        Set(resources, "Text.OnAccent", Solid(onAccent));
        Set(resources, "Greeting.Gradient", HorizontalGradient((palette.Text, 0), (palette.Text, 1)));
        Set(resources, "Display.Gradient", HorizontalGradient((palette.Text, 0), (palette.Text, 1)));

        // ---- accent ----------------------------------------------------------
        Set(resources, "Accent.Brush", Solid(accent));
        Set(resources, "Accent.Soft", Solid(soft));
        Set(resources, "Accent.Deep", Solid(deep));
        Set(resources, "Accent.Tint", Solid(Blend(accent, palette.Card, dark ? 0.80 : 0.86)));
        Set(resources, "Accent.TintStrong", Solid(Blend(accent, palette.Card, dark ? 0.72 : 0.78)));
        Set(resources, "Accent.Border", Solid(Blend(accent, palette.Border, dark ? 0.50 : 0.56)));
        Set(resources, "Accent.BorderSoft", Solid(Blend(accent, palette.Card, dark ? 0.76 : 0.72)));
        Set(resources, "Accent.OnColor", Solid(onAccent));
        Set(resources, "Focus.Brush", Solid(accent));
        Set(resources, "Accent.Color", accent);
        Set(resources, "Accent.SoftColor", soft);
        Set(resources, "Accent.Gradient", HorizontalGradient((Lighten(accent, 0.08), 0), (accent, 0.55), (deep, 1)));
        Set(resources, "Accent.Button", VerticalGradient((deep, 0), (accent, 0.62), (strong, 1)));
        Set(resources, "Accent.Glow", RadialAt(WithAlpha(accent, 0.24), 0.5, 0.5, 0.5, 0.5, WithAlpha(accent, 0.06)));
        Set(resources, "Card.RimHot", Gradient(
            (Blend(accent, palette.Border, 0.55), 0), (palette.Border, 0.55), (palette.Border, 1)));
        Set(resources, "Page.Home", Solid(accent));
        Set(resources, "Page.Review", Solid(accent));
        Set(resources, "Page.Resources", Solid(accent));
        Set(resources, "Page.Debloat", Solid(accent));
        Set(resources, "Page.Startup", Solid(accent));
        Set(resources, "Page.Settings", Solid(accent));

        // ---- status families -------------------------------------------------
        Set(resources, "Success.Brush", Solid(palette.Success));
        Set(resources, "Success.Tint", Solid(Blend(palette.Success, palette.Card, 0.85)));
        Set(resources, "Success.Rim", Solid(Blend(palette.Success, palette.Border, 0.55)));
        Set(resources, "Warning.Brush", Solid(palette.Warning));
        Set(resources, "Warning.Tint", Solid(Blend(palette.Warning, palette.Card, 0.85)));
        Set(resources, "Warning.TintRim", Solid(Blend(palette.Warning, palette.Border, 0.56)));
        Set(resources, "Danger.Brush", Solid(palette.Danger));
        Set(resources, "Danger.Tint", Solid(Blend(palette.Danger, palette.Card, 0.88)));
        Set(resources, "Danger.Rim", Solid(Blend(palette.Danger, palette.Border, 0.60)));
        Set(resources, "Info.Brush", Solid(palette.Info));
        Set(resources, "Info.Tint", Solid(Blend(palette.Info, palette.Card, 0.86)));
        Set(resources, "Info.Rim", Solid(Blend(palette.Info, palette.Border, 0.58)));

        // ---- compatibility aliases ------------------------------------------
        Set(resources, "Gold.Brush", Solid(palette.Warning));
        Set(resources, "Gold.Tint", Solid(Blend(palette.Warning, palette.Card, 0.85)));
        Set(resources, "Gold.TintRim", Solid(Blend(palette.Warning, palette.Border, 0.56)));
        Set(resources, "Gold.OnColor", Solid(ContrastInk(palette.Warning)));
        Set(resources, "Gold.Gradient", Gradient((Lighten(palette.Warning, 0.15), 0), (palette.Warning, 1)));
        Set(resources, "Gold.Halo", RadialAt(WithAlpha(palette.Warning, 0.20), 0.5, 0.5, 0.5, 0.5, WithAlpha(palette.Warning, 0.04)));
        Set(resources, "Green.Brush", Solid(palette.Success));
        Set(resources, "Blue.Brush", Solid(palette.Info));
        Set(resources, "Gpu.Brush", Solid(palette.Info));
        Set(resources, "Violet.Brush", Solid(palette.Memory));

        Set(resources, "Metric.TileCpu", Solid(Blend(accent, palette.Card, 0.86)));
        Set(resources, "Metric.RimCpu", Solid(Blend(accent, palette.Border, 0.58)));
        Set(resources, "Metric.TileGpu", Solid(Blend(palette.Info, palette.Card, 0.86)));
        Set(resources, "Metric.RimGpu", Solid(Blend(palette.Info, palette.Border, 0.58)));
        Set(resources, "Metric.TileMem", Solid(Blend(palette.Memory, palette.Card, 0.86)));
        Set(resources, "Metric.RimMem", Solid(Blend(palette.Memory, palette.Border, 0.58)));
        Set(resources, "Metric.TileDisk", Solid(Blend(palette.Success, palette.Card, 0.86)));
        Set(resources, "Metric.RimDisk", Solid(Blend(palette.Success, palette.Border, 0.58)));

        // ---- charts & ambience ----------------------------------------------
        Set(resources, "Accent.ChartFill", VerticalGradient(
            (WithAlpha(accent, 0.34), 0), (WithAlpha(accent, 0.10), 0.68), (WithAlpha(accent, 0), 1)));
        Set(resources, "Gpu.ChartFill", VerticalGradient(
            (WithAlpha(palette.Info, 0.34), 0), (WithAlpha(palette.Info, 0.10), 0.68), (WithAlpha(palette.Info, 0), 1)));
        Set(resources, "Spectrum.Line", VerticalGradient((WithAlpha(accent, 0), 0), (WithAlpha(accent, 0.6), 0.5), (WithAlpha(accent, 0), 1)));
        Set(resources, "Aurora.Coral", RadialAt(WithAlpha(palette.Warning, 0.16), 0.5, 0.5, 0.5, 0.5, WithAlpha(palette.Warning, 0.04)));
        Set(resources, "Aurora.Violet", RadialAt(WithAlpha(palette.Memory, 0.12), 0.5, 0.5, 0.5, 0.5, WithAlpha(palette.Memory, 0.03)));
        Set(resources, "Aurora.Sky", RadialAt(WithAlpha(accent, 0.13), 0.5, 0.5, 0.5, 0.5, WithAlpha(accent, 0.03)));
        Set(resources, "Aurora.Mint", RadialAt(WithAlpha(palette.Success, 0.12), 0.5, 0.5, 0.5, 0.5, WithAlpha(palette.Success, 0.03)));

        // ---- 3% dot field, rebuilt for the active room ----------------------
        var dotColor = WithAlpha(palette.TextSecondary, dark ? 0.16 : 0.14);
        var dot = new DrawingBrush
        {
            TileMode = TileMode.Tile,
            Viewport = new Rect(0, 0, 26, 26),
            ViewportUnits = BrushMappingMode.Absolute,
            Stretch = Stretch.None,
            Drawing = new GeometryDrawing(Solid(dotColor), null,
                new EllipseGeometry(new Point(1.5, 1.5), 0.9, 0.9))
        };
        dot.Freeze();
        Set(resources, "Dot.Lattice", dot);
    }

    private sealed record Palette(
        Color Bg,
        Color Sidebar,
        Color Titlebar,
        Color Card,
        Color CardHover,
        Color Panel,
        Color Inset,
        Color Border,
        Color BorderStrong,
        Color Hover,
        Color Track,
        Color Text,
        Color TextSecondary,
        Color TextMuted,
        Color TextFaint,
        Color Success,
        Color Warning,
        Color Danger,
        Color Info,
        Color Memory);

    private static Palette LightPalette() => new(
        Hex("#F5F2E9"), Hex("#F0EDE3"), Hex("#FBF9F2"), Hex("#FFFDF8"), Hex("#FFFEFB"),
        Hex("#F7F4EC"), Hex("#F7F4EC"), Hex("#E4DFD3"), Hex("#D3CCBD"), Hex("#F1EDE2"),
        Hex("#EAE5D9"), Hex("#2F342E"), Hex("#61655C"), Hex("#83867A"), Hex("#A2A497"),
        Hex("#5C9569"), Hex("#B27F2E"), Hex("#BF5B5B"), Hex("#4D83B8"), Hex("#7B78B5"));

    private static Palette DarkPalette() => new(
        Hex("#171915"), Hex("#1E211C"), Hex("#1B1E19"), Hex("#232720"), Hex("#272C24"),
        Hex("#1D201B"), Hex("#1A1D18"), Hex("#343930"), Hex("#464C40"), Hex("#2A2F27"),
        Hex("#30352D"), Hex("#F2F0E8"), Hex("#B9BAAD"), Hex("#8F9285"), Hex("#6F7267"),
        Hex("#7FB08A"), Hex("#D6A95A"), Hex("#DE8580"), Hex("#7AAEDD"), Hex("#A7A0DA"));

    private static Color Hex(string value) => (Color)ColorConverter.ConvertFromString(value)!;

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

    private static RadialGradientBrush RadialAt(Color core, double ox, double oy, double rx, double ry, Color mid)
    {
        var brush = new RadialGradientBrush
        {
            GradientOrigin = new Point(ox, oy),
            Center = new Point(ox, oy),
            RadiusX = rx,
            RadiusY = ry
        };
        brush.GradientStops.Add(new GradientStop(core, 0));
        brush.GradientStops.Add(new GradientStop(mid, 0.55));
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

    private static Color Darken(Color color, double amount) => Color.FromRgb(
        (byte)Math.Clamp(color.R * (1 - amount), 0, 255),
        (byte)Math.Clamp(color.G * (1 - amount), 0, 255),
        (byte)Math.Clamp(color.B * (1 - amount), 0, 255));

    private static Color Blend(Color a, Color b, double amount) => Color.FromRgb(
        (byte)Math.Clamp(a.R + (b.R - a.R) * amount, 0, 255),
        (byte)Math.Clamp(a.G + (b.G - a.G) * amount, 0, 255),
        (byte)Math.Clamp(a.B + (b.B - a.B) * amount, 0, 255));

    private static Color ContrastInk(Color accent)
    {
        var luminance = 0.2126 * Channel(accent.R) + 0.7152 * Channel(accent.G) + 0.0722 * Channel(accent.B);
        var whiteContrast = 1.05 / (luminance + 0.05);
        var inkContrast = (luminance + 0.05) / (0.032 + 0.05);
        return inkContrast > whiteContrast ? Color.FromRgb(0x16, 0x18, 0x14) : Colors.White;
    }

    private static double Channel(byte value)
    {
        var c = value / 255.0;
        return c <= 0.03928 ? c / 12.92 : Math.Pow((c + 0.055) / 1.055, 2.4);
    }
}
