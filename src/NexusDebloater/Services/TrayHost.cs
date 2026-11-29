using System;
using System.Windows.Controls;
using Hardcodet.Wpf.TaskbarNotification;

namespace NexusDebloater.Services;

/// <summary>
/// Tray presence for a window that is meant to stay open while you work. The menu
/// uses the app's own dark styles so it does not flash a stock white menu.
/// </summary>
public sealed class TrayHost : IDisposable
{
    private readonly TaskbarIcon _icon;

    public TrayHost(Action open, Action rescan, Action exit, Action? deactivate = null)
    {
        _icon = new TaskbarIcon
        {
            IconSource = new System.Windows.Media.Imaging.BitmapImage(new Uri("pack://application:,,,/Assets/nexus.ico", UriKind.Absolute)),
            ToolTipText = "Nexus Tweaking Utility",
            MenuActivation = PopupActivationMode.RightClick
        };

        _icon.TrayMouseDoubleClick += (_, _) => open();
        _icon.ContextMenu = BuildMenu(open, rescan, exit, deactivate);
    }

    private static ContextMenu BuildMenu(Action open, Action rescan, Action exit, Action? deactivate)
    {
        var menu = new ContextMenu();
        menu.Items.Add(Item("Open dashboard", open));
        menu.Items.Add(Item("Rescan now", rescan));
        menu.Items.Add(new Separator());

        if (deactivate is not null)
        {
            menu.Items.Add(Item("Deactivate this device", deactivate));
            menu.Items.Add(new Separator());
        }

        menu.Items.Add(Item("Exit", exit));
        return menu;
    }

    private static MenuItem Item(string header, Action action)
    {
        var item = new MenuItem { Header = header };
        item.Click += (_, _) => action();
        return item;
    }

    public void ShowBalloon(string title, string message)
    {
        try { _icon.ShowBalloonTip(title, message, BalloonIcon.Info); } catch { }
    }

    public void Dispose()
    {
        try { _icon.Dispose(); } catch { }
    }
}
