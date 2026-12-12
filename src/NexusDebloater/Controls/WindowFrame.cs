using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace NexusDebloater.Controls;

/// <summary>
/// Native window frame. Nexus used to ask DWM for a live acrylic backdrop and
/// clip the window to a rounded region on every resize. Both cost frames on
/// ordinary hardware and made input feel late. The frame now asks only for the
/// dark title bar and native rounded corners. Glass finish stays a surface-film
/// setting in ThemeService, so switching it never touches the compositor.
/// </summary>
public static class WindowFrame
{
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

    public static void Apply(Window window)
    {
        var hwnd = new WindowInteropHelper(window).Handle;
        if (hwnd == IntPtr.Zero) return;

        // DWMWA_USE_IMMERSIVE_DARK_MODE (20) keeps the caption dark on Windows 10.
        // DWMWA_WINDOW_CORNER_PREFERENCE (33) lets Windows 11 round the frame.
        Set(hwnd, 20, 1);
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
