# US Ivry Football – Démo

Jeu de données de recette autonome pour AsSolutions. Le script ne modifie aucun club existant, y compris le projet 5 historique de préproduction. Il crée un espace privé **US Ivry Football – Démo**, son propriétaire et l'intégralité de sa saison. Les données sportives, financières, médicales et personnelles sont fictives ; ce n'est pas un espace officiel du club.

## Installation depuis `package.json` (hors PROD)

Prérequis : dépôt à jour, `npm ci` effectué, base PostgreSQL AsSolutions déjà initialisée avec ses migrations et le plan comptable partagé. Aucun projet ou saison à créer au préalable. Les commandes se lancent à la racine du dépôt, sur le PC de développement. Elles ne nécessitent pas `psql`, ni de build du frontend/backend.

### LOCAL (par défaut)

Le lanceur lit `DATABASE_URL` dans `apps/assolutions-back/.env.local`, comme la configuration applicative locale. Cette URL doit viser `localhost`, `127.0.0.1` ou `::1`, et une base explicitement non-production (ex. `assolution-db`, `assolutions-db` (nom fourni dans `.env.local.example`), `assolutions_db` ou `assolutions_test`).

```powershell
npm run db:demo:football
```

### PREPROD

Même jeu de données, avec la connexion `DATABASE_PREPROD` de **`.env.local`**. La base Render PREPROD actuelle est reconnue automatiquement ; si elle change, `npm run db:setup` permet de configurer les identités de contrôle `PREPROD_EXPECTED_DATABASE` et `PREPROD_EXPECTED_HOST_FRAGMENT`. Ne jamais remplacer `DATABASE_URL` local par l'URL de production.

```powershell
npm run db:demo:football:preprod
```

### Autre environnement de recette (test, dev, sandbox, staging…)

Renseigner les trois variables ci-dessous dans `.env.local` (exemple fictif, ne jamais versionner les vrais identifiants) :

```dotenv
DEMO_DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/assolutions_test?sslmode=require
DEMO_EXPECTED_HOST=HOST
DEMO_EXPECTED_DATABASE=assolutions_test
```

L'hôte et le nom de la base doivent correspondre exactement à cette identité attendue. Le nom de la base doit contenir un marqueur non-production séparé par `-` ou `_` (par exemple `test`, `dev`, `recette`, `demo`, `staging`, `preprod`, `sandbox`, `uat`, `nonprod`). Les bases distantes nécessitent TLS avec vérification du certificat.

```powershell
npm run db:demo:football -- --target=nonprod
```

### Plan, simulation et vérification

Sous PowerShell, préférer les commandes `:dry-run` dédiées pour éviter toute perte de l'argument lors du passage par npm. Vérifier que le terminal annonce `Simulation SQL : ROLLBACK final` avant de poursuivre.

```powershell
# Contrôle de la configuration, sans connexion ni modification
npm run db:demo:football -- --plan
npm run db:demo:football:preprod -- --plan

# Exécute les SQL et les contrôles, puis annule la transaction
npm run db:demo:football:dry-run
npm run db:demo:football:preprod:dry-run

# Tests unitaires du lanceur (aucune connexion à PostgreSQL)
npm run db:test:demo
```

Le lanceur vérifie la destination avant toute connexion, vérifie le nom de la base réellement connectée, puis exécute `seed-us-ivry-football.sql` et `verify-us-ivry-football.sql` **dans une seule transaction** grâce au pilote `pg` déjà présent. Le bilan doit contenir 1 000 adhérents, 40 équipes, 80 cours, 3 524 séances, 643 comptes, un budget et aucun calendrier non local ni référence HelloAsso. Le projet est validé privé/en paiement manuel et son administrateur est contrôlé. Si le seed ou la vérification échoue, `ROLLBACK` automatique, sans création partielle. En mode `--dry-run`, les séquences PostgreSQL peuvent néanmoins avancer. Avant la génération, le seed vérifie les 32 séquences utilisées par la démo : si le prochain identifiant est déjà pris, il réaligne uniquement la séquence concernée au-dessus du maximum existant, dans la transaction. Aucune valeur n'est remise à zéro et aucune donnée existante n'est modifiée. Une séquence non standard est signalée au lieu d'être modifiée.

Il ne faut plus ouvrir le seed à la main : il exige les paramètres de destination transmis par le lanceur dans la transaction. Le fichier `verify-us-ivry-football.sql` reste utilisable séparément en lecture seule après installation. Une deuxième installation sur la même base est bloquée, sans suppression ni doublon. Une restauration de la base peut nécessiter de relancer la commande si la démo est absente. Si la connexion se perd pendant le COMMIT, vérifier l'état avec le SQL de contrôle avant de réessayer.

## Comptes de recette

| Rôle | Identifiant |
|---|---|
| Administrateur du club | `foot-demo.admin.0001@example.invalid` |
| Parent (famille) | `foot-demo.famille.0001@example.invalid` |
| Membre majeur | `foot-demo.joueur.0001@example.invalid` |
| Encadrant | `foot-demo.coach.0001@example.invalid` |
| Candidat brouillon | `foot-demo.candidat.0001@example.invalid` |
| Candidat en attente de paiement | `foot-demo.candidat.0002@example.invalid` |

Mot de passe des comptes de recette : `testAsso1234`. Tous les comptes sont dédiés à la démo ; aucun compte existant n'est utilisé. Aucun de ces alias ne correspond à une boîte e-mail réelle.

## Données générées

- Saison active du 1er septembre au 31 août : calcul Europe/Paris à partir de la date d'exécution. Années de naissance, inscription, statut des séances et CRA dérivés de cette saison ; pas de dates d'inscriptions futures. En début de saison, l'historique est naturellement plus court ; il n'y a pas de CRA avant la fin du premier mois réalisé.
- 1 000 adhérents répartis en 40 groupes (école de foot, jeunes, féminines, seniors, vétérans), 413 familles, 175 comptes joueurs, 40 comptes encadrants et 14 candidats plus 1 administrateur. 1 467 personnes fictives.
- 16 lieux, dont quatre véritables stades identifiés par la documentation publique ; 80 cours, 33 semaines d'entraînement, 2 640 entraînements, 880 matchs/plateaux aller-retour, 4 événements, 40 calendriers locaux. Les pauses et rencontres sont simulées, pas le calendrier officiel. Les lieux d'accueil extérieurs sont fictifs.
- Présences rétrospectives et réponses jusqu'à J+14 ; 588 souscriptions finalisées, 7 brouillons et 7 dossiers en attente. Trois tarifs fictifs, preuves QS fictives, contrats avec plusieurs profils de rémunération, CRA pour les mois terminés, budget avec 10 lignes et opérations simulées.
- Projet privé, paiement manuel, pas de configuration SMTP/Google/HelloAsso, pas de référence de transaction ni d'invitation externe, pas d'IBAN réel. Les modèles de mails sont renseignés, mais aucune opération d'envoi n'est effectuée par le script.

Informations publiques utilisées pour la couleur, le nom et les adresses du club : [site du club](https://www.usivryfoot.com/), [Ville d'Ivry](https://www.ivry94.fr/24-2454/fiche/football-national-3-us-ivry-foot-torcy-us.htm), [Annuaire des entreprises](https://annuaire-entreprises.data.gouv.fr/entreprise/532260130). Le niveau sportif, les tarifs, le budget et les effectifs générés ne constituent pas des informations officielles.

## Protection de la production

**Ne jamais lancer cette démo en PROD.** Le code peut être fusionné dans toutes les branches, mais aucun `start`, `build`, déploiement, CI ou migration de démarrage n'exécute le seed. Les tests de CI sont des tests unitaires sans base de données.

Le lanceur refuse les environnements applicatifs `APP_ENV=prod/production` (ou `APP_ENV_LABEL` équivalent), la base Render PROD connue, son hôte connu, les noms de base portant un marqueur `prod`/`production`, ainsi que les destinations `DATABASE_PROD` et `PROD_EXPECTED_*` configurées localement. `NODE_ENV=production` est également refusé sans un `APP_ENV` non-production explicite, car la PREPROD fonctionne elle-même avec `NODE_ENV=production`. Le SQL refuse à son tour la base PROD connue (`assolutions`) et les noms ambigus, même si la destination a été déclarée au lanceur. Une base locale portant le même nom que la production est volontairement refusée : utiliser le nom `assolution-db`, celui de l'exemple local `assolutions-db`, `assolutions_db` ou un nom marqué non-production.

Les identifiants de connexion restent uniquement dans `.env.local` ; aucune URL complète ou mot de passe de connexion n'est affiché. Les garde-fous protègent des erreurs de sélection de cible, pas d'une modification intentionnelle du code. Si l'infrastructure PROD change, maintenir le contrôle de son identité et `DATABASE_PROD` / `PROD_EXPECTED_*` à jour.
