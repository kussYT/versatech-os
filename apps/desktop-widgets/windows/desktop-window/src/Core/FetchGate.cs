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
    private int _generation;

    public FetchGate(TimeSpan minGap, Func<DateTimeOffset>? now = null)
    {
        _minGap = minGap;
        _now = now ?? (() => DateTimeOffset.UtcNow);
    }

    /// <summary>
    /// Oublie la reponse memorisee et l'appel en cours (configuration modifiee : la suivante doit etre un vrai appel).
    /// La reponse d'un appel lance avant la reinitialisation n'est jamais memorisee ni partagee avec les suivants.
    /// </summary>
    public void Reset()
    {
        _generation++;
        _last = null;
        _inFlight = null;
    }

    public async Task<CockpitReply> RunAsync(Func<Task<CockpitReply>> fetch)
    {
        if (_inFlight is { } running) return await running.ConfigureAwait(true);
        if (_last is { } cached && _now() - _lastAt < _minGap) return cached;

        var generation = _generation;
        var task = fetch();
        _inFlight = task;
        try
        {
            var reply = await task.ConfigureAwait(true);
            if (generation == _generation)
            {
                _last = reply;
                _lastAt = _now();
            }
            return reply;
        }
        finally
        {
            if (ReferenceEquals(_inFlight, task)) _inFlight = null;
        }
    }
}
