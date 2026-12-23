# Contribuer à gen-metaclean

Pour signaler un problème, indiquez le navigateur, le système, le format et les étapes pour le reproduire. Préférez les trois exemples de l’accueil ou des médias générés. Les noms de fichiers, les valeurs et les captures d’écran peuvent contenir des données privées. Consultez [SECURITY.md](SECURITY.md) pour tout problème de sécurité.

## Préparer l’environnement

Un double-clic sur `index.html` suffit pour essayer les sources. La compilation et les tests utilisent Node.js 24 avec npm, Python 3, Pillow, FFmpeg et FFprobe. Sous Ubuntu, une fois Node.js disponible, exécutez ces commandes à la racine du dépôt.

```sh
sudo apt install python3 python3-pil ffmpeg
npm ci
npm test
```

La connexion réseau sert à installer les outils de développement. L’application fonctionne hors ligne. Le champ `private` de `package.json` évite une publication accidentelle sur npm.

## Où intervenir

| Sujet | Fichiers |
| --- | --- |
| Interface et interactions | [index.html](index.html), [app.js](app.js), [styles/](styles/), [design system](docs/DESIGN-SYSTEM.md) |
| Catégories et filtres | [catalog.js](catalog.js) |
| Lecture, réécriture et contrôle des médias | [engine/core.js](engine/core.js), [engine/metadata.js](engine/metadata.js) et les modules par format dans [engine/](engine/) |
| Noms de sortie, ZIP et accès au dossier | [engine/batch.js](engine/batch.js) |
| Construction du HTML autonome | [scripts/portable.py](scripts/portable.py) |

Modifiez les sources, puis exécutez `npm run build`. Versionnez les changements de `app.css` et de `gen-metaclean.html` avec leurs sources afin que le téléchargement et l’ouverture de `index.html` fonctionnent dès le clonage.

Pour préparer une nouvelle version, utilisez `npm version X.Y.Z --no-git-tag-version` avec le numéro choisi. Reportez ce numéro dans la métadonnée `application-version` et le titre de l’aide de `index.html`, puis dans le [README](README.md) et en tête de l’[historique](CHANGELOG.md). Exécutez `npm run build` puis `npm test` pour vérifier leur cohérence avant de créer le tag `vX.Y.Z`.

## Vérifier une modification

- `npm test` vérifie le HTML autonome, les licences embarquées, les styles et les contrastes. Les tests simulent les interactions, les exports par lot, les conflits d’écriture et la lecture d’un gros fichier. Ils incluent les tests sur médias.
- `npm run test:media` isole les tests de [tests/media.py](tests/media.py). Ils génèrent des fichiers temporaires, relisent les métadonnées et le ZIP, puis comparent le contenu décodé avant et après nettoyage.
- `npx playwright install --with-deps --only-shell chromium` installe le navigateur de test et ses dépendances Linux. Lancez ensuite `npm run test:browser` pour contrôler les deux pages HTML, le clavier, les téléchargements et plusieurs dimensions d’écran. Le script indique le dossier temporaire des captures. Vous pouvez aussi définir `PLAYWRIGHT_CHROMIUM_EXECUTABLE` pour utiliser un binaire existant.
- `npm audit --audit-level=high` interroge le registre npm à propos des outils de développement. Le [workflow GitHub Actions](.github/workflows/ci.yml) exécute ce contrôle et les tests à chaque envoi et à chaque pull request.

Pour un nouveau format ou une correction du moteur, ajoutez un cas synthétique. Vérifiez le retrait ciblé, les champs à conserver et la lecture du média. Pour une évolution visuelle, essayez les deux thèmes, le clavier et une largeur de 320 px.

## Proposer la modification

Décrivez le cas d’usage, l’effet du changement et les tests effectués. Avant d’envoyer la pull request, vérifiez les fichiers préparés avec `git diff --cached --stat`. Conservez les ressources locales et leurs notices. Les contributions originales suivent la [licence 0BSD du projet](LICENSE).
