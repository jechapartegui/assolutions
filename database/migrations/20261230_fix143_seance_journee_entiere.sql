-- Fix 143. À exécuter avant le déploiement backend, dans chaque base ciblée.
-- Les séances existantes restent horaires. Ne modifie ni durée ni minutes professeur.
BEGIN;
ALTER TABLE public.seance ADD COLUMN IF NOT EXISTS journee_entiere boolean NOT NULL DEFAULT false;

-- Synchronisation Google : le changement de mode horaire seul invalide l'événement.
-- Sur une base sans intégration calendrier, rien à installer.
DO $$
BEGIN
  IF to_regclass('public.calendrier') IS NOT NULL AND to_regclass('public.calendrier_evenement') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.fn_calendrier_seance_journee_entiere_dirty()
      RETURNS trigger LANGUAGE plpgsql AS $body$
      BEGIN
        IF NEW.calendrier_id IS NOT NULL AND NEW.journee_entiere IS DISTINCT FROM OLD.journee_entiere THEN
          UPDATE public.calendrier_evenement
             SET statut_synchro = 'PENDING', date_maj = now()
           WHERE calendrier_id = NEW.calendrier_id AND seance_id = NEW.seance_id
             AND statut_synchro NOT IN ('DELETE_PENDING','DELETED');
          UPDATE public.calendrier SET statut_synchro = 'PENDING', date_maj = now()
           WHERE id = NEW.calendrier_id;
        END IF;
        RETURN NEW;
      END; $body$
    $fn$;
    EXECUTE 'DROP TRIGGER IF EXISTS trg_calendrier_seance_journee_entiere_dirty ON public.seance';
    EXECUTE 'CREATE TRIGGER trg_calendrier_seance_journee_entiere_dirty AFTER UPDATE OF journee_entiere ON public.seance FOR EACH ROW EXECUTE FUNCTION public.fn_calendrier_seance_journee_entiere_dirty()';
  END IF;
END; $$;
COMMIT;
