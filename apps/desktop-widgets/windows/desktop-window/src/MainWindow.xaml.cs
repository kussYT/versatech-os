using System.IO;
using System.Diagnostics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Threading;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using VersatechOs.DesktopWidget.Core;
using VersatechOs.DesktopWidget.Platform;

namespace VersatechOs.DesktopWidget;

public partial class MainWindow : Window
{
    private static readonly TimeSpan[] RetrySteps =
    [
        TimeSpan.FromSeconds(10), TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(60),
        TimeSpan.FromSeconds(120), TimeSpan.FromSeconds(300),
    ];

    private readonly SettingsStore _store;
    private readonly ITokenStore _tokens;
    private readonly Diagnostics _log;
    private readonly CockpitFetcher _fetcher = new();
    private readonly FetchGate _gate = new(TimeSpan.FromSeconds(5));
    private int _configVersion;
    private readonly DispatcherTimer _saveTimer = new() { Interval = TimeSpan.FromMilliseconds(800) };
    private readonly DispatcherTimer _retryTimer = new();
    private readonly bool _forceConfigure;

    private AppSettings _settings;
    private DesktopLayer? _layer;
    private HwndSource? _source;
    private bool _navigatingToHost;
    private ulong _hostNavigationId;
    private bool _configOpen;
    private int _retryStep;

    public MainWindow(SettingsStore store, ITokenStore tokens, Diagnostics log, bool forceConfigure)
    {
        InitializeComponent();
        _store = store;
        _tokens = tokens;
        _log = log;
        _forceConfigure = forceConfigure;
        _settings = store.Load();

        ApplySavedBounds();
        _saveTimer.Tick += (_, _) => { _saveTimer.Stop(); PersistBounds(); };
        _retryTimer.Tick += (_, _) => { _retryTimer.Stop(); NavigateToHost(); };
        SourceInitialized += OnSourceInitialized;
        Loaded += async (_, _) => await InitializeWebViewAsync();
        LocationChanged += (_, _) => RestartSaveTimer();
        SizeChanged += (_, _) => RestartSaveTimer();
        StateChanged += OnStateChanged;
        Closing += OnClosing;
    }

    private void ApplySavedBounds()
    {
        var virtualScreen = new Bounds(
            SystemParameters.VirtualScreenLeft, SystemParameters.VirtualScreenTop,
            SystemParameters.VirtualScreenWidth, SystemParameters.VirtualScreenHeight);
        var work = SystemParameters.WorkArea;
        var bounds = WindowBounds.Restore(
            _settings.Left, _settings.Top, _settings.Width, _settings.Height,
            virtualScreen, new Bounds(work.Left, work.Top, work.Width, work.Height));
        Left = bounds.Left;
        Top = bounds.Top;
        Width = bounds.Width;
        Height = bounds.Height;
    }

    private void OnSourceInitialized(object? sender, EventArgs e)
    {
        var hwnd = new WindowInteropHelper(this).Handle;
        _source = HwndSource.FromHwnd(hwnd);
        if (_source?.CompositionTarget is { } target) target.BackgroundColor = System.Windows.Media.Colors.Transparent;
        _layer = new DesktopLayer(this);
        WindowBackdrop.Apply(this, hwnd, _settings.Backdrop);
        SystemEvents.UserPreferenceChanged += OnUserPreferenceChanged;
    }

    private void OnUserPreferenceChanged(object? sender, UserPreferenceChangedEventArgs e)
    {
        if (e.Category is UserPreferenceCategory.General or UserPreferenceCategory.VisualStyle)
        {
            Dispatcher.BeginInvoke(() => WindowBackdrop.Apply(this, new WindowInteropHelper(this).Handle, _settings.Backdrop));
        }
    }

    // Filet de securite : si « Afficher le bureau » (Win + D) reduit quand meme la fenetre, on la restaure aussitot
    // (DesktopLayer le fait aussi, toutes les 750 ms et sur les evenements systeme). A valider sur Windows.
    private void OnStateChanged(object? sender, EventArgs e)
    {
        if (WindowState != WindowState.Minimized) return;
        Dispatcher.BeginInvoke(() =>
        {
            WindowState = WindowState.Normal;
            _layer?.Reassert();
        });
    }

    private void OnClosing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        SystemEvents.UserPreferenceChanged -= OnUserPreferenceChanged;
        _saveTimer.Stop();
        _retryTimer.Stop();
        _layer?.Dispose();
        PersistBounds();
        _fetcher.Dispose();
    }

    private void RestartSaveTimer()
    {
        _saveTimer.Stop();
        _saveTimer.Start();
    }

    private void PersistBounds()
    {
        if (WindowState != WindowState.Normal || !IsLoaded) return;
        _settings = _settings with { Left = Left, Top = Top, Width = Width, Height = Height };
        SaveSettings();
    }

    private void SaveSettings()
    {
        try
        {
            _store.Save(_settings);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            _log.Failure("settings.save", ex);
        }
    }

    private async Task InitializeWebViewAsync()
    {
        try
        {
            var environment = await CoreWebView2Environment.CreateAsync(
                browserExecutableFolder: null,
                userDataFolder: System.IO.Path.Combine(SettingsStore.DefaultDirectory, "WebView2"));
            Web.DefaultBackgroundColor = System.Drawing.Color.Transparent;
            await Web.EnsureCoreWebView2Async(environment);
        }
        catch (WebView2RuntimeNotFoundException ex)
        {
            _log.Failure("webview.runtime-missing", ex);
            MessageBox.Show(
                "Le composant Microsoft Edge WebView2 est introuvable.\n\nInstallez-le (gratuit) : https://go.microsoft.com/fwlink/p/?LinkId=2124703\npuis relancez le widget.",
                "Versatech OS - Widget", MessageBoxButton.OK, MessageBoxImage.Warning);
            Application.Current.Shutdown(1);
            return;
        }
        catch (Exception ex)
        {
            _log.Failure("webview.init", ex);
            MessageBox.Show(
                "La fenêtre du widget n'a pas pu démarrer. Le détail technique est dans :\n" + Diagnostics.DefaultPath,
                "Versatech OS - Widget", MessageBoxButton.OK, MessageBoxImage.Warning);
            Application.Current.Shutdown(1);
            return;
        }

        var core = Web.CoreWebView2;
        var settings = core.Settings;
        settings.AreDevToolsEnabled = false;
        settings.IsStatusBarEnabled = false;
        settings.IsZoomControlEnabled = false;
        settings.AreBrowserAcceleratorKeysEnabled = false;
        settings.IsPasswordAutosaveEnabled = false;
        settings.IsGeneralAutofillEnabled = false;
        settings.IsSwipeNavigationEnabled = false;
        settings.IsBuiltInErrorPageEnabled = false;

        core.NavigationStarting += OnNavigationStarting;
        core.NavigationCompleted += OnNavigationCompleted;
        core.NewWindowRequested += (_, args) =>
        {
            args.Handled = true;
            OpenExternal(args.Uri);
        };
        core.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
        core.DownloadStarting += (_, args) => args.Cancel = true;
        core.ContextMenuRequested += OnContextMenuRequested;
        core.ProcessFailed += (_, args) =>
        {
            _log.Event("webview.process-failed " + args.ProcessFailedKind);
            if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
            {
                // La WebView2 est inutilisable : sortie propre, le raccourci de demarrage relancera le widget.
                Application.Current.Shutdown(2);
                return;
            }
            ScheduleRetry();
        };
        core.WebMessageReceived += OnWebMessageReceived;

        NavigateToHost();
        if (_settings.BaseUrl is null || _forceConfigure) ShowConfiguration();
    }

    private void NavigateToHost()
    {
        var core = Web.CoreWebView2;
        if (core is null) return;

        if (_settings.BaseUrl is null)
        {
            _navigatingToHost = false;
            core.NavigateToString(InlinePages.NotConfigured());
            return;
        }

        _retryTimer.Stop();
        _navigatingToHost = true;
        _hostNavigationId = 0;
        core.Navigate(BaseUrl.HostPage(_settings.BaseUrl, _settings.Format).AbsoluteUri);
    }

    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var target) && LinkPolicy.IsAllowedInternalNavigation(target, _settings.BaseUrl))
        {
            if (_navigatingToHost && _hostNavigationId == 0 && target.Scheme != "data") _hostNavigationId = e.NavigationId;
            return;
        }
        e.Cancel = true;
        // Une redirection (ex. vers /connexion sur une instance sans /widget/host) ne doit pas ouvrir le navigateur
        // a chaque nouvelle tentative : seul un clic de l'utilisateur le fait.
        if (e.IsUserInitiated && !e.IsRedirected) OpenExternal(e.Uri);
        else _log.Event("navigation.blocked");
    }

    private void OnNavigationCompleted(object? sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        // Un Completed d'une navigation remplacee (configuration enregistree entre-temps) ne doit ni afficher la page
        // hors ligne ni programmer de nouvelle tentative qui annulerait la navigation en cours.
        if (!_navigatingToHost || _hostNavigationId == 0 || e.NavigationId != _hostNavigationId) return;
        _navigatingToHost = false;
        _hostNavigationId = 0;

        if (e.IsSuccess && e.HttpStatusCode is >= 200 and < 400)
        {
            _retryStep = 0;
            _log.Event("navigation.ok");
            return;
        }

        _log.Event($"navigation.failed {e.WebErrorStatus} {e.HttpStatusCode}");
        Web.CoreWebView2.NavigateToString(InlinePages.Offline());
        ScheduleRetry();
    }

    private void ScheduleRetry()
    {
        if (_settings.BaseUrl is null) return;
        _retryTimer.Stop();
        _retryTimer.Interval = RetrySteps[Math.Min(_retryStep, RetrySteps.Length - 1)];
        _retryStep++;
        _retryTimer.Start();
    }

    private void OpenExternal(string? url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var parsed)) return;
        var target = LinkPolicy.ExternalLinkTarget(parsed, _settings.BaseUrl);
        if (target is null) return;
        try
        {
            Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true });
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            _log.Failure("open-external", ex);
        }
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            if (!LinkPolicy.IsTrustedMessageSource(e.Source, _settings.BaseUrl)) return;
            var message = Bridge.ParseIncoming(e.WebMessageAsJson);
            switch (message?.Kind)
            {
                case Bridge.IncomingKind.Fetch:
                    await AnswerFetchAsync(message.Id);
                    break;
                case Bridge.IncomingKind.Size when message.Size is { } size && size != _settings.Format:
                    _settings = _settings with { Format = size };
                    SaveSettings();
                    break;
            }
        }
        catch (Exception ex)
        {
            _log.Failure("bridge", ex);
        }
    }

    private async Task AnswerFetchAsync(int id)
    {
        var settings = _settings;
        var version = _configVersion;
        var reply = await _gate.RunAsync(async () =>
        {
            string? token = null;
            try
            {
                token = _tokens.Read();
            }
            catch (Exception ex)
            {
                _log.Failure("token.read", ex);
            }
            return await _fetcher.FetchAsync(settings.BaseUrl, token);
        });

        if (version != _configVersion)
        {
            // La configuration (adresse ou jeton) a change pendant l'appel : la page qui l'attendait est rechargee,
            // cette reponse (ancien jeton ou ancienne adresse) ne doit jamais lui parvenir.
            _log.Event("fetch.stale");
            return;
        }

        _log.Event("fetch " + Bridge.OutcomeName(reply.Outcome));
        Web.CoreWebView2?.PostWebMessageAsJson(Bridge.BuildResult(id, reply, settings.TokenExpiresAt));
    }

    private void RequestPageRefresh() => Web.CoreWebView2?.PostWebMessageAsJson(Bridge.BuildRefresh());

    private void DragStrip_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ButtonState != MouseButtonState.Pressed) return;
        try
        {
            DragMove();
        }
        catch (InvalidOperationException)
        {
            // DragMove leve si le bouton est deja relache.
        }
    }

    private void DragStrip_MouseRightButtonUp(object sender, MouseButtonEventArgs e) => ShowMenu();

    private void OnContextMenuRequested(object? sender, CoreWebView2ContextMenuRequestedEventArgs e)
    {
        e.Handled = true;
        Dispatcher.BeginInvoke(ShowMenu);
    }

    private void ShowMenu()
    {
        var menu = new ContextMenu { PlacementTarget = DragStrip, Placement = System.Windows.Controls.Primitives.PlacementMode.MousePoint };
        menu.Items.Add(Item("Actualiser", RequestPageRefresh));
        menu.Items.Add(Item("Configurer…", ShowConfiguration));
        menu.Items.Add(Item("Ouvrir Versatech OS dans le navigateur", () => OpenExternal(_settings.BaseUrl)));

        var backdrop = new MenuItem { Header = "Fond" };
        backdrop.Items.Add(BackdropItem("Acrylique (flou)", Backdrops.Acrylic));
        backdrop.Items.Add(BackdropItem("Mica (Windows 11)", Backdrops.Mica));
        backdrop.Items.Add(BackdropItem("Opaque", Backdrops.Solid));
        menu.Items.Add(backdrop);

        menu.Items.Add(Item("Réinitialiser position et taille", ResetBounds));
        menu.Items.Add(new Separator());
        menu.Items.Add(Item("Quitter", () => Close()));
        menu.IsOpen = true;
    }

    private static MenuItem Item(string header, Action action)
    {
        var item = new MenuItem { Header = header };
        item.Click += (_, _) => action();
        return item;
    }

    private MenuItem BackdropItem(string header, string mode)
    {
        var item = Item(header, () =>
        {
            _settings = _settings with { Backdrop = mode };
            SaveSettings();
            WindowBackdrop.Apply(this, new WindowInteropHelper(this).Handle, mode);
        });
        item.IsCheckable = true;
        item.IsChecked = _settings.Backdrop == mode;
        return item;
    }

    /// <summary>Appelee par App quand une seconde instance est lancee avec --reset-position.</summary>
    public void ResetBoundsFromSecondInstance() => ResetBounds();

    /// <summary>Appelee par App quand une seconde instance est lancee avec --configure.</summary>
    public void ConfigureFromSecondInstance() => ShowConfiguration();

    private void ResetBounds()
    {
        _settings = _settings with { Left = null, Top = null, Width = null, Height = null };
        ApplySavedBounds();
        SaveSettings();
    }

    private void ShowConfiguration()
    {
        if (_configOpen) return;
        _configOpen = true;
        try
        {
            var dialog = new ConfigWindow(_settings, HasToken());
            if (dialog.ShowDialog() != true || dialog.Result is null) return;

            if (dialog.TokenDeleted)
            {
                _tokens.Delete();
            }
            else if (dialog.NewToken is { } token)
            {
                _tokens.Write(token);
            }

            _settings = dialog.Result with { Left = _settings.Left, Top = _settings.Top, Width = _settings.Width, Height = _settings.Height, Backdrop = _settings.Backdrop, Format = _settings.Format };
            SaveSettings();
            _gate.Reset();
            _configVersion++;
            _retryStep = 0;
            NavigateToHost();
            _log.Event("config.saved");
        }
        catch (Exception ex)
        {
            _log.Failure("config", ex);
            MessageBox.Show(
                "Le jeton n'a pas pu être enregistré dans le Credential Manager Windows.",
                "Versatech OS - Widget", MessageBoxButton.OK, MessageBoxImage.Warning);
        }
        finally
        {
            _configOpen = false;
        }
    }

    private bool HasToken()
    {
        try
        {
            return _tokens.Read() is not null;
        }
        catch (Exception ex)
        {
            _log.Failure("token.read", ex);
            return false;
        }
    }
}
