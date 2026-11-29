using System.Windows;
using System.Windows.Controls;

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
        nameof(IsActive), typeof(bool), typeof(NavRow), new PropertyMetadata(false));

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
}
