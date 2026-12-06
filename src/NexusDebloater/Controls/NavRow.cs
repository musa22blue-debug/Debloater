using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;

namespace NexusDebloater.Controls;

/// <summary>
/// A sidebar row: icon, label and an optional count, with a real active state.
/// A plain Button could not own the count chip or highlight it on selection.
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

    /// <summary>The bespoke stroke icon every destination draws in its own hue.</summary>
    public static readonly DependencyProperty IconGeometryProperty = DependencyProperty.Register(
        nameof(IconGeometry), typeof(Geometry), typeof(NavRow), new PropertyMetadata(null));

    private Border? _bar;
    private Border? _hoverFill;
    private ScaleTransform? _iconScale;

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

    /// <summary>Each destination carries its own hue; the row borrows it for the
    /// active fill, the indicator bar and the icon.</summary>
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

    public NavRow()
    {
        MouseEnter += (_, _) => FadeHover(1);
        MouseLeave += (_, _) => FadeHover(0);
        Loaded += (_, _) =>
        {
            Services.MotionPolicy.Changed -= OnMotionPolicyChanged;
            Services.MotionPolicy.Changed += OnMotionPolicyChanged;
        };
        Unloaded += (_, _) => Services.MotionPolicy.Changed -= OnMotionPolicyChanged;
    }

    private void OnMotionPolicyChanged(object? sender, EventArgs e)
    {
        if (Services.MotionPolicy.Enabled) return;

        ApplyActiveState(false);
        if (_hoverFill is not null)
        {
            _hoverFill.BeginAnimation(UIElement.OpacityProperty, null);
            _hoverFill.Opacity = IsMouseOver ? 1 : 0;
        }
    }

    private void FadeHover(double target)
    {
        if (_hoverFill is null) return;
        if (!Services.MotionPolicy.Enabled)
        {
            _hoverFill.BeginAnimation(UIElement.OpacityProperty, null);
            _hoverFill.Opacity = target;
            return;
        }

        _hoverFill.BeginAnimation(UIElement.OpacityProperty,
            new DoubleAnimation(target, TimeSpan.FromMilliseconds(target > 0 ? 140 : 180)));
    }

    public override void OnApplyTemplate()
    {
        base.OnApplyTemplate();

        _bar = GetTemplateChild("Bar") as Border;
        _hoverFill = GetTemplateChild("Hover") as Border;

        if (GetTemplateChild("IconBox") is Border icon)
        {
            _iconScale = new ScaleTransform(1, 1);
            icon.RenderTransformOrigin = new Point(0.5, 0.5);
            icon.RenderTransform = _iconScale;
        }

        ApplyActiveState(false);
    }

    private void ApplyActiveState(bool animate)
    {
        if (_bar is null) return;

        if (!animate || !Services.MotionPolicy.Enabled)
        {
            _bar.BeginAnimation(FrameworkElement.HeightProperty, null);
            _bar.BeginAnimation(UIElement.OpacityProperty, null);
            _bar.Height = IsActive ? 18 : 0;
            _bar.Opacity = IsActive ? 1 : 0;
            if (_iconScale is not null)
            {
                _iconScale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
                _iconScale.BeginAnimation(ScaleTransform.ScaleYProperty, null);
                _iconScale.ScaleX = _iconScale.ScaleY = IsActive ? 1.08 : 1;
            }
            return;
        }

        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
        _bar.BeginAnimation(FrameworkElement.HeightProperty,
            new DoubleAnimation(IsActive ? 18 : 0, TimeSpan.FromMilliseconds(IsActive ? 260 : 160))
            {
                EasingFunction = ease
            });
        _bar.BeginAnimation(UIElement.OpacityProperty,
            new DoubleAnimation(IsActive ? 1 : 0, TimeSpan.FromMilliseconds(180)));

        if (_iconScale is not null)
        {
            var target = IsActive ? 1.08 : 1;
            _iconScale.BeginAnimation(ScaleTransform.ScaleXProperty,
                new DoubleAnimation(target, TimeSpan.FromMilliseconds(240)) { EasingFunction = ease });
            _iconScale.BeginAnimation(ScaleTransform.ScaleYProperty,
                new DoubleAnimation(target, TimeSpan.FromMilliseconds(240)) { EasingFunction = ease });
        }
    }

    private static void OnIsActiveChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not NavRow row) return;
        row.ApplyActiveState(true);

        if (UIElementAutomationPeer.FromElement(row) is not { } peer) return;

        peer.RaiseAutomationEvent((bool)e.NewValue
            ? AutomationEvents.SelectionItemPatternOnElementSelected
            : AutomationEvents.SelectionItemPatternOnElementRemovedFromSelection);
    }
}

/// <summary>
/// Sidebar rows are navigation items, not plain buttons. Exposing the selected
/// state through UI Automation lets a screen reader say which section is current.
/// </summary>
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
