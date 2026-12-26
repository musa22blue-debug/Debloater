using System;
using System.Diagnostics;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace NexusDebloater.Services;

public sealed record CommandResult(string Stdout, string Stderr, int ExitCode, bool TimedOut)
{
    public string FirstError
    {
        get
        {
            foreach (var text in new[] { Stderr, Stdout })
            {
                foreach (var line in text.Split('\n'))
                {
                    var trimmed = line.Trim();
                    if (trimmed.Length > 0) return trimmed.Length > 320 ? trimmed[..320] + "…" : trimmed;
                }
            }

            return "The command returned an error.";
        }
    }
}

/// <summary>
/// Small guarded process helper for documented read-only PowerShell queries and
/// supported Windows tools. Timeout kills the process tree; output is UTF-8.
/// </summary>
public static class CommandRunner
{
    public static Task<CommandResult> RunAsync(string fileName, string[] arguments, int timeoutMs,
        CancellationToken ct = default)
    {
        return Task.Run(() => Run(fileName, arguments, timeoutMs, ct), ct);
    }

    public static CommandResult Run(string fileName, string[] arguments, int timeoutMs,
        CancellationToken ct = default)
    {
        try
        {
            var psi = new ProcessStartInfo(fileName)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8
            };
            foreach (var argument in arguments) psi.ArgumentList.Add(argument);

            using var process = Process.Start(psi);
            if (process is null) return new CommandResult(string.Empty, "The process could not be created.", -1, false);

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
                return new CommandResult(string.Empty, string.Empty, -1, true);
            }

            return new CommandResult(stdout.GetAwaiter().GetResult(), stderr.GetAwaiter().GetResult(),
                process.ExitCode, false);
        }
        catch (Exception ex)
        {
            return new CommandResult(string.Empty, ex.Message, -1, false);
        }
    }

    public static Task<CommandResult> RunPowerShellAsync(string script, int timeoutMs,
        CancellationToken ct = default)
    {
        return RunAsync("powershell.exe",
            new[] { "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script },
            timeoutMs, ct);
    }

    public static void OpenShellTarget(string target)
    {
        Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
    }
}
