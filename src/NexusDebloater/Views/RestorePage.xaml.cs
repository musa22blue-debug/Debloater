using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

public partial class RestorePage : UserControl
{
    private bool _creating;
    private bool _loading;

    public event Action<string, bool>? ToastRequested;
    public event Action<ActivityRecord>? UndoRequested;

    public RestorePage()
    {
        InitializeComponent();
        BackupFolderText.Text = BackupService.Folder;
        ActivityLog.Changed += OnActivityChanged;
        Loaded += (_, _) => { _ = RefreshAsync(); };
        _ = RefreshAsync();
    }

    public void SetActive(bool active)
    {
        if (active) _ = RefreshAsync();
    }

    public async Task RefreshAsync()
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.Invoke(new Action(() => { _ = RefreshAsync(); }));
            return;
        }

        if (_loading) return;
        _loading = true;
        try
        {
            var backups = await Task.Run(BackupService.List);
            if (!Dispatcher.CheckAccess())
            {
                Dispatcher.Invoke(new Action(() => Apply(backups, UndoRecords())));
                return;
            }

            Apply(backups, UndoRecords());
        }
        catch (Exception ex)
        {
            ShowError("Backups and recovery records could not be read: " + ex.Message);
        }
        finally
        {
            _loading = false;
        }
    }

    private static IReadOnlyList<ActivityRecord> UndoRecords()
    {
        try
        {
            return ActivityLog.All().Where(record => record.CanUndo).ToList();
        }
        catch
        {
            return Array.Empty<ActivityRecord>();
        }
    }

    private void Apply(IReadOnlyList<BackupInfo> backups, IReadOnlyList<ActivityRecord> undo)
    {
        BackupList.ItemsSource = backups;
        var hasBackups = backups.Count > 0;
        BackupList.Visibility = hasBackups ? Visibility.Visible : Visibility.Collapsed;
        NoBackupsPanel.Visibility = hasBackups ? Visibility.Collapsed : Visibility.Visible;
        BackupCountText.Text = backups.Count == 1 ? "1 backup" : $"{backups.Count:N0} backups";
        BackupSummaryText.Text = hasBackups
            ? $"Last backup: {backups[0].TimeText} · {backups[0].SizeText}"
            : "No successful backup yet.";

        UndoList.ItemsSource = undo;
        var hasUndo = undo.Count > 0;
        UndoList.Visibility = hasUndo ? Visibility.Visible : Visibility.Collapsed;
        NoUndoPanel.Visibility = hasUndo ? Visibility.Collapsed : Visibility.Visible;
        UndoCountText.Text = undo.Count == 1 ? "1 ready" : $"{undo.Count:N0} ready";

        BackupError.Visibility = Visibility.Collapsed;
    }

    private void ShowError(string message)
    {
        BackupErrorText.Text = message;
        BackupError.Visibility = Visibility.Visible;
    }

    private void SetCreating(bool busy)
    {
        CreateBackupButton.IsEnabled = !busy;
        CreateBackupText.Text = busy ? "Creating backup…" : "Create backup";
        CreateBackupButton.ToolTip = busy ? "The backup is being written to disk." : null;
    }

    private async void CreateBackup_Click(object sender, RoutedEventArgs e)
    {
        if (_creating) return;
        _creating = true;
        SetCreating(true);
        BackupError.Visibility = Visibility.Collapsed;

        try
        {
            var info = await BackupService.CreateAsync();
            await RefreshAsync();
            ToastRequested?.Invoke($"Backup created · {info.SizeText}", true);
        }
        catch (Exception ex)
        {
            ShowError("The backup could not be created: " + ex.Message);
            ToastRequested?.Invoke("Backup could not be created.", false);
        }
        finally
        {
            _creating = false;
            SetCreating(false);
        }
    }

    private async void Refresh_Click(object sender, RoutedEventArgs e)
    {
        await RefreshAsync();
        ToastRequested?.Invoke("Restore Centre refreshed.", true);
    }

    private void OpenBackupFolder_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            if (!Directory.Exists(BackupService.Folder))
            {
                ToastRequested?.Invoke("No backup folder yet. Create a backup first.", false);
                return;
            }

            CommandRunner.OpenShellTarget(BackupService.Folder);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not open the backup folder: " + ex.Message, false);
        }
    }

    private void ShowBackup_Click(object sender, RoutedEventArgs e)
    {
        if (sender is not Button { DataContext: BackupInfo info }) return;

        if (!File.Exists(info.FullPath))
        {
            ToastRequested?.Invoke("That backup file is no longer present.", false);
            _ = RefreshAsync();
            return;
        }

        try
        {
            var psi = new ProcessStartInfo("explorer.exe", $"/select,\"{info.FullPath}\"")
            {
                UseShellExecute = true
            };
            Process.Start(psi);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("Could not show the backup in Explorer: " + ex.Message, false);
        }
    }

    private void Undo_Click(object sender, RoutedEventArgs e)
    {
        if (sender is Button { DataContext: ActivityRecord record } && record.CanUndo)
        {
            UndoRequested?.Invoke(record);
        }
    }

    private void OnActivityChanged(object? sender, EventArgs e)
    {
        if (!IsLoaded) return;
        if (Dispatcher.CheckAccess()) _ = RefreshAsync();
        else Dispatcher.BeginInvoke(new Action(() => { _ = RefreshAsync(); }));
    }
}
