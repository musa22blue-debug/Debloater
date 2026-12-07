using System;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Views;

/// <summary>
/// The definitive in-app answer to "which build is this?". It reports the
/// semantic version, update stamp, build kind, write time, executable and data
/// folder, and can copy all of it into a report.
/// </summary>
public partial class BuildInfoDialog : Window
{
    private static readonly Color Clean = Color.FromRgb(0x6F, 0xD6, 0xA0);
    private static readonly Color Dirty = Color.FromRgb(0xFF, 0xC9, 0x78);
    private static readonly Color Local = Color.FromRgb(0x8F, 0xBC, 0xFF);

    private bool _copying;

    private BuildInfoDialog()
    {
        InitializeComponent();

        VersionText.Text = AppInfo.Display;
        StampText.Text = AppInfo.UpdateStamp;
        ClockText.Text = "· " + AppInfo.BuildAgeText;
        KindText.Text = AppInfo.BuildKind;
        NoteText.Text = AppInfo.BuildNote;
        HeadlineText.Text = AppInfo.IsLocal ? "This copy of Nexus" : "This build of Nexus";
        FootnoteText.Text = AppInfo.State switch
        {
            BuildState.Local => $"The semantic version stays {AppInfo.Display} between builds. This copy " +
                                "carries no Git stamp, so the built time is what distinguishes one rebuild from the next.",
            BuildState.Dirty => $"The semantic version stays {AppInfo.Display} between builds. The stamp " +
                                "names the base commit and -dirty means local edits were included; the built time " +
                                "distinguishes rebuilds of the same stamp.",
            _ => $"The semantic version stays {AppInfo.Display} between builds. The stamp identifies the " +
                 "committed source revision, and the built time distinguishes rebuilds of it."
        };

        BuiltValue.Text = AppInfo.BuildTimeText;
        ExeValue.Text = AppInfo.ExecutablePath;
        DataValue.Text = AppInfo.DataFolder;

        ExeValue.ToolTip = AppInfo.ExecutablePath;
        DataValue.ToolTip = AppInfo.DataFolder;

        BodyScroll.MaxHeight = Math.Max(200, SystemParameters.WorkArea.Height - 220);
        MaxHeight = Math.Max(320, SystemParameters.WorkArea.Height - 24);

        var tint = AppInfo.State switch
        {
            BuildState.Local => Local,
            BuildState.Dirty => Dirty,
            _ => Clean
        };
        var solid = Frozen(tint);
        StateDot.Fill = solid;
        StateIcon.Stroke = solid;
        StateTile.Background = Frozen(Color.FromArgb(0x26, tint.R, tint.G, tint.B));
        StateTile.BorderBrush = Frozen(Color.FromArgb(0x55, tint.R, tint.G, tint.B));

        Loaded += (_, _) =>
        {
            if (!MotionPolicy.Enabled)
            {
                BeginAnimation(OpacityProperty, null);
                Opacity = 1;
                return;
            }

            BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(160))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut },
                FillBehavior = FillBehavior.Stop
            });
        };
    }

    private static SolidColorBrush Frozen(Color color)
    {
        var brush = new SolidColorBrush(color);
        brush.Freeze();
        return brush;
    }

    public static void Show(Window? owner)
    {
        try
        {
            var dialog = new BuildInfoDialog();

            if (owner is not null && owner.IsVisible && !ReferenceEquals(owner, dialog))
            {
                dialog.Owner = owner;
                dialog.WindowStartupLocation = WindowStartupLocation.CenterOwner;
            }

            dialog.ShowDialog();
        }
        catch
        {
            // The identity must stay reachable even if the themed window fails.
            MessageBox.Show(AppInfo.BuildReport, "Build info", MessageBoxButton.OK, MessageBoxImage.Information);
        }
    }

    private async void Copy_Click(object sender, RoutedEventArgs e)
    {
        if (_copying) return;

        _copying = true;
        var copied = false;

        try
        {
            Clipboard.SetText(AppInfo.BuildReport);
            copied = true;
            CopyButton.Content = "Copied";
            await Task.Delay(1500);
        }
        catch
        {
            CopyButton.Content = "Copy failed";
        }
        finally
        {
            if (copied) CopyButton.Content = "Copy details";
            _copying = false;
        }
    }

    private void Close_Click(object sender, RoutedEventArgs e) => Close();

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
            if (Keyboard.FocusedElement is ButtonBase focused)
                focused.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
            else
                Close();

            e.Handled = true;
        }

        base.OnKeyDown(e);
    }
}
