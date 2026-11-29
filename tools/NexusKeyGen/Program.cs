using NexusDebloater.Services.Licensing;

var exitCode = 0;

if (args.Length >= 2 && args[0] == "--verify")
{
    var ok = LicenseCodec.Validate(args[1]);
    Console.WriteLine($"{args[1]} -> {(ok ? "VALID" : "INVALID")}");
    exitCode = ok ? 0 : 1;
}
else
{
    var count = args.Length > 0 && int.TryParse(args[0], out var n) ? n : 5;
    for (var i = 0; i < count; i++)
    {
        var key = LicenseCodec.CreateKey();
        Console.WriteLine($"{key}  ({(LicenseCodec.Validate(key) ? "valid" : "BROKEN")})");
    }
}

return exitCode;
