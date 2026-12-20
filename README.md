# Kettlebell – appli d'entraînement (PWA)

Appli web installable sur iPhone : programme kettlebell 5 semaines, déroulé des séances, timer WOD, carnet de suivi. 100 % hors ligne, aucune donnée envoyée : tout reste dans le téléphone (IndexedDB).

## Structure
- `index.html`, `css/`, `js/` : l'appli (HTML/CSS/JS vanilla, sans build)
- `data/programme.json` : **le programme**, séparé du code
- `sw.js` : service worker (cache hors ligne)
- `manifest.webmanifest`, `icons/` : installation sur l'écran d'accueil

## Créer un nouveau cycle de 5 semaines
Deux façons, sans toucher au code :
1. **Dans l'appli** : Réglages → « Charger un autre programme (JSON) » avec un fichier au même format que `data/programme.json`.
2. **Sur le site** : modifie `data/programme.json`, puis change la ligne `const VERSION = ...` en haut de `sw.js` (ex. `kb-v1.0.1`) pour que les téléphones récupèrent la nouvelle version.

Format : `semaines` (numéro, code, gabarit, `surcharge`/`reference` pour les semaines A+/B+), `gabarits` (séances de chaque gabarit, avec leurs blocs et exercices), `echauffement` (blocs ajoutés au début de chaque séance), `carnet` (lignes du carnet), `charges` (valeurs autorisées).

Champs utiles d'un exercice : `reps` (nombre ou `"max"`), `unite` (`/bras`, `/côté`…), `charge` (id dans `charges`), `carnet` (ligne du carnet alimentée), `regle` (`principal`, `kb_facile`, `calisthenie`, `complexe_1bras`, `complexe_2mains`, `mobilite`) et `echelle` (charges successives pour la surcharge).

## Mise à jour de l'appli
Après chaque modification, change `VERSION` dans `sw.js`. Sur l'iPhone, ferme puis rouvre l'appli (deux fois si besoin) pour charger la nouvelle version.
