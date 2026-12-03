using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;

namespace NexusDebloater.Controls;

/// <summary>
/// A sidebar row: icon, label and an optional count, with a real active state.
/// A plain Button could not own the count chip or highlight it on selection.
/// </summary>
public class NavRow : Button
{
    public static readonly DependencyProperty IconProperty = DependencyProperty.Register(
        nameof(Icon), typeof(string), typeof(NavRow), new PropertyMetadata(string.Empty));

    public static readonly DependencyProperty BadgeProperty = DependencyProperty.Register(
        nameof(Badge), typeof(string), typeof(NavRow),
        new PropertyMetadata(string.Empty, (d, _) => ((NavRow)d).HasBadge = !string.IsNullOrEmpty(((NavRow)d).Badge)));

    public static readonly DependencyProperty HasBadgeProperty = DependencyProperty.Register(
        nameof(HasBadge), typeof(bool), typeof(NavRow), new PropertyMetadata(false));

    public static readonly DependencyProperty IsActiveProperty = DependencyProperty.Register(
        nameof(IsActive), typeof(bool), typeof(NavRow), new PropertyMetadata(false, OnIsActiveChanged));

    protected override AutomationPeer OnCreateAutomationPeer() => new NavRowAutomationPeer(this);

    public string Icon
    {
        get => (string)GetValue(IconProperty);
        set => SetValue(IconProperty, value);
    }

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

    private static void OnIsActiveChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not NavRow row) return;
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
