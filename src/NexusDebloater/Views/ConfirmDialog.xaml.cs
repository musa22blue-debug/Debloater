using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// One shared confirmation surface for removal, cleanup, backups and history
/// clearing. The confirm button uses the danger style when the action removes
/// something; neutral actions keep the primary accent.
/// </summary>
public partial class ConfirmDialog : Window
{
    private ConfirmDialog(string kicker, string title, string message, string? warning, string? detail,
        string confirmText, bool danger)
    {
        InitializeComponent();

        KickerText.Text = kicker;
        TitleText.Text = title;
        MessageText.Text = message;
        BuildText.Text = $"{AppInfo.ShortDisplay} · built {AppInfo.BuildClock}";
        ConfirmButton.Content = confirmText;
        ConfirmButton.Style = (Style)FindResource(danger ? "DangerButtonStyle" : "PrimaryButtonStyle");

        if (!string.IsNullOrWhiteSpace(warning))
        {
            WarningText.Text = warning;
            WarningPanel.Visibility = Visibility.Visible;
        }

        if (!string.IsNullOrWhiteSpace(detail))
        {
            DetailText.Text = detail;
            DetailPanel.Visibility = Visibility.Visible;
        }

        if (danger)
        {
            EdgeBar.SetResourceReference(Border.BackgroundProperty, "Danger.Brush");
            IconWell.SetResourceReference(Border.BackgroundProperty, "Danger.Tint");
            IconWell.SetResourceReference(Border.BorderBrushProperty, "Danger.Rim");
            IconPath.SetResourceReference(System.Windows.Shapes.Shape.StrokeProperty, "Danger.Brush");
            KickerText.SetResourceReference(System.Windows.Controls.TextBlock.ForegroundProperty, "Danger.Brush");
        }

        Loaded += OnLoaded;
    }

    private void OnLoaded(object sender, RoutedEventArgs e)
    {
        if (!MotionPolicy.Enabled)
        {
            BeginAnimation(OpacityProperty, null);
            Opacity = 1;
            ShellScale.ScaleX = ShellScale.ScaleY = 1;
            ConfirmButton.Focus();
            return;
        }

        BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(160))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
            FillBehavior = FillBehavior.Stop
        });
        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
        ShellScale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(0.985, 1, TimeSpan.FromMilliseconds(210)) { EasingFunction = ease });
        ShellScale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(0.985, 1, TimeSpan.FromMilliseconds(210)) { EasingFunction = ease });
        ConfirmButton.Focus();
    }

    public static bool Ask(Window? owner, string kicker, string title, string message,
        string confirmText = "Continue", string? warning = null, string? detail = null, bool danger = true)
    {
        var dialog = new ConfirmDialog(kicker, title, message, warning, detail, confirmText, danger);
        if (owner is not null && owner.IsVisible && !ReferenceEquals(owner, dialog))
        {
            dialog.Owner = owner;
            dialog.WindowStartupLocation = WindowStartupLocation.CenterOwner;
        }

        return dialog.ShowDialog() == true;
    }

    private void Confirm_Click(object sender, RoutedEventArgs e)
    {
        DialogResult = true;
        Close();
    }

    private void Cancel_Click(object sender, RoutedEventArgs e)
    {
        DialogResult = false;
        Close();
    }

    private void Shell_MouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton != MouseButton.Left) return;
        try { DragMove(); } catch (InvalidOperationException) { }
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            DialogResult = false;
            Close();
            e.Handled = true;
        }

        base.OnKeyDown(e);
    }
}
