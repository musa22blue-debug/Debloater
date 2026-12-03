using System;
using System.Windows;
using System.Windows.Controls;

namespace NexusDebloater.Views;

public partial class PlaceholderPage : UserControl
{
    public PlaceholderPage()
    {
        InitializeComponent();
    }

    public event Action<string>? NavigationRequested;

    public void Present(string title, string glyph, string description)
    {
        PageTitle.Text = title;
        PageGlyph.Text = glyph;
        PageWatermark.Text = glyph;
        PageDescription.Text = description;
    }

    private void OpenPage_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button button && button.Tag is string page)
            NavigationRequested?.Invoke(page);
    }
}
