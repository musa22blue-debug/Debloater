using System;
using System.Linq;
using System.Security.Cryptography;
using System.Text;

namespace NexusDebloater.Services.Licensing;

/// <summary>
/// Key format and signature check. Pure managed code with no Windows dependency so
/// the supplier-side generator can compile the exact same file.
///
/// A key is 25 Crockford-base32 characters: 20 characters of payload plus a
/// 5-character tag derived from HMAC-SHA256(secret, payload). The secret lives in
/// the binary, so this stops typo'd and hand-made keys, not a determined reverse
/// engineer. Seat limits would need a server; this is deliberately offline.
/// </summary>
public static class LicenseCodec
{
    private const string Alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    private const int PayloadLength = 20;
    private const int TagLength = 5;
    private const string Prefix = "nexus-license-v1|";

    private static readonly byte[] Secret = Convert.FromBase64String("eqmY8JmjSk5HW3GCwL7kzZY4U+dPQgQ2epzgAoldfVc=");

    public static string Normalize(string? input) =>
        new((input ?? string.Empty).Where(char.IsLetterOrDigit).Select(char.ToUpperInvariant).ToArray());

    public static string Format(string normalized)
    {
        var n = Normalize(normalized);
        if (n.Length != PayloadLength + TagLength) return n;
        return string.Join('-', Enumerable.Range(0, 5).Select(i => n.Substring(i * 5, 5)));
    }

    public static bool Validate(string? key)
    {
        var n = Normalize(key);
        if (n.Length != PayloadLength + TagLength) return false;
        if (n.Any(c => !Alphabet.Contains(c))) return false;

        var payload = n[..PayloadLength];
        var tag = n[PayloadLength..];
        return FixedEquals(tag, Tag(payload));
    }

    public static string Tag(string payload)
    {
        using var hmac = new HMACSHA256(Secret);
        var mac = hmac.ComputeHash(Encoding.ASCII.GetBytes(Prefix + payload));

        var bits = (uint)(mac[0] << 24 | mac[1] << 16 | mac[2] << 8 | mac[3]) & 0x01FFFFFF;
        var chars = new char[TagLength];
        for (var i = TagLength - 1; i >= 0; i--)
        {
            chars[i] = Alphabet[(int)(bits & 31)];
            bits >>= 5;
        }

        return new string(chars);
    }

    /// <summary>Supplier side only: mints a new signed key.</summary>
    public static string CreateKey()
    {
        var payload = new char[PayloadLength];
        for (var i = 0; i < PayloadLength; i++)
            payload[i] = Alphabet[RandomNumberGenerator.GetInt32(Alphabet.Length)];

        var body = new string(payload);
        return Format(body + Tag(body));
    }

    private static bool FixedEquals(string a, string b)
    {
        if (a.Length != b.Length) return false;
        var diff = 0;
        for (var i = 0; i < a.Length; i++) diff |= a[i] ^ b[i];
        return diff == 0;
    }
}
