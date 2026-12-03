using System;
using System.Globalization;
using System.Windows;
using System.Windows.Data;

namespace NexusDebloater.Controls;

/// <summary>Collapses a shortcut chip when its binding has no text.</summary>
public sealed class StringVisibilityConverter : IValueConverter
{
    public object Convert(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        string.IsNullOrWhiteSpace(value as string) ? Visibility.Collapsed : Visibility.Visible;

    public object ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
