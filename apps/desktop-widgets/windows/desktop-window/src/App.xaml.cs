using System.Windows;
using System.Windows.Threading;
using VersatechOs.DesktopWidget.Core;
using VersatechOs.DesktopWidget.Platform;

namespace VersatechOs.DesktopWidget;

public partial class App : Application
{
    private const string MutexName = @"Local\VersatechOS.DesktopWidget.SingleInstance";

    private Mutex? _singleInstance;
    private Diagnostics _log = new(Diagnostics.DefaultPath);

    protected override void OnStartup(StartupEventArgs e)
    {
        _singleInstance = new Mutex(initiallyOwned: true, MutexName, out var created);
        if (!created)
        {
            // Une instance tourne deja (par exemple lancement manuel apres le demarrage automatique).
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
    }

    protected override void OnExit(ExitEventArgs e)
    {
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
