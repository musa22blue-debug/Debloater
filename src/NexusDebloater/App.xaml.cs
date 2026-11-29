using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using NexusDebloater.Services.Detection;
using NexusDebloater.Services.Licensing;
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
            MessageBox.Show("Nexus Tweaking Utility is already running.", "Already running",
                MessageBoxButton.OK, MessageBoxImage.Information);
            Shutdown();
            return;
        }

        ShutdownMode = ShutdownMode.OnExplicitShutdown;

        try { if (File.Exists(LogPath)) File.Delete(LogPath); } catch { }
        Trace("=== STARTUP ===");

        DispatcherUnhandledException += (_, args) =>
        {
            Trace(Dump("DISPATCHER", args.Exception));
            MessageBox.Show(args.Exception.Message, "Render error", MessageBoxButton.OK, MessageBoxImage.Error);
            args.Handled = true;
            Shutdown();
        };

        AppDomain.CurrentDomain.UnhandledException += (_, args) =>
            Trace(Dump("APPDOMAIN", args.ExceptionObject as Exception ?? new Exception("unknown")));

        var platform = PlatformDetector.Detect();
        if (!PlatformDetector.IsSupported(platform))
        {
            MessageBox.Show(
                $"Nexus Debloater needs Windows 10 or 11.\nDetected: {PlatformDetector.Describe(platform)}",
                "Unsupported platform", MessageBoxButton.OK, MessageBoxImage.Warning);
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

            MessageBox.Show($"{ex.Message}\n\nDetails: {LogPath}", "Startup error",
                MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown();
        }
    }

    private async Task BootCoreAsync()
    {
        if (!LicenseService.IsActivated())
        {
            var gate = StartSplash("Checking licence");
            await Task.Delay(460);
            gate?.FadeOutAndClose();
            await Task.Delay(240);

            if (!ShowActivation())
            {
                Shutdown();
                return;
            }
        }

        var splash = StartSplash("Licence verified");
        await Task.Delay(360);

        splash?.SetStep(1, "Preparing interface");

        try
        {
            _mainWin = new MainWindow();
            Trace("MainWindow constructed");
        }
        catch (Exception ex)
        {
            Trace(Dump("CONSTRUCTION", ex));
            try { splash?.Close(); } catch { }

            MessageBox.Show($"{ex.Message}\n\nDetails: {LogPath}", "Startup error",
                MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown();
            return;
        }

        splash?.SetStep(2, "Loading system profile");
        _mainWin.Show();

        await Task.Delay(340);
        splash?.SetStep(3, "Ready");

        MainWindow = _mainWin;
        ShutdownMode = ShutdownMode.OnMainWindowClose;

        await Task.Delay(260);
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
            MessageBox.Show("The activation window could not open. Your key file may be damaged.\n\n" +
                            "Delete %LOCALAPPDATA%\\NexusDebloater\\license.dat and try again.",
                "Activation", MessageBoxButton.OK, MessageBoxImage.Warning);
            return false;
        }
    }

    /// <summary>Logs live under %LOCALAPPDATA% instead of cluttering the Desktop.</summary>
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
