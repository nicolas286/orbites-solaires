# Le nuage d’Oort et les comètes

## Deux échelles

Un dézoom continu s’arrête sur la ceinture de Kuiper. Une nouvelle impulsion après cet arrêt, le bouton **Nuage d’Oort** ou le sélecteur ouvre la vue lointaine. Faire glisser pour tourner, pincer ou utiliser la molette pour se rapprocher. Le repère central revient à la carte générale. **Comètes** recadre les trois objets sur leur position à la date courante.

Les [estimations de la NASA](https://science.nasa.gov/solar-system/oort-cloud/facts/) situent le bord interne entre 2 000 et 5 000 ua, le bord externe entre 10 000 et 100 000 ua. Orbites retient les deux extrêmes pour illustrer l’étendue possible en projection orthographique linéaire. Les deux limites restent incertaines.

Le nuage utilise jusqu’à 32 000 points fixes, générés localement à la première visite. Les directions sont isotropes. Deux répartitions radiales donnent de la lisibilité à la périphérie et à la région interne pendant le zoom. Les densités, couleurs, tailles et luminosités sont illustratives. Aucun point de ce nuage ne correspond à une découverte individuelle. Le mouvement des marqueurs est négligé sur les sept années de la simulation.

## Éphémérides

Les positions des trois noyaux viennent de [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/). Le fichier local `public/assets/comets/vectors.bin` contient 328 vecteurs par comète, à huit jours d’intervalle entre décembre 2024 et février 2032. Le navigateur charge les 47 256 octets à la demande. Les positions et vitesses géométriques utilisent le Soleil comme origine, le plan écliptique J2000, les kilomètres et les secondes. Le moteur commun interpole sur huit échantillons, avec TDB approché par UTC + 69,184 s.

| Comète | Enregistrement Horizons | Solution utilisée | Représentation du noyau |
| --- | --- | --- | --- |
| 1P/Halley | 90000030 | JPL #75 | Environ 15 × 8 km, rotation simplifiée à 2,2 jours |
| C/1995 O1 Hale-Bopp | 90002259 | JPL #226 | Rayon de 37 km, rotation de 11,35 h |
| C/2014 UN271 Bernardinelli–Bernstein | 90004313 | JPL #160 | Diamètre de 137 km, aucune rotation propre imposée |

Halley est une [comète périodique](https://science.nasa.gov/solar-system/comets/1p-halley/) à [rotation complexe](https://www.nature.com/articles/325326a0). La carte trace son ellipse osculatrice. Pour les deux autres, elle relie les échantillons de 2025 à 2031. Cela évite de déduire une ellipse fermée d’une solution héliocentrique instantanée presque parabolique. Les positions des trois astres restent celles des éphémérides.

Le rayon de Hale-Bopp est issu de [la photométrie Herschel](https://arxiv.org/pdf/1210.2785), sa période de [l’étude du jet de CO](https://arxiv.org/abs/0906.5495). Le diamètre de Bernardinelli–Bernstein est une [estimation thermique ALMA](https://arxiv.org/abs/2201.13188). Cette [comète issue du nuage d’Oort](https://science.nasa.gov/missions/hubble/hubble-confirms-largest-comet-nucleus-ever-seen/) passe au plus près du Soleil en 2031. Elle se trouve donc bien plus près des planètes que du nuage pendant la période couverte.

## Limites du rendu

Les formes et les axes sont approximatifs. Le mode immersif ajoute un relief synthétique, une chevelure et [deux queues](https://science.nasa.gov/solar-system/comets/facts/). La queue ionique suit la direction antisolaire. La poussière s’incurve à l’opposé du mouvement orbital. Les particules utilisent un repère indépendant de la rotation du noyau. La longueur, la luminosité et le mouvement sont stylisés pour les rendre visibles. Ils ne prédisent ni l’activité ni la visibilité réelle des comètes. Le mode scientifique supprime le relief inventé et l’activité. **Tailles réelles** masque également l’activité.

## Reproduction et contrôles

- `python scripts/comets.py` reconstruit les données via le client Horizons partagé, avec Python et `requests`. Les réponses sont mises en cache sous `.work/asteroids/`. Une nouvelle requête peut renvoyer une solution JPL révisée.
- `npm test` contrôle les bornes, la distribution et les vecteurs hors grille au 16 décembre 2026 à 06 h TDB, avec une tolérance de 10 m sur l’interpolation. Cette tolérance ne mesure pas l’incertitude physique des orbites.
- Après `npm run build`, `npm run test:oort` vérifie les interactions, le chargement à la demande, les changements de mode et le rendu WebGL sur ordinateur et en émulation tactile. Les captures sont écrites dans `test-results/oort/`.
