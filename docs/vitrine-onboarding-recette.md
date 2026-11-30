# Vitrine et création d'espace club

## Activation contrôlée
L'API de création publique est désactivée par défaut. Pour la recette, définir ONBOARDING_PUBLIC_ENABLED=true dans le backend de préproduction. Le endpoint est limité à 5 tentatives par heure et par IP (limiteur existant en mémoire). Ne pas ouvrir en production avant la recette et la validation du dispositif anti-abus et du coût serveur. Le compte reste inactif avant confirmation par email, le projet est privé. Aucune migration SQL requise par cette évolution.

## Vérifications
- Builds front et back préprod ; vérifier public/index.html, public/vitrine.css, public/brand.png, conditions/index.html et confidentialite/index.html dans le build.
- Contrôler /public/ sans connexion, les liens d'ancre, le responsive, le logo, les textes en mode clair et les liens légaux en bas de page. Vérifier /fr/login inchangé.
- Création désactivée : soumission refusée proprement. Avec la variable activée, utiliser une adresse de test et vérifier la réception de l'email, l'activation et le rôle ADMIN.
- Vérifier qu'un compte non activé et un utilisateur non administrateur ne peuvent accéder à l'assistant ni aux API d'administration.
- Créer lieu, saison active (inscriptions fermées), groupe ; recharger entre chaque étape et contrôler la progression et le projet courant.
- Inviter un ou deux professeurs depuis l'assistant (nom, prénom, adresse email nouvelle), vérifier la création atomique compte/personne/professeur, l'activation et les droits. Vérifier le refus d'une adresse déjà connue, et le retour aux écrans existants. Le modèle ne prévoit qu'un compte propriétaire administrateur par projet ; aucune délégation de ce rôle n'est ajoutée ici. Les contrats, mails, banque et tarifs sont facultatifs au démarrage.
- Revenir au centre de pilotage, ajouter un cours puis une séance et vérifier le contexte de la saison active.
- Vérifier qu'un club existant peut toujours accéder à son centre de pilotage sans obligation de repasser dans l'assistant.
- Tester adresse déjà utilisée, mot de passe faible, erreur réseau, limite de tentatives et absence de fuite de données entre clubs.
- Avant ouverture publique : formaliser la licence open source, le dispositif de signalement et le cadre d'hébergement/contribution. Les textes légaux existants restent inchangés, à relire pour l'ouverture multi-clubs.

## Consolidation : réutilisation des écrans natifs
- Les cartes de progression ouvrent Projet, Lieux, Saisons, Groupes, Adhérents, Professeurs et Contrats ; aucun formulaire métier n’est dupliqué dans l’assistant.
- Le premier lieu, la première saison ou le premier groupe ouvrent automatiquement la création native si le référentiel est vide. La saison créée depuis l’assistant propose les inscriptions fermées ; utiliser le bouton natif « Définir comme active » après sauvegarde.
- Revenir par le bouton « Retour à l’assistant de configuration » ; contrôler le recalcul des étapes et le rafraîchissement de la saison active avant les groupes. Les professeurs sont créés via personne/compte, professeur puis contrat de saison.
- Tester /public et /public/, /fr/demarrer, /confidentialite et /conditions ; vérifier le chargement de /as-ui.css ainsi que le rendu PC/mobile. Le centre de pilotage utilise les mêmes primitives CSS.
