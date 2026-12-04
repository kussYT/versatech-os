using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace VersatechOs.DesktopWidget.Platform;

/// <summary>
/// Garde la fenetre tout en bas du z-order (sous toutes les autres fenetres), sans prendre le focus ni apparaitre dans la
/// barre des taches ou Alt+Tab. Principe : style etendu NOACTIVATE + TOOLWINDOW, et interception de WM_WINDOWPOSCHANGING
/// pour remplacer toute demande de z-order par HWND_BOTTOM.
/// Limite connue a valider : « Afficher le bureau » (Win + D) peut masquer la fenetre ; voir StateChanged dans MainWindow.
/// </summary>
internal sealed class DesktopLayer
{
    private readonly IntPtr _hwnd;

    public DesktopLayer(Window window)
    {
        _hwnd = new WindowInteropHelper(window).Handle;
        var style = NativeMethods.GetWindowLong(_hwnd, NativeMethods.GWL_EXSTYLE);
        NativeMethods.SetWindowLong(_hwnd, NativeMethods.GWL_EXSTYLE, style | NativeMethods.WS_EX_TOOLWINDOW | NativeMethods.WS_EX_NOACTIVATE);
        HwndSource.FromHwnd(_hwnd)?.AddHook(WndProc);
        SendToBottom();
    }

    public void SendToBottom() =>
        NativeMethods.SetWindowPos(
            _hwnd, NativeMethods.HWND_BOTTOM, 0, 0, 0, 0,
            NativeMethods.SWP_NOMOVE | NativeMethods.SWP_NOSIZE | NativeMethods.SWP_NOACTIVATE);

    private static IntPtr WndProc(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (message == NativeMethods.WM_WINDOWPOSCHANGING && lParam != IntPtr.Zero)
        {
            var position = Marshal.PtrToStructure<NativeMethods.WINDOWPOS>(lParam);
            if ((position.flags & NativeMethods.SWP_NOZORDER) == 0)
            {
                position.hwndInsertAfter = NativeMethods.HWND_BOTTOM;
                Marshal.StructureToPtr(position, lParam, false);
            }
        }
        return IntPtr.Zero;
    }
}
