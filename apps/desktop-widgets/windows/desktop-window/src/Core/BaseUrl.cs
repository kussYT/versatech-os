namespace VersatechOs.DesktopWidget.Core;

/// <summary>
/// Adresse de l'instance Versatech OS (valeur non secrete). Meme regle que <c>normalizeBaseUrl</c>
/// (apps/desktop-widgets/shared/links.ts) : HTTPS obligatoire (http seulement pour la boucle locale),
/// origine seule, ni identifiants, ni chemin, ni requete, ni fragment.
/// </summary>
public static class BaseUrl
{
    public const string HostPagePath = "/widget/host";
    public const string CockpitPath = "/api/v1/cockpit";

    /// <summary>
    /// Adresse de production Versatech OS (valeur publique, non secrete). Prefill configuration
    /// et <c>install.ps1 -BaseUrl</c> ; l'utilisateur peut la remplacer.
    /// </summary>
    public const string SuggestedProductionBaseUrl = "https://os.versatech-dev.fr";

    public static string? Normalize(string? input)
    {
        var raw = input?.Trim();
        if (string.IsNullOrEmpty(raw)) return null;
        if (!Uri.TryCreate(raw, UriKind.Absolute, out var uri)) return null;

        var secure = uri.Scheme == Uri.UriSchemeHttps;
        var localHttp = uri.Scheme == Uri.UriSchemeHttp && IsLoopbackHost(uri.Host);
        if (!secure && !localHttp) return null;
        if (!string.IsNullOrEmpty(uri.UserInfo) || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment)) return null;
        if (uri.AbsolutePath != "/") return null;

        return uri.GetLeftPart(UriPartial.Authority);
    }

    public static Uri HostPage(string baseUrl, string format)
    {
        var safeFormat = format is "compact" or "medium" or "large" ? format : "medium";
        return new Uri($"{baseUrl}{HostPagePath}?format={safeFormat}");
    }

    public static Uri Cockpit(string baseUrl) => new($"{baseUrl}{CockpitPath}");

    private static bool IsLoopbackHost(string host) =>
        host.Equals("localhost", StringComparison.OrdinalIgnoreCase) || host == "127.0.0.1" || host == "[::1]";
}
