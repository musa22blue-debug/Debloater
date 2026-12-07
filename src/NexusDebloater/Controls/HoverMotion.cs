using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Controls;

/// <summary>
/// A small, shared hover treatment for surfaces that should feel lifted when the
/// pointer is over them. It only moves the element by a few pixels, respects the
/// motion policy, and never blocks hit testing or layout.
/// </summary>
public static class HoverMotion
{
    public static readonly DependencyProperty LiftProperty = DependencyProperty.RegisterAttached(
        "Lift", typeof(bool), typeof(HoverMotion), new PropertyMetadata(false, OnLiftChanged));

    private static readonly DependencyProperty OffsetProperty = DependencyProperty.RegisterAttached(
        "Offset", typeof(TranslateTransform), typeof(HoverMotion), new PropertyMetadata(null));

    public static void SetLift(DependencyObject element, bool value) => element.SetValue(LiftProperty, value);

    public static bool GetLift(DependencyObject element) => (bool)element.GetValue(LiftProperty);

    private static void OnLiftChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not FrameworkElement element) return;

        if ((bool)e.NewValue)
        {
            element.MouseEnter += OnEnter;
            element.MouseLeave += OnLeave;
        }
        else
        {
            element.MouseEnter -= OnEnter;
            element.MouseLeave -= OnLeave;
        }
    }

    private static void OnEnter(object sender, System.Windows.Input.MouseEventArgs e)
    {
        if (sender is FrameworkElement element) Move(element, -4, 190);
    }

    private static void OnLeave(object sender, System.Windows.Input.MouseEventArgs e)
    {
        if (sender is FrameworkElement element) Move(element, 0, 240);
    }

    private static void Move(FrameworkElement element, double y, int milliseconds)
    {
        var offset = GetOrCreate(element);

        if (!MotionPolicy.Enabled)
        {
            offset.BeginAnimation(TranslateTransform.YProperty, null);
            offset.Y = 0;
            return;
        }

        offset.BeginAnimation(TranslateTransform.YProperty,
            new DoubleAnimation(y, TimeSpan.FromMilliseconds(milliseconds))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            });
    }

    private static TranslateTransform GetOrCreate(FrameworkElement element)
    {
        if (element.GetValue(OffsetProperty) is TranslateTransform existing) return existing;

        var offset = new TranslateTransform();

        // Preserve any transform the view already applied; cards generally have
        // none, but a transform group keeps this composable.
        var current = element.RenderTransform;
        element.RenderTransform = current is null || ReferenceEquals(current, Transform.Identity)
            ? offset
            : new TransformGroup { Children = { current, offset } };

        element.SetValue(OffsetProperty, offset);
        return offset;
    }
}
