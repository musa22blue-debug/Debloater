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

        try { if (File.Exists(LogPath)) File.Delete(LogPath); } catch { }
        Trace("=== STARTUP ===");

        DispatcherUnhandledException += (_, args) =>
        {
            Trace(Dump("DISPATCHER", args.Exception));
            MessageBox.Show(args.Exception.Message, "Render error", MessageBoxButton.OK, MessageBoxImage.Error);
            args.Handled = true;
            Shutdown();
        };

        ShutdownMode = ShutdownMode.OnExplicitShutdown;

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
    /// Splash -> licence gate -> dashboard. Deliberately explicit about ordering so a
    /// cancelled activation never leaves a half-built window behind.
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
        SplashWindow? splash = null;
        try
        {
            splash = new SplashWindow();
            splash.Show();
            await Task.Delay(220);
        }
        catch (Exception ex)
        {
            Trace(Dump("SPLASH", ex));
        }

        splash?.SetStatus("Checking licence");
        await Task.Delay(160);

        if (!LicenseService.IsActivated())
        {
            try { splash?.Close(); } catch { }

            bool activated;
            try
            {
                var activation = new ActivationWindow();
                activated = activation.ShowDialog() == true;
            }
            catch (Exception ex)
            {
                Trace(Dump("ACTIVATION", ex));
                MessageBox.Show("The activation window could not open. Your key file may be damaged.\n\n" +
                                "Delete %LOCALAPPDATA%\\NexusDebloater\\license.dat and try again.",
                    "Activation", MessageBoxButton.OK, MessageBoxImage.Warning);
                activated = false;
            }

            if (!activated)
            {
                Shutdown();
                return;
            }
        }

        splash?.SetStatus("Building the dashboard");

        try
        {
            _mainWin = new MainWindow();
            Trace("MainWindow constructed");
            _mainWin.Show();
            MainWindow = _mainWin;
            ShutdownMode = ShutdownMode.OnMainWindowClose;
            splash?.FadeOutAndClose();
            Trace("Show() OK");
        }
        catch (Exception ex)
        {
            Trace(Dump("CONSTRUCTION", ex));
            try { splash?.Close(); } catch { }

            MessageBox.Show($"{ex.Message}\n\nDetails: {LogPath}", "Startup error",
                MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown();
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
