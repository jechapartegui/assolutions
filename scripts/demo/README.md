# US Ivry Football – Démo

Jeu de données de recette autonome pour AsSolutions. Le script ne modifie aucun club existant, y compris le projet 5 historique de préproduction. Il crée un espace privé **US Ivry Football – Démo**, son propriétaire et l'intégralité de sa saison. Les données sportives, financières, médicales et personnelles sont fictives ; ce n'est pas un espace officiel du club.

## Installation (PREPROD)

1. Récupérer la branche `preprod` (`git checkout preprod`, `git pull origin preprod`).
2. Dans VS Code / PostgreSQL, se connecter à `assolutions_db_preprod`. Prendre une sauvegarde si nécessaire. L'application doit déjà disposer de ses migrations SQL, notamment du plan comptable partagé.
3. Ouvrir `scripts/demo/seed-us-ivry-football.sql`, exécuter **le fichier entier** dans une seule session. Aucun ID à saisir, aucune création préalable du club. Le `COMMIT` final enregistre le lot. Pour une répétition à blanc, modifier **uniquement** le `COMMIT` final en `ROLLBACK` dans une copie locale (les numéros de séquence PostgreSQL peuvent néanmoins avancer).
4. Lire le bilan, vérifier `1000` adhérents, `40` équipes et `3524` séances. Exécuter `scripts/demo/verify-us-ivry-football.sql` après installation pour confirmer les volumes et l'isolation.
5. Se connecter au front de préproduction avec un des comptes ci-dessous.

Avec `psql`, utiliser une connexion PREPROD déjà configurée (ne pas mettre les identifiants dans Git) :

```powershell
psql -X -v ON_ERROR_STOP=1 -d assolutions_db_preprod -f scripts/demo/seed-us-ivry-football.sql
psql -X -v ON_ERROR_STOP=1 -d assolutions_db_preprod -f scripts/demo/verify-us-ivry-football.sql
```

La connexion locale PostgreSQL doit pointer vers le serveur PREPROD (PGHOST/PGUSER/PGSSLMODE ou paramètres de connexion équivalents). Si une instruction échoue, exécuter `ROLLBACK;` et lire la **première** erreur ; ne pas forcer un commit. Une deuxième exécution sur un environnement déjà installé est bloquée, sans suppression ni doublon. Une restauration de la base peut nécessiter de relancer le script si la démo est absente.

## Comptes de recette

| Rôle | Identifiant |
|---|---|
| Administrateur du club | `foot-demo.admin.0001@example.invalid` |
| Parent (famille) | `foot-demo.famille.0001@example.invalid` |
| Membre majeur | `foot-demo.joueur.0001@example.invalid` |
| Encadrant | `foot-demo.coach.0001@example.invalid` |
| Candidat brouillon | `foot-demo.candidat.0001@example.invalid` |
| Candidat en attente de paiement | `foot-demo.candidat.0002@example.invalid` |

Mot de passe des comptes PREPROD : `testAsso1234`. Tous les comptes sont dédiés à la démo ; aucun compte existant n'est utilisé. Aucun de ces alias ne correspond à une boîte e-mail réelle.

## Données générées

- Saison active du 1er septembre au 31 août : calcul Europe/Paris à partir de la date d'exécution. Années de naissance, inscription, statut des séances et CRA dérivés de cette saison ; pas de dates d'inscriptions futures. En début de saison, l'historique est naturellement plus court ; il n'y a pas de CRA avant la fin du premier mois réalisé.
- 1 000 adhérents répartis en 40 groupes (école de foot, jeunes, féminines, seniors, vétérans), 413 familles, 175 comptes joueurs, 40 comptes encadrants et 14 candidats plus 1 administrateur. 1 467 personnes fictives.
- 16 lieux, dont quatre véritables stades identifiés par la documentation publique ; 80 cours, 33 semaines d'entraînement, 2 640 entraînements, 880 matchs/plateaux aller-retour, 4 événements, 40 calendriers locaux. Les pauses et rencontres sont simulées, pas le calendrier officiel. Les lieux d'accueil extérieurs sont fictifs.
- Présences rétrospectives et réponses jusqu'à J+14 ; 588 souscriptions finalisées, 7 brouillons et 7 dossiers en attente. Trois tarifs fictifs, preuves QS fictives, contrats avec plusieurs profils de rémunération, CRA pour les mois terminés, budget avec 10 lignes et opérations simulées.
- Projet privé, paiement manuel, pas de configuration SMTP/Google/HelloAsso, pas de référence de transaction ni d'invitation externe, pas d'IBAN réel. Les modèles de mails sont renseignés, mais aucune opération d'envoi n'est effectuée par le script.

Informations publiques utilisées pour la couleur, le nom et les adresses du club : [site du club](https://www.usivryfoot.com/), [Ville d'Ivry](https://www.ivry94.fr/24-2454/fiche/football-national-3-us-ivry-foot-torcy-us.htm), [Annuaire des entreprises](https://annuaire-entreprises.data.gouv.fr/entreprise/532260130). Le niveau sportif, les tarifs, le budget et les effectifs générés ne constituent pas des informations officielles.

## Production

Ce fichier est volontairement **interdit en PROD** : il emploie le mot de passe de recette commun. Il peut être versionné et intégré à la branche de production, mais ne doit pas être exécuté par une migration CI/CD ou au démarrage de l'API. Une éventuelle installation de démonstration PROD nécessitera une version validée avec secrets fournis hors Git, identifiants distincts et contrôle explicite de la destination. Ne pas supprimer simplement le garde-fou de base.
