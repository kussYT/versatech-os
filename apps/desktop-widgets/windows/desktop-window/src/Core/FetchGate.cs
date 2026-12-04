namespace VersatechOs.DesktopWidget.Core;

/// <summary>
/// Garde-fou cote fenetre, en plus de la cadence de la page : un seul appel a la fois, et pas plus d'un appel reseau par
/// <c>minGap</c> (la reponse precedente est renvoyee). Protege le serveur d'une page qui boucle. A utiliser depuis un seul
/// thread (le thread d'interface).
/// </summary>
public sealed class FetchGate
{
    private readonly TimeSpan _minGap;
    private readonly Func<DateTimeOffset> _now;
    private CockpitReply? _last;
    private DateTimeOffset _lastAt;
    private Task<CockpitReply>? _inFlight;

    public FetchGate(TimeSpan minGap, Func<DateTimeOffset>? now = null)
    {
        _minGap = minGap;
        _now = now ?? (() => DateTimeOffset.UtcNow);
    }

    /// <summary>Oublie la reponse memorisee (configuration modifiee : la suivante doit etre un vrai appel).</summary>
    public void Reset() => _last = null;

    public async Task<CockpitReply> RunAsync(Func<Task<CockpitReply>> fetch)
    {
        if (_inFlight is { } running) return await running.ConfigureAwait(true);
        if (_last is { } cached && _now() - _lastAt < _minGap) return cached;

        var task = fetch();
        _inFlight = task;
        try
        {
            var reply = await task.ConfigureAwait(true);
            _last = reply;
            _lastAt = _now();
            return reply;
        }
        finally
        {
            _inFlight = null;
        }
    }
}
