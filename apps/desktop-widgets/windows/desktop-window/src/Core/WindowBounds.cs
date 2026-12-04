namespace VersatechOs.DesktopWidget.Core;

public readonly record struct Bounds(double Left, double Top, double Width, double Height)
{
    public double Right => Left + Width;
    public double Bottom => Top + Height;
}

public static class WindowBounds
{
    public const double MinWidth = 260;
    public const double MinHeight = 200;
    public const double DefaultWidth = 380;
    public const double DefaultHeight = 640;
    public const double Margin = 24;

    /// <summary>Position par defaut : coin haut droit de la zone de travail du premier ecran.</summary>
    public static Bounds Default(Bounds workArea)
    {
        var width = Math.Min(DefaultWidth, Math.Max(MinWidth, workArea.Width - 2 * Margin));
        var height = Math.Min(DefaultHeight, Math.Max(MinHeight, workArea.Height - 2 * Margin));
        return new Bounds(workArea.Right - width - Margin, workArea.Top + Margin, width, height);
    }

    /// <summary>
    /// Restaure la position memorisee, sauf si elle est incoherente ou hors de tout ecran (ecran debranche, resolution
    /// changee) : au moins <paramref name="minVisible"/> doit rester visible, sinon retour a la position par defaut.
    /// </summary>
    public static Bounds Restore(
        double? left, double? top, double? width, double? height,
        Bounds virtualScreen, Bounds workArea, double minVisible = 80)
    {
        if (left is not { } l || top is not { } t || width is not { } w || height is not { } h)
            return Default(workArea);

        w = Math.Max(MinWidth, w);
        h = Math.Max(MinHeight, h);
        var visibleWidth = Math.Min(l + w, virtualScreen.Right) - Math.Max(l, virtualScreen.Left);
        var visibleHeight = Math.Min(t + h, virtualScreen.Bottom) - Math.Max(t, virtualScreen.Top);
        if (visibleWidth < minVisible || visibleHeight < minVisible) return Default(workArea);

        return new Bounds(l, t, Math.Min(w, virtualScreen.Width), Math.Min(h, virtualScreen.Height));
    }
}
