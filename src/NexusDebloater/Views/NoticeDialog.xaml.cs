using System;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using System.Windows.Threading;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// Themed stand-in for MessageBox. A notice now reads as a real surface: one
/// accent edge, one icon well, a short kicker, the message, and copyable detail.
/// </summary>
public partial class NoticeDialog : Window
{
    private string? _folder;

    private NoticeDialog(string title, string message, bool error, string? detail, string? folder)
    {
        InitializeComponent();

        TitleText.Text = title;
        MessageText.Text = message;
        KickerText.Text = error ? "NEEDS ATTENTION" : "NOTE";
        BuildText.Text = $"{AppInfo.ShortDisplay} · built {AppInfo.BuildClock}";

        if (detail is not null)
        {
            DetailText.Text = detail;
            DetailPanel.Visibility = Visibility.Visible;
        }
        else
        {
            CopyButton.Visibility = Visibility.Collapsed;
        }

        IconPath.Data = (Geometry)FindResource(error ? "Ico.Warning" : "Ico.Info");
        if (error)
        {
            IconPath.SetResourceReference(Shape.StrokeProperty, "Danger.Brush");
            IconWell.SetResourceReference(Border.BackgroundProperty, "Danger.Tint");
            IconWell.SetResourceReference(Border.BorderBrushProperty, "Danger.Rim");
            KickerText.SetResourceReference(TextBlock.ForegroundProperty, "Danger.Brush");
            EdgeBar.SetResourceReference(Border.BackgroundProperty, "Danger.Brush");
            KickerText.Text = "NEEDS ATTENTION";
        }
        else
        {
            IconPath.SetResourceReference(Shape.StrokeProperty, "Accent.Soft");
        }

        if (folder is not null && Directory.Exists(folder))
        {
            _folder = folder;
            OpenFolderButton.Visibility = Visibility.Visible;
        }

        Loaded += OnLoaded;
    }

    private void OnLoaded(object sender, RoutedEventArgs e)
    {
        if (!MotionPolicy.Enabled)
        {
            BeginAnimation(OpacityProperty, null);
            Opacity = 1;
            ShellScale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
            ShellScale.BeginAnimation(ScaleTransform.ScaleYProperty, null);
            ShellScale.ScaleX = 1;
            ShellScale.ScaleY = 1;
            return;
        }

        BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(150))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
            FillBehavior = FillBehavior.Stop
        });

        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
        ShellScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(0.985, 1, TimeSpan.FromMilliseconds(220)) { EasingFunction = ease });
        ShellScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(0.985, 1, TimeSpan.FromMilliseconds(220)) { EasingFunction = ease });
    }

    public static void Show(string title, string message, string? detail = null, bool error = true,
        string? folder = null)
    {
        try
        {
            var dialog = new NoticeDialog(title, message, error, detail, folder);

            var owner = Application.Current?.MainWindow;
            if (owner is not null && owner.IsVisible && !ReferenceEquals(owner, dialog))
            {
                dialog.Owner = owner;
                dialog.WindowStartupLocation = WindowStartupLocation.CenterOwner;
            }

            dialog.ShowDialog();
        }
        catch
        {
            // If the themed window itself cannot be built, never lose the message.
            MessageBox.Show(message + (detail is null ? string.Empty : Environment.NewLine + Environment.NewLine + detail),
                title, MessageBoxButton.OK, error ? MessageBoxImage.Error : MessageBoxImage.Warning);
        }
    }

    private void Ok_Click(object sender, RoutedEventArgs e) => Close();

    private void Copy_Click(object sender, RoutedEventArgs e)
    {
        try
        {
            Clipboard.SetText(MessageText.Text + Environment.NewLine + Environment.NewLine + DetailText.Text);
            CopyButton.Content = "Copied";
            var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1.4) };
            timer.Tick += (_, _) =>
            {
                timer.Stop();
                CopyButton.Content = "Copy";
            };
            timer.Start();
        }
        catch
        {
            CopyButton.Content = "No clipboard";
        }
    }

    private void OpenFolder_Click(object sender, RoutedEventArgs e)
    {
        if (_folder is null) return;

        try
        {
            Process.Start(new ProcessStartInfo("explorer.exe", $"\"{_folder}\"") { UseShellExecute = true });
        }
        catch
        {
        }
    }

    private void Shell_MouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton != MouseButton.Left) return;

        try
        {
            DragMove();
        }
        catch (InvalidOperationException)
        {
        }
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            Close();
            e.Handled = true;
        }
        else if (e.Key == Key.Enter)
        {
            if (Keyboard.FocusedElement is System.Windows.Controls.Primitives.ButtonBase focused)
                focused.RaiseEvent(new RoutedEventArgs(System.Windows.Controls.Primitives.ButtonBase.ClickEvent));
            else
                Close();

            e.Handled = true;
        }

        base.OnKeyDown(e);
    }
}
