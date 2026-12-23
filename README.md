<p align="center">
  <img src="assets/logo.svg" alt="" width="80" height="80">
</p>

<h1 align="center">gen-metaclean</h1>

<p align="center">
  Retirez les métadonnées de vos photos, sons et vidéos en lot, directement dans votre navigateur.<br>
  <strong>Hors ligne · Sans installation · Sans réencodage</strong>
</p>

<p align="center">
  <a href="CHANGELOG.md">v1.0.0</a> ·
  <a href="gen-metaclean.html">Fichier autonome</a> ·
  <a href="docs/GUIDE.md">Guide</a> ·
  <a href="CONTRIBUTING.md">Contribuer</a> ·
  <a href="LICENSE">0BSD</a>
</p>

## Démarrer

1. Sur GitHub, ouvrez [gen-metaclean.html](gen-metaclean.html) et cliquez sur **Download raw file** (flèche de téléchargement).
2. Ouvrez le fichier téléchargé dans Firefox ou Chromium. Ce fichier seul contient toute l’application.
3. Cliquez sur **Ouvrir les 3 fichiers** pour essayer avec des exemples fictifs, ou déposez vos propres fichiers dans la fenêtre.

**Exemple** — Pour retirer les coordonnées d’une photo et le lieu indiqué dans une vidéo, cochez **Localisation**. Dépliez la catégorie pour vérifier les valeurs, puis cliquez sur **Tout télécharger (.zip)**. Le ZIP contient le lot complet, y compris les fichiers inchangés.

## Données prises en charge

| Fichiers | Exemples de métadonnées |
| --- | --- |
| JPEG, JPG, PNG et PNG animé | Coordonnées GPS, modèle d’appareil, date, auteur, EXIF, XMP, IPTC |
| MP3, WAV | Artiste, titre, album, pochette, ID3, RIFF INFO, iXML |
| WebM audio et vidéo | Lieu, logiciel, date, langue, titres des pistes, chapitres |

Les cases permettent de choisir une catégorie, un type de champ ou une valeur précise. La recherche et les filtres aident à retrouver les données dans tout le lot. Pour un seul fichier, le téléchargement fournit directement la copie nettoyée.

## Confidentialité et limites

L’application traite les fichiers sur votre appareil, sans compte ni serveur. Le téléchargement conserve les originaux. Sur les navigateurs compatibles, l’écriture directe dans un dossier permet aussi de les remplacer après confirmation. Gardez une sauvegarde avant de le faire.

Le moteur relit chaque copie modifiée pour contrôler les champs reconnus. Le nom du fichier, un commentaire libre, une balise inconnue ou le contenu du média peuvent encore révéler des informations personnelles. Retirer certains champs comme l’orientation peut changer le rendu.

Consultez le [guide des formats, filtres et exports](docs/GUIDE.md) ou la [procédure de signalement confidentiel](SECURITY.md).

## Développement

La version source s’ouvre depuis [index.html](index.html). Pour reconstruire le fichier autonome et exécuter les tests sous Ubuntu, utilisez Node.js 24 avec npm, Python 3, Pillow et FFmpeg.

```sh
sudo apt install python3 python3-pil ffmpeg
npm ci
npm run build
npm test
```

Le [guide de contribution](CONTRIBUTING.md) explique l’organisation du code, les tests Chromium et les vérifications avant une pull request. Les composants visuels sont décrits dans le [design system](docs/DESIGN-SYSTEM.md).

## Licence

Le code original de gen-metaclean est sous [licence 0BSD](LICENSE). Vous pouvez l’utiliser, le modifier et le redistribuer, y compris commercialement, sans obligation d’attribution.

Les polices [DM Sans](assets/OFL.txt) et [Manrope](assets/OFL-manrope.txt) sont sous SIL OFL 1.1. Les [icônes Lucide et les dessins issus de Feather](assets/ISC-lucide.txt) relèvent des licences ISC et MIT. Le fichier autonome inclut ces notices. Conservez-les si vous redistribuez ces ressources.
