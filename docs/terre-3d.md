# Terre 3D · phase 1

Ce document décrit la première étape. Depuis la [généralisation aux 31 astres](systeme-3d.md), les modules de vue et de rendu se trouvent dans `public/system/`. La Terre bénéficie aussi du calcul des éclipses et de la représentation des astres voisins.

## Du calcul à l’image

La simulation reste héliocentrique en kilomètres. Le solveur JPL alimente la carte et la scène avec le même instant UTC. La scène Three.js est importée à la première demande de gros plan terrestre. La carte et ses 31 astres restent accessibles sans WebGL 2.

| Module dans `public/` | Rôle |
| --- | --- |
| `astronomy.js`, `clock.js` | Catalogue, décompression, positions J2000, horloge et limites temporelles |
| `carte.js`, `camera.js` | Atlas Canvas 2D, commandes, suivi du corps sélectionné et interpolation des vues |
| `earth/view.js` | Ouverture de la scène, réglages et retour à la carte en cas d’erreur |
| `earth/camera.js` | Orbite sans butée aux pôles, inertie, zoom, approche de l’horizon |
| `earth/engine.js`, `earth/sky.js` | Contexte WebGL 2, projections, budget de rendu, ciel illustratif |
| `earth/resources.js` | Chargement local, choix de résolution, remplacement et libération des textures |
| `earth/orientation.js`, `earth/body.js`, `earth/shaders.js` | Rotation physique, relief, éclairage, nuages et atmosphère |

La scène est recentrée sur la Terre. Une unité vaut un rayon équatorial, soit 6 378,137 km. La caméra et la géométrie restent ainsi indépendantes de la magnitude des coordonnées héliocentriques. Le vecteur lumineux est l’opposé normalisé de la position de la Terre. La rotation de la caméra ne modifie jamais celle de la surface.

Le modèle emploie l’ellipsoïde [WGS 84](https://earth-info.nga.mil/?action=wgs84&dir=wgs84) et une approximation du [temps sidéral moyen de Greenwich](https://aa.usno.navy.mil/faq/GAST). Le pôle moyen est fixe en J2000, avec une obliquité de 23,43928°. UTC tient lieu de UT1. La précession, la nutation et le mouvement polaire fin ne sont pas modélisés. Les éphémérides couvrent 2025 à 2031.

La perspective a un champ vertical de 40°. Le rayon apparent assure la continuité avec la carte. La caméra s’incline vers l’horizon à courte distance. La limite commune de 200 km se mesure par rapport au rayon équatorial terrestre. Pour les corps allongés, le moteur utilise le rayon de l’enveloppe extérieure. L’altitude et la barre d’échelle horizontale au centre sont approximatives, notamment aux pôles et en présence de relief. Les repères agrandis n’altèrent pas la géométrie de la Terre en gros plan.

## Cartes locales

Les cinq cartes d’origine en 8K sont de [Solar System Scope](https://www.solarsystemscope.com/textures/), sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Les couleurs et les saisons sont illustratives. Les ressources livrées dans `public/assets/earth/` ont été rééchantillonnées, regroupées et compressées en WebP. L’éclairage et la colorimétrie sont adaptés dans les shaders.

| Source à placer dans `.work/` sous le nom indiqué | Utilisation |
| --- | --- |
| [daymap.jpg](https://www.solarsystemscope.com/textures/download/8k_earth_daymap.jpg) | Surface sRGB en 2K, 4K ou 8K |
| [nightmap.jpg](https://www.solarsystemscope.com/textures/download/8k_earth_nightmap.jpg) | Émission nocturne sRGB en 2K ou 4K |
| [clouds.jpg](https://www.solarsystemscope.com/textures/download/8k_earth_clouds.jpg) | Densité des nuages et ombres en 2K ou 4K |
| [normal_map.tif](https://www.solarsystemscope.com/textures/download/8k_earth_normal_map.tif) | Composantes X et Y des normales dans les canaux rouge et vert de `terrain` |
| [specular_map.tif](https://www.solarsystemscope.com/textures/download/8k_earth_specular_map.tif) | Masque de réflexion de l’eau dans le canal bleu |
| [topography.tif](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/topography/gebco_08_rev_elev_5400x2700.tif) | Altitude terrestre comprimée dans le canal alpha de `terrain` |

La dernière carte est issue de [Blue Marble Next Generation, NASA Earth Observatory](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/topography-bathymetry-maps/), topographie GEBCO au format GeoTIFF 5 400 × 2 700. La plage documentée de 0 à 6 400 m sert au déplacement du maillage, sans exagération verticale. Les sommets et les petits reliefs sont lissés. Après avoir déposé les six fichiers, exécuter `node scripts/earth-maps.mjs` pour reproduire les ressources. Cette étape facultative n’intervient pas dans le build.

Les nuages sont à environ 10 km. Le déplacement zonal varie selon la latitude et le temps simulé. La couche et les ombres partagent la même carte déformée. Aucune météo réelle n’est chargée. Les diffusions de Rayleigh et de Mie sont approximées. Le rendu utilise un éclairage linéaire et une courbe ACES Filmic vers sRGB. Les lumières de nuit et les reflets ne constituent pas une mesure de radiance.

## Coût et limites

- Le premier affichage de la carte ne demande ni Three.js ni les textures HD. La Terre charge d’abord les quatre ressources 2K. Le niveau automatique privilégie la 2K en tactile et monte en 4K sur ordinateur. La surface 8K est réservée à la qualité haute, sur appareil compatible, au-delà de 1 570 pixels de diamètre projeté.
- Le maillage varie de 96 à 512 segments en longitude. Les mipmaps et le filtrage anisotrope sont activés. Les textures WebP sont décompressées sur GPU. La compression KTX2 n’est pas intégrée à cette phase.
- Les ressources GPU sont libérées cinq secondes après avoir quitté le gros plan. Le rendu continu est réservé aux mouvements et au temps accéléré. En direct, l’image immobile est actualisée à la seconde. La pause et l’onglet masqué arrêtent le rendu hors interaction.
- La carte 8K offre environ 4,9 km par pixel à l’équateur. Les vues les plus basses sont floues. Le terrain n’est pas une imagerie locale de navigation.
- La scène rapprochée contient uniquement la Terre et un ciel illustratif. Les interactions avec la Lune, notamment les éclipses, ne sont pas simulées en 3D à cette étape.

## Vérifications locales du 14 décembre 2026

Le solveur de la branche et celui du commit initial `8889b9e` ont produit les mêmes positions absolues, relatives et éléments d’orbite pour les 31 corps à 101 instants répartis entre les deux bornes. Cette comparaison vérifie la conservation du moteur existant, sans nouvelle interrogation de Horizons.

Les quatre tests Node contrôlent les données, l’heure, l’orientation aux équinoxes et solstices et les limites de caméra. Le parcours Playwright utilise Chromium avec la politique de sécurité de Netlify sur un serveur local. La date de départ des captures est fixée au 20 mars 2026 à 13 h UTC pour permettre leur comparaison.

Le test compte les trames distinctes dans lesquelles WebGL soumet des dessins indexés, après 700 ms de stabilisation, sur 3,5 s à 1 h/s. Le résultat ne mesure ni les images présentées par un écran physique ni le coût du chargement initial.

| Profil sur NVIDIA GeForce RTX 3080, ANGLE D3D11 | Tampon WebGL | Trames | Moyenne | 95e centile des intervalles |
| --- | --- | --- | --- | --- |
| Ordinateur | 1 366 × 706 | 506 | 144 i/s | 7 ms |
| Émulation tactile Chromium | 390 × 664 | 506 | 144 i/s | 7 ms |

Aucune erreur console ou WebGL sur ce parcours. Les captures couvrent le jour, le crépuscule, la nuit, les pôles, l’océan, l’approche de l’horizon, le mode pédagogique, la vue de dessus, la carte, le pincement et les formats portrait et paysage. Le test vérifie également la pause, le plein écran, la restauration après perte de contexte et le repli sans WebGL 2. La cible de 30 i/s sur Android de milieu de gamme reste à vérifier sur appareil physique.
