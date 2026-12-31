import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { CompteEntity } from '../compte/compte.entity';
import { LienGroupeEntity } from '../lien_groupe/lien_groupe.entity';
import { PersonneEntity } from '../personne/personne.entity';
import { SaisonEntity } from '../saison/saison.entity';
import { SeanceEntity } from '../seance/seance.entity';
import { CreateInscriptionSeanceDto, UpdateInscriptionSeanceDto } from './inscription_seance.dto';
import { InscriptionSeanceEntity } from './inscription_seance.entity';
import { InscriptionSeanceService } from './inscription_seance.service';

/** La réservation et le contrôle des quotas partagent la même transaction.
 * Le verrou de séance sérialise les demandes concurrentes, y compris le dernier essai.
 */
@Injectable()
export class CapacityAwareInscriptionSeanceService extends InscriptionSeanceService {
  constructor(
    @InjectRepository(InscriptionSeanceEntity)
    private readonly capacityRepo: Repository<InscriptionSeanceEntity>,
    @InjectRepository(SeanceEntity)
    seanceRepo: Repository<SeanceEntity>,
    @InjectRepository(SaisonEntity)
    saisonRepo: Repository<SaisonEntity>,
    @InjectRepository(PersonneEntity)
    personneRepo: Repository<PersonneEntity>,
    @InjectRepository(CompteEntity)
    compteRepo: Repository<CompteEntity>,
    @InjectRepository(LienGroupeEntity)
    lienGroupeRepo: Repository<LienGroupeEntity>,
  ) {
    super(capacityRepo, seanceRepo, saisonRepo, personneRepo, compteRepo, lienGroupeRepo);
  }

  override async upsert(dto: CreateInscriptionSeanceDto, projectId: number) {
    return this.write(dto.personne_id, dto.seance_id, dto, projectId, 'upsert');
  }

  override async create(dto: CreateInscriptionSeanceDto, projectId: number) {
    return this.write(dto.personne_id, dto.seance_id, dto, projectId, 'create');
  }

  override async update(personneId: number, seanceId: number, dto: UpdateInscriptionSeanceDto, projectId: number) {
    return this.write(personneId, seanceId, dto, projectId, 'update');
  }

  private async write(personneId: number, seanceId: number, dto: UpdateInscriptionSeanceDto,
    projectId: number, mode: 'upsert' | 'create' | 'update') {
    return this.capacityRepo.manager.transaction(async manager => {
      const session = await manager.findOne(SeanceEntity, {
        where: { seance_id: seanceId }, lock: { mode: 'pessimistic_write' },
      });
      if (!session) throw new NotFoundException('SEANCE_NOT_FOUND');
      const season = await manager.findOne(SaisonEntity, { where: { id: session.saison_id } });
      if (!season || Number(season.project_id) !== Number(projectId)) throw new ForbiddenException('WRONG_PROJECT');

      const repo = manager.getRepository(InscriptionSeanceEntity);
      const key = { personne_id: personneId, seance_id: seanceId };
      const existing = await repo.findOne({ where: key });
      if (mode === 'create' && existing) throw new ConflictException('INSCRIPTION_ALREADY_EXISTS');
      const next = mode === 'update' && dto.statut_inscription === undefined
        ? existing?.statut_inscription : dto.statut_inscription;
      await this.assertCapacity(manager, session, personneId, existing?.statut_inscription, next);
      const item = existing ?? repo.create(key);
      if (mode === 'upsert') {
        item.statut_inscription = dto.statut_inscription ?? null;
        item.statut_seance = dto.statut_seance ?? null;
        item.date_inscription = new Date();
      } else {
        Object.assign(item, dto, key);
      }
      return repo.save(item);
    });
  }

  private async assertCapacity(manager: EntityManager, session: SeanceEntity, personneId: number,
    previous: unknown, next: unknown): Promise<void> {
    const status = (value: unknown) => String(value ?? '').trim().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const isPotential = (value: unknown) => ['present', 'essai'].includes(status(value));
    const newTrial = status(next) === 'essai' && status(previous) !== 'essai';
    const newPlace = isPotential(next) && !isPotential(previous);
    if (!newTrial && !newPlace) return; // ne pas bloquer les corrections de présence ou la conservation d'un essai existant
    if (newTrial && !session.essai_possible) throw new ConflictException('ESSAI_NON_AUTORISE');
    const maximum = Number(session.place_maximum ?? 0);
    const limited = newPlace && session.est_place_maximum && maximum > 0;
    const trialLimited = newTrial && session.nb_essai_possible != null;
    if (!limited && !trialLimited) return;
    const rows = await manager.query(
      `SELECT COUNT(*) FILTER (WHERE statut_inscription::text IN ('présent', 'essai'))::int AS places,
              COUNT(*) FILTER (WHERE statut_inscription::text = 'essai')::int AS essais
       FROM inscription_seance WHERE seance_id = $1 AND personne_id <> $2`,
      [session.seance_id, personneId],
    ) as Array<{ places: number | string; essais: number | string }>;
    if (trialLimited && Number(rows[0]?.essais ?? 0) >= Number(session.nb_essai_possible)) {
      throw new ConflictException('ESSAIS_COMPLETS');
    }
    if (limited && Number(rows[0]?.places ?? 0) >= maximum) throw new ConflictException('SEANCE_FULL');
  }
}
