# Grab3D – modèle 3D vers STEP (encombrement)

## Installation (Opera, Chrome, Edge, Brave)
1. Télécharger le zip du dépôt (https://github.com/ahauss51-hash/grab3d → Code → Download ZIP), puis copier le dossier `ext` à un endroit où il restera (ex. `Documents/Grab3D`).
2. Aller sur `opera://extensions` (ou `chrome://extensions`) et activer le **Mode développeur** (en haut à droite).
3. Cliquer sur **Charger l'extension non empaquetée** et choisir ce dossier (celui qui contient `manifest.json`).
4. Épingler l'icône Grab3D (pièce de puzzle → épingle).

## Utilisation
1. Ouvrir la fiche produit et lancer la vue 3D (« Voir en 3D », « 3D », « AR »…).
2. Le badge de l'icône indique le nombre de modèles détectés. Cliquer sur l'icône, puis sur **Ouvrir**.
3. Sur la page de conversion :
   - les cotes hors tout s'affichent en mm (X = largeur, Y = hauteur, Z = profondeur) ;
   - **Boîte englobante** : solide parallélépipédique, idéal pour l'implantation ;
   - **Forme réelle** : la silhouette du modèle. Les facettes coplanaires sont fusionnées en vraies faces planes (option cochée par défaut) et les facettes retournées sont réorientées. Chaque élément fermé (plateau, caisson, tiroir…) sort en **solide**, les autres en surfaces.
   - **Simplifier le maillage** : à cocher seulement pour les formes très courbes et lourdes (fauteuils, luminaires…). Viser moins de 10 000 faces pour SolidWorks.

## Mises à jour
- L'extension vérifie toutes les 6 heures s'il existe une nouvelle version : l'icône affiche alors un badge orange **MAJ**.
- Double-cliquer sur `mettre-a-jour.bat` dans le dossier de l'extension : il télécharge et installe la dernière version.
- Ouvrir la fenêtre Grab3D et cliquer sur **Recharger l'extension**.

## Bon à savoir
- Les modèles glTF sont en mètres, d'où l'échelle de 1000 par défaut. Si les cotes paraissent fausses d'un facteur 10 ou 100, corriger l'échelle.
- Repère glTF : Y vers le haut, comme le plan de face de SolidWorks.
- Si la forme s'ouvre en corps surfaciques (maillage non fermé), utiliser **Couturer la surface** avec « Essayer de former un solide ». Les surfaces courbes restent à facettes : c'est un maillage, pas un modèle paramétrique.
- Si rien n'est détecté : recharger la page avec l'extension active, puis relancer la vue 3D. Certains sites utilisent un format propriétaire ou chiffré : ceux-là ne sont pas pris en charge.
- Usage personnel : les modèles restent la propriété des marques.
