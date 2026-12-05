using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using Microsoft.Win32;
using VersatechOs.DesktopWidget.Core;

namespace VersatechOs.DesktopWidget.Platform;

/// <summary>
/// Fond de la fenetre : acrylique (flou derriere la fenetre, reste actif meme fenetre inactive), Mica (Windows 11 22H2+,
/// devient uni quand la fenetre est inactive) ou opaque. Respecte « Effets de transparence » de Windows.
/// Jamais valide sur Windows par l'auteur : voir README, section « Ce qui n'est pas valide ».
/// </summary>
internal static class WindowBackdrop
{
    private const int Windows11Build22H2 = 22621;
    private const string PersonalizeKey = @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";

    public static bool TransparencyEnabled() => ReadPersonalize("EnableTransparency", 1) != 0;

    public static bool IsDarkTheme() => ReadPersonalize("AppsUseLightTheme", 1) == 0;

    public static bool SupportsMica() => Environment.OSVersion.Version.Build >= Windows11Build22H2;

    /// <summary>Mode reellement applique : transparence systeme coupee, ou Mica indisponible, changent le mode demande.</summary>
    public static string Effective(string requested)
    {
        if (!TransparencyEnabled()) return Backdrops.Solid;
        if (requested == Backdrops.Mica && !SupportsMica()) return Backdrops.Acrylic;
        return Backdrops.Parse(requested);
    }

    public static void Apply(Window window, IntPtr hwnd, string requested)
    {
        var mode = Effective(requested);
        var dark = IsDarkTheme();

        SetInt(hwnd, NativeMethods.DWMWA_USE_IMMERSIVE_DARK_MODE, dark ? 1 : 0);
        SetInt(hwnd, NativeMethods.DWMWA_WINDOW_CORNER_PREFERENCE, NativeMethods.DWMWCP_ROUND);

        SetAccent(hwnd, NativeMethods.ACCENT_DISABLED, 0);
        SetInt(hwnd, NativeMethods.DWMWA_SYSTEMBACKDROP_TYPE, NativeMethods.DWMSBT_NONE);
        SetFrameExtension(hwnd, extend: false);

        switch (mode)
        {
            case Backdrops.Acrylic:
                window.Background = Brushes.Transparent;
                SetCompositionTransparent(hwnd);
                SetFrameExtension(hwnd, extend: true);
                SetAccent(hwnd, NativeMethods.ACCENT_ENABLE_ACRYLICBLURBEHIND, Tint(dark));
                break;
            case Backdrops.Mica:
                window.Background = Brushes.Transparent;
                SetCompositionTransparent(hwnd);
                SetFrameExtension(hwnd, extend: true);
                SetInt(hwnd, NativeMethods.DWMWA_SYSTEMBACKDROP_TYPE, NativeMethods.DWMSBT_MAINWINDOW);
                break;
            default:
                window.Background = new SolidColorBrush(dark ? Color.FromRgb(0x12, 0x14, 0x20) : Color.FromRgb(0xF0, 0xF4, 0xFF));
                break;
        }
    }

    /// <summary>Teinte AABBGGRR du flou acrylique : tres legere pour laisser voir le fond d'ecran (glass).</summary>
    private static uint Tint(bool dark)
    {
        // ~20 % d'opacite (0x33) : verre tres translucide pour laisser le wallpaper dominer.
        const uint alpha = 0x33;
        var (r, g, b) = dark ? ((uint)0x12, (uint)0x14, (uint)0x20) : ((uint)0xF0, (uint)0xF4, (uint)0xFF);
        return (alpha << 24) | (b << 16) | (g << 8) | r;
    }

    /// <summary>Sans fond de composition transparent, WPF peint en noir sous le flou DWM.</summary>
    private static void SetCompositionTransparent(IntPtr hwnd)
    {
        var target = HwndSource.FromHwnd(hwnd)?.CompositionTarget;
        if (target is not null) target.BackgroundColor = Colors.Transparent;
    }

    private static void SetInt(IntPtr hwnd, int attribute, int value) =>
        _ = NativeMethods.DwmSetWindowAttribute(hwnd, attribute, ref value, sizeof(int));

    private static void SetFrameExtension(IntPtr hwnd, bool extend)
    {
        var margins = new NativeMethods.MARGINS
        {
            cxLeftWidth = extend ? -1 : 0,
            cxRightWidth = extend ? -1 : 0,
            cyTopHeight = extend ? -1 : 0,
            cyBottomHeight = extend ? -1 : 0,
        };
        _ = NativeMethods.DwmExtendFrameIntoClientArea(hwnd, ref margins);
    }

    private static void SetAccent(IntPtr hwnd, int state, uint gradientColor)
    {
        var policy = new NativeMethods.AccentPolicy { AccentState = state, AccentFlags = 2, GradientColor = gradientColor };
        var size = Marshal.SizeOf<NativeMethods.AccentPolicy>();
        var pointer = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(policy, pointer, false);
            var data = new NativeMethods.WindowCompositionAttributeData
            {
                Attribute = NativeMethods.WCA_ACCENT_POLICY,
                Data = pointer,
                SizeOfData = size,
            };
            _ = NativeMethods.SetWindowCompositionAttribute(hwnd, ref data);
        }
        finally
        {
            Marshal.FreeHGlobal(pointer);
        }
    }

    private static int ReadPersonalize(string name, int fallback)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(PersonalizeKey);
            return key?.GetValue(name) is int value ? value : fallback;
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException)
        {
            return fallback;
        }
    }
}
