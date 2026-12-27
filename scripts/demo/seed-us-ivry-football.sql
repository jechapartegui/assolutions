-- =====================================================================
-- ASSOLUTIONS | US IVRY FOOTBALL — DÉMONSTRATION AUTONOME
-- Installation manuelle HORS PROD via npm run db:demo:football ; PAS une migration de démarrage.
-- Ne réutilise ni projet, saison, propriétaire, compte bancaire ni tarif existants.
-- Club de démonstration isolé et privé, adresses personnelles fictives.
-- Les 643 nouveaux comptes de recette ont le mot de passe testAsso1234.
-- Aucune connexion externe, aucun envoi d'e-mail ni paiement réel.
-- Le lanceur confirme la cible dans la même transaction, puis vérifie avant COMMIT.
-- Pour une simulation : npm run db:demo:football -- --dry-run (séquences consommées).
-- =====================================================================
BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '180s';
SET LOCAL search_path = public, pg_temp;
SET LOCAL TIME ZONE 'Europe/Paris';
DO $$
DECLARE
 cible text := current_setting('assolutions.demo_target', true);
 attendue text := current_setting('assolutions.demo_expected_database', true);
 base text := lower(current_database());
BEGIN
 IF cible IS NULL OR cible NOT IN ('local','preprod','nonprod') OR attendue IS DISTINCT FROM current_database() THEN
   RAISE EXCEPTION 'Cible non confirmée : utiliser npm run db:demo:football (hors PROD).';
 END IF;
 IF base = 'assolutions' OR base ~ '(^|[-_])(prod|production)($|[-_])' THEN
   RAISE EXCEPTION 'Installation interdite en PROD : %', current_database();
 END IF;
 IF NOT (cible = 'local' AND base IN ('assolution-db','assolutions-db','assolutions_db'))
   AND base !~ '(^|[-_])(local|dev|development|test|testing|recette|demo|sandbox|staging|uat|preprod|preproduction|nonprod)($|[-_])' THEN
   RAISE EXCEPTION 'Nom de base non explicitement autorisé pour la démo : %', current_database();
 END IF;
END $$;
SELECT pg_advisory_xact_lock(5261218, 1000);
-- Refuser une seconde installation, sans modifier ou supprimer aucun projet existant.
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM public.project WHERE lower(login)='foot-demo.club@example.invalid' OR nom='US Ivry Football – Démo')
    OR EXISTS (SELECT 1 FROM public.compte WHERE lower(login) LIKE 'foot-demo.%@example.invalid') THEN
    RAISE EXCEPTION 'Démo Football déjà installée ou identifiants réservés utilisés : aucune modification.';
 END IF;
 IF (SELECT count(DISTINCT code) FROM public.classe_comptable WHERE project_id IS NULL AND actif AND lang='fr' AND code IN ('701','604','641','601','651/6582','741','707','624/625','616','613'))<>10 THEN
    RAISE EXCEPTION 'Plan comptable de référence incomplet : appliquer les migrations AsSolutions avant le seed.';
 END IF;
END $$;
-- Après une copie/restauration ou un import d'identifiants explicites, les séquences
-- peuvent être en retard. Ne réparer que les 32 séquences utilisées par cette démo.
-- La garde hors PROD et le contrôle de doublon ci-dessus restent obligatoires.
-- ALTER SEQUENCE RESTART est transactionnel, contrairement à setval.
DO $$
DECLARE
 cible_seq record;
 seq regclass;
 seq_increment bigint;
 seq_cache bigint;
 seq_cycle boolean;
 maximum bigint;
 valeur bigint;
 appelee boolean;
BEGIN
 FOR cible_seq IN SELECT * FROM (VALUES
    ('budget_ligne','id'),
    ('budget_scenario','id'),
    ('calendrier','id'),
    ('compte','id'),
    ('compte_bancaire','id'),
    ('contacts','id'),
    ('contrat_prof','id'),
    ('cours','id'),
    ('cours_professeur','id'),
    ('cra','id'),
    ('cra_ligne','id'),
    ('dossier_personne_saison','id'),
    ('flux_financier','id'),
    ('groupe_tarif_inscription','id'),
    ('groupes','id'),
    ('inscription_saison','id'),
    ('lien_groupe','id'),
    ('lieu','id'),
    ('login_project','id'),
    ('operation','id'),
    ('personne','id'),
    ('preuve_medicale','id'),
    ('project','id'),
    ('representant_legal','id'),
    ('saison','id'),
    ('seance','seance_id'),
    ('seance_professeur','id'),
    ('souscription','id'),
    ('souscription_evenement','id'),
    ('souscription_personne','id'),
    ('souscription_personne_groupe','id'),
    ('tarif_inscription','id')
 ) AS v(table_name,column_name) ORDER BY table_name,column_name
 LOOP
   seq := pg_get_serial_sequence(format('public.%I',cible_seq.table_name),cible_seq.column_name)::regclass;
   IF seq IS NULL THEN
     RAISE EXCEPTION 'Séquence absente : %.%',cible_seq.table_name,cible_seq.column_name;
   END IF;
   SELECT seqincrement,seqcache,seqcycle INTO seq_increment,seq_cache,seq_cycle
   FROM pg_sequence WHERE seqrelid=seq;
   IF seq_increment IS DISTINCT FROM 1 OR seq_cache IS DISTINCT FROM 1 OR seq_cycle IS DISTINCT FROM false THEN
     RAISE EXCEPTION 'Séquence non standard : % (incrément/cache/cycle)',seq;
   END IF;
   EXECUTE format('SELECT max(%I)::bigint FROM public.%I',cible_seq.column_name,cible_seq.table_name) INTO maximum;
   EXECUTE format('SELECT last_value, is_called FROM %s',seq) INTO valeur,appelee;
   IF maximum IS NOT NULL AND maximum >= valeur + (CASE WHEN appelee THEN 1 ELSE 0 END) THEN
     -- Bloquer uniquement les écritures sur la table à réparer et relire son état.
     EXECUTE format('LOCK TABLE public.%I IN SHARE ROW EXCLUSIVE MODE',cible_seq.table_name);
     EXECUTE format('SELECT max(%I)::bigint FROM public.%I',cible_seq.column_name,cible_seq.table_name) INTO maximum;
     EXECUTE format('SELECT last_value, is_called FROM %s',seq) INTO valeur,appelee;
     IF maximum IS NOT NULL AND maximum >= valeur + (CASE WHEN appelee THEN 1 ELSE 0 END) THEN
       EXECUTE format('ALTER SEQUENCE %s RESTART WITH %s',seq,maximum+1);
       RAISE NOTICE 'Séquence % réalignée : prochain ID %',seq,maximum+1;
     END IF;
   END IF;
 END LOOP;
END $$;
CREATE TEMP TABLE seed_context ON COMMIT DROP AS
WITH d AS (SELECT CURRENT_DATE AS today), y AS (
 SELECT today,extract(year FROM today)::int-CASE WHEN extract(month FROM today)<9 THEN 1 ELSE 0 END AS start_year FROM d
), b AS (
 SELECT *,make_date(start_year,9,1) season_start,make_date(start_year+1,8,31) season_end FROM y
)
SELECT *,season_start+((8-extract(isodow FROM season_start)::int)%7) AS first_monday,
 nextval(pg_get_serial_sequence('public.project','id'))::int project_id,
 nextval(pg_get_serial_sequence('public.saison','id'))::int saison_id,
 nextval(pg_get_serial_sequence('public.compte_bancaire','id'))::int bank_id FROM b;
CREATE TEMP TABLE seed_hash(n int PRIMARY KEY, h text) ON COMMIT DROP;
INSERT INTO seed_hash VALUES
  (1, 'scrypt$32768$8$1$efc84c479ab27fc01d9aa1615349252d$4531dd72a75e1a56638e7ded761bfeb7784a24faf62cebef9ac7fed661cae16263dc3f18dc1276dbf31e8ac1e8727c8dae4e508fc9ccd0adb95bf10fda18e8db'),
  (2, 'scrypt$32768$8$1$975d6b602cdff9e97b0172fe1360a6e0$85e0be9dd03e467ae64c7ad2baf5cc00d8e78e1f64552047488fd379385c16b52d545f3da5faa6e97231c05302e970ea388cb562aad24bb69ef658d5d76f929d'),
  (3, 'scrypt$32768$8$1$12c4b1a9fd8f8f819f8f12f46bb18fec$1a1e7d0b39ee97f0ce12524bdfd3b784b3982a95c2f93224dce69a05207ac770a14f5c62941915a6552fd2a4d8e5050e4ac6874c7f38449c662455cf185b449c'),
  (4, 'scrypt$32768$8$1$2b116bceb84590823243b3d1cdf7c202$be2d1dc745cf9ccee2de1e71e7cd938a23281a52d6a1c1a9342b0d180b48767951c55c7ae970816a8d01433b27bf1eee9a50f47966913cd02b1734de1c0df2d1'),
  (5, 'scrypt$32768$8$1$379db886c701d94e10820dca16c07ac8$304085efc1a9f0e2c4071799df24b6b0b22cd2665ac937a68bb8026361335d799ad0186c2526d190da86aa5f7d2ebc12e9327b4b1b97b7d06df58715e9f11605'),
  (6, 'scrypt$32768$8$1$40547494a2e8dcc574398bf4ee128979$3ab5eaa4fb15ac5c2ae787ca13c54a07c2ff31081bf47d81eac9fd3ec11edc4f78069fb5bada4fe470a448f1a42cc91d39c823c31287951d417fd3e622fc77d7'),
  (7, 'scrypt$32768$8$1$76ef5ab1a636067c193bb9e1f6f633a2$ae758296fd46d3dc24f00c4d3217ff488af5b31cef890de994f500cfd4636ea0d30614f0d7939163b0852a1600dd5186d4298ea7f51949b5b59f4783635d6b25'),
  (8, 'scrypt$32768$8$1$91c6d361153cc395127984be3a9f65ad$aed5eafa3e6dc10b42a603e3e61d3c2dd973a48c9a911f27a2b165a9ae5c2e61a0a3c96c0b6aee210a6c70812551824c44438ecf19dc156fdbb61dbabadbb325'),
  (9, 'scrypt$32768$8$1$79628f06f7efd32e90e500cafe441740$c87307340ade682d34cae58ffc1e02f936a79197ba428ecba13626087c4ac8a53ba61be1f1675adb693c2df3a1fb75382b437af0e239b4ad0bec59936b91cb0b'),
  (10, 'scrypt$32768$8$1$9612103c5389bcf23bd9ca6d511d021d$467befa15459aea2aa0fd146b7a91820ad7975c58f65e20a0ae8e337363a6ff1f7de2da4341613cfb3232fc8017acb52f7dfaac6eba284849a9e9cb644431913'),
  (11, 'scrypt$32768$8$1$1150b32b73000a219e06e942c05391b1$b74f79402cf75c068f8ce21698fe3259a7e6671773bbddcfaa2c04d7f4070334c0ba5079042bdfaef152723ea036b65f0a81c2eb3298d4ac627746b50b20cade'),
  (12, 'scrypt$32768$8$1$8412c542c1d16afb4e2decac1a30c633$5b7aaa69ad8aac7933c3f650cb31132338fa00002ee83e0b73c591adab842f19034a2adc5a5e0bd09f9f3a742d4aa670aea7aa05394452e648e92ccf5fb2bacb'),
  (13, 'scrypt$32768$8$1$d28fe3f3f9f760c9013f21163947879b$f156cd54c72f8bd0cd462eaa3bbeae79dc7bab49a81f60c60c0e552b3417487312ae05f0ba548e3fae72fc2addd9f8b77645da89c72832ae5a091819525d3884'),
  (14, 'scrypt$32768$8$1$4783918e023902b201aba4fd1a3dedaf$db339a2de40afc1c97fa4072721eb37092b83dc2e17c204376fdbd7b4f86bf9ad1ffaf5605e4dcd12ea7d36962f1a00af3878f737c049d237fe37b893ee0102a'),
  (15, 'scrypt$32768$8$1$1a16a4d2ad800db2c05fe49a36ee415e$999d0152c61c11bdeb1916e3d266fe308ec6e26a2f7f3ef789cb6aab5c47726ae35fac6f7ff60909d6e3c1065cbe20b520ca0f85a4e50a24ba177515d5506258'),
  (16, 'scrypt$32768$8$1$2d47b97a9f53dee988584060048c9127$f1428dc7e512bea06dca09905a5139ac80e08e29f576f55a1acc0fd8c5983fbb604c0f866c6875253ff4d39ad7a23554f51a102b7aa8df6c2563091f14d1922e');
-- Création du propriétaire AVANT le projet (modèle d'onboarding natif).
CREATE TEMP TABLE seed_admin ON COMMIT DROP AS
SELECT nextval(pg_get_serial_sequence('public.compte','id'))::int compte_id, 'foot-demo.admin.0001@example.invalid'::text login;
INSERT INTO public.compte(id,login,password,actif,mail_actif,echec_connexion,mail_ko,date_creation)
SELECT a.compte_id,a.login,h.h,true,true,false,false,c.season_start FROM seed_admin a CROSS JOIN seed_context c JOIN seed_hash h ON h.n=1+(a.compte_id%16);
-- Références publiques : https://annuaire-entreprises.data.gouv.fr/entreprise/532260130
-- https://www.usivryfoot.com/ ; usage de démonstration, sans affiliation ni données réelles.
INSERT INTO public.project(id,nom,actif,public,date_debut,date_fin,contact,adresse,activite,lang,couleur,login,password,paiement_mode,compte)
SELECT project_id,'US Ivry Football – Démo',true,false,season_start,(season_start+interval '10 years')::date,
 jsonb_build_object('Email','foot-demo.club@example.invalid','Phone',NULL,'contacts',jsonb_build_array(jsonb_build_object('Type','EMAIL','Value','foot-demo.club@example.invalid','Pref',true,'Diffusion',false))),
 jsonb_build_object('Street','17 rue Raspail','PostCode',94200,'City','Ivry-sur-Seine','Country','France'),
 'Football','fr','#BB1919','foot-demo.club@example.invalid','','MANUEL',(SELECT compte_id FROM seed_admin) FROM seed_context;
INSERT INTO public.saison(id,nom,active,project_id,date_debut,date_fin,tarif_avant_groupes,inscriptions_ouvertes)
SELECT saison_id,start_year||'-'||(start_year+1),true,project_id,season_start,season_end,false,true FROM seed_context;
INSERT INTO public.compte_bancaire(id,project_id,nom,type,info,actif)
SELECT bank_id,project_id,'Compte bancaire de démonstration','BANQUE','FICTIF : aucun IBAN, aucun compte bancaire réel',true FROM seed_context;
CREATE TEMP TABLE seed_tariff(n int PRIMARY KEY,id int,nom text,prix int) ON COMMIT DROP;
INSERT INTO seed_tariff SELECT n,nextval(pg_get_serial_sequence('public.tarif_inscription','id')),nom,prix FROM (VALUES
 (1,'Adhésion seniors N3 – Démo',30000),(2,'Adhésion école de football et jeunes – Démo',25000),(3,'Adhésion seniors et loisirs – Démo',35000)) v(n,nom,prix);
INSERT INTO public.tarif_inscription(id,saison_id,nom,prix_centimes,date_debut_validite,date_fin_validite,actif,ordre,compte_bancaire_id)
SELECT t.id,c.saison_id,t.nom,t.prix,c.season_start,c.season_end,true,t.n,c.bank_id FROM seed_tariff t CROSS JOIN seed_context c;
-- Modèles de mails neutres, sans mail_account et sans mail_record.
INSERT INTO public.mail_project(id,sujet_relance,mail_relance,sujet_annulation,mail_annulation,sujet_convocation,mail_convocation,sujet_essai,mail_essai,sujet_bienvenue,mail_bienvenue,sujet_serie_seance,mail_serie_seance,mail_vide)
SELECT project_id,'[DÉMO] Prochaines séances','<p>Bonjour, voici vos séances fictives.</p><ul>[[<li>{{DATE_SEANCE}} — {{SEANCE_NOM}} · {{HEURE_DEBUT}} · {{LIEU}} · {{PRESENT}} {{ABSENT}}</li>]]</ul>',
 '[DÉMO] Annulation {{SEANCE_NOM}}','<p>La séance fictive {{SEANCE_NOM}} est annulée.</p>',
 '[DÉMO] Convocation {{SEANCE_NOM}}','<p>Merci de confirmer votre présence à la séance fictive.</p><ul>[[<li>{{DATE_SEANCE}} — {{SEANCE_NOM}} · {{LIEU}} · {{PRESENT}} {{ABSENT}}</li>]]</ul>',
 '[DÉMO] Essai','<p>Confirmation de votre séance fictive.</p>',
 '[DÉMO] Bienvenue','<p>Bienvenue dans le club de démonstration AsSolutions.</p>',
 '[DÉMO] {{NOM_CHAMPIONNAT}}','<p>Calendrier fictif.</p><ul>[[<li>{{DATE_SEANCE}} — {{SEANCE_NOM}} · {{LIEU}} · {{PRESENT}} {{ABSENT}}</li>]]</ul>',
 '<p>Message de démonstration.</p>' FROM seed_context;

-- 1 / 40 équipes entièrement nouvelles. Années de naissance décalées selon la saison.
CREATE TEMP TABLE seed_team(n int PRIMARY KEY, nom text, categorie text, annee_min int, annee_max int, groupe_id int, adulte boolean, feminin boolean) ON COMMIT DROP;
INSERT INTO seed_team VALUES
  (1, 'U7 - Équipe A', 'U7', 2020, 2021, NULL, false, false),
  (2, 'U7 - Équipe B', 'U7', 2020, 2021, NULL, false, false),
  (3, 'U7 - Équipe C', 'U7', 2020, 2021, NULL, false, false),
  (4, 'U9 - Équipe A', 'U9', 2018, 2019, NULL, false, false),
  (5, 'U9 - Équipe B', 'U9', 2018, 2019, NULL, false, false),
  (6, 'U9 - Équipe C', 'U9', 2018, 2019, NULL, false, false),
  (7, 'U9 - Équipe D', 'U9', 2018, 2019, NULL, false, false),
  (8, 'U11 - Équipe A', 'U11', 2016, 2017, NULL, false, false),
  (9, 'U11 - Équipe B', 'U11', 2016, 2017, NULL, false, false),
  (10, 'U11 - Équipe C', 'U11', 2016, 2017, NULL, false, false),
  (11, 'U11 - Équipe D', 'U11', 2016, 2017, NULL, false, false),
  (12, 'U11 - Équipe E', 'U11', 2016, 2017, NULL, false, false),
  (13, 'U13 - Équipe A', 'U13', 2014, 2015, NULL, false, false),
  (14, 'U13 - Équipe B', 'U13', 2014, 2015, NULL, false, false),
  (15, 'U13 - Équipe C', 'U13', 2014, 2015, NULL, false, false),
  (16, 'U13 - Équipe D', 'U13', 2014, 2015, NULL, false, false),
  (17, 'U13 - Équipe E', 'U13', 2014, 2015, NULL, false, false),
  (18, 'U15 - Équipe A', 'U15', 2012, 2013, NULL, false, false),
  (19, 'U15 - Équipe B', 'U15', 2012, 2013, NULL, false, false),
  (20, 'U15 - Équipe C', 'U15', 2012, 2013, NULL, false, false),
  (21, 'U15 - Équipe D', 'U15', 2012, 2013, NULL, false, false),
  (22, 'U17 - Équipe A', 'U17', 2010, 2011, NULL, false, false),
  (23, 'U17 - Équipe B', 'U17', 2010, 2011, NULL, false, false),
  (24, 'U17 - Équipe C', 'U17', 2010, 2011, NULL, false, false),
  (25, 'U19 - Équipe A', 'U19', 2009, 2009, NULL, false, false),
  (26, 'U19 - Équipe B', 'U19', 2009, 2009, NULL, false, false),
  (27, 'U19 - Équipe C', 'U19', 2009, 2009, NULL, false, false),
  (28, 'U13 F - Équipe A', 'U13 F', 2014, 2015, NULL, false, true),
  (29, 'U13 F - Équipe B', 'U13 F', 2014, 2015, NULL, false, true),
  (30, 'U15 F - Équipe A', 'U15 F', 2012, 2013, NULL, false, true),
  (31, 'U15 F - Équipe B', 'U15 F', 2012, 2013, NULL, false, true),
  (32, 'U18 F - Équipe A', 'U18 F', 2009, 2010, NULL, false, true),
  (33, 'U18 F - Équipe B', 'U18 F', 2009, 2010, NULL, false, true),
  (34, 'Seniors - Nationale 3 (démo)', 'Seniors', 1987, 2007, NULL, true, false),
  (35, 'Seniors - Régional 2', 'Seniors', 1987, 2007, NULL, true, false),
  (36, 'Seniors - Départemental 1', 'Seniors', 1987, 2007, NULL, true, false),
  (37, 'Seniors - Départemental 3', 'Seniors', 1987, 2007, NULL, true, false),
  (38, 'Seniors F - Régional 1', 'Seniors', 1987, 2007, NULL, true, true),
  (39, 'Seniors F - District', 'Seniors', 1987, 2007, NULL, true, true),
  (40, 'Vétérans - Loisir', 'Vétérans', 1972, 1990, NULL, true, false);
UPDATE seed_team SET annee_min=annee_min+((SELECT start_year FROM seed_context)-2026), annee_max=annee_max+((SELECT start_year FROM seed_context)-2026);
UPDATE seed_team SET groupe_id=nextval(pg_get_serial_sequence('public.groupes','id')) WHERE groupe_id IS NULL;
INSERT INTO public.groupes(id,nom,saison_id,visible,naissance_avant,naissance_apres,limit_nb)
SELECT groupe_id,nom,(SELECT saison_id FROM seed_context),true,annee_min,annee_max,28 FROM seed_team;

-- 2 / 4 stades du club (adresses publiques) et 12 terrains fictifs.
-- Sources : https://www.usivryfoot.com/ et https://www.ivry94.fr/24-2454/fiche/football-national-3-us-ivry-foot-torcy-us.htm
-- Tous les créneaux et événements sont inventés ; aucun rendez-vous réel.
CREATE TEMP TABLE seed_ground(n int PRIMARY KEY, lieu_id int, nom text, rue text, ville text, postal text) ON COMMIT DROP;
INSERT INTO seed_ground VALUES
 (1,NULL,'Stade des Lilas','52 boulevard de Brandebourg','Ivry-sur-Seine','94200'),
 (2,NULL,'Stade Clerville','8 rue Lucien Selva','Ivry-sur-Seine','94200'),
 (3,NULL,'Stade Gournay','179 boulevard de Stalingrad','Ivry-sur-Seine','94200'),
 (4,NULL,'Stade Lénine','48 boulevard de Brandebourg','Ivry-sur-Seine','94200'),
 (5,NULL,'Complexe du Belvédère - terrain A [FICTIF]','5 voie fictive du Test','Ivry-sur-Seine','94200'),
 (6,NULL,'Complexe du Belvédère - terrain B [FICTIF]','6 voie fictive du Test','Ivry-sur-Seine','94200'),
 (7,NULL,'Terrain des Merisiers [FICTIF]','7 voie fictive du Test','Ivry-sur-Seine','94200'),
 (8,NULL,'Stade du Moulin Bleu [FICTIF]','8 voie fictive du Test','Ivry-sur-Seine','94200'),
 (9,NULL,'Stade Montbrume [FICTIF]','9 voie fictive','Ville Test','00000'),
 (10,NULL,'Stade Val-des-Ormes [FICTIF]','10 voie fictive','Ville Test','00000'),
 (11,NULL,'Stade du Bois-Lune [FICTIF]','11 voie fictive','Ville Test','00000'),
 (12,NULL,'Stade de Clairval [FICTIF]','12 voie fictive','Ville Test','00000'),
 (13,NULL,'Stade des Hautes-Rives [FICTIF]','13 voie fictive','Ville Test','00000'),
 (14,NULL,'Stade Rochebrise [FICTIF]','14 voie fictive','Ville Test','00000'),
 (15,NULL,'Stade des Sources Bleues [FICTIF]','15 voie fictive','Ville Test','00000'),
 (16,NULL,'Stade de Pont-des-Saules [FICTIF]','16 voie fictive','Ville Test','00000');
UPDATE seed_ground SET lieu_id=nextval(pg_get_serial_sequence('public.lieu','id'));
INSERT INTO public.lieu(id,project_id,nom,adresse,public)
SELECT lieu_id,(SELECT project_id FROM seed_context),nom,jsonb_build_object('Street',rue,'PostCode',postal,'City',ville,'Country','France')::text,false FROM seed_ground;

-- 3 / Comptes : 413 familles, 175 adultes, 40 encadrants, 14 candidats adultes et 1 administrateur dédié.
CREATE TEMP TABLE seed_account(kind text,n int,compte_id int,login text,PRIMARY KEY(kind,n)) ON COMMIT DROP;
INSERT INTO seed_account
SELECT kind,n,nextval(pg_get_serial_sequence('public.compte','id')),
       'foot-demo.'||kind||'.'||lpad(n::text,4,'0')||'@example.invalid'
FROM (SELECT 'famille'::text kind,n FROM generate_series(1,413) n
      UNION ALL SELECT 'joueur',n FROM generate_series(1,175) n
      UNION ALL SELECT 'coach',n FROM generate_series(1,40) n
      UNION ALL SELECT 'candidat',n FROM generate_series(1,14) n) x;
INSERT INTO seed_account SELECT 'admin',1,compte_id,login FROM seed_admin;
INSERT INTO public.compte(id,login,password,actif,mail_actif,echec_connexion,mail_ko,date_creation)
SELECT a.compte_id,a.login,h.h,true,true,false,false,(SELECT season_start FROM seed_context) FROM seed_account a JOIN seed_hash h ON h.n=1+(a.compte_id%16) WHERE a.kind<>'admin';
INSERT INTO public.login_project(login_id,project_id) SELECT compte_id,(SELECT project_id FROM seed_context) FROM seed_account;

-- 4 / Identités. Les frères/sœurs partagent réellement un compte familial.
CREATE TEMP TABLE seed_names(nom text[],masc text[],fem text[]) ON COMMIT DROP;
INSERT INTO seed_names VALUES(
 ARRAY['Martin','Bernard','Robert','Petit','Richard','Durand','Dubois','Moreau','Laurent','Simon','Michel','Lefebvre','Leroy','Roux','David','Bertrand','Morel','Fournier','Girard','Bonnet','Dupont','Lambert','Fontaine','Rousseau','Vincent','Muller','Lefevre','Faure','Andre','Mercier','Blanc','Guerin','Boyer','Garnier','Chevalier','Francois','Legrand','Gauthier','Garcia','Perrin','Robin','Clement','Morin','Nicolas','Henry','Roussel','Mathieu','Gautier','Masson','Marchand','Diallo','Benali','Nguyen','Da Silva','Haddad','Lopez','Traore','Bamba','Kone','Kouame','Sow','Camara','Sanchez','Khelifi','Aubert','Maillard','Lemaire','Lacroix','Hoarau','Pires','Reyes','Mendes','Cisse','Boukari','Toure','Bakayoko','Bennani','Leclerc','Colin','Adam','Renaud','Meunier','Moulin','Riviere','Rolland','Picard','Roger','Boucher','Meyer','Pierre','Philippe','Benoit','Leduc','Grondin','Leger','Hubert','Gaillard','Dumas','Joly','Gomez'],
 ARRAY['Adam','Gabriel','Louis','Jules','Arthur','Raphael','Leo','Noah','Hugo','Lucas','Ethan','Nathan','Isaac','Amir','Yanis','Ilyes','Sami','Noe','Nolan','Malo','Liam','Sacha','Aaron','Martin','Paul','Leon','Marceau','Axel','Oscar','Tiago','Enzo','Mathis','Tom','Rayan','Nassim','Samuel','Antoine','Maxime','Victor','Alexandre','Mehdi','Karim','Moussa','Ibrahim','Youssef','Nicolas','Julien','Thomas','Benjamin','Olivier','David','Clement','Baptiste','Quentin','Romain','Kevin','Loic','Theo','Adrien','Simon'],
 ARRAY['Emma','Louise','Jade','Alice','Ambre','Rose','Chloe','Lea','Mia','Lina','Ines','Nina','Julia','Anna','Lola','Sarah','Eva','Manon','Zoe','Agathe','Mila','Lily','Sofia','Camille','Romane','Louna','Alya','Aya','Nour','Yasmine','Lila','Salma','Amina','Maya','Clara','Lucie','Jeanne','Margot','Elise','Charlotte','Marie','Julie','Sophie','Laura','Celine','Amelie','Nadia','Mariam','Fatou','Aicha','Morgane','Audrey','Emilie','Anais','Maelle','Lisa','Victoria','Nora','Diane','Lena']);
CREATE TEMP TABLE seed_people(n int,kind text,personne_id int,compte_id int,login text,groupe_id int,team_n int,naissance date,female boolean,prenom text,nom text,adresse text,PRIMARY KEY(kind,n)) ON COMMIT DROP;
-- 1000 joueurs : 25 par groupe. Les U19 du jeu de données ont 17 ans.
WITH players AS (
 SELECT (t.n-1)*25+j AS n,t.n AS team_n,t.groupe_id,t.adulte,t.feminin,j,
 CASE WHEN t.adulte THEN (t.n-34)*25+j ELSE (((((t.n-1)*25+j)-1)*251)%825)/2+1 END AS account_n,
 CASE WHEN t.adulte THEN 'joueur' ELSE 'famille' END AS account_kind,
 CASE WHEN t.feminin THEN true WHEN t.adulte THEN false ELSE ((t.n*13+j*7)%10=0) END AS female,
 make_date(t.annee_min+((t.n*7+j*3)%(t.annee_max-t.annee_min+1)),1+((t.n*3+j*7)%12),1+((t.n*11+j*5)%28)) AS birth
 FROM seed_team t CROSS JOIN generate_series(1,25) j
)
INSERT INTO seed_people
SELECT p.n,'joueur',nextval(pg_get_serial_sequence('public.personne','id')),a.compte_id,a.login,p.groupe_id,p.team_n,p.birth,p.female,
 CASE WHEN p.female THEN names.fem[1+((p.n*17+p.account_n*3)%cardinality(names.fem))] ELSE names.masc[1+((p.n*19+p.account_n*7)%cardinality(names.masc))] END,
 names.nom[1+((p.account_n*31+CASE WHEN p.adulte THEN 19 ELSE 0 END)%cardinality(names.nom))],
 jsonb_build_object('Street',(p.account_n%180+1)||' voie des Terrains Fictifs','PostCode','94200','City','Ivry-sur-Seine','Country','France')::text
FROM players p JOIN seed_account a ON a.kind=p.account_kind AND a.n=p.account_n CROSS JOIN seed_names names;
-- Parent titulaire du compte (non inscrit comme joueur).
INSERT INTO seed_people
SELECT a.n,'parent',nextval(pg_get_serial_sequence('public.personne','id')),a.compte_id,a.login,NULL,NULL,
 make_date((SELECT start_year FROM seed_context)-51+(a.n*7%17),1+(a.n*5%12),1+(a.n*11%28)),a.n%2=0,
 CASE WHEN a.n%2=0 THEN nm.fem[41+(a.n%20)] ELSE nm.masc[41+(a.n%20)] END,
 child.nom,child.adresse
FROM seed_account a CROSS JOIN seed_names nm
JOIN LATERAL (SELECT nom,adresse FROM seed_people p WHERE p.compte_id=a.compte_id AND p.kind='joueur' ORDER BY p.n LIMIT 1) child ON true
WHERE a.kind='famille';
-- 40 encadrants, un par équipe.
INSERT INTO seed_people
SELECT a.n,'coach',nextval(pg_get_serial_sequence('public.personne','id')),a.compte_id,a.login,t.groupe_id,t.n,
 make_date((SELECT start_year FROM seed_context)-52+(a.n*11%28),1+(a.n%12),1+(a.n*7%28)),t.feminin,
 CASE WHEN t.feminin THEN nm.fem[41+(a.n%20)] ELSE nm.masc[41+(a.n%20)] END,
 nm.nom[1+((a.n*23+47)%cardinality(nm.nom))],
 jsonb_build_object('Street',(a.n+1)||' allée des Coachs Fictifs','PostCode','94200','City','Ivry-sur-Seine','Country','France')::text
FROM seed_account a JOIN seed_team t ON t.n=a.n CROSS JOIN seed_names nm WHERE a.kind='coach';
-- 14 candidats supplémentaires pour tester le tunnel sans gonfler les 1000 inscrits.
INSERT INTO seed_people
SELECT a.n,'candidat',nextval(pg_get_serial_sequence('public.personne','id')),a.compte_id,a.login,t.groupe_id,t.n,
 make_date(t.annee_min+(a.n%(t.annee_max-t.annee_min+1)),1+(a.n%12),1+(a.n*7%28)),t.feminin,
 CASE WHEN t.feminin THEN nm.fem[1+(a.n*7%cardinality(nm.fem))] ELSE nm.masc[1+(a.n*7%cardinality(nm.masc))] END,
 nm.nom[1+(a.n*13%cardinality(nm.nom))],
 jsonb_build_object('Street',(a.n+1)||' voie des Candidats Fictifs','PostCode','94200','City','Ivry-sur-Seine','Country','France')::text
FROM seed_account a JOIN seed_team t ON t.n=34+((a.n-1)/2) CROSS JOIN seed_names nm WHERE a.kind='candidat';
INSERT INTO public.personne(id,date_naissance,compte,last_name,first_name,gender,address,pays,archive)
SELECT personne_id,naissance,compte_id,nom,prenom,NOT female,adresse,'France',false FROM seed_people;
INSERT INTO public.contacts(object_type,object_id,contact_type,contact_value,diffusion,contact_list,pref)
SELECT 'rider',personne_id,'EMAIL',login,false,'liste_contact',true FROM seed_people;
-- Aucune adresse email réelle ni numéro joignable ; tous les contacts sont factices.
INSERT INTO public.contacts(object_type,object_id,contact_type,contact_value,diffusion,contact_list,pref)
SELECT 'rider',personne_id,'PHONE','0000000000',false,'liste_contact',true FROM seed_people;
INSERT INTO public.representant_legal(personne_id,nom,prenom,email,telephone,ordre)
SELECT j.personne_id,p.nom,p.prenom,p.login,'0000000000',1 FROM seed_people j JOIN seed_people p ON p.kind='parent' AND p.compte_id=j.compte_id WHERE j.kind='joueur';
INSERT INTO public.representant_legal(personne_id,nom,prenom,email,telephone,ordre)
SELECT j.personne_id,p.nom,CASE WHEN p.female THEN 'Alexandre' ELSE 'Camille' END,
 'foot-demo.rl2.'||lpad(p.n::text,4,'0')||'@example.invalid','0000000000',2
FROM seed_people j JOIN seed_people p ON p.kind='parent' AND p.compte_id=j.compte_id WHERE j.kind='joueur' AND p.n%3<>0;

-- 5 / Inscriptions saison et groupes (objet rider, comme US Ivry Roller).
CREATE TEMP TABLE seed_enrol ON COMMIT DROP AS
SELECT p.*,nextval(pg_get_serial_sequence('public.inscription_saison','id'))::int inscription_id,
       CASE WHEN p.team_n=34 THEN (SELECT id FROM seed_tariff WHERE n=1) WHEN p.team_n<=33 THEN (SELECT id FROM seed_tariff WHERE n=2) ELSE (SELECT id FROM seed_tariff WHERE n=3) END tarif_id,
       CASE WHEN p.team_n<=7 OR p.team_n=40 THEN 'LOISIR' ELSE 'COMPETITION' END licence,
       (p.n%17<>0) AS dossier_ok,
       LEAST((SELECT today FROM seed_context),(SELECT season_start FROM seed_context)+CASE WHEN p.n%5<>0 THEN p.n%6 ELSE ((p.n*13)%70) END) AS inscrit_le
FROM seed_people p WHERE p.kind='joueur';
INSERT INTO public.inscription_saison(id,saison_id,personne_id,date_inscription,active,qs_sport_atteste_non)
SELECT inscription_id,(SELECT saison_id FROM seed_context),personne_id,inscrit_le,true,dossier_ok FROM seed_enrol;
INSERT INTO public.lien_groupe(groupe_id,object_id,object_type) SELECT groupe_id,personne_id,'rider' FROM seed_enrol;
INSERT INTO public.groupe_tarif_inscription(groupe_id,tarif_inscription_id)
SELECT t.groupe_id,CASE WHEN t.n=34 THEN (SELECT id FROM seed_tariff WHERE n=1) WHEN t.n<=33 THEN (SELECT id FROM seed_tariff WHERE n=2) ELSE (SELECT id FROM seed_tariff WHERE n=3) END FROM seed_team t;
INSERT INTO public.dossier_personne_saison(project_id,saison_id,personne_id,type_licence,informations_validees_at,donnees_personne_snapshot,inscription_complete,licence_eligible)
SELECT (SELECT project_id FROM seed_context),(SELECT saison_id FROM seed_context),personne_id,licence,CASE WHEN dossier_ok THEN inscrit_le::timestamp END,
 jsonb_build_object('last_name',nom,'first_name',prenom,'date_naissance',naissance,'address',adresse,'pays','France','email',login,'telephone','0000000000'),dossier_ok,dossier_ok
FROM seed_enrol;
INSERT INTO public.preuve_medicale(project_id,personne_id,saison_id,type_preuve,date_document,qs_reponses_negatives,valable_competition,valide,commentaire)
SELECT (SELECT project_id FROM seed_context),personne_id,(SELECT saison_id FROM seed_context),'QS_SPORT',inscrit_le,true,licence='COMPETITION',true,'Donnée fictive de recette - aucun document médical réel' FROM seed_enrol WHERE dossier_ok;

-- 6 / Souscriptions finalisées, lignes et finance fictive. AUCUN paiement externe.
-- Une souscription par famille ou joueur adulte ; montants conformes aux tarifs créés.
CREATE TEMP TABLE seed_sub ON COMMIT DROP AS
SELECT e.compte_id,nextval(pg_get_serial_sequence('public.souscription','id'))::int sub_id,
 sum(t.prix_centimes)::int total,max(e.inscrit_le) paid_date
FROM seed_enrol e JOIN public.tarif_inscription t ON t.id=e.tarif_id GROUP BY e.compte_id;
INSERT INTO public.souscription(id,saison_id,project_id,compte_id,payeur_personne_id,statut,montant_total_centimes,montant_initial_centimes,montant_remise_centimes,nb_echeances,helloasso_payment_state,paid_at,finalized_at,created_at,updated_at,payeur_prenom,payeur_nom,payeur_email)
SELECT s.sub_id,(SELECT saison_id FROM seed_context),(SELECT project_id FROM seed_context),s.compte_id,p.personne_id,'FINALISEE',s.total,s.total,0,1,'MANUAL_PAID',s.paid_date,s.paid_date,s.paid_date,s.paid_date,p.prenom,p.nom,p.login
FROM seed_sub s JOIN LATERAL (SELECT * FROM seed_people p WHERE p.compte_id=s.compte_id ORDER BY CASE WHEN p.kind='parent' THEN 0 ELSE 1 END,p.n LIMIT 1) p ON true;
CREATE TEMP TABLE seed_subline ON COMMIT DROP AS
SELECT e.*,s.sub_id,nextval(pg_get_serial_sequence('public.souscription_personne','id'))::int line_id,t.prix_centimes,t.compte_bancaire_id,t.nom AS tarif_nom
FROM seed_enrol e JOIN seed_sub s USING(compte_id) JOIN public.tarif_inscription t ON t.id=e.tarif_id;
INSERT INTO public.souscription_personne(id,souscription_id,personne_id,tarif_inscription_id,prix_initial_centimes,prix_final_centimes,remise_centimes,statut,inscription_saison_id,donnees_personne_snapshot,informations_validees_at,dossier_complet,type_licence,created_at,updated_at)
SELECT line_id,sub_id,personne_id,tarif_id,prix_centimes,prix_centimes,0,'ACTIVE',inscription_id,
 jsonb_build_object('last_name',nom,'first_name',prenom,'date_naissance',naissance,'address',adresse,'pays','France','email',login,'telephone','0000000000'),CASE WHEN dossier_ok THEN inscrit_le::timestamp END,dossier_ok,licence,inscrit_le,inscrit_le FROM seed_subline;
INSERT INTO public.souscription_personne_groupe(souscription_personne_id,groupe_id) SELECT line_id,groupe_id FROM seed_subline;
INSERT INTO public.souscription_evenement(souscription_id,type_evenement,details,created_at)
SELECT sub_id,'PAIEMENT_MANUEL_VALIDE',jsonb_build_object('origine','JEU_DE_DONNEES_FICTIF_FOOT-DEMO'),paid_date FROM seed_sub;
CREATE TEMP TABLE seed_revenue ON COMMIT DROP AS SELECT sub_id,nextval(pg_get_serial_sequence('public.flux_financier','id'))::int flux_id FROM seed_sub;
INSERT INTO public.flux_financier(id,libelle,date,destinataire,recette,statut,montant,info,project_id,saison_id,classe_comptable_id,nb_paiement,personne_id,flux_systeme,origine)
SELECT r.flux_id,'Inscription #'||s.id,s.paid_at::date,concat_ws(' ',s.payeur_prenom,s.payeur_nom),true,0,s.montant_total_centimes/100.0,'Paiement fictif de recette FOOT-DEMO',(SELECT project_id FROM seed_context),(SELECT saison_id FROM seed_context),
 (SELECT id FROM public.classe_comptable WHERE code='701' AND actif AND recette AND lang='fr' AND (project_id IS NULL OR project_id=(SELECT project_id FROM seed_context)) ORDER BY project_id NULLS LAST,id LIMIT 1),1,s.payeur_personne_id,false,'SOUSCRIPTION:'||s.id
FROM seed_revenue r JOIN public.souscription s ON s.id=r.sub_id;
INSERT INTO public.operation(solde,date_operation,date_previsionnelle,mode,destinataire,paiement_execute,compte_bancaire_id,flux_financier_id,libelle_bancaire,import_key,source_import,info)
SELECT l.prix_centimes/100.0,s.paid_date,s.paid_date,0,l.prenom||' '||l.nom,true,l.compte_bancaire_id,r.flux_id,'Inscription fictive '||l.prenom||' '||l.nom,'SOUSCRIPTION:'||l.sub_id||':'||l.line_id,'SOUSCRIPTION',l.tarif_nom||' - recette FOOT-DEMO'
FROM seed_subline l JOIN seed_revenue r USING(sub_id) JOIN seed_sub s USING(sub_id);

-- 6b / 7 dossiers en attente de paiement manuel et 7 brouillons (non inscrits).
CREATE TEMP TABLE seed_candidate ON COMMIT DROP AS
SELECT p.*,nextval(pg_get_serial_sequence('public.souscription','id'))::int sub_id,
 nextval(pg_get_serial_sequence('public.souscription_personne','id'))::int line_id,
 CASE WHEN p.team_n=34 THEN (SELECT id FROM seed_tariff WHERE n=1) WHEN p.team_n<=33 THEN (SELECT id FROM seed_tariff WHERE n=2) ELSE (SELECT id FROM seed_tariff WHERE n=3) END tarif_id,
 CASE WHEN p.n%2=0 THEN 'EN_ATTENTE_PAIEMENT' ELSE 'BROUILLON' END statut
FROM seed_people p WHERE p.kind='candidat';
INSERT INTO public.souscription(id,saison_id,project_id,compte_id,payeur_personne_id,statut,montant_total_centimes,montant_initial_centimes,montant_remise_centimes,nb_echeances,helloasso_payment_state,created_at,updated_at,payeur_prenom,payeur_nom,payeur_email)
SELECT c.sub_id,(SELECT saison_id FROM seed_context),(SELECT project_id FROM seed_context),c.compte_id,c.personne_id,c.statut,t.prix_centimes,t.prix_centimes,0,1,
 CASE WHEN c.statut='EN_ATTENTE_PAIEMENT' THEN 'MANUAL_PENDING' END,GREATEST((SELECT season_start FROM seed_context),(SELECT today FROM seed_context)-1),GREATEST((SELECT season_start FROM seed_context),(SELECT today FROM seed_context)-1),c.prenom,c.nom,c.login
FROM seed_candidate c JOIN public.tarif_inscription t ON t.id=c.tarif_id;
INSERT INTO public.souscription_personne(id,souscription_id,personne_id,tarif_inscription_id,prix_initial_centimes,prix_final_centimes,remise_centimes,statut,donnees_personne_snapshot,informations_validees_at,dossier_complet,type_licence)
SELECT c.line_id,c.sub_id,c.personne_id,c.tarif_id,t.prix_centimes,t.prix_centimes,0,'BROUILLON',
 jsonb_build_object('last_name',c.nom,'first_name',c.prenom,'date_naissance',c.naissance,'address',c.adresse,'pays','France','email',c.login,'telephone','0000000000'),
 CASE WHEN c.statut='EN_ATTENTE_PAIEMENT' THEN GREATEST((SELECT season_start FROM seed_context),(SELECT today FROM seed_context)-1) END,c.statut='EN_ATTENTE_PAIEMENT',CASE WHEN c.team_n=40 THEN 'LOISIR' ELSE 'COMPETITION' END
FROM seed_candidate c JOIN public.tarif_inscription t ON t.id=c.tarif_id;
INSERT INTO public.souscription_personne_groupe(souscription_personne_id,groupe_id) SELECT line_id,groupe_id FROM seed_candidate;
INSERT INTO public.dossier_personne_saison(project_id,saison_id,personne_id,type_licence,informations_validees_at,donnees_personne_snapshot,inscription_complete,licence_eligible)
SELECT (SELECT project_id FROM seed_context),(SELECT saison_id FROM seed_context),c.personne_id,CASE WHEN c.team_n=40 THEN 'LOISIR' ELSE 'COMPETITION' END,GREATEST((SELECT season_start FROM seed_context),(SELECT today FROM seed_context)-1),
 jsonb_build_object('last_name',c.nom,'first_name',c.prenom,'date_naissance',c.naissance,'address',c.adresse,'pays','France','email',c.login,'telephone','0000000000'),true,true
FROM seed_candidate c WHERE c.statut='EN_ATTENTE_PAIEMENT';
INSERT INTO public.preuve_medicale(project_id,personne_id,saison_id,type_preuve,date_document,qs_reponses_negatives,valable_competition,valide,commentaire)
SELECT (SELECT project_id FROM seed_context),personne_id,(SELECT saison_id FROM seed_context),'QS_SPORT',GREATEST((SELECT season_start FROM seed_context),(SELECT today FROM seed_context)-1),true,team_n<>40,true,'Donnée fictive de recette' FROM seed_candidate WHERE statut='EN_ATTENTE_PAIEMENT';
INSERT INTO public.souscription_evenement(souscription_id,type_evenement,details,created_at)
SELECT sub_id,'PAIEMENT_MANUEL_ATTENTE',jsonb_build_object('origine','JEU_DE_DONNEES_FICTIF_FOOT-DEMO'),GREATEST((SELECT season_start FROM seed_context),(SELECT today FROM seed_context)-1) FROM seed_candidate WHERE statut='EN_ATTENTE_PAIEMENT';

-- 7 / Encadrants et contrats, réutilisation des relations natives.
CREATE TEMP TABLE seed_coach ON COMMIT DROP AS
SELECT p.*,nextval(pg_get_serial_sequence('public.contrat_prof','id'))::int contrat_id,
 CASE WHEN p.n<=20 THEN 'Freelance' WHEN p.n<=28 THEN 'CQP' WHEN p.n<=36 THEN 'Bénévole' ELSE 'CDI' END AS contrat_type,
 CASE WHEN p.n<=20 THEN 32+(p.n%5)*2 WHEN p.n<=28 THEN 28 WHEN p.n<=36 THEN 0 ELSE 16 END AS taux
FROM seed_people p WHERE p.kind='coach';
INSERT INTO public.professeur(id,hourly_rate,status,info,project_id)
SELECT personne_id,taux,contrat_type,'Encadrant fictif FOOT-DEMO',(SELECT project_id FROM seed_context) FROM seed_coach;
INSERT INTO public.contrat_prof(id,saison_id,professeur_id,type_contrat,type_remuneration,date_debut,date_fin,details)
SELECT contrat_id,(SELECT saison_id FROM seed_context),personne_id,contrat_type,taux::text,(SELECT season_start FROM seed_context),(SELECT season_end FROM seed_context),'Contrat fictif FOOT-DEMO' FROM seed_coach;

-- 8 / 80 cours hebdomadaires, sur 8 terrains.
-- Répartition sur 5 combinaisons de créneaux, par terrain ; 2 entraînements / semaine.
CREATE TEMP TABLE seed_course ON COMMIT DROP AS
SELECT t.n AS team_n,t.groupe_id,t.nom AS team_name,t.adulte,t.categorie,c.contrat_id,c.taux,g.lieu_id,
 nextval(pg_get_serial_sequence('public.cours','id'))::int cours_id,
 k AS no,
 CASE WHEN k=1 THEN (ARRAY[1,2,3,2,3])[1+((t.n-1)/8)] ELSE (ARRAY[4,5,1,4,5])[1+((t.n-1)/8)] END AS dow,
 CASE WHEN ((t.n-1)/8)>=3 OR (((t.n-1)/8)=2 AND k=2) THEN '19:15' ELSE '17:30' END AS heure,
 CASE WHEN t.n<=7 THEN 60 WHEN t.adulte THEN 90 ELSE 75 END AS duree
FROM seed_team t JOIN seed_coach c ON c.n=t.n JOIN seed_ground g ON g.n=1+((t.n-1)%8) CROSS JOIN generate_series(1,2) k;
INSERT INTO public.cours(id,project_id,nom,jour_semaine,heure,duree,prof_principal_id,lieu_id,saison_id,place_maximum,convocation_nominative,afficher_present,essai_possible,appointment)
SELECT cours_id,(SELECT project_id FROM seed_context),team_name||' - Entraînement '||no,(ARRAY['lundi','mardi','mercredi','jeudi','vendredi'])[dow],heure,duree,contrat_id,lieu_id,(SELECT saison_id FROM seed_context),28,false,true,NOT adulte,'15 min avant' FROM seed_course;
INSERT INTO public.cours_professeur(cours_id,contrat_id) SELECT cours_id,contrat_id FROM seed_course;
INSERT INTO public.lien_groupe(groupe_id,object_id,object_type) SELECT groupe_id,cours_id,'cours' FROM seed_course;
CREATE TEMP TABLE seed_week(lundi date PRIMARY KEY) ON COMMIT DROP;
-- 33 semaines actives ; pauses indicatives, pas le calendrier scolaire officiel.
INSERT INTO seed_week SELECT (SELECT first_monday FROM seed_context)+7*w FROM generate_series(0,40) w
WHERE w NOT IN (6,7,15,16,22,23,30,31);
CREATE TEMP TABLE seed_session ON COMMIT DROP AS
SELECT nextval(pg_get_serial_sequence('public.seance','seance_id'))::int seance_id,c.team_n,c.groupe_id,c.cours_id,c.team_name||' - Entraînement' AS label,
 'ENTRAINEMENT'::seance_type_seance_enum AS type_seance,w.lundi+(c.dow-1) AS date_seance,c.heure,c.duree,c.lieu_id,c.contrat_id,c.taux,NULL::int calendrier_id,
 false AS nominative,true AS afficher_present
FROM seed_course c CROSS JOIN seed_week w;

-- 9 / 40 calendriers de championnat locaux, 22 journées par équipe.
CREATE TEMP TABLE seed_calendar ON COMMIT DROP AS
SELECT n AS team_n,groupe_id,nom,nextval(pg_get_serial_sequence('public.calendrier','id'))::int calendrier_id FROM seed_team;
INSERT INTO public.calendrier(id,project_id,saison_id,nom,description,timezone,notifier_mises_a_jour,actif,statut_synchro,diffusion_mode,est_public)
SELECT calendrier_id,(SELECT project_id FROM seed_context),(SELECT saison_id FROM seed_context),'Championnat - '||nom,'Calendrier fictif FOOT-DEMO, aucun agenda Google associé','Europe/Paris',false,true,'LOCAL_ONLY','INVITATIONS',false FROM seed_calendar;
INSERT INTO public.calendrier_groupe(calendrier_id,groupe_id) SELECT calendrier_id,groupe_id FROM seed_calendar;
CREATE TEMP TABLE seed_round(n int PRIMARY KEY, samedi date) ON COMMIT DROP;
INSERT INTO seed_round
SELECT ord::int,(SELECT first_monday FROM seed_context)+5+7*w FROM unnest(ARRAY[0,2,3,5,8,10,11,13,14,18,19,21,24,26,27,29,32,34,35,37,38,40]) WITH ORDINALITY AS x(w,ord);
INSERT INTO seed_session
SELECT nextval(pg_get_serial_sequence('public.seance','seance_id'))::int,t.n,t.groupe_id,NULL,
 CASE WHEN t.n<=7 THEN 'Plateau J' ELSE 'Match J' END||lpad(r.n::text,2,'0')||' - '||t.nom||' - '||
 (CASE WHEN (r.n+t.n)%2=0 THEN 'Domicile vs ' ELSE 'Extérieur vs ' END)||
 (ARRAY['FC Montbrume','AS Val-des-Ormes','US Bois-Lune','SC Clairval','FC Hautes-Rives','ES Rochebrise','AS Sources Bleues','US Pont-des-Saules','FC Valdor','SC Montfleuri','FC Grand-Orme'])[1+(((r.n-1)%11+t.n-1)%11)],
 'MATCH'::seance_type_seance_enum,r.samedi+CASE WHEN t.adulte THEN 1 ELSE 0 END,
 CASE WHEN t.adulte THEN (ARRAY['11:00','13:30','16:00'])[1+((t.n-34)%3)] ELSE (ARRAY['09:00','10:30','12:00','13:30','15:00'])[1+((t.n-1)/8)] END,
 CASE WHEN t.n<=7 THEN 60 WHEN t.n<=17 THEN 75 WHEN t.adulte THEN 105 ELSE 90 END,
 g.lieu_id,c.contrat_id,c.taux,cal.calendrier_id,true,true
FROM seed_team t JOIN seed_coach c ON c.n=t.n JOIN seed_calendar cal ON cal.team_n=t.n CROSS JOIN seed_round r
JOIN seed_ground g ON g.n=CASE WHEN (r.n+t.n)%2=0 THEN 1+((t.n-1)%8) ELSE 9+((t.n-1)%8) END;
-- 4 événements club : stages et tournoi. Quatre équipes différentes, sans calendrier externe.
INSERT INTO seed_session
SELECT nextval(pg_get_serial_sequence('public.seance','seance_id'))::int,t.n,t.groupe_id,NULL,x.label,'EVENEMENT'::seance_type_seance_enum,x.jour,'10:00',180,g.lieu_id,c.contrat_id,c.taux,NULL,false,true
FROM (VALUES (3,'Stage de la Toussaint [FICTIF]',(SELECT first_monday FROM seed_context)+51),(10,'Tournoi de Noël [FICTIF]',(SELECT first_monday FROM seed_context)+104),(20,'Stage de printemps [FICTIF]',(SELECT first_monday FROM seed_context)+219),(37,'Tournoi de fin de saison [FICTIF]',(SELECT first_monday FROM seed_context)+292)) x(team_n,label,jour)
JOIN seed_team t ON t.n=x.team_n JOIN seed_coach c ON c.n=t.n JOIN seed_ground g ON g.n=1+((t.n-1)%8);
INSERT INTO public.seance(seance_id,saison_id,cours,label,type_seance,date_seance,heure_debut,duree_seance,lieu_id,statut,place_maximum,est_place_maximum,essai_possible,nb_essai_possible,info_seance,convocation_nominative,afficher_present,appointment,calendrier_id)
SELECT seance_id,(SELECT saison_id FROM seed_context),cours_id,label,type_seance,date_seance,heure,duree,lieu_id,
 CASE WHEN date_seance<(SELECT today FROM seed_context) AND seance_id%53=0 THEN 'annulée'::seance_statut_enum WHEN date_seance<(SELECT today FROM seed_context) THEN 'réalisée'::seance_statut_enum ELSE 'prévue'::seance_statut_enum END,
 CASE WHEN type_seance='MATCH' THEN 18 ELSE 28 END,true,false,0,'Donnée fictive FOOT-DEMO - aucun rendez-vous réel',nominative,afficher_present,'15 min avant',calendrier_id FROM seed_session;
INSERT INTO public.lien_groupe(groupe_id,object_id,object_type) SELECT groupe_id,seance_id,'séance' FROM seed_session;
INSERT INTO public.seance_professeur(seance_id,professeurcontract_id,minutes,cout,info,statut)
SELECT ss.seance_id,ss.contrat_id,ss.duree,round((ss.duree*ss.taux/60.0)::numeric,2),'Intervention fictive FOOT-DEMO',
 CASE se.statut WHEN 'réalisée' THEN 'réalisée'::seance_professeur_statut_enum WHEN 'annulée' THEN 'annulée'::seance_professeur_statut_enum ELSE 'prévue'::seance_professeur_statut_enum END
FROM seed_session ss JOIN public.seance se ON se.seance_id=ss.seance_id;
-- Les triggers de lien_groupe marquent les calendriers PENDING : revenir à LOCAL_ONLY
-- avant COMMIT. Ne pas déclencher de synchronisation Google.
UPDATE public.calendrier SET statut_synchro='LOCAL_ONLY',notifier_mises_a_jour=false
WHERE project_id=(SELECT project_id FROM seed_context) AND id IN (SELECT calendrier_id FROM seed_calendar);
-- Aucun calendrier_evenement créé.

-- 10 / Présences : historique réalisé + réponses aux convocations futures proches.
-- Matchs : 18 joueurs convoqués sur 25, rotation à chaque séance.
-- Entraînements : tous les membres ; présence réelle uniquement sur séances réalisées.
INSERT INTO public.inscription_seance(personne_id,seance_id,date_inscription,statut_inscription,statut_seance)
SELECT e.personne_id,ss.seance_id,GREATEST(e.inscrit_le,LEAST(ss.date_seance-1,(SELECT today FROM seed_context)))::timestamp,
 CASE WHEN se.statut='réalisée' THEN CASE WHEN (e.n*11+ss.seance_id*7)%13=0 THEN 'absent' ELSE 'présent' END
      WHEN (e.n*11+ss.seance_id*7)%11=0 THEN 'absent' WHEN (e.n*5+ss.seance_id)%4=0 THEN 'convoqué' ELSE 'présent' END::inscription_seance_statut_inscription_enum,
 CASE WHEN se.statut='réalisée' THEN (CASE WHEN (e.n*7+ss.seance_id*11)%9=0 OR (e.n*11+ss.seance_id*7)%13=0 THEN 'absent' ELSE 'présent' END)::inscription_seance_statut_seance_enum ELSE NULL END
FROM seed_session ss JOIN seed_enrol e ON e.team_n=ss.team_n JOIN public.seance se ON se.seance_id=ss.seance_id
WHERE se.statut<>'annulée' AND ss.date_seance>=e.inscrit_le AND ss.date_seance<=((SELECT today FROM seed_context)+14) AND (ss.type_seance<>'MATCH' OR ((e.n-1+ss.seance_id)%25)<18);
-- 11 / CRA des mois révolus contenant des interventions réalisées, y compris janvier-juin.
CREATE TEMP TABLE seed_cra ON COMMIT DROP AS
SELECT nextval(pg_get_serial_sequence('public.cra','id'))::int cra_id,c.contrat_id,c.personne_id,c.prenom,c.nom,c.contrat_type,
 extract(year FROM m)::int AS annee,extract(month FROM m)::int AS mois,m::date AS mois_debut,
 CASE WHEN m < date_trunc('month',(SELECT today FROM seed_context))-interval '2 months' THEN 'FACTURE'
      WHEN m < date_trunc('month',(SELECT today FROM seed_context))-interval '1 month' THEN CASE WHEN c.n%2=0 THEN 'VALIDE_CLUB' ELSE 'FACTURE' END
      ELSE (ARRAY['BROUILLON','SOUMIS','VALIDE_CLUB','FACTURE'])[1+(c.n%4)] END AS statut
FROM seed_coach c CROSS JOIN generate_series((SELECT season_start FROM seed_context)::timestamp,LEAST((SELECT season_end FROM seed_context)::timestamp,date_trunc('month',(SELECT today FROM seed_context))-interval '1 month'),interval '1 month') m
WHERE c.taux>0 AND EXISTS (SELECT 1 FROM seed_session ss JOIN public.seance se ON se.seance_id=ss.seance_id WHERE ss.contrat_id=c.contrat_id AND se.statut='réalisée' AND date_trunc('month',ss.date_seance)=m);
INSERT INTO public.cra(id,project_id,saison_id,contrat_prof_id,annee,mois,statut,montant_total,commentaire_club,date_validation)
SELECT cra_id,(SELECT project_id FROM seed_context),(SELECT saison_id FROM seed_context),contrat_id,annee,mois,statut,0,CASE WHEN statut='BROUILLON' THEN 'Brouillon fictif à compléter' ELSE NULL END,
 CASE WHEN statut IN ('VALIDE_CLUB','FACTURE') THEN (mois_debut+interval '1 month')::timestamptz END FROM seed_cra;
INSERT INTO public.cra_ligne(cra_id,seance_professeur_id,date,type,libelle,quantite,taux,montant)
SELECT cr.cra_id,sp.id,s.date_seance,'SEANCE',s.label,round(sp.minutes/60.0,2),c.taux,round(round(sp.minutes/60.0,2)*c.taux,2)
FROM seed_cra cr JOIN seed_coach c ON c.contrat_id=cr.contrat_id JOIN public.seance_professeur sp ON sp.professeurcontract_id=cr.contrat_id
JOIN public.seance s ON s.seance_id=sp.seance_id AND s.saison_id=(SELECT saison_id FROM seed_context) AND extract(month FROM s.date_seance)=cr.mois AND extract(year FROM s.date_seance)=cr.annee
WHERE sp.statut='réalisée';
INSERT INTO public.cra_ligne(cra_id,date,type,libelle,quantite,taux,montant)
SELECT cra_id,mois_debut+14,'FRAIS','Déplacement fictif',1,12,12 FROM seed_cra WHERE cra_id%5=0;
UPDATE public.cra cr SET montant_total=COALESCE((SELECT sum(l.montant) FROM public.cra_ligne l WHERE l.cra_id=cr.id),0)
WHERE cr.id IN (SELECT cra_id FROM seed_cra);
INSERT INTO public.flux_financier(libelle,date,destinataire,recette,statut,montant,info,project_id,saison_id,classe_comptable_id,nb_paiement,type_frais,personne_id,contrat_prof_id,flux_systeme,origine)
SELECT 'Rémunération '||sc.prenom||' '||sc.nom||' - '||lpad(sc.mois::text,2,'0')||'/'||sc.annee,(sc.mois_debut+interval '1 month')::date,
 sc.prenom||' '||sc.nom,false,0,cr.montant_total,'CRA #'||cr.id||' - rémunération fictive',(SELECT project_id FROM seed_context),(SELECT saison_id FROM seed_context),
 (SELECT id FROM public.classe_comptable WHERE code=CASE WHEN sc.contrat_type='CDI' THEN '641' ELSE '604' END AND actif AND NOT recette AND lang='fr' AND (project_id IS NULL OR project_id=(SELECT project_id FROM seed_context)) ORDER BY project_id NULLS LAST,id LIMIT 1),
 1,'REMUNERATION_PROF',sc.personne_id,sc.contrat_id,true,'CRA'
FROM seed_cra sc JOIN public.cra cr ON cr.id=sc.cra_id WHERE sc.statut='FACTURE';

-- 12 / Comptabilité : budget prévisionnel et flux fictifs complémentaires.
CREATE TEMP TABLE seed_budget ON COMMIT DROP AS
SELECT nextval(pg_get_serial_sequence('public.budget_scenario','id'))::int id,'Budget initial – Démo'::text nom;
INSERT INTO public.budget_scenario(id,project_id,saison_id,nom,scenario_defaut,info)
SELECT b.id,c.project_id,c.saison_id,b.nom,true,'Budget fictif de la saison' FROM seed_budget b CROSS JOIN seed_context c;
INSERT INTO public.budget_ligne(budget_scenario_id,classe_comptable_id,montant_budget,info)
SELECT b.id,cl.id,v.montant,'Estimation de démonstration' FROM seed_budget b CROSS JOIN (VALUES
 ('701',(SELECT sum(total)/100.0 FROM seed_sub)),('741',50000),('707',15000),('601',25000),('651/6582',70000),('604',105000),('641',26000),('624/625',14000),('616',6000),('613',21000)) v(code,montant)
JOIN public.classe_comptable cl ON cl.code=v.code AND cl.project_id IS NULL AND cl.actif AND cl.lang='fr';
CREATE TEMP TABLE seed_other_flow ON COMMIT DROP AS
SELECT nextval(pg_get_serial_sequence('public.flux_financier','id'))::int id,v.*,
 (SELECT season_start FROM seed_context)+v.jour AS date_flux
FROM (VALUES ('Subvention de fonctionnement fictive','741',true,35000,30,'Collectivité fictive'),
 ('Équipement et ballons','601',false,12000,7,'Sport Démo SARL'),
 ('Licences fédérales fictives','651/6582',false,62000,30,'Fédération fictive'),
 ('Assurance club fictive','616',false,4900,14,'Assurance Démo'),
 ('Location terrains','613',false,8000,60,'Gestionnaire fictif'),
 ('Vente buvette et équipements','707',true,2800,75,'Buvette fictive'),
 ('Déplacements et tournois','624/625',false,4500,210,'Transport Démo')) v(libelle,code,recette,montant,jour,destinataire);
INSERT INTO public.flux_financier(id,libelle,date,destinataire,recette,statut,montant,info,project_id,saison_id,classe_comptable_id,nb_paiement,flux_systeme)
SELECT v.id,v.libelle,v.date_flux,v.destinataire,v.recette,0,v.montant,'FOOT-DEMO — opération fictive',c.project_id,c.saison_id,cl.id,1,false
FROM seed_other_flow v CROSS JOIN seed_context c JOIN public.classe_comptable cl ON cl.code=v.code AND cl.project_id IS NULL AND cl.actif AND cl.lang='fr';
INSERT INTO public.operation(solde,date_operation,date_previsionnelle,mode,destinataire,paiement_execute,compte_bancaire_id,flux_financier_id,libelle_bancaire,info)
SELECT CASE WHEN recette THEN montant ELSE -montant END,date_flux,date_flux,0,destinataire,date_flux<=c.today,c.bank_id,v.id,libelle,'FOOT-DEMO — simulation, aucun mouvement réel'
FROM seed_other_flow v CROSS JOIN seed_context c;

-- 13 / Contrôles bloquants, tout ou rien.
DO $$
BEGIN
 IF (SELECT count(*) FROM seed_enrol)<>1000 OR (SELECT count(*) FROM seed_account)<>643 OR (SELECT count(*) FROM seed_team)<>40 OR (SELECT count(*) FROM seed_coach)<>40 THEN RAISE EXCEPTION 'Volumes de génération invalides'; END IF;
 IF (SELECT count(*) FROM public.inscription_saison WHERE saison_id=(SELECT saison_id FROM seed_context) AND active)<>1000 THEN RAISE EXCEPTION 'Nombre adhérents incorrect'; END IF;
 IF EXISTS(SELECT 1 FROM seed_team t WHERE (SELECT count(*) FROM public.lien_groupe l WHERE l.groupe_id=t.groupe_id AND l.object_type='rider')<>25) THEN RAISE EXCEPTION 'Répartition des équipes incorrecte'; END IF;
 IF (SELECT count(*) FROM seed_candidate)<>14 OR (SELECT count(*) FROM seed_candidate WHERE statut='EN_ATTENTE_PAIEMENT')<>7 THEN RAISE EXCEPTION 'Dossiers candidats incorrects'; END IF;
 IF EXISTS(SELECT 1 FROM seed_session a JOIN seed_session b ON a.seance_id<b.seance_id AND a.date_seance=b.date_seance
      AND (a.lieu_id=b.lieu_id OR a.contrat_id=b.contrat_id)
      AND a.heure::time < b.heure::time + make_interval(mins=>b.duree)
      AND b.heure::time < a.heure::time + make_interval(mins=>a.duree)) THEN RAISE EXCEPTION 'Collision de terrain ou encadrant'; END IF;
 IF (SELECT count(*) FROM seed_course)<>80 OR (SELECT count(*) FROM seed_week)<>33 OR (SELECT count(*) FROM seed_session WHERE type_seance='ENTRAINEMENT')<>2640 THEN RAISE EXCEPTION 'Volume entraînements incorrect'; END IF;
 IF (SELECT count(*) FROM seed_session WHERE type_seance='MATCH')<>880 THEN RAISE EXCEPTION 'Nombre de matchs incorrect'; END IF;
 IF EXISTS(SELECT 1 FROM seed_subline l JOIN public.souscription_personne p ON p.id=l.line_id WHERE p.inscription_saison_id<>l.inscription_id) THEN RAISE EXCEPTION 'Lien souscription / inscription incohérent'; END IF;
 IF EXISTS(SELECT 1 FROM public.souscription WHERE project_id=(SELECT project_id FROM seed_context) AND helloasso_checkout_intent_id IS NOT NULL) THEN RAISE EXCEPTION 'Référence HelloAsso inattendue'; END IF;
 IF EXISTS(SELECT 1 FROM public.calendrier WHERE project_id=(SELECT project_id FROM seed_context) AND (google_calendar_id IS NOT NULL OR statut_synchro<>'LOCAL_ONLY')) THEN RAISE EXCEPTION 'Calendrier Google inattendu'; END IF;
 IF EXISTS (SELECT 1 FROM seed_session ss CROSS JOIN seed_context c WHERE ss.date_seance NOT BETWEEN c.season_start AND c.season_end) THEN RAISE EXCEPTION 'Séance hors saison'; END IF;
 IF EXISTS (SELECT 1 FROM seed_enrol e CROSS JOIN seed_context c WHERE e.inscrit_le>c.today) THEN RAISE EXCEPTION 'Adhésion datée dans le futur'; END IF;
 IF EXISTS (SELECT 1 FROM seed_account a JOIN public.login_project lp ON lp.login_id=a.compte_id WHERE lp.project_id<>(SELECT project_id FROM seed_context)) THEN RAISE EXCEPTION 'Compte rattaché à un autre projet'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.project p JOIN seed_account a ON a.compte_id=p.compte AND a.kind='admin' WHERE p.id=(SELECT project_id FROM seed_context) AND NOT p.public AND p.paiement_mode='MANUEL') THEN RAISE EXCEPTION 'Projet ou administrateur non conforme'; END IF;
END $$;
SELECT project_id,saison_id,today,season_start,season_end FROM seed_context;
SELECT 'Comptes créés (dont admin)' objet,count(*) nombre FROM seed_account
UNION ALL SELECT 'Personnes fictives',count(*) FROM seed_people
UNION ALL SELECT 'Adhérents actifs',count(*) FROM seed_enrol
UNION ALL SELECT 'Équipes',count(*) FROM seed_team
UNION ALL SELECT 'Encadrants ajoutés',count(*) FROM seed_coach
UNION ALL SELECT 'Cours ajoutés',count(*) FROM seed_course
UNION ALL SELECT 'Entraînements ajoutés',count(*) FROM seed_session WHERE type_seance='ENTRAINEMENT'
UNION ALL SELECT 'Matchs / plateaux ajoutés',count(*) FROM seed_session WHERE type_seance='MATCH'
UNION ALL SELECT 'Événements ajoutés',count(*) FROM seed_session WHERE type_seance='EVENEMENT'
UNION ALL SELECT 'Calendriers',count(*) FROM seed_calendar
UNION ALL SELECT 'Présences/réponses ajoutées',count(*) FROM public.inscription_seance i JOIN public.seance s ON s.seance_id=i.seance_id WHERE s.saison_id=(SELECT saison_id FROM seed_context)
UNION ALL SELECT 'Souscriptions fictives finalisées',count(*) FROM seed_sub
UNION ALL SELECT 'Candidats non inscrits',count(*) FROM seed_candidate
UNION ALL SELECT 'CRA ajoutés',count(*) FROM seed_cra
UNION ALL SELECT 'Lignes budget',count(*) FROM public.budget_ligne WHERE budget_scenario_id=(SELECT id FROM seed_budget)
UNION ALL SELECT 'Flux financiers',count(*) FROM public.flux_financier WHERE project_id=(SELECT project_id FROM seed_context);
SELECT t.nom AS equipe, count(e.personne_id) AS joueurs FROM seed_team t JOIN seed_enrol e ON e.team_n=t.n GROUP BY t.n,t.nom ORDER BY t.n;
SELECT statut,count(*) AS cra FROM public.cra WHERE project_id=(SELECT project_id FROM seed_context) AND saison_id=(SELECT saison_id FROM seed_context) GROUP BY statut ORDER BY statut;
SELECT kind,login FROM seed_account WHERE kind='admin' OR (kind='famille' AND n IN (1,2,3)) OR (kind='joueur' AND n IN (1,2,3)) OR (kind='coach' AND n IN (1,2,3)) OR (kind='candidat' AND n IN (1,2,3,4)) ORDER BY kind,n;
COMMIT;
