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
    /// Le widget est bien place s'il est <b>immediatement</b> au-dessus de la fenetre shell (rien entre les deux). Etre
    /// simplement quelque part au-dessus ne suffit pas : apres Win + D il est replace au sommet, et doit redescendre
    /// sous les applications quand elles reviennent.
    /// </summary>
    public static bool IsDirectlyAbove(IntPtr windowJustAboveShell, IntPtr widget) =>
        widget != IntPtr.Zero && windowJustAboveShell == widget;

    /// <summary>
    /// Valeur de <c>hWndInsertAfter</c> de SetWindowPos pour placer le widget juste au-dessus de la fenetre shell.
    /// ATTENTION : SetWindowPos place la fenetre DERRIERE <c>hWndInsertAfter</c>. Passer la fenetre shell elle-meme la
    /// mettrait donc derriere le bureau ; il faut passer la fenetre qui est juste AU-DESSUS du shell.
    /// <list type="bullet">
    /// <item>Aucune fenetre au-dessus du shell (apres Win + D), ou celle-ci est « toujours au premier plan » (passer une
    /// fenetre topmost rendrait le widget topmost) : <see cref="IntPtr.Zero"/> = HWND_TOP, au sommet des fenetres normales.</item>
    /// <item>Sinon la fenetre juste au-dessus du shell. Si c'est le widget lui-meme, il est deja bien place : le
    /// widget est renvoye et l'appelant ne doit pas toucher au z-order.</item>
    /// </list>
    /// </summary>
    public static IntPtr InsertAfterTarget(IntPtr windowJustAboveShell, bool thatWindowIsTopmost) =>
        windowJustAboveShell == IntPtr.Zero || thatWindowIsTopmost ? IntPtr.Zero : windowJustAboveShell;
}
