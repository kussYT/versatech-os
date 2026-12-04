// STUB NON COMPILE (voir README.md). Point d'entree du provider.
//
// A FAIRE (spike) : copier tel quel le boilerplate COM du modele officiel de widget provider :
//   - enregistrement de la classe WidgetProvider (CLSID 4f415f3f-88dd-4251-b55e-e4f5329bd3f8, cf. Package.appxmanifest)
//     via CoRegisterClassObject lorsque le processus est lance avec -RegisterProcessAsComServer ;
//   - attente de la fin de la derniere instance de widget, puis sortie propre.
// Ne pas reecrire cette plomberie de memoire : la prendre du modele et noter la version de Windows App SDK utilisee.
namespace VersatechOs.Widgets;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        if (!args.Contains("-RegisterProcessAsComServer"))
        {
            // Lancement manuel : ecran de configuration (URL de base + jeton) a ecrire dans un lot suivant.
            // Le jeton va dans CredentialStore, jamais dans un fichier, l'environnement ou la ligne de commande.
            return;
        }

        throw new NotImplementedException("Enregistrement COM : voir le modele officiel.");
    }
}
