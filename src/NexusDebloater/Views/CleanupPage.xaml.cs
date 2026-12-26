using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// Cleanup Centre. Scans the four eligible locations through CleanupService,
/// lets the user review each category and shows a confirmation preview before
/// any deletion. Nothing is reported as reclaimed unless the cleanup report
/// measured it.
/// </summary>
public partial class CleanupPage : UserControl
{
    private readonly ObservableCollection<CategoryItem> _items = new();
    private CleanupScan? _scan;
    private CancellationTokenSource? _scanCts;
    private CancellationTokenSource? _cleanCts;
    private bool _busy;
    private bool _scanning;
    private bool _cleaning;
    private bool _hasReport;
    private bool _isActive = true;
    private bool _bulkUpdating;

    public event Action<string, bool>? ToastRequested;
    public event Action? CleanupChanged;

    public CleanupPage()
    {
        InitializeComponent();
        CategoriesHost.ItemsSource = _items;

        Loaded += OnLoaded;
        Unloaded += OnUnloaded;

        ShowIdle();
        UpdateHeaderButton();
        UpdateSelectionSummary();
    }

    // ----------------------------------------------------------------- shell API --

    public Task RefreshAsync(bool force = false)
    {
        if (_busy) return Task.CompletedTask;

        if (force) return RunScanAsync();

        if (_scan is null && !_hasReport)
        {
            var cached = CleanupService.Cached;
            if (cached is not null && cached.Categories.Count > 0)
            {
                _scan = cached;
                ApplyScan(cached);
                ShowResults();
                UpdateHeaderButton();
            }
            else
            {
                ShowIdle();
                UpdateHeaderButton();
            }
        }

        return Task.CompletedTask;
    }

    public void SetActive(bool active)
    {
        _isActive = active;
        if (active)
        {
            _ = Dispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(() =>
            {
                if (_scanning) StartScanPulseIfVisible();
                if (_cleaning && CleanPulseWrap.Visibility == Visibility.Visible) StartCleanPulseIfVisible();
            }));
        }
        else
        {
            StopPulse(ScanPulseTx);
            StopPulse(CleanPulseTx);
        }
    }

    // --------------------------------------------------------------------- state --

    private void OnLoaded(object sender, RoutedEventArgs e)
    {
        if (_scanning) StartScanPulseIfVisible();
        if (_cleaning && CleanPulseWrap.Visibility == Visibility.Visible) StartCleanPulseIfVisible();
    }

    private void OnUnloaded(object sender, RoutedEventArgs e)
    {
        StopPulse(ScanPulseTx);
        StopPulse(CleanPulseTx);
    }

    private void ShowIdle()
    {
        _hasReport = false;
        ScanErrorPanel.Visibility = Visibility.Collapsed;
        ScanningCard.Visibility = Visibility.Collapsed;
        ScanErrorCard.Visibility = Visibility.Collapsed;
        ResultsPanel.Visibility = Visibility.Collapsed;
        CleaningCard.Visibility = Visibility.Collapsed;
        ReportCard.Visibility = Visibility.Collapsed;
        IdleCard.Visibility = Visibility.Visible;
    }

    private void ShowResults()
    {
        IdleCard.Visibility = Visibility.Collapsed;
        ScanningCard.Visibility = Visibility.Collapsed;
        ScanErrorCard.Visibility = Visibility.Collapsed;
        CleaningCard.Visibility = Visibility.Collapsed;
        ReportCard.Visibility = Visibility.Collapsed;
        ResultsPanel.Visibility = Visibility.Visible;
        UpdateSelectionSummary();
    }

    private void ShowScanErrorCard(string message)
    {
        IdleCard.Visibility = Visibility.Collapsed;
        ScanningCard.Visibility = Visibility.Collapsed;
        ScanErrorPanel.Visibility = Visibility.Collapsed;
        ResultsPanel.Visibility = Visibility.Collapsed;
        CleaningCard.Visibility = Visibility.Collapsed;
        ReportCard.Visibility = Visibility.Collapsed;
        ScanErrorCardText.Text = message;
        ScanErrorCard.Visibility = Visibility.Visible;
        UpdateSelectionSummary();
    }

    private void UpdateHeaderButton()
    {
        HeaderScanButton.IsEnabled = !_busy;
        HeaderScanLabel.Text = _scanning
            ? "Scanning…"
            : (_scan is not null || _hasReport || CleanupService.Cached is not null)
                ? "Rescan"
                : "Scan temporary files";
    }

    // ------------------------------------------------------------------ scanning --

    private async void HeaderScanButton_Click(object sender, RoutedEventArgs e) => await StartScanFromUiAsync();

    private async void IdleScanButton_Click(object sender, RoutedEventArgs e) => await StartScanFromUiAsync();

    private async void ScanAgainButton_Click(object sender, RoutedEventArgs e) => await StartScanFromUiAsync();

    private async Task StartScanFromUiAsync()
    {
        if (_busy) return;
        try
        {
            await RunScanAsync();
        }
        catch (Exception ex)
        {
            StopPulse(ScanPulseTx);
            ScanningCard.Visibility = Visibility.Collapsed;
            _scanning = false;
            _busy = false;
            ShowScanErrorCard("The scan stopped unexpectedly: " + ex.Message);
            UpdateHeaderButton();
            ToastRequested?.Invoke("Cleanup scan failed.", false);
        }
    }

    private async Task RunScanAsync()
    {
        if (_busy) return;

        _busy = true;
        _scanning = true;
        _hasReport = false;

        CleanupScan? scan;
        string? fatal = null;
        CancellationToken token = default;

        ScanErrorPanel.Visibility = Visibility.Collapsed;
        ScanErrorCard.Visibility = Visibility.Collapsed;
        IdleCard.Visibility = Visibility.Collapsed;
        ResultsPanel.Visibility = Visibility.Collapsed;
        CleaningCard.Visibility = Visibility.Collapsed;
        ReportCard.Visibility = Visibility.Collapsed;
        ScanningCard.Visibility = Visibility.Visible;
        ScanStatusText.Text = "Preparing to read temporary folders…";
        ScanCancelButton.IsEnabled = true;
        UpdateHeaderButton();
        UpdateSelectionSummary();
        _ = Dispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(StartScanPulseIfVisible));

        var cts = new CancellationTokenSource();
        _scanCts = cts;
        token = cts.Token;

        try
        {
            var progress = new Progress<string>(message =>
            {
                if (ScanningCard.Visibility == Visibility.Visible)
                    ScanStatusText.Text = message;
            });

            scan = await CleanupService.ScanAsync(true, progress, token);
        }
        catch (OperationCanceledException)
        {
            scan = null;
        }
        catch (Exception ex)
        {
            scan = null;
            fatal = ex.Message;
        }
        finally
        {
            StopPulse(ScanPulseTx);
            ScanningCard.Visibility = Visibility.Collapsed;
            _scanning = false;
            _busy = false;
            if (ReferenceEquals(_scanCts, cts)) _scanCts = null;
            cts.Dispose();
        }

        var cancelled = token.IsCancellationRequested ||
                        (scan is not null && string.Equals(scan.Error, "Scan cancelled.", StringComparison.OrdinalIgnoreCase));

        if (cancelled)
        {
            // The service may have cached the partial cancelled scan; never keep it.
            CleanupService.Invalidate();
            if (_scan is not null && _scan.Categories.Count > 0)
            {
                ApplyScan(_scan);
                ShowResults();
            }
            else
            {
                ShowIdle();
            }

            UpdateHeaderButton();
            ToastRequested?.Invoke("Scan cancelled. Nothing was removed.", false);
            return;
        }

        if (fatal is not null)
        {
            ShowScanErrorCard("The cleanup scan could not read the eligible locations: " + fatal);
            UpdateHeaderButton();
            ToastRequested?.Invoke("Cleanup scan failed. Nothing was removed.", false);
            return;
        }

        if (scan is null)
        {
            ShowScanErrorCard("The cleanup scan did not return a result. Nothing was removed.");
            UpdateHeaderButton();
            ToastRequested?.Invoke("Cleanup scan failed. Nothing was removed.", false);
            return;
        }

        if (scan.Categories.Count == 0)
        {
            ShowScanErrorCard(scan.Error ?? "The cleanup scan returned no categories on this PC. Nothing was removed.");
            UpdateHeaderButton();
            ToastRequested?.Invoke("Cleanup scan did not finish.", false);
            return;
        }

        _scan = scan;
        ApplyScan(scan);
        ShowResults();
        UpdateHeaderButton();
        UpdateSelectionSummary();
        CleanupChanged?.Invoke();

        if (!string.IsNullOrWhiteSpace(scan.Error))
            ToastRequested?.Invoke("Cleanup scan ended early. Review the message above.", false);
        else
            ToastRequested?.Invoke("Cleanup scan finished. Review the categories before cleaning.", true);
    }

    private void ScanCancelButton_Click(object sender, RoutedEventArgs e)
    {
        if (!_scanning || _scanCts is null) return;
        ScanCancelButton.IsEnabled = false;
        ScanStatusText.Text = "Cancelling scan…";
        _scanCts.Cancel();
    }

    private void ApplyScan(CleanupScan scan)
    {
        var all = scan.Categories;
        var totalBytes = all.Sum(category => category.Bytes);
        var totalFiles = all.Sum(category => category.Files);
        var locationsWithFiles = all.Count(category => category.Files > 0);

        FoundSizeText.Text = CleanupService.FormatBytes(totalBytes);
        FoundCountText.Text = $"{totalFiles:N0} item{(totalFiles == 1 ? string.Empty : "s")} in {locationsWithFiles} of {all.Count} location{(all.Count == 1 ? string.Empty : "s")}";
        LastScanTimeText.Text = scan.ScannedAt.ToString("HH:mm");
        LastScanDateText.Text = (scan.ScannedAt.Date == DateTime.Today
            ? "Today"
            : scan.ScannedAt.ToString("dd MMM yyyy")) + " · read-only scan";

        if (!string.IsNullOrWhiteSpace(scan.Error))
        {
            var prefix = scan.Categories.Count > 0 && !scan.Error.StartsWith("Cleanup scan failed", StringComparison.OrdinalIgnoreCase)
                ? "This scan ended early: "
                : string.Empty;
            ScanErrorText.Text = prefix + scan.Error + " Values below cover only the locations that were read before the scan stopped.";
            ScanErrorPanel.Visibility = Visibility.Visible;
        }
        else
        {
            ScanErrorPanel.Visibility = Visibility.Collapsed;
        }

        _bulkUpdating = true;
        foreach (var item in _items)
        {
            item.SelectionChanged -= OnCategorySelectionChanged;
        }

        _items.Clear();
        foreach (var category in all)
        {
            // Recycle Bin is always opt-in and is never pre-ticked. Empty categories cannot be selected.
            var initial = !category.IsRecycleBin && category.SelectedByDefault && category.Files > 0;
            var item = new CategoryItem(category, initial);
            item.SelectionChanged += OnCategorySelectionChanged;
            _items.Add(item);
        }

        _bulkUpdating = false;
        UpdateSelectionSummary();
    }

    // ----------------------------------------------------------------- selection --

    private void OnCategorySelectionChanged(object? sender, EventArgs e)
    {
        if (!_bulkUpdating) UpdateSelectionSummary();
    }

    private void UpdateSelectionSummary()
    {
        var selected = _items.Where(item => item.IsSelected).ToList();
        var bytes = selected.Sum(item => item.Result.Bytes);
        var files = selected.Sum(item => item.Result.Files);

        SelectedSizeText.Text = CleanupService.FormatBytes(bytes);
        SelectedCountText.Text = _items.Count == 0
            ? "0 of 0 categories selected"
            : $"{selected.Count} of {_items.Count} categories selected";

        if (selected.Count == 0)
        {
            ActionTitleText.Text = "No categories selected";
            ActionSubText.Text = "Tick at least one category above to review a cleanup.";
        }
        else
        {
            ActionTitleText.Text = $"{selected.Count} categor{(selected.Count == 1 ? "y" : "ies")} selected · {CleanupService.FormatBytes(bytes)}";
            ActionSubText.Text = $"{files:N0} item{(files == 1 ? string.Empty : "s")} will be reviewed first. A preview confirmation shows the exact locations before anything is deleted.";
        }

        var canInteract = !_busy && ResultsPanel.Visibility == Visibility.Visible;
        ReviewCleanButton.IsEnabled = canInteract && selected.Count > 0;
        ClearSelectionButton.IsEnabled = canInteract && selected.Count > 0;
        ResetDefaultsButton.IsEnabled = canInteract && _items.Count > 0;
    }

    private void ClearSelectionButton_Click(object sender, RoutedEventArgs e)
    {
        _bulkUpdating = true;
        foreach (var item in _items) item.IsSelected = false;
        _bulkUpdating = false;
        UpdateSelectionSummary();
    }

    private void ResetDefaultsButton_Click(object sender, RoutedEventArgs e)
    {
        _bulkUpdating = true;
        foreach (var item in _items)
        {
            item.IsSelected = !item.Result.IsRecycleBin && item.Result.SelectedByDefault && item.CanSelect;
        }

        _bulkUpdating = false;
        UpdateSelectionSummary();
    }

    private void CategoryCard_MouseLeftButtonUp(object sender, MouseButtonEventArgs e)
    {
        if (_busy || sender is not FrameworkElement element || element.DataContext is not CategoryItem item) return;
        if (!item.CanSelect || IsInsideInteractive(e.OriginalSource as DependencyObject)) return;
        item.IsSelected = !item.IsSelected;
        e.Handled = true;
    }

    private static bool IsInsideInteractive(DependencyObject? source)
    {
        while (source is not null)
        {
            if (source is CheckBox || source is ButtonBase) return true;
            if (source is not Visual) return false;
            source = VisualTreeHelper.GetParent(source);
        }

        return false;
    }

    // ------------------------------------------------------------------ cleaning --

    private async void ReviewCleanButton_Click(object sender, RoutedEventArgs e)
    {
        if (_busy) return;

        var selected = _items.Where(item => item.IsSelected).Select(item => item.Result).ToList();
        if (selected.Count == 0) return;

        var recycleSelected = selected.Any(category => category.IsRecycleBin);
        var windowsTempSelected = selected.Any(category => category.Key == "windows-temp");
        var totalBytes = selected.Sum(category => category.Bytes);
        var totalFiles = selected.Sum(category => category.Files);
        var categoryWord = selected.Count == 1 ? "category" : "categories";

        var message =
            $"Nexus will remove the contents of {selected.Count} selected {categoryWord} ({CleanupService.FormatBytes(totalBytes)}, {totalFiles:N0} items). " +
            "This action cannot be undone from Nexus.";

        var warnings = new List<string>();
        if (recycleSelected)
            warnings.Add("The Recycle Bin will be permanently emptied. Items in it cannot be restored from the Recycle Bin after this step.");
        if (windowsTempSelected)
            warnings.Add("Some Windows Temp files need administrator rights and will be skipped safely.");
        if (!recycleSelected && !windowsTempSelected)
            warnings.Add("Files that are open or in use are skipped and listed in the report.");

        var detail = string.Join(Environment.NewLine + Environment.NewLine,
            selected.Select(category =>
                $"{category.Title}{Environment.NewLine}{category.Location}{Environment.NewLine}{category.SizeText} · {category.CountText}"));

        var confirmed = ConfirmDialog.Ask(
            Window.GetWindow(this),
            "REVIEW BEFORE CLEANUP",
            "Remove the selected files?",
            message,
            confirmText: recycleSelected ? "Clean and empty Recycle Bin" : "Clean selected files",
            warning: string.Join(Environment.NewLine, warnings),
            detail: detail,
            danger: true);

        if (!confirmed) return;

        try
        {
            await RunCleanAsync(selected);
        }
        catch (Exception ex)
        {
            StopPulse(CleanPulseTx);
            CleaningCard.Visibility = Visibility.Collapsed;
            CleanPulseWrap.Visibility = Visibility.Collapsed;
            CleanProgressBar.Visibility = Visibility.Collapsed;
            _cleaning = false;
            _busy = false;
            ShowReport(new CleanupReport
            {
                Succeeded = false,
                Summary = "Cleanup stopped unexpectedly.",
                Detail = ex.Message,
                ErrorCount = 1
            });
            UpdateHeaderButton();
            ToastRequested?.Invoke("Cleanup stopped unexpectedly.", false);
        }
    }

    private async Task RunCleanAsync(IReadOnlyList<CleanupCategoryResult> selected)
    {
        if (_busy) return;

        _busy = true;
        _cleaning = true;

        ScanErrorPanel.Visibility = Visibility.Collapsed;
        IdleCard.Visibility = Visibility.Collapsed;
        ResultsPanel.Visibility = Visibility.Collapsed;
        ScanningCard.Visibility = Visibility.Collapsed;
        ScanErrorCard.Visibility = Visibility.Collapsed;
        ReportCard.Visibility = Visibility.Collapsed;
        CleaningCard.Visibility = Visibility.Visible;

        ProgressCategoryText.Text = "Preparing…";
        ProgressPhaseText.Text = "Starting the selected categories";
        ProgressCountText.Text = string.Empty;
        CleanProgressBar.Visibility = Visibility.Collapsed;
        CleanPulseWrap.Visibility = Visibility.Visible;
        CancelCleanButton.IsEnabled = true;
        CancelCleanButton.Content = "Cancel cleanup";
        UpdateHeaderButton();
        _ = Dispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(StartCleanPulseIfVisible));

        CleanupReport? report = null;
        string? fatal = null;
        CancellationToken token = default;

        var cts = new CancellationTokenSource();
        _cleanCts = cts;
        token = cts.Token;

        try
        {
            var progress = new Progress<CleanupProgress>(update =>
            {
                if (CleaningCard.Visibility == Visibility.Visible) ApplyCleanProgress(update);
            });

            report = await CleanupService.CleanAsync(selected, progress, token);
        }
        catch (OperationCanceledException)
        {
            report = null;
        }
        catch (Exception ex)
        {
            fatal = ex.Message;
        }
        finally
        {
            StopPulse(CleanPulseTx);
            CleaningCard.Visibility = Visibility.Collapsed;
            CleanPulseWrap.Visibility = Visibility.Collapsed;
            CleanProgressBar.Visibility = Visibility.Collapsed;
            _cleaning = false;
            _busy = false;
            if (ReferenceEquals(_cleanCts, cts)) _cleanCts = null;
            cts.Dispose();
        }

        if (report is null)
        {
            report = new CleanupReport
            {
                Succeeded = false,
                Summary = fatal is not null ? "Cleanup stopped before it could start." : "Cleanup did not run.",
                Detail = fatal ?? "No cleanup report was returned.",
                ErrorCount = 1
            };
        }

        // The cached scan is stale after deletion; the next scan must measure again.
        CleanupService.Invalidate();
        _scan = null;

        var cancelled = report.Summary.StartsWith("Cleanup was cancelled", StringComparison.OrdinalIgnoreCase);
        var target = selected.Count == 1 ? selected[0].Title : $"{selected.Count} cleanup categories";
        var action = cancelled ? "Cleanup cancelled" : report.Succeeded ? "Cleanup completed" : "Cleanup attempt";
        var detail = string.IsNullOrWhiteSpace(report.Detail)
            ? (cancelled ? "Stopped before all selected files were processed." : $"Errors: {report.ErrorCount}")
            : report.Detail;

        try
        {
            ActivityLog.Add(action, target, report.Summary, detail, "Cleanup", report.Succeeded);
        }
        catch
        {
            // History is helpful; a log write failure must not hide the cleanup report.
        }

        _hasReport = true;
        ShowReport(report);
        UpdateHeaderButton();
        CleanupChanged?.Invoke();
        ToastRequested?.Invoke(report.Summary, report.Succeeded);
    }

    private void ApplyCleanProgress(CleanupProgress update)
    {
        ProgressCategoryText.Text = update.Title;
        ProgressPhaseText.Text = update.Phase;

        var usePulse = update.Indeterminate || (update.FilesTotal <= 0 && update.FilesDone == 0);
        if (usePulse)
        {
            CleanProgressBar.Visibility = Visibility.Collapsed;
            CleanPulseWrap.Visibility = Visibility.Visible;
            ProgressCountText.Text = "Exact file counts are not available for this step. Windows is processing the category now.";
            _ = Dispatcher.BeginInvoke(DispatcherPriority.Loaded, new Action(StartCleanPulseIfVisible));
            return;
        }

        CleanPulseWrap.Visibility = Visibility.Collapsed;
        StopPulse(CleanPulseTx);
        CleanProgressBar.Visibility = Visibility.Visible;

        var maximum = Math.Max(1, Math.Max(update.FilesTotal, update.FilesDone));
        CleanProgressBar.Maximum = maximum;
        CleanProgressBar.Value = Math.Min(maximum, Math.Max(0, update.FilesDone));
        ProgressCountText.Text = update.FilesTotal > 0
            ? $"{update.FilesDone:N0} of {update.FilesTotal:N0} files processed in this category"
            : $"{update.FilesDone:N0} files processed";
    }

    private void CancelCleanButton_Click(object sender, RoutedEventArgs e)
    {
        if (!_cleaning || _cleanCts is null) return;
        CancelCleanButton.IsEnabled = false;
        CancelCleanButton.Content = "Stopping…";
        ProgressPhaseText.Text = "Stopping safely…";
        _cleanCts.Cancel();
    }

    // -------------------------------------------------------------------- report --

    private void ShowReport(CleanupReport report)
    {
        ScanErrorPanel.Visibility = Visibility.Collapsed;
        IdleCard.Visibility = Visibility.Collapsed;
        ScanningCard.Visibility = Visibility.Collapsed;
        ScanErrorCard.Visibility = Visibility.Collapsed;
        ResultsPanel.Visibility = Visibility.Collapsed;
        CleaningCard.Visibility = Visibility.Collapsed;
        ReportCard.Visibility = Visibility.Visible;

        ReportSummaryText.Text = report.Summary;
        ReportReclaimedText.Text = report.ReclaimedText;
        ReportDeletedText.Text = report.FilesDeleted.ToString("N0");
        ReportDeletedNote.Text = $"of {report.FilesProcessed:N0} item{(report.FilesProcessed == 1 ? string.Empty : "s")} processed";
        ReportSkippedText.Text = report.FilesSkipped.ToString("N0");
        ReportSkippedNote.Text = report.ErrorCount > 0
            ? $"{report.ErrorCount} error{(report.ErrorCount == 1 ? string.Empty : "s")} reported"
            : "In use or not accessible";
        ReportDurationText.Text = report.DurationText;
        ReportDurationNote.Text = "Finished " + report.CompletedAt.ToString("HH:mm:ss");

        var cancelled = report.Summary.StartsWith("Cleanup was cancelled", StringComparison.OrdinalIgnoreCase);
        if (cancelled)
        {
            SetReportStatus("CANCELLED", "PillWarn", "Warning.Brush", "Cleanup cancelled");
        }
        else if (!report.Succeeded)
        {
            SetReportStatus("NOT COMPLETED", "PillDanger", "Danger.Brush", "Cleanup not completed");
        }
        else if (report.ErrorCount > 0)
        {
            SetReportStatus("COMPLETED WITH ERRORS", "PillWarn", "Warning.Brush", "Cleanup report");
        }
        else
        {
            SetReportStatus("COMPLETED", "PillSuccess", "Success.Brush", "Cleanup report");
        }

        if (cancelled)
        {
            ReportErrorText.Text = "The run was stopped before every selected file was processed. The figures above reflect only what was actually removed before it stopped.";
            ReportErrorNote.Visibility = Visibility.Visible;
        }
        else if (!report.Succeeded)
        {
            ReportErrorText.Text = report.FilesDeleted > 0
                ? $"The run ended with {report.ErrorCount} reported error{(report.ErrorCount == 1 ? string.Empty : "s")}. Review the breakdown below before scanning again."
                : "No files were removed. The detail below explains what stopped the run.";
            ReportErrorNote.Visibility = Visibility.Visible;
        }
        else if (report.ErrorCount > 0)
        {
            ReportErrorText.Text = $"{report.ErrorCount} error{(report.ErrorCount == 1 ? string.Empty : "s")} occurred while removing files. Those files were skipped and counted above; the first error is shown in the breakdown.";
            ReportErrorNote.Visibility = Visibility.Visible;
        }
        else
        {
            ReportErrorNote.Visibility = Visibility.Collapsed;
            ReportErrorText.Text = string.Empty;
        }

        if (!string.IsNullOrWhiteSpace(report.Detail))
        {
            ReportDetailText.Text = report.Detail;
            ReportDetailPanel.Visibility = Visibility.Visible;
        }
        else
        {
            ReportDetailText.Text = string.Empty;
            ReportDetailPanel.Visibility = Visibility.Collapsed;
        }
    }

    private void SetReportStatus(string label, string pillStyleKey, string brushKey, string headline)
    {
        ReportStatusText.Text = label;
        ReportStatusPill.Style = (Style)FindResource(pillStyleKey);
        ReportStatusText.SetResourceReference(TextBlock.ForegroundProperty, brushKey);
        ReportHeadlineText.Text = headline;
    }

    private void CloseReportButton_Click(object sender, RoutedEventArgs e)
    {
        _hasReport = false;
        ShowIdle();
        UpdateHeaderButton();
    }

    // ---------------------------------------------------------------- diagnostics --

    private void ViewLocalLog_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            var path = Path.Combine(AppInfo.DataFolder, "startup.log");
            if (!File.Exists(path))
            {
                ToastRequested?.Invoke("No diagnostic log has been written yet. Nexus creates it at the next start.", false);
                return;
            }

            CommandRunner.OpenShellTarget(path);
        }
        catch (Exception ex)
        {
            ToastRequested?.Invoke("The diagnostic log could not be opened: " + ex.Message, false);
        }
    }

    // -------------------------------------------------------------------- motion --

    private void ScanPulseTrack_SizeChanged(object sender, SizeChangedEventArgs e)
    {
        if (_scanning && ScanningCard.Visibility == Visibility.Visible && _isActive) StartScanPulseIfVisible();
    }

    private void CleanPulseTrack_SizeChanged(object sender, SizeChangedEventArgs e)
    {
        if (_cleaning && CleanPulseWrap.Visibility == Visibility.Visible && _isActive) StartCleanPulseIfVisible();
    }

    private void StartScanPulseIfVisible()
    {
        if (ScanningCard.Visibility == Visibility.Visible && _isActive)
            RunPulse(ScanPulseBar, ScanPulseTrack, ScanPulseTx);
    }

    private void StartCleanPulseIfVisible()
    {
        if (CleaningCard.Visibility == Visibility.Visible && CleanPulseWrap.Visibility == Visibility.Visible && _isActive)
            RunPulse(CleanPulseBar, CleanPulseTrack, CleanPulseTx);
    }

    private static void RunPulse(Border bar, FrameworkElement track, TranslateTransform transform)
    {
        transform.BeginAnimation(TranslateTransform.XProperty, null);

        if (!MotionPolicy.Enabled)
        {
            // Reduced motion: a small static bar shows that the step is active without movement.
            transform.X = 0;
            return;
        }

        var width = track.ActualWidth > 0 ? track.ActualWidth : 360;
        var from = -Math.Max(80, bar.Width + 8);
        var animation = new DoubleAnimation(from, width + 8, TimeSpan.FromMilliseconds(1350))
        {
            RepeatBehavior = RepeatBehavior.Forever
        };
        transform.BeginAnimation(TranslateTransform.XProperty, animation);
    }

    private static void StopPulse(TranslateTransform transform)
    {
        transform.BeginAnimation(TranslateTransform.XProperty, null);
    }

    // ----------------------------------------------------------------- view model --

    private sealed class CategoryItem : INotifyPropertyChanged
    {
        private bool _isSelected;

        public CategoryItem(CleanupCategoryResult result, bool selected)
        {
            Result = result;
            CanSelect = result.Files > 0;
            _isSelected = selected && CanSelect;
            Result.IsSelected = _isSelected;
        }

        public CleanupCategoryResult Result { get; }
        public bool CanSelect { get; }
        public bool IsRecycleBin => Result.IsRecycleBin;
        public bool IsEmpty => Result.Files == 0;
        public string Title => Result.Title;
        public string Description => Result.Description;
        public string Location => Result.Location;
        public string SizeText => Result.SizeText;
        public string CountText => Result.CountText;
        public string Note => Result.Note ?? string.Empty;
        public bool HasNote => !string.IsNullOrWhiteSpace(Result.Note);
        public bool HasGeneralNote => HasNote && !IsRecycleBin;
        public bool HasRecycleNote => HasNote && IsRecycleBin;

        public bool IsSelected
        {
            get => _isSelected;
            set
            {
                if (value && !CanSelect) return;
                if (_isSelected == value) return;
                _isSelected = value;
                Result.IsSelected = value;
                PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(IsSelected)));
                SelectionChanged?.Invoke(this, EventArgs.Empty);
            }
        }

        public event PropertyChangedEventHandler? PropertyChanged;
        public event EventHandler? SelectionChanged;
    }
}
