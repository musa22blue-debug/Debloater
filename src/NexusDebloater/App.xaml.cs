using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using NexusDebloater.Services.Detection;
using NexusDebloater.Services.Licensing;
using NexusDebloater.Services.Theming;
using NexusDebloater.Views;

namespace NexusDebloater;

public partial class App : Application
{
    private static readonly string LogPath = BuildLogPath();
    private Mutex? _instanceLock;
    private MainWindow? _mainWin;

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        _instanceLock = new Mutex(true, @"Local\NexusDebloater.SingleInstance", out var firstInstance);
        if (!firstInstance)
        {
            NoticeDialog.Show("Already running",
                "Nexus Tweaking Utility is already open. Close the other window and try again.", error: false);
            Shutdown();
            return;
        }

        ShutdownMode = ShutdownMode.OnExplicitShutdown;

        try { if (File.Exists(LogPath)) File.Delete(LogPath); } catch { }
        Trace("=== STARTUP ===");

        // The palette must exist before the splash paints, and before any view is
        // constructed, so a saved theme is the first thing the user sees.
        ThemeService.Initialize();

        DispatcherUnhandledException += (_, args) =>
        {
            Trace(Dump("DISPATCHER", args.Exception));
            NoticeDialog.Show("Render error", args.Exception.Message, LogPath, folder: DataFolder);
            args.Handled = true;
            Shutdown();
        };

        AppDomain.CurrentDomain.UnhandledException += (_, args) =>
            Trace(Dump("APPDOMAIN", args.ExceptionObject as Exception ?? new Exception("unknown")));

        var platform = PlatformDetector.Detect();
        if (!PlatformDetector.IsSupported(platform))
        {
            NoticeDialog.Show("Unsupported platform",
                $"Nexus Debloater needs Windows 10 or 11.\nDetected: {PlatformDetector.Describe(platform)}",
                error: false);
            Shutdown();
            return;
        }

        _ = BootAsync();
    }

    /// <summary>
    /// Splash -> licence gate -> splash -> dashboard. Every step below maps to work
    /// that really happens, so the progress bar is deterministic rather than theatre.
    /// </summary>
    private async Task BootAsync()
    {
        try
        {
            await BootCoreAsync();
        }
        catch (Exception ex)
        {
            Trace(Dump("BOOT", ex));

            try
            {
                foreach (Window window in Windows) window.Close();
            }
            catch
            {
            }

            NoticeDialog.Show("Startup error", ex.Message, LogPath, folder: DataFolder);
            Shutdown();
        }
    }

    private async Task BootCoreAsync()
    {
        var splash = StartSplash("Starting up");
        splash?.SetStep(0, "Checking licence");

        if (!LicenseService.IsActivated())
        {
            // Let the splash paint, then close it before the activation window
            // so a topmost splash can never cover the key field.
            if (splash is not null)
            {
                splash.SetStep(1, "Activation required");
                await Task.Delay(60);
                splash.FadeOutAndClose();
                await Task.Delay(230);
                splash = null;
            }

            if (!ShowActivation())
            {
                Shutdown();
                return;
            }

            splash = StartSplash("Licence verified");
            splash?.SetStep(1, "Licence verified");
        }
        else
        {
            splash?.SetStep(1, "Licence verified");
        }

        var clock = System.Diagnostics.Stopwatch.StartNew();
        splash?.SetStep(2, "Preparing interface");

        // One frame for the status hand-off. Window construction is the real work;
        // there is no fixed boot padding after it.
        if (splash is not null) await Task.Delay(30);

        try
        {
            _mainWin = new MainWindow();
            Trace("MainWindow constructed");
        }
        catch (Exception ex)
        {
            Trace(Dump("CONSTRUCTION", ex));
            try { splash?.Close(); } catch { }

            NoticeDialog.Show("Startup error", ex.Message, LogPath, folder: DataFolder);
            Shutdown();
            return;
        }

        splash?.SetStep(3, "Loading system profile");
        _mainWin.Show();
        await Task.Delay(40);

        // Construction time counts toward the splash's minimum. A warm start reads
        // the cached profile immediately instead of sitting on an artificial timer.
        var remaining = 200 - (int)clock.ElapsedMilliseconds;
        if (remaining > 0 && splash is not null) await Task.Delay(remaining);

        MainWindow = _mainWin;
        ShutdownMode = ShutdownMode.OnMainWindowClose;

        splash?.FadeOutAndClose();
        _mainWin.PlayIntro();
        Trace("Show() OK");
    }

    private SplashWindow? StartSplash(string status)
    {
        try
        {
            var splash = new SplashWindow();
            splash.Show();
            splash.SetStep(0, status);
            return splash;
        }
        catch (Exception ex)
        {
            Trace(Dump("SPLASH", ex));
            return null;
        }
    }

    private bool ShowActivation()
    {
        try
        {
            var activation = new ActivationWindow();
            return activation.ShowDialog() == true;
        }
        catch (Exception ex)
        {
            Trace(Dump("ACTIVATION", ex));
            NoticeDialog.Show("Activation",
                "The activation window could not open. Your key file may be damaged.\n\n" +
                "Delete license.dat in the folder below and try again.",
                "license.dat  \u00b7  " + DataFolder, error: false, folder: DataFolder);
            return false;
        }
    }

    /// <summary>Logs live under %LOCALAPPDATA% instead of cluttering the Desktop.</summary>
    private static string DataFolder => Path.GetDirectoryName(LogPath) ?? Path.GetTempPath();

    private static string BuildLogPath()
    {
        try
        {
            var dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NexusDebloater");
            Directory.CreateDirectory(dir);
            return Path.Combine(dir, "startup.log");
        }
        catch
        {
            return Path.Combine(Path.GetTempPath(), "nexus-startup.log");
        }
    }

    protected override void OnExit(ExitEventArgs e)
    {
        // Flush any debounced UI state before the process disappears.
        Services.AppState.Flush();
        base.OnExit(e);
    }

    private static string Dump(string tag, Exception ex)
    {
        var sb = new StringBuilder();
        sb.AppendLine(tag + " EXCEPTION:");
        for (Exception? i = ex; i != null; i = i.InnerException)
        {
            sb.AppendLine(i.GetType().Name + ": " + i.Message);
            if (i.StackTrace is not null) sb.AppendLine(i.StackTrace);
        }
        return sb.ToString();
    }

    private static void Trace(string msg)
    {
        try { File.AppendAllText(LogPath, $"[{DateTime.Now:o}] {msg}{Environment.NewLine}"); } catch { }
    }
}
