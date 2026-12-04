using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;

namespace VersatechOs.DesktopWidget.Core;

public enum CockpitOutcome { Ok, Unauthorized, Forbidden, NotFound, Network, Server, NotConfigured }

/// <summary>Resultat d'un appel. <see cref="BodyText"/> n'existe que pour <see cref="CockpitOutcome.Ok"/> ; jamais le jeton.</summary>
public sealed record CockpitReply(CockpitOutcome Outcome, string? BodyText = null);

/// <summary>
/// <c>GET /api/v1/cockpit</c> avec le jeton Bearer. Reproduit les regles de <c>cockpit-client.ts</c> : pas de redirection
/// suivie (un jeton ne part jamais vers un autre hote), delai de 10 s, statuts 401 / 403 / 404 / autres. Le corps est
/// transmis tel quel a la page, qui le valide (<c>parseCockpitEnvelope</c>) : le C# ne l'interprete pas.
/// Aucune cadence ici : elle est dans la page (<c>refresh-policy.ts</c>), plus un garde-fou dans la fenetre.
/// </summary>
public sealed class CockpitFetcher : IDisposable
{
    public static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(10);
    public const int MaxBodyBytes = 1024 * 1024;

    private readonly HttpClient _http;

    public CockpitFetcher(HttpMessageHandler? handler = null)
    {
        _http = new HttpClient(handler ?? new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false, UseProxy = true })
        {
            Timeout = Timeout.InfiniteTimeSpan,
        };
    }

    /// <summary>Un jeton avec un caractere de controle ou un espace interne ne peut pas etre une valeur d'en-tete valide.</summary>
    public static bool IsPlausibleToken(string? token) =>
        !string.IsNullOrWhiteSpace(token) &&
        token.Length <= 1024 &&
        token.All(c => c > ' ' && c < 0x7f);

    public async Task<CockpitReply> FetchAsync(string? baseUrl, string? token, CancellationToken cancellation = default)
    {
        var normalized = BaseUrl.Normalize(baseUrl);
        var trimmed = token?.Trim();
        if (normalized is null || !IsPlausibleToken(trimmed)) return new CockpitReply(CockpitOutcome.NotConfigured);

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellation);
        timeout.CancelAfter(RequestTimeout);

        using var request = new HttpRequestMessage(HttpMethod.Get, BaseUrl.Cockpit(normalized));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", trimmed);
        request.Headers.CacheControl = new CacheControlHeaderValue { NoStore = true };

        try
        {
            using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token).ConfigureAwait(false);
            switch (response.StatusCode)
            {
                case HttpStatusCode.Unauthorized: return new CockpitReply(CockpitOutcome.Unauthorized);
                case HttpStatusCode.Forbidden: return new CockpitReply(CockpitOutcome.Forbidden);
                case HttpStatusCode.NotFound: return new CockpitReply(CockpitOutcome.NotFound);
            }
            if (!response.IsSuccessStatusCode) return new CockpitReply(CockpitOutcome.Server);

            var body = await ReadBoundedAsync(response.Content, timeout.Token).ConfigureAwait(false);
            return body is null ? new CockpitReply(CockpitOutcome.Server) : new CockpitReply(CockpitOutcome.Ok, body);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or OperationCanceledException or IOException)
        {
            return new CockpitReply(CockpitOutcome.Network);
        }
    }

    private static async Task<string?> ReadBoundedAsync(HttpContent content, CancellationToken cancellation)
    {
        await using var stream = await content.ReadAsStreamAsync(cancellation).ConfigureAwait(false);
        using var buffer = new MemoryStream();
        var chunk = new byte[16 * 1024];
        int read;
        while ((read = await stream.ReadAsync(chunk, cancellation).ConfigureAwait(false)) > 0)
        {
            if (buffer.Length + read > MaxBodyBytes) return null;
            buffer.Write(chunk, 0, read);
        }
        return buffer.Length == 0 ? null : System.Text.Encoding.UTF8.GetString(buffer.GetBuffer(), 0, (int)buffer.Length);
    }

    public void Dispose() => _http.Dispose();
}
