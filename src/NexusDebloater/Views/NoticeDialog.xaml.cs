using System;
using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shapes;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// Themed stand-in for MessageBox: every startup error used to be a white system
/// box, which is exactly the seam this pass is meant to close.
/// </summary>
public partial class NoticeDialog : Window
{
    private string? _folder;

    private NoticeDialog(string title, string message, bool error, string? detail, string? folder)
    {
        InitializeComponent();

        TitleText.Text = title;
        MessageText.Text = message;

        if (detail is not null)
        {
            DetailText.Text = detail;
            DetailPanel.Visibility = Visibility.Visible;
        }

        IconPath.Data = (Geometry)FindResource(error ? "Ico.Warning" : "Ico.Info");
        if (!error) IconPath.SetResourceReference(Shape.StrokeProperty, "Gold.Brush");

        if (folder is not null && Directory.Exists(folder))
        {
            _folder = folder;
            OpenFolderButton.Visibility = Visibility.Visible;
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
        };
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
