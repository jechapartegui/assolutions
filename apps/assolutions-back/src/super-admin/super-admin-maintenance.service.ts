import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuthService } from '../auth/auth.services';
import { CalendrierSyncService } from '../calendrier/calendrier-sync.service';
import {
  SuperAdminAuthService,
  SuperSession,
} from './super-admin-auth.service';

@Injectable()
export class SuperAdminMaintenanceService {
  private running = false;
  constructor(
    private readonly db: DataSource,
    private readonly sa: SuperAdminAuthService,
    private readonly auth: AuthService,
    private readonly calendars: CalendrierSyncService
  ) {}
  async actions() {
    const [calendars, accounts] = await Promise.all([
      this.db.query(
        `SELECT c.id,c.project_id,c.nom,c.actif,c.statut_synchro,c.derniere_synchro,COUNT(e.id) FILTER(WHERE e.statut_synchro IN ('PENDING','ERROR','DELETE_PENDING','SYNCING'))::int AS pending FROM calendrier c LEFT JOIN calendrier_evenement e ON e.calendrier_id=c.id GROUP BY c.id ORDER BY c.id DESC LIMIT 200`
      ),
      this.db.query(
        `SELECT count(*)::int AS total,count(*) FILTER(WHERE actif)::int AS active,count(*) FILTER(WHERE echec_connexion)::int AS login_errors FROM compte`
      ),
    ]);
    return {
      calendars,
      accounts: accounts[0],
      enabled:
        this.sa.writeEnabled &&
        process.env.SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED === 'true',
    };
  }
  async execute(session: SuperSession, input: any) {
    if (
      !this.sa.writeEnabled ||
      process.env.SUPER_ADMIN_EXTERNAL_ACTIONS_ENABLED !== 'true'
    )
      throw new ForbiddenException('Actions externes désactivées');
    const kind = input?.kind,
      id = Number(input?.id);
    if (
      !['calendar-sync', 'password-reset'].includes(kind) ||
      !Number.isSafeInteger(id) ||
      id < 1 ||
      input?.confirmation !== 'EXECUTER ' + this.sa.environment?.toUpperCase()
    )
      throw new BadRequestException('Action ou confirmation invalide');
    if (this.running)
      throw new ForbiddenException('Une opération externe est déjà en cours');
    if (
      kind === 'password-reset' &&
      this.sa.environment !== 'prod' &&
      process.env.MAIL_SANDBOX !== 'true'
    )
      throw new ForbiddenException(
        'Le sandbox mail doit être actif hors production'
      );
    this.running = true;
    try {
      await this.sa.authenticate(input.password, input.otp, 'STEP_UP');
      await this.sa.assertCurrent(session);
      await this.sa.audit('DOMAIN_ACTION', kind + ':' + id, 'START');
      let result: unknown;
      try {
        if (kind === 'calendar-sync') {
          const rows = await this.db.query(
            'SELECT id,project_id FROM calendrier WHERE id=$1',
            [id]
          );
          if (!rows.length) throw new NotFoundException('Calendrier absent');
          const synced = await this.calendars.sync(
            id,
            Number(rows[0].project_id),
            false,
            false
          );
          result = {
            success: synced.succes,
            errors: synced.erreurs,
            remaining: synced.restants,
          };
        } else {
          const rows = await this.db.query(
            'SELECT login FROM compte WHERE id=$1',
            [id]
          );
          if (!rows.length) throw new NotFoundException('Compte absent');
          await this.auth.reinit_mdp(rows[0].login);
          result = { requested: true };
        }
      } catch {
        await this.sa.audit('DOMAIN_ACTION', kind + ':' + id, 'ERROR');
        throw new BadRequestException(
          'Action métier en erreur ; consulter le suivi existant. Des effets externes partiels sont possibles.'
        );
      }
      await this.sa.audit('DOMAIN_ACTION', kind + ':' + id, 'FINISHED');
      return result;
    } finally {
      this.running = false;
    }
  }
}
