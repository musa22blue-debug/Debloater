using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace NexusDebloater.Controls;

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

    public static void Apply(Window w)
    {
        var hwnd = new WindowInteropHelper(w).Handle;
        if (hwnd == IntPtr.Zero) return;
        int t = 1;
        DwmSetWindowAttribute(hwnd, 33, ref t, sizeof(int));
        int backdrop = 3;
        DwmSetWindowAttribute(hwnd, 38, ref backdrop, sizeof(int));
        var accent = new AccentPolicy { AccentState = 4, GradientColor = unchecked((int)0x99100C0B) };
        int size = Marshal.SizeOf(accent);
        IntPtr ptr = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(accent, ptr, false);
            var attr = new CompositionAttrib { Attribute = 19, Data = ptr, SizeOfData = size };
            SetWindowCompositionAttribute(hwnd, ref attr);
        }
        finally { Marshal.FreeHGlobal(ptr); }
        w.SizeChanged += (_, _) => Round(w, hwnd);
        w.Loaded += (_, _) => Round(w, hwnd);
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