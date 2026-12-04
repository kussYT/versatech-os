using System.IO;
namespace VersatechOs.DesktopWidget.Core;

/// <summary>
/// Journal local minimal, pour diagnostiquer un demarrage qui echoue sans console. Il ne recoit que des codes fixes et des
/// noms de types d'exception : jamais un message d'exception (il peut contenir une adresse), une URL, un jeton ou une donnee.
/// </summary>
public sealed class Diagnostics
{
    public const long MaxBytes = 100 * 1024;

    private readonly string _path;
    private readonly object _gate = new();

    public Diagnostics(string path) => _path = path;

    public static string DefaultPath => Path.Combine(SettingsStore.DefaultDirectory, "widget.log");

    public void Event(string code)
    {
        try
        {
            lock (_gate)
            {
                var directory = Path.GetDirectoryName(_path);
                if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);
                if (File.Exists(_path) && new FileInfo(_path).Length > MaxBytes) File.Delete(_path);
                File.AppendAllText(_path, $"{DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss zzz} {Sanitize(code)}{Environment.NewLine}");
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Le journal ne doit jamais faire echouer le widget.
        }
    }

    public void Failure(string code, Exception exception) =>
        Event($"{code} {exception.GetType().Name} 0x{exception.HResult:X8}");

    private static string Sanitize(string value) =>
        new(value.Where(c => c >= ' ' && c < 0x7f).Take(160).ToArray());
}
