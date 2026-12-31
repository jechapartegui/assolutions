-- Fix 149 : à exécuter sur la base de l'environnement visé AVANT de livrer le backend.
-- Les lieux existants, leurs identifiants et leurs rattachements restent inchangés.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.lieu ADD COLUMN IF NOT EXISTS data_es_id varchar(32);
ALTER TABLE public.lieu ADD COLUMN IF NOT EXISTS data_es jsonb;

-- Une référence nationale au maximum par projet. Le même équipement peut être
-- utilisé par plusieurs associations ; NULL reste possible pour tout lieu manuel.
CREATE UNIQUE INDEX IF NOT EXISTS uq_lieu_project_data_es_id
  ON public.lieu(project_id, data_es_id) WHERE data_es_id IS NOT NULL;

COMMENT ON COLUMN public.lieu.data_es_id IS 'Identifiant national de l’équipement Data ES ; null si lieu manuel';
COMMENT ON COLUMN public.lieu.data_es IS 'Instantané public Data ES, sélection de caractéristiques, dates de source et de récupération';
COMMIT;

-- Contrôle après exécution (aucune donnée nominative).
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'lieu' AND column_name IN ('data_es_id','data_es')
ORDER BY column_name;
SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'lieu' AND indexname = 'uq_lieu_project_data_es_id';
