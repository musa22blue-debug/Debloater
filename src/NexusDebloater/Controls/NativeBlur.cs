using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using NexusDebloater.Services.Theming;

namespace NexusDebloater.Controls;

/// <summary>
/// Native window backdrop. Solid keeps the compositor out of the way, Frosted
/// asks for a blur behind the window and Liquid asks for acrylic; the tint is
/// matched to the current theme so the glass edge never looks grey.
/// </summary>
public static class NativeBlur
{
    [StructLayout(LayoutKind.Sequential)]
    private struct AccentPolicy { public int AccentState, AccentFlags, GradientColor, AnimationId; }
    [StructLayout(LayoutKind.Sequential)]
    private struct CompositionAttrib { public int Attribute; public IntPtr Data; public int SizeOfData; }

    [DllImport("user32.dll")] private static extern int SetWindowCompositionAttribute(IntPtr h, ref CompositionAttrib d);
    [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);
    [DllImport("gdi32.dll")] private static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);
    [DllImport("user32.dll")] private static extern int SetWindowRgn(IntPtr h, IntPtr r, bool redraw);

    private static int _lastW, _lastH;
    private static Window? _window;

    public static void Apply(Window w, GlassMode mode = GlassMode.Frosted)
    {
        var hwnd = new WindowInteropHelper(w).Handle;
        if (hwnd == IntPtr.Zero) return;

        if (!ReferenceEquals(_window, w))
        {
            _window = w;
            w.SizeChanged += (_, _) => Round(w, hwnd);
            w.Loaded += (_, _) => Round(w, hwnd);
        }

        // Rounded corners + dark title bar stay constant across modes.
        int rounded = 1;
        DwmSetWindowAttribute(hwnd, 33, ref rounded, sizeof(int));
        // Solid switches the system backdrop off entirely, otherwise Mica would
        // still show through the small alpha seam of an "opaque" window.
        int backdrop = mode == GlassMode.Solid ? 1 : 3;
        DwmSetWindowAttribute(hwnd, 38, ref backdrop, sizeof(int));

        var accent = new AccentPolicy
        {
            AccentState = mode switch
            {
                GlassMode.Solid => 0,
                GlassMode.Frosted => 3,
                _ => 4
            },
            AccentFlags = 2,
            GradientColor = Tint(mode)
        };

        int size = Marshal.SizeOf(accent);
        IntPtr ptr = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(accent, ptr, false);
            var attr = new CompositionAttrib { Attribute = 19, Data = ptr, SizeOfData = size };
            SetWindowCompositionAttribute(hwnd, ref attr);
        }
        finally { Marshal.FreeHGlobal(ptr); }

        Round(w, hwnd);
    }

    private static int Tint(GlassMode mode)
    {
        // The acrylic is tinted with the same deep plum ink the surfaces use,
        // warmed by the active accent, so it never reads as a grey sheet.
        var accent = ThemeService.Current.Accent;
        var hero = Color.FromRgb(
            (byte)(0x0A + (accent.R - 0x0A) * 0.18),
            (byte)(0x08 + (accent.G - 0x08) * 0.18),
            (byte)(0x10 + (accent.B - 0x10) * 0.18));
        var alpha = mode switch
        {
            GlassMode.Solid => 0x00,
            GlassMode.Frosted => 0x8C,
            _ => 0xB4
        };

        // SetWindowCompositionAttribute expects 0xAABBGGRR.
        return (alpha << 24) | (hero.B << 16) | (hero.G << 8) | hero.R;
    }

    private static void Round(Window w, IntPtr hwnd)
    {
        var src = PresentationSource.FromVisual(w);
        double sx = src?.CompositionTarget?.TransformToDevice.M11 ?? 1.0;
        double sy = src?.CompositionTarget?.TransformToDevice.M22 ?? 1.0;
        int pw = (int)(w.ActualWidth * sx), ph = (int)(w.ActualHeight * sy);
        if (pw < 10 || (pw == _lastW && ph == _lastH)) return;
        _lastW = pw; _lastH = ph;
        int r = (int)(14 * sx);
        SetWindowRgn(hwnd, CreateRoundRectRgn(0, 0, pw + 1, ph + 1, r, r), true);
    }
}
