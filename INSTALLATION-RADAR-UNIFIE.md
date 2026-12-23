# Radar unifié et email quotidien
## Installation

Décompresser l'archive dans la racine du projet `C:\Users\sokom\Documents\mtg-portfolio2`,
en acceptant le remplacement des fichiers concernés. L'archive ne contient ni collection.xlsx,
ni base de données, ni données historiques, ni secrets. Elle suppose la version du projet
avec le radar diagnostic individuel du 22 décembre.

Dans CMD :

```cmd
cd /d C:\Users\sokom\Documents\mtg-portfolio2
git add .gitignore backend/analytics/radarCatchup.js backend/analytics/radarMarketAssessment.js backend/analytics/radarPurchase.js backend/analytics/radarPurchaseEmail.js backend/updateExternalMarketRadar.js backend/sendAlerts.js backend/tests/radarPurchase.test.js frontend/index.html frontend/script.js frontend/radar-catchup.js frontend/style.css INSTALLATION-RADAR-UNIFIE.md
node --test backend/tests/*.test.js
git status --short
git commit -m "Unify MTG radar signals and daily email"
git pull --rebase --autostash origin main
git push origin main
```

Le déploiement GitHub Pages existant régénère le fichier unifié. Le script SMTP
existant enverra la sélection à la prochaine actualisation quotidienne complète
(ou en lançant manuellement cette actualisation depuis Actions). Un simple push
ne déclenche pas l'envoi d'un email. Vérifier le succès de GitHub Actions et
rafraîchir la page si nécessaire. Si le rebase signale un conflit, le résoudre
avant le push. Ne pas forcer le push.

## Lecture du radar et de l'email

Même liste calculée par le backend, une seule entrée par impression (langues
regroupées pour le signal, variantes distinctes). Aucune limite arbitraire de
nombre de cartes. La page affiche 20 entrées par page, sans tronquer la liste.
Le radar détaillé et les statistiques individuelles sont accessibles en ouvrant
leurs sections ; le chargement du diagnostic complet est différé.

- Priorité renforcée (exploratoire) : rattrapage et comparables proches favorables,
  avec taille et test historique plus convaincants ; pas une garantie de hausse.
- Alerte rapide US : critère 1 jour existant (>= 15 %, valeur US >= 5 EUR).
- Signal potentiel : rattrapage inhabituel et comparables proches positifs mais
  preuve insuffisante. Le percentile n'est PAS une probabilité de hausse.
- Signal de marché : hausse persistante, momentum, ou hausse notable d'un
  marché. Une hausse déjà constatée n'est pas un potentiel futur démontré.

Filtre marché : score de l'ancienne alerte >= 75, OU rupture/accélération
confirmée et hausse 14 j >= 10 %, OU hausse d'un marché d'au moins
5/15/10 % à 14/30/60 j, parmi les alertes éligibles existantes. Données de
marché fraîches (2 jours maximum), association produit non ambiguë ;
les alertes rapides US restent indépendantes du prix européen.
Rattrapage : éligibilité existante, percentile historique >= 90,
scénario >= 10 %, avance US à 30 j >= 10 points, cohorte générale à
30 j positive (IC indicatif bas > 0 et p des signes < 0,05), au moins
3 noms/3 dates proches et résultats proches positifs ; priorité renforcée
seulement si la cohorte proche compte >= 10 noms et les tests sont favorables.
Ces seuils sont des choix exploratoires, non optimisés ni validés hors échantillon.

Les prix cibles, quand affichés, sont des plafonds indicatifs hors frais,
fondés sur le minimum entre l'estimation et le dernier prix observé par état,
sur le même produit et dans une langue identifiée, avec décote de 10/15/20 %
selon le signal. Une seconde borne est appliquée au rattrapage selon le
scénario historique et la médiane des comparables. Pas de prix si le produit,
le grade, l'observation ou le niveau de confiance sont insuffisants.
Le prix moteur et les scores existants ne sont pas modifiés.
Le stock est affiché avec sa date et son évolution si deux relevés existent.
Il ne sert pas à prédire les ventes et ne modifie aucun score.
Aucun nouveau graphique de stock.

L'ancien email n'est pas répété sous la liste unifiée ; si le rapport du jour
n'a pas été produit, l'ancienne alerte est utilisée en secours. Si les taux
de change du diagnostic de rattrapage sont indisponibles, les autres signaux
restent calculés ; la page et le mail le précisent. Un rapport du jour vide
donne un mail indiquant qu'aucun signal n'a été retenu. Aucune modification
des secrets SMTP ni de la fréquence de l'alerte.

## Audit a posteriori des saisies (séparé)

Cette version ne change pas le panneau Administration, ne demande aucune
confirmation à la saisie et ne contient aucun contrôle de saisie automatique.
L'audit des observations historiques réelles est un exercice séparé effectué
sur un export à jour de Turso. Aucun prix ou historique n'est modifié.
Si la précédente archive avec contrôle de saisie a déjà été installée,
ne pas utiliser cette archive seule pour la désinstaller : demander le
correctif de restauration de l'administration adapté à la version installée.

## Vérification

147 tests automatisés réussis, dont variantes, prix,
absence de quota, déduplication, statistiques, rendu, génération de l'email,
absence de FX et fraîcheur des données. Rejeu des rapports du 22/12/2026 :
38 impressions retenues (2 rattrapages potentiels, 36 signaux de marché,
aucune priorité renforcée) ; 7 impressions avec au moins un plafond NM/EX
éligible dans le snapshot de prix. Les résultats peuvent changer le lendemain.
Treachery : critères bruts de rattrapage remplis, mais résultats proches
à 30 j négatifs ; ne figure pas dans cette sélection. Aucun email réel envoyé
pendant les tests et aucun changement déployé à distance.
