using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Windows;
using NexusDebloater.Services.Detection;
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

        try
        {
            _mainWin = new MainWindow();
            Trace("MainWindow constructed");
            _mainWin.Show();
            Trace("Show() OK");
        }
        catch (Exception ex)
        {
            Trace(Dump("CONSTRUCTION", ex));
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
