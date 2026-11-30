using System;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;

namespace NexusDebloater.Controls;

/// <summary>
/// Hover/press scaling that owns its transform. A transform declared in a Style
/// setter can be frozen, and animating a frozen transform fails at runtime, so
/// this behavior creates a writable local transform for every element instead.
/// </summary>
public static class InteractiveMotion
{
    private static readonly CubicEase Ease = new() { EasingMode = EasingMode.EaseOut };

    public static readonly DependencyProperty EnabledProperty = DependencyProperty.RegisterAttached(
        "Enabled", typeof(bool), typeof(InteractiveMotion), new PropertyMetadata(false, OnEnabledChanged));

    public static readonly DependencyProperty HoverScaleProperty = DependencyProperty.RegisterAttached(
        "HoverScale", typeof(double), typeof(InteractiveMotion), new PropertyMetadata(1.03));

    public static readonly DependencyProperty PressScaleProperty = DependencyProperty.RegisterAttached(
        "PressScale", typeof(double), typeof(InteractiveMotion), new PropertyMetadata(0.98));

    public static bool GetEnabled(DependencyObject element) => (bool)element.GetValue(EnabledProperty);
    public static void SetEnabled(DependencyObject element, bool value) => element.SetValue(EnabledProperty, value);

    public static double GetHoverScale(DependencyObject element) => (double)element.GetValue(HoverScaleProperty);
    public static void SetHoverScale(DependencyObject element, double value) => element.SetValue(HoverScaleProperty, value);

    public static double GetPressScale(DependencyObject element) => (double)element.GetValue(PressScaleProperty);
    public static void SetPressScale(DependencyObject element, double value) => element.SetValue(PressScaleProperty, value);

    private static void OnEnabledChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not FrameworkElement element) return;

        element.MouseEnter -= OnMouseEnter;
        element.MouseLeave -= OnMouseLeave;
        element.PreviewMouseLeftButtonDown -= OnMouseDown;
        element.PreviewMouseLeftButtonUp -= OnMouseUp;
        element.LostMouseCapture -= OnLostCapture;

        if (e.NewValue is not true) return;

        EnsureScale(element);
        element.MouseEnter += OnMouseEnter;
        element.MouseLeave += OnMouseLeave;
        element.PreviewMouseLeftButtonDown += OnMouseDown;
        element.PreviewMouseLeftButtonUp += OnMouseUp;
        element.LostMouseCapture += OnLostCapture;
    }

    private static void OnMouseEnter(object sender, MouseEventArgs e)
    {
        if (sender is FrameworkElement element) Animate(element, GetHoverScale(element), 170);
    }

    private static void OnMouseLeave(object sender, MouseEventArgs e)
    {
        if (sender is FrameworkElement element) Animate(element, 1.0, 190);
    }

    private static void OnMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (sender is FrameworkElement element) Animate(element, GetPressScale(element), 90);
    }

    private static void OnMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (sender is FrameworkElement element)
            Animate(element, element.IsMouseOver ? GetHoverScale(element) : 1.0, 140);
    }

    private static void OnLostCapture(object sender, MouseEventArgs e)
    {
        if (sender is FrameworkElement element)
            Animate(element, element.IsMouseOver ? GetHoverScale(element) : 1.0, 140);
    }

    private static void Animate(FrameworkElement element, double target, int milliseconds)
    {
        var scale = FindScale(element.RenderTransform);
        if (scale is null || scale.IsFrozen) scale = EnsureScale(element);

        var duration = TimeSpan.FromMilliseconds(milliseconds);
        scale.BeginAnimation(ScaleTransform.ScaleXProperty,
            new DoubleAnimation(target, duration) { EasingFunction = Ease });
        scale.BeginAnimation(ScaleTransform.ScaleYProperty,
            new DoubleAnimation(target, duration) { EasingFunction = Ease });
    }

    /// <summary>Adds a writable scale transform without disturbing transforms already on the element.</summary>
    private static ScaleTransform EnsureScale(FrameworkElement element)
    {
        var existing = FindScale(element.RenderTransform);
        if (existing is { IsFrozen: false }) return existing;

        var scale = new ScaleTransform(1, 1);
        element.RenderTransformOrigin = new Point(0.5, 0.5);

        var current = element.RenderTransform;
        if (current is null || ReferenceEquals(current, Transform.Identity))
        {
            element.RenderTransform = scale;
        }
        else if (existing is null && current is TransformGroup { IsFrozen: false } group)
        {
            group.Children.Add(scale);
        }
        else
        {
            element.RenderTransform = new TransformGroup { Children = { current, scale } };
        }

        return scale;
    }

    private static ScaleTransform? FindScale(Transform? transform) => transform switch
    {
        ScaleTransform scale => scale,
        TransformGroup group => FindInGroup(group),
        _ => null
    };

    private static ScaleTransform? FindInGroup(TransformGroup group)
    {
        ScaleTransform? frozen = null;
        foreach (var child in group.Children)
        {
            if (FindScale(child) is not { } found) continue;
            if (!found.IsFrozen) return found;
            frozen ??= found;
        }

        return frozen;
    }
}
