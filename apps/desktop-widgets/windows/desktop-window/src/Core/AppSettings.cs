using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace VersatechOs.DesktopWidget.Core;

public static class Backdrops
{
    public const string Acrylic = "acrylic";
    public const string Mica = "mica";
    public const string Solid = "solid";

    public static string Parse(string? value) => value is Acrylic or Mica or Solid ? value : Acrylic;
}

/// <summary>
/// Reglages non secrets (adresse de l'instance, format, fond, position, expiration du jeton). Le jeton lui-meme n'est
/// JAMAIS ici : il vit dans le Credential Manager (ADR-016 section 2). Aucun champ ne le porte, un test le garde.
/// </summary>
public sealed record AppSettings
{
    public string? BaseUrl { get; init; }
    public string Format { get; init; } = "medium";
    public string Backdrop { get; init; } = Backdrops.Acrylic;
    public DateTimeOffset? TokenExpiresAt { get; init; }
    public double? Left { get; init; }
    public double? Top { get; init; }
    public double? Width { get; init; }
    public double? Height { get; init; }

    public AppSettings Sanitized() => this with
    {
        BaseUrl = Core.BaseUrl.Normalize(BaseUrl),
        Format = Format is "compact" or "medium" or "large" ? Format : "medium",
        Backdrop = Backdrops.Parse(Backdrop),
        Left = Finite(Left),
        Top = Finite(Top),
        Width = Finite(Width),
        Height = Finite(Height),
    };

    private static double? Finite(double? value) => value is { } v && double.IsFinite(v) ? v : null;
}

public sealed class SettingsStore
{
    private static readonly JsonSerializerOptions Json = new()
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly string _path;

    public SettingsStore(string path) => _path = path;

    public static string DefaultDirectory =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VersatechOS", "Widget");

    public static string DefaultPath => Path.Combine(DefaultDirectory, "settings.json");

    /// <summary>Fichier absent, vide ou corrompu : reglages par defaut (le widget affiche « non configure »).</summary>
    public AppSettings Load()
    {
        try
        {
            if (!File.Exists(_path)) return new AppSettings();
            var loaded = JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(_path), Json);
            return (loaded ?? new AppSettings()).Sanitized();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException or NotSupportedException)
        {
            return new AppSettings();
        }
    }

    /// <summary>Ecriture atomique (fichier temporaire puis remplacement) : une coupure ne laisse pas un JSON tronque.</summary>
    public void Save(AppSettings settings)
    {
        var directory = Path.GetDirectoryName(_path);
        if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
        var temporary = _path + ".tmp";
        File.WriteAllText(temporary, JsonSerializer.Serialize(settings.Sanitized(), Json));
        File.Move(temporary, _path, overwrite: true);
    }
}
