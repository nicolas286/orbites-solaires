# Les 80 astres d’Orbites en WebGL 2

Ce document couvre les 31 corps initiaux. Les [23 lunes supplémentaires](lunes.md), les [20 corps de la ceinture principale](asteroides.md) et les [six objets transneptuniens](kuiper.md) utilisent le même moteur. Le survol des anneaux de Saturne, d’Uranus et de Neptune et la traversée de la ceinture partagent le rendu des fragments instanciés.

Choisir un astre dans le menu. Si la vue s’ouvre sur le système de ses satellites, toucher de nouveau le disque central. Glisser pour passer au-delà des pôles. Les réglages du gros plan proposent des sites et des effets propres à l’astre. Suspendre le temps pour étudier une ombre, puis activer l’éclairage pédagogique pour retrouver le terrain dans la nuit.

## Catalogue

Les largeurs indiquent les fichiers locaux, 2K, 4K et 8K correspondant à 2 048, 4 096 et 8 192 pixels. Chaque niveau intermédiaire de 2K à la largeur maximale est disponible, sauf indication contraire. Les cartes sphériques sont équirectangulaires au format 2:1. La largeur d’une mosaïque ne garantit aucune résolution au sol uniforme. Le [manifeste](../scripts/catalogue-sources.json) donne le fichier ou la requête WMS exacte de chaque produit hors Terre. Les numéros suivent les identifiants du catalogue JPL.

| Objet | Source de la carte locale et largeur maximale | Relief, couverture et interprétation |
| --- | --- | --- |
| 301 Lune | NASA SVS, LROC WAC 8K | LOLA 4K, normales dérivées et déplacement. Les hautes latitudes incorporent l’albédo laser. |
| 699 Saturne | Solar System Scope 4K, anneaux 4 096 × 4 | Bandes, advection et modulation hexagonale au nord. Division de Cassini renforcée. Particules locales agrandies. |
| 599 Jupiter | Solar System Scope 4K | Deux couches, jets zonaux et tourbillons. La position de la Grande Tache rouge est celle de cette carte. |
| 499 Mars | Solar System Scope 8K, CTX à la demande et détails régionaux CTX / THEMIS | MOLA 4K en orbite, [terrain MOLA 64 px/°, HRSC/MOLA mondial sur serveur local et stéréo CTX / HiRISE à Melas](terrain-mars.md) au zoom. Calottes de la carte, brume et poussières optionnelles simulées. |
| 10 Soleil | Solar System Scope 4K | Convection, taches, filaments, arcs et couronne synthétiques, sans activité mesurée en direct. |
| 199 Mercure | USGS MESSENGER 4K | DEM MDIS 4K, masque des vides, teinte chaude en immersion. Rotation moyenne en résonance 3:2. |
| 299 Vénus | USGS Magellan 4K, voile Solar System Scope 4K | Radar avec masque, couleur interprétée. Deux couches nuageuses, superrotation d’environ quatre jours et rotation solide rétrograde. |
| 399 Terre | [Cartes et licences détaillées](terre-3d.md#cartes-locales), jusqu’à 8K | Blue Marble, réflexion de l’eau, relief, nuages, villes et diffusion. La météo est illustrative. |
| 799 Uranus | Solar System Scope 2K | Teinte vert pâle, bandes, rotation rétrograde, anneaux schématiques. |
| 899 Neptune | Solar System Scope 2K | Teinte bleue atténuée, vortex, nuages et anneaux schématiques. Couleurs accentuées optionnelles pour les deux géantes glacées. |
| 401 Phobos | USGS Viking 2K | Forme DSK Willner et al., échantillonnée en 512 × 256. |
| 402 Déimos | USGS Viking 2K | Forme DSK Thomas, échantillonnée en 256 × 128. |
| 501 Io | USGS Galileo SSI et Voyager 4K | Dépôts colorés, panaches volcaniques illustratifs. |
| 502 Europe | USGS Galileo et Voyager 4K | Masque, fissures supplémentaires et reflets de glace. |
| 503 Ganymède | USGS Galileo et Voyager 4K | Masque, terrains striés accentués par synthèse. |
| 504 Callisto | USGS Galileo et Voyager 4K | Masque, bassins et microrelief synthétique. |
| 601 Mimas | USGS Cassini 2K | Ellipsoïde, dépression Herschel paramétrique. |
| 602 Encelade | USGS Cassini 2K | Ellipsoïde, rayures polaires et jets de glace simulés. |
| 603 Téthys | USGS Cassini 2K | Rifts et fractures supplémentaires. |
| 604 Dioné | USGS Cassini et Voyager 2K | Réseaux clairs renforcés en immersion. |
| 605 Rhéa | USGS Cassini et Voyager 2K | Relief de cratères simulé. |
| 606 Titan | USGS Cassini HiSAR 2K et Cassini ISS 2K | Brume ambrée et voile supérieur bleuté. Radar incomplet, fond ISS et complément synthétique en immersion. Le contraste radar ne mesure pas directement la composition des mers. |
| 607 Hypérion | USGS, couche historique VOYAGER2 2K | Forme allongée, cavités et basculement illustratifs. Le nom de la couche ne garantit pas la couverture instrumentale. |
| 608 Japet | USGS Cassini et Voyager 2K | Dichotomie de la carte, crête équatoriale synthétique. |
| 705 Miranda | USGS et JPL, Voyager 2, 1 440 px | Masque, escarpements et fractures simulés. |
| 701 Ariel | USGS et JPL, Voyager 2, 1 440 px | Masque et fractures. |
| 702 Umbriel | USGS et JPL, Voyager 2, 1 440 px | Masque et bassins sombres. |
| 703 Titania | USGS et JPL, Voyager 2, 1 440 px | Masque et rifts. |
| 704 Obéron | USGS et JPL, Voyager 2, 1 440 px | Masque et cratères. |
| 801 Triton | USGS, Voyager 2, 2K | Masque, dépôts polaires accentués, geysers simulés, orbite rétrograde. |
| 802 Néréide | Aucune carte globale utilisée | Surface intégralement générée en immersion, entièrement hachurée en mode scientifique. Forme et orientation indicatives. |

## Sources et conditions de réutilisation

- Les cartes de [Solar System Scope](https://www.solarsystemscope.com/textures/) sont adaptées sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Conserver le crédit, le lien et l’indication des modifications. Redimensionnement, compression, ajustements de couleur et d’opacité, animations et éclairage dans les shaders. Les JPEG du Soleil, de Jupiter et de Saturne nommés « 8k » mesurent ici 4 096 pixels de large.
- [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/), NASA’s Scientific Visualization Studio, Ernie Wright (STC), Noah Petro (NASA/GSFC), Arizona State University et MIT. [MGS MOLA MEGDR](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html), NASA Planetary Data System. Voir les [conditions NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/) et les mentions propres à chaque produit.
- U.S. Geological Survey, Astrogeology Science Center, [cartes planétaires](https://astrowebmaps.wr.usgs.gov/webmapatlas/Layers/maps.html), [DEM MESSENGER](https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m) de K. Becker et al., NASA, ASU, Johns Hopkins APL et Carnegie Institution for Science. [Mosaïque de Triton](https://astrogeology.usgs.gov/search/map/triton_voyager_2_global_color_mosaic_600m), Paul Schenk, LPI. Les productions propres de l’USGS relèvent du domaine public aux États-Unis. Les [conditions USGS](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) réservent les droits des contributeurs tiers.
- Courtesy NASA/JPL-Caltech. [Lunes d’Uranus](https://maps.jpl.nasa.gov/tmaps/uranus.html), [conditions JPL](https://www.jpl.nasa.gov/jpl-image-use-policy/). Conserver les crédits spécifiques et les éventuelles restrictions des tiers. Aucun soutien des agences à Orbites n’est revendiqué.
- Modèles numériques de [Phobos, archive NAIF](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/dsk/satellites/) et [Déimos, archive ESA SPICE Mars Express](https://spiftp.esac.esa.int/data/SPICE/MARS-EXPRESS/kernels/dsk/). Conserver la provenance, les auteurs et les notices des noyaux DSK. Seuls les échantillons radiaux dérivés sont intégrés. Aucune licence CC uniforme n’est attribuée aux produits scientifiques.

## Préparation hors ligne

Les ressources prêtes à servir sont dans `public/assets/`. Le build statique copie uniquement Three.js et sa licence. Pour régénérer les produits hors Terre, télécharger chaque URL du manifeste sous la clé correspondante dans `.work/raw/`. Utiliser Python avec NumPy, SciPy, tifffile, spiceypy et ispc_texcomp, puis Node avec les dépendances du projet.

```sh
python scripts/relief.py
node scripts/maps.mjs
python scripts/etc.py
node scripts/neighbours.mjs
node scripts/icons.mjs
```

- Les rasters de 5 760 × 2 880 de la Lune et de Mars donnent des hauteurs sur 12 bits dans les canaux rouge et vert d’un WebP sans perte. LOLA utilise un pas de 0,5 m au-dessus de 1 727 400 m, ramené au rayon de 1 737,4 km. MOLA est lu en mètres signés, octet fort en tête. Les intervalles encodés sont de −11 à +12 km et de −9 à +22 km respectivement.
- Mercure part d’un DEM de 23 040 × 11 520, moyenné par blocs de 4 × 4, puis borné à ±6 km. Mars et Mercure sont recentrés sur le méridien zéro. Phobos et Déimos sont obtenus par intersections radiales du maillage SPICE. Les surplombs éventuels sont perdus.
- Les masques de Vénus, Titan et Triton utilisent la transparence WMS. Pour les autres cartes marquées « masque », les noirs quasi purs sont interprétés comme des lacunes. Ce test peut classer à tort des ombres. Le fondu se fait du côté couvert. Les retouches déjà présentes dans les mosaïques ne sont pas détectables de façon systématique.

## Architecture et fidélité physique

L’atlas Canvas conserve la vue d’ensemble, les distances linéaires, les noms et la navigation. La perspective WebGL s’active en gros plan. La scène est centrée sur la cible et exprimée en rayons équatoriaux. Les soustractions de positions en kilomètres sont effectuées en double précision avant le passage au GPU. Chaque image utilise le même instant que le solveur JPL. L’orientation de la caméra est indépendante de la rotation de la surface.

| Fichiers sous `public/` | Responsabilité |
| --- | --- |
| `astronomy.js`, `ephemerides.js`, `clock.js` | Éléments Horizons, interpolation, solveur, horloge UTC 2025–2031 |
| `carte.js`, `camera.js`, `earth/camera.js` | Carte, gestes, transitions, limite de survol, vue de dessus et cadrages locaux |
| `system/view.js`, `system/engine.js` | Interface contextuelle, repli 2D, projection, qualité et cycle de vie WebGL |
| `system/profiles.js`, `system/body.js`, `earth/` | Propriétés par identifiant, repères, couches de matériau et traitement terrestre |
| `system/resources.js`, `system/maps.js`, `earth/resources.js` | Modèles récents, compilation, cache partagé des textures et choix de qualité |
| `system/geometry.js`, `system/sphere-worker.js` | Maillages communs, niveaux de détail et préparation hors du fil principal |
| `system/noise.js`, `terrain.js`, `surface.js` | Synthèse géologique, déplacement, normales, ombrage et advection |
| `system/atmosphere.js` | Diffusion sur le disque, extinction et lumière au bord des atmosphères |
| `system/star.js`, `rings.js`, `jets.js` | Effets spécialisés |
| `system/eclipses.js`, `neighbours.js`, `targets.js` | Occlusion solaire, astres secondaires, projection des noms et sélection au rayon |

Pour ajouter un objet, renseigner ses éphémérides et son rayon dans le catalogue, créer son profil par identifiant, puis préparer ses ressources sous `public/assets/system/`. Le profil sélectionne une famille, une forme, des couches et un style géologique. Les mouvements gazeux repartent de la carte d’origine à chaque instant. Le bruit Simplex 3D, le mouvement brownien fractionnaire, les cellules de Voronoï et la déformation des coordonnées utilisent une graine dérivée de l’identifiant. Les détails restent liés à la surface lors d’un changement de vue.

- Les axes et rotations planétaires utilisent les termes moyens du [PCK NAIF](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc) et les [paramètres JPL](https://ssd.jpl.nasa.gov/planets/phys_par.html). Les lunes synchrones orientent leur méridien zéro vers la planète, avec le pôle normal au plan orbital. Les librations fines, les corrections périodiques et la rotation chaotique exacte d’Hypérion sont hors modèle. Le sens orbital de Triton provient de ses positions Horizons.
- Les éclipses utilisent les rayons physiques indépendamment de l’agrandissement sur la carte. Après présélection de huit occulteurs au maximum, le shader estime l’aire commune des disques apparents par fragment. Plusieurs occultations se combinent multiplicativement. Les silhouettes occultantes sont sphériques. Les ombres des anneaux sur Saturne et de Saturne sur le disque sont analytiques. La réfraction terrestre pendant une éclipse de Lune est omise, ce qui donne une totalité très sombre.
- Les voisins visibles en perspective conservent leur diamètre angulaire. Au-delà du voisinage immédiat, la distance du bord le plus proche, anneaux compris, est comprimée logarithmiquement. Le centre et le rayon reçoivent le même facteur. Les éclipses conservent les positions et rayons physiques. La profondeur relative de plusieurs voisins très lointains reste approximative.
- Les disques résolus reprennent les matériaux du gros plan, y compris les nuages terrestres, la face nocturne, les ombres et les anneaux. Les maillages secondaires ont de 32 à 160 segments. Sous quatre pixels de diamètre apparent, anneaux compris, seul un disque éclairé subsiste. Les protubérances solaires en volume et les particules des anneaux sont réservées au gros plan.
- Dans les réglages d’une lune, « Voir » cadre sa planète et suit la paire. La Terre offre le cadrage inverse. La sélection teste la profondeur des ellipsoïdes et le plan des anneaux. Le relief fin et les variations d’opacité locales ne sont pas pris en compte pour les clics. Un nom ne s’affiche que si le disque est visible et qu’un emplacement est disponible. La vue de profil des anneaux peut se réduire à un trait très fin.
- Le mode Scientifique retire les compléments de surface générés, les jets et les déformations des bandes. Il conserve l’éclairage simulé, la géométrie de base et les cartes composites. Les hachures identifient les manques détectés et le bleu signale les pôles lunaires au-delà de 70°. Désactiver l’atmosphère de Titan ou Vénus pour étudier la couverture radar. Les couleurs, les brumes et les vitesses d’évolution des phénomènes sont interprétatives.
- La résolution du maillage limite les petits cratères. Les pentes sont calculées depuis le DEM et les ombres rasantes utilisent jusqu’à neuf échantillons. En l’absence de DEM, les reliefs suggérés par la luminance, les fractures, Herschel et la crête de Japet sont illustratifs. La surface de Néréide n’est pas observée.

### Lumière et atmosphères

Sur la Terre, Vénus, Mars, les quatre géantes, Titan et Triton, la lumière varie avec la direction du Soleil, celle du regard et la hauteur au-dessus du disque. Le shader approxime la [diffusion de Rayleigh et celle des aérosols](https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-16-accurate-atmospheric-scattering). Les couleurs, les épaisseurs et la densité des couches sont illustratives. Les références visuelles incluent les [brumes de Titan observées par Cassini](https://science.nasa.gov/resource/highlighting-titans-hazes-2/) et la [diffusion bleutée près du Soleil sur Mars](https://science.nasa.gov/solar-system/planets/mars/what-does-a-sunrise-sunset-look-like-on-mars/).

Au bord du disque, le moteur cherche le point du rayon de vue le plus proche de l’astre dans le repère de l’ellipsoïde. Si la caméra entre dans l’atmosphère, le calcul se limite au trajet visible. L’occultation du Soleil est évaluée à ce point. Le calcul tient dans la passe existante de l’enveloppe. Il ne simule ni les diffusions multiples ni la réfraction.

Sur Terre, la densité des nuages dans la direction du Soleil module leurs ombres propres. En mode économique et sur les astres secondaires, le moteur évite cette lecture supplémentaire et les nouveaux détails fins des brumes. Sur Vénus et Titan, la couverture opaque permet de sauter le calcul des reliefs radar et la reconstruction des lacunes. Les cartes restent chargées pour afficher le sol dès que l’atmosphère est désactivée.

Le Soleil conserve un tampon HDR interne demi-précision lorsque [WebGL 2 accepte les cibles flottantes](https://developer.mozilla.org/en-US/docs/Web/API/EXT_color_buffer_float) hors mode économique. Le bloom combine trois résolutions de l’image avant la conversion ACES et la sortie sRGB. Les autres astres gardent leur rendu direct. Un [path tracer progressif](https://github.com/gkjohnson/three-gpu-pathtracer/blob/main/src/webgpu/API.md) devrait recommencer l’accumulation lors des mouvements de caméra. Les calculs locaux des rayons, des éclipses et des ombres restent compatibles avec la navigation continue.

## Coût et repli

Les 59 ressources HD du système hors Terre occupent environ 72 Mo sur disque. S’y ajoutent 38 cartes réduites pour les voisins (environ 1,6 Mo) et une planche de repères. Les cartes réduites proviennent des mêmes sources, avec les mêmes crédits. Les deux dernières commandes de préparation utilisent les fichiers locaux. La génération des repères nécessite le build et Chromium de Playwright.

La vue d’ensemble utilise les repères précalculés avec les shaders 3D, sans charger Three.js ni les cartes HD. Ces petits symboles agrandis ont une orientation illustrative fixe. L’atlas utilise le rendu orthographique des mêmes matériaux dès que les vrais disques sont résolus. Les voisins commencent en 512 pixels ou moins. Les grands disques passent à 2K lorsqu’une carte existe. Les gros plans commencent en 2K ou à la largeur native inférieure. En automatique, les écrans tactiles et appareils à mémoire limitée privilégient le niveau économique. La qualité haute peut atteindre 8K sur la Terre, la Lune et Mars si le GPU le permet. Les maillages des gros plans varient de 96 à 768 segments en longitude. Le moteur ajuste la résolution du tampon en mode automatique.

Les textures opaques 2K de la Lune, de Saturne, de Jupiter, de Mars et du Soleil ont aussi une chaîne de mipmaps ETC1 dans un format lu par ETC2 RGB. Le mode économique l’utilise si l’extension existe, avec repli WebP. Les masques et les hauteurs conservent leurs canaux dédiés. Le cache commun à la Terre, aux autres astres et à l’atlas vise 72 Mo en 2K, 340 Mo en 4K ou 480 Mo en 8K. Il estime le coût des textures et des mipmaps et évince en premier les cartes les moins récemment utilisées. Les cartes visibles et anticipées sont protégées. Ces budgets peuvent donc être dépassés momentanément et ne couvrent pas les autres allocations du pilote, du navigateur ou des tampons de rendu.

Les objets secondaires sous le seuil d’affichage sont ignorés et Three.js élimine les maillages hors champ. Le bloom solaire demande un tampon flottant. Le mode économique simplifie les ombres de relief, le bloom et le survol particulaire. La pause arrête le dessin hors interaction et chargement. Un onglet masqué ne boucle pas. Après cinq secondes en vue d’ensemble sans disque WebGL les ressources de la scène sont libérées. Une perte de contexte provoque le repli sur la carte puis le rechargement du gros plan après restauration.

### Navigation et préparation

Une miniature en échec utilise le dessin Canvas sans bloquer le gros plan. Après 1,5 seconde d’attente du premier rendu, le moteur tente le dessin WebGL normal même si la compilation asynchrone n’a pas signalé sa fin. Il utilise aussi les cartes de 512 pixels disponibles si le chargement HD tarde, puis revient automatiquement à la résolution demandée. Après dix secondes supplémentaires sans image, Orbites revient à la carte et propose **Réessayer la 3D**. Un changement de cible annule l’attente précédente.

Le zoom logarithmique démarre à la première commande après une pause. Il suit une horloge distincte de l’inertie de rotation. En vol, les gestes ajustent le cadrage d’arrivée. La carte conserve le point sous le curseur. L’option de mouvement réduit applique directement la destination.

La sélection prépare en parallèle les shaders, le maillage et les cartes de la cible. Le pilote peut finaliser un programme même après un changement de cible. Le modèle sort immédiatement de la scène, puis libère ses matériaux à la fin de la compilation. Le cache conserve deux modèles principaux en mode économique et trois dans les autres modes. Les secondaires gardent au plus trois modèles récents en plus des modèles visibles ou en préparation.

Le moteur partage une sphère par niveau de détail. À partir de 256 segments, un worker construit la géométrie Three.js et transfère ses tableaux au fil principal. Le moteur affiche un niveau disponible en attendant et conserve une solution synchrone si les workers sont indisponibles. Le décodage WebP utilise ImageBitmap quand le navigateur le permet. Le chargement initialise au plus une nouvelle texture par rappel d’animation et conserve les cartes intermédiaires disponibles pendant la montée en résolution.

## Vérification locale du 14 décembre 2026

Après `npm ci`, `npm run build` et `npx playwright install chromium`, les commandes suivantes testent exclusivement le serveur local.

| Commande | Contrôles et résultats |
| --- | --- |
| `npm test` | Tests du zoom après repos, du partage des sphères et de l’éviction, couvrant aussi les 73 profils, les orbites, les éclipses, l’horloge, le relief MOLA, la profondeur des anneaux et la sélection lors des occultations. |
| `npm run test:loading` | Pannes simulées de miniature, compilation et texture. Vérifie la reprise HD, la relance manuelle et le changement de cible. |
| `npm run test:moons` | Chargement par système, 22 nouveaux gros plans, changement rapide de cible et retour mobile. |
| `npm run test:neighbours` | Cadrages depuis les 45 satellites et la Terre, huit parcours tactiles, noms cliquables, disques, anneaux et comparaison avec et sans nuages. |
| `npm run test:motion` | Molette et voyages en temps réel, y compris les premières visites, les retours, le zoom en vol et les sélections rapides. Intervalles entre rappels d’animation dans `test-results/fluidite/navigation.json`. |
| `npm run test:zoom` | Vues larges et rapprochées, erreur de rendu simulée, reprise sur Dioné et Saturne. |
| `npm run test:system` | 31 astres en vue initiale, polaire, nocturne et rapprochée. Zoom, accélération, réglages, sites, ombres et survol de Saturne. Captures PNG et compteurs dans `test-results/system/`. |
| `node tests/sheets.mjs` | Trois planches de comparaison, colonnes dans l’ordre des quatre vues ci-dessus. |
| `npm run test:browser` | Transitions animées, souris, gestes, pause, plein écran, perte et restauration du contexte puis changement de cible, repli sans WebGL. Mesures dans `test-results/mesures.json`. |
| `npm run test:etc` | Vérifie les cinq chargements compressés et produit des captures en contexte logiciel Chromium SwiftShader compatible ETC2. |

Sur NVIDIA GeForce RTX 3080 avec ANGLE D3D11, Chromium a soumis environ 144 images/s en moyenne pendant 3,5 secondes à 1 h/s pour chacun des six gros plans mesurés (Terre, Lune, Saturne, Jupiter, Mars et Soleil), en 1 366 × 706 et en émulation tactile 390 × 664. Le 95e centile des intervalles était proche de 7,1 ms. Les mesures comptent les instants de dessin WebGL distincts après stabilisation. Elles excluent le chargement et ne mesurent pas la durée GPU de chaque image.

Après la visite des 31 astres et la sortie du gros plan, le compteur de créations moins suppressions WebGL retrouve quatre textures, trois tampons d’image, aucun tampon de données et aucun programme. Ce contrôle détecte les accumulations de ressources observables, sans mesurer la mémoire vidéo en octets. Les performances sur Android physique restent à mesurer.

### Comparaison pendant les déplacements

Parcours local en temps réel, qualité automatique, Chromium 156 et RTX 3080, fenêtre de 1 600 × 1 000 pixels. Les deux parcours utilisent la même succession de commandes Playwright. Chaque valeur est le plus grand intervalle observé entre deux rappels `requestAnimationFrame` pendant l’action, en millisecondes. Ce relevé mesure la disponibilité du fil principal et inclut les chargements. Il ne donne pas les instants de présentation à l’écran.

| Action | Avant | Après |
| --- | ---: | ---: |
| Première ouverture de la Terre | 218,0 | 51,5 |
| Première ouverture de la Lune | 138,7 | 29,5 |
| Molette lunaire, deux cycles complets | 35,5 | 7,6 |
| Retour sur Terre | 232,6 | 7,5 |
| Retour sur la Lune | 123,7 | 7,9 |
| Dioné | 393,7 | 10,7 |
| Système de Saturne | 90,2 | 7,8 |
| Soleil | 519,1 | 23,6 |

Une pointe au-dessus de 50 ms subsiste au démarrage de la 3D. Sur ce parcours court, les 95es centiles par action vont de 7 à 7,6 ms. Les résultats varient selon le cache, le pilote et le matériel. Dans un second parcours instrumenté, deux allers-retours Terre–Lune n’ont déclenché aucune nouvelle demande de texture.
