namespace VersatechOs.DesktopWidget.Core;

/// <summary>
/// Regles pures (sans Win32) du maintien du widget « colle au bureau », y compris pendant « Afficher le bureau »
/// (Win + D). Principe, identique a celui de Rainmeter en mode « sur le bureau » : le widget n'est pas tout en bas du
/// z-order (il passerait derriere le bureau), il est place juste AU-DESSUS de la fenetre shell qui porte les icones
/// (Progman, ou le WorkerW qui contient SHELLDLL_DefView). Win + D remonte cette fenetre shell au premier plan : il faut
/// alors se replacer au-dessus d'elle.
/// </summary>
public static class ShellZOrder
{
    public const string ProgmanClass = "Progman";
    public const string WorkerWClass = "WorkerW";
    public const string DefViewClass = "SHELLDLL_DefView";

    public enum Action
    {
        /// <summary>Rien a faire : le widget est deja juste au-dessus du bureau.</summary>
        None,

        /// <summary>Fenetre minimisee (Win + D, Win + M) : la restaurer sans l'activer, puis la replacer.</summary>
        Restore,

        /// <summary>Le bureau recouvre le widget : le replacer juste au-dessus de lui.</summary>
        Raise,

        /// <summary>Fenetre shell introuvable (explorer redemarre) : se contenter de rester sous les applications.</summary>
        Bottom,
    }

    /// <summary>Classe de fenetre pouvant porter le bureau (a tester ensuite : contient-elle SHELLDLL_DefView ?).</summary>
    public static bool IsDesktopHostClass(string? className) =>
        string.Equals(className, ProgmanClass, StringComparison.Ordinal) ||
        string.Equals(className, WorkerWClass, StringComparison.Ordinal);

    public static Action Decide(bool shellHostFound, bool minimized, bool aboveShellHost)
    {
        if (minimized) return Action.Restore;
        if (!shellHostFound) return Action.Bottom;
        return aboveShellHost ? Action.None : Action.Raise;
    }

    /// <summary>
    /// <paramref name="chainAboveShell"/> : fenetres de premier niveau au-dessus de la fenetre shell, de la plus proche a la
    /// plus haute. Le widget est au-dessus du bureau s'il y figure.
    /// </summary>
    public static bool IsAbove(IEnumerable<IntPtr> chainAboveShell, IntPtr widget)
    {
        foreach (var window in chainAboveShell)
        {
            if (window == widget) return true;
        }
        return false;
    }
}
