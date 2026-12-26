using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;
using NexusDebloater.Models;

namespace NexusDebloater.Services.Detection;

public sealed record UninstallOutcome(bool Success, string Message, string Detail);

/// <summary>
/// Read-only inventory of desktop applications (uninstall registry) and the
/// current user's Appx packages, plus a transparent uninstall workflow that
/// uses only the registered uninstaller or the documented Remove-AppxPackage
/// command. It never deletes application folders.
/// </summary>
public static class InstalledAppsService
{
    private static readonly SemaphoreSlim ScanGate = new(1, 1);
    private static readonly object CacheGate = new();
    private static AppInventory? _cached;

    public static AppInventory? Cached
    {
        get
        {
            lock (CacheGate) return _cached;
        }
    }

    public static void Invalidate()
    {
        lock (CacheGate) _cached = null;
    }

    public static async Task<AppInventory> ScanAsync(bool force = false, CancellationToken ct = default)
    {
        if (!force)
        {
            lock (CacheGate)
            {
                if (_cached is not null) return _cached;
            }
        }

        await ScanGate.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (!force)
            {
                lock (CacheGate)
                {
                    if (_cached is not null) return _cached;
                }
            }

            var result = await Task.Run(ScanCore, ct).ConfigureAwait(false);
            lock (CacheGate) _cached = result;
            return result;
        }
        finally
        {
            ScanGate.Release();
        }
    }

    private static AppInventory ScanCore()
    {
        var apps = new List<InstalledApp>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        string? registryError = null;
        string? packageError = null;

        try
        {
            ReadRegistryApps(Registry.CurrentUser, "HKCU", apps, seen);
            ReadRegistryApps(Registry.LocalMachine, "HKLM", apps, seen);
        }
        catch (Exception ex)
        {
            registryError = "Desktop app registry could not be fully read: " + ex.Message;
        }

        try
        {
            ReadStorePackages(apps, seen);
        }
        catch (Exception ex)
        {
            packageError = "Microsoft Store packages could not be read: " + ex.Message;
        }

        apps.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase));
        return new AppInventory(apps, DateTime.Now, registryError, packageError);
    }

    private static void ReadRegistryApps(RegistryKey root, string hiveLabel, List<InstalledApp> into,
        HashSet<string> seen)
    {
        var paths = new[]
        {
            @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
            @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall"
        };

        foreach (var path in paths)
        {
            using var rootKey = root.OpenSubKey(path);
            if (rootKey is null) continue;

            foreach (var name in rootKey.GetSubKeyNames())
            {
                try
                {
                    using var key = rootKey.OpenSubKey(name);
                    if (key is null) continue;

                    var displayName = Clean(key.GetValue("DisplayName")?.ToString());
                    if (displayName.Length == 0) continue;
                    if (IsUpdateEntry(displayName, key)) continue;
                    if (ToInt(key.GetValue("SystemComponent")) == 1) continue;
                    if (Clean(key.GetValue("ParentKeyName")?.ToString()).Length > 0) continue;
                    if (Clean(key.GetValue("ParentDisplayName")?.ToString()).Length > 0) continue;

                    var uninstall = Clean(key.GetValue("UninstallString")?.ToString());
                    var quiet = Clean(key.GetValue("QuietUninstallString")?.ToString());
                    var publisher = Clean(key.GetValue("Publisher")?.ToString());
                    var version = Clean(key.GetValue("DisplayVersion")?.ToString());
                    var location = Clean(key.GetValue("InstallLocation")?.ToString());

                    var dedupe = $"{displayName}|{version}|{publisher}|{uninstall}";
                    if (!seen.Add(dedupe)) continue;

                    var risk = ClassifyDesktop(displayName, publisher, uninstall);
                    var removable = risk != AppRisk.Protected && uninstall.Length > 0;
                    var riskReason = risk switch
                    {
                        AppRisk.Protected => "Runtime, security or Windows component. Removing it can break other software.",
                        AppRisk.Caution => "Optional desktop app. Removing it may affect related features or file types.",
                        _ => "Registered desktop uninstaller is available."
                    };

                    long? size = null;
                    var estimated = key.GetValue("EstimatedSize");
                    if (estimated is not null && long.TryParse(estimated.ToString(), out var kb) && kb > 0)
                        size = kb * 1024L;

                    into.Add(new InstalledApp
                    {
                        Id = $"reg:{hiveLabel}:{name}",
                        Name = displayName,
                        Publisher = publisher,
                        Version = version,
                        InstallLocation = location,
                        UninstallString = uninstall,
                        RegistryHive = hiveLabel,
                        RegistryPath = path + "\\" + name,
                        InstallDate = FormatInstallDate(Clean(key.GetValue("InstallDate")?.ToString())),
                        Source = AppSource.Desktop,
                        Risk = risk,
                        IsRemovable = removable,
                        SizeBytes = size,
                        RiskReason = riskReason,
                        Category = IsPreinstalledMicrosoft(displayName, publisher) ? "Windows app" : "User software"
                    });
                }
                catch
                {
                    // One unreadable key never hides the rest of the inventory.
                }
            }
        }
    }

    private static void ReadStorePackages(List<InstalledApp> into, HashSet<string> seen)
    {
        var script =
            "[Console]::OutputEncoding=[Text.Encoding]::UTF8; " +
            "Get-AppxPackage | Where-Object { -not $_.IsFramework } | ForEach-Object { " +
            "[pscustomobject]@{ Name=$_.Name; FullName=$_.PackageFullName; Publisher=[string]$_.PublisherDisplayName; " +
            "Version=[string]$_.Version; Location=[string]$_.InstallLocation } } | ConvertTo-Json -Compress -Depth 2";

        var result = RunProcess("powershell.exe",
            new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script },
            15000, CancellationToken.None);

        if (result.TimedOut) throw new InvalidOperationException("The package scan timed out.");
        if (string.IsNullOrWhiteSpace(result.Stdout)) throw new InvalidOperationException("PowerShell returned no package data.");

        var text = result.Stdout.Trim();
        if (text.StartsWith("["))
        {
            using var doc = JsonDocument.Parse(text);
            foreach (var item in doc.RootElement.EnumerateArray()) AddPackage(item, into, seen);
        }
        else if (text.StartsWith("{"))
        {
            using var doc = JsonDocument.Parse(text);
            AddPackage(doc.RootElement, into, seen);
        }
    }

    private static void AddPackage(JsonElement item, List<InstalledApp> into, HashSet<string> seen)
    {
        var name = Property(item, "Name");
        var fullName = Property(item, "FullName");
        if (name.Length == 0 || fullName.Length == 0) return;
        if (!seen.Add("appx:" + fullName)) return;

        var publisher = Property(item, "Publisher");
        var version = Property(item, "Version");
        var location = Property(item, "Location");
        var protectedPackage = IsProtectedPackage(name);
        var risk = protectedPackage ? AppRisk.Protected : AppRisk.Caution;

        into.Add(new InstalledApp
        {
            Id = "appx:" + fullName,
            Name = FriendlyPackageName(name),
            Publisher = string.IsNullOrWhiteSpace(publisher) ? "Package publisher not recorded" : publisher,
            Version = version,
            InstallLocation = location,
            PackageFullName = fullName,
            Source = AppSource.Store,
            Risk = risk,
            IsRemovable = !protectedPackage,
            IsSystemComponent = protectedPackage,
            RiskReason = protectedPackage
                ? "Windows shell, Store or security package. Nexus will not remove it."
                : "Optional Store package. It may be reinstalled from Microsoft Store.",
            Category = "Store package"
        });
    }

    private static string Property(JsonElement item, string name)
    {
        if (!item.TryGetProperty(name, out var value)) return string.Empty;
        return value.ValueKind switch
        {
            JsonValueKind.String => value.GetString()?.Trim() ?? string.Empty,
            JsonValueKind.Number => value.ToString(),
            _ => string.Empty
        };
    }

    // ------------------------------------------------------------------ uninstall --

    public static async Task<UninstallOutcome> UninstallAsync(InstalledApp app, CancellationToken ct = default)
    {
        if (!app.IsRemovable || app.Risk == AppRisk.Protected)
            return new UninstallOutcome(false, "Nexus will not remove this item.",
                "It is marked protected because it is a Windows, security or shared runtime component.");

        return app.Source == AppSource.Store
            ? await RemoveStorePackageAsync(app, ct).ConfigureAwait(false)
            : await RunRegisteredUninstallerAsync(app, ct).ConfigureAwait(false);
    }

    private static async Task<UninstallOutcome> RemoveStorePackageAsync(InstalledApp app, CancellationToken ct)
    {
        var escaped = app.PackageFullName.Replace("'", "''");
        var script =
            "$ErrorActionPreference='Stop'; try { Remove-AppxPackage -Package '" + escaped +
            "' -ErrorAction Stop; Write-Output 'REMOVE_OK' } catch { Write-Error $_.Exception.Message; exit 1 }";

        var run = await Task.Run(() => RunProcess("powershell.exe",
            new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script },
            120000, ct), ct).ConfigureAwait(false);

        if (run.TimedOut)
            return new UninstallOutcome(false, "The package removal timed out.",
                "Windows did not finish removing the package within two minutes. Refresh the inventory to check its state.");

        if (run.ExitCode != 0 || !run.Stdout.Contains("REMOVE_OK", StringComparison.Ordinal))
        {
            var why = FirstLine(run.Stderr, run.Stdout, "Remove-AppxPackage returned an error.");
            return new UninstallOutcome(false, "Windows could not remove the package.", why);
        }

        var present = await IsPackageStillPresentAsync(app, ct).ConfigureAwait(false);
        if (present == true)
            return new UninstallOutcome(false, "The removal command ran, but Windows still lists this package.",
                "Refresh the inventory. Another user account or a pending update may be keeping the package registered.");

        Invalidate();
        return new UninstallOutcome(true, "Package removed.",
            present == false
                ? "Verified: the package is no longer present for this user."
                : "The package was removed. The follow-up verification could not run; refresh to confirm.");
    }

    private static async Task<bool?> IsPackageStillPresentAsync(InstalledApp app, CancellationToken ct)
    {
        var escaped = app.PackageFullName.Replace("'", "''");
        var script =
            "$p = Get-AppxPackage -PackageTypeFilter Main,Bundle | Where-Object { $_.PackageFullName -eq '" +
            escaped + "' } | Select-Object -First 1 -ExpandProperty PackageFullName; if ($p) { 'PRESENT' } else { 'GONE' }";

        var run = await Task.Run(() => RunProcess("powershell.exe",
            new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script },
            20000, ct), ct).ConfigureAwait(false);

        if (run.TimedOut) return null;
        if (run.Stdout.Contains("GONE", StringComparison.OrdinalIgnoreCase)) return false;
        if (run.Stdout.Contains("PRESENT", StringComparison.OrdinalIgnoreCase)) return true;
        return null;
    }

    private static async Task<UninstallOutcome> RunRegisteredUninstallerAsync(InstalledApp app, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(app.UninstallString))
            return new UninstallOutcome(false, "No uninstaller is registered for this app.",
                "Windows does not list an uninstall command, so Nexus cannot remove it safely.");

        var uninstall = Environment.ExpandEnvironmentVariables(app.UninstallString.Trim());

        if (uninstall.Contains("msiexec", StringComparison.OrdinalIgnoreCase))
        {
            var match = Regex.Match(uninstall, @"\{[0-9A-Fa-f\-]{36}\}");
            if (!match.Success)
                return new UninstallOutcome(false, "The MSI product code could not be read.",
                    "The uninstall command is malformed, so Nexus will not run it.");

            var msiResult = await Task.Run(() => RunProcess("msiexec.exe",
                new[] { "/x", match.Value, "/passive", "/norestart" }, 480000, ct, visible: true), ct).ConfigureAwait(false);
            if (msiResult.TimedOut)
                return new UninstallOutcome(false, "The Windows Installer uninstall timed out.",
                    "The official MSI uninstaller was still running after eight minutes. Check Programs and Features.");

            if (msiResult.ExitCode != 0 && msiResult.ExitCode != 3010)
                return new UninstallOutcome(false, "Windows Installer could not complete the uninstall.",
                    $"msiexec exit code {msiResult.ExitCode}: {MsiMessage(msiResult.ExitCode)}");

            var gone = await WaitForRegistryRemovalAsync(app, 20, ct).ConfigureAwait(false);
            Invalidate();
            return gone
                ? new UninstallOutcome(true, "Application uninstalled.",
                    msiResult.ExitCode == 3010
                        ? "Verified: the uninstall entry is gone. Windows requested a restart to finish cleanup."
                        : "Verified: the registered uninstall entry is gone.")
                : new UninstallOutcome(false, "Windows Installer finished, but the app is still registered.",
                    "The uninstall entry is still present. Refresh the inventory; a restart or the vendor's repair tool may be needed.");
        }

        var (exe, arguments) = SplitCommand(uninstall);
        if (exe.Length == 0)
            return new UninstallOutcome(false, "The registered uninstall command could not be parsed.",
                "Nexus does not guess or force-delete application folders.");

        var resolved = ResolveExecutable(exe);
        var result = resolved is null
            ? await RunCommandShellAsync(uninstall, ct).ConfigureAwait(false)
            : await RunVisibleExecutableAsync(resolved, arguments, ct).ConfigureAwait(false);

        if (result.TimedOut)
            return new UninstallOutcome(false, "The uninstaller timed out.",
                "The application's own uninstaller was still open after eight minutes. Complete or close it, then refresh.");
        if (result.StartError is not null)
            return new UninstallOutcome(false, "The uninstaller could not start.", result.StartError);
        if (result.ExitCode != 0)
            return new UninstallOutcome(false, "The uninstaller reported an error.",
                $"The application's uninstaller exited with code {result.ExitCode}.");

        var removed = await WaitForRegistryRemovalAsync(app, 20, ct).ConfigureAwait(false);
        Invalidate();
        return removed
            ? new UninstallOutcome(true, "Application uninstalled.",
                "Verified: the registered uninstall entry is gone.")
            : new UninstallOutcome(false, "The uninstaller finished, but Windows still lists the app.",
                "No folder was deleted. Refresh the inventory, or finish the vendor's uninstaller if it is still open.");
    }

    private static async Task<bool> WaitForRegistryRemovalAsync(InstalledApp app, int seconds, CancellationToken ct)
    {
        for (var i = 0; i < seconds; i++)
        {
            if (!IsRegistryEntryPresent(app)) return true;
            try
            {
                await Task.Delay(1000, ct).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                return false;
            }
        }

        return !IsRegistryEntryPresent(app);
    }

    private static bool IsRegistryEntryPresent(InstalledApp app)
    {
        try
        {
            var root = app.RegistryHive == "HKLM" ? Registry.LocalMachine : Registry.CurrentUser;
            using var key = root.OpenSubKey(app.RegistryPath);
            return key?.GetValue("DisplayName") is not null;
        }
        catch
        {
            return false;
        }
    }

    private static (string Exe, string Args) SplitCommand(string command)
    {
        var text = command.Trim();
        string exe;
        string args;

        if (text.StartsWith("\""))
        {
            var end = text.IndexOf('"', 1);
            if (end < 0) return (string.Empty, string.Empty);
            exe = text[1..end];
            args = text[(end + 1)..].Trim();
        }
        else
        {
            var match = Regex.Match(text, @"^(.*?\.exe)(\s|$)", RegexOptions.IgnoreCase);
            if (!match.Success) return (string.Empty, string.Empty);
            exe = match.Groups[1].Value.Trim();
            args = text[match.Groups[1].Length..].Trim();
        }

        return (Environment.ExpandEnvironmentVariables(exe.Trim()), args);
    }

    private static string? ResolveExecutable(string exe)
    {
        try
        {
            if (Path.IsPathRooted(exe)) return File.Exists(exe) ? exe : null;
            var system = Path.Combine(Environment.SystemDirectory, exe);
            if (File.Exists(system)) return system;
            var windows = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), exe);
            if (File.Exists(windows)) return windows;
            return exe;
        }
        catch
        {
            return null;
        }
    }

    private static Task<RunResult> RunVisibleExecutableAsync(string exe, string args, CancellationToken ct)
    {
        return Task.Run(async () =>
        {
            try
            {
                var psi = new ProcessStartInfo(exe)
                {
                    Arguments = args,
                    UseShellExecute = true,
                    WorkingDirectory = SafeWorkingDirectory(exe)
                };
                using var process = Process.Start(psi);
                if (process is null) return new RunResult(-1, false, false, "The process could not be created.");

                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeout.CancelAfter(TimeSpan.FromMinutes(8));
                try
                {
                    await process.WaitForExitAsync(timeout.Token).ConfigureAwait(false);
                    return new RunResult(process.ExitCode, false, false, null);
                }
                catch (OperationCanceledException)
                {
                    return new RunResult(-1, true, false, null);
                }
            }
            catch (Exception ex)
            {
                return new RunResult(-1, false, false, ex.Message);
            }
        }, ct);
    }

    private static Task<RunResult> RunCommandShellAsync(string command, CancellationToken ct)
    {
        return Task.Run(() =>
        {
            try
            {
                var psi = new ProcessStartInfo("cmd.exe")
                {
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                psi.ArgumentList.Add("/d");
                psi.ArgumentList.Add("/s");
                psi.ArgumentList.Add("/c");
                psi.ArgumentList.Add("\"" + command + "\"");

                using var process = Process.Start(psi);
                if (process is null) return new RunResult(-1, false, false, "The command shell could not be created.");

                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeout.CancelAfter(TimeSpan.FromMinutes(8));
                try
                {
                    process.WaitForExitAsync(timeout.Token).GetAwaiter().GetResult();
                    return new RunResult(process.ExitCode, false, false, null);
                }
                catch (OperationCanceledException)
                {
                    return new RunResult(-1, true, false, null);
                }
            }
            catch (Exception ex)
            {
                return new RunResult(-1, false, false, ex.Message);
            }
        }, ct);
    }

    private static string SafeWorkingDirectory(string exe)
    {
        try
        {
            return Path.GetDirectoryName(exe) is { Length: > 0 } dir && Directory.Exists(dir)
                ? dir
                : Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        }
        catch
        {
            return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        }
    }

    private static string MsiMessage(int code) => code switch
    {
        1602 => "the user cancelled the installation.",
        1603 => "a fatal error occurred during installation.",
        1618 => "another installation is already in progress.",
        1619 => "the installation package could not be opened.",
        1638 => "another version of this product is already installed.",
        _ => "see the Windows Installer error code for details."
    };

    // ------------------------------------------------------------------ helpers --

    private static readonly Regex KbPattern = new(@"^KB\d{6,8}$", RegexOptions.IgnoreCase);

    private static bool IsUpdateEntry(string displayName, RegistryKey key)
    {
        if (KbPattern.IsMatch(displayName.Trim())) return true;
        var release = Clean(key.GetValue("ReleaseType")?.ToString());
        return release.Contains("Update", StringComparison.OrdinalIgnoreCase) ||
               release.Contains("Hotfix", StringComparison.OrdinalIgnoreCase) ||
               release.Contains("Security Update", StringComparison.OrdinalIgnoreCase);
    }

    private static AppRisk ClassifyDesktop(string name, string publisher, string uninstall)
    {
        if (uninstall.Length == 0) return AppRisk.Caution;
        if (IsProtectedName(name)) return AppRisk.Protected;
        if (name.Contains("Microsoft Edge", StringComparison.OrdinalIgnoreCase)) return AppRisk.Caution;
        if (publisher.Contains("Microsoft", StringComparison.OrdinalIgnoreCase)) return AppRisk.Caution;
        return AppRisk.Safe;
    }

    private static bool IsProtectedName(string name)
    {
        var protectedTerms = new[]
        {
            "Windows Security", "Microsoft Defender", "Windows Defender", "Security Health",
            "WebView2 Runtime", ".NET Runtime", ".NET Desktop Runtime", "ASP.NET Core Runtime",
            "Visual C++", "Windows Subsystem for Linux", "Windows Subsystem for Android",
            "Microsoft Update Health Tools", "Windows Driver Package", "Microsoft Visual C++"
        };
        foreach (var term in protectedTerms)
            if (name.Contains(term, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    private static bool IsPreinstalledMicrosoft(string name, string publisher) =>
        publisher.Contains("Microsoft", StringComparison.OrdinalIgnoreCase) &&
        !name.Contains("Edge", StringComparison.OrdinalIgnoreCase);

    private static bool IsProtectedPackage(string name)
    {
        var exact = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "Microsoft.WindowsStore", "Microsoft.StorePurchaseApp", "Microsoft.DesktopAppInstaller",
            "Microsoft.Windows.ShellExperienceHost", "Microsoft.Windows.StartMenuExperienceHost",
            "Microsoft.Windows.Search", "Microsoft.Windows.SecHealthUI", "Microsoft.SecHealthUI",
            "Microsoft.AAD.BrokerPlugin", "Microsoft.AccountsControl", "Microsoft.LockApp",
            "Microsoft.Windows.SecureAssessmentBrowser", "Microsoft.AsyncTextService",
            "Microsoft.Services.Store.Engagement", "Microsoft.Windows.Cortana"
        };
        if (exact.Contains(name)) return true;
        return name.StartsWith("Microsoft.UI.Xaml", StringComparison.OrdinalIgnoreCase) ||
               name.StartsWith("Microsoft.VCLibs", StringComparison.OrdinalIgnoreCase) ||
               name.StartsWith("Microsoft.NET.Native", StringComparison.OrdinalIgnoreCase) ||
               name.StartsWith("Microsoft.WindowsAppRuntime", StringComparison.OrdinalIgnoreCase) ||
               name.StartsWith("Microsoft.Windows.Shell", StringComparison.OrdinalIgnoreCase) ||
               name.Contains("Defender", StringComparison.OrdinalIgnoreCase) ||
               name.Contains("SecHealth", StringComparison.OrdinalIgnoreCase);
    }

    private static string FriendlyPackageName(string name)
    {
        // Keep the package name as discovered. Known shell prefixes are readable
        // as-is without inventing a marketing title that may not match the package.
        return name.Replace(".", " · ");
    }

    private static string Clean(string? value) => value?.Trim() ?? string.Empty;

    private static int ToInt(object? value) =>
        value is not null && int.TryParse(value.ToString(), out var parsed) ? parsed : 0;

    private static string FormatInstallDate(string raw)
    {
        if (raw.Length != 8 || !DateTime.TryParseExact(raw, "yyyyMMdd", null,
                System.Globalization.DateTimeStyles.None, out var date))
            return string.Empty;
        return date.ToString("dd MMM yyyy");
    }

    private static string FirstLine(string stderr, string stdout, string fallback)
    {
        foreach (var text in new[] { stderr, stdout })
        {
            foreach (var line in text.Split('\n'))
            {
                var trimmed = line.Trim();
                if (trimmed.Length > 0) return trimmed.Length > 320 ? trimmed[..320] + "…" : trimmed;
            }
        }

        return fallback;
    }

    private sealed record RunResult(int ExitCode, bool TimedOut, bool Visible, string? StartError);

    private sealed record ProcessResult(string Stdout, string Stderr, int ExitCode, bool TimedOut);

    private static ProcessResult RunProcess(string fileName, string[] arguments, int timeoutMs,
        CancellationToken ct, bool visible = false)
    {
        try
        {
            var psi = new ProcessStartInfo(fileName)
            {
                UseShellExecute = false,
                CreateNoWindow = !visible,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            foreach (var argument in arguments) psi.ArgumentList.Add(argument);

            using var process = Process.Start(psi);
            if (process is null) return new ProcessResult(string.Empty, "Process could not start.", -1, false);

            try { process.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }

            var stdout = process.StandardOutput.ReadToEndAsync(CancellationToken.None);
            var stderr = process.StandardError.ReadToEndAsync(CancellationToken.None);

            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(timeoutMs);
            try
            {
                process.WaitForExitAsync(timeout.Token).GetAwaiter().GetResult();
            }
            catch (OperationCanceledException)
            {
                try { process.Kill(entireProcessTree: true); } catch { }
                return new ProcessResult(string.Empty, string.Empty, -1, true);
            }

            return new ProcessResult(stdout.GetAwaiter().GetResult(), stderr.GetAwaiter().GetResult(),
                process.ExitCode, false);
        }
        catch (Exception ex)
        {
            return new ProcessResult(string.Empty, ex.Message, -1, false);
        }
    }
}
