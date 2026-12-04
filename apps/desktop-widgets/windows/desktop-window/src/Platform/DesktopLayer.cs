using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using VersatechOs.DesktopWidget.Core;

namespace VersatechOs.DesktopWidget.Platform;

/// <summary>
/// Maintient le widget « colle au bureau » : sous toutes les applications, au-dessus du bureau, et visible pendant
/// « Afficher le bureau » (Win + D), sans prendre le focus ni apparaitre dans la barre des taches ou Alt + Tab.
///
/// Technique (equivalente au parentage WorkerW / Progman, sans en avoir les defauts : un enfant du bureau perd le flou
/// acrylique reel et la transparence de WebView2) :
///  1. fenetre d'outil non activable (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE), sans bouton reduire : Win + D ne la reduit
///     normalement pas ;
///  2. z-order : jamais HWND_BOTTOM (derriere le bureau), mais juste AU-DESSUS de la fenetre shell qui porte les icones
///     (SetWindowPos place derriere hWndInsertAfter : on passe la fenetre qui est juste au-dessus du shell, pas le shell)
///     (Progman, ou le WorkerW qui contient SHELLDLL_DefView). Chaque changement de z-order demande par le systeme
///     (WM_WINDOWPOSCHANGING) est redirige vers cette position ;
///  3. Win + D remonte la fenetre shell au premier plan : on le detecte (evenement systeme « premier plan » + veille
///     de 750 ms + message TaskbarCreated apres un redemarrage d'explorer) et on se replace au-dessus d'elle ; une
///     fenetre reduite est restauree sans activation.
///
/// Jamais valide sur Windows par l'auteur : voir README, section « Win + D ».
/// </summary>
internal sealed class DesktopLayer : IDisposable
{
    private static readonly TimeSpan WatchdogInterval = TimeSpan.FromMilliseconds(750);

    private readonly Window _window;
    private readonly IntPtr _hwnd;
    private readonly HwndSourceHook _hook;
    private readonly DispatcherTimer _watchdog = new() { Interval = WatchdogInterval };
    private readonly NativeMethods.WinEventProc _winEventProc;
    private readonly uint _taskbarCreated = NativeMethods.RegisterWindowMessage("TaskbarCreated");
    private IntPtr _foregroundHook;
    private IntPtr _minimizeHook;
    private bool _disposed;

    public DesktopLayer(Window window)
    {
        _window = window;
        _hwnd = new WindowInteropHelper(window).Handle;
        var style = NativeMethods.GetWindowLong(_hwnd, NativeMethods.GWL_EXSTYLE);
        NativeMethods.SetWindowLong(_hwnd, NativeMethods.GWL_EXSTYLE, style | NativeMethods.WS_EX_TOOLWINDOW | NativeMethods.WS_EX_NOACTIVATE);

        _hook = WndProc;
        HwndSource.FromHwnd(_hwnd)?.AddHook(_hook);

        // Le delegue est conserve dans un champ : le ramasse-miettes ne doit pas le liberer pendant que Windows le rappelle.
        _winEventProc = (_, _, _, _, _, _, _) => _window.Dispatcher.BeginInvoke(new Action(Reassert), DispatcherPriority.Background);
        _foregroundHook = NativeMethods.SetWinEventHook(
            NativeMethods.EVENT_SYSTEM_FOREGROUND, NativeMethods.EVENT_SYSTEM_FOREGROUND,
            IntPtr.Zero, _winEventProc, 0, 0, NativeMethods.WINEVENT_OUTOFCONTEXT);
        _minimizeHook = NativeMethods.SetWinEventHook(
            NativeMethods.EVENT_SYSTEM_MINIMIZEEND, NativeMethods.EVENT_SYSTEM_MINIMIZEEND,
            IntPtr.Zero, _winEventProc, 0, 0, NativeMethods.WINEVENT_OUTOFCONTEXT);

        _watchdog.Tick += (_, _) => Reassert();
        _watchdog.Start();
        Reassert();
    }

    /// <summary>Action prise au dernier controle (pour le journal et les tests manuels).</summary>
    public ShellZOrder.Action LastAction { get; private set; } = ShellZOrder.Action.None;

    /// <summary>Replace le widget si le bureau le recouvre ou s'il a ete reduit. Sans effet (et sans scintillement) sinon.</summary>
    public void Reassert()
    {
        if (_disposed) return;
        try
        {
            var shell = FindShellHost();
            var minimized = NativeMethods.IsIconic(_hwnd);
            var above = shell != IntPtr.Zero && ShellZOrder.IsAbove(WindowsAbove(shell), _hwnd);
            var action = ShellZOrder.Decide(shell != IntPtr.Zero, minimized, above);
            LastAction = action;

            switch (action)
            {
                case ShellZOrder.Action.Restore:
                    NativeMethods.ShowWindow(_hwnd, NativeMethods.SW_SHOWNOACTIVATE);
                    PlaceAbove(shell);
                    break;
                case ShellZOrder.Action.Raise:
                    PlaceAbove(shell);
                    break;
                case ShellZOrder.Action.Bottom:
                    PlaceAbove(IntPtr.Zero);
                    break;
            }
        }
        catch (Exception ex) when (ex is InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            // Une passe ratee ne doit jamais fermer le widget : la suivante (750 ms) reessaie.
        }
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        _watchdog.Stop();
        if (_foregroundHook != IntPtr.Zero) NativeMethods.UnhookWinEvent(_foregroundHook);
        if (_minimizeHook != IntPtr.Zero) NativeMethods.UnhookWinEvent(_minimizeHook);
        _foregroundHook = IntPtr.Zero;
        _minimizeHook = IntPtr.Zero;
        HwndSource.FromHwnd(_hwnd)?.RemoveHook(_hook);
    }

    private void PlaceAbove(IntPtr shell)
    {
        if (shell == IntPtr.Zero)
        {
            SetZOrder(NativeMethods.HWND_BOTTOM);
            return;
        }
        var insertAfter = InsertAfterFor(shell);
        if (insertAfter != _hwnd) SetZOrder(insertAfter);
    }

    private void SetZOrder(IntPtr insertAfter) =>
        NativeMethods.SetWindowPos(
            _hwnd, insertAfter, 0, 0, 0, 0,
            NativeMethods.SWP_NOMOVE | NativeMethods.SWP_NOSIZE | NativeMethods.SWP_NOACTIVATE);

    /// <summary>
    /// hWndInsertAfter pour se placer juste au-dessus du shell. SetWindowPos place la fenetre DERRIERE ce parametre :
    /// on passe donc la fenetre qui est juste au-dessus du shell (voir <see cref="ShellZOrder.InsertAfterTarget"/>).
    /// </summary>
    private IntPtr InsertAfterFor(IntPtr shell)
    {
        var above = NativeMethods.GetWindow(shell, NativeMethods.GW_HWNDPREV);
        var topmost = above != IntPtr.Zero &&
            (NativeMethods.GetWindowLong(above, NativeMethods.GWL_EXSTYLE) & NativeMethods.WS_EX_TOPMOST) != 0;
        return ShellZOrder.InsertAfterTarget(above, topmost);
    }

    private IntPtr WndProc(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (message == NativeMethods.WM_WINDOWPOSCHANGING && lParam != IntPtr.Zero)
        {
            var position = Marshal.PtrToStructure<NativeMethods.WINDOWPOS>(lParam);
            if ((position.flags & NativeMethods.SWP_NOZORDER) == 0)
            {
                var shell = FindShellHost();
                if (shell == IntPtr.Zero)
                {
                    position.hwndInsertAfter = NativeMethods.HWND_BOTTOM;
                }
                else
                {
                    var insertAfter = InsertAfterFor(shell);
                    if (insertAfter == hwnd) position.flags |= NativeMethods.SWP_NOZORDER;
                    else position.hwndInsertAfter = insertAfter;
                }
                Marshal.StructureToPtr(position, lParam, false);
            }
        }
        else if (_taskbarCreated != 0 && message == _taskbarCreated)
        {
            // Explorer vient de redemarrer : la fenetre shell a change, on se replace.
            _window.Dispatcher.BeginInvoke(new Action(Reassert), DispatcherPriority.Background);
        }
        return IntPtr.Zero;
    }

    /// <summary>
    /// La fenetre de premier niveau qui contient SHELLDLL_DefView (les icones du bureau) : Progman en temps normal, un
    /// WorkerW apres « Afficher le bureau » ou sur certaines versions. <see cref="IntPtr.Zero"/> si introuvable.
    /// </summary>
    internal static IntPtr FindShellHost()
    {
        var found = IntPtr.Zero;
        var name = new StringBuilder(32);
        NativeMethods.EnumWindows((window, _) =>
        {
            name.Clear();
            if (NativeMethods.GetClassName(window, name, name.Capacity) > 0 &&
                ShellZOrder.IsDesktopHostClass(name.ToString()) &&
                NativeMethods.FindWindowEx(window, IntPtr.Zero, ShellZOrder.DefViewClass, null) != IntPtr.Zero)
            {
                found = window;
                return false;
            }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    private static IEnumerable<IntPtr> WindowsAbove(IntPtr shell)
    {
        var current = NativeMethods.GetWindow(shell, NativeMethods.GW_HWNDPREV);
        while (current != IntPtr.Zero)
        {
            yield return current;
            current = NativeMethods.GetWindow(current, NativeMethods.GW_HWNDPREV);
        }
    }
}
