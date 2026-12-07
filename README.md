# Grab3D

Extension de navigateur (Opera, Chrome, Edge, Brave) qui détecte les modèles 3D glTF/GLB chargés par les visionneuses des sites marchands, affiche leurs cotes hors tout et les exporte en **STEP** pour l'encombrement (boîte englobante ou forme réelle à faces planes fusionnées).

- Mode d'emploi et installation : [`ext/LISEZMOI.md`](ext/LISEZMOI.md)
- Usage personnel : les modèles 3D restent la propriété de leurs marques.

## Structure

| Dossier | Contenu |
|---|---|
| `ext/` | L'extension, prête à charger (c'est ce dossier que le script de mise à jour recopie) |
| `src/` | Sources de la page de conversion (`convert.src.js`) et du moteur STEP (`step.js`) |

## Publier une nouvelle version

1. Modifier le code (`ext/` et/ou `src/`).
2. Si `src/` a changé, recompiler : `npm install` (une fois), puis `npm run build`.
3. Augmenter `version` dans `ext/manifest.json` (ex. 1.2.0 → 1.3.0). **Sans ça, personne ne verra la mise à jour.**
4. Commit + push sur `main`. Les extensions installées afficheront le badge **MAJ** dans les 6 heures (ou tout de suite via « Vérifier les mises à jour »).
