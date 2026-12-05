using System.Windows;
using VersatechOs.DesktopWidget.Core;

namespace VersatechOs.DesktopWidget;

public partial class ConfigWindow : Window
{
    public const int MaxTokenLifetimeDays = 90;
    public const int RecommendedLifetimeDays = 60;

    private readonly AppSettings _current;
    private readonly bool _hasToken;

    /// <summary>Reglages a enregistrer (adresse, expiration) ; <c>null</c> si l'utilisateur a annule.</summary>
    public AppSettings? Result { get; private set; }

    /// <summary>Nouveau jeton saisi, ou <c>null</c> pour conserver l'existant. Jamais journalise, jamais copie ailleurs.</summary>
    public string? NewToken { get; private set; }

    public bool TokenDeleted { get; private set; }

    public ConfigWindow(AppSettings current, bool hasToken)
    {
        InitializeComponent();
        _current = current;
        _hasToken = hasToken;

        UrlBox.Text = string.IsNullOrEmpty(current.BaseUrl)
            ? BaseUrl.SuggestedProductionBaseUrl
            : current.BaseUrl;
        ExpiryPicker.SelectedDate = current.TokenExpiresAt?.LocalDateTime.Date
            ?? DateTime.Today.AddDays(RecommendedLifetimeDays);
        TokenHint.Text = hasToken
            ? "Un jeton est déjà enregistré dans Windows. Laissez vide pour le conserver, collez-en un nouveau pour le remplacer."
            : "Collez le jeton fourni par l'administrateur. Il est rangé dans le Credential Manager de Windows, jamais dans un fichier.";
        DeleteButton.IsEnabled = hasToken;
        // Adresse déjà connue ou suggestion prod : focus jeton. Sinon focus adresse.
        Loaded += (_, _) =>
            (string.IsNullOrEmpty(UrlBox.Text) ? (System.Windows.Controls.Control)UrlBox : TokenBox).Focus();
    }

    private void Save_Click(object sender, RoutedEventArgs e)
    {
        var baseUrl = BaseUrl.Normalize(UrlBox.Text);
        if (baseUrl is null)
        {
            ShowError("Adresse invalide. Utilisez https://votre-domaine (HTTPS obligatoire, sans chemin).");
            return;
        }

        var token = TokenBox.Password.Trim();
        if (token.Length == 0 && !_hasToken)
        {
            ShowError("Collez le jeton d'accès.");
            return;
        }
        if (token.Length == 0 && _hasToken && !string.Equals(baseUrl, _current.BaseUrl, StringComparison.OrdinalIgnoreCase))
        {
            ShowError("L'adresse a changé : collez à nouveau le jeton. Le jeton enregistré n'est jamais envoyé à une autre adresse sans votre accord.");
            return;
        }
        if (token.Length > 0 && !CockpitFetcher.IsPlausibleToken(token))
        {
            ShowError("Ce jeton n'a pas le format attendu (caractères ASCII, sans espace). Recopiez-le en entier.");
            return;
        }

        DateTimeOffset? expiry = null;
        if (ExpiryPicker.SelectedDate is { } date)
        {
            var endOfDay = new DateTimeOffset(date.Date.AddDays(1).AddSeconds(-1), TimeZoneInfo.Local.GetUtcOffset(date.Date));
            if (endOfDay <= DateTimeOffset.Now)
            {
                ShowError("Cette date d'expiration est déjà passée : émettez un nouveau jeton.");
                return;
            }
            if (endOfDay > DateTimeOffset.Now.AddDays(MaxTokenLifetimeDays + 1))
            {
                ShowError($"Un jeton vit au plus {MaxTokenLifetimeDays} jours. Vérifiez la date.");
                return;
            }
            expiry = endOfDay;
        }

        NewToken = token.Length > 0 ? token : null;
        Result = _current with { BaseUrl = baseUrl, TokenExpiresAt = expiry };
        TokenBox.Clear();
        ClearClipboardIfItHoldsTheToken(NewToken);
        DialogResult = true;
    }

    private void Delete_Click(object sender, RoutedEventArgs e)
    {
        var answer = MessageBox.Show(
            this, "Supprimer le jeton de cette machine ? Le widget affichera « non configuré ».",
            "Versatech OS - Widget", MessageBoxButton.YesNo, MessageBoxImage.Question);
        if (answer != MessageBoxResult.Yes) return;

        TokenDeleted = true;
        Result = _current with { TokenExpiresAt = null };
        DialogResult = true;
    }

    private void ShowError(string message)
    {
        ErrorText.Text = message;
        ErrorText.Visibility = Visibility.Visible;
    }

    private static void ClearClipboardIfItHoldsTheToken(string? token)
    {
        if (token is null) return;
        try
        {
            if (Clipboard.ContainsText() && Clipboard.GetText().Trim() == token) Clipboard.Clear();
        }
        catch (System.Runtime.InteropServices.ExternalException)
        {
            // Presse-papiers occupe par une autre application : sans importance.
        }
    }
}
