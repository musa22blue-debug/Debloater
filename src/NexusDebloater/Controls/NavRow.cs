using System;
using System.Windows;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Animation;
using NexusDebloater.Services;

namespace NexusDebloater.Controls;

/// <summary>
/// A sidebar navigation row: icon tile, title, optional subtitle and count.
/// The active visuals live in the template so keyboard, mouse and automation
/// selection all read the same state. Only the hover wash is animated, and only
/// through MotionPolicy.
/// </summary>
public class NavRow : Button
{
    public static readonly DependencyProperty BadgeProperty = DependencyProperty.Register(
        nameof(Badge), typeof(string), typeof(NavRow),
        new PropertyMetadata(string.Empty, (d, _) => ((NavRow)d).HasBadge = !string.IsNullOrEmpty(((NavRow)d).Badge)));

    public static readonly DependencyProperty HasBadgeProperty = DependencyProperty.Register(
        nameof(HasBadge), typeof(bool), typeof(NavRow), new PropertyMetadata(false));

    public static readonly DependencyProperty IsActiveProperty = DependencyProperty.Register(
        nameof(IsActive), typeof(bool), typeof(NavRow), new PropertyMetadata(false, OnIsActiveChanged));

    public static readonly DependencyProperty AccentBrushProperty = DependencyProperty.Register(
        nameof(AccentBrush), typeof(Brush), typeof(NavRow), new PropertyMetadata(null));

    public static readonly DependencyProperty IconGeometryProperty = DependencyProperty.Register(
        nameof(IconGeometry), typeof(Geometry), typeof(NavRow), new PropertyMetadata(null));

    public static readonly DependencyProperty SubtitleProperty = DependencyProperty.Register(
        nameof(Subtitle), typeof(string), typeof(NavRow), new PropertyMetadata(string.Empty));

    private Border? _hoverFill;

    protected override AutomationPeer OnCreateAutomationPeer() => new NavRowAutomationPeer(this);

    public string Badge
    {
        get => (string)GetValue(BadgeProperty);
        set => SetValue(BadgeProperty, value);
    }

    public bool HasBadge
    {
        get => (bool)GetValue(HasBadgeProperty);
        private set => SetValue(HasBadgeProperty, value);
    }

    public bool IsActive
    {
        get => (bool)GetValue(IsActiveProperty);
        set => SetValue(IsActiveProperty, value);
    }

    public Brush? AccentBrush
    {
        get => (Brush?)GetValue(AccentBrushProperty);
        set => SetValue(AccentBrushProperty, value);
    }

    public Geometry? IconGeometry
    {
        get => (Geometry?)GetValue(IconGeometryProperty);
        set => SetValue(IconGeometryProperty, value);
    }

    public string Subtitle
    {
        get => (string)GetValue(SubtitleProperty);
        set => SetValue(SubtitleProperty, value);
    }

    public NavRow()
    {
        MouseEnter += (_, _) => FadeHover(1);
        MouseLeave += (_, _) => FadeHover(0);
        Loaded += (_, _) =>
        {
            MotionPolicy.Changed -= OnMotionPolicyChanged;
            MotionPolicy.Changed += OnMotionPolicyChanged;
        };
        Unloaded += (_, _) => MotionPolicy.Changed -= OnMotionPolicyChanged;
    }

    public override void OnApplyTemplate()
    {
        base.OnApplyTemplate();
        _hoverFill = GetTemplateChild("Hover") as Border;
        if (_hoverFill is not null) _hoverFill.Opacity = IsMouseOver && !IsActive ? 1 : 0;
    }

    private void OnMotionPolicyChanged(object? sender, EventArgs e)
    {
        if (MotionPolicy.Enabled || _hoverFill is null) return;
        _hoverFill.BeginAnimation(OpacityProperty, null);
        _hoverFill.Opacity = IsMouseOver && !IsActive ? 1 : 0;
    }

    private void FadeHover(double target)
    {
        if (_hoverFill is null) return;
        if (!MotionPolicy.Enabled)
        {
            _hoverFill.BeginAnimation(OpacityProperty, null);
            _hoverFill.Opacity = target;
            return;
        }

        _hoverFill.BeginAnimation(OpacityProperty,
            new DoubleAnimation(target, TimeSpan.FromMilliseconds(target > 0 ? 140 : 180))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            });
    }

    private static void OnIsActiveChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not NavRow row) return;

        if (UIElementAutomationPeer.FromElement(row) is not { } peer) return;
        peer.RaiseAutomationEvent((bool)e.NewValue
            ? AutomationEvents.SelectionItemPatternOnElementSelected
            : AutomationEvents.SelectionItemPatternOnElementRemovedFromSelection);
    }
}

/// <summary>Exposes the current section through UI Automation as a list item.</summary>
public sealed class NavRowAutomationPeer : ButtonAutomationPeer, ISelectionItemProvider
{
    public NavRowAutomationPeer(NavRow owner) : base(owner)
    {
    }

    private NavRow Nav => (NavRow)Owner;

    public bool IsSelected => Nav.IsActive;

    public IRawElementProviderSimple SelectionContainer => null!;

    public void AddToSelection()
    {
        if (Nav.IsActive) return;
        Nav.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
    }

    public void RemoveFromSelection()
    {
        // The current section cannot be cleared without navigating somewhere else.
    }

    public void Select()
    {
        if (Nav.IsActive) return;
        Nav.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent));
    }

    public override object? GetPattern(PatternInterface patternInterface) =>
        patternInterface == PatternInterface.SelectionItem ? this : base.GetPattern(patternInterface);

    protected override string GetClassNameCore() => "NavRow";

    protected override AutomationControlType GetAutomationControlTypeCore() => AutomationControlType.ListItem;

    protected override string GetHelpTextCore() => Nav.IsActive ? "Current section" : "Open section";

    protected override string GetItemStatusCore() => Nav.IsActive ? "Selected" : string.Empty;
}
