import {
  BadRequestException,
  ConflictException,
  Injectable,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

import {
  assertPasswordPolicy,
  hashPassword,
  issueReusableTimedToken,
} from '../auth/security.utils';
import { CompteEntity } from '../compte/compte.entity';
import { LoginProjectEntity } from '../login_project/login_project.entity';
import { MailProjectEntity } from '../mail_project/mail_project.entity';
import { MessageService } from '../message/message.service';
import { ProjectEntity } from '../project/project.entity';
import { SaisonEntity } from '../saison/saison.entity';
import { GroupesEntity } from '../groupes/groupes.entity';
import { LieuEntity } from '../lieu/lieu.entity';
import { resolveDataEsReference } from '../lieu/data-es.service';
import { dataEsAddress } from '@shared/lib/data-es';
import { normalizeBootstrapOptions, NormalizedBootstrapOptions } from '@shared/lib/onboarding-plan';
import { BootstrapClubDto } from './onboarding.dto';
import { defaultMailProject } from '../mail_project/default-mail-project';
import { ProjectPaymentService } from '../helloasso/project-payment-mode';

const ACTIVATION_TOKEN_MAX_AGE_MS = 48 * 60 * 60 * 1000;

@Injectable()
export class OnboardingService {
  private readonly tokenPepper: string;

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    private readonly messageService: MessageService,
    private readonly payments:ProjectPaymentService,
  ) {
    this.tokenPepper = this.requireSecret('TOKEN_PEPPER');
  }

  async bootstrap(dto: BootstrapClubDto) {
    if (this.config.get<string>('ONBOARDING_PUBLIC_ENABLED')?.trim().toLowerCase() !== 'true') {
      throw new ForbiddenException('L’ouverture autonome des espaces est temporairement fermée. Contactez assolutions.club@gmail.com.');
    }
    let options: NormalizedBootstrapOptions;
    try {
      options = normalizeBootstrapOptions(dto);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'ONBOARDING_INVALID');
    }
    const email = this.normalizeEmail(dto.email);
    const clubEmail = this.normalizeEmail(dto.club_email);
    const phone = String(dto.phone ?? '').trim();
    const clubName = String(dto.club_name ?? '').trim();
    const activity = String(dto.activity ?? '').trim();

    if (!clubName) throw new BadRequestException('CLUB_NAME_REQUIRED');
    if (!activity) throw new BadRequestException('ACTIVITY_REQUIRED');

    const existing = await this.dataSource.getRepository(CompteEntity).findOne({
      where: { login: email },
    });
    if (existing) {
      throw new ConflictException({
        code: 'ACCOUNT_ALREADY_EXISTS',
        message: 'Cette adresse ne peut pas être utilisée pour créer un nouvel espace. Essayez de vous connecter ou contactez-nous.',
      });
    }

    const password = String(dto.password ?? '');
    let passwordHash: string;
    try {
      assertPasswordPolicy(password);
      passwordHash = hashPassword(password);
    } catch {
      throw new BadRequestException('PASSWORD_TOO_WEAK');
    }
    const duplicateProject = await this.dataSource.query('SELECT id FROM project WHERE LOWER(login) = LOWER($1) LIMIT 1', [clubEmail]);
    if (duplicateProject.length) throw new ConflictException('Cette adresse de contact est déjà utilisée par un projet.');

    const issued = issueReusableTimedToken(
      email,
      'activation',
      this.tokenPepper,
      null,
      ACTIVATION_TOKEN_MAX_AGE_MS,
    );

    const now = new Date();
    const startDate = now.toISOString().slice(0, 10);
    const end = new Date(now);
    end.setFullYear(end.getFullYear() + 10);
    const endDate = end.toISOString().slice(0, 10);

    // Resolve the public equipment BEFORE opening the database transaction.
    const venueDataEs = options.venue?.data_es_id ? await resolveDataEsReference(options.venue.data_es_id) : null;
    const result = await this.dataSource.transaction(async (manager) => {
      const compte = await manager.save(
        CompteEntity,
        manager.create(CompteEntity, {
          login: email,
          password: passwordHash,
          actif: false,
          mail_actif: false,
          echec_connexion: false,
          activation_token: issued.storedToken,
        }),
      );

      const project = await manager.save(
        ProjectEntity,
        manager.create(ProjectEntity, {
          nom: clubName,
          actif: true,
          public: false,
          date_debut: startDate,
          date_fin: endDate,
          contact: { Email: clubEmail, Phone: phone || null, contacts: [
            { Type: 'EMAIL', Value: clubEmail, Pref: true, Diffusion: true },
            ...(phone ? [{ Type: 'PHONE', Value: phone, Pref: false, Diffusion: false }] : []),
          ] },
          adresse: options.adresse,
          activite: activity,
          lang: options.lang,
          logo: null,
          couleur: options.couleur,
          login: clubEmail,
          password: '',
          activation_token: null,
          compte: compte.id,
          paiement_mode: 'MANUEL',
        }),
      );

      await manager.save(
        LoginProjectEntity,
        manager.create(LoginProjectEntity, {
          login_id: compte.id,
          project_id: project.id,
        }),
      );

      await manager.save(
        MailProjectEntity,
        manager.create(MailProjectEntity, {
          id: project.id,
          ...defaultMailProject(options.lang),
        }),
      );

      // Only optional objects explicitly requested by the user are created.
      // Keep the new project private and its first season closed to registrations.
      if (options.season) {
        const season = await manager.save(SaisonEntity, manager.create(SaisonEntity, {
          project_id: project.id,
          nom: options.season.name,
          date_debut: options.season.start,
          date_fin: options.season.end,
          active: true,
          inscriptions_ouvertes: false,
          tarif_avant_groupes: false,
        }));
        if (options.season.group_name) {
          await manager.save(GroupesEntity, manager.create(GroupesEntity, {
            saison_id: season.id,
            nom: options.season.group_name,
            visible: true,
            whatsapp: null,
            age_min: null, age_max: null, naissance_avant: null, naissance_apres: null, limit_nb: null,
          }));
        }
      }
      if (options.venue) {
        await manager.save(LieuEntity, manager.create(LieuEntity, {
          project_id: project.id,
          nom: options.venue.name,
          adresse: venueDataEs && options.venue.address === dataEsAddress(venueDataEs) ? JSON.stringify(venueDataEs.address) : options.venue.address,
          public: false,
          data_es_id: venueDataEs?.equipment_id ?? null,
          data_es: venueDataEs,
        }));
      }

      return { compte, project };
    });

    const activationUrl = this.buildActivationUrl(email, issued.rawToken);
    void this.messageService.sendActivationMail(email, activationUrl).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Échec envoi activation onboarding: ${message}`);
    });

    return {
      ok: true,
      email,
      project_id: result.project.id,
      project_name: result.project.nom,
    };
  }

  async getStatus(projectId: number) {
    const [projectRows, saisonRows, lieuRows, groupeRows, profRows, contratRows, mailRows, bankRows, tariffRows, sessionRows, openRows] =
      await Promise.all([
        this.dataSource.query(
          `SELECT id, nom, activite, login, public, actif
             FROM project
            WHERE id = $1`,
          [projectId],
        ),
        this.dataSource.query(
          `SELECT COUNT(*)::int AS count
             FROM saison
            WHERE project_id = $1 AND active = true`,
          [projectId],
        ),
        this.dataSource.query(
          `SELECT COUNT(*)::int AS count
             FROM lieu
            WHERE project_id = $1`,
          [projectId],
        ),
        this.dataSource.query(
          `SELECT COUNT(*)::int AS count
             FROM groupes g
             JOIN saison s ON s.id = g.saison_id
            WHERE s.project_id = $1 AND s.active = true`,
          [projectId],
        ),
        this.dataSource.query(
          `SELECT COUNT(*)::int AS count
             FROM professeur
            WHERE project_id = $1`,
          [projectId],
        ),
        this.dataSource.query(
          `SELECT COUNT(*)::int AS count
             FROM contrat_prof c
             JOIN saison s ON s.id = c.saison_id
            WHERE s.project_id = $1 AND s.active = true`,
          [projectId],
        ),
        this.dataSource.query(
          `SELECT CASE WHEN
              BTRIM(COALESCE(mail_relance, '')) <> '' AND BTRIM(COALESCE(sujet_relance, '')) <> ''
              AND BTRIM(COALESCE(mail_annulation, '')) <> '' AND BTRIM(COALESCE(sujet_annulation, '')) <> ''
              AND BTRIM(COALESCE(mail_convocation, '')) <> '' AND BTRIM(COALESCE(sujet_convocation, '')) <> ''
              AND BTRIM(COALESCE(mail_essai, '')) <> '' AND BTRIM(COALESCE(sujet_essai, '')) <> ''
              AND BTRIM(COALESCE(mail_bienvenue, '')) <> '' AND BTRIM(COALESCE(sujet_bienvenue, '')) <> ''
              AND BTRIM(COALESCE(mail_serie_seance, '')) <> '' AND BTRIM(COALESCE(sujet_serie_seance, '')) <> ''
              AND BTRIM(COALESCE(mail_vide, '')) <> ''
            THEN true ELSE false END AS configured
             FROM mail_project
            WHERE id = $1`,
          [projectId],
        ),
        this.dataSource.query(
          `SELECT COUNT(*)::int AS count
             FROM compte_bancaire
            WHERE project_id = $1 AND actif = true`,
          [projectId],
        ),
        this.dataSource.query(`SELECT COUNT(*)::int AS count FROM tarif_inscription t JOIN saison s ON s.id=t.saison_id WHERE s.project_id=$1 AND s.active=true AND t.actif=true`, [projectId]),
        this.dataSource.query(`SELECT COUNT(*)::int AS count FROM seance t JOIN saison s ON s.id=t.saison_id WHERE s.project_id=$1 AND s.active=true`, [projectId]),
        this.dataSource.query(`SELECT EXISTS(SELECT 1 FROM saison WHERE project_id=$1 AND active=true AND inscriptions_ouvertes=true) AS opened`, [projectId]),
      ]);

    const project = projectRows[0] ?? null;
    const counts = {
      saison: Number(saisonRows[0]?.count ?? 0),
      lieu: Number(lieuRows[0]?.count ?? 0),
      groupe: Number(groupeRows[0]?.count ?? 0),
      professeur: Number(profRows[0]?.count ?? 0),
      contrat: Number(contratRows[0]?.count ?? 0),
      banque: Number(bankRows[0]?.count ?? 0),
      tarif: Number(tariffRows[0]?.count ?? 0),
      seance: Number(sessionRows[0]?.count ?? 0),
    };

    const steps = {
      project: !!project?.nom && !!project?.activite && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(project?.login ?? ''),
      saison: counts.saison > 0,
      lieu: counts.lieu > 0,
      groupe: counts.groupe > 0,
      professeur: counts.professeur > 0,
      contrat: counts.contrat > 0,
      mails: mailRows[0]?.configured === true,
      banque: counts.banque > 0,
      tarif: counts.tarif > 0,
      seance: counts.seance > 0,
    };

    const requiredKeys: Array<keyof typeof steps> = [
      'project',
      'saison',
      'lieu',
      'groupe',
    ];
    const requiredDone = requiredKeys.filter((key) => steps[key]).length;

    return {
      project: project
        ? { id: Number(project.id), nom: project.nom, activite: project.activite, email: project.login, public: !!project.public && !!project.actif }
        : null,
      counts,
      steps,
      inscriptions_ouvertes: openRows[0]?.opened === true,
      paiement: await this.payments.mode(projectId),
      required_done: requiredDone,
      required_total: requiredKeys.length,
      complete: requiredDone === requiredKeys.length,
    };
  }

  async fillMissingMailTemplates(projectId: number) {
    await this.dataSource.transaction(async manager => {
      const project = await manager.findOne(ProjectEntity, { where: { id: projectId }, lock: { mode: 'pessimistic_write' } });
      if (!project) throw new BadRequestException('PROJECT_NOT_FOUND');
      const repo = manager.getRepository(MailProjectEntity);
      const current = await repo.findOne({ where: { id: projectId }, lock: { mode: 'pessimistic_write' } });
      const defaults = defaultMailProject(project.lang);
      if (!current) {
        await repo.save(repo.create({ id: projectId, ...defaults }));
      } else {
        const keys = Object.keys(defaults) as Array<keyof typeof defaults>;
        for (const key of keys) if (!String(current[key] ?? '').trim()) current[key] = defaults[key];
        await repo.save(current);
      }
    });
    return this.getStatus(projectId);
  }

  async createDefaultBank(projectId: number) {
    const existing = await this.dataSource.query(
      `SELECT id, nom, type
         FROM compte_bancaire
        WHERE project_id = $1
        ORDER BY id
        LIMIT 1`,
      [projectId],
    );
    if (existing.length) return existing[0];

    const rows = await this.dataSource.query(
      `INSERT INTO compte_bancaire (project_id, nom, type, info, actif, iban, carte_json, carte_titulaire)
       VALUES ($1, 'Compte principal', 'BANQUE', 'Compte créé automatiquement pendant l’initialisation', true, NULL, NULL, NULL)
       RETURNING id, nom, type`,
      [projectId],
    );
    return rows[0];
  }

  private normalizeEmail(value: string): string {
    const email = String(value ?? '').trim().toLowerCase();
    if (!email) throw new BadRequestException('EMAIL_REQUIRED');
    return email;
  }

  private buildActivationUrl(login: string, rawToken: string, redirect = '/menu-admin'): string {
    return (
      `${this.getFrontUrl()}/login?context=ACTIVATION` +
      `&user=${encodeURIComponent(login)}` +
      `&token=${encodeURIComponent(rawToken)}` +
      `&redirect=${encodeURIComponent(redirect)}`
    );
  }

  private getFrontUrl(): string {
    const value =
      this.config.get<string>('FRONT_URL') ??
      process.env.FRONT_URL ??
      'http://localhost:2211';
    return value.replace(/\/+$/, '');
  }

  private requireSecret(name: string): string {
    const value = this.config.get<string>(name)?.trim();
    if (!value || value.startsWith('CHANGE_ME')) {
      throw new Error(`${name} must be configured`);
    }
    return value;
  }
}
