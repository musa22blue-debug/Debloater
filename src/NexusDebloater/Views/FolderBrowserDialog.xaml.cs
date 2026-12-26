using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Threading.Tasks;
using System.Windows.Input;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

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
/// Keyboard-friendly, theme-aware folder picker. Replaces the system dialog so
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

        Loaded += (_, _) =>
        {
            if (MotionPolicy.Enabled)
            {
                BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(150))
                {
                    EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                    FillBehavior = FillBehavior.Stop
                });
            }
            else
            {
                BeginAnimation(OpacityProperty, null);
                Opacity = 1;
            }

            Navigate(ResolveStart(startPath));
            EntriesList.Focus();

            LoadDrivesAsync();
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

    /// <summary>
    /// DriveInfo probes block for seconds on a disconnected network share, so the
    /// enumeration runs on the pool and only the rows come back to the UI thread.
    /// </summary>
    private void LoadDrivesAsync()
    {
        var found = new List<(string Label, string Path)>();

        Task.Run(() =>
        {
            try
            {
                foreach (var drive in DriveInfo.GetDrives())
                {
                    try
                    {
                        if (drive.DriveType is not (DriveType.Fixed or DriveType.Removable or DriveType.Network)) continue;
                        if (!drive.IsReady) continue;

                        var label = string.IsNullOrWhiteSpace(drive.VolumeLabel) ? "Local Disk" : drive.VolumeLabel;
                        var name = drive.Name.TrimEnd('\\');
                        found.Add(($"{label} ({name})", drive.RootDirectory.FullName));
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
        }).ContinueWith(_ => Dispatcher.BeginInvoke(new Action(() =>
        {
            foreach (var (label, path) in found)
                AddPlace(label, path, DriveGlyph, DrivesPanel);
        })));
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

        button.Click += (_, _) =>
        {
            NewFolderRow.Visibility = Visibility.Collapsed;
            Navigate(path);
        };

        (host ?? QuickPanel).Children.Add(button);
    }

    /// <summary>
    /// Reads the target folder first and only then adopts it, so a rejected or
    /// protected folder never leaves the path and the list disagreeing.
    /// </summary>
    private void Navigate(string path)
    {
        string full;
        List<FolderEntry> items;

        try
        {
            full = Path.GetFullPath(path);

            if (!Directory.Exists(full))
            {
                Hint.Text = "That folder no longer exists.";
                RevertPath();
                return;
            }

            items = new List<FolderEntry>();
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
        }
        catch (UnauthorizedAccessException)
        {
            Hint.Text = "That folder is protected. Choose another location.";
            RevertPath();
            return;
        }
        catch (Exception)
        {
            Hint.Text = "That folder could not be opened.";
            RevertPath();
            return;
        }

        items.Sort((a, b) => string.Compare(a.Name, b.Name, StringComparison.CurrentCultureIgnoreCase));

        _current = full;
        PathBox.Text = full;
        EntriesList.ItemsSource = items;
        EntriesList.SelectedItem = null;

        EmptyText.Visibility = items.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        Hint.Text = items.Count == 0
            ? "No subfolders. Choose this folder to use it."
            : $"{items.Count} folder{(items.Count == 1 ? string.Empty : "s")} - double-click one to open it";

        UpButton.IsEnabled = Directory.GetParent(full) is not null;
        UpdateChoiceText();
        EntriesList.Focus();
    }

    private string ChoicePath => EntriesList.SelectedItem is FolderEntry entry ? entry.FullPath : _current;

    private void UpdateChoiceText()
    {
        var choice = ChoicePath;
        SelectedText.Text = choice;
        UseButton.IsEnabled = choice.Length > 0 && Directory.Exists(choice);
    }

    private void Entries_SelectionChanged(object sender, SelectionChangedEventArgs e) => UpdateChoiceText();

    /// <summary>Keeps the box showing the folder the footer will actually commit.</summary>
    private void RevertPath() => PathBox.Text = _current;

    private void PathBox_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter)
        {
            Navigate(PathBox.Text.Trim().Trim('"'));
            e.Handled = true;
        }
        else if (e.Key == Key.Escape)
        {
            PathBox.Text = _current;
            EntriesList.Focus();
            e.Handled = true;
        }
    }

    private void Entries_DoubleClick(object sender, MouseButtonEventArgs e)
    {
        if (e.OriginalSource is not DependencyObject source) return;
        if (ItemsControl.ContainerFromElement(EntriesList, source) is not ListBoxItem) return;
        if (EntriesList.SelectedItem is not FolderEntry entry) return;

        Navigate(entry.FullPath);
        e.Handled = true;
    }

    private void Up_Click(object sender, RoutedEventArgs e)
    {
        var parent = Directory.GetParent(_current);
        if (parent is not null) Navigate(parent.FullName);
    }

    // ------------------------------------------------------------ new folder --

    private void NewFolder_Click(object sender, RoutedEventArgs e)
    {
        NewFolderRow.Visibility = Visibility.Visible;
        NewFolderName.Text = "New folder";
        NewFolderName.Focus();
        NewFolderName.SelectAll();
    }

    private void CancelNewFolder_Click(object sender, RoutedEventArgs e) =>
        NewFolderRow.Visibility = Visibility.Collapsed;

    private void NewFolderName_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            NewFolderRow.Visibility = Visibility.Collapsed;
            EntriesList.Focus();
            e.Handled = true;
        }
        else if (e.Key == Key.Enter)
        {
            CreateFolder_Click(this, new RoutedEventArgs());
            e.Handled = true;
        }
    }

    private void CreateFolder_Click(object sender, RoutedEventArgs e)
    {
        if (_current.Length == 0)
        {
            Hint.Text = "Open a folder first.";
            return;
        }

        var name = NewFolderName.Text.Trim();
        foreach (var c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '-');
        name = name.Trim('.', ' ');

        if (name.Length == 0)
        {
            Hint.Text = "Give the folder a name first.";
            return;
        }

        var target = Path.Combine(_current, name);

        try
        {
            Directory.CreateDirectory(target);
        }
        catch (Exception)
        {
            Hint.Text = "That folder could not be created here.";
            return;
        }

        NewFolderRow.Visibility = Visibility.Collapsed;
        Navigate(_current);

        var created = EntriesList.Items.OfType<FolderEntry>()
            .FirstOrDefault(x => string.Equals(x.FullPath, target, StringComparison.OrdinalIgnoreCase));
        if (created is not null)
        {
            EntriesList.SelectedItem = created;
            EntriesList.ScrollIntoView(created);
        }

        Hint.Text = "Created " + name;
    }

    // ------------------------------------------------------------------ exit --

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
        if (e.Handled)
        {
            base.OnKeyDown(e);
            return;
        }

        switch (e.Key)
        {
            case Key.Escape:
                DialogResult = false;
                e.Handled = true;
                break;

            case Key.Enter:
                // Enter presses whatever button has focus, otherwise it confirms.
                if (Keyboard.FocusedElement is ButtonBase focused)
                    focused.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
                else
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
                MoveSelection(-1);
                e.Handled = true;
                break;

            case Key.Down:
                MoveSelection(1);
                e.Handled = true;
                break;
        }

        base.OnKeyDown(e);
    }

    private void MoveSelection(int delta)
    {
        if (EntriesList.Items.Count == 0) return;

        var index = Math.Clamp(EntriesList.SelectedIndex + delta, 0, EntriesList.Items.Count - 1);
        EntriesList.SelectedIndex = index;
        EntriesList.ScrollIntoView(EntriesList.SelectedItem);
    }
}
