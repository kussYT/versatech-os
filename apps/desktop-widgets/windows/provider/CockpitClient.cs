// STUB NON COMPILE (voir README.md). Reproduit apps/desktop-widgets/shared/cockpit-client.ts : ce fichier TypeScript
// (63+ tests) fait foi pour le comportement ; ne pas inventer de variante.
using System.Net;
using System.Net.Http.Headers;

namespace VersatechOs.Widgets;

internal enum CockpitOutcome { Ok, Unauthorized, Forbidden, NotFound, Server, Network, NotConfigured }

internal sealed record CockpitResult(CockpitOutcome Outcome, string? Json = null);

internal sealed class CockpitClient
{
    private const string CockpitPath = "/api/v1/cockpit";
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    // Pas de redirection suivie : un jeton ne doit jamais partir vers un autre hote.
    private readonly HttpClient _http = new(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
    {
        Timeout = Timeout,
    };

    /// <param name="baseUrl">Origine HTTPS de l'instance (ou http://localhost en dev). Valeur non secrete.</param>
    public async Task<CockpitResult> FetchAsync(string baseUrl, string token, CancellationToken cancellation)
    {
        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var origin) || string.IsNullOrWhiteSpace(token))
            return new CockpitResult(CockpitOutcome.NotConfigured);
        // TODO : memes regles que normalizeBaseUrl (links.ts) : HTTPS obligatoire, pas d'identifiants / chemin / requete.

        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(origin, CockpitPath));
        request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        try
        {
            using var response = await _http.SendAsync(request, cancellation);
            return response.StatusCode switch
            {
                HttpStatusCode.Unauthorized => new CockpitResult(CockpitOutcome.Unauthorized),
                HttpStatusCode.Forbidden => new CockpitResult(CockpitOutcome.Forbidden),
                HttpStatusCode.NotFound => new CockpitResult(CockpitOutcome.NotFound),
                _ when response.IsSuccessStatusCode =>
                    new CockpitResult(CockpitOutcome.Ok, await response.Content.ReadAsStringAsync(cancellation)),
                _ => new CockpitResult(CockpitOutcome.Server),
            };
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            return new CockpitResult(CockpitOutcome.Network);
        }
    }

    // TODO : parseCockpitEnvelope (enveloppe { ok: true, data }) : System.Text.Json, memes champs requis que cockpit-client.ts.
}
