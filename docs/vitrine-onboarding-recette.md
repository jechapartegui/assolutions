# Vitrine, création de projet et centre de pilotage

## Variables et déploiement
- ONBOARDING_PUBLIC_ENABLED=true : autorise la création publique. Désactivée par défaut ; tester localement et en PREPROD avant toute ouverture PROD. Limite de 5 créations par heure et IP.
- HELLOASSO_PROJECT_ID : ID exact du projet propriétaire des identifiants HELLOASSO_CLIENT_ID, HELLOASSO_CLIENT_SECRET et HELLOASSO_ORGANIZATION_SLUG existants. À renseigner dans chaque environnement avant déploiement pour conserver le paiement intégré de ce projet. Aucun autre projet n'utilise ces identifiants. Sans ID, aucun checkout HelloAsso ne démarre ; les confirmations d'anciens paiements HelloAsso nécessitent la configuration correcte.
- Aucun secret de messagerie ou de paiement n'est demandé dans le formulaire public. L'email du club est l'adresse de correspondance du projet ; l'envoi utilise le SMTP AsSolutions.
- Aucune migration SQL.

## Recette
1. Créer un club (nom, activité, adresse de contact, téléphone facultatif, compte administrateur avec mot de passe obligatoire). Vérifier que le compte reste inactif avant activation et que le projet est privé. Les emails club et administrateur peuvent être identiques.
2. Activer le compte et vérifier l'arrivée sur /menu-admin. /onboarding redirige vers le centre de pilotage. Vérifier qu'un club déjà configuré retrouve son menu usuel.
3. Vérifier les sept modèles de mails initialisés. Sur un club existant, charger les champs vides sans écraser un sujet ou un corps personnalisé. Tester un mail de chaque type dans l'écran natif.
4. Créer lieu, saison (activer la saison et garder les inscriptions fermées pendant la configuration), groupe, compte de recette, tarif, séances. Revenir au menu et contrôler les indicateurs. Les modules nécessitant une saison ne sont pas ouverts tant qu'aucune saison n'est disponible. Les autres indicateurs restent des aides et non des garanties.
5. Le lien /creer-compte?project_id=X doit utiliser le bon projet et la bonne locale, fonctionner lorsque le projet est public, être refusé sinon. Publier depuis Projet uniquement après décision explicite ; ouvrir les inscriptions dans Saison lorsque les tarifs et les dossiers sont prêts.
6. Sans HelloAsso, soumettre une inscription payante : elle reste EN_ATTENTE_PAIEMENT / MANUAL_PENDING, sans encaissement ni flux financier. Le compte peut la retrouver ; une nouvelle demande concurrente est bloquée. Dans Suivi des inscriptions, vérifier le dossier puis confirmer le paiement réellement reçu (MANUAL_PAID) ou annuler et libérer les places. Vérifier inscriptions, groupes, notification et flux financier après confirmation, compte de recette associé aux tarifs. Vérifier qu'un non-admin et un autre projet ne peuvent traiter le dossier.
7. Sur le projet HelloAsso explicitement configuré, vérifier checkout sandbox, retour navigateur et webhook. Un nouveau club ne doit jamais pouvoir appeler le checkout de ce projet. Le paramétrage autonome de plusieurs comptes HelloAsso n'est pas implémenté : raccordement serveur contrôlé ; le paiement hors plateforme est utilisable en attendant.
8. Tester /public, /public/, /demarrer, /menu-admin, /confidentialite, /conditions, responsive et les deux builds. Vérifier les erreurs de saisie, mot de passe faible, compte ou email club en doublon, accès inter-projets.
9. Avant ouverture publique : formaliser licence, conditions multi-clubs, dispositif anti-abus et coût d'hébergement. La fonctionnalité de création autonome reste désactivée tant que ces points ne sont pas validés.
