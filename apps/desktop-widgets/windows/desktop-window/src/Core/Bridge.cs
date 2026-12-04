using System.IO;
using System.Text.Json;

namespace VersatechOs.DesktopWidget.Core;

/// <summary>
/// Protocole avec la page <c>/widget/host</c>. Source de verite : <c>apps/desktop-widgets/shared/host-bridge.ts</c>
/// (un test TypeScript garde les noms alignes). Aucun message ne contient le jeton.
/// </summary>
public static class Bridge
{
    public const string TypeReady = "ready";
    public const string TypeFetch = "cockpit.fetch";
    public const string TypeSize = "size";
    public const string TypeResult = "cockpit.result";
    public const string TypeRefresh = "refresh";

    public enum IncomingKind { Ready, Fetch, Size }

    public sealed record Incoming(IncomingKind Kind, int Id = 0, string? Size = null);

    /// <summary>Message de la page, ou <c>null</c> s'il est inconnu ou mal forme (ignore, jamais d'exception).</summary>
    public static Incoming? ParseIncoming(string? json)
    {
        if (string.IsNullOrWhiteSpace(json) || json.Length > 2048) return null;
        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;
            if (!root.TryGetProperty("type", out var type) || type.ValueKind != JsonValueKind.String) return null;

            switch (type.GetString())
            {
                case TypeReady:
                    return new Incoming(IncomingKind.Ready);
                case TypeFetch:
                    return root.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.Number && id.TryGetInt32(out var value)
                        ? new Incoming(IncomingKind.Fetch, value)
                        : null;
                case TypeSize:
                    var size = root.TryGetProperty("size", out var s) && s.ValueKind == JsonValueKind.String ? s.GetString() : null;
                    return size is "compact" or "medium" or "large" ? new Incoming(IncomingKind.Size, Size: size) : null;
                default:
                    return null;
            }
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static string OutcomeName(CockpitOutcome outcome) => outcome switch
    {
        CockpitOutcome.Ok => "ok",
        CockpitOutcome.Unauthorized => "unauthorized",
        CockpitOutcome.Forbidden => "forbidden",
        CockpitOutcome.NotFound => "not_found",
        CockpitOutcome.Network => "network",
        CockpitOutcome.Server => "server",
        _ => "not_configured",
    };

    public static string BuildResult(int id, CockpitReply reply, DateTimeOffset? tokenExpiresAt)
    {
        using var stream = new MemoryStream();
        using (var writer = new Utf8JsonWriter(stream))
        {
            writer.WriteStartObject();
            writer.WriteString("type", TypeResult);
            writer.WriteNumber("id", id);
            writer.WriteString("outcome", OutcomeName(reply.Outcome));
            if (reply.Outcome == CockpitOutcome.Ok && reply.BodyText is not null) writer.WriteString("bodyText", reply.BodyText);
            if (tokenExpiresAt is { } expiry) writer.WriteString("tokenExpiresAt", expiry.ToUniversalTime().ToString("O"));
            writer.WriteEndObject();
        }
        return System.Text.Encoding.UTF8.GetString(stream.ToArray());
    }

    public static string BuildRefresh() => $"{{\"type\":\"{TypeRefresh}\"}}";
}
