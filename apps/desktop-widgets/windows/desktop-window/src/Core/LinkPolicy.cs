namespace VersatechOs.DesktopWidget.Core;

/// <summary>
/// Ce que la fenetre a le droit de faire de la navigation de la page. La page est une coquille de l'instance configuree :
/// elle ne navigue nulle part ailleurs, et un clic sur une ligne ouvre le navigateur par defaut, seulement vers l'instance.
/// </summary>
public static class LinkPolicy
{
    public static bool SameOrigin(Uri candidate, string baseUrl) =>
        Uri.TryCreate(baseUrl, UriKind.Absolute, out var origin) &&
        candidate.IsAbsoluteUri &&
        candidate.Scheme == origin.Scheme &&
        candidate.Host.Equals(origin.Host, StringComparison.OrdinalIgnoreCase) &&
        candidate.Port == origin.Port;

    /// <summary>Navigation interne autorisee : la page hote (et le contenu inline de repli « hors ligne »).</summary>
    public static bool IsAllowedInternalNavigation(Uri target, string? baseUrl)
    {
        if (!target.IsAbsoluteUri) return false;
        if (target.Scheme == "data" || target.AbsoluteUri == "about:blank") return true;
        return baseUrl is not null &&
               SameOrigin(target, baseUrl) &&
               target.AbsolutePath.TrimEnd('/') == BaseUrl.HostPagePath;
    }

    /// <summary>Lien a ouvrir dans le navigateur par defaut : meme origine que l'instance, sans identifiants. Sinon <c>null</c>.</summary>
    public static Uri? ExternalLinkTarget(Uri target, string? baseUrl)
    {
        if (baseUrl is null || !target.IsAbsoluteUri) return null;
        if (!SameOrigin(target, baseUrl)) return null;
        if (!string.IsNullOrEmpty(target.UserInfo)) return null;
        return target;
    }

    /// <summary>Origine de l'emetteur d'un message WebView2 : seul l'hote de l'instance configuree est ecoute.</summary>
    public static bool IsTrustedMessageSource(string? source, string? baseUrl)
    {
        if (source is null || baseUrl is null) return false;
        return Uri.TryCreate(source, UriKind.Absolute, out var uri) &&
               SameOrigin(uri, baseUrl) &&
               uri.AbsolutePath.TrimEnd('/') == BaseUrl.HostPagePath;
    }
}
