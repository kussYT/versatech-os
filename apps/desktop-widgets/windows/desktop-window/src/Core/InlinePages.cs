using System.Net;

namespace VersatechOs.DesktopWidget.Core;

/// <summary>
/// Pages de secours affichees par la fenetre quand la vraie page est indisponible (non configure, hors ligne au demarrage
/// de session, avant que le reseau soit pret). Contenu statique : aucun script, aucune donnee, aucune requete.
/// </summary>
public static class InlinePages
{
    public static string Message(string title, string detail) =>
        "<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\">" +
        "<meta name=\"color-scheme\" content=\"light dark\">" +
        "<style>" +
        "html,body{margin:0;background:transparent;font-family:'Segoe UI Variable','Segoe UI',system-ui,sans-serif;color:#14161f}" +
        "main{margin:12px;padding:18px 20px;border-radius:18px;border:1px solid rgba(255,255,255,.7);" +
        "background:rgba(255,255,255,.55);box-shadow:0 8px 32px rgba(31,41,80,.12);backdrop-filter:blur(24px)}" +
        "h1{margin:0 0 6px;font-size:16px;font-weight:650}p{margin:0;font-size:13px;line-height:1.45;color:#4a4d5c}" +
        "@media (prefers-color-scheme:dark){html,body{color:#eef0ff}main{border-color:rgba(255,255,255,.14);" +
        "background:rgba(20,24,44,.55);box-shadow:0 8px 32px rgba(0,0,0,.35)}p{color:#b8bcd6}}" +
        "@media (forced-colors:active){main{border-color:CanvasText;background:Canvas}h1,p{color:CanvasText}}" +
        "</style></head><body><main role=\"status\">" +
        $"<h1>{WebUtility.HtmlEncode(title)}</h1><p>{WebUtility.HtmlEncode(detail)}</p>" +
        "</main></body></html>";

    public static string NotConfigured() =>
        Message("Widget non configuré", "Clic droit sur la barre du haut, puis « Configurer… » : adresse de Versatech OS et jeton.");

    public static string Offline() =>
        Message("Versatech OS injoignable", "Nouvel essai automatique. Vérifiez la connexion si cela dure.");
}
