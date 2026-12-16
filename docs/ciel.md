# Ciel et repères stellaires

Le bouton **Étoiles** (icône étoile sur petit écran) active les 50 noms de `public/sky/names.js`. Le choix est désactivé par défaut et conservé localement lorsque le navigateur l’autorise. Seuls les noms dans le champ et suffisamment dégagés apparaissent. Les libellés des corps du Système solaire sont prioritaires.

## Données locales

- [Hipparcos, ESA 1997, catalogue I/239 du CDS via VizieR](https://cdsarc.cds.unistra.fr/viz-bin/ReadMe/I/239?format=html&tex=true). Les 98 887 entrées retenues ont des coordonnées valides et une magnitude visuelle au plus égale à 9,5. L’indice B−V sert à approcher la couleur. La luminosité est comprimée pour l’affichage.
- [Deep Star Maps 2020, NASA/Goddard Scientific Visualization Studio, Ernie Wright](https://svs.gsfc.nasa.gov/4851/), données ESA/Gaia/DPAC. La couche diffuse équatoriale sans étoiles brillantes Hipparcos et Tycho est adaptée en WebP avec une courbe logarithmique. L’aperçu de 1 024 pixels est chargé avec le catalogue. Le fond de 4 096 pixels passe par le cache des textures en perspective hors mode économique.

### Reproduire les fichiers

Placer [la table Hipparcos](https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=I/239/hip_main&-out=HIP,RAICRS,DEICRS,Vmag,B-V,pmRA,pmDE&-out.max=unlimited) dans `.work/sky/hip.tsv` et [le fichier EXR de la NASA](https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/milkyway_2020_4k.exr) dans `.work/sky/milkyway_2020_4k.exr`. Après `npm ci`, lancer `node scripts/sky.mjs`. Aucun téléchargement externe n’est nécessaire à l’utilisation d’Orbites.

Chaque entrée de `public/assets/sky/hipparcos.bin` occupe six octets. Les quatre premiers codent l’ascension droite et la déclinaison sur 16 bits chacune, en petit-boutiste. Les deux suivants codent la magnitude et B−V. Les 50 premières entrées correspondent aux identifiants HIP dans l’ordre de la liste des noms. Régénérer le fichier si cet ordre ou cette sélection change.

## Orientation et limites

Les mouvements propres disponibles sont propagés de J1991,25 à J2028,5, milieu de la période simulée. La conversion équatoriale vers l’écliptique J2000 utilise la même obliquité que le module terrestre. La Voie lactée est centrée sur l’ascension droite nulle, croissante vers la gauche. Le ciel est à l’infini et fixe à cette époque. La parallaxe, l’aberration et le mouvement propre au fil de l’animation sont négligés.

Sur la carte orthographique, le fond est une fenêtre perspective de 40° verticaux qui suit l’orientation. Un déplacement ou un zoom de distance ne déplace pas les étoiles. Le champ passe à 60° pendant la traversée de la ceinture. En gros plan, les noms utilisent l’orientation et la projection finales de la caméra, y compris les décentrements et la bascule près de la surface. La carte fonctionne aussi sans WebGL.

Les tests numériques sont inclus dans `npm test`. Après le build, `npm run test:sky` vérifie les interactions sous Chromium et produit les captures dans `test-results/sky/`.
