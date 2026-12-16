# Les 45 lunes d’Orbites

[Charon](kuiper.md) est le 45e satellite simulé. Le tableau et le fichier CSV ci-dessous restent limités aux huit planètes.

Inventaire du 15 décembre 2026. Le [tableau des découvertes du JPL](https://ssd.jpl.nasa.gov/sats/discovery.html) compte 460 satellites, dont les cinq de Pluton, et exclut la Lune terrestre. Pour les huit planètes d’Orbites, le total est donc de 456. Les objets des anneaux et les satellites des astéroïdes sont hors de ce décompte.

| Planète | Dans Orbites | Reconnues | Absentes | Dont absentes nommées |
| --- | ---: | ---: | ---: | ---: |
| Mercure et Vénus | 0 | 0 | 0 | 0 |
| Terre | 1 | 1 | 0 | 0 |
| Mars | 2 | 2 | 0 | 0 |
| Jupiter | 9 | 115 | 106 | 48 |
| Saturne | 15 | 293 | 278 | 48 |
| Uranus | 8 | 29 | 21 | 19 |
| Neptune | 9 | 16 | 7 | 5 |
| **Total** | **44** | **456** | **412** | **120** |

Le [fichier CSV](lunes-manquantes.csv) reprend les 412 absentes avec les noms internationaux du JPL et les désignations provisoires lorsqu’elles existent. Les 44 satellites des modules `public/astronomy.js` et `public/moons/catalogue.js` ont été rapprochés par planète et identifiant, en tenant compte des différences entre noms français et internationaux. Le fichier ne modifie pas la simulation.

## 22 nouvelles lunes

Les 45 lunes sont accessibles dans le sélecteur. Les cadrages habituels des systèmes de Jupiter et de Saturne restent centrés sur leurs lunes proches. Pour voir Himalia ou Phœbé, dézoomer depuis leur planète ou choisir leur nom directement.

| Système | Lunes et identifiants Horizons | Intérêt |
| --- | --- | --- |
| Neptune | Naïade 803, Thalassa 804, Despina 805, Galatée 806, Larissa 807, Protée 808, Hippocampe 814 | Les sept lunes intérieures. [Protée est plus grande que Néréide](https://ssd.jpl.nasa.gov/sats/phys_par/), déjà présente. |
| Saturne | Phœbé 609, Janus 610, Épiméthée 611, Atlas 615, Prométhée 616, Pandore 617, Pan 618 | Anneaux, orbites voisines de Janus et Épiméthée et vue lointaine depuis Phœbé. |
| Uranus | Cordélia 706, Ophélie 707, Puck 715 | Anneau epsilon et système intérieur. |
| Jupiter | Amalthée 505, Himalia 506, Thébé 514, Adrasthée 515, Métis 516 | Quatre lunes intérieures et un premier satellite irrégulier lointain. |

### Vérification des éphémérides

Pour les 22 corps, l’[API Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html) a renvoyé un vecteur de position et de vitesse relatif au centre de la planète au 1er janvier 2025 et au 1er janvier 2032 à 0 h TDB. [Exemple pour Protée](https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27808%27&EPHEM_TYPE=%27VECTORS%27&CENTER=%27500%40899%27&START_TIME=%272025-01-01%27&STOP_TIME=%272032-01-01%27&STEP_SIZE=%271%27&VEC_TABLE=%272%27&OBJ_DATA=%27NO%27&CSV_FORMAT=%27YES%27). Repère écliptique J2000, unités km et km/s. Ce contrôle aux bornes ne valide ni le pas d’échantillonnage ni la précision de l’interpolation sur les sept années.

La [même requête pour Daphnis](https://ssd.jpl.nasa.gov/api/horizons.api?format=text&COMMAND=%27635%27&EPHEM_TYPE=%27VECTORS%27&CENTER=%27500%40699%27&START_TIME=%272025-01-01%27&STOP_TIME=%272032-01-01%27&STEP_SIZE=%271%27&VEC_TABLE=%272%27&OBJ_DATA=%27NO%27&CSV_FORMAT=%27YES%27) indique une fin de couverture le 17 janvier 2018. Attendre une solution couvrant 2025–2031 ou signaler explicitement une trajectoire approximative avant de proposer cette lune.

### Données et limites

Les [paramètres physiques du JPL](https://ssd.jpl.nasa.gov/sats/phys_par/), [Cartwright et al. pour les lunes d’Uranus](https://iopscience.iop.org/article/10.3847/PSJ/abfe12) et [la NASA pour Hippocampe](https://science.nasa.gov/neptune/moons/hippocamp/) donnent les rayons moyens. Les ellipsoïdes et les teintes sont approximatifs. Les reliefs et les surfaces sont simulés en mode immersif et les zones sans carte sont hachurées en mode scientifique. La rotation est supposée synchrone, sauf pour [Himalia](https://www.sciencedirect.com/science/article/pii/S0019103512001145) et [Phœbé](https://iopscience.iop.org/article/10.1086/423131), dont les périodes sont reprises mais dont l’orientation est approximative. La [division d’Encke](https://pds-rings.seti.org/saturn/saturn_tables.html) est ouverte au niveau de Pan.

### Chargement et précision

Les vues générales utilisent le Soleil et les huit planètes. Les cartes de repérage et les trajectoires des satellites sont chargées par système selon le champ visible à partir de six fois l’échelle initiale de la ceinture. Les astéroïdes nommés apparaissent dès 2,5 fois cette échelle. Une sélection directe rapproche d’abord la caméra. Au dézoom, les repères disparaissent, les systèmes hors champ cessent d’être calculés et les fichiers déjà décodés restent réutilisables. Les noms restent soumis aux contraintes d’espace et de séparation angulaire. Le nuage de points de la ceinture reste indépendant.

Pour régénérer les données à la racine du dépôt avec Python, NumPy et les dépendances Node installées, exécuter `python scripts/moons.py`, puis `node scripts/pack-orbits.mjs` et `node scripts/pack-atlas.mjs`. Le premier script interroge Horizons et conserve ses réponses numériques sous `.work/moons`. Les autres découpent les éléments et cartes historiques et ajoutent les nouveaux vecteurs. Les fichiers servis au navigateur sont déjà générés.

Les vecteurs sont échantillonnés toutes les 60 à 1 440 minutes selon la lune et exprimés dans un repère en rotation uniforme. Les coordonnées et leurs dérivées par pas sont quantifiées à 0,02 km. L’interpolation d’Hermite utilise dix nœuds. La conversion utilisée est TDB ≈ UTC + 69,184 s. Les positions des lunes d’origine conservent leur solveur képlérien. Les ellipses osculatrices des nouvelles lunes servent uniquement au tracé.

Sur les 368 vecteurs de contrôle intermédiaires (16 par nouvelle lune), l’écart maximal mesuré est de 0,188 km. Cette mesure sur échantillons ne garantit pas une précision uniforme. Lancer `npm test` pour le calcul, `npm run test:moons` pour les vues et le chargement, et `npm run test:asteroids` pour les repères jaunes.

Les [satellites des petits corps](https://ssd.jpl.nasa.gov/sb/sats.html) méritent un lot séparé. Parmi les astéroïdes déjà présents, [Électre a trois lunes](https://www.eso.org/public/images/potw2207a/) et [Cléopâtre en a deux](https://eso.org/public/news/eso2113/).
