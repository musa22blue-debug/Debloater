using CommunityToolkit.Mvvm.ComponentModel;

namespace NexusDebloater.Models;

public partial class RemovableApp : ObservableObject
{
    public string[] AppIds { get; init; } = Array.Empty<string>();
    public string FriendlyName { get; init; } = "";
    public string Description { get; init; } = "";
    public string Recommendation { get; init; } = "optional"; // safe | optional | unsafe
    public string RemovalMethod { get; init; } = "Appx";      // Appx | WinGet
    public bool SelectedByDefault { get; init; }

    [ObservableProperty] private bool _isInstalled;   // set after load -> must be observable
    [ObservableProperty] private bool _isChecked;
    [ObservableProperty] private bool _isVisible = true;

    public string IdDisplay => string.Join(", ", AppIds);
}