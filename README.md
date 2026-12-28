# BDlearn

Apprendre des langues en lisant des BD. Le catalogue initial propose un épisode en chinois simplifié, mandarin de Taïwan, coréen, thaï et japonais.

## Démarrer en local

Renseigner `ADMIN_EMAIL` et `ADMIN_PASSWORD` dans `.env` pour activer l’administration.

```sh
cp .env.example .env
make dev
```

Ouvrir http://localhost:3000 pour lire et http://localhost:3000/admin pour administrer les cours. Avec Bun 1.3.14 installé, `bun install && bun run dev` lance aussi le serveur. Les données locales sont dans `data/`.

## Importer des cours et sauvegarder

- **ZIP de cours**. Placer chaque épisode dans `course/<langue>/<identifiant>/` avec `episode.bd`, ses images et ses sons. L’import ajoute les nouveaux épisodes et met automatiquement à jour ceux qui ont la même langue et le même identifiant.
- **Fichier texte**. Importer un `.bd` ou `.txt` UTF-8 dans le même formulaire. BDlearn reconnaît l’épisode d’après son titre ou son numéro et ses passages d’origine, puis réutilise ses médias. Si l’épisode est ambigu, ajouter `! episode: ja/encore-une-tasse` à l’en-tête avec l’identifiant voulu, ou envoyer un ZIP.
- **Mise à jour de cours**. BDlearn sauvegarde le catalogue avant de remplacer un épisode existant.
- **Suppression**. Dans l’onglet **Histoires**, cliquer sur **Supprimer** sur la carte de l’histoire. La confirmation indique les versions linguistiques concernées et BDlearn crée une sauvegarde avant la suppression.
- **Sauvegardes**. Créer et télécharger un ZIP depuis l’admin. Le restaurer depuis la liste ou importer un ZIP téléchargé. BDlearn sauvegarde le catalogue avant de le remplacer.

[Exemple complet du format `.bd`](course/ja/encore-une-tasse/episode.bd). Le format v1 exige un titre, une description, une couverture et au moins une case avec texte alternatif. Pour alléger l’affichage, un fichier compagnon comme `case-01.preview.webp` peut accompagner `case-01.webp`. Pour la voix, le lecteur utilise d’abord le fichier déclaré, puis le MP3 nommé d’après la réplique ou le mot, puis la synthèse vocale du navigateur. `bun run audio:generate -- ja encore-une-tasse` peut générer les pistes manquantes si `edge-tts` est installé et accessible.

## Déployer et mettre à jour

### CapRover

1. Créer une application avec **Has Persistent Data**, puis monter un volume nommé sur `/data` dans **Persistent Directories**.
2. Dans **HTTP Settings**, régler **Container HTTP Port** sur `3000`. Dans **App Configs**, définir `ADMIN_EMAIL`, `ADMIN_PASSWORD` et `PUBLIC_URL` avec l’URL publique HTTPS.
3. Lancer `make caprover` pour générer `dist/bdlearn-caprover.tar` depuis le commit courant. Les releases GitHub fournissent aussi cette archive avec le numéro de version.
4. Dans **Deployment**, téléverser le `.tar`. CapRover construit l’image depuis les sources et BDlearn initialise le catalogue sur le volume.

### Docker

Construire l’image ou utiliser `ghcr.io/kazerlelutin/bdlearn:latest` après publication. Renseigner `PUBLIC_URL` avec l’URL HTTPS publique derrière le proxy.

```sh
docker build --target production -t bdlearn .
docker run -d --name bdlearn --restart unless-stopped -p 127.0.0.1:3000:3000 \
  --env-file .env -v bdlearn-data:/data bdlearn
```

### Mises à jour

Utiliser une instance par volume `/data`. Le premier démarrage installe les cours fournis. Pour les releases du dépôt privé, renseigner `GITHUB_TOKEN` avec des droits de lecture du contenu du dépôt.

Dans **Administration → Système**, vérifier puis installer une mise à jour. Le lanceur sauvegarde le catalogue avant de redémarrer et rétablit la version précédente si le contrôle de santé échoue. Pour publier une version, faire correspondre la version de `package.json` et le tag Git `vX.Y.Z`, puis pousser le tag.

## Développer

Le moteur TypeScript est dans `packages/course-engine`, les fonctionnalités dans `src/features`, les composants partagés dans `src/ui`.

```sh
bun run test       # unitaires et fast-check
bun run build      # validation des cours, types et build
bunx playwright install chromium
bun run test:e2e   # Gherkin et axe
bun run test:perf  # Lighthouse sur le build de production
```

Node 24 est utilisé pour les outils navigateur. Les tests navigateur nécessitent Chromium et ses dépendances système.
