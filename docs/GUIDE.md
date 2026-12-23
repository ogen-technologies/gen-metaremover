# Utiliser gen-metaclean

Ouvrez [gen-metaclean.html](../gen-metaclean.html) dans votre navigateur avec JavaScript activé. L’interface démarre en thème sombre. Le bouton soleil ou lune permet de changer de thème pour la session. Le bouton **Aide** ouvre un guide que vous pouvez fermer avec Échap.

## Importer, choisir, télécharger

1. **Importer des fichiers** accepte les images, sons et vidéos dans le même lot. Vous pouvez aussi les déposer dans la fenêtre. Pour découvrir le parcours sans données personnelles, choisissez **Ouvrir les 3 fichiers** sous les exemples.
2. **Cochez les catégories à supprimer**. Une seule case agit sur tous les fichiers concernés. Par exemple, « Localisation » réunit les coordonnées GPS d’une photo et le lieu déclaré dans une vidéo. **Tout sélectionner** coche tous les champs facultatifs du lot sans filtre actif, y compris les détails repliés et les pages suivantes.
3. **Vérifiez le résumé**. Le bandeau indique le nombre de champs à retirer et de fichiers concernés. **Nettoyer et télécharger** produit une copie pour un fichier seul. **Tout télécharger (.zip)** regroupe le lot entier, y compris les fichiers inchangés. Chaque copie modifiée est vérifiée avant sa remise.

### Affiner la sélection

- **Tout déplier** affiche les valeurs avec le nom du fichier et le groupe d’origine. La flèche d’une catégorie ouvre uniquement son contenu. Les longues listes se consultent par tranches de 50 champs.
- **Un tiret** indique une sélection partielle. Cocher la catégorie complète la sélection. Décocher la catégorie rétablit ses champs. Vous pouvez aussi cocher un type répété comme « Titre » ou une seule de ses occurrences.
- **La loupe** ouvre la recherche par nom, code ou valeur. Les listes permettent de filtrer par groupe technique, par exemple EXIF ou ID3, et par fichier. **Sélectionner les résultats** agit seulement sur les correspondances. Les choix hors filtre restent actifs et inclus dans le téléchargement. Fermez la recherche avec Échap pour retrouver tout le lot. **Tout désélectionner** dans le bandeau annule tous les choix.
- **Le nom du fichier** ouvre son aperçu et ses données techniques. Vous pouvez sélectionner tous ses champs, les examiner ou télécharger cette seule copie.
- **Ajouter des fichiers** conserve les sélections et revient à la vue complète. Les nouveaux fichiers démarrent sans sélection. Les fichiers illisibles sont signalés et exclus. La croix retire un fichier de la liste sans l’effacer du disque.

### Récupérer les fichiers

La flèche voisine du bouton de téléchargement ouvre les autres options d’export disponibles. Après un téléchargement, vous pouvez examiner les copies pour voir les champs restants.

| Action | Résultat |
| --- | --- |
| **Tout télécharger (.zip)** | L’archive `gen-metaclean.zip` conserve les noms d’origine. Sous Ubuntu, extrayez les fichiers puis copiez-les dans le dossier des originaux. Vérifiez la liste des conflits avant de confirmer leur remplacement. |
| **Télécharger séparément** | Un téléchargement par fichier. Si le navigateur en bloque certains, utilisez les liens individuels ou le ZIP. Le navigateur peut numéroter les noms déjà présents dans les téléchargements. |
| **Enregistrer dans un dossier…** | Ce bouton apparaît lorsque le navigateur propose un [sélecteur de dossier en écriture](https://developer.mozilla.org/fr/docs/Web/API/Window/showDirectoryPicker). Choisissez un dossier vide pour créer des copies ou le dossier des originaux pour les remplacer. |

Les téléchargements conservent les noms des fichiers, y compris les accents et les extensions reconnues. Ces noms peuvent eux-mêmes révéler des informations. Le lot est à plat, sans arborescence. Les doublons sont numérotés et les noms incompatibles adaptés. Le nom de sortie est visible dans la liste. Le ZIP utilise le [format de stockage sans compression](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT) et la date neutre du 1er janvier 1980. Les médias ne sont pas réencodés.

### Remplacer directement les originaux

gen-metaclean vérifie les fichiers existants avant de proposer l’écriture. Il refuse de remplacer un fichier dont le nom ou le contenu ne correspond pas à la source importée. Les originaux identiques pour lesquels aucun retrait n’est demandé sont laissés en place. Vérifiez le dossier et les opérations **Créer** ou **Remplacer** sur l’écran de confirmation.

**Les remplacements validés sont définitifs.** Gardez une sauvegarde si nécessaire. Une fois la confirmation donnée, les fichiers sont enregistrés un par un et relus. En cas d’interruption, les écritures déjà terminées restent en place. Vérifiez le nombre indiqué et le dossier avant de réessayer. Une création interrompue peut laisser un fichier vide. Le ZIP reste disponible sans accès direct au dossier.

## Ce que l’outil examine

| Format | Principales données modifiables | Données conservées pour la lecture |
| --- | --- | --- |
| JPEG, JPG | EXIF et GPS, XMP, IPTC, ressources Photoshop, commentaires, densité, miniatures, profil ICC et segments annexes | Balayages JPEG, tables de codage, marqueurs de structure et transformation Adobe |
| PNG, y compris animés | EXIF, XMP, textes simples ou compressés, date, informations de couleur, autres blocs accessoires | Pixels compressés, palette, transparence, paramètres et images de l’animation |
| MP3 | Balises ID3v1 et ID3v2.2 à 2.4, pochettes, APE, Lyrics3 | Trames MPEG, en-têtes de lecture et informations de synchronisation |
| WAV | RIFF INFO, annotations, Broadcast Wave, iXML, axml, XMP, ID3 et blocs annexes | Format audio, échantillons, informations de décodage et de canaux |
| WebM audio ou vidéo | Titre, date, logiciel, balises globales et de piste, langue, noms, chapitres et pièces jointes | Pistes, identifiants de piste, horodatage, index et paramètres des codecs |

Les fichiers sont identifiés par leur contenu. Les octets du média sont copiés sans réencodage. Pour WebM, le moteur remplace les zones retirées par des [éléments EBML Void](https://www.rfc-editor.org/rfc/rfc8794.html#section-11.3.2) et remplit leur contenu de zéros. La taille peut donc rester identique. Les champs obligatoires de logiciel sont vidés et la langue principale supprimée est indiquée comme indéterminée pour éviter la [valeur anglaise implicite de Matroska](https://www.matroska.org/technical/elements.html). Un lecteur peut afficher un champ d’encodeur vide.

## Limites à connaître

- Les catégories reposent sur les noms et codes des champs. Les données non classées apparaissent dans **Autres données**. Une adresse écrite dans un commentaire peut rester présente après le retrait de « Localisation ». Vérifiez aussi les valeurs avec la recherche.
- La vérification compare les champs que le moteur sait reconnaître. Elle ne certifie pas l’absence de toute information personnelle. Un bloc inconnu, une extension propriétaire ou une donnée encodée dans les pixels, le son ou la vidéo peut échapper à l’analyse. Les noms, voix, visages et textes visibles dans le média restent présents.
- Les notes constructeur, pochettes, miniatures, profils, pièces jointes, chapitres et certaines structures imbriquées sont traités par bloc. Conserver un bloc conserve aussi ce qu’il contient. Des balises identiques peuvent coexister dans plusieurs groupes.
- Les paramètres d’affichage facultatifs sont supprimables. Les retirer peut modifier le rendu. Un fichier utilisé pour le montage, la diffusion, le HDR ou une photo animée peut dépendre de données annexes. Conservez l’original.
- Les dates, permissions et attributs étendus du système de fichiers relèvent d’Ubuntu. Le navigateur indique la date de modification accessible localement. Les informations techniques du flux peuvent encore indiquer un encodeur ou un codec.
- Le moteur limite la décomposition d’un bloc à 16 Mio, celle d’un document XML ou d’un texte PNG décompressé à 2 Mio et l’analyse à 10 000 champs. Selon le format, un bloc trop complexe est proposé en entier ou le fichier est refusé. L’aperçu dépend des codecs du navigateur.
- WebM est traité comme un conteneur audio ou vidéo. WebP et les autres formats ne font pas partie des formats pris en charge.

## Références techniques

Le moteur suit notamment les spécifications [PNG](https://www.w3.org/TR/png-3/), [ID3v2.4](https://id3.org/id3v2.4.0-structure), [XMP](https://developer.adobe.com/xmp/docs/) et [EBML](https://www.rfc-editor.org/rfc/rfc8794.html).
