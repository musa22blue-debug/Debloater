using System.Runtime.InteropServices;

namespace NexusDebloater.Services.Detection;

public enum Platform { Windows10Or11, Unsupported, Unknown }

/// <summary>
/// Detects whether we're running on a supported Windows 10/11 build.
/// ChromeOS Flex / Linux / macOS are explicitly unsupported (debloat is Windows-only).
/// </summary>
public static class PlatformDetector
{
    public static Platform Detect()
    {
        if (!RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) return Platform.Unsupported;

        var os = Environment.OSVersion.Version;
        // Windows 10 = 10.0.xxxx, Windows 11 = 10.0.22000+
        if (os.Major == 10 && os.Minor == 0)
            return Platform.Windows10Or11;

        return Platform.Unknown; // Older Windows (7/8) or unexpected build
    }

    public static string Describe(Platform p) => p switch
    {
        Platform.Windows10Or11 => $"Windows {(Environment.OSVersion.Version.Build >= 22000 ? "11" : "10")} (build {Environment.OSVersion.Version.Build})",
        Platform.Unsupported => RuntimeInformation.IsOSPlatform(OSPlatform.Linux) ? "Linux / ChromeOS Flex" :
                               RuntimeInformation.IsOSPlatform(OSPlatform.OSX) ? "macOS" : "Unsupported OS",
        _ => $"Unknown platform ({RuntimeInformation.OSDescription})"
    };

    public static bool IsSupported(Platform p) => p == Platform.Windows10Or11;
}