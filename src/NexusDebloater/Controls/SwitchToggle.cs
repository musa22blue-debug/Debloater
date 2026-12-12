using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Controls;

/// <summary>
/// A switch whose thumb is positioned in code, not by a trigger animation.
/// That gives two guarantees: a switch created checked paints in the right
/// place on first load, and the slide is gated by <see cref="MotionPolicy"/>.
/// The track colour and border stay in the ToggleSwitch style.
/// </summary>
public sealed class SwitchToggle : ToggleButton
{
    private const double Left = 3;
    private const double Right = 21;

    private Border? _thumb;

    public SwitchToggle()
    {
        // Checked/Unchecked fire for a click, a key press and a direct IsChecked
        // assignment, so a switch restored from saved state paints correctly.
        Checked += (_, _) => Place(MotionPolicy.Enabled && IsVisible);
        Unchecked += (_, _) => Place(MotionPolicy.Enabled && IsVisible);
        Loaded += (_, _) =>
        {
            MotionPolicy.Changed -= OnMotionPolicyChanged;
            MotionPolicy.Changed += OnMotionPolicyChanged;
            Place(false);
        };
        Unloaded += (_, _) => MotionPolicy.Changed -= OnMotionPolicyChanged;
    }

    public override void OnApplyTemplate()
    {
        base.OnApplyTemplate();
        _thumb = GetTemplateChild("Thumb") as Border;
        Place(false);
    }

    private void OnMotionPolicyChanged(object? sender, EventArgs e) => Place(false);

    private void Place(bool animate)
    {
        if (_thumb is null) return;

        var on = IsChecked == true;
        var target = new Thickness(on ? Right : Left, 0, 0, 0);
        _thumb.BeginAnimation(FrameworkElement.MarginProperty, null);

        if (!animate || !MotionPolicy.Enabled)
        {
            _thumb.Margin = target;
            return;
        }

        var from = new Thickness(on ? Left : Right, 0, 0, 0);
        _thumb.BeginAnimation(FrameworkElement.MarginProperty,
            new ThicknessAnimation(from, target, TimeSpan.FromMilliseconds(150))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            });
    }
}
