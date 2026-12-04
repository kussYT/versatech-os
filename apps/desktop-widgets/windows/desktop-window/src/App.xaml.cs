using System.IO;
using System.Windows;
using System.Windows.Threading;
using VersatechOs.DesktopWidget.Core;
using VersatechOs.DesktopWidget.Platform;

namespace VersatechOs.DesktopWidget;

public partial class App : Application
{
    private const string MutexName = @"Local\VersatechOS.DesktopWidget.SingleInstance";

    private const string ResetSignalName = @"Local\VersatechOS.DesktopWidget.ResetPosition";
    private const string ConfigureSignalName = @"Local\VersatechOS.DesktopWidget.Configure";

    private Mutex? _singleInstance;
    private EventWaitHandle? _resetSignal;
    private EventWaitHandle? _configureSignal;
    private RegisteredWaitHandle? _resetWait;
    private RegisteredWaitHandle? _configureWait;
    private Diagnostics _log = new(Diagnostics.DefaultPath);

    protected override void OnStartup(StartupEventArgs e)
    {
        if (e.Args.Contains("--delete-token", StringComparer.OrdinalIgnoreCase))
        {
            // Utilise par install.ps1 -Uninstall -PurgeData : supprime le jeton du Credential Manager, sans ouvrir de fenetre.
            Shutdown(DeleteStoredToken() ? 0 : 1);
            return;
        }

        _singleInstance = new Mutex(initiallyOwned: true, MutexName, out var created);
        if (!created)
        {
            // Une instance tourne deja (par exemple lancement manuel apres le demarrage automatique) : les options
            // de depannage lui sont transmises, puis cette instance se termine.
            if (e.Args.Contains("--reset-position", StringComparer.OrdinalIgnoreCase)) SignalRunningInstance(ResetSignalName);
            if (e.Args.Contains("--configure", StringComparer.OrdinalIgnoreCase)) SignalRunningInstance(ConfigureSignalName);
            Shutdown(0);
            return;
        }

        DispatcherUnhandledException += OnDispatcherUnhandledException;
        base.OnStartup(e);

        var store = new SettingsStore(SettingsStore.DefaultPath);
        var resetPosition = e.Args.Contains("--reset-position", StringComparer.OrdinalIgnoreCase);
        var forceConfigure = e.Args.Contains("--configure", StringComparer.OrdinalIgnoreCase);
        if (resetPosition)
        {
            store.Save(store.Load() with { Left = null, Top = null, Width = null, Height = null });
        }

        _log.Event("start");
        var window = new MainWindow(store, new WindowsTokenStore(), _log, forceConfigure);
        MainWindow = window;
        window.Show();

        _resetSignal = new EventWaitHandle(false, EventResetMode.AutoReset, ResetSignalName);
        _configureSignal = new EventWaitHandle(false, EventResetMode.AutoReset, ConfigureSignalName);
        _resetWait = ThreadPool.RegisterWaitForSingleObject(_resetSignal, (_, _) =>
            Dispatcher.BeginInvoke(new Action(window.ResetBoundsFromSecondInstance)), null, Timeout.Infinite, executeOnlyOnce: false);
        _configureWait = ThreadPool.RegisterWaitForSingleObject(_configureSignal, (_, _) =>
            Dispatcher.BeginInvoke(new Action(window.ConfigureFromSecondInstance)), null, Timeout.Infinite, executeOnlyOnce: false);
    }

    private bool DeleteStoredToken()
    {
        try
        {
            new WindowsTokenStore().Delete();
            _log.Event("token.deleted");
            return true;
        }
        catch (Exception ex)
        {
            _log.Failure("token.delete", ex);
            return false;
        }
    }

    private static void SignalRunningInstance(string name)
    {
        try
        {
            using var signal = EventWaitHandle.OpenExisting(name);
            signal.Set();
        }
        catch (Exception ex) when (ex is WaitHandleCannotBeOpenedException or UnauthorizedAccessException or IOException)
        {
            // L'instance en cours demarre encore : rien a faire.
        }
    }

    protected override void OnExit(ExitEventArgs e)
    {
        _resetWait?.Unregister(null);
        _configureWait?.Unregister(null);
        _resetSignal?.Dispose();
        _configureSignal?.Dispose();
        try { _singleInstance?.ReleaseMutex(); } catch (ApplicationException) { /* pas proprietaire : instance secondaire */ }
        _singleInstance?.Dispose();
        base.OnExit(e);
    }

    private void OnDispatcherUnhandledException(object sender, DispatcherUnhandledExceptionEventArgs e)
    {
        _log.Failure("unhandled", e.Exception);
        e.Handled = true;
        Shutdown(1);
    }
}
