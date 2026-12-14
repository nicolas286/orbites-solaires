# Orbites

[Explorer le Système solaire](https://orbites-solaires.netlify.app/)

Carte interactive en français du Soleil, des huit planètes et de vingt-deux satellites. La page fonctionne entièrement dans le navigateur. Les éphémérides, textures et scripts sont servis avec le site.

## Explorer

- Choisir une planète dans le menu ou toucher son nom pour centrer son système. Un second appui sur la planète affiche un gros plan.
- Déplacer la carte par glissement. Pincer l’écran, utiliser la molette ou les touches + et − pour zoomer.
- Essayer Jupiter à 1 h/s. Le mode Direct se resynchronise sur l’horloge de l’appareil en UTC.
- Activer À plat pour regarder le plan de référence du dessus et Tailles réelles pour supprimer l’agrandissement visuel des disques.

## Développement

Servir le dossier `public` avec un serveur de fichiers statiques. Avec Python 3, depuis la racine du dépôt, exécuter `python3 -m http.server 8080 --directory public`, puis ouvrir [localhost](http://localhost:8080/).

Netlify lit `netlify.toml` à la racine et publie le dossier `public`. Aucune étape de compilation, clé ou variable d’environnement à configurer. Les navigateurs doivent prendre en charge Canvas 2D et DecompressionStream.

## Modèle et limites

- `public/ephemerides.js` contient des éléments orbitaux compressés dérivés de vecteurs géométriques [NASA/JPL Horizons](https://ssd.jpl.nasa.gov/horizons/) en repère écliptique J2000. Le centre est le Soleil pour les planètes et la planète hôte pour les satellites.
- `public/carte.js` interpole les éléments sur huit échantillons, résout l’équation de Kepler et projette les positions 3D en vue orthographique. Les trajectoires tracées sont des ellipses osculatrices. La simulation couvre 2025 à 2031 inclus. Il s’agit d’une approximation destinée à la visualisation.
- Les distances suivent une échelle linéaire en projection. Le mode standard agrandit les astres trop petits. Les cercles de repérage restent visibles sous le seuil de résolution en mode Tailles réelles. Les tailles des corps irréguliers sont représentées par des rayons moyens. Les surfaces, rotations et étoiles du fond sont illustratives.
- Les positions sont calculées à l’heure de l’appareil, sans observation en direct ni correction du temps de trajet de la lumière.

## Crédits

- [JPL Solar System Dynamics](https://ssd.jpl.nasa.gov/) pour les éphémérides et paramètres physiques.
- Textures du Soleil, des planètes, des nuages terrestres et de la Lune adaptées de [Solar System Scope](https://www.solarsystemscope.com/textures/), sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Redimensionnement, compression WebP, éclairage et rendu des couleurs adaptés pour le navigateur.
- Cartes de satellites issues de la NASA, du JPL et de l’[USGS Astrogeology Science Center](https://astrogeology.usgs.gov/), dont les cartes d’Io, Europe, Ganymède, Callisto, Titan et Triton diffusées par [Sanghel González](https://github.com/Sanghel/solar-system-3d/blob/develop/public/textures/README.md). Les régions manquantes sont représentées de façon schématique.
