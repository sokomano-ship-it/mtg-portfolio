# Radar d'achat compact

Mise à jour de présentation à appliquer après le radar unifié V2 (23 décembre 2026).

- La sélection unifiée est affichée dans un tableau compact, dans une zone défilable de 205 px maximum (adaptée à la hauteur de l'écran). Toutes les impressions retenues restent accessibles, sans quota supplémentaire.
- Cliquer sur le nom d'une carte ouvre ses détails et, si disponibles, ses tests statistiques. Les liens Cardmarket restent disponibles.
- Le radar d'origine et ses filtres sont ouverts automatiquement. Les diagnostics facultatifs sont placés après ce tableau. Les deux tableaux ont leur propre défilement.
- Les données du radar complet ne sont chargées qu'une fois par ouverture de la page, avec possibilité de réessayer en cas d'erreur.
- Aucun changement des algorithmes de sélection ou de prix, de Turso, des corrections manuelles, des stocks, des fichiers de données ou de l'email quotidien.

## Installation Windows CMD

Extraire l'archive à la racine du projet en écrasant les quatre fichiers frontend. Ne pas remplacer le classeur ni les données.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add frontend/index.html frontend/script.js frontend/radar-catchup.js frontend/style.css backend/tests/radarCompactPage.test.js INSTALLATION-RADAR-COMPACT.md
git diff --cached --stat
git commit -m "Compact radar layout and restore main table"
git pull --rebase --autostash origin main
git push origin main
```

Attendre la publication GitHub Pages habituelle, puis recharger le site avec Ctrl+F5.
Ne pas poursuivre le push si le rebase signale un conflit.

## Vérification

```cmd
node --test backend/tests/radarCompactPage.test.js
```

150 tests automatisés réussis dans la copie du projet. Les trois nouveaux tests vérifient 38 signaux simulés, le diagnostic individuel, l'ouverture du tableau complet et l'absence de chargement en double. Le contrôle visuel dans un navigateur n'a pas pu être réalisé dans l'environnement de test (Chromium indisponible).
