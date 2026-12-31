# Fix 149 — Référentiel Data ES (France)

Source : [Ministère chargé des Sports – Data ES](https://equipements.sports.gouv.fr/explore/assets/data-es/), Licence Ouverte 2.0. Recherche publique via l'API Explore v2.1, sans clé, limitée aux champs sportifs et géographiques (pas de données de déclarants). Pas d'import national : recherche à la demande. Les données déclarées ne constituent pas une réservation ni une garantie de disponibilité.

## Livraison

1. Sauvegarder la base cible habituelle et vérifier l'environnement (local, PREPROD puis PROD).
2. Exécuter **avant le nouveau backend** le script `database/migrations/20261231_fix149_data_es.sql` dans cette base. Il est transactionnel, réexécutable, avec attente de verrou limitée à 5 s. Contrôler que les deux colonnes sont nullable et que l'index existe.
3. Démarrer / livrer le backend puis le front. Les anciens clients restent compatibles avec les deux colonnes. Ne pas supprimer celles-ci pour revenir à l'ancien backend.
4. Si l'API nationale ne répond pas, le mode manuel demeure possible et les données déjà enregistrées restent visibles.

## Modèle

- `public.lieu.data_es_id` : identifiant équipement national (distinct de l'installation).
- `public.lieu.data_es` : instantané JSONB normalisé, horodaté ; vérification par le serveur à l'enregistrement du lien.
- Index unique partiel projet/référence ; autre projet autorisé, lieux manuels en nombre libre.
- Le nom et l'adresse locaux existants restent prioritaires. À la création, le sélecteur remplit les champs vides. Actualiser ne change ni ces champs ni les cours/séances liés. Dissocier efface uniquement le lien et l'instantané. La copie d'un lieu reste manuelle.

## Recette fonctionnelle

- Lieu > Créer > Rechercher un équipement : « Gosnat », « Ivry-sur-Seine » ; choisir le gymnase E002I940410031. Vérifier l'adresse, les dimensions, le détail et le lien de source ; enregistrer et rouvrir.
- Lieu existant : sélectionner un équipement (Dulcie E002I940410011), vérifier que le nom et l'adresse personnalisés ne changent pas. Enregistrer et vérifier les cours/séances liés.
- Une deuxième fiche du même projet ne peut pas reprendre une référence utilisée ; un autre projet le peut.
- Actualiser en lecture ; modifier le nom local, sauvegarder ; vérifier qu'une actualisation ne l'écrase pas.
- Dissocier et sauvegarder ; vérifier que le lieu et toutes ses relations demeurent.
- Couper l'accès à Data ES : message compréhensible, saisie manuelle utilisable, instantané existant conservé.
- Création d'un projet : activer le premier lieu, rechercher et sélectionner un équipement, vérifier sa création lors de l'initialisation. Vérifier également l'ancien formulaire minimal.
- Vérifier les langues FR/EN, le mode sombre et l'affichage Android / desktop.
