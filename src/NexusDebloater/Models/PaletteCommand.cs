using System;

namespace NexusDebloater.Models;

/// <summary>One row in the Ctrl+K command palette.</summary>
public sealed class PaletteCommand
{
    public required string Title { get; init; }
    public required string Hint { get; init; }
    public required string Glyph { get; init; }
    public string Shortcut { get; init; } = string.Empty;
    public string Category { get; init; } = string.Empty;
    public required Action Invoke { get; init; }

    public override string ToString() => Title;
}
