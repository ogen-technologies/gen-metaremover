# Design system de gen-metaclean

gen-metaclean reprend le langage visuel de **gen-uix** avec des styles locaux. Aucune installation de gen-uix n’est nécessaire. La page conserve son défilement natif et ses contrôles HTML. Les polices, les icônes et les illustrations sont locales. Le fichier portable inclut toutes les ressources nécessaires à l’ouverture hors ligne.

## Modifier l’interface

L’entrée [styles/index.scss](../styles/index.scss) déclare les modules dans l’ordre des couches `reset`, `base`, `layout`, `components`, `views` et `utilities`. Exécutez `npm run build` après toute modification pour mettre à jour le CSS et le HTML autonome.

| Besoin | Source |
| --- | --- |
| Couleurs, polices, espacements, durées et rayons | [Variables du thème](../styles/foundation/_tokens.scss) |
| Typographie, sélection, focus et icônes | [Fondations](../styles/foundation/_base.scss) |
| En-tête, fond et marges de sécurité | [Page](../styles/layout/_page.scss) |
| Actions, champs, messages et fenêtres modales | [Composants](../styles/components/) |
| Import et exemples | [Accueil](../styles/views/_home.scss) |
| Sélection, fichiers, aperçu et export | [Éditeur](../styles/views/_editor.scss) |
| Contraste renforcé et réduction des effets | [Préférences](../styles/foundation/_preferences.scss) |

## Organisation des données

Le [catalogue](../catalog.js) répartit chaque champ supprimable dans une catégorie et associe chaque valeur à son fichier. Les identifiants sont locaux à chaque rapport. La sélection des champs de chaque fichier est la source commune des cases de catégorie, du filtre, de l’aperçu et du résumé.

- La catégorie indique combien de champs et de fichiers elle couvre. Sa case native accepte l’état partiel. Le bouton adjacent déplie les valeurs indépendamment de la sélection.
- La recherche limite les commandes de sélection aux résultats. Le bandeau de téléchargement récapitule toujours l’ensemble du lot.
- Les valeurs détaillées sont créées au dépliage par tranches de 50. Seul l’aperçu ouvert charge le média. La fermeture libère son URL locale.

## Repères visuels

<img src="../assets/logo.svg" alt="Logo de gen-metaclean" width="72" height="72">

L’étiquette évoque les métadonnées. Le trait turquoise détaché représente leur retrait. L’étoile laisse apparaître le fond du thème. Le [logo SVG](../assets/logo.svg) sert à l’en-tête et à l’icône d’onglet. Le [PNG transparent de 512 × 512 px](../assets/gen-metaclean.png) permet de réutiliser le symbole dans les outils qui demandent une image matricielle.

La racine `.uix-theme` porte le design `ogen` et l’ambiance « Accueil » (`data-appearance="0"`). Le bouton soleil ou lune change uniquement `data-theme`. La préférence reste en mémoire jusqu’au rechargement.

| Rôle | Sombre par défaut | Clair |
| --- | --- | --- |
| Fond | `#0a101a` | `#f3f6fb` |
| Texte | `#edf4f2` | `#122139` |
| Action principale et focus | `#66b6ff` | `#125cc0` |
| Confirmation | `#7ee6aa` | `#076645` |
| Avertissement | `#e7c586` | `#784b09` |
| Suppression ou erreur | `#ffab9e` | `#a12c26` |

- **Manrope** sert aux titres. **DM Sans** compose le texte courant et les boutons. Les identifiants de balises utilisent la police à chasse fixe du système.
- Les commandes texte sont arrondies. Une action principale mesure au moins 52 px de haut. Les boutons à icône ont une cible circulaire de 44 px et un nom accessible.
- Seules la barre de téléchargement et les fenêtres modales utilisent le flou. La réduction de transparence et `data-performance="true"` activent des fonds opaques. La préférence système de mouvement réduit coupe les animations.
- Jusqu’à 900 px, la liste des fichiers précède les catégories et démarre repliée. Jusqu’à 700 px, les valeurs passent sous leur libellé. Sur un écran de faible hauteur, la barre d’action défile avec les champs.

## États à vérifier

1. Ouvrir les exemples au clavier et passer du thème sombre au thème clair. Fermer l’aide avec Échap et contrôler le retour du focus.
2. Cocher une catégorie, la déplier et décocher un champ. Les valeurs à retirer sont barrées et la case de la catégorie affiche un tiret. Vérifier les sélections hors filtre puis refermer la recherche avec Échap.
3. Vérifier la priorité des actions. Le bouton principal exporte le fichier seul ou le ZIP du lot. La confirmation d’écriture annonce le nombre de fichiers à remplacer avant la liste et place le focus sur « Annuler ».
4. Lancer `npm test` pour contrôler les ressources, les contrastes sur fonds opaques et les opérations sur les médias. Lancer `npm run test:browser` pour tester les dimensions, le clavier, les téléchargements et le rendu dans Chromium. Vérifier aussi les surfaces translucides sur écran et le zoom à 200 %.
