# Correctifs combinés — prix Unlimited, saisie rapide et forfait 0,02 €

Correctif basé sur l'archive du projet du 16 décembre et le correctif
d'initialisation des cartes faibles du 19 décembre. Aucun classeur, fichier
d'export, historique, secret, action de suppression ou base locale dans le ZIP.

## 1. Prix des impressions suivies

Lightning Bolt Unlimited (n°162) utilisait le produit Cardmarket 882058,
Emeritus of Conflict // Lightning Bolt, set sos, au lieu du produit 4951,
set 2ed. Le Trend dans l'export du 16 décembre était de 1,55 € au lieu du
Trend historique correct de 21,78 €. Le NM saisi était de 24,99 €.
87 des 112 références Unlimited suivies hors collection avaient également
un set explicite incorrect ; 23 sans set et 2 avec le bon set. Les autres
éditions ordinaires suivies bénéficient de la même résolution exacte.

L'édition, le nom exact, le numéro de collecteur et l'identifiant du
produit doivent être cohérents. On utilise le catalogue indépendant pour
l'identité uniquement, puis le Price Guide courant pour les prix.
À défaut, recherche Scryfall exacte ; aucune recherche générique de secours.
Une référence non vérifiable n'importe plus le prix d'une autre impression.
Les chemins FWB/FBB, Legends Italian, The Dark Italian, variantes et
prix manuels sont préservés. Ni les formules de valorisation, ni les
fluctuations réelles, ni les historiques passés ne sont retraités.

## 2. Rapidité de l'administration

Index des observations par carte/édition/langue, calcul unique des dates,
construction des listes HTML en bloc, GET admin compact. La saisie de
trois cartes utilise une seule transaction Turso pouvant contenir
18 observations, puis actualise l'index local avec la réponse du serveur.
Pas de rechargement complet des stocks/observations après chaque carte.
L'ancienne API reste compatible (rechargement de secours uniquement si
l'ancienne API ne renvoie pas les observations enregistrées).
Le GET standard et les opérations sur les stocks sont inchangés.
Aucun bouton ou nouvelle section ajoutés.
Tests locaux: 3427 références, 17094 observations synthétiques, sélection
de 3 cartes en environ 11 ms (hors réseau et rendu du navigateur).
3427 recherches de clé au lieu de 58,6 millions pour les seuls anciens
comptages. La latence réelle Vercel/Turso reste à vérifier après déploiement.

## 3. Initialisation automatique des cartes non saisies

- Trend Cardmarket propre à la bonne impression positif et <= 0,15 €.
- Les moyennes peuvent dépasser légèrement 0,15 € : elles ne bloquent plus
  les cartes comme Bird Maiden, Blood Lust, Boomerang ou Tawnos's Weaponry.
- Une référence externe/ambiguë, un prix manuel, un Trend manquant ou un
  autre indicateur disponible >= 1 € excluent l'initialisation automatique.
  Ce dernier seuil est une précaution réservée au forfait (ex. War Elephant
  V.2) et ne filtre pas les prix dans le moteur.
- Aucune carte ayant déjà une véritable observation n'est écrasée.
- Six lignes à 0,02 € (PO à NM), source "Forfait initialisation 0.02 EUR".
- Les forfaits sont exclus de l'apprentissage et ne reviennent pas dans
  la file de réobservation tant que seule cette saisie forfaitaire existe
  et que la valeur de référence reste faible.
- Un forfait peut être retiré lorsque la carte dépasse le seuil, ou
  lorsqu'une vraie observation existe. Aucune vraie observation supprimée.
- Sur les données archivées: 527 références candidates, contre 290 avec
  l'ancienne règle ; le nombre réel dépend des données actuelles de Turso.
  Les quatre exemples ci-dessus sont éligibles dans l'archive.

## Installation Windows CMD

Extraire le ZIP à la racine du dossier mtg-portfolio2 et accepter le
remplacement des fichiers correspondants.

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add frontend/admin.html api/market-data.js backend/tursoMarketDataStore.js backend/pricingEngine/trackedPrintingIdentity.js backend/resolveTrackedMarketCards.js backend/updateTrackedMarketCardsPrices.js backend/initializeCheapCards.js backend/tests/initializeCheapCards.test.js backend/tests/trackedPrintingIdentity.test.js backend/tests/adminPerformance.test.js INSTALLATION-CORRECTIFS-PRIX-ADMIN.md
git commit -m "Fix tracked pricing and speed up admin"
git pull --rebase --autostash origin main
git push origin main
```

Le workflow Initialize low-value cards et syncMarketDataFromTurso.js
du précédent correctif doivent déjà être installés.

1. Attendre le déploiement GitHub Pages et le déploiement de l'API sur
   Vercel (si pas de redéploiement automatique, redeployer la branche main
   dans Vercel). Ne pas afficher/coller de secrets.
2. Dans GitHub Actions, lancer manuellement **Daily Portfolio Update and
   Pages Deploy**, branche main. Le simple push ne recalcule pas les prix.
3. Attendre la réussite, puis la réussite du workflow **Initialize low-value
   cards** déclenché automatiquement. S'il ne se lance pas, l'exécuter
   manuellement via Run workflow sur main.
4. Actualiser l'administration (Ctrl+F5), charger les données puis les
   trois cartes à observer. Vérifier la baisse du compteur sans saisie.
5. Contrôler Lightning Bolt Unlimited : le produit 4951, le Trend du jour
   et le prix NM recalculé par le modèle existant.

Ne pas relancer l'import Excel pour ce correctif. Si Git refuse le push
parce que main a avancé, refaire pull --rebase --autostash puis push ;
en cas de conflit, arrêter et transmettre git status.

## Vérifications

124 tests automatisés réussis. API et réseau simulés pour les tests,
données archivées utilisées pour le diagnostic. Aucun déploiement ni
écriture en production effectué ici. Les anciens points de prix erronés
peuvent rester dans les graphiques. Un prix NM exact du jour ne peut
être promis avant le recalcul réel.
