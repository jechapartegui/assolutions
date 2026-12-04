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
