# Orbites

[Explorer le Système solaire](https://orbites-solaires.netlify.app/)

Carte interactive en français du Soleil, des huit planètes, de quarante-cinq satellites, de vingt corps de la ceinture principale, de six objets transneptuniens et de trois comètes. La page fonctionne entièrement dans le navigateur. Les éphémérides, textures et scripts sont servis avec le site.

## Explorer

- Le zoom 3D s’arrête à **200 km d’altitude** sur chaque astre. Sur Mars et la Lune, viser une région pour examiner le relief MOLA ou LOLA. Le bouton **Atlas** affiche ou masque les noms officiels selon le zoom, avec une préférence propre à chaque astre. Voir les [commandes, sources et limites](docs/terrain-mars.md).
- Les réglages 3D de la Lune proposent Copernicus, Tycho et Tsiolkovskiy. `npm run cache:moon` prépare les aperçus mondiaux LROC WAC. `npm run cache:moon-sites` prépare les photos fines autour des cinq vues lunaires. Les autres photos fines sont calculées à la demande.
- Pour essayer les photos de Valles Marineris, ouvrir les réglages 3D de Mars et sélectionner **Cratère · CTX**. La case **Photographies HD** permet de comparer avec la carte d’origine. Le serveur local charge le relief HRSC/MOLA mondial de Mars et les photos CTX et LROC à la demande. `npm run cache:terrain` prépare les aperçus CTX corrigés, leurs index et le relief martien en local (environ 4 Go hors Git). Pour rester hors ligne, définir `ORBITES_OFFLINE=1` avant `npm run dev`. Voir [les niveaux de détail et le cache](docs/terrain-mars.md).

- Dézoomer en continu au-delà de Kuiper pour rejoindre le **Nuage d’Oort**. Le bouton **Comètes** recadre la carte sur les trajectoires de Halley, Hale-Bopp et Bernardinelli–Bernstein. Voir les [données et limites](docs/oort.md).

- Toucher le nom de l’une des deux ceintures sur la carte générale. Dans la ceinture de Kuiper, choisir **Pluton** puis toucher Pluton ou Charon pour le voir en 3D. Sur Pluton, choisir **Sputnik Planitia** dans les réglages. L’option **Éclairage pédagogique** permet d’examiner la région quand il y fait nuit. Voir les [données et limites](docs/kuiper.md).

- Activer **Étoiles** pour identifier 50 étoiles remarquables. Le [ciel Hipparcos et la Voie lactée](docs/ciel.md) suivent l’orientation de la caméra.

- Choisir **Ceinture d’astéroïdes** pour tourner autour de la ceinture, afficher les résonances de Jupiter ou lancer une traversée illustrative. Zoomer sur la bande pour afficher les points jaunes et leurs noms. Les astéroïdes nommés apparaissent dès 2,5×, les lunes à 6×. Cliquer sur un astre ou son nom ouvre son gros plan. La flèche revient à la ceinture. Voir les [données, limites et tests](docs/asteroides.md).

- Ouvrir **Terre 3D** ou toucher la Terre une seconde fois dans le système Terre–Lune. Glisser pour passer au-dessus des pôles ou voir la face nocturne. La molette, le pincement et les boutons de zoom rapprochent la caméra. Le bouton Terre 3D rétablit le cadrage initial.
- Dans le gros plan, le bouton de réglage en haut donne accès à la qualité, aux nuages, à l’atmosphère, aux villes et à l’éclairage pédagogique. Dézoomer ou utiliser la flèche pour retrouver la Lune sur la carte.
- Choisir une planète dans le menu ou toucher son nom pour centrer son système. Un second appui sur la planète affiche un gros plan.
- En 3D, toucher un astre voisin ou son nom ouvre directement son gros plan. Depuis la Lune, choisir **Voir la Terre** dans les réglages. Depuis Dioné ou Japet, choisir **Voir Saturne**. Le cadrage suit la paire jusqu’au prochain mouvement manuel.
- Déplacer la carte par glissement. Pincer l’écran, utiliser la molette ou les touches + et − pour zoomer.
- Essayer Jupiter à 1 h/s. Le mode Direct se resynchronise sur l’horloge de l’appareil en UTC.
- Activer À plat pour regarder le plan de référence du dessus et Tailles réelles pour supprimer l’agrandissement visuel des disques.

## Développement

Avec Node.js 22.12+, à la racine du dépôt, exécuter les commandes suivantes puis ouvrir [Orbites en local](http://127.0.0.1:8080/).

```sh
npm ci
npm run build
npm run dev
```

Le build copie Three.js et sa licence MIT dans `public/vendor`. Netlify exécute la même étape avant de publier `public`. Les modules ES, les textures et les données sont locaux. Aucune clé requise. La carte nécessite Canvas 2D et DecompressionStream. Le gros plan utilise WebGL 2 avec repli sur la carte classique.

Pour vérifier la simulation, exécuter `npm test`. Pour le parcours graphique, installer Chromium avec `npx playwright install chromium` puis lancer `npm run test:browser` après le build. Le test démarre un serveur local avec la CSP du projet et enregistre captures et mesures dans `test-results/`.

Pour mesurer les saccades, lancer `npm run test:motion` séparément des autres tests graphiques. Le parcours conserve les animations et mesure les premières visites, les retours, la molette pendant un trajet et les changements rapides de cible. Le fichier `test-results/fluidite/navigation.json` contient le 95e centile, le maximum et le nombre d’intervalles supérieurs à 50 ms pour chaque action.

## Modèle et limites

- `public/ephemerides.js` contient des éléments orbitaux compressés dérivés de vecteurs géométriques [NASA/JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) en repère écliptique J2000. Les fichiers de `public/assets/orbits` regroupent ces éléments et les vecteurs des [23 lunes supplémentaires](docs/lunes.md) par système. Le centre est le Soleil pour les planètes et la planète hôte pour les satellites.
- `public/astronomy.js` interpole les éléments sur huit échantillons et résout l’équation de Kepler. Les trajectoires tracées sont des ellipses osculatrices. `public/clock.js` gère les modes temporels et les bornes de 2025 à 2031 inclus.
- `public/carte.js` conserve la carte orthographique, les interactions et le bandeau d’information. Les distances suivent une échelle linéaire en projection. Le mode standard agrandit les astres trop petits. Les cercles de repérage restent visibles sous le seuil de résolution en mode Tailles réelles. Les corps irréguliers sont représentés par des rayons moyens.
- Les [80 gros plans 3D](docs/systeme-3d.md) partagent une caméra, les éphémérides et le calcul des occultations. Ouvrir les réglages sur la Lune pour voir sa face cachée, sur Saturne, Uranus ou Neptune pour [survoler les anneaux](docs/asteroides.md#anneaux-des-géantes-de-glace) ou sur Mars pour explorer les reliefs MOLA. Sur Vénus et Titan, couper l’atmosphère révèle le radar.
- Le mode Scientifique hachure les lacunes identifiées. Le mode Immersif les complète par synthèse. Les nuages et l’activité de surface sont illustratifs.
- L’[inventaire des lunes](docs/lunes.md) compare les 44 satellites des huit planètes au catalogue du JPL.
- Les positions sont calculées à l’heure de l’appareil, sans observation en direct ni correction du temps de trajet de la lumière.

## Crédits

Le [catalogue par astre](docs/systeme-3d.md#catalogue) distingue les produits scientifiques, les cartes adaptées et les effets simulés. Pour reproduire le parcours des 31 astres initiaux, utiliser `npm run test:system`, puis `node tests/sheets.mjs` pour assembler les planches. Pour les 20 corps de la ceinture, exécuter `npm run test:asteroids`. Les [crédits des modèles DAMIT et des produits Dawn](public/assets/asteroids/credits.txt) précisent les transformations effectuées.

- Relief 3D terrestre adapté de la [topographie Blue Marble, NASA Earth Observatory](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/topography-bathymetry-maps/). [Sources et transformations des cartes HD](docs/terre-3d.md#cartes-locales).
- [JPL Solar System Dynamics](https://ssd.jpl.nasa.gov/) pour les éphémérides et paramètres physiques.
- Textures du Soleil, des planètes, des nuages terrestres et de la Lune adaptées de [Solar System Scope](https://www.solarsystemscope.com/textures/), sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Redimensionnement, compression WebP, éclairage et rendu des couleurs adaptés pour le navigateur.
- Cartes de satellites issues de la NASA, du JPL et de l’[USGS Astrogeology Science Center](https://astrogeology.usgs.gov/), dont les cartes d’Io, Europe, Ganymède, Callisto, Titan et Triton diffusées par [Sanghel González](https://github.com/Sanghel/solar-system-3d/blob/develop/public/textures/README.md). Les régions manquantes sont représentées de façon schématique.
