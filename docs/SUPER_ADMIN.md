# Fix 130 — Super Admin Assolutions

Les espaces distants envisagés : `https://preprod.assolutions.club/super-admin` et `https://assolutions.club/super-admin`. Aucun lien dans le menu normal. L'API `/api/super-admin` n'accepte **pas** le JWT normal. Aucun mot de passe, token, secret OAuth ou connexion DB ne doit être committé. Désactivé côté serveur par défaut.

## Portée de cette version

- Authentification indépendante : mot de passe aléatoire (hash scrypt N=131072, cohérent avec le code auth existant), TOTP, limitation persistante des essais, anti-rejeu TOTP, session opaque en mémoire 30 minutes, logout, réauthentification ponctuelle avant chaque écriture. Une connexion remplace la précédente. Reconnecter après redémarrage/refresh. Si plusieurs instances back sont utilisées, configurer affinité de session ou déplacer le stockage des sessions vers un service dédié avant activation.
- Tableau de bord DB/processus, estimations de volume/lignes ; explorateur universel pour les tables/colonnes explicitement autorisées, recherche, tri, pagination, structure, relations, index et droits, export page/résultat CSV/JSON, duplication de ligne et import JSON par lot, ajout/modification/suppression groupée par clés primaires ; vérification d'intégrité (index invalides, contraintes non validées, doublons login).
- Console SELECT/WITH en transaction READ ONLY ; un maximum de 500 lignes et 2 Mo. DML INSERT/UPDATE/DELETE (sans RETURNING) en lots JSON (1 à 20) ; aperçu EXPLAIN sans ANALYZE, ticket lié à la session (5 minutes, usage unique), libellé de confirmation de l'environnement, réauthentification et transaction atomique. Maximum 1 000 lignes **directement** modifiées ; cascades/triggers non comptés. Ne pas traiter des opérations sensibles sans sauvegarde. Les scripts ne peuvent pas exécuter de DDL, SET ROLE, COMMIT explicite, shell ou copie de fichier. SQL propriétaire / migrations complexes : commande locale de la section suivante.
- Favoris et journal persistants isolés du schéma `public`. Empreintes des instructions dans l'audit, pas leur contenu ni les paramètres. Ne pas mettre de PII/secrets dans les favoris. Diagnostics et exécution explicite de la synchronisation Google et renvoi de réinitialisation de mot de passe (services métier existants, effets externes non transactionnels, Google peut notifier même si sendUpdates=none). Désactivés par défaut.
- Les écritures SQL **contournent** les règles de gestion NestJS : elles ne déclenchent pas automatiquement les services, mails, recalculs et synchronisations. Les droits de colonne, contraintes et triggers PostgreSQL restent en place. Ne pas réutiliser SQL brut pour un parcours d'inscription ou un paiement réel sans contrôle métier.

## Recette sur le PC développeur (LOCAL uniquement, avant PREPROD)

Préparer la base AsSolutions locale habituelle. Le contrôle affiche le motif précis d’un refus (hôte, nom de base, identifiants absents ou paramètres) sans afficher le mot de passe ni l’URL complète. Le fichier `apps/assolutions-back/.env.local` doit avoir `APP_ENV=local`, `NODE_ENV=development` et une `DATABASE_URL` vers `localhost`, `127.0.0.1` ou `::1` (par exemple la base `assolution-db`, `assolutions-db` ou `assolutions_db`). Aucune connexion Render n'est utilisée. Les noms PROD/PREPROD et les paramètres de redirection sont refusés ; la base réellement connectée est contrôlée.

Depuis la racine du dépôt, sur PowerShell :

```powershell
npm run db:super-admin:local:check
npm run db:super-admin:local:setup
npm start
```

- **check** : aucun changement ; vérifie le serveur et le schéma.
- **setup** (une seule fois, confirmation `CONFIGURER_LOCAL`) : crée le schéma privé et le rôle technique sur la base de développement. Un mot de passe aléatoire **temporaire**, affiché une seule fois, est à conserver localement. Le hash, le secret TOTP et la connexion du rôle de recette sont dans `apps/assolutions-back/.env.super-admin.local` (ignoré par Git, chargé automatiquement par le back lors du démarrage normal si la configuration correspond à la base locale). Aucun mot de passe en clair enregistré dans ce fichier. Ne pas partager les valeurs ni les réutiliser à distance. Le choix du coffre et des secrets définitifs reste à arbitrer. Après une restauration locale, relancer setup avec le même fichier pour actualiser les droits. Si le rôle existe sans son fichier, ne pas supprimer ni renouveler à l'aveugle.
- **Si `42501` / droits insuffisants** : le compte de l'application n'est pas nécessairement administrateur PostgreSQL. Lancer `npm run db:super-admin:local:setup-admin`. Après confirmation `CONFIGURER_LOCAL`, saisir le nom du super-utilisateur PostgreSQL de **cette instance locale** (souvent `postgres`), puis son mot de passe à saisie masquée. Le lanceur réutilise exclusivement l'hôte, le port et la base locale vérifiés ; ces identifiants administrateur ne sont ni enregistrés, ni passés à l'application. Le compte du back conserve ses droits existants et reçoit uniquement les permissions nécessaires sur les trois tables privées et la séquence d'audit. Aucun CREATEROLE ni SUPERUSER ne lui est accordé. Utiliser de nouveau cette commande si des droits doivent être actualisés après un restore. Le contrôle affiche le rôle applicatif et ses capacités de création ; les échecs SQL indiquent l'étape sans dévoiler le SQL ni des secrets.
- **start** : `npm start` (ou `npm run start:local`) démarre le back et le front habituels. Ouvrir `http://localhost:2211/super-admin`. Si le fichier de recette existe et correspond à la base configurée, le portail Super Admin est automatiquement activé avec les écritures locales ; les actions externes Super Admin restent désactivées par défaut. Les paramètres explicites conservent leur priorité ; `SUPER_ADMIN_ENABLED=false` désactive le portail. Aucun changement de `.env.local` ni des paramètres habituels de mail, calendrier ou HelloAsso. Le serveur API ne s'écoute que sur localhost lorsque le portail est activé. Si la recette est absente ou incompatible, l'application normale démarre et le portail reste fermé par défaut. La commande facultative `npm run start:super-admin:local` impose en plus les réglages stricts de recette (mail sandbox, Google désactivé, etc.) sans changer les fichiers.
- **OTP de recette** : dans un deuxième terminal, exécuter `npm run db:super-admin:local:otp`. Le code à 6 chiffres est valable jusqu'à son renouvellement ; attendre le code suivant pour une opération nécessitant une nouvelle authentification. Aucun besoin d'enrôler un authentificateur personnel pour les premiers tests.

Tester le tableau de bord, les tables, les requêtes `SELECT`, les imports/exports, les favoris, les contrôles d'intégrité et l'aperçu puis l'exécution des écritures sur des données locales (ex. `SELECT id,nom FROM public.project LIMIT 10`). Les actions qui envoient des mails ou synchronisent un calendrier ne sont pas exécutables dans cette recette. Ne pas utiliser la base locale comme copie de production non anonymisée. En fin de test : Ctrl+C. Aucune opération sur PREPROD/PROD.

Si le contrôle indique que PUBLIC a CREATE sur le schéma public (notamment PostgreSQL <= 14), vérifier les privilèges sur la **seule base locale** ; le script refuse de modifier implicitement les droits des autres rôles. Une base locale disposant d'un schéma applicatif à jour est nécessaire. Le schéma privé et les droits techniques sont créés transactionnellement.

## Installation distante contrôlée (ultérieure, après validation LOCAL)

Même code, même frontend, même backend et même base applicative par environnement. Aucun service Render supplémentaire ni fichier de recette locale à déployer. Le portail sera activé sur le service backend existant par ses variables d'environnement, avec un rôle PostgreSQL dédié et des secrets distincts par environnement. Le fichier local n'est jamais chargé en PREPROD/PROD.

Prérequis : `.env.local` du back avec `DATABASE_PREPROD`, `DATABASE_PROD`, coordonnées de contrôle indépendantes `PREPROD_EXPECTED_DATABASE`, `PREPROD_EXPECTED_HOST_FRAGMENT`, idem `PROD` (déjà gérées par `npm run db:setup`). Connexion extérieure TLS vérifiée. Ne pas partager les URLs. `npm ci`.

1. `node scripts/super-admin-setup.cjs preprod --check` : contrôle de la cible. Aucune modification.
2. Sauvegarder la base. `node scripts/super-admin-setup.cjs preprod --apply` : confirmation interactive, migration du schéma privé, création du rôle PostgreSQL `assolutions_superadmin` sans superuser, CREATEROLE, CREATEDB, réplication ou BYPASSRLS, sans appartenance ni accès au journal. Le script donne **sur le terminal local uniquement** un mot de passe aléatoire, le secret TOTP à saisir dans Authenticator (SHA1, 6 chiffres, 30 secondes) et les valeurs des variables Render. Les conserver dans un gestionnaire de mots de passe et fermer le terminal. Le schéma public doit refuser CREATE au rôle technique, et aucune fonction SECURITY DEFINER publique ne doit lui être accessible. Si la DB refuse la création du rôle, arrêter et revoir les privilèges avec l'exploitant.
3. Dans les variables du service back PREPROD saisir `SUPER_ADMIN_TARGET=preprod`, `SUPER_ADMIN_PASSWORD_HASH`, `SUPER_ADMIN_TOTP_SECRET`, `SUPER_ADMIN_DATABASE_URL` (rôle dédié sur la même instance que `DATABASE_URL`, connexion TLS vérifiée ; domaine externe Render accepté pour la même instance), `SUPER_ADMIN_ENABLED=false`, `SUPER_ADMIN_WRITE_ENABLED=false`, `SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED=false`. Ne jamais utiliser le DB owner en tant que rôle technique. Aucun secret ne doit être transmis au front.
4. Déployer back et front PREPROD, ouvrir l'URL et vérifier qu'en l'absence de configuration l'API répond 404. Activer `SUPER_ADMIN_ENABLED=true`, redéployer, tester connexion/TOTP, données et refus d'une action d'écriture. Puis activer temporairement les écritures, valider TEST de rollback et une modification sur données de recette. Avant d'activer les actions externes, vérifier Google PREPROD et `MAIL_SANDBOX=true`. Vérifier le refus d'un JWT normal, du rejeu TOTP, d'un ticket expiré, d'une confirmation PROD sur PREPROD et accès au schéma privé. Revue indépendante de sécurité avant ouverture publique.
5. Répéter **séparément** sur PROD uniquement après recette, avec `prod` et secrets différents. Écritures et actions externes OFF par défaut. Désactivation immédiate via variables puis redéploiement.
6. Après restauration manuelle PREPROD, `node scripts/super-admin-setup.cjs preprod --refresh-grants` (confirmation) restaure les privilèges et invalide les sessions. Le cron Render exclut `super_admin` du dump PROD et actualise les droits après restauration/anonymisation. Déployer aussi la nouvelle version du cron **avant activation PROD** pour qu'il ne copie jamais les favoris et le journal privés. Si un refresh échoue le mode maintenance reste actif ; diagnostiquer puis actualiser les grants. Après toute nouvelle table, revoir explicitement la liste des autorisations, ne pas grant global.

## Exécution de scripts versionnés PREPROD / PROD

Web : dans SQL / Scripts saisir un tableau JSON de DML, prévisualiser et confirmer sur l'environnement affiché. Exemple bénin de recette : `["UPDATE public.seance SET nom=nom WHERE seance_id=-1"]` (adapter le nom de table/PK au schéma). Cela ne remplace pas un lancement de script DDL.

PC : pour les migrations `.sql` suivies par Git dans `database/migrations` ou `scripts/migrations` :

```powershell
node scripts/super-admin-run-sql.cjs preprod database/migrations/20261218_super_admin.sql --plan
node scripts/super-admin-run-sql.cjs preprod database/migrations/20261218_super_admin.sql --apply
# Après sauvegarde et recette PREPROD :
node scripts/super-admin-run-sql.cjs prod database/migrations/20261218_super_admin.sql --plan
node scripts/super-admin-run-sql.cjs prod database/migrations/20261218_super_admin.sql --apply
```

La commande --plan vérifie fichier/cible/hash, sans SQL exécuté. --apply demande la cible et l'empreinte dans la confirmation, vérifie la base connectée et exécute le fichier tel quel. Elle ne promet pas de rollback si le script valide lui-même des transactions ; contrôler le contenu avant lancement. La migration Super Admin est déjà appliquée par --apply de la commande de configuration, ne la rejouer que si nécessaire. Pour les backups et restaurations utiliser les scripts `npm run db:backup:prod`, `npm run db:prod-to-preprod:plan`, etc. existants. Aucun shell/clé Render dans l'application web.

## Recette et suite

`npm run build:back`, puis `npm run db:test:super-admin`, `npm run security:check`, builds front PREPROD et PROD. Au-delà des droits génériques, les opérations de fusion/dédoublonnage complexes, impersonation et révocation des JWT normaux, duplication/import de projet complet, réconciliation HelloAsso/FFRS et envoi mail arbitraire, restauration sélective, gestion des feature flags et automatisations Render doivent être développées avec des commandes métier explicites et font l'objet de compléments. Aucun contrôle fictif n'est affiché. Ne pas activer en production sans test réel des rôles et des fonctionnalités en PREPROD.
