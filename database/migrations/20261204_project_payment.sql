BEGIN;
ALTER TABLE project ADD COLUMN IF NOT EXISTS paiement_mode varchar(20);
ALTER TABLE project ADD COLUMN IF NOT EXISTS helloasso_organization_slug varchar(200);
ALTER TABLE project ADD COLUMN IF NOT EXISTS helloasso_client_id varchar(500);
ALTER TABLE project ADD COLUMN IF NOT EXISTS helloasso_client_secret_enc text;
ALTER TABLE project ADD COLUMN IF NOT EXISTS helloasso_verified_at timestamptz;
-- NULL : configuration historique non migrée. Les nouveaux clubs utilisent le mode manuel.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='project_paiement_mode_chk' AND conrelid='project'::regclass) THEN
 ALTER TABLE project ADD CONSTRAINT project_paiement_mode_chk CHECK (paiement_mode IN ('MANUEL','HELLOASSO'));
 END IF;
END $$;
COMMIT;
