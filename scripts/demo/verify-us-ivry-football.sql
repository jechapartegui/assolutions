-- Lecture seule : bilan de la démonstration ; aucun identifiant numérique à modifier.
-- À lancer après le COMMIT du seed (ou sur n'importe quelle base pour lire son état).
WITH p AS (SELECT * FROM public.project WHERE login='foot-demo.club@example.invalid'),
s AS (SELECT s.* FROM public.saison s JOIN p ON p.id=s.project_id WHERE s.active)
SELECT p.id AS projet_id,p.nom,s.id AS saison_id,s.nom AS saison,s.date_debut,s.date_fin,
 p.public AS projet_public,p.paiement_mode,
 (SELECT login FROM public.compte c WHERE c.id=p.compte) AS administrateur,
 (SELECT count(*) FROM public.login_project lp WHERE lp.project_id=p.id) AS comptes,
 (SELECT count(*) FROM public.inscription_saison i WHERE i.saison_id=s.id AND i.active) AS adherents,
 (SELECT count(*) FROM public.groupes g WHERE g.saison_id=s.id) AS groupes,
 (SELECT count(*) FROM public.cours c WHERE c.saison_id=s.id) AS cours,
 (SELECT count(*) FROM public.seance se WHERE se.saison_id=s.id AND se.type_seance='ENTRAINEMENT') AS entrainements,
 (SELECT count(*) FROM public.seance se WHERE se.saison_id=s.id AND se.type_seance='MATCH') AS matchs,
 (SELECT count(*) FROM public.seance se WHERE se.saison_id=s.id AND se.type_seance='EVENEMENT') AS evenements,
 (SELECT count(*) FROM public.seance se WHERE se.saison_id=s.id AND se.date_seance<CURRENT_DATE) AS seances_passees,
 (SELECT count(*) FROM public.seance se WHERE se.saison_id=s.id AND se.date_seance>=CURRENT_DATE) AS seances_a_venir,
 (SELECT count(*) FROM public.calendrier ca WHERE ca.saison_id=s.id AND (ca.google_calendar_id IS NOT NULL OR ca.statut_synchro<>'LOCAL_ONLY')) AS calendriers_non_locaux,
 (SELECT count(*) FROM public.souscription su WHERE su.saison_id=s.id AND su.helloasso_checkout_intent_id IS NOT NULL) AS references_helloasso,
 (SELECT count(*) FROM public.cra c WHERE c.saison_id=s.id) AS cra,
 (SELECT count(*) FROM public.budget_scenario b WHERE b.saison_id=s.id) AS budgets
FROM p LEFT JOIN s ON s.project_id=p.id;
