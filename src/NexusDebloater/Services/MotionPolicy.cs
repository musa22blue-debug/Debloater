using System;
using System.Windows;

namespace NexusDebloater.Services;

/// <summary>
/// One gate for decorative motion. The in-app preference can only make motion
/// quieter; it never overrides Windows when system animations are switched off.
/// </summary>
public static class MotionPolicy
{
    public static bool Reduced { get; private set; }

    public static bool SystemAllowsMotion => SystemParameters.ClientAreaAnimation;

    public static bool Enabled => !Reduced && SystemAllowsMotion;

    public static event EventHandler? Changed;

    public static void SetReduced(bool reduced)
    {
        if (Reduced == reduced) return;
        Reduced = reduced;
        Changed?.Invoke(null, EventArgs.Empty);
    }
}
