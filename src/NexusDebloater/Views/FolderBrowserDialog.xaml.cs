using System;
using System.Collections.Generic;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;

namespace NexusDebloater.Views;

/// <summary>A row in the folder list. Public so the item template can bind to it.</summary>
public sealed class FolderEntry
{
    public FolderEntry(string name, string fullPath)
    {
        Name = name;
        FullPath = fullPath;
    }

    public string Name { get; }
    public string FullPath { get; }
}

/// <summary>
/// Dark, keyboard-friendly folder picker. Replaces the white system dialog so
/// choosing a destination for the report never leaves the app's visual language.
/// </summary>
public partial class FolderBrowserDialog : Window
{
    private const string FolderGlyph = "\uE8B7";
    private const string DriveGlyph = "\uEDA2";

    private string _current = string.Empty;

    public string SelectedPath { get; private set; } = string.Empty;

    public FolderBrowserDialog(string? startPath = null)
    {
        InitializeComponent();

        BuildQuickPlaces();
        BuildDrives();

        Loaded += (_, _) =>
        {
            Navigate(ResolveStart(startPath));
            EntriesList.Focus();
        };
    }

    private static string ResolveStart(string? startPath)
    {
        if (!string.IsNullOrWhiteSpace(startPath))
        {
            try
            {
                if (Directory.Exists(startPath)) return Path.GetFullPath(startPath);
            }
            catch
            {
            }
        }

        var docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        if (Directory.Exists(docs)) return docs;

        return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    }

    private void BuildQuickPlaces()
    {
        AddPlace("Desktop", Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory));
        AddPlace("Documents", Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments));
        AddPlace("Downloads", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads"));
        AddPlace("Pictures", Environment.GetFolderPath(Environment.SpecialFolder.MyPictures));
    }

    private void BuildDrives()
    {
        try
        {
            foreach (var drive in DriveInfo.GetDrives())
            {
                try
                {
                    if (drive.DriveType is not (DriveType.Fixed or DriveType.Removable)) continue;
                    if (!drive.IsReady) continue;

                    var label = string.IsNullOrWhiteSpace(drive.VolumeLabel) ? "Local Disk" : drive.VolumeLabel;
                    AddPlace($"{label} ({drive.Name.TrimEnd('\\')})", drive.RootDirectory.FullName, DriveGlyph, DrivesPanel);
                }
                catch
                {
                    // A drive can disappear mid-enumeration; skip it.
                }
            }
        }
        catch
        {
        }
    }

    private void AddPlace(string label, string path, string glyph = FolderGlyph, Panel? host = null)
    {
        if (string.IsNullOrWhiteSpace(path)) return;

        var button = new Button
        {
            Style = (Style)FindResource("PlaceRow"),
            Content = label,
            Tag = glyph,
            ToolTip = path
        };

        button.Click += (_, _) => Navigate(path);
        (host ?? QuickPanel).Children.Add(button);
    }

    private void Navigate(string path)
    {
        try
        {
            var full = Path.GetFullPath(path);
            if (!Directory.Exists(full))
            {
                Hint.Text = "That folder no longer exists.";
                return;
            }

            _current = full;
            PathBox.Text = full;

            var items = new List<FolderEntry>();
            foreach (var sub in Directory.GetDirectories(full))
            {
                try
                {
                    var info = new DirectoryInfo(sub);
                    if ((info.Attributes & FileAttributes.Hidden) != 0) continue;
                    if ((info.Attributes & FileAttributes.System) != 0) continue;
                    items.Add(new FolderEntry(info.Name, info.FullName));
                }
                catch
                {
                    // One unreadable child must not stop the listing.
                }
            }

            items.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase));

            EntriesList.ItemsSource = items;
            EmptyText.Visibility = items.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            Hint.Text = items.Count == 0
                ? "No subfolders. Choose this folder to use it."
                : $"{items.Count} folder{(items.Count == 1 ? string.Empty : "s")} - double-click one to open it";

            UpdateChoiceText();
            EntriesList.Focus();
        }
        catch (UnauthorizedAccessException)
        {
            Hint.Text = "That folder is protected. Try another location.";
        }
        catch (Exception ex)
        {
            Hint.Text = ex.Message;
        }
    }

    private string ChoicePath => EntriesList.SelectedItem is FolderEntry entry ? entry.FullPath : _current;

    private void UpdateChoiceText()
    {
        var choice = ChoicePath;
        SelectedText.Text = choice;
        UseButton.IsEnabled = choice.Length > 0 && Directory.Exists(choice);
    }

    private void Entries_SelectionChanged(object sender, SelectionChangedEventArgs e) => UpdateChoiceText();

    private void Entries_DoubleClick(object sender, MouseButtonEventArgs e)
    {
        if (EntriesList.SelectedItem is not FolderEntry entry) return;

        Navigate(entry.FullPath);
        e.Handled = true;
    }

    private void Up_Click(object sender, RoutedEventArgs e)
    {
        var parent = Directory.GetParent(_current);
        if (parent is not null) Navigate(parent.FullName);
    }

    private void Accept_Click(object sender, RoutedEventArgs e)
    {
        var choice = ChoicePath;
        if (choice.Length == 0 || !Directory.Exists(choice))
        {
            Hint.Text = "Pick a folder first.";
            return;
        }

        SelectedPath = choice;
        DialogResult = true;
    }

    private void Cancel_Click(object sender, RoutedEventArgs e) => DialogResult = false;

    private void Header_MouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton != MouseButton.Left) return;

        try
        {
            DragMove();
        }
        catch (InvalidOperationException)
        {
            // The button was released before the drag began.
        }
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        switch (e.Key)
        {
            case Key.Escape:
                DialogResult = false;
                e.Handled = true;
                break;

            case Key.Enter:
                Accept_Click(this, new RoutedEventArgs());
                e.Handled = true;
                break;

            case Key.Back:
            {
                var parent = Directory.GetParent(_current);
                if (parent is not null) Navigate(parent.FullName);
                e.Handled = true;
                break;
            }

            case Key.Up:
                if (EntriesList.Items.Count > 0)
                {
                    var index = Math.Max(0, EntriesList.SelectedIndex - 1);
                    EntriesList.SelectedIndex = index;
                    EntriesList.ScrollIntoView(EntriesList.SelectedItem);
                }
                e.Handled = true;
                break;

            case Key.Down:
                if (EntriesList.Items.Count > 0)
                {
                    var index = Math.Min(EntriesList.Items.Count - 1, EntriesList.SelectedIndex + 1);
                    EntriesList.SelectedIndex = index;
                    EntriesList.ScrollIntoView(EntriesList.SelectedItem);
                }
                e.Handled = true;
                break;
        }

        base.OnKeyDown(e);
    }
}
