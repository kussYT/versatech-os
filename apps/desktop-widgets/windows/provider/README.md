# Provider Widget Board (stubs)

**Statut : squelette non compilé, non installé.** Écrit sans `dotnet` ni Windows. Il fixe la structure et renvoie à `shared/` pour chaque comportement ; il ne prouve rien tant que le spike (`../../SPIKE.md`) n'est pas passé.

| Fichier | Rôle | État |
| --- | --- | --- |
| `VersatechWidgets.Provider.csproj` | Projet .NET, embarque `cards/*.json` | À aligner sur le modèle officiel |
| `Package.appxmanifest` | Identité de paquet, serveur COM, définition du widget (3 tailles) | D'après la doc publique, à comparer au modèle |
| `Program.cs` | Entrée, enregistrement COM | Vide : copier le boilerplate du modèle officiel |
| `WidgetProvider.cs` | `IWidgetProvider` : création, activation, actions | Squelette + règles à porter |
| `CockpitClient.cs` | `GET /api/v1/cockpit` en Bearer, mapping des statuts | Brouillon, parsing JSON à écrire |
| `CredentialStore.cs` | Credential Manager (`VersatechOS/ApiAccessToken`) | Brouillon P/Invoke, à tester |

Sources de vérité à reproduire : `../../shared/refresh-policy.ts`, `state.ts`, `view-model.ts`, `adaptive-card.ts`, `cockpit-client.ts`, `links.ts`, `token-expiry.ts` ; gabarits de cartes : `../../cards/` (et `../../cards/glass/`).

Règles non négociables (ADR-016) : jeton uniquement dans le Credential Manager, jamais journalisé ni dans une carte ; lecture seule ; aucun appel quand le widget est masqué ; 401 = arrêt ; liens HTTPS vers l'instance configurée uniquement ; pas de cache disque.

Ne jamais committer : certificat (`*.pfx`), clé, jeton, URL d'instance privée. `.gitignore` local exclut `bin/`, `obj/`, `*.pfx`.
