using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using NexusDebloater.Services.Theming;

namespace NexusDebloater.Controls;

/// <summary>
/// Native window frame hints only: rounded corners and a caption colour that
/// follows the active Light or Dark mode. No compositor backdrop is requested,
/// so moving and resizing stay cheap.
/// </summary>
public static class WindowFrame
{
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    public static void Apply(Window window)
    {
        var hwnd = new WindowInteropHelper(window).Handle;
        if (hwnd == IntPtr.Zero) return;

        // DWMWA_USE_IMMERSIVE_DARK_MODE (20), DWMWA_WINDOW_CORNER_PREFERENCE (33).
        Set(hwnd, 20, ThemeService.IsDark ? 1 : 0);
        Set(hwnd, 33, 1);
    }

    private static void Set(IntPtr hwnd, int attribute, int value)
    {
        try
        {
            DwmSetWindowAttribute(hwnd, attribute, ref value, sizeof(int));
        }
        catch
        {
            // An older Windows build rejects the attribute. The app still runs.
        }
    }
}
