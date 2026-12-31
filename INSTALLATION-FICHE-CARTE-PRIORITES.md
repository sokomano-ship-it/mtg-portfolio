# Fiche carte et priorités de saisie — 31 décembre 2026

Archive cumulative : remplace le ZIP « fiche carte » non encore installé.
Base : les fichiers du projet conservés jusqu'à la mise à jour « Historique
des valorisations publiées » du 27 décembre 2026.

## Modifications

### Administration — 1b, cinq cartes
- Les références sans aucune observation restent prioritaires (les forfaits
  existants restent comptés dans la couverture).
- Une fois ces références traitées, un lot complet comporte en principe deux
  anomalies Cardmarket, deux références possédées à documenter et une
  autre référence selon son score. Si un groupe manque de candidats, les
  places sont redistribuées. Une référence ne peut paraître deux fois dans un lot.
- Seuil de 20 € **par exemplaire possédé**, selon son prix modèle publié
  dans l'état réellement possédé. Si plusieurs états sont possédés pour la
  même impression/langue, le plus élevé de leurs prix unitaires est retenu.
  Ni quantité, ni valeur totale du lot, ni stock, ni prix NM d'un état non
  possédé ne fixent le seuil. Les cartes uniquement suivies restent dans
  les files normales, pas dans cet objectif spécifique.
- Objectif : au moins six jours distincts de véritables saisies de prix
  (tous états de la même impression/langue), pas six lignes d'une seule
  journée. Les initialisations forfaitaires à 0,02 € ne comptent pas.
  Pour compléter cet objectif : sept jours minimum entre nouvelles demandes.
  Au-delà de 90 jours (dès le 90e jour), la référence redevient prioritaire.
  Les références à actualiser passent avant celles à compléter.
- Anomalies et autres réobservations : 14 jours minimum après le dernier
  relevé. L'exception de sept jours ne concerne que l'objectif 20 €.
  « 5 suivantes » passe les cartes du lot jusqu'au lendemain.
- Score de priorité des autres références, sur 100 : ancienneté (40, jusqu'à
  365 jours), mouvement des prix (30, jusqu'à 20 %), valeur (20, échelle
  logarithmique), manque de jours de relevés réels (10). Les plus anciennes
  passent en premier à score égal. Il s'agit d'une priorité de collecte,
  jamais d'un signal d'achat.
- Les exclusions déjà en place des réobservations de cartes à 1 € ou moins,
  les exceptions propres aux FWB et les règles de saisie des stocks restent
  intactes. Les anomalies basées sur une cotation propre publiée sont également
  prises en compte pour les cartes suivies uniquement.

### Fiche carte — Analyse, Graphique, Modèle
- Date et ancienneté de la dernière vraie saisie de prix à côté des jours
  retenus par le modèle, dernier stock disponible, date et nombre de stocks,
  variation entre les deux derniers relevés.
- Pour les références possédées à partir de 20 €/ex., objectif six dates /
  moins de 90 jours et indice de confiance actualisé affiché en haut :
  - 0–89 jours : indice brut inchangé ;
  - 90–119 jours : −5 points ;
  - 120–149 jours : −10 ;
  - 150–179 jours : −15 ;
  - 180–209 jours : −20 ;
  - 210 jours et plus : −25 maximum (plancher zéro).
  Sans date exploitable, l'indice brut est indiqué comme non ajusté.
  Les cartes sous le seuil conservent leur indice brut.
- Cette décote est uniquement un **indicateur d'actualité des données** :
  le prix estimé, le score de confiance technique du moteur, les prix
  historiques et les signaux du radar ne sont pas modifiés.
  Six dates ne garantissent pas 95/100 : la confiance standard avec une
  référence directe plafonne à 93/100, certaines méthodes comme l'italien
  plafonnent plus bas (80/100). Ce n'est pas une probabilité statistique.
- Le score d'investissement composite et ses étoiles sont retirés de la fiche ;
  les onglets restent, les périodes sans historique sont masquées.
  Le dernier prix réellement saisi est séparé du prix retenu et fiabilisé.
- Graphique : stock en croix orange sur l'axe droit indépendant, uniquement
  aux dates réellement relevées, sans interpolation ni agrégation. Un vrai
  stock nul est conservé. Bouton Fermer accessible depuis les trois onglets.
- Observations Marché : croix orange et légende correspondante.

## Installation recommandée (patch ciblé)
Décompresser l'archive dans un dossier **séparé** du projet.
Copier à la racine de mtg-portfolio2 les deux fichiers
`INTEGRATION-FICHE-CARTE-PRIORITES.patch` et
`INSTALLATION-FICHE-CARTE-PRIORITES.md`. Ne pas appliquer l'ancien ZIP fiche
carte en plus de celui-ci.

Dans CMD :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git status --short
git apply --check INTEGRATION-FICHE-CARTE-PRIORITES.patch
```

Si le check ne renvoie aucune erreur :

```cmd
git apply INTEGRATION-FICHE-CARTE-PRIORITES.patch
node --test backend/tests/priceObservationPriority.test.js backend/tests/adminPerformance.test.js backend/tests/cardDetailObservations.test.js backend/tests/marketStockPages.test.js
git add frontend/admin.html frontend/index.html frontend/script.js frontend/style.css frontend/market-observations.html frontend/price-observation-priority.js backend/cardDetailObservations.js backend/exportPortfolioJson.js backend/tests/cardDetailObservations.test.js backend/tests/marketStockPages.test.js backend/tests/adminPerformance.test.js backend/tests/priceObservationPriority.test.js INSTALLATION-FICHE-CARTE-PRIORITES.md
git commit -m "Improve card details and prioritize price observation freshness"
git pull --rebase --autostash origin main
git push origin main
```

Si le check ou les tests échouent, ne pas forcer : envoyer le message d'erreur
ou un ZIP récent. Les fichiers complets sont fournis, mais le patch est
recommandé pour protéger les autres corrections.

Le push déclenche le déploiement Pages habituel. Le pipeline existant
synchronise les observations depuis Turso et exporte les fiches à partir
de la dernière valorisation publiée. Il ne faut pas relancer séparément
le modèle, le daily job ou le sync Excel uniquement pour ce correctif.
Les données de la fiche reflètent le dernier export Pages ; les nouvelles
saisies sont visibles lors du prochain export. L'admin lit les données
actuelles depuis son API. Aucune migration de la base ni modification
des secrets n'est requise.

## Vérification
233 tests automatisés réussis sur la base de travail, dont seuils 20 €,
7/14/90 jours, lots, dates uniques, forfaits, limites de confiance,
rotation, éditions spéciales, et stocks. Test visuel navigateur local
non réalisé (binaire Chromium absent). Après déploiement, vérifier
Transmute Artifact dans les trois onglets et la section 1b de l'admin.
