using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Win32;

namespace NexusDebloater.Services.Licensing;

/// <summary>
/// Activation state for this machine and this Windows user. The record is DPAPI
/// encrypted and contains a hash of the machine GUID, so copying the file to
/// another PC fails the check and prompts for a key there.
/// </summary>
public static class LicenseService
{
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("NexusDebloater.License.v1");

    private static string Folder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NexusDebloater");

    private static string RecordPath => Path.Combine(Folder, "license.dat");

    public static bool IsActivated()
    {
        try
        {
            if (!File.Exists(RecordPath)) return false;

            var plain = ProtectedData.Unprotect(File.ReadAllBytes(RecordPath), Entropy, DataProtectionScope.CurrentUser);
            var parts = Encoding.UTF8.GetString(plain).Split('|');

            if (parts.Length < 2) return false;
            if (!LicenseCodec.Validate(parts[0])) return false;
            return parts[1] == DeviceFingerprint();
        }
        catch
        {
            return false;
        }
    }

    /// <summary>Returns null on success, otherwise a message to show the user.</summary>
    public static string? Activate(string key)
    {
        if (!LicenseCodec.Validate(key))
            return "That key is not valid. Check for a missed or mistyped character.";

        try
        {
            Directory.CreateDirectory(Folder);

            var record = $"{LicenseCodec.Format(key)}|{DeviceFingerprint()}|{DateTime.UtcNow:o}";
            var encrypted = ProtectedData.Protect(Encoding.UTF8.GetBytes(record), Entropy, DataProtectionScope.CurrentUser);
            File.WriteAllBytes(RecordPath, encrypted);
            return null;
        }
        catch (Exception ex)
        {
            return "Key accepted, but it could not be saved: " + ex.Message;
        }
    }

    /// <summary>Short, stable id shown in the UI so a user can quote it for support.</summary>
    public static string DevicePreview => DeviceFingerprint()[..8];

    public static void Deactivate()
    {
        try { if (File.Exists(RecordPath)) File.Delete(RecordPath); } catch { }
    }

    public static string? ActivatedKey()
    {
        try
        {
            if (!File.Exists(RecordPath)) return null;
            var plain = ProtectedData.Unprotect(File.ReadAllBytes(RecordPath), Entropy, DataProtectionScope.CurrentUser);
            var parts = Encoding.UTF8.GetString(plain).Split('|');
            return parts.Length > 0 ? parts[0] : null;
        }
        catch
        {
            return null;
        }
    }

    private static string DeviceFingerprint()
    {
        var seed = MachineGuid() ?? Environment.MachineName;

        using var sha = SHA256.Create();
        var hash = sha.ComputeHash(Encoding.UTF8.GetBytes("nexus-device-v1|" + seed));
        return Convert.ToHexString(hash)[..16];
    }

    private static string? MachineGuid()
    {
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Cryptography");
            return key?.GetValue("MachineGuid")?.ToString();
        }
        catch
        {
            return null;
        }
    }
}
