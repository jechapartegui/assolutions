-- Sécurité d'environnement, distincte de l'anonymisation des données métier.
-- À exécuter uniquement sur PREPROD contrôlée, dans la transaction de restauration.
DO $$
DECLARE col text;
BEGIN
  IF to_regclass('public.project') IS NOT NULL THEN
    FOR col IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='project' AND column_name IN ('helloasso_organization_slug','helloasso_client_id','helloasso_client_secret_enc','helloasso_verified_at')
    LOOP
      EXECUTE format('UPDATE public.project SET %I=NULL',col);
    END LOOP;
    IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='project' AND column_name='paiement_mode') THEN
      UPDATE public.project SET paiement_mode='MANUEL';
    END IF;
  END IF;
  IF to_regclass('public.mail_account') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='mail_account' AND column_name='password_enc') THEN
    UPDATE public.mail_account SET password_enc='DISABLED_PREPROD', host='127.0.0.1', port=1;
  END IF;
END $$;
