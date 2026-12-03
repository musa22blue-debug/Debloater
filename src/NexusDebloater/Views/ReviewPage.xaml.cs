using System;
using System.Windows;
using System.Windows.Controls;
using NexusDebloater.Models;

namespace NexusDebloater.Views;

/// <summary>
/// Read-only profile review. The page is created on first visit and receives the
/// latest measured profile without owning the scan itself.
/// </summary>
public partial class ReviewPage : UserControl
{
    public ReviewPage()
    {
        InitializeComponent();
    }

    public event Action<string>? NavigationRequested;
    public event Action? RescanRequested;

    public void Update(SystemSpecs? specs, int catalogueCount)
    {
        if (specs is null)
        {
            ReviewSubtitle.Text = "Waiting for the first measured profile…";
            ReviewApps.Text = "n/a";
            ReviewServices.Text = "n/a";
            ReviewDisk.Text = "n/a";
            ReviewCatalogue.Text = catalogueCount >= 0
                ? $"{catalogueCount:N0} entries in the bundled catalogue"
                : "Catalogue unavailable";
            ReviewMachine.Text = "Profile unavailable";
            ReviewScanTime.Text = "—";
            return;
        }

        ReviewSubtitle.Text = $"Measured on {Environment.MachineName} at {specs.ScannedAt:HH:mm}";
        ReviewApps.Text = specs.InstalledAppCount >= 0
            ? $"{specs.InstalledAppCount:N0} packages detected (Appx + winget)"
            : "Package scan unavailable";
        ReviewServices.Text = specs.RunningServiceCount >= 0
            ? $"{specs.RunningServiceCount:N0} services currently running"
            : "Service scan unavailable";
        ReviewDisk.Text = string.IsNullOrWhiteSpace(specs.StorageSummary) ? "n/a" : specs.StorageSummary;
        ReviewCatalogue.Text = catalogueCount >= 0
            ? $"{catalogueCount:N0} entries in the bundled Win11Debloat catalogue"
            : "Catalogue not found next to the app";
        ReviewMachine.Text = $"{Environment.MachineName} · {Environment.UserName}";
        ReviewScanTime.Text = specs.ScannedAt == default ? "—" : specs.ScannedAt.ToString("MMM d, HH:mm");
    }

    private void OpenPage_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button button && button.Tag is string page)
            NavigationRequested?.Invoke(page);
    }

    private void Rescan_Click(object sender, RoutedEventArgs e) => RescanRequested?.Invoke();
}
