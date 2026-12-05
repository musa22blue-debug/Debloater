using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;

namespace NexusDebloater.Controls;

/// <summary>
/// Frame-aligned wheel scrolling. WPF jumps three lines per notch, which reads
/// as stepping; this eases the viewport instead.
/// </summary>
public static class SmoothScroll
{
    private const double PixelsPerNotch = 118;
    private const double DurationMs = 280;

    private sealed class State
    {
        public required ScrollViewer View;
        public double From;
        public double Target;
        public DateTime Started;
        public double Length;
    }

    private static readonly List<State> Active = new();
    private static bool _hooked;

    public static readonly DependencyProperty EnabledProperty = DependencyProperty.RegisterAttached(
        "Enabled", typeof(bool), typeof(SmoothScroll), new PropertyMetadata(false, OnEnabledChanged));

    public static bool GetEnabled(DependencyObject element) => (bool)element.GetValue(EnabledProperty);
    public static void SetEnabled(DependencyObject element, bool value) => element.SetValue(EnabledProperty, value);

    private static void OnEnabledChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is ScrollViewer view)
        {
            view.PreviewMouseWheel -= OnPreviewMouseWheel;
            if (e.NewValue is true) view.PreviewMouseWheel += OnPreviewMouseWheel;
            return;
        }

        // A ListBox owns its ScrollViewer; attach after the template has built it.
        if (d is ItemsControl items)
        {
            items.Loaded -= OnItemsControlLoaded;
            if (e.NewValue is true) items.Loaded += OnItemsControlLoaded;
        }
    }

    private static void OnItemsControlLoaded(object sender, RoutedEventArgs e)
    {
        if (sender is not ItemsControl items) return;
        items.Loaded -= OnItemsControlLoaded;
        items.ApplyTemplate();

        var view = FindScrollViewer(items);
        if (view is null) return;

        view.PreviewMouseWheel -= OnPreviewMouseWheel;
        view.PreviewMouseWheel += OnPreviewMouseWheel;
    }

    private static ScrollViewer? FindScrollViewer(DependencyObject root)
    {
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(root); i++)
        {
            var child = VisualTreeHelper.GetChild(root, i);
            if (child is ScrollViewer view) return view;
            if (FindScrollViewer(child) is { } nested) return nested;
        }

        return null;
    }

    /// <summary>Stops any in-flight glide so a page change is not dragged back by it.</summary>
    public static void Cancel(ScrollViewer view)
    {
        Active.RemoveAll(state => ReferenceEquals(state.View, view));
        if (Active.Count > 0 || !_hooked) return;

        CompositionTarget.Rendering -= OnRendering;
        _hooked = false;
    }

    private static void OnPreviewMouseWheel(object sender, MouseWheelEventArgs e)
    {
        if (sender is not ScrollViewer view || e.Handled) return;
        if (view.ScrollableHeight <= 0.5 || e.Delta == 0) return;

        e.Handled = true;

        // A logical-scrolling viewer measures offsets in items, not pixels; convert
        // the step so one notch is still the same visual distance. Pixel-unit and
        // physical viewers have a viewport/height ratio of about 1.
        var step = -e.Delta / 120.0 * PixelsPerNotch;
        if (view.CanContentScroll && view.ActualHeight > 1 && view.ViewportHeight > 0)
            step *= view.ViewportHeight / view.ActualHeight;

        var state = Find(view);

        state.From = view.VerticalOffset;
        state.Target = Clamp(state.Target + step, view);
        state.Started = DateTime.UtcNow;
        state.Length = DurationMs;
        Hook();
    }

    private static State Find(ScrollViewer view)
    {
        var state = Active.Find(s => ReferenceEquals(s.View, view));
        if (state is not null) return state;

        state = new State { View = view, From = view.VerticalOffset, Target = view.VerticalOffset };
        Active.Add(state);
        return state;
    }

    private static double Clamp(double value, ScrollViewer view) =>
        Math.Clamp(value, 0, Math.Max(0, view.ScrollableHeight));

    private static void Hook()
    {
        if (_hooked) return;
        _hooked = true;
        CompositionTarget.Rendering += OnRendering;
    }

    private static void OnRendering(object? sender, EventArgs e)
    {
        var now = DateTime.UtcNow;

        for (var i = Active.Count - 1; i >= 0; i--)
        {
            var state = Active[i];
            var progress = Math.Clamp((now - state.Started).TotalMilliseconds / state.Length, 0, 1);
            var eased = 1 - Math.Pow(1 - progress, 4);
            var target = Clamp(state.Target, state.View);
            state.View.ScrollToVerticalOffset(state.From + (target - state.From) * eased);

            if (progress >= 1) Active.RemoveAt(i);
        }

        if (Active.Count > 0) return;

        CompositionTarget.Rendering -= OnRendering;
        _hooked = false;
    }
}
