using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// Read-only drive list and folder browser. Files are never opened or changed;
/// double-clicking a file only shows its properties in a dialog.
/// </summary>
public partial class StoragePage : UserControl
{
    private readonly Stack<string> _back = new();
    private DirectoryView? _view;
    private string _currentPath = string.Empty;
    private bool _initialized;
    private bool _loading;
    private int _navVersion;

    public event Action<string, bool>? ToastRequested;

    public StoragePage()
    {
        InitializeComponent();
        EntryList.SelectionChanged += (_, _) =>
        {
            if (EntryList.SelectedItem is StorageRow row) SelectionNote.Text = row.FullPath;
            else SelectionNote.Text = string.Empty;
        };
    }

    public void SetActive(bool active)
    {
        if (!active) return;
        if (!_initialized)
        {
            _initialized = true;
            _ = RefreshDrivesAsync();
            _ = NavigateAsync(StorageService.DefaultFolder(), pushBack: false);
        }
        else
        {
            _ = RefreshDrivesAsync();
        }
    }

    private async Task RefreshDrivesAsync()
    {
        DrivesNote.Text = "Reading drives…";
        try
        {
            var drives = await Task.Run(StorageService.GetDrives);
            DriveList.ItemsSource = drives;
            DrivesNote.Text = drives.Count == 0
                ? "No ready drives"
                : $"{drives.Count:N0} drive{(drives.Count == 1 ? string.Empty : "s")} · read {DateTime.Now:HH:mm}";
            NoDrivesPanel.Visibility = drives.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
        }
        catch (Exception ex)
        {
            DriveList.ItemsSource = Array.Empty<DriveCardInfo>();
            DrivesNote.Text = "Drives unavailable";
            NoDrivesPanel.Visibility = Visibility.Visible;
            ToastRequested?.Invoke("Drives could not be read: " + ex.Message, false);
        }
    }

    private async Task NavigateAsync(string path, bool pushBack)
    {
        if (string.IsNullOrWhiteSpace(path)) return;

        var version = ++_navVersion;
        _loading = true;
        ErrorPanel.Visibility = Visibility.Collapsed;
        EmptyPanel.Visibility = Visibility.Collapsed;
        LoadingPanel.Visibility = Visibility.Visible;
        EntryList.Visibility = Visibility.Collapsed;
        FolderNote.Text = "Reading folder contents…";
        SelectionNote.Text = string.Empty;

        try
        {
            var view = await Task.Run(() => StorageService.ReadDirectory(path.Trim().Trim('"')));
            if (version != _navVersion) return;

            if (pushBack && _currentPath.Length > 0 && !string.Equals(_currentPath, view.Path, StringComparison.OrdinalIgnoreCase))
                _back.Push(_currentPath);

            _view = view;
            _currentPath = view.Path;
            PathBox.Text = view.Path;

            if (view.Error is not null)
            {
                EntryList.ItemsSource = Array.Empty<StorageRow>();
                EntryList.Visibility = Visibility.Collapsed;
                ErrorTitle.Text = "This folder could not be opened";
                ErrorText.Text = view.Error;
                ErrorPanel.Visibility = Visibility.Visible;
                FolderNote.Text = "Unavailable";
                HintText.Text = "Check the path, or go up / back to a folder you can read.";
                UpdateNavigation();
                return;
            }

            var rows = view.Entries.Select(entry => new StorageRow(entry)).ToList();
            EntryList.ItemsSource = rows;
            EntryList.Visibility = Visibility.Visible;
            EmptyPanel.Visibility = rows.Count == 0 ? Visibility.Visible : Visibility.Collapsed;
            EmptyText.Text = rows.Count == 0 ? "This folder is empty." : string.Empty;
            FolderNote.Text = $"{view.Summary} · read {DateTime.Now:HH:mm}";
            HintText.Text = "Double-click a folder to open it. Double-click a file to see its details; files are never launched here.";
            UpdateNavigation();
        }
        catch (Exception ex)
        {
            if (version != _navVersion) return;
            EntryList.ItemsSource = Array.Empty<StorageRow>();
            EntryList.Visibility = Visibility.Collapsed;
            ErrorTitle.Text = "This folder could not be opened";
            ErrorText.Text = ex.Message;
            ErrorPanel.Visibility = Visibility.Visible;
            FolderNote.Text = "Unavailable";
            UpdateNavigation();
        }
        finally
        {
            if (version == _navVersion)
            {
                _loading = false;
                LoadingPanel.Visibility = Visibility.Collapsed;
            }
        }
    }

    private void UpdateNavigation()
    {
        BackButton.IsEnabled = _back.Count > 0 && !_loading;
        UpButton.IsEnabled = !_loading && _view is not null && !string.IsNullOrWhiteSpace(_view.ParentPath);
    }

    private async Task GoAsync(string path, bool pushBack)
    {
        if (_loading) return;
        await NavigateAsync(path, pushBack);
    }

    private async void BrowseDrive_Click(object sender, RoutedEventArgs e)
    {
        if ((sender as FrameworkElement)?.DataContext is DriveCardInfo drive)
            await GoAsync(drive.Root, pushBack: true);
    }

    private async void Back_Click(object sender, RoutedEventArgs e)
    {
        if (_back.Count == 0 || _loading) return;
        var target = _back.Pop();
        await GoAsync(target, pushBack: false);
    }

    private async void Up_Click(object sender, RoutedEventArgs e)
    {
        var parent = _view?.ParentPath;
        if (string.IsNullOrWhiteSpace(parent)) return;
        await GoAsync(parent, pushBack: true);
    }

    private async void RefreshFolder_Click(object sender, RoutedEventArgs e)
    {
        if (_currentPath.Length == 0)
            await GoAsync(StorageService.DefaultFolder(), pushBack: false);
        else
            await GoAsync(_currentPath, pushBack: false);
        await RefreshDrivesAsync();
    }

    private async void RefreshAll_Click(object sender, RoutedEventArgs e)
    {
        await RefreshDrivesAsync();
        if (_currentPath.Length == 0)
            await GoAsync(StorageService.DefaultFolder(), pushBack: false);
        else
            await GoAsync(_currentPath, pushBack: false);
    }

    private async void Go_Click(object sender, RoutedEventArgs e) => await GoAsync(PathBox.Text, pushBack: true);

    private async void PathBox_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key != Key.Enter) return;
        e.Handled = true;
        await GoAsync(PathBox.Text, pushBack: true);
    }

    private void OpenExplorer_Click(object sender, RoutedEventArgs e)
    {
        if (_currentPath.Length == 0 || _view?.Error is not null || !Directory.Exists(_currentPath))
        {
            ToastRequested?.Invoke("There is no readable folder to open in Explorer.", false);
            return;
        }

        try
        {
            CommandRunner.OpenShellTarget(_currentPath);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Explorer could not be opened: " + ex.Message, false);
        }
    }

    private async void EntryList_MouseDoubleClick(object sender, MouseButtonEventArgs e)
    {
        if (EntryList.SelectedItem is StorageRow row) await ActivateRowAsync(row);
    }

    private async void EntryList_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key != Key.Enter) return;
        if (EntryList.SelectedItem is StorageRow row)
        {
            e.Handled = true;
            await ActivateRowAsync(row);
        }
    }

    private async Task ActivateRowAsync(StorageRow row)
    {
        if (row.IsFolder)
        {
            await GoAsync(row.FullPath, pushBack: true);
            return;
        }

        var detail =
            "Full path: " + row.FullPath + Environment.NewLine +
            "Type: " + row.TypeText + Environment.NewLine +
            "Size: " + row.SizeText + Environment.NewLine +
            "Modified: " + row.ModifiedText;
        NoticeDialog.Show("File details", row.Name,
            detail + Environment.NewLine + Environment.NewLine +
            "This is a read-only preview. Nexus does not open files from Storage Explorer.",
            error: false);
        await Task.CompletedTask;
    }

    private sealed class StorageRow
    {
        public StorageRow(StorageEntry entry)
        {
            Name = entry.Name;
            FullPath = entry.FullPath;
            IsFolder = entry.IsFolder;
            TypeText = entry.TypeText;
            SizeText = entry.SizeText;
            ModifiedText = entry.ModifiedText;
        }

        public string Name { get; }
        public string FullPath { get; }
        public bool IsFolder { get; }
        public string TypeText { get; }
        public string SizeText { get; }
        public string ModifiedText { get; }
        public Visibility FolderVisibility => IsFolder ? Visibility.Visible : Visibility.Collapsed;
        public Visibility FileVisibility => IsFolder ? Visibility.Collapsed : Visibility.Visible;
    }
}
