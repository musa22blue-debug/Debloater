using CommunityToolkit.Mvvm.ComponentModel;

namespace NexusDebloater.Models;

public partial class NavItem : ObservableObject
{
    public string Title { get; }
    public string Glyph { get; }          // Segoe MDL2 Assets codepoint
    public string Subtitle { get; }
    public string StatusMessage { get; }
    public bool IsAvailable { get; }

    [ObservableProperty] private bool _isSelected;

    public NavItem(string title, string glyph, string subtitle, string statusMessage, bool isAvailable = true)
    {
        Title = title;
        Glyph = glyph;
        Subtitle = subtitle;
        StatusMessage = statusMessage;
        IsAvailable = isAvailable;
    }
}