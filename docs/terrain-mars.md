# Survol de Mars et de la Lune

Depuis le nuage d’Oort, zoomer vers le centre, viser Mars dès que son
disque ou son nom est identifiable et poursuivre à la molette ou avec
deux doigts. Sur le globe, viser la zone souhaitée. Le zoom descend
jusqu’à 200 km du terrain sur toute la planète, en vue perspective. Le zoom
libre garde une visée verticale. Le point sous le curseur est calculé dans
le repère de Mars avec son aplatissement et la hauteur du terrain disponible.
Glisser pour se déplacer. Le bouton **Orienter** ou la touche Maj pendant le
glissement permettent de changer de cap et d’inclinaison. **Orbite**, Échap
ou le dézoom permettent de remonter. **Éclairer** active l’éclairage
pédagogique des réglages, sans changer l’horloge.

Les réglages 3D permettent de rejoindre Olympus Mons, Valles Marineris ou
le site « Cratère · CTX ». On peut explorer Melas Chasma par zoom libre.

Sur la Lune, la molette et le pincement suivent également le point visé.
Sous environ 417 km, la vue accompagne la rotation lunaire. **Orienter**
permet d’incliner la caméra et **Orbite** de remonter. Les réglages 3D
donnent accès aux deux hémisphères et aux cratères Copernicus, Tycho
et Tsiolkovskiy. La position de la caméra et les repères utilisent le
maillage LOLA du globe, sans charger les modèles de relief martiens.

## Atlas de Mars et de la Lune

Le bouton **Atlas** en vue 3D active ou masque les noms de lieux.
Le choix est activé par défaut et mémorisé sur cet appareil. Le bouton
général **Noms** masque tous les repères sans modifier le choix propre à chaque astre.
Les régions apparaissent en italique. Un point indique le centre des autres
formations. Les noms suivent la rotation, l’orientation et le zoom.

Les catalogues contiennent 2 055 noms adoptés sur Mars et 9 087 sur la Lune.
Sur la Lune, 2 023 entrées sont chargées à l’ouverture de l’atlas. Le fichier
des 7 064 formations satellites est demandé sous 1 250 km. Leurs noms
apparaissent progressivement sous 850 km, après les formations principales.
La sélection sur l’écran dépend
de l’étendue apparente, de l’angle de vue et de la place disponible. Les
seuils de visibilité sont des choix d’affichage. Les repères utilisent les
centres officiels et ne délimitent pas les formations. Une vue rapprochée
peut ne contenir aucun centre nommé. L’occultation est calculée sur
l’ellipsoïde, sans tester les obstacles locaux entre caméra et repère.

Source du domaine public selon la [FAQ de l’USGS](https://planetarynames.wr.usgs.gov/Page/FAQ).
International Astronomical Union, Working Group for Planetary System Nomenclature,
[Gazetteer of Planetary Nomenclature](https://planetarynames.wr.usgs.gov/GIS_Downloads),
consulté le 17 décembre 2026. L’export KML fournit les longitudes positives
vers l’est et les latitudes planétocentriques. Le JSON local conserve le nom
officiel, le code de formation, ces coordonnées et le diamètre en kilomètres
(0 si absent), ainsi que la date et l’empreinte SHA-256 de l’archive.

Pour actualiser les données, télécharger le [KMZ de Mars](https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/MARS_nomenclature_center_pts.kmz)
ou le [KMZ de la Lune](https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/MOON_nomenclature_center_pts.kmz)
puis exécuter `python scripts/surface-atlas.py chemin-vers-le-fichier.kmz`.
Le résultat est enregistré sous `public/terrain/`. Vérifier le rendu avec
`npm run test:mars-atlas` et `npm run test:moon-atlas`.

## Photographies HD et relief progressif

Le serveur de développement (`npm run dev`, Node 24) active les deux mosaïques
mondiales. Le navigateur interroge uniquement son origine. Les éphémérides,
l’échelle des distances et le plancher de 200 km restent indépendants du
chargement. **Photographies HD** agit sur la luminosité de la surface. Les
modèles de terrain restent actifs lorsque cette case est décochée.

| Altitude | Photos de Mars et de la Lune | Relief de Mars |
| --- | --- | --- |
| Au-dessus de 2 000 km | Globe seul | MOLA orbital |
| 2 000 à 850 km | Aperçu progressif, environ 380 m par pixel à l’équateur | Préchargement HRSC/MOLA sous 1 500 km sur toute la planète |
| 850 à 407 km | Anticipation des détails puis fondu sous 800 km | Les pentes et les ombres régionales atteignent leur plein effet à 650 km |
| 407 à 200 km | Détail complet à 350 km, environ 96 m par pixel à l’équateur | Maillage local MOLA, HRSC/MOLA mondial et stéréo CTX/HiRISE à Melas sous 390 km |

Les rayons de la caméra déterminent les tuiles demandées, avec une petite
marge autour de la vue. La carte et l’aperçu restent visibles pendant la
réception des tuiles. Si la trajectoire du zoom descend sous 2 000 km,
l’aperçu central peut partir dès 3 200 km et le détail dès 1 250 km.
Après 75 ms de stabilité du centre, les autres photos centrales suivent.
La périphérie attend le ralentissement du zoom. Au plus cinq pages
sont en transit ou décodées en attente (trois en économie).
Une seule page rejoint la texture par image. Les quatre pages centrales
(trois en économie) partagent un fondu de 200 ms. L’attente d’une voisine
est limitée à 650 ms après la première page prête. Les erreurs ne bloquent
pas ce groupe. Les aperçus et la périphérie ont leurs propres délais.
La même texture GPU monochrome sert au globe et au maillage local. Elle
contient au plus 13 pages de 1 176² pixels ou 9 de 588² en économie.
Un cache de photos compressées de 14 Mo (4 Mo en économie) évite un nouvel
accès après un dézoom qui aurait évincé les textures GPU. En quittant la
zone photo, les requêtes cessent immédiatement. La mosaïque peut rester
disponible huit secondes (3,5 en économie) si le modèle reste en mémoire.
Le nombre de colonnes diminue aux hautes latitudes, où la source est
davantage sous-échantillonnée. Le détail s’atténue au pôle. Les zones
sans photo conservent le fond orbital.

### Raccords entre prises de vue CTX

Sur la mosaïque mondiale, le serveur utilise les index MESA comme estimation
des limites de prise de vue. Les index identifient l’image dominante du modèle
MESA, avec une précision limitée aux résolutions utilisées. Ils ne donnent pas
accès aux deux photos originales dans les recouvrements.

Le calcul sépare les variations de luminosité à cinq échelles en HD et
à trois échelles en aperçu, en limitant
les moyennes à chaque prise de vue. Il ajuste le contraste local, puis
interpole ce contraste sur quelques pixels au voisinage des raccords. Le
traitement conserve les lacunes, la couleur de la carte et les hauteurs.
Les aperçus atténuent davantage les grandes variations de luminosité
pour éviter de réintroduire des bandes pendant l’arrivée des photos fines.
Il peut adoucir un détail très proche du raccord. Des écarts de netteté,
des ombres et certains décalages entre images restent possibles.

Deux workers Node traitent les tuiles en parallèle, avec 72 pixels de marge
au-delà des bords partagés. Si les index manquent, le serveur utilise les
index disponibles ou le filtre directionnel de secours. La réponse reste
alors temporaire, hors du cache disque et du cache HTTP persistant.
Le jeu local de Valles Marineris et la couche lunaire suivent leurs
traitements d’origine.

### Sources mondiales et transformations

- **Mars**. Mitchell, W. H., Stucky de Quay, G., Goudge, T. A., Li, E.,
  Quayum, R., Freeman, W. T., & Perron, J. T. (2026). *MESA: Mars Elevation
  from Shading and Altimetry*, manuscrit en préparation, MIT, Perron Group
  et Gaia Lab. Data were accessed at [registry.opendata.aws/mesa-mars-dem](https://registry.opendata.aws/mesa-mars-dem/)
  le 16 décembre 2026. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Le traitement utilise la [mosaïque d’images CTX](https://planetarydems.s3.us-west-2.amazonaws.com/mars/mesa/v1/ctx_image/mesa_ctx_image_6m_v1.tif)
  (NASA/JPL/MSSS) et les [index de provenance](https://planetarydems.s3.us-west-2.amazonaws.com/mars/mesa/v1/docs/DATA_DESCRIPTION.md)
  `*_image_index.tif` de MESA v1. Les hauteurs prédites par MESA sont exclues.
  Les prises de vue ont des étirements radiométriques indépendants.
- **Lune**. [LROC WAC global 303 ppd v3](https://doi.org/10.5066/P13URHTW),
  NASA/GSFC/Arizona State University, distribution USGS, [métadonnées STAC](https://astrogeo-ard.s3.us-west-2.amazonaws.com/moon/basemaps/lroc_wac_mosaic/lroc_wac_mosaic_global_303ppd_v3/lroc_wac_mosaic_global_303ppd_v3.json),
  [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/), consulté le 16 décembre 2026.
  Le méridien central du GeoTIFF est 180° E. Le relief reste celui de LOLA.
  À la jonction de deux éclairages à 180°, la contribution du contraste WAC
  diminue sur environ 4 km de chaque côté à l’équateur. Cette mosaïque est
  un produit de visualisation, les ombres photographiées peuvent différer
  de celles de la simulation.
- Pour chaque mosaïque, le serveur lit les blocs nécessaires des pyramides
  GeoTIFF épinglées, rééchantillonne la luminance, retire la moyenne locale
  pondérée par la validité, atténue les raccords et encode le contraste en
  WebP. Les ombres de prise de vue peuvent rester visibles.

### Relief mondial HRSC/MOLA

Fergason, R. L., Hare, T. M., & Laura, J. (2018).
[HRSC and MOLA Blended Digital Elevation Model at 200m v2](https://astrogeology.usgs.gov/search/map/mars_mgs_mola_mex_hrsc_blended_dem_global_200m),
Astrogeology PDS Annex, USGS. Mars Express HRSC, ESA/DLR/FU Berlin,
et MGS MOLA, NASA/GSFC (CC0). Les fenêtres générées et les quatre extraits intégrés
de `public/terrain/hrsc` sont diffusés sous
[CC BY-SA 3.0 IGO](https://creativecommons.org/licenses/by-sa/3.0/igo/).
Conserver ces mentions et cette licence pour les adaptations des grilles.
Le pas de grille du produit fusionné ne garantit pas une mesure HRSC en
chaque point.

Le serveur lit la [copie GeoTIFF tuilée de Biscut4Biscuit](https://huggingface.co/datasets/Biscut4Biscuit/mola-hrsc-baseline-cog/tree/8ca463eca749c4e07deff19e17b2d1a181cf5de7).
Les balises indiquent des entiers signés de 16 bits, compressés en Zstandard
avec prédiction horizontale. Les 4 194 304 hauteurs communes aux quatre
références USGS ont été vérifiées à l’identique. Le serveur lit seulement
les blocs de 512² pixels nécessaires à la fenêtre de 1 536² échantillons
sous la caméra. Le pas en longitude augmente vers les pôles pour compenser
la convergence des méridiens. Les deux calottes couvrent toutes les longitudes,
avec réflexion sur le méridien opposé au franchissement du pôle. Les fenêtres
voisines se recouvrent, avec maintien du relief précédent pendant la lecture.
Le terrain MOLA de base reste disponible si la source manque.

`node --use-system-ca scripts/hrsc.mjs` extrait quatre carrés
de 1 024² échantillons, vérifiés par SHA-256, autour d’Olympus Mons,
Valles Marineris, du cratère CTX et de Melas Chasma. Cette préparation
nécessite environ 656 Mo de lectures, hors navigation.

À Melas, `python scripts/melas-orbit.py` produit `melas-orbit.bin` avec les
deux DTM stéréo CC0 décrits plus bas. Sur un carré de 32,768 km, les
échantillons CTX de 20 m et ceux de la bande HiRISE de 1,01 m sont
moyennés sur des cellules de 64 m. Les 18 398 cellules couvertes par
HiRISE sont fondues vers CTX aux bords. Les lacunes reviennent au modèle
régional ou à MOLA. Le pas de 64 m sert aux normales et aux ombres.
Le maillage géométrique est plus espacé. La caméra lit la même grille.

### Cache et exécution

Le serveur fonctionne à la demande. Pour un premier survol rapide même
sans connexion, lancer `npm run cache:terrain` (Node 24) une fois. Le cache
dans `.work/cog` ou `ORBITES_COG` contient le relief mondial HRSC/MOLA à
200 m (2,34 Go), l’aperçu mondial CTX à 384 m (956 Mo) et les aperçus des
648 index MESA (313 Mo, `npm run cache:frames` seul). On peut aussi
préparer une seule couche avec `node --use-system-ca scripts/cog.mjs hrsc`
ou `node --use-system-ca scripts/cog.mjs ctx`. Une interruption se reprend
en relançant la commande. Les photos fines continuent à être calculées à
la demande. Vérifier le relief hors ligne avec `npm run test:relief -- --full`.

La dernière étape de `cache:terrain`, également disponible séparément via
`npm run cache:previews`, prépare les 834 aperçus CTX dans les deux résolutions
(384 Mo au total). Elle lit les sources locales et reprend les pages manquantes.
Seuls les aperçus utiles à la vue courante sont envoyés au navigateur.
Le serveur local stocke les aperçus de Mars dans `.work/photos/v4/`,
les photos fines dans `.work/photos/v3/` et les photos lunaires dans
`.work/photos/v2/`, hors Git, ou sous `ORBITES_PHOTOS`.
Un cache HTTP persistant permet les revisites.
Le serveur regroupe les blocs contigus dans une même lecture et borne les caches de blocs décodés par niveau. Le cache disque
croît avec les visites et peut être vidé serveur arrêté. Définir
`ORBITES_OFFLINE=1` pour lire seulement les pages locales. Pour préparer
une sélection, utiliser par exemple
`node --use-system-ca scripts/photos.mjs 499/0/6-9 499/1/24-38`.
Le premier accès peut prendre plusieurs secondes. La distribution statique
garde les images intégrées de Valles, MOLA, les quatre extraits HRSC et Melas. Les photos
mondiales et le relief HRSC dynamique y restent désactivés tant qu’un service équivalent ne fournit
pas les routes de `scripts/server.mjs` sur la même origine.

### Cache des photos lunaires

`npm run cache:moon` copie 382 Mo de la pyramide WAC dans le répertoire
de travail puis génère 218 aperçus dans chaque résolution (132 Mo au total).
`npm run cache:moon-sites` prépare les deux résolutions HD autour des
cinq repères lunaires, soit 120 emplacements distincts. Ces deux commandes
reprennent les fichiers absents. Ailleurs la HD est calculée lors de la
première visite avec accès réseau. Une lacune conserve la carte orbitale
et le relief LOLA. Les fichiers sources restent hors du paquet public.
Pour vérifier les visites locales après préparation, utiliser
`npm run test:moon-atlas -- --warm`.

### Publication Netlify avec terrain

La commande `npm run package:terrain` construit un dossier temporaire autonome
sans publier. Pour une prévisualisation, ajouter `-- --preview` pour activer
`noindex`. Depuis le dossier indiqué, utiliser la CLI Netlify avec
`--no-build --dir public --functions netlify/functions` sur le projet Orbites.
Le paquet contient les bibliothèques Linux, les tuiles WebP déjà préparées et
cinq fenêtres de relief si disponibles localement. Il exclut les données brutes.
Garder l’exclusion `!public/**` dans les fichiers de la fonction pour éviter
d’y inclure les textures statiques une seconde fois.

Les fichiers précalculés ont priorité. Pour une photo manquante, la fonction
produit uniquement la résolution demandée sur la même origine. Le CDN conserve
les résultats complets pendant 30 jours et le navigateur pendant 7 jours.
Une requête manquante ou incomplète reste hors cache. En cas de changement
de traitement, versionner les chemins de tuiles. Un déploiement du seul
répertoire `public` du dépôt désactive les couches dynamiques.

Pour comparer les anciens et nouveaux raccords sur trois sites, conserver
les tuiles martiennes v2 et lancer `node tests/seams.mjs` avec les caches
v3 et v4 préparés, ou `node --use-system-ca tests/seams.mjs --live` pour
les compléter. Les captures dans `test-results/seams/` présentent v2 à
gauche et le rendu actuel à droite.

`npm run test:textures` compare le chargement progressif des cartes de
Mars et Saturne à un transfert en une fois. Le test lit sur le GPU une
bande verticale à chaque niveau de détail, à travers toutes les tranches.

`npm run test:photos` reste local. `node --use-system-ca tests/photos.mjs --live`
teste les lectures publiques. `npm run test:photos -- --warm` vérifie les
visites suivantes sans réseau externe.

## Valles Marineris et cratères voisins

Dans les réglages 3D de Mars, choisir **Cratère · CTX**. La caméra rejoint
17,63° S et 63,60° O à 200 km du sol. Le bouton **Éclairer** est disponible
de nuit. Cocher ou décocher **Photographies HD** pour comparer
les deux rendus au même instant. La couverture régionale prioritaire s’étend de
73° O à 61° O et de 19,9° S à 7,9° S. La grille stéréo locale de Melas
se situe en dehors de ce rectangle.

### Sources et conditions de réutilisation

- **NASA/JPL/MSSS/The Murray Lab**. [Mosaïque globale CTX V01](https://murray-lab.caltech.edu/CTX/)
  de Mars Reconnaissance Orbiter, [Dickson et coll.](https://doi.org/10.1029/2024EA003555).
  Murray Lab/Caltech autorise l’utilisation gratuite de V01 à toutes fins
  et demande le crédit ci-dessus. L’extrait utilise les images PNG de la
  pyramide [KML martienne V01](https://murray-lab.caltech.edu/CTX/V01/kml/MurrayLab_GlobalCTXMosaic_V01.kml),
  niveau 10 du secteur E-080_E-064_N-24_N-12. La mosaïque originale est à
  5 m par pixel. Les images du niveau choisi ont un pas d’environ 78 m
  autour du cratère.
- **NASA/USGS Controlled THEMIS Mosaics**, consulté le 16 décembre 2026,
  [registre des données](https://registry.opendata.aws/nasa-usgs-themis-mosaics/),
  [DOI](https://doi.org/10.5066/P96FA04Z), [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
  Mosaïque infrarouge diurne de Mars Odyssey, quadrangle MC-18 Coprates,
  100 m par pixel. Elle fournit du contraste dans les lacunes CTX et autour
  de leurs bords. Sur la grille de sortie, 524 605 des 47 775 744 pixels
  n’ont pas une couverture CTX complète. Tous ont une mesure THEMIS.
- La couleur reste celle de [Solar System Scope](https://www.solarsystemscope.com/textures/),
  sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Les WebP
  régionaux contiennent seulement les détails de luminosité CTX et THEMIS.

### Traitement et limites

Le calcul reprojette le quadrillage Mercator des tuiles KML sur la grille
équirectangulaire du globe, à 576 pixels par degré (environ 103 m en
latitude) ou 288 en économie. La moyenne locale pondérée par les mesures
valides permet d’extraire le contraste à petite échelle. Le shader applique
le même multiplicateur aux trois canaux linéaires avant l’éclairage. Le
relief MOLA reste indépendant. Les ombres des images originales peuvent
persister et le contraste thermique dépend aussi des matériaux. Ce rendu
composite ne représente ni une photographie en couleurs naturelles ni
une mesure photométrique. Les positions des petits détails peuvent différer
entre les jeux de données.

Le relief et le globe partagent un aperçu régional, visible progressivement
entre 2 000 et 800 km. Les tuiles de 2° sont anticipées sous 850 km et
apparaissent entre 800 et 350 km avec une marge de raccord de 12 pixels
(6 en économie). Les 36 tuiles et l’aperçu occupent 17,4 Mo sur disque
et leur variante économique 4,2 Mo. Le cache GPU monochrome conserve
l’aperçu et au plus 12 tuiles (8 en économie), avec trois téléchargements
simultanés au maximum (deux en économie). Un échec conserve l’aperçu ou
la carte orbitale. Changer d’astre ou sortir du zoom photo libère la texture.

### Reproduction

1. Installer les dépendances du projet, Python 3.11 ou ultérieur et Rasterio.
   Placer [mc18_coprates_dir.tif](https://astrogeo-ard.s3.us-west-2.amazonaws.com/mars/mo/themis/controlled_mosaics/mc18_coprates_dir/mc18_coprates_dir.tif)
   dans `.work/raw/`.
2. Exécuter `node scripts/ctx.mjs --download`. Le téléchargement des 1 296 PNG
   est séquentiel. Les relances locales utilisent `node scripts/ctx.mjs` sans
   accès réseau. Les deux sources sont contrôlées par SHA-256 avant la
   génération de `public/terrain/ctx/`. Le navigateur ne contacte aucun
   service cartographique.
3. Exécuter `npm run test:ctx` avec Chromium. Comparaisons dans
   `test-results/ctx/` à 04 h UTC le 16 décembre 2026, à l’arrêt. Les tests
   mesurent le contraste local, la variation de luminosité et les requêtes,
   vérifient le cache et simulent une tuile corrompue.

## Terrain mondial

Le modèle global vient des [MEGDR de Mars Global Surveyor, MOLA](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html),
NASA Goddard Space Flight Center, archivés au Planetary Data System,
Geosciences Node. Les données scientifiques de mission relèvent du
[domaine public selon la politique NASA](https://pds.nasa.gov/home/proposers/Mission-Proposers-Archive-Guide-v5_clean_20190424.pdf#page=11).
La carte en couleur conserve sa propre licence Solar System Scope CC BY 4.0.

Le pas de 64 échantillons par degré correspond à environ 930 m en latitude
et à l’équateur. La distance entre points en longitude décroît vers les
pôles. Le maillage courbe est plus dense sous la caméra que vers l’horizon.
Les 576 tuiles de 10° et deux calottes polaires couvrent la planète.
Un aperçu à 4 échantillons par degré prend le relais au loin ou en cas
de téléchargement manquant. Ces 579 fichiers occupent environ 203 Mo au
total, avec un cache de proximité et chargement à la demande.

Les deux modes utilisent la même carte colorée et le même éclairage
de l’orbite au terrain MOLA. La carte est illustrative et sa résolution
est indépendante du relief. À ces altitudes, aucun grain simulé ni
aucune tuile de basse altitude ne sont chargés. La hauteur affichée mesure la
distance au terrain de référence sous la caméra.

Pour reconstruire la couverture mondiale, placer les quatre fichiers
`megt90n000gb.img`, `megt90n180gb.img`, `megt00n000gb.img` et
`megt00n180gb.img` du [répertoire MEG064](https://pds-geosciences.wustl.edu/mgs/urn-nasa-pds-mgs_mola_topography_derived/meg064/)
dans `.work/raw`. Exécuter `python scripts/mars.py` puis
`python scripts/martian_detail.py` avec NumPy et SciPy. Les empreintes
SHA-256 sont vérifiées avant découpage. Les différences spatiales sont
compressées sans perte après rééchantillonnage des calottes et de l’aperçu.
Les tests `npm run test:continuous` et `npm run test:continuous -- --motion`
parcourent le trajet depuis le nuage d’Oort dans les deux sens.
Le premier vise aussi un cratère au sud de Valles Marineris, hors du centre
de l’écran, et compare la couleur moyenne de 11 × 11 pixels sous le curseur
de 424 km à 200 km. Les captures sont dans `test-results/descent/`.

## Melas Chasma · origine et droits

Les fichiers source des hauteurs servent aussi au survol à 200 km.
La pyramide expérimentale de basse altitude reste hors du parcours.

L’USGS indique `CC0-1.0` pour les deux collections STAC ci-dessous,
consultées le 16 décembre 2026. Voir la [déclaration CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Les quatre GeoTIFF utilisés pour le relief local proviennent des deux
enregistrements suivants.

| Instrument et crédit | Enregistrement et ressources STAC |
| --- | --- |
| MRO [CTX](https://stac.astrogeology.usgs.gov/api/collections/mro_ctx_controlled_usgs_dtms), NASA / MSSS / USGS. [Laura et coll., 2023](https://doi.org/10.5066/P9JKVWR3) | [D18_034092_1713_XN_08S076W__D19_034514_1712_XN_08S076W](https://stac.astrogeology.usgs.gov/api/collections/mro_ctx_controlled_usgs_dtms/items/D18_034092_1713_XN_08S076W__D19_034514_1712_XN_08S076W), `dtm` et `orthoimage`, environ 20 m |
| MRO [HiRISE](https://stac.astrogeology.usgs.gov/api/collections/mro_hirise_socet_dtms), NASA/JPL-Caltech/UArizona, distribution USGS. [Fiche du couple stéréo](https://www.uahirise.org/dtm/dtm.php?ID=PSP_007377_1700) | [DTEEC_007377_1700_008379_1700_U01](https://stac.astrogeology.usgs.gov/api/collections/mro_hirise_socet_dtms/items/DTEEC_007377_1700_008379_1700_U01), `dtm` et `ortho_0` (PSP_007377_1700_RED_C_01_ORTHO), environ 1,01 m |

Les tuiles dans `public/terrain/melas` dérivent exclusivement de ces
quatre fichiers. La déclaration CC0 concerne ces sources. Le globe reste
soumis aux conditions propres à ses cartes, dont la carte Solar System
Scope sous CC BY 4.0, créditée dans le guide. Le rendu composite utilise
cette carte comme fond et comme source de couleur en mode immersif.
Aucune autre imagerie n’est intégrée aux tuiles.

## Reproduction

1. Dans les deux enregistrements STAC, suivre les liens `assets` indiqués.
   Placer les quatre fichiers avec leur nom d’origine dans `.work/raw/`.
2. Avec Python 3.11 ou ultérieur, installer NumPy, SciPy et Rasterio.
   Exécuter `python scripts/melas.py` depuis la racine. Le script contrôle
   les empreintes SHA-256 avant la génération. Une modification de source
   nécessite de revérifier sa licence, son emprise et sa projection.
3. Exécuter `npm run build`, `npm test` et `npm run test:terrain` avec Chromium
   disponible dans Playwright. Les captures sont dans `test-results/melas/`.

## Interprétation et limites

- Le centre projeté est (−4 515 300, −591 400) m dans la projection
  équirectangulaire martienne des produits USGS, de rayon 3 396 190 m.
  Chaque couche conserve sa propre transformation affine. Les tuiles
  couvrent un carré projeté de 32,768 km. La bande HiRISE est exploitée
  dans les 8,192 km centraux selon sa couverture. Le pas le plus fin est
  réservé aux 4,096 km centraux. Les deux sources sont fondues aux bords.
- Le pas affiché est le meilleur échantillonnage de la pyramide active.
  Il atteint 1 m sur ordinateur et 2 m en qualité économique. Le maillage
  échantillonne les altitudes tous les 4 m ou 16 m au niveau le plus fin
  respectif. Le shader utilise les échantillons intermédiaires pour les
  normales et la luminance. Ces nombres ne mesurent pas la précision
  verticale ni le pouvoir de résolution optique des instruments.
- Le relief utilise les hauteurs des modèles numériques sans exagération.
  Les lacunes CTX sont interpolées localement, avec prolongement des valeurs
  les plus proches en limite de couverture. Des hachures les identifient en
  mode scientifique. Les raccords au globe et l’approximation locale de sa
  courbure limitent les usages métrologiques. L’échelle de distance suppose
  un sol tangent et disparaît à visée rasante.
- Les orthophotos sont monochromes. La normalisation locale atténue les
  ombres acquises sans les éliminer entièrement. La lumière dépend de la
  position solaire simulée. En mode immersif, leur luminance module la
  couleur de la carte orbitale. Le mode scientifique les garde en gris.
  Les ombres portées de montagne à montagne ne sont pas calculées.
- 485 tuiles locales, environ 34 Mo au total. Chaque bloc gzip contient
  259 × 259 échantillons RGBA avec différences horizontales, une bordure
  commune et un halo. RG encode l’altitude en quarts de mètre avec un biais
  de 8 192 m, B la luminance et A la validité des mesures.
  Le parent reste visible jusqu’à disponibilité des quatre enfants. Les
  téléchargements sont limités à cinq en parallèle (trois en économie).
  La sortie du survol annule les requêtes et libère maillages et textures.
