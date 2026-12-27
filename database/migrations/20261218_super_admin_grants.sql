-- Fix 130: explicit least-privilege grants. Run as database owner after creating
-- LOGIN role assolutions_superadmin; no password is stored in this file.
-- This is intentionally a bounded set of application tables. Re-review when adding tables.
BEGIN;
DO $grant$
DECLARE
  target_role constant text := 'assolutions_superadmin';
  t record; cols text; writes text; seq record;
  readable constant text[] := ARRAY['addinfo','budget_ligne','budget_scenario','calendrier','calendrier_evenement','calendrier_groupe','classe_comptable','code_promo','code_promo_tarif','compte','contrat_prof','cours','cours_professeur','cra','cra_ligne','dossier_personne_saison','exigence_dossier','exigence_dossier_portee','facture_prof','flux_financier','groupe_tarif_inscription','groupes','inscription_saison','inscription_seance','lien_groupe','lieu','login_project','mail_project','note','operation','personne','professeur','project','reponse_exigence_dossier','representant_legal','saison','seance','seance_professeur','souscription','souscription_personne','souscription_personne_groupe','stock','tarif_inscription'];
  writeable constant text[] := ARRAY['addinfo','budget_ligne','budget_scenario','calendrier','calendrier_evenement','calendrier_groupe','classe_comptable','code_promo','code_promo_tarif','contrat_prof','cours','cours_professeur','cra','cra_ligne','exigence_dossier','exigence_dossier_portee','facture_prof','flux_financier','groupe_tarif_inscription','groupes','inscription_saison','inscription_seance','lien_groupe','lieu','personne','professeur','representant_legal','saison','seance','seance_professeur','stock','tarif_inscription'];
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=target_role) THEN RAISE EXCEPTION 'Role assolutions_superadmin absent'; END IF;
  IF EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=target_role AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls OR EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid))) THEN RAISE EXCEPTION 'Role dedie excessivement privilegie'; END IF;
  IF has_schema_privilege(target_role,'public','CREATE') OR has_schema_privilege(target_role,'super_admin','USAGE') THEN RAISE EXCEPTION 'Role dedie non isole des schemas (verifier PUBLIC CREATE/USAGE)'; END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I',current_database(),target_role);
  EXECUTE format('GRANT USAGE ON SCHEMA public TO %I',target_role);
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I',target_role);
  EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I',target_role);
  FOR t IN SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' LOOP
    -- Table-level REVOKE does not revoke column grants. Clear all old column grants first.
    SELECT string_agg(quote_ident(column_name),',') INTO cols FROM information_schema.columns WHERE table_schema='public' AND table_name=t.table_name;
    IF cols IS NOT NULL THEN EXECUTE format('REVOKE SELECT (%1$s), INSERT (%1$s), UPDATE (%1$s), REFERENCES (%1$s) ON public.%2$I FROM %3$I',cols,t.table_name,target_role); END IF;
    IF NOT (t.table_name=ANY(readable)) THEN CONTINUE; END IF;
    SELECT string_agg(quote_ident(column_name),',') INTO cols FROM information_schema.columns
      WHERE table_schema='public' AND table_name=t.table_name
        AND data_type NOT IN ('bytea','json','jsonb','ARRAY','USER-DEFINED')
        AND column_name !~* '(password|passwd|secret|token|pepper|credential|private.?key|api.?key|refresh|access.?key|file_data|photo|iban|bic|medical|certificat|payload|raw_data|encrypted|_enc$)'
        AND (t.table_name <> 'project' OR column_name=ANY(ARRAY['id','nom','actif','public','date_debut','date_fin','activite','lang','couleur','login','compte','paiement_mode','helloasso_verified_at','date_creation','date_maj']))
        AND (t.table_name <> 'compte' OR column_name=ANY(ARRAY['id','login','actif','mail_actif','derniere_connexion','echec_connexion','mail_ko']))
        AND (t.table_name <> 'mail_project' OR column_name=ANY(ARRAY['id','project_id','nom','type','titre','sujet','actif','date_creation','date_maj']));
    IF cols IS NULL THEN CONTINUE; END IF;
    EXECUTE format('GRANT SELECT (%s) ON public.%I TO %I',cols,t.table_name,target_role);
    IF t.table_name=ANY(writeable) THEN
      SELECT string_agg(quote_ident(column_name),',') INTO writes FROM information_schema.columns
       WHERE table_schema='public' AND table_name=t.table_name AND is_generated='NEVER' AND is_identity='NO'
       AND quote_ident(column_name)=ANY(string_to_array(cols,',')) AND column_name <> 'id';
      IF writes IS NOT NULL THEN EXECUTE format('GRANT INSERT (%1$s), UPDATE (%1$s) ON public.%2$I TO %3$I',writes,t.table_name,target_role); END IF;
      EXECUTE format('GRANT DELETE ON public.%I TO %I',t.table_name,target_role);
      FOR seq IN SELECT DISTINCT pg_get_serial_sequence(format('public.%I',t.table_name),column_name) AS name FROM information_schema.columns WHERE table_schema='public' AND table_name=t.table_name LOOP
        IF seq.name IS NOT NULL THEN EXECUTE format('GRANT USAGE ON SEQUENCE %s TO %I',seq.name,target_role); END IF;
      END LOOP;
    END IF;
  END LOOP;
  -- Deliberately limited account/project operations. Credentials/new accounts use domain services.
  IF to_regclass('public.project') IS NOT NULL THEN EXECUTE format('GRANT UPDATE (nom,actif,public,date_debut,date_fin,activite,lang,couleur,compte) ON public.project TO %I',target_role); END IF;
  IF to_regclass('public.compte') IS NOT NULL THEN EXECUTE format('GRANT UPDATE (actif,mail_actif,echec_connexion,mail_ko) ON public.compte TO %I',target_role); END IF;
  -- Do not unknowingly expose elevated application functions to user-supplied SQL.
  IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege(target_role,p.oid,'EXECUTE')) THEN RAISE EXCEPTION 'Fonction SECURITY DEFINER accessible au role dedie : verifier privileges'; END IF;
END $grant$;
COMMIT;
