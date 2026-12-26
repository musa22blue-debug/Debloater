using System;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// In-app replacement for the system SaveFileDialog. Validates the folder and
/// file name inline and only closes when the path is usable.
/// </summary>
public partial class SaveReportDialog : Window
{
    private bool _markdown;

    public string SavedPath { get; private set; } = string.Empty;

    public SaveReportDialog(string baseName)
    {
        InitializeComponent();

        NameBox.Text = baseName;

        var remembered = AppState.Read("exportFolder");
        FolderBox.Text = !string.IsNullOrWhiteSpace(remembered) && Directory.Exists(remembered)
            ? remembered
            : DefaultFolder();

        if (AppState.Read("exportFormat") == "md")
        {
            _markdown = true;
            ExtensionLabel.Text = ".md";
            HtmlChip.IsChecked = false;
            MdChip.IsChecked = true;
        }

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
            NameBox.Focus();
            NameBox.SelectAll();
            RefreshHint();
        };
    }

    private Brush Themed(string key, string fallbackKey)
    {
        if (TryFindResource(key) is Brush brush) return brush;
        if (TryFindResource(fallbackKey) is Brush fallback) return fallback;
        return Brushes.Transparent;
    }

    private static string DefaultFolder()
    {
        var desktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
        if (!string.IsNullOrWhiteSpace(desktop) && Directory.Exists(desktop)) return desktop;

        var docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        if (!string.IsNullOrWhiteSpace(docs) && Directory.Exists(docs)) return docs;

        return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    }

    private string Extension => _markdown ? ".md" : ".html";

    private string FullPath
    {
        get
        {
            var name = Sanitise(NameBox.Text);
            var folder = FolderBox.Text.Trim().Trim('"');
            return string.IsNullOrEmpty(name) || string.IsNullOrEmpty(folder)
                ? string.Empty
                : Path.Combine(folder, name + Extension);
        }
    }

    private static string Sanitise(string raw)
    {
        var name = raw.Trim();
        foreach (var c in Path.GetInvalidFileNameChars()) name = name.Replace(c, '-');
        return name.Trim('.', ' ');
    }

    private void NameBox_TextChanged(object sender, TextChangedEventArgs e) => RefreshHint();

    private void FolderBox_TextChanged(object sender, TextChangedEventArgs e) => RefreshHint();

    private void RefreshHint()
    {
        if (Hint is null) return;

        var okBorder = Themed("Surface.Border", "Surface.Border");
        var badBorder = Themed("Danger.Brush", "Text.Primary");
        var warnFg = Themed("Warning.Brush", "Text.Primary");
        var errorFg = Themed("Danger.Brush", "Text.Primary");
        var quietFg = Themed("Text.Secondary", "Text.Primary");

        var name = Sanitise(NameBox.Text);
        if (name.Length == 0)
        {
            SetHint("Give the file a name.", errorFg, badBorder, NameField);
            FolderField.BorderBrush = Directory.Exists(FolderBox.Text.Trim().Trim('"')) ? okBorder : badBorder;
            return;
        }

        var folder = FolderBox.Text.Trim().Trim('"');
        if (folder.Length == 0 || !Directory.Exists(folder))
        {
            SetHint("That folder does not exist. Use a shortcut below or paste a valid path.",
                errorFg, badBorder, FolderField, NameField);
            return;
        }

        var path = FullPath;
        if (File.Exists(path))
        {
            SetHint("This file already exists - saving replaces it.", warnFg, okBorder, NameField, FolderField);
            SaveButton.Content = "Replace file";
        }
        else
        {
            SetHint("Ready to save in " + folder, quietFg, okBorder, NameField, FolderField);
            SaveButton.Content = "Save report";
        }
    }

    private void SetHint(string text, Brush fg, Brush border, params Border[] fields)
    {
        Hint.Text = text;
        Hint.Foreground = fg;

        foreach (var field in fields)
        {
            field.BorderBrush = border;
        }
    }

    private void SetFormat(bool markdown)
    {
        _markdown = markdown;
        ExtensionLabel.Text = Extension;
        HtmlChip.IsChecked = !markdown;
        MdChip.IsChecked = markdown;
        RefreshHint();
    }

    private void FormatHtml_Click(object sender, RoutedEventArgs e) => SetFormat(false);

    private void FormatMarkdown_Click(object sender, RoutedEventArgs e) => SetFormat(true);

    private void QuickDesktop_Click(object sender, RoutedEventArgs e) =>
        FolderBox.Text = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);

    private void QuickDocuments_Click(object sender, RoutedEventArgs e) =>
        FolderBox.Text = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);

    private void QuickDownloads_Click(object sender, RoutedEventArgs e) =>
        FolderBox.Text = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");

    private void Save_Click(object sender, RoutedEventArgs e)
    {
        var path = FullPath;
        var folder = FolderBox.Text.Trim().Trim('"');

        if (Sanitise(NameBox.Text).Length == 0 || !Directory.Exists(folder) || path.Length == 0)
        {
            RefreshHint();
            return;
        }

        SavedPath = path;
        AppState.Write("exportFolder", folder);
        AppState.Write("exportFormat", _markdown ? "md" : "html");
        DialogResult = true;
    }

    private void Browse_Click(object sender, RoutedEventArgs e)
    {
        var start = FolderBox.Text.Trim();
        var picker = new FolderBrowserDialog(Directory.Exists(start) ? start : DefaultFolder()) { Owner = this };

        if (picker.ShowDialog() == true && picker.SelectedPath.Length > 0)
        {
            FolderBox.Text = picker.SelectedPath;
        }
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
            // Button released before the drag started.
        }
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.Handled)
        {
            base.OnKeyDown(e);
            return;
        }

        if (e.Key == Key.Escape)
        {
            DialogResult = false;
            e.Handled = true;
        }
        else if (e.Key == Key.Enter)
        {
            // Enter presses the focused button (Browse, Cancel, a format chip)
            // and only saves when focus is in a text field.
            if (Keyboard.FocusedElement is ButtonBase focused)
                focused.RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent));
            else
                Save_Click(this, new RoutedEventArgs());
            e.Handled = true;
        }

        base.OnKeyDown(e);
    }
}
