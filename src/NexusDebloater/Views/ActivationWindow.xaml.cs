using System;
using System.Linq;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services.Licensing;

namespace NexusDebloater.Views;

public partial class ActivationWindow : Window
{
    private static readonly CubicEase EaseOut = new() { EasingMode = EasingMode.EaseOut };
    private static readonly Brush NeutralBorder = new SolidColorBrush(Color.FromRgb(0x2E, 0x2A, 0x29));
    private static readonly Brush GoodBorder = new SolidColorBrush(Color.FromRgb(0x2F, 0x6B, 0x52));
    private static readonly Brush BadBorder = new SolidColorBrush(Color.FromRgb(0x6B, 0x33, 0x2A));
    private bool _formatting;
    private bool _activating;

    public ActivationWindow()
    {
        InitializeComponent();
        Loaded += (_, _) =>
        {
            if (System.Windows.SystemParameters.ClientAreaAnimation)
            {
                BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(200))
                {
                    EasingFunction = EaseOut
                });
            }
            else
            {
                BeginAnimation(OpacityProperty, null);
                Opacity = 1;
            }

            KeyBox.Focus();
        };

        DeviceLine.Text = $"Device {LicenseService.DevicePreview} - this PC only";

        ContentRoot.Opacity = 1;
        if (System.Windows.SystemParameters.ClientAreaAnimation)
        {
            ContentRoot.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(280))
            {
                EasingFunction = EaseOut,
                FillBehavior = FillBehavior.Stop
            });
            ContentShift.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(0, TimeSpan.FromMilliseconds(320))
            {
                EasingFunction = EaseOut
            });
        }
        else
        {
            ContentShift.Y = 0;
        }
    }

    private void KeyBox_TextChanged(object sender, System.Windows.Controls.TextChangedEventArgs e)
    {
        KeyHint.Visibility = string.IsNullOrEmpty(KeyBox.Text) ? Visibility.Visible : Visibility.Collapsed;
        if (_formatting) return;

        _formatting = true;
        try
        {
            var normalized = LicenseCodec.Normalize(KeyBox.Text);
            if (normalized.Length > 25) normalized = normalized[..25];

            var formatted = string.Join('-', normalized.Chunk(5).Select(chunk => new string(chunk)));
            if (KeyBox.Text != formatted) KeyBox.Text = formatted;
            KeyBox.CaretIndex = KeyBox.Text.Length;

            if (!_activating) UpdateKeyFeedback(normalized);
        }
        finally
        {
            _formatting = false;
        }
    }

    private void UpdateKeyFeedback(string normalized)
    {
        if (normalized.Length == 0)
        {
            KeyBoxBorder.BorderBrush = NeutralBorder;
            SetStatus(string.Empty, false);
            return;
        }

        if (normalized.Length < 25)
        {
            KeyBoxBorder.BorderBrush = NeutralBorder;
            SetStatus($"{normalized.Length} of 25 characters", false);
            return;
        }

        if (LicenseCodec.Validate(normalized))
        {
            KeyBoxBorder.BorderBrush = GoodBorder;
            SetStatus("Key format recognised - press Activate", false, "#58C79A");
        }
        else
        {
            KeyBoxBorder.BorderBrush = BadBorder;
            SetStatus("That key does not pass the signature check", true);
        }
    }

    private void KeyBox_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Enter)
        {
            Activate_Click(this, new RoutedEventArgs());
            e.Handled = true;
        }
    }

    private void Activate_Click(object sender, RoutedEventArgs e)
    {
        if (_activating) return;

        var error = LicenseService.Activate(KeyBox.Text);
        if (error is not null)
        {
            SetStatus(error, true);
            ShakeCard();
            KeyBox.Focus();
            KeyBox.SelectAll();
            return;
        }

        _activating = true;
        ActivateButton.IsEnabled = false;
        KeyBox.IsReadOnly = true;
        KeyBoxBorder.BorderBrush = GoodBorder;
        SetStatus("Licence accepted. Starting Nexus...", false, "#58C79A");

        // Hold the green state briefly, then fade into the splash instead of vanishing.
        var delay = new System.Windows.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(520) };
        delay.Tick += (_, _) =>
        {
            delay.Stop();

            if (!System.Windows.SystemParameters.ClientAreaAnimation)
            {
                DialogResult = true;
                return;
            }

            var fade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(240))
            {
                EasingFunction = EaseOut,
                FillBehavior = FillBehavior.Stop
            };
            fade.Completed += (_, _) => DialogResult = true;
            BeginAnimation(OpacityProperty, fade);
        };
        delay.Start();
    }

    private void SetStatus(string message, bool isError, string? successColor = null)
    {
        StatusText.Text = message;
        var color = isError
            ? Color.FromRgb(0xE0, 0x70, 0x5A)
            : successColor is null
                ? Color.FromRgb(0x82, 0x7E, 0x78)
                : (Color)ColorConverter.ConvertFromString(successColor);

        StatusText.Foreground = new SolidColorBrush(color);
    }

    private void ShakeCard()
    {
        if (!System.Windows.SystemParameters.ClientAreaAnimation) return;

        var animation = new DoubleAnimationUsingKeyFrames();
        animation.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        animation.KeyFrames.Add(new EasingDoubleKeyFrame(-9, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(55))));
        animation.KeyFrames.Add(new EasingDoubleKeyFrame(8, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(115))));
        animation.KeyFrames.Add(new EasingDoubleKeyFrame(-5, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(175))));
        animation.KeyFrames.Add(new EasingDoubleKeyFrame(3, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(230))));
        animation.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(290))));
        Shake.BeginAnimation(TranslateTransform.XProperty, animation);
    }

    private void HeaderBar_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ButtonState != MouseButtonState.Pressed) return;
        try { DragMove(); } catch { }
    }

    private void Cancel_Click(object sender, RoutedEventArgs e) => DialogResult = false;
}
