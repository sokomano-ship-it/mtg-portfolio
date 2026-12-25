# Rotation des saisies, B.F.M., stocks et découverte NM — V2 — 25/12/2026

Ce correctif reprend la règle de faible valeur à 1 € inclus (V4).
Aucun changement des prix historiques, du moteur de valorisation, des signaux du radar, des alertes ou de la fréquence de saisie des stocks.

## 1. Saisie rapide (administration 1b)
- 5 cartes au lieu de 3, mêmes priorités (premières observations, anomalies, puis score du modèle).
- Attendre au minimum 14 jours après le dernier relevé de prix pour faire reproposer une carte, même si son anomalie persiste.
- Le bouton « 5 suivantes » passe les cartes actuellement affichées pour la journée, sur ce navigateur. La rotation reprend le lendemain. Quand la liste est épuisée, aucune sélection forcée.
- Si des prix sont en cours de saisie, « Charger 5 » conserve le lot ; « 5 suivantes » demande confirmation avant de les abandonner. La saisie manuelle reste disponible.
- Les cartes jamais saisies restent prioritaires, y compris les cartes bon marché, sauf celles explicitement passées pour la journée. Le forfait de 0,02 € et le seuil d'initialisation automatique (0,15 €) ne changent pas.

## 2. Valorisation relative
Pradesh Gypsies en Fourth Edition et Renaissance (y compris les libellés French/German) est exclue des résultats, des références statistiques, des comparaisons, des découvertes et des historiques de ce module. Les originaux des autres éditions, dont Legends, restent dans le périmètre si éligibles. Les observations et le suivi ne sont ni modifiés ni supprimés.

B.F.M. (Big Furry Monster), Unglued :
- V.1 : collector #28, Cardmarket 11868.
- V.2 : collector #29, Cardmarket 11869.
Chaque moitié a sa propre identité dans le catalogue et le suivi. L’association provient du catalogue exact du projet et des deux fiches distinctes Cardmarket :
https://www.cardmarket.com/en/Magic/Products/Singles/Unglued/BFM-Big-Furry-Monster-V-1
https://www.cardmarket.com/en/Magic/Products/Singles/Unglued/BFM-Big-Furry-Monster-V-2
Aucune reprise d'un prix d'une moitié pour l'autre ; la prochaine mise à jour quotidienne récupère la cotation du produit exact lorsque la carte est suivie.

## 3. Bilan des nouvelles mesures de stock
Dans Évolution historique, le bilan utilise directement les stocks déjà récupérés en lecture seule. Pas de nouvel appel réseau ni de graphique.
- Une paire = les deux derniers relevés distincts d'une même impression, toutes langues et états (sans foil).
- Par défaut, paires espacées de 10 à 21 jours ; option tous intervalles.
- Nombre de baisses/hausses/stables, médiane des variations relatives et nombres en baisse de 5 % et 10 % au moins, avec dénominateur explicite.
- Si le stock initial était nul, une variation en exemplaires reste possible mais le pourcentage n'est pas calculé. Paires contradictoires signalées et non exploitées.
- Liste repliable des 20 baisses les plus fortes, avec dates, durée, exemplaires et pourcentage.
- Ce sont des variations nettes d'offres disponibles, et non des volumes vendus. L'échantillon de cartes relevées deux fois est ciblé, pas aléatoire. Le bilan ne modifie aucun signal d'achat.

Les nouveaux stocks du 25 décembre ne sont pas inclus dans le ZIP : ils sont chargés depuis l'API Turso authentifiée. Pour une analyse externe du jeu réel, exporter uniquement les stocks (voir commande ci-dessous). Ne pas inclure ce fichier privé dans le commit.

## 4. Nouvelles cartes à suivre : le seuil de 5 € ne dépend plus seulement du prix sans grade

La sélection initiale (prix indicatif propre ≥ 5 € ou proxy à vérifier) reste disponible.
La V2 ajoute deux catégories, sans modifier les prix utilisés pour valoriser le portefeuille.

- **NM / EX à vérifier** : une observation Cardmarket NM ou EX de l'impression et de sa langue à 5 € ou plus, datant d'au plus 180 jours ; sinon, pour les Trends propres de 2 à moins de 5 €, dépistage NM à partir de véritables ratios relevés NM / Trend conservés dans les observations. Il exige au moins 10 autres impressions de la même édition et langue dont le Trend au relevé est compris entre la moitié et le double de celui de la candidate. La médiane et le 75e percentile permettent d'afficher deux scénarios descriptifs ; le scénario haut doit atteindre 5 € pour apparaître dans cette catégorie. Ce n'est pas un intervalle de confiance ni un prix NM directement observé.
- **Autres Trends de 3 à 5 €** : liste séparée des impressions à vérifier sans indication NM suffisamment probante. Aucun prix NM fictif.
- Les cartes déjà possédées ou suivies restent exclues de la découverte, quels que soient leurs prix. Pas de suivi automatique ni de suppression sous 5 €.
- Pas de ratio NM dérivé d'un prix proxy (Revised, Legends anglais, etc.), d'un forfait automatique ou d'une variante ambiguë. Les références propres et les langues ne sont pas mélangées. Les relevés anciens peuvent toutefois précéder une correction d'identité ; la vérification manuelle reste essentielle.
- Les franchissements historiques restent ceux du prix indicatif, pas d'un scénario NM calculé. Aucun nouvel appel réseau ; les observations de prix existantes sont réutilisées.

Exemple : sur l'ancien instantané du 21 décembre, Shivan Dragon Fourth Edition français était déjà possédé (Trend 3,14 €, dernier NM relevé 9 €). Il n'est donc pas une nouvelle carte à suivre. L'exemple montre pourquoi il ne faut pas exclure une réimpression non suivie uniquement sur un Trend inférieur à 5 €. Les valeurs de production peuvent avoir changé.

## Installation
Décompresser les fichiers à la racine du projet en conservant les sous-dossiers. Ce ZIP V2 remplace directement le ZIP initial de rotation : inutile d'installer les deux. Il est cumulatif pour les correctifs V2-V4 de la saisie rapide.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add frontend/admin.html frontend/relative-valuation.html frontend/relative-valuation.js frontend/relative-valuation-model.js frontend/data/relative-variant-map.json backend/edition-checklist-overrides.json backend/data/verifiedVariantIdentities.json backend/tests/adminPerformance.test.js backend/tests/marketStockPages.test.js backend/tests/relativeValuation.test.js backend/tests/relativeValuationPage.test.js backend/tests/relativeEvolution.test.js backend/tests/variantIdentity.test.js INSTALLATION-ROTATION-PRIX-STOCKS-V2.md
git commit -m "Rotate price observations and discover NM threshold candidates"
git pull --rebase --autostash origin main
git push origin main
```

Attendre la réussite du workflow de déploiement, puis Ctrl+F5 dans Administration et Valorisation relative. Ne pas relancer Initialize low-value cards.

## Export de stocks, uniquement si nécessaire pour l'analyse (pas de commit)
```cmd
powershell -NoProfile -Command "$p=[System.Net.NetworkCredential]::new('',(Read-Host 'Mot de passe administration' -AsSecureString)).Password; $r=Invoke-RestMethod -Uri 'https://mtg-portfolio-lac.vercel.app/api/market-data?stock=1' -Headers @{'x-admin-password'=$p} -ErrorAction Stop; if (-not $r.ok) { throw 'Export impossible' }; ConvertTo-Json -InputObject @($r.stocks) -Depth 10 | Set-Content -Encoding UTF8 'audit-stocks.json'"
```
Le JSON contient les relevés, jamais le mot de passe.

## Validation
```cmd
node --test backend/tests/*.test.js
```
171 tests réussis sur le dernier instantané de travail. Le site et les données de production n'ont pas été modifiés ni vérifiés en direct.
