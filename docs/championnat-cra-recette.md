# Recette — Championnat par calendrier et corrections des CRA

## Championnat
- Depuis Envoi de mails > Championnat, vérifier les calendriers actifs de la saison consultée, y compris historique.
- Sélectionner un calendrier contenant des séances avant et après la plage habituelle : toutes les séances rattachées doivent apparaître, dans l’ordre chronologique, sans doublon.
- Vérifier le nom du championnat prérempli, le modèle existant, les dates, les lieux, les heures et les liens de présence dans le brouillon. Contrôler l’audience manuellement avant tout envoi.
- Changer de calendrier : anciennes séances, audience et brouillons invalidés. Calendrier vide : pas de validation. Contrôler aussi convocation/annulation/relance inchangées.

## CRA
- Ouvrir un CRA SOUMIS. Modifier quantité et taux, supprimer une ligne, ajouter une séance et une prestation (dont réduction). Le total prévisionnel change ; annuler doit laisser les données soumises intactes.
- Enregistrer et renvoyer : vérifier les lignes et le total en base, le retour BROUILLON, le commentaire visible côté professeur, le mail et la resoumission avant validation.
- Vérifier les garde-fous : CRA d’un autre projet, non-admin, CRA déjà validé/facturé, id de ligne hors CRA, montant invalide, séance en double, modification concurrente, retour sans modification. Les corrections sont transactionnelles ; aucun flux financier n’est créé au renvoi.
- Tester un échec SMTP : le CRA reste renvoyé et un avertissement indique que la notification a échoué.
- Tester également le circuit professeur normal et la validation/facturation après resoumission.

- Ouvrir un CRA soumis : édition directement active. Modifier également date, type et libellé d’une ligne manuelle ; les métadonnées des séances liées restent celles du référentiel. Le taux proposé pour un ajout de séance reprend le taux horaire du professeur.
- Corriger puis « Enregistrer et valider le CRA corrigé » : vérifier l’enregistrement atomique des lignes et du total, statut VALIDE_CLUB, notification avec total corrigé, et disponibilité du dépôt de facture côté professeur sans nouvelle soumission. Aucun flux créé à ce stade. Vérifier également l’annulation des corrections, la validation sans correction et le renvoi en brouillon.
- Simuler un deuxième administrateur avec une ancienne version, une tentative de changer les métadonnées d’une séance liée et une erreur d'envoi de notification : contrôler les refus et l’état réellement enregistré.

## Préremplissage par le club
- Ouvrir un CRA existant BROUILLON : mêmes champs éditables que SOUMIS. Ajouter/supprimer séances, prestations, frais, réductions ; modifier heures, taux, métadonnées manuelles et commentaire. Enregistrer le brouillon : statut inchangé, total mis à jour, pas de mail, de facture ou de flux financier. Le professeur retrouve les lignes et peut les compléter puis soumettre.
- Tester l’édition simultanée : ouvrir le même brouillon dans les deux espaces, enregistrer côté club puis essayer de modifier ou soumettre depuis l’ancien écran professeur ; contrôler le refus CRA_CHANGED_RELOAD et la reprise après rechargement. Répéter en sens inverse. Les écritures et soumission partagent le verrou CRA. Les anciens clients sans version restent compatibles côté professeur.
- Vérifier que l’API de sauvegarde brouillon refuse les CRA soumis, validés ou facturés, les utilisateurs non-admin et les autres projets. Aucun changement de schéma nécessaire. Le circuit SOUMIS reste inchangé.
