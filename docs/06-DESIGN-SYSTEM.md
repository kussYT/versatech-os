VERSATECH OS — DESIGN SYSTEM
Direction : BLEU NUIT × VERRE BLANC ARGENTÉ (passe VA-68)

Voir aussi `docs/vos-design-pass.md` et les maquettes `docs/vos-maquettes/`.

1. INTENTION
Cockpit studio professionnel : fond bleu nuit dégradé, cartes en verre blanc argenté, accent bleu électrique sur actions et focus. Dense mais lisible. Reflets glass discrets, jamais esthétique gaming/RGB ni purple-on-white.

2. TYPOGRAPHIE
Geist Sans : interface entière.
Geist Mono : IDs, références, hashes, branches, timestamps ou valeurs techniques.
Hiérarchie indicative :
H1 32/700
KPI 28-32/650
H2 20-24/650
Section 16/600
Body 14/400-500
Meta 12-13/400
Badge 11/600 uppercase facultatif.

3. TOKENS COULEUR (CSS `:root` / `src/app/globals.css`)
Encre / foreground: #102343
Nuit / sidebar: #122748 → #142B4D
Accent: #2C62CF
Accent électrique / primary: #204CE8
Surfaces mist: #FBFDFF → #D8E5F4
Background canvas: wash ambient multi-blobs floutés (nuit / argent / blanc — voir `docs/vos-ambient-background.md`)
Muted: #4B6080
Success / warning / danger: sémantiques uniquement (pas d’accent déco rouge)

4. GRADIENT ACCENT
#204CE8 → #5A9BE6 → #2C62CF → #10254D.
Faible opacité, bordure / reflet hover. Pas de violet/rose décoratif.

5. CARTES
Card : surface solide, bordure discrète.
InteractiveCard : légère élévation + reflet foil au hover.
PremiumCard : réservée KPI majeurs/événements importants.
Interdit : glow massif permanent, néon, rainbow saturé.

6. RADIUS
Petits éléments : 8px.
Cards : 12-16px.
Modales : 16-20px.
Pills/badges : radius complet.

7. OMBRES
Très discrètes, froides, principalement pour séparer les niveaux. La profondeur doit venir surtout des surfaces/bordures.

8. BOUTONS
Primary : bleu VersaTech, hover plus clair, translateY(-1px) possible.
Secondary : midnight + bordure.
Ghost : navigation/actions secondaires.
Danger : uniquement actions destructrices.
Transitions 150-220ms.

9. CODES MÉTIER
Prospect : bleu.
Contacté : violet.
Intéressé : jaune.
RDV : orange.
Devis : cyan.
Gagné : vert.
Perdu : rouge/rose.
Toujours ajouter texte/icône ; jamais couleur seule.

10. INTERACTIONS / REPÈRES
Appel : téléphone.
Email : enveloppe.
RDV : poignée de main/calendrier.
Message : bulle.
Note : note.
Devis : document.
Paiement : euro.
Relance : rotation/clock.
GitHub : GitHub.
Déploiement : rocket.
Dans les contrôles UI, privilégier Lucide. Les emojis peuvent servir de repères dans timeline, résumé et contenu humain.

11. PRIORITÉ
URGENT rouge
HIGH orange
MEDIUM jaune
NORMAL bleu
LOW gris

12. PROSPECT SCORE
HOT 80-100
WARM 60-79
COOL 40-59
LOW <40
Le score doit être explicable ; ne pas afficher une fausse précision si le calcul n'est pas encore défini.

13. ANIMATIONS
Hover 180-250ms ; lift / liseré bleu électrique (`vos-hover-lift`, `vos-row-hover`, `vos-nav-item`).
Page enter soft (`PageEnter`) sur Aujourd’hui, Clients, Analytique, fiche.
KPI : `CountUp` 0→valeur à l’entrée viewport.
Barres : `GrowBars` + `.vos-bar-grow` (hauteur ou largeur, stagger).
Modales : fade/scale léger. Kanban : mouvement court.
Respect `prefers-reduced-motion` (état final immédiat).
Effet holographique piloté par CSS ; suivi souris seulement si performant et discret.
Voir `docs/vos-motion-polish.md`.

14. BACKGROUND
Dégradé bleu nuit / stage / mist, fixed. Pas de texture gênant la lecture.

15. GLASS
Cartes métier + shell : verre blanc argenté (blur + liseré blanc). Sidebar : verre nuit. Overlays (menus, dialogs) : même langage glass.

16. GRAPHIQUES
Fond transparent.
Couleurs fonctionnelles cohérentes.
Tooltips sombres.
Éviter de multiplier les couleurs sans signification.

17. DENSITÉ
Beaucoup d'informations mais hiérarchie forte : whitespace contrôlé, tables compactes, badges lisibles.

18. IDENTITÉ
Reconnaissable par : bleu nuit + verre blanc argenté + accent électrique + Geist + données codées (pas de purple-on-white, cream+serif terracotta, ni broadsheet).
