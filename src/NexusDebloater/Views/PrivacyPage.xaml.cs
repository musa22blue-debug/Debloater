using System;
using System.Windows;
using System.Windows.Controls;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// Read-only guide to Windows privacy controls. Every action opens an official
/// ms-settings: page; nothing on this page edits Windows configuration.
/// </summary>
public partial class PrivacyPage : UserControl
{
    public event Action<string, bool>? ToastRequested;

    public PrivacyPage()
    {
        InitializeComponent();
    }

    private void OpenPrivacyOverview_Click(object sender, RoutedEventArgs e) => Open("ms-settings:privacy");

    private void OpenSetting_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button { Tag: string target } && target.StartsWith("ms-settings:", StringComparison.Ordinal))
            Open(target);
    }

    private void Open(string target)
    {
        try
        {
            CommandRunner.OpenShellTarget(target);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Windows Settings could not be opened: " + ex.Message, false);
        }
    }
}
