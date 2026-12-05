using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace NexusDebloater.Services.Updates;

/// <summary>
/// Result of one look at the repository's published releases. Nothing here is
/// invented: if GitHub cannot be reached the <see cref="Error"/> says why and
/// the app keeps running on the build it already has.
/// </summary>
public sealed class UpdateCheck
{
    public UpdateCheck(Version current, Version? latest, string? tag, string? notes,
        string? downloadUrl, string? checksumUrl, string? pageUrl, string? error,
        bool unpublished = false)
    {
        Current = current;
        Latest = latest;
        Tag = tag;
        Notes = notes;
        DownloadUrl = downloadUrl;
        ChecksumUrl = checksumUrl;
        PageUrl = pageUrl;
        Error = error;
        Unpublished = unpublished;
    }

    public Version Current { get; }
    public Version? Latest { get; }
    public string? Tag { get; }
    public string? Notes { get; }
    public string? DownloadUrl { get; }
    public string? ChecksumUrl { get; }
    public string? PageUrl { get; }
    public string? Error { get; }

    /// <summary>GitHub answered 404: Nexus has no published release at all.
    /// That is a normal state while the app is being polished, not a failure.</summary>
    public bool Unpublished { get; }

    public bool HasUpdate => Latest is not null && Latest > Current;
    public bool CanInstall => HasUpdate && !string.IsNullOrWhiteSpace(DownloadUrl);
}

/// <summary>
/// Checks the repository's latest GitHub release, downloads its Windows zip and
/// hands the swap to a small PowerShell helper so the running executable is not
/// asked to overwrite itself.
/// </summary>
public static class UpdateService
{
    private const string Owner = "musa22blue-debug";
    private const string Repo = "Debloater";
    private const string LatestReleaseUrl = "https://api.github.com/repos/" + Owner + "/" + Repo + "/releases/latest";
    private const string ReleasesPage = "https://github.com/" + Owner + "/" + Repo + "/releases/latest";

    private static readonly Lazy<HttpClient> Client = new(BuildClient);

    /// <summary>Version of the build that is running right now.</summary>
    public static Version Current => AppInfo.Version;

    public static string CurrentText => AppInfo.VersionText;

    private static HttpClient BuildClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(25) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("NexusDebloater/" + CurrentText);
        client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
        return client;
    }

    private static string UpdateFolder
    {
        get
        {
            var folder = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "NexusDebloater",
                "updates");
            Directory.CreateDirectory(folder);
            return folder;
        }
    }

    public static async Task<UpdateCheck> CheckAsync(CancellationToken token = default)
    {
        try
        {
            using var response = await Client.Value
                .GetAsync(LatestReleaseUrl, HttpCompletionOption.ResponseHeadersRead, token)
                .ConfigureAwait(false);

            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                return new UpdateCheck(Current, null, null, null, null, null, null, null, true);
            }

            if (!response.IsSuccessStatusCode)
            {
                return new UpdateCheck(Current, null, null, null, null, null, ReleasesPage,
                    $"GitHub answered {(int)response.StatusCode}. Try again in a moment.");
            }

            var json = await response.Content.ReadAsStringAsync(token).ConfigureAwait(false);
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;

            var tag = root.TryGetProperty("tag_name", out var tagElement) ? tagElement.GetString() : null;
            var notes = root.TryGetProperty("body", out var bodyElement) ? bodyElement.GetString() : null;
            var page = root.TryGetProperty("html_url", out var pageElement) ? pageElement.GetString() : ReleasesPage;
            var latest = ParseVersion(tag);

            string? download = null;
            string? checksum = null;
            if (root.TryGetProperty("assets", out var assets) && assets.ValueKind == JsonValueKind.Array)
            {
                foreach (var asset in assets.EnumerateArray())
                {
                    var name = asset.TryGetProperty("name", out var nameElement) ? nameElement.GetString() : null;
                    if (name is null) continue;
                    if (!asset.TryGetProperty("browser_download_url", out var urlElement)) continue;

                    if (name.EndsWith(".zip", StringComparison.OrdinalIgnoreCase) && download is null)
                        download = urlElement.GetString();
                    else if (string.Equals(name, "checksum.txt", StringComparison.OrdinalIgnoreCase))
                        checksum = urlElement.GetString();
                }
            }

            if (latest is null)
            {
                return new UpdateCheck(Current, null, tag, notes, download, checksum, page,
                    "The newest release tag could not be read.");
            }

            return new UpdateCheck(Current, latest, tag, notes, download, checksum, page, null);
        }
        catch (OperationCanceledException)
        {
            return new UpdateCheck(Current, null, null, null, null, null, ReleasesPage,
                "The update check timed out. Check your connection and try again.");
        }
        catch (Exception ex)
        {
            return new UpdateCheck(Current, null, null, null, null, null, ReleasesPage,
                "Could not reach GitHub: " + ex.Message);
        }
    }

    public static async Task<string> DownloadAsync(UpdateCheck check, IProgress<double>? progress,
        CancellationToken token = default)
    {
        if (!check.CanInstall || string.IsNullOrWhiteSpace(check.DownloadUrl))
            throw new InvalidOperationException("No downloadable update is available.");

        var folder = Path.Combine(UpdateFolder, check.Tag ?? check.Latest!.ToString(3));
        Directory.CreateDirectory(folder);
        var target = Path.Combine(folder, "NexusDebloater-win-x64.zip");

        using var response = await Client.Value
            .GetAsync(check.DownloadUrl, HttpCompletionOption.ResponseHeadersRead, token)
            .ConfigureAwait(false);
        response.EnsureSuccessStatusCode();

                var total = response.Content.Headers.ContentLength ?? -1L;
        await using var input = await response.Content.ReadAsStreamAsync(token).ConfigureAwait(false);

        await using (var output = new FileStream(target, FileMode.Create, FileAccess.Write, FileShare.None, 81920, true))
        {
            var buffer = new byte[81920];
            long written = 0;
            int read;

            while ((read = await input.ReadAsync(buffer.AsMemory(), token).ConfigureAwait(false)) > 0)
            {
                await output.WriteAsync(buffer.AsMemory(0, read), token).ConfigureAwait(false);
                written += read;
                if (total > 0) progress?.Report(Math.Min(1d, (double)written / total));
            }
        }

        await VerifyChecksumAsync(check, target, token).ConfigureAwait(false);
        return target;
    }

    /// <summary>
    /// The release workflow publishes the SHA-256 of the package next to it.
    /// A mismatch stops the install; a release without a readable .zip checksum
    /// (older releases) is allowed through, because TLS already carried it.
    /// </summary>
    private static async Task VerifyChecksumAsync(UpdateCheck check, string file, CancellationToken token)
    {
        if (string.IsNullOrWhiteSpace(check.ChecksumUrl)) return;

        string text;
        try
        {
            text = await Client.Value.GetStringAsync(check.ChecksumUrl, token).ConfigureAwait(false);
        }
        catch
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(text) || text.IndexOf(".zip", StringComparison.OrdinalIgnoreCase) < 0) return;

        var match = Regex.Match(text, "\\b[0-9a-fA-F]{64}\\b");
        if (!match.Success) return;

        string actual;
        await using (var stream = File.OpenRead(file))
        {
            using var sha = SHA256.Create();
            var hash = await sha.ComputeHashAsync(stream, token).ConfigureAwait(false);
            actual = Convert.ToHexString(hash);
        }

        if (!string.Equals(actual, match.Value, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException(
                "The downloaded package failed its SHA-256 check, so nothing was installed. Try again.");
    }

    public static string Stage(string zipPath, UpdateCheck check)
    {
        var version = check.Tag ?? check.Latest?.ToString(3) ?? "update";
        var stage = Path.Combine(UpdateFolder, version + "-staged");

        if (Directory.Exists(stage)) Directory.Delete(stage, true);
        Directory.CreateDirectory(stage);
        ZipFile.ExtractToDirectory(zipPath, stage, overwriteFiles: true);

        if (File.Exists(Path.Combine(stage, "NexusDebloater.exe"))) return stage;

        // Tolerate an archive that kept its top-level folder.
        var nested = Directory.GetDirectories(stage);
        if (nested.Length == 1 && File.Exists(Path.Combine(nested[0], "NexusDebloater.exe")))
            return nested[0];

        throw new InvalidOperationException("The downloaded archive does not contain NexusDebloater.exe.");
    }

    /// <summary>
    /// Writes a small helper that waits for this process to exit, copies the
    /// staged build over the application folder and restarts Nexus. Returns
    /// false with a reason when the folder cannot be written.
    /// </summary>
    public static bool TryStartApplier(string stagedDir, string? expectedVersion, out string message)
    {
        message = string.Empty;

        try
        {
            var appDir = AppContext.BaseDirectory;
            if (string.IsNullOrWhiteSpace(appDir))
            {
                message = "The application folder could not be resolved.";
                return false;
            }

            appDir = appDir.TrimEnd(Path.DirectorySeparatorChar);

            try
            {
                var probe = Path.Combine(appDir, ".nexus-write-test");
                File.WriteAllText(probe, "1");
                File.Delete(probe);
            }
            catch
            {
                message = "Nexus runs from a read-only folder, so it cannot replace its own files.";
                return false;
            }

            var expected = expectedVersion ?? AppInfo.VersionText;
            var helper = Path.Combine(Path.GetTempPath(), "nexus-update-" + Guid.NewGuid().ToString("N") + ".ps1");
            var lines = new[]
            {
                "$ErrorActionPreference = 'SilentlyContinue'",
                "$src = '" + stagedDir.Replace("'", "''") + "'",
                "$dst = '" + appDir.Replace("'", "''") + "'",
                "$expected = '" + expected.Replace("'", "''") + "'",
                "$targetPid = " + Environment.ProcessId,
                "while (Get-Process -Id $targetPid -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 400 }",
                "Start-Sleep -Milliseconds 500",
                "$copied = $false",
                "for ($i = 0; $i -lt 15; $i++) {",
                "    robocopy $src $dst /E /NFL /NDL /NJH /NJS /NP | Out-Null",
                "    $code = $LASTEXITCODE",
                "    $exe = Join-Path $dst 'NexusDebloater.exe'",
                "    if ($code -lt 8 -and (Test-Path -LiteralPath $exe)) {",
                "        $stamp = (Get-Item -LiteralPath $exe).VersionInfo.FileVersion",
                "        if ($stamp -and $stamp.StartsWith($expected)) { $copied = $true; break }",
                "    }",
                "    Start-Sleep -Milliseconds 800",
                "}",
                "if ($copied) {",
                "    Start-Process -FilePath (Join-Path $dst 'NexusDebloater.exe') -WorkingDirectory $dst",
                "    Start-Sleep -Seconds 4",
                "    if (-not (Get-Process -Name 'NexusDebloater' -ErrorAction SilentlyContinue)) {",
                "        Add-Type -AssemblyName PresentationFramework",
                "        [System.Windows.MessageBox]::Show('The update was installed but Nexus did not restart. Open NexusDebloater.exe in: ' + $dst, 'Nexus update', 'OK', 'Warning') | Out-Null",
                "    }",
                "    Remove-Item -LiteralPath (Split-Path -Parent $src) -Recurse -Force",
                "}",
                "else {",
                "    Add-Type -AssemblyName PresentationFramework",
                "    [System.Windows.MessageBox]::Show('Nexus could not replace its own files, so the previous build was left in place. Close every Nexus window and run Run-Nexus.cmd from the repository.', 'Nexus update', 'OK', 'Warning') | Out-Null",
                "    Start-Process -FilePath (Join-Path $dst 'NexusDebloater.exe') -WorkingDirectory $dst",
                "}",
                "Remove-Item -LiteralPath $PSCommandPath -Force"
            };

            File.WriteAllLines(helper, lines, new UTF8Encoding(true));

            var start = new ProcessStartInfo("powershell.exe")
            {
                UseShellExecute = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                Arguments = "-NoProfile -NoLogo -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + helper + "\""
            };

            Process.Start(start);
            message = "The update helper is running.";
            return true;
        }
        catch (Exception ex)
        {
            message = ex.Message;
            return false;
        }
    }

    private static Version? ParseVersion(string? tag)
    {
        if (string.IsNullOrWhiteSpace(tag)) return null;

        var text = tag.Trim().TrimStart('v', 'V');

        var dash = text.IndexOf('-');
        if (dash > 0) text = text.Substring(0, dash);

        var plus = text.IndexOf('+');
        if (plus > 0) text = text.Substring(0, plus);

        if (!Version.TryParse(text, out var parsed)) return null;
        return parsed.Build < 0 ? new Version(parsed.Major, parsed.Minor, 0) : parsed;
    }
}
