// STUB NON COMPILE (voir README.md). Implemente IWidgetProvider (Microsoft.Windows.Widgets.Providers).
// Les noms d'API viennent de la documentation publique et n'ont PAS ete verifies dans cet environnement.
//
// Regles a reproduire depuis apps/desktop-widgets/shared/ (TypeScript teste, fait foi) :
//   - refresh-policy.ts : Activate -> appel si donnees > 5 min puis toutes les 15 min ; Deactivate -> aucun appel ;
//                          « Actualiser » : 1 par 30 s ; backoff 1 -> 2 -> 5 -> 15 min ; 401/403/404 : arret.
//   - state.ts / view-model.ts : etats ok / vide / hors ligne / reconnexion / non configure, J-14 sur le jeton.
//   - adaptive-card.ts : cartes ; modeles = ../../cards/*.json (embarques), donnees fictives remplacees par la vue reelle.
using Microsoft.Windows.Widgets.Providers;

namespace VersatechOs.Widgets;

internal sealed class WidgetProvider : IWidgetProvider
{
    // widgetId -> taille (small | medium | large) et etat. Memoire seulement : aucun cache disque (ADR-016 section 2).
    private readonly Dictionary<string, string> _sizes = new();
    private readonly HashSet<string> _active = new();
    private readonly CockpitClient _client = new();

    public void CreateWidget(WidgetContext widgetContext)
    {
        _sizes[widgetContext.Id] = widgetContext.Size.ToString();
        // TODO : afficher la carte « non-configure » ou « chargement », puis planifier le premier appel.
    }

    public void DeleteWidget(string widgetId, string customState)
    {
        _sizes.Remove(widgetId);
        _active.Remove(widgetId);
    }

    public void OnActionInvoked(WidgetActionInvokedArgs actionInvokedArgs)
    {
        // verb "refresh" : un appel, limite a 1 par 30 s.
        // verb "open"    : (linkMode "execute", si Action.OpenUrl n'est pas gere par le Widget Board)
        //                  ouvrir data.url avec Launcher.LaunchUriAsync ; refuser tout hote different de l'instance configuree.
        throw new NotImplementedException();
    }

    public void OnWidgetContextChanged(WidgetContextChangedArgs contextChangedArgs)
    {
        _sizes[contextChangedArgs.WidgetContext.Id] = contextChangedArgs.WidgetContext.Size.ToString();
        // TODO : republier la carte au bon format (compact = small, moyen = medium, large = large).
    }

    public void Activate(WidgetContext widgetContext)
    {
        _active.Add(widgetContext.Id);
        // TODO : appel immediat si donnees > 5 min, puis minuteur 15 min.
    }

    public void Deactivate(string widgetId)
    {
        _active.Remove(widgetId);
        // TODO : arreter le minuteur ; aucun appel masque.
    }

    // TODO : UpdateWidget(new WidgetUpdateRequestOptions(widgetId) { Template = <json de la carte>, Data = "{}", CustomState = "" })
    //        via WidgetManager.GetDefault(). Cartes deja resolues (pas de ${...}) : Data peut rester vide.
}
